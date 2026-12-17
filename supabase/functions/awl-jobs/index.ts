// awl-jobs — the sign-job CRM API. Staff session token (browser) or x-awl-key header (Claude, scheduled sweep).
const origin = new Set(["https://atlantawholesaleled.com","https://www.atlantawholesaleled.com"]);
const enc=new TextEncoder();
const bytes=(s:string)=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
const bucket="awl-job-files";
const STAGES=[[1,"Intake",10,"Kusha"],[2,"Feasibility",6,"Claude"],[3,"Design",4,"ChatGPT"],[4,"Pricing",3,"Kusha"],[5,"Approval · deposit · landlord",4,"Customer"],[6,"Permit",5,"Claude"],[7,"Build · install",4,"Installer"]] as const;
const jobFields=["name","business","jurisdiction","address","parcel","zoning","permit_office","permit_portal_url","client_name","client_phone","client_email","what_they_want","sign_kind","stage_no","stage_name","owner_now","next_action","feasibility_verdict","installer_price","total_cost","deposit_amount","deposit_paid","deposit_paid_on","payment_method","balance_paid_on","approval_email_date","landlord_ok","permit_status","permit_no","permit_submitted_on","permit_approved_on","install_date","installed","fill_out","todo","code_findings","na_items","files_pending","notion_page_id","last_ai_update","must"];
const stageFields=["name","score","total","na","owner","say_this","items","then_text"];
const kinds=new Set(["before","measure","render","zone","pamphlet","permit_package","landlord","sealed","spec","vector","license","siteplan","after","other"]);
const types:Record<string,string>={png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",webp:"image/webp",gif:"image/gif",pdf:"application/pdf",zip:"application/zip",svg:"image/svg+xml"};
const slugify=(s:string)=>s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,80);
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

Deno.serve(async (req:Request)=>{
 const site=req.headers.get("Origin")||"";
 const h:Record<string,string>={"Cache-Control":"private, no-store","Content-Type":"application/json","Vary":"Origin","X-Content-Type-Options":"nosniff"};
 if(origin.has(site))Object.assign(h,{"Access-Control-Allow-Origin":site,"Access-Control-Allow-Headers":"content-type, x-awl-key","Access-Control-Allow-Methods":"POST, OPTIONS"});
 const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:h});
 if(site&&!origin.has(site))return reply({error:"Origin not allowed"},403);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:h});
 if(req.method!=="POST")return reply({error:"POST required"},405);
 const unauth=()=>reply({error:"Staff sign-in required"},401);
 const body=await req.text();
 if(body.length>400000)return reply({error:"Too large"},413);
 let data:any; try{data=JSON.parse(body);}catch{return reply({error:"Bad JSON"},400);}
 const action=String(data.action||"");
 const base=Deno.env.get("SUPABASE_URL"), service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!base||!service)return reply({error:"Configuration unavailable"},503);
 const sb=(path:string,init:RequestInit={})=>fetch(base+"/rest/v1/"+path,{...init,headers:{apikey:service,Authorization:"Bearer "+service,"Content-Type":"application/json",...(init.headers||{})},cache:"no-store"});
 const read=async(path:string)=>{const r=await sb(path);if(!r.ok)throw Error("read "+path+" "+r.status);return r.json();};
 const write=async(path:string,method:string,payload:unknown,prefer="return=representation")=>{const r=await sb(path,{method,body:JSON.stringify(payload),headers:{Prefer:prefer}});if(!r.ok)throw Error("write "+path+" "+r.status+" "+await r.text());return prefer.includes("representation")?r.json():null;};
 const store=(path:string,init:RequestInit={})=>fetch(base+"/storage/v1/"+path,{...init,headers:{apikey:service,Authorization:"Bearer "+service,...(init.headers||{})}});
 const settings=Object.fromEntries((await read("awl_settings?select=key,value&key=in.(session_secret,admin_email,jobs_api_key,resend_api_key,from_email,reply_to)")).map((r:{key:string,value:string})=>[r.key,r.value]));

 // --- public intake (no auth) ---
 if(action==="intake"){
  if(typeof data.website==="string"&&data.website)return reply({ok:true}); // honeypot
  const f=(k:string,max:number)=>typeof data[k]==="string"?data[k].trim().slice(0,max):"";
  const business=f("business",120), address=f("address",240), client=f("client_name",120), phone=f("client_phone",40), email=f("client_email",254), want=f("what_they_want",3000), kind=f("sign_kind",80);
  if(!business||!address||!(phone||email))return reply({error:"Business, address and a phone or email are required"},400);
  // flood guard: the public form creates real jobs, so cap it (10 per hour overall)
  const recent=await read("awl_job_events?select=id&text=like.Job%20started%20from%20the%20intake%20form*&created_at=gte."+new Date(Date.now()-3600000).toISOString()+"&limit=20");
  if(recent.length>=10)return reply({error:"Too many requests right now — please call (678) 462-8061."},429);
  const slug=slugify(business+"-"+address.split(",")[0])+"-"+Date.now().toString(36).slice(-4);
  const [job]=await write("awl_jobs","POST",{slug,name:business,business,address,client_name:client,client_phone:phone,client_email:email,what_they_want:want,sign_kind:kind,owner_now:"Claude",next_action:"Claude: build the card, name it Business · Jurisdiction, run the study",fill_out:defaultFillOut({business,address,client,phone,email,want}),todo:[{who:"Claude",text:"score the intake, find the jurisdiction, start the study",done:false}]});
  await seedStages(job.id);
  await write("awl_job_events","POST",{job_id:job.id,text:"Job started from the intake form: "+business+", "+address},"return=minimal");
  // tell the office a lead landed (best effort — the job exists either way)
  try{const to=settings.reply_to||settings.from_email;if(settings.resend_api_key&&settings.from_email&&to){const text="New sign request from the website form.\n\nBusiness: "+business+"\nAddress: "+address+"\nContact: "+(client||"—")+" · "+(phone||"—")+" · "+(email||"—")+"\nSign type: "+(kind||"—")+"\n\nWhat they want:\n"+(want||"—")+"\n\nOpen the job: https://atlantawholesaleled.com/jobs.html?job="+job.slug;await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+settings.resend_api_key,"Content-Type":"application/json"},body:JSON.stringify({from:settings.from_email,to:[to.replace(/.*<([^>]+)>.*/,"$1")],subject:"New sign request — "+business+" ("+address.split(",")[0]+")",text})});}}catch{}
  // start the feasibility study in the background so the card is ready when someone opens it (the result still waits for a Yes)
  try{if(settings.jobs_api_key){const p=fetch(base+"/functions/v1/awl-jobs-ai",{method:"POST",headers:{"Content-Type":"application/json","x-awl-key":settings.jobs_api_key},body:JSON.stringify({action:"chat",id:job.id,task_key:"must-findings",provider:"claude",text:"@must:findings"})}).then(async r=>{if(r.ok)await write("awl_job_events","POST",{job_id:job.id,text:"Claude ran the feasibility study automatically — open Code findings → Claude in Must-haves to review and file it"},"return=minimal");}).catch(()=>{});const rt=(globalThis as any).EdgeRuntime;if(rt&&typeof rt.waitUntil==="function")rt.waitUntil(p);}}catch{}
  return reply({ok:true,slug:job.slug});
 }

 // --- auth: API key or staff session ---
 let authed=false;
 const key=req.headers.get("x-awl-key")||data.key;
 if(typeof key==="string"&&settings.jobs_api_key&&key.length===settings.jobs_api_key.length&&key===settings.jobs_api_key)authed=true;
 if(!authed){
  try{const token=data.token;
   if(typeof token!=="string"||!/^([\w-]{10,1500})\.([\w-]{43})$/.test(token))return unauth();
   const [p,s]=token.split(".");const identity=JSON.parse(new TextDecoder().decode(bytes(p)));
   if(typeof identity.email!=="string"||!Number.isFinite(identity.exp)||identity.exp<=Date.now())return unauth();
   if(!settings.session_secret||!settings.admin_email||identity.email.toLowerCase()!==settings.admin_email.toLowerCase())return unauth();
   const k=await crypto.subtle.importKey("raw",enc.encode(settings.session_secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
   if(!await crypto.subtle.verify("HMAC",k,bytes(s),enc.encode(p)))return unauth();
   authed=true;
  }catch{return unauth();}
 }

 try{
  const jobId=async()=>{
   if(typeof data.id==="string"&&uuid.test(data.id))return data.id;
   if(typeof data.slug==="string"&&/^[a-z0-9-]{3,80}$/.test(data.slug)){const r=await read("awl_jobs?select=id&slug=eq."+data.slug);if(r.length)return r[0].id;}
   throw Error("Job not found");
  };
  const pick=(src:any,allowed:readonly string[])=>{const o:Record<string,unknown>={};for(const k of allowed)if(k in src)o[k]=src[k];return o;};

  if(action==="ai_keys"){
   const rows=await read("awl_settings?select=key,value&key=in.(anthropic_api_key,openai_api_key,ai_model,openai_model)");
   const have=Object.fromEntries(rows.map((r:any)=>[r.key,typeof r.value==="string"&&r.value.length>8?("…"+r.value.slice(-4)):""]));
   return reply({keys:{anthropic_api_key:have.anthropic_api_key||"",openai_api_key:have.openai_api_key||""},models:{ai_model:rows.find((r:any)=>r.key==="ai_model")?.value||"",openai_model:rows.find((r:any)=>r.key==="openai_model")?.value||""}});
  }
  if(action==="set_ai_key"){
   const k=String(data.key_name||"");if(!["anthropic_api_key","openai_api_key","ai_model","openai_model","google_client_id","google_client_secret"].includes(k))return reply({error:"Unknown setting"},400);
   const v=typeof data.value==="string"?data.value.trim():"";if(!v||v.length>400||/\s/.test(v))return reply({error:"Paste the key with no spaces"},400);
   if(k==="anthropic_api_key"&&!v.startsWith("sk-ant-"))return reply({error:"That doesn't look like an Anthropic key (starts with sk-ant-)"},400);
   if(k==="openai_api_key"&&!v.startsWith("sk-"))return reply({error:"That doesn't look like an OpenAI key (starts with sk-)"},400);
   await write("awl_settings?on_conflict=key","POST",{key:k,value:v},"resolution=merge-duplicates,return=minimal");
   return reply({ok:true,key_name:k,tail:"…"+v.slice(-4)});
  }
  if(action==="list"){
   const jobs=await read("awl_jobs?select=id,slug,name,business,jurisdiction,address,client_name,status,stage_no,stage_name,owner_now,next_action,permit_status,files_pending,total_cost,installer_price,deposit_amount,deposit_paid,balance_paid_on,install_date,updated_at&order=updated_at.desc&limit=500");
   const stages=await read("awl_job_stages?select=job_id,stage_no,name,score,total,na&order=stage_no.asc&limit=5000");
   const unread=await read("awl_messages?select=job_id&direction=eq.in&is_read=eq.false&job_id=not.is.null&limit=2000");
   const un:Record<string,number>={};for(const m of unread)un[m.job_id]=(un[m.job_id]||0)+1;
   for(const j of jobs){j.stages=stages.filter((s:any)=>s.job_id===j.id);j.unread=un[j.id]||0;}
   return reply({jobs,now:new Date().toISOString()});
  }
  if(action==="get"){
   const id=await jobId();
   const [job]=await read("awl_jobs?select=*&id=eq."+id);
   if(!job)return reply({error:"Job not found"},404);
   job.stages=await read("awl_job_stages?select=*&job_id=eq."+id+"&order=stage_no.asc");
   job.events=await read("awl_job_events?select=id,at,text,created_at&job_id=eq."+id+"&order=at.desc,created_at.desc&limit=500");
   const files=await read("awl_job_files?select=id,kind,sign_no,name,path,type,size,meta,created_at&job_id=eq."+id+"&order=kind.asc,sign_no.asc,created_at.asc&limit=500");
   if(files.length){
    let signed:any[]=[];
    try{const r=await store("object/sign/"+bucket,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({expiresIn:3600,paths:files.map((f:any)=>f.path)})});if(r.ok)signed=await r.json();}catch{}
    const byPath=new Map(signed.filter((x:any)=>x&&x.signedURL).map((x:any)=>[String(x.path).replace(/^\/+/,""),x.signedURL]));
    for(const f of files){
     let u=byPath.get(f.path);
     if(!u){const r=await store("object/sign/"+bucket+"/"+f.path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({expiresIn:3600})});u=r.ok?(await r.json()).signedURL:null;}
     f.url=u?base+"/storage/v1"+u:null;
    }
   }
   job.files=files;
   return reply({job});
  }
  if(action==="create"){
   const fields=pick(data,jobFields);
   if(typeof fields.name!=="string"||!(fields.name as string).trim())return reply({error:"Name required"},400);
   const slug=typeof data.slug==="string"&&/^[a-z0-9-]{3,80}$/.test(data.slug)?data.slug:slugify(fields.name as string);
   const [job]=await write("awl_jobs","POST",{...fields,slug});
   await seedStages(job.id,Array.isArray(data.stages)?data.stages:[]);
   await write("awl_job_events","POST",{job_id:job.id,at:data.event_at||undefined,text:data.event||("Job started: "+job.name)},"return=minimal");
   return reply({ok:true,id:job.id,slug:job.slug});
  }
  if(action==="save"){
   const id=await jobId();const fields=pick(data,jobFields);
   if(!Object.keys(fields).length&&!data.event)return reply({error:"Nothing to save"},400);
   if(Object.keys(fields).length)await write("awl_jobs?id=eq."+id,"PATCH",fields,"return=minimal");
   if(typeof data.event==="string"&&data.event.trim())await write("awl_job_events","POST",{job_id:id,at:data.event_at||undefined,text:data.event.trim().slice(0,500)},"return=minimal");
   return reply({ok:true});
  }
  if(action==="stage"){
   const id=await jobId();const n=Number(data.stage_no);
   if(!(n>=1&&n<=7))return reply({error:"stage_no 1–7"},400);
   const fields=pick(data,stageFields);
   await write("awl_job_stages?on_conflict=job_id,stage_no","POST",{job_id:id,stage_no:n,name:STAGES[n-1][1],...fields},"resolution=merge-duplicates,return=minimal");
   return reply({ok:true});
  }
  if(action==="event"){
   const id=await jobId();const text=String(data.text||"").trim().slice(0,500);
   if(!text)return reply({error:"Text required"},400);
   await write("awl_job_events","POST",{job_id:id,at:data.at||undefined,text},"return=minimal");
   return reply({ok:true});
  }
  if(action==="upload"){
   const id=await jobId();const name=String(data.name||"").replace(/[^\w.() -]+/g,"_").slice(0,200);
   const ext=name.split(".").pop()?.toLowerCase()||"";const type=types[ext];
   if(!name||!type||!kinds.has(data.kind))return reply({error:"Unsupported file"},400);
   const path=id+"/"+data.kind+"/"+crypto.randomUUID()+"-"+name;
   const r=await store("object/upload/sign/"+bucket+"/"+path,{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"});
   if(!r.ok)throw Error("sign upload "+r.status+" "+await r.text());
   const {url}=await r.json();
   return reply({ok:true,path,type,put:base+"/storage/v1"+url});
  }
  if(action==="upload_done"){
   const id=await jobId();const path=String(data.path||"");
   if(!path.startsWith(id+"/"))return reply({error:"Bad path"},400);
   const name=String(data.name||path.split("/").pop()).slice(0,200), kind=kinds.has(data.kind)?data.kind:"other";
   const ext=name.split(".").pop()?.toLowerCase()||"";
   await write("awl_job_files?on_conflict=path","POST",{job_id:id,kind,sign_no:Number.isInteger(data.sign_no)?data.sign_no:null,name,path,type:types[ext]||"application/octet-stream",size:Number.isInteger(data.size)?data.size:null},"resolution=merge-duplicates,return=minimal");
   if(data.event!==false)await write("awl_job_events","POST",{job_id:id,text:(kindLabel(kind))+" added: "+name},"return=minimal");
   return reply({ok:true});
  }
  if(action==="file_meta"){
   if(typeof data.file_id!=="string"||!uuid.test(data.file_id))return reply({error:"file_id"},400);
   const meta=data.meta&&typeof data.meta==="object"?data.meta:{};
   await write("awl_job_files?id=eq."+data.file_id,"PATCH",{meta},"return=minimal");
   return reply({ok:true});
  }
  if(action==="file_delete"){
   if(typeof data.file_id!=="string"||!uuid.test(data.file_id))return reply({error:"file_id"},400);
   const [f]=await read("awl_job_files?select=path&id=eq."+data.file_id);
   if(f){await store("object/"+bucket,{method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({prefixes:[f.path]})});await write("awl_job_files?id=eq."+data.file_id,"DELETE",{},"return=minimal");}
   return reply({ok:true});
  }
  if(action==="daily"){
   if(!(typeof key==="string"&&key===settings.jobs_api_key))return reply({error:"API key only"},403);
   const jobs=await read("awl_jobs?select=id,slug,name,status,permit_status,permit_submitted_on,permit_office,todo,updated_at&status=neq.Completed&limit=500");
   const today=new Date();const bizDays=(from:string)=>{let d=new Date(from+"T12:00:00Z"),n=0;while(d<today){d=new Date(d.getTime()+86400000);const w=d.getUTCDay();if(w!==0&&w!==6)n++;}return n;};
   const out:any[]=[];
   for(const j of jobs){
    const todo=Array.isArray(j.todo)?j.todo:[];
    if(j.permit_status==="Pending Approval"&&/^\d{4}-\d{2}-\d{2}/.test(String(j.permit_submitted_on||""))&&bizDays(String(j.permit_submitted_on).slice(0,10))>=4){
     const has=todo.some((t:any)=>!t.done&&/follow[- ]?up.*permit|permit.*follow[- ]?up/i.test(String(t.text||"")));
     const ev=await read("awl_job_events?select=id&job_id=eq."+j.id+"&text=ilike.*follow*&at=gte."+new Date(today.getTime()-6*86400000).toISOString().slice(0,10)+"&limit=1");
     if(!has&&!ev.length){todo.push({who:"Claude",text:"follow up with the permit office — submitted "+bizDays(String(j.permit_submitted_on).slice(0,10))+" business days ago, no decision filed",done:false});await write("awl_jobs?id=eq."+j.id,"PATCH",{todo},"return=minimal");await write("awl_job_events","POST",{job_id:j.id,text:"Permit follow-up is due (no decision after 4 business days) — To-Do added"},"return=minimal");out.push({job:j.name,added:"permit follow-up"});}
    }
   }
   return reply({ok:true,checked:jobs.length,changes:out});
  }
  if(action==="delete_job"){
   const id=await jobId();
   const files=await read("awl_job_files?select=path&job_id=eq."+id);
   if(files.length)await store("object/"+bucket,{method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({prefixes:files.map((f:any)=>f.path)})});
   await write("awl_jobs?id=eq."+id,"DELETE",{},"return=minimal");
   return reply({ok:true});
  }
  return reply({error:"Unknown action"},400);
 }catch(e){return reply({error:"Jobs unavailable",detail:String(e?.message||e).slice(0,300)},503);}

 async function seedStages(id:string,given:any[]=[]){
  const rows=STAGES.map(([n,name,total,owner])=>{const g=given.find((x:any)=>Number(x?.stage_no)===n)||{};return {job_id:id,stage_no:n,name,total,owner,score:0,...pick2(g)};});
  await write("awl_job_stages?on_conflict=job_id,stage_no","POST",rows,"resolution=merge-duplicates,return=minimal");
 }
 function pick2(g:any){const o:Record<string,unknown>={};for(const k of stageFields)if(k in g)o[k]=g[k];return o;}
});
function kindLabel(k:string){return ({before:"Before photo",measure:"Measurement photo",render:"Render",zone:"Zone markup",pamphlet:"Pamphlet",permit_package:"Permit package",landlord:"Landlord letter",sealed:"Sealed permit",spec:"Spec sheet",vector:"Vector package",license:"Business license",siteplan:"Site plan",after:"After photo",other:"File"} as Record<string,string>)[k]||"File";}
function defaultFillOut(d:{business:string,address:string,client:string,phone:string,email:string,want:string}){
 return [
  {category:"Client",complete:d.client,pending:d.client?"":"needed"},
  {category:"Email",complete:d.email,pending:d.email?"":"needed"},
  {category:"Phone",complete:d.phone,pending:d.phone?"":"needed"},
  {category:"Business",complete:d.business,pending:""},
  {category:"Address",complete:d.address,pending:""},
  {category:"Sign Design (Sizing)",complete:d.want,pending:"type · size · where, per sign"},
  {category:"Sign Cost (Our Cost)",complete:"",pending:"installer price — Coral"},
  {category:"Customer Price (Their Cost)",complete:"",pending:""},
  {category:"Lowest we can offer Customer",complete:"",pending:""},
  {category:"Jurisdiction / Zoning",complete:"",pending:"from the study"},
  {category:"Permit Office",complete:"",pending:"from the study"}];
}
