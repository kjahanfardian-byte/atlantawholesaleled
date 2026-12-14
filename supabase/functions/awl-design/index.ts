// awl-design — Build design on a before photo: criteria check (Claude), in-painting render (OpenAI gpt-image-1), pamphlet PDF (pdf-lib).
// actions: check {id, boxes, scale} · render {id, base_path, mask_path, boxes, photo_file_id} · pamphlet {id}
import { PDFDocument, StandardFonts, rgb } from "https://esm.sh/pdf-lib@1.17.1";
const origin = new Set(["https://atlantawholesaleled.com","https://www.atlantawholesaleled.com"]);
const enc=new TextEncoder();
const bytes=(s:string)=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
const bucket="awl-job-files";
const KIND_LABEL:Record<string,string>={render:"Render",pamphlet:"Pamphlet",other:"File"};

Deno.serve(async (req:Request)=>{
 const site=req.headers.get("Origin")||"";
 const h:Record<string,string>={"Cache-Control":"private, no-store","Content-Type":"application/json","Vary":"Origin","X-Content-Type-Options":"nosniff"};
 if(origin.has(site))Object.assign(h,{"Access-Control-Allow-Origin":site,"Access-Control-Allow-Headers":"content-type, x-awl-key","Access-Control-Allow-Methods":"POST, OPTIONS"});
 const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:h});
 if(site&&!origin.has(site))return reply({error:"Origin not allowed"},403);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:h});
 if(req.method!=="POST")return reply({error:"POST required"},405);
 const unauth=()=>reply({error:"Staff sign-in required"},401);
 const body=await req.text(); if(body.length>300000)return reply({error:"Too large"},413);
 let data:any; try{data=JSON.parse(body);}catch{return reply({error:"Bad JSON"},400);}
 const base=Deno.env.get("SUPABASE_URL"), service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!base||!service)return reply({error:"Configuration unavailable"},503);
 const sb=(path:string,init:RequestInit={})=>fetch(base+"/rest/v1/"+path,{...init,headers:{apikey:service,Authorization:"Bearer "+service,"Content-Type":"application/json",...(init.headers||{})},cache:"no-store"});
 const read=async(path:string)=>{const r=await sb(path);if(!r.ok)throw Error("read "+path+" "+r.status);return r.json();};
 const write=async(path:string,method:string,payload:unknown,prefer="return=minimal")=>{const r=await sb(path,{method,body:JSON.stringify(payload),headers:{Prefer:prefer}});if(!r.ok)throw Error("write "+path+" "+r.status+" "+await r.text());return prefer.includes("representation")?r.json():null;};
 const store=(path:string,init:RequestInit={})=>fetch(base+"/storage/v1/"+path,{...init,headers:{apikey:service,Authorization:"Bearer "+service,...(init.headers||{})}});
 const settings=Object.fromEntries((await read("awl_settings?select=key,value&key=in.(session_secret,admin_email,jobs_api_key,anthropic_api_key,ai_model,openai_api_key,openai_image_model)")).map((r:{key:string,value:string})=>[r.key,r.value]));
 let authed=false;const key=req.headers.get("x-awl-key")||data.key;
 if(typeof key==="string"&&settings.jobs_api_key&&key===settings.jobs_api_key)authed=true;
 if(!authed){try{const token=data.token;if(typeof token!=="string"||!/^([\w-]{10,1500})\.([\w-]{43})$/.test(token))return unauth();const [p,s]=token.split(".");const identity=JSON.parse(new TextDecoder().decode(bytes(p)));if(typeof identity.email!=="string"||!Number.isFinite(identity.exp)||identity.exp<=Date.now())return unauth();if(!settings.session_secret||!settings.admin_email||identity.email.toLowerCase()!==settings.admin_email.toLowerCase())return unauth();const k=await crypto.subtle.importKey("raw",enc.encode(settings.session_secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);if(!await crypto.subtle.verify("HMAC",k,bytes(s),enc.encode(p)))return unauth();}catch{return unauth();}}
 const action=String(data.action||"");
 try{
  const id=String(data.id||"");if(!/^[a-f0-9-]{36}$/.test(id))return reply({error:"Bad job id"},400);
  const [job]=await read("awl_jobs?select=*&id=eq."+id);if(!job)return reply({error:"Job not found"},404);
  const getBytes=async(path:string)=>{const r=await store("object/"+bucket+"/"+path);if(!r.ok)throw Error("file "+r.status);return new Uint8Array(await r.arrayBuffer());};
  const putFile=async(path:string,data:Uint8Array,type:string)=>{const r=await store("object/"+bucket+"/"+path,{method:"POST",headers:{"Content-Type":type,"x-upsert":"true"},body:data});if(!r.ok)throw Error("store "+r.status+" "+await r.text());};
  const addFile=async(kind:string,name:string,data:Uint8Array,type:string,sign_no:number|null,meta:any={})=>{const path=id+"/"+kind+"/"+crypto.randomUUID()+"-"+name.replace(/[^\w.() -]+/g,"_");await putFile(path,data,type);await write("awl_job_files","POST",{job_id:id,kind,sign_no,name,path,type,size:data.length,meta});return path;};
  const event=(text:string)=>write("awl_job_events","POST",{job_id:id,text:text.slice(0,500)});
  const sqft=(w:number,h:number)=>Math.round(w*h/144*10)/10;

  // ---------- CHECK: boxes vs code findings + measurements ----------
  if(action==="check"){
   if(!settings.anthropic_api_key)return reply({error:"No Anthropic API key saved yet."},503);
   const boxes=(Array.isArray(data.boxes)?data.boxes:[]).slice(0,8).map((b:any,i:number)=>({n:Number(b.n)||i+1,prompt:String(b.prompt||"").slice(0,300),w_in:Number(b.w_in)||0,h_in:Number(b.h_in)||0}));
   const events=await read("awl_job_events?select=at,text&job_id=eq."+id+"&order=at.desc,created_at.desc&limit=25");
   const ctx={business:job.business,address:job.address,jurisdiction:job.jurisdiction,zoning:job.zoning,what_they_want:job.what_they_want,sign_kind:job.sign_kind,code_findings:job.code_findings,fill_out:job.fill_out,recent_events:events,measurement_notes:events.filter((e:any)=>/measured/i.test(e.text)).map((e:any)=>e.text)};
   const prompt=`You are the sign-code checker for Atlanta Wholesale LED. JOB: ${JSON.stringify(ctx)}\nPROPOSED SIGNS (inches, from boxes drawn on the storefront photo): ${JSON.stringify(boxes)}\nUsing ONLY the code findings and measurements above (do not invent allowances; if the findings lack a number, say "not in findings" and pass with a note), return ONLY JSON:\n{"boxes":[{"n":1,"type":"channel letters|cabinet|LED screen|pylon face|other","allowed_w_in":n|null,"allowed_h_in":n|null,"allowed_sqft":n|null,"pass":true|false,"fit_w_in":n,"fit_h_in":n,"sqft":n,"notes":"one line"}],"overall":{"combined_sqft":n,"count_ok":true|false,"notes":"one or two lines"},"spec_text":"one line per sign: Sign N — type, W × H in (sq ft), lit/unlit, mounting"}\nfit_w_in/fit_h_in = the largest size inside every rule keeping the drawn aspect ratio (equal to the drawn size when it passes).`;
   const r=await fetch("https://api.anthropic.com/v1/messages",{method:"POST",headers:{"x-api-key":settings.anthropic_api_key,"anthropic-version":"2023-06-01","content-type":"application/json"},body:JSON.stringify({model:settings.ai_model||"claude-sonnet-5-5",max_tokens:1800,messages:[{role:"user",content:prompt}]})});
   if(!r.ok)return reply({error:"Claude request failed",detail:(await r.text()).slice(0,300)},502);
   const out=await r.json();const txt=(out.content||[]).filter((c:any)=>c.type==="text").map((c:any)=>c.text).join("\n");const m=txt.match(/\{[\s\S]*\}/);
   let res:any={};try{res=JSON.parse(m?m[0]:"{}");}catch{return reply({error:"Checker returned no JSON",detail:txt.slice(0,300)},502);}
   return reply({check:res});
  }

  // ---------- RENDER: OpenAI in-painting with the boxes as the mask ----------
  if(action==="render"){
   if(!settings.openai_api_key)return reply({error:"No OpenAI API key saved yet (needed for image generation)."},503);
   const basePath=String(data.base_path||""),maskPath=String(data.mask_path||"");
   if(!basePath.startsWith(id+"/")||!maskPath.startsWith(id+"/"))return reply({error:"Bad paths"},400);
   const boxes=(Array.isArray(data.boxes)?data.boxes:[]).slice(0,8);
   const img=await getBytes(basePath),mask=await getBytes(maskPath);
   const lines=boxes.map((b:any)=>`Sign ${b.n}: ${b.prompt||job.sign_kind||"business sign"} — ${Math.round(b.w_in)} × ${Math.round(b.h_in)} inches${b.text?`, reads "${b.text}"`:""}`).join("\n");
   const prompt=`Photorealistic exterior business signage installed on this real building, in the masked areas only. Match the photo's perspective, lighting, shadows and surface. Keep everything outside the masked areas exactly as is.\nBusiness: ${job.business||""}. Scope: ${job.what_they_want||""}.\n${lines}\nSigns must be crisp, properly proportioned to the stated inches, professionally fabricated (aluminum cabinets, LED faces, clean mounting). No extra signs, no text other than the business name/sign text given.`;
   const fd=new FormData();fd.append("model",settings.openai_image_model||"gpt-image-1");fd.append("prompt",prompt);fd.append("image",new Blob([img],{type:"image/png"}),"base.png");fd.append("mask",new Blob([mask],{type:"image/png"}),"mask.png");fd.append("size",String(data.size||"auto"));fd.append("quality",String(data.quality||"high"));
   const r=await fetch("https://api.openai.com/v1/images/edits",{method:"POST",headers:{Authorization:"Bearer "+settings.openai_api_key},body:fd});
   const out=await r.json().catch(()=>({}));if(!r.ok)return reply({error:"Image generation failed",detail:(out.error?.message||JSON.stringify(out)).slice(0,300)},502);
   const b64=out.data?.[0]?.b64_json;if(!b64)return reply({error:"No image returned"},502);
   const png=bytes(b64);const name=(job.business||"sign").replace(/[^\w]+/g,"_")+"_design_render_v"+Date.now().toString(36).slice(-4)+".png";
   const path=await addFile("render",name,png,"image/png",null,{boxes,from:basePath,prompt:lines});
   await event("Design render made from the storefront photo: "+boxes.map((b:any)=>"Sign "+b.n+" "+Math.round(b.w_in)+"×"+Math.round(b.h_in)+" in").join(", "));
   const s=await store("object/sign/"+bucket+"/"+path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({expiresIn:3600})});
   return reply({ok:true,path,name,url:s.ok?base+"/storage/v1"+(await s.json()).signedURL:null});
  }

  // ---------- PAMPHLET: 7-page PDF in the 599 Whitehall format ----------
  if(action==="pamphlet"){
   const files=await read("awl_job_files?select=id,kind,sign_no,name,path,type,meta&job_id=eq."+id+"&order=created_at.desc");
   const renders=files.filter((f:any)=>f.kind==="render"&&f.type.startsWith("image/"));
   const stages=await read("awl_job_stages?select=stage_no,name,score,total,na&job_id=eq."+id+"&order=stage_no.asc");
   const cf=job.code_findings||{};const fill=Array.isArray(job.fill_out)?job.fill_out:[];const spec=fill.find((r:any)=>r.category==="Sign Design (Sizing)")?.complete||job.what_they_want||"";
   const signs:any[]=Array.isArray(data.signs)&&data.signs.length?data.signs:(renders[0]?.meta?.boxes||[]).map((b:any)=>({n:b.n,title:(b.prompt||job.sign_kind||"Sign"),w_in:b.w_in,h_in:b.h_in,price:null}));
   const pdf=await PDFDocument.create();const font=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
   const W=792,H=612;const ink=rgb(.12,.12,.13),dim=rgb(.45,.45,.48),band=rgb(.16,.16,.18),line=rgb(.85,.85,.87),accent=rgb(.36,.55,.93);
   const today=new Date().toLocaleDateString("en-US",{month:"long",day:"numeric",year:"numeric"});
   let pageNo=0;const total=4+signs.length;
   const clean=(t:any)=>String(t??"").replace(/≤/g,"<=").replace(/≥/g,">=").replace(/→/g,"->").replace(/✓|✔/g,"OK").replace(/✗|✘/g,"X").replace(/[^\x00-\xff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026]/g,"");
   const wrap=(t:string,size:number,width:number,f=font)=>{const words=clean(t).split(/\s+/);const out:string[]=[];let cur="";for(const w of words){const test=cur?cur+" "+w:w;if(f.widthOfTextAtSize(test,size)>width&&cur){out.push(cur);cur=w;}else cur=test;}if(cur)out.push(cur);return out;};
   const text=(p:any,t:string,x:number,y:number,size:number,f=font,color=ink,width?:number)=>{t=clean(t);if(!width){p.drawText(t,{x,y,size,font:f,color});return y-size*1.35;}let yy=y;for(const ln of wrap(t,size,width,f)){p.drawText(ln,{x,y:yy,size,font:f,color});yy-=size*1.35;}return yy;};
   const newPage=(kicker:string,title:string)=>{kicker=clean(kicker);title=clean(title);pageNo++;const p=pdf.addPage([W,H]);p.drawRectangle({x:0,y:H-92,width:W,height:92,color:band});p.drawText(kicker.toUpperCase(),{x:36,y:H-30,size:8,font:bold,color:rgb(.7,.7,.75)});p.drawText(title,{x:36,y:H-62,size:22,font:bold,color:rgb(1,1,1)});p.drawText(String(pageNo).padStart(2,"0"),{x:W-60,y:H-62,size:16,font:bold,color:rgb(.6,.6,.65)});const hdr=clean((job.address||"")+"  |  "+(job.name||""));p.drawText(hdr,{x:W-36-font.widthOfTextAtSize(hdr,8),y:H-30,size:8,font,color:rgb(.7,.7,.75)});
    p.drawText("Atlanta Wholesale LED  |  1810 Auger Dr Ste A, Tucker GA 30084",{x:36,y:24,size:7,font,color:dim});p.drawText(today+"  |  Page "+pageNo+" of "+total,{x:W-36-font.widthOfTextAtSize(today+"  |  Page "+pageNo+" of "+total,7),y:24,size:7,font,color:dim});p.drawText("DESIGN CONCEPT — NOT A PERMIT SUBMISSION",{x:36,y:14,size:6,font:bold,color:dim});return p;};
   const card=(p:any,x:number,y:number,w:number,h:number,title?:string)=>{p.drawRectangle({x,y:y-h,width:w,height:h,borderColor:line,borderWidth:1,color:rgb(.985,.985,.99)});if(title){p.drawRectangle({x,y:y-18,width:w,height:18,color:band});p.drawText(clean(title).toUpperCase(),{x:x+8,y:y-13,size:7,font:bold,color:rgb(1,1,1)});}};
   const embed=async(p:any,f:any,x:number,y:number,w:number,h:number)=>{try{const b=await getBytes(f.path);const im=f.type==="image/png"||f.name.toLowerCase().endsWith(".png")?await pdf.embedPng(b):await pdf.embedJpg(b);const s=Math.min(w/im.width,h/im.height);const dw=im.width*s,dh=im.height*s;p.drawImage(im,{x:x+(w-dw)/2,y:y-h+(h-dh)/2,width:dw,height:dh});}catch{p.drawRectangle({x,y:y-h,width:w,height:h,color:rgb(.93,.93,.94)});p.drawText("render pending",{x:x+w/2-30,y:y-h/2,size:9,font,color:dim});}};
   const money=(n:any)=>n==null||n===""?"—":"$"+Number(n).toLocaleString("en-US");
   // 01 cover
   {const p=newPage("Sign proposal",(job.sign_kind||"Sign")+" Proposal");let y=H-110;y=text(p,job.address||"",36,y,12,bold);y=text(p,(signs.length||1)+" sign"+(signs.length===1?"":"s")+"  |  One project  |  "+(job.business||""),36,y,9,font,dim);
    const cols=Math.min(2,Math.max(1,renders.length));const cw=(W-72-12*(cols-1))/cols;for(let i=0;i<Math.min(2,renders.length);i++)await embed(p,renders[i],36+i*(cw+12),y-6,cw,200);y-=226;
    card(p,36,y,230,70,"Prepared by");text(p,"Atlanta Wholesale LED",44,y-34,10,bold);text(p,"1810 Auger Dr Ste A, Tucker GA 30084",44,y-48,7,font,dim);
    card(p,278,y,230,70,"Prepared for");text(p,job.client_name||"—",286,y-34,10,bold);text(p,(job.business||"")+"  ·  "+(job.jurisdiction||""),286,y-48,7,font,dim,214);
    card(p,520,y,236,70,"Project total");text(p,money(job.total_cost),528,y-38,16,bold);text(p,job.deposit_amount?"50% deposit: "+money(job.deposit_amount):"pricing to follow",528,y-54,7,font,dim);}
   // per sign
   for(const s of signs){const p=newPage("Proposed sign  |  "+(job.jurisdiction||""),"Sign "+s.n+" — "+(s.w_in?Math.round(s.w_in)+" × "+Math.round(s.h_in)+" in":s.title));const r=renders.find((f:any)=>f.sign_no===s.n)||renders[0];await embed(p,r,36,H-110,470,300);
    card(p,520,H-110,236,120,"Sign specification");text(p,"SIGN TYPE",528,H-140,6,bold,dim);text(p,String(s.title||job.sign_kind||"—"),528,H-152,10,bold,ink,220);text(p,"DIMENSIONS",528,H-172,6,bold,dim);text(p,s.w_in?Math.round(s.w_in)+" × "+Math.round(s.h_in)+" in  ·  "+sqft(s.w_in,s.h_in)+" sq ft":"to be field-verified",528,H-184,10,bold);text(p,"QUOTE",528,H-204,6,bold,dim);text(p,money(s.price),528,H-216,10,bold);
    card(p,36,H-424,720,70,"Cabinet / mounting");text(p,s.notes||"Aluminum cabinet · LED illumination · wall/pylon mounted per site conditions · field verify before fabrication.",44,H-450,8,font,ink,700);}
   // code & notes
   {const p=newPage((job.jurisdiction||"")+"  |  Permit","Code & notes");const b=(cf.bullets||[]).slice(0,8);let y=H-110;card(p,36,y,350,H-170,"Code basis");let yy=y-30;for(const x of b.slice(0,4)){yy=text(p,x.label,44,yy,8,bold,ink,330);yy=text(p,x.text,44,yy,7,font,dim,330)-4;}
    card(p,400,y,356,H-170,"Display rules / permit review");yy=y-30;for(const x of b.slice(4,8)){yy=text(p,x.label,408,yy,8,bold,ink,336);yy=text(p,x.text,408,yy,7,font,dim,336)-4;}if(b.length<5)text(p,"Permit path: "+(job.permit_status||"not started")+"  ·  Office: "+(job.permit_office||"—"),408,y-34,7,font,dim,336);}
   // combined area and pricing
   {const p=newPage("Project pricing  |  Allowance check","Combined area and pricing");let y=H-110;const n=Math.max(1,signs.length);const cw=(720-12*(n-1))/n;signs.forEach((s,i)=>{card(p,36+i*(cw+12),y,cw,60);text(p,"SIGN "+s.n+"  ·  "+(s.w_in?Math.round(s.w_in)+" × "+Math.round(s.h_in)+" in  ·  "+sqft(s.w_in,s.h_in)+" sq ft":"—"),44+i*(cw+12),y-18,7,bold,dim);text(p,money(s.price),44+i*(cw+12),y-44,16,bold);});y-=76;
    p.drawRectangle({x:36,y:y-40,width:720,height:40,color:band});text(p,"TOTAL PROJECT PRICE  "+money(job.total_cost),44,y-18,10,bold,rgb(1,1,1));const comb=signs.reduce((a,s)=>a+sqft(s.w_in||0,s.h_in||0),0);text(p,comb+" sq ft combined"+(job.deposit_amount?"  |  50% deposit: "+money(job.deposit_amount):""),44,y-32,8,font,rgb(.8,.8,.85));y-=56;
    const rows=(data.check?.boxes||[]).map((c:any)=>["Sign "+c.n+" size",Math.round(c.fit_w_in||0)+" × "+Math.round(c.fit_h_in||0)+" in · "+(c.sqft||"")+" sq ft",c.allowed_sqft?"≤ "+c.allowed_sqft+" sq ft":(c.allowed_w_in?"≤ "+c.allowed_w_in+" × "+c.allowed_h_in+" in":"not in findings"),c.pass?"Pass":"Shrink to fit"]);if(data.check?.overall)rows.push(["Combined",(data.check.overall.combined_sqft||comb)+" sq ft",data.check.overall.count_ok?"count ok":"count cap","—"]);
    const colsX=[36,236,436,636];const colsW=[200,200,200,120];p.drawRectangle({x:36,y:y-18,width:720,height:18,color:rgb(.93,.93,.95)});["CASE","PROPOSED","ALLOWANCE / REQUIREMENT","STATUS"].forEach((t,i)=>text(p,t,colsX[i]+6,y-12,6,bold,dim));y-=18;for(const r of rows){p.drawRectangle({x:36,y:y-22,width:720,height:22,borderColor:line,borderWidth:.5});r.forEach((t:string,i:number)=>text(p,String(t),colsX[i]+6,y-14,7,i===3?bold:font,i===3&&/pass/i.test(t)?rgb(.1,.6,.3):ink,colsW[i]-8));y-=22;}
    if(data.check?.overall?.notes)text(p,String(data.check.overall.notes),36,y-14,7,font,dim,720);}
   // remaining inputs
   {const p=newPage("Fabrication  |  Permit  |  Handoff","The exact remaining inputs");let y=H-110;const todo=(job.todo||[]).filter((t:any)=>!t.done).slice(0,8);p.drawRectangle({x:36,y:y-18,width:720,height:18,color:rgb(.93,.93,.95)});text(p,"WHO / RECORD",42,y-12,6,bold,dim);text(p,"WHAT IS STILL NEEDED",236,y-12,6,bold,dim);y-=18;for(const t of todo){p.drawRectangle({x:36,y:y-26,width:720,height:26,borderColor:line,borderWidth:.5});text(p,t.who||"Kusha",42,y-16,8,bold);text(p,t.text,236,y-16,7,font,ink,510);y-=26;}
    card(p,36,y-16,720,40,"Next handoff");text(p,job.next_action||"—",44,y-44,8,font,ink,700);}
   // evidence
   {const p=newPage("Project evidence  |  Recorded sources","Evidence and next permit package");let y=H-110;card(p,36,y,350,300,"Final package map");const pk=["Project / site — address, parcel, jurisdiction","Measured elevation — field-check mounting zones","Sign detail — cabinet, faces, dimensions, material, projection","Construction — attachment, electrical","Compliance — area, frontage, certification","Site / evidence — photos, location plan, owner authorization"];let yy=y-30;pk.forEach((t,i)=>{yy=text(p,String(i+1).padStart(2,"0")+"  "+t,44,yy,8,font,ink,330)-4;});
    card(p,400,y,356,300,"Source register");yy=y-30;for(const s of (cf.sources||[]).slice(0,8)){yy=text(p,"S  "+s.label,408,yy,8,bold,ink,336);yy=text(p,s.url||"",408,yy,6,font,accent,336)-4;}}
   const out=await pdf.save();const name=(job.business||"sign").replace(/[^\w]+/g,"_")+"_Design_Pamphlet_draft.pdf";
   const path=await addFile("pamphlet",name,out,"application/pdf",null,{generated:true,signs});
   await event("Pamphlet draft generated: "+name+" ("+total+" pages)");
   const s=await store("object/sign/"+bucket+"/"+path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({expiresIn:3600})});
   return reply({ok:true,path,name,pages:total,url:s.ok?base+"/storage/v1"+(await s.json()).signedURL:null});
  }
  return reply({error:"Unknown action"},400);
 }catch(e){return reply({error:"Design unavailable",detail:String(e?.message||e).slice(0,300)},503);}
});
