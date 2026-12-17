// awl-notion-sync — one-way sync from Pat's Notion "Sign Projects" board into the site's jobs.
// Site wins: Notion only fills blanks. Files are copied once (by name) and sorted by kind (name rules, then Claude reads the file when unsure).
// actions: status · sync {job_id?} (linked pages; also discovers new cards created after notion_sync_since) · link {job_id,page} · unlink {job_id,page}
const origin = new Set(["https://atlantawholesaleled.com","https://www.atlantawholesaleled.com"]);
const enc=new TextEncoder();
const bytes=(s:string)=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
const bucket="awl-job-files";
const DB_ID="225a15f8dacc802581a4d3143fc5a6e6"; // Pat's Sign Projects database
const NOTION_VER="2022-06-28";
const types:Record<string,string>={png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",webp:"image/webp",gif:"image/gif",pdf:"application/pdf",zip:"application/zip",svg:"image/svg+xml",heic:"image/heic"};
const KINDS=["before","measure","render","zone","pamphlet","permit_package","landlord","sealed","spec","vector","license","siteplan","after","other"];
const KIND_LABEL:Record<string,string>={before:"Before photo",measure:"Measurement photo",render:"Render",zone:"Zone markup",pamphlet:"Pamphlet",permit_package:"Permit package",landlord:"Landlord letter",sealed:"Sealed permit",spec:"Spec sheet",vector:"Vector package",license:"Business license",siteplan:"Site plan",after:"After photo",other:"File"};
const STAGES=[[1,"Intake",10,"Kusha"],[2,"Feasibility",6,"Claude"],[3,"Design",4,"ChatGPT"],[4,"Pricing",3,"Kusha"],[5,"Approval · deposit · landlord",4,"Customer"],[6,"Permit",5,"Claude"],[7,"Build · install",4,"Installer"]] as const;
const slugify=(s:string)=>s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,70);
const pid=(s:string)=>String(s||"").replace(/-/g,"").match(/[a-f0-9]{32}/)?.[0]||"";
const dashed=(p:string)=>p.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,"$1-$2-$3-$4-$5");

// property → job field (fill blanks only)
const PROP_MAP:[string,string][]=[["Address","address"],["Client","client_name"],["Phone","client_phone"],["Email","client_email"],["What they want","what_they_want"],["Jurisdiction","jurisdiction"],["Parcel #","parcel"],["Zoning","zoning"],["Permit #","permit_no"],["Installer price","installer_price"],["Total Project Cost","total_cost"],["Deposit Amount","deposit_amount"],["Deposit Paid","deposit_paid"],["Approval email date","approval_email_date"],["Permit Submission Date","permit_submitted_on"],["Permit Approval Date","permit_approved_on"],["Installation Date","install_date"],["Balance paid on","balance_paid_on"],["Installed","installed"],["Feasibility verdict","feasibility_verdict"],["Next action","next_action"],["Permit Status","permit_status"]];
const FILE_PROPS:[string,string][]=[["Storefront photo","before"],["Design pamphlet","pamphlet"],["Feasibility study","other"],["Landlord OK","landlord"],["Sealed permit","sealed"],["Spec sheet","spec"],["SVG / vector package","vector"]];

function ruleKind(name:string,type:string):string|null{
 const n=name.toLowerCase();const img=type.startsWith("image/");const pdf=type==="application/pdf";
 if(/\.(svg|ai|eps)$/.test(n))return "vector";
 if(/sealed|approved[_ -]?permit|permit[_ -]?approv/.test(n))return "sealed";
 if(/permit[_ -]?package|permit[_ -]?pkg|submittal/.test(n))return "permit_package";
 if(/licen[sc]e|occupational|tax[_ -]?cert|bis_lisc|business[_ -]?lic/.test(n))return "license";
 if(/landlord|authori[sz]ation|owner[_ -]?letter|owner[_ -]?consent/.test(n))return "landlord";
 if(/plat|site[_ -]?plan|survey|row/.test(n)&&pdf)return "siteplan";
 if(/spec/.test(n))return "spec";
 if(/catalog|datasheet|data[_ -]?sheet|brochure/.test(n))return "other";
 if(pdf&&/pamphlet|proposal|design|rendering|concept|presentation|quote|estimate/.test(n))return "pamphlet";
 if(img&&/render|mockup|mock-up|concept|design|proposal/.test(n))return "render";
 if(img&&/after|installed|final/.test(n))return "after";
 if(img&&/measure|tape|dimension|_\d+x\d+|\d+in\b/.test(n))return "measure";
 if(img&&/\bbefore\b|exist|current/.test(n))return "before";
 return null;
}

Deno.serve(async (req:Request)=>{
 const site=req.headers.get("Origin")||"";
 const h:Record<string,string>={"Cache-Control":"private, no-store","Content-Type":"application/json","Vary":"Origin","X-Content-Type-Options":"nosniff"};
 if(origin.has(site))Object.assign(h,{"Access-Control-Allow-Origin":site,"Access-Control-Allow-Headers":"content-type, x-awl-key","Access-Control-Allow-Methods":"POST, OPTIONS"});
 const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:h});
 if(site&&!origin.has(site))return reply({error:"Origin not allowed"},403);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:h});
 if(req.method!=="POST")return reply({error:"POST required"},405);
 const unauth=()=>reply({error:"Staff sign-in required"},401);
 const body=await req.text(); if(body.length>100000)return reply({error:"Too large"},413);
 let data:any; try{data=JSON.parse(body);}catch{return reply({error:"Bad JSON"},400);}
 const base=Deno.env.get("SUPABASE_URL"), service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!base||!service)return reply({error:"Configuration unavailable"},503);
 const sb=(path:string,init:RequestInit={})=>fetch(base+"/rest/v1/"+path,{...init,headers:{apikey:service,Authorization:"Bearer "+service,"Content-Type":"application/json",...(init.headers||{})},cache:"no-store"});
 const read=async(path:string)=>{const r=await sb(path);if(!r.ok)throw Error("read "+path+" "+r.status);return r.json();};
 const write=async(path:string,method:string,payload:unknown,prefer="return=minimal")=>{const r=await sb(path,{method,body:JSON.stringify(payload),headers:{Prefer:prefer}});if(!r.ok)throw Error("write "+path+" "+r.status+" "+(await r.text()).slice(0,200));return prefer.includes("representation")?r.json():null;};
 const store=(path:string,init:RequestInit={})=>fetch(base+"/storage/v1/"+path,{...init,headers:{apikey:service,Authorization:"Bearer "+service,...(init.headers||{})}});
 const settings=Object.fromEntries((await read("awl_settings?select=key,value&key=in.(session_secret,admin_email,jobs_api_key,notion_token,notion_sync_since,anthropic_api_key,ai_model)")).map((r:{key:string,value:string})=>[r.key,r.value]));
 // Notion integration webhook (no site auth): first call carries verification_token; later calls are HMAC-signed with it
 if(data&&typeof data==="object"&&(typeof data.verification_token==="string"||(typeof data.type==="string"&&data.entity))){
  if(typeof data.verification_token==="string"){await (async()=>{const r=await sb("awl_settings?on_conflict=key",{method:"POST",body:JSON.stringify({key:"notion_webhook_token",value:data.verification_token}),headers:{Prefer:"resolution=merge-duplicates,return=minimal"}});if(!r.ok)throw Error("store token");})().catch(()=>{});return reply({ok:true});}
  const [tokRow]=await read("awl_settings?select=value&key=eq.notion_webhook_token");const sig=req.headers.get("x-notion-signature")||"";
  if(tokRow?.value){const k=await crypto.subtle.importKey("raw",enc.encode(tokRow.value),{name:"HMAC",hash:"SHA-256"},false,["sign"]);const mac=new Uint8Array(await crypto.subtle.sign("HMAC",k,enc.encode(body)));const hex="sha256="+Array.from(mac).map(b=>b.toString(16).padStart(2,"0")).join("");if(hex!==sig)return reply({error:"bad signature"},401);}
  const p=pid(String(data.entity?.id||""));if(!p)return reply({ok:true,ignored:true});
  const parentId=pid(String(data.data?.parent?.id||data.data?.parent?.data_source_id||""));
  // queue the work: run the sync for that page (or discovery for a new card) via our own API key, and ack Notion fast
  const [k]=await read("awl_settings?select=value&key=eq.jobs_api_key");const links=await read("awl_notion_links?select=job_id&page_id=eq."+p);
  const jobId=links[0]?.job_id;const payload=jobId?{action:"sync",job_id:jobId}:{action:"sync"};
  fetch(base+"/functions/v1/awl-notion-sync",{method:"POST",headers:{"Content-Type":"application/json","x-awl-key":k?.value||""},body:JSON.stringify(payload)}).catch(()=>{});
  return reply({ok:true,queued:jobId?"page":"discover",parent:parentId||null});
 }
 let authed=false;const key=req.headers.get("x-awl-key")||data.key;
 if(typeof key==="string"&&settings.jobs_api_key&&key===settings.jobs_api_key)authed=true;
 if(!authed){try{const token=data.token;if(typeof token!=="string"||!/^([\w-]{10,1500})\.([\w-]{43})$/.test(token))return unauth();const [p,s]=token.split(".");const identity=JSON.parse(new TextDecoder().decode(bytes(p)));if(typeof identity.email!=="string"||!Number.isFinite(identity.exp)||identity.exp<=Date.now())return unauth();if(!settings.session_secret||!settings.admin_email||identity.email.toLowerCase()!==settings.admin_email.toLowerCase())return unauth();const k=await crypto.subtle.importKey("raw",enc.encode(settings.session_secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);if(!await crypto.subtle.verify("HMAC",k,bytes(s),enc.encode(p)))return unauth();}catch{return unauth();}}
 const action=String(data.action||"status");
 try{
  if(action==="set_token"){const v=typeof data.value==="string"?data.value.trim():"";if(!/^(secret_|ntn_)[\w-]{20,}$/.test(v))return reply({error:"That doesn't look like a Notion internal integration secret (starts with ntn_ or secret_)"},400);await write("awl_settings?on_conflict=key","POST",{key:"notion_token",value:v},"resolution=merge-duplicates,return=minimal");return reply({ok:true,tail:"…"+v.slice(-4)});}
  const links=async(jobId?:string)=>read("awl_notion_links?select=*&order=created_at.asc"+(jobId?"&job_id=eq."+jobId:""));
  if(action==="status"){const ls=await links(typeof data.job_id==="string"?data.job_id:undefined);return reply({token:!!settings.notion_token,since:settings.notion_sync_since||null,links:ls.map((l:any)=>({id:l.id,job_id:l.job_id,page_id:l.page_id,label:l.label,last_synced_at:l.last_synced_at,last_result:l.last_result,url:"https://www.notion.so/"+l.page_id}))});}
  if(action==="link"){const jobId=String(data.job_id||"");const p=pid(String(data.page||""));if(!/^[a-f0-9-]{36}$/.test(jobId)||!p)return reply({error:"job_id and a Notion page URL/id are required"},400);await write("awl_notion_links?on_conflict=job_id,page_id","POST",{job_id:jobId,page_id:p,label:String(data.label||"").slice(0,120)||null},"resolution=merge-duplicates,return=minimal");return reply({ok:true});}
  if(action==="unlink"){const jobId=String(data.job_id||"");const p=pid(String(data.page||""));await write("awl_notion_links?job_id=eq."+jobId+"&page_id=eq."+p,"DELETE",{});return reply({ok:true});}
  if(action!=="sync")return reply({error:"Unknown action"},400);
  if(!settings.notion_token){const fromCron=!!req.headers.get("x-awl-key")&&!data.job_id;if(fromCron)return reply({ok:true,skipped:"no notion token saved yet"});return reply({error:"No Notion token saved yet — paste the internal integration secret under ⚙ Keys."},503);}

  // ---------- Notion API ----------
  const nf=async(path:string,init:RequestInit={})=>{const r=await fetch("https://api.notion.com/v1/"+path,{...init,headers:{Authorization:"Bearer "+settings.notion_token,"Notion-Version":NOTION_VER,"Content-Type":"application/json",...(init.headers||{})}});const j=await r.json().catch(()=>({}));if(!r.ok)throw Error("notion "+r.status+" "+(j.message||"").slice(0,160));return j;};
  const rich=(a:any[])=>Array.isArray(a)?a.map((t:any)=>t.plain_text||"").join(""):"";
  const propVal=(p:any):any=>{if(!p)return null;switch(p.type){case "title":return rich(p.title);case "rich_text":return rich(p.rich_text);case "number":return p.number;case "select":return p.select?.name||null;case "status":return p.status?.name||null;case "checkbox":return p.checkbox;case "date":return p.date?.start||null;case "email":return p.email;case "phone_number":return p.phone_number;case "url":return p.url;case "files":return (p.files||[]).map((f:any)=>({name:f.name,url:f.file?.url||f.external?.url}));default:return null;}};
  const children=async(id:string)=>{const out:any[]=[];let cursor:string|undefined;do{const j=await nf("blocks/"+id+"/children?page_size=100"+(cursor?"&start_cursor="+cursor:""));out.push(...(j.results||[]));cursor=j.has_more?j.next_cursor:undefined;}while(cursor);return out;};
  const walk=async(id:string,depth=0):Promise<any[]>=>{const out:any[]=[];for(const b of await children(id)){out.push(b);if(b.has_children&&depth<2&&!["child_database","child_page"].includes(b.type))out.push(...await walk(b.id,depth+1));}return out;};

  // ---------- storage ----------
  const putFile=async(path:string,bin:Uint8Array,type:string)=>{const r=await store("object/"+bucket+"/"+path,{method:"POST",headers:{"Content-Type":type,"x-upsert":"true"},body:bin});if(!r.ok)throw Error("store "+r.status);};
  const classify=async(name:string,type:string,bin:Uint8Array,scope:string):Promise<string>=>{
   const rk=ruleKind(name,type);if(rk)return rk;
   if(!settings.anthropic_api_key||bin.length>9_000_000||!(type==="application/pdf"||type.startsWith("image/")))return "other";
   let b64="";for(let i=0;i<bin.length;i+=0x8000)b64+=String.fromCharCode(...bin.subarray(i,i+0x8000));b64=btoa(b64);
   const block=type==="application/pdf"?{type:"document",source:{type:"base64",media_type:"application/pdf",data:b64}}:{type:"image",source:{type:"base64",media_type:type,data:b64}};
   const r=await fetch("https://api.anthropic.com/v1/messages",{method:"POST",headers:{"x-api-key":settings.anthropic_api_key,"anthropic-version":"2023-06-01","content-type":"application/json"},body:JSON.stringify({model:settings.ai_model||"claude-sonnet-5-5",max_tokens:20,messages:[{role:"user",content:[block,{type:"text",text:"This file was attached to a sign-shop job whose scope is: "+scope.slice(0,400)+". If the file is clearly about a DIFFERENT sign than that scope (e.g. wall signs when the job is a pylon face swap), answer other. Otherwise answer with ONE word from this list and nothing else: before (photo of the existing storefront/sign), measure (photo with tape or dimensions), render (design mockup image), pamphlet (design proposal / quote PDF for the customer), permit_package (filled permit application or submittal), sealed (approved/stamped permit), license (business license / occupational tax certificate), landlord (owner authorization letter), spec (fabrication spec sheet), vector (artwork files), siteplan (plat / site plan / survey), after (photo of the installed sign), other."}]}]})});
   if(!r.ok)return "other";const out=await r.json();const w=((out.content||[]).find((c:any)=>c.type==="text")?.text||"").trim().toLowerCase().replace(/[^a-z_]/g,"");return KINDS.includes(w)?w:"other";
  };
  const addFile=async(jobId:string,have:Set<string>,name:string,url:string,scope:string,fixedKind?:string)=>{
   name=name.replace(/[^\w.() -]+/g,"_").slice(0,200);if(!url||have.has(name.toLowerCase()))return null;
   const ext=name.split(".").pop()?.toLowerCase()||"";const type=types[ext];if(!type)return null;
   const r=await fetch(url);if(!r.ok)return null;const bin=new Uint8Array(await r.arrayBuffer());if(bin.length>40_000_000)return null;
   const kind=fixedKind||await classify(name,type,bin,scope);
   const path=jobId+"/"+kind+"/"+crypto.randomUUID()+"-"+name;await putFile(path,bin,type);
   await write("awl_job_files?on_conflict=path","POST",{job_id:jobId,kind,sign_no:null,name,path,type,size:bin.length,meta:{from:"notion"}},"resolution=merge-duplicates,return=minimal");
   have.add(name.toLowerCase());return kind;
  };

  // ---------- one page → one job ----------
  const syncPage=async(link:any)=>{
   const page=await nf("pages/"+dashed(link.page_id));
   const [job]=await read("awl_jobs?select=*&id=eq."+link.job_id);if(!job)throw Error("job missing");
   const files=await read("awl_job_files?select=name&job_id=eq."+link.job_id);const have=new Set<string>(files.map((f:any)=>String(f.name).toLowerCase()));
   const events=await read("awl_job_events?select=text&job_id=eq."+link.job_id+"&limit=1000");const evHave=new Set<string>(events.map((e:any)=>String(e.text)));
   const seen:string[]=Array.isArray(link.seen)?link.seen:[];const seenSet=new Set(seen);
   const fields:Record<string,unknown>={};const props=page.properties||{};
   const blank=(v:any)=>v===null||v===undefined||v===""||v===false;
   for(const [pn,jf] of PROP_MAP){const v=propVal(props[pn]);if(blank(v))continue;if(!blank(job[jf]))continue;if(jf==="feasibility_verdict"&&!["Fits","Fits with changes","Does not fit"].includes(v))continue;if(jf==="permit_status"&&(v==="Not Started"||!["Not Required","Not Started","Not Submitted","Ready to Submit","Pending Approval","Approved","Denied","Revisions Needed"].includes(v)))continue;fields[jf]=v;}
   const added:string[]=[];const scope=[job.sign_kind,job.what_they_want].filter(Boolean).join(" — ")||job.name;
   for(const [pn,kind] of FILE_PROPS){const v=propVal(props[pn]);if(Array.isArray(v))for(const f of v){const k=await addFile(link.job_id,have,f.name||"file",f.url,scope,kind);if(k)added.push(KIND_LABEL[k]+": "+f.name);}}
   // body blocks
   const blocks=await walk(dashed(link.page_id));const newEvents:{at?:string,text:string}[]=[];let heading="";const findingsLines:string[]=[];
   for(const b of blocks){
    if(seenSet.has(b.id))continue;
    const t=b.type;
    if(t==="file"||t==="pdf"||t==="image"){const src=b[t];const url=src?.file?.url||src?.external?.url;let name=src?.name||rich(src?.caption)||"";if(!name&&url){try{name=decodeURIComponent(new URL(url).pathname.split("/").pop()||"");}catch{}}if(!name)name=t+"-"+b.id.slice(0,8)+(t==="image"?".jpg":".pdf");const k=await addFile(link.job_id,have,name,url,scope);if(k)added.push(KIND_LABEL[k]+": "+name);seen.push(b.id);continue;}
    if(/^heading_/.test(t)){heading=rich(b[t]?.rich_text).toLowerCase();seen.push(b.id);continue;}
    const text=["paragraph","bulleted_list_item","numbered_list_item","to_do","quote","callout","toggle"].includes(t)?rich(b[t]?.rich_text):"";
    if(!text.trim()){seen.push(b.id);continue;}
    const dm=text.match(/^\s*\(?(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4})\)?\s*[:–—-]\s*(.+)$/);
    if(/done|update|log|history|what.?s happened/.test(heading)||dm){const ev=dm?dm[2].trim():text.trim();let at:string|undefined;if(dm){const d=dm[1];at=/^\d{4}/.test(d)?d:(()=>{const [m,dd,y]=d.split("/");return (y.length===2?"20"+y:y)+"-"+m.padStart(2,"0")+"-"+dd.padStart(2,"0");})();}const line=("Notion: "+ev).slice(0,500);if(!evHave.has(line)){newEvents.push({at,text:line});evHave.add(line);}seen.push(b.id);continue;}
    if(/code|finding|feasib|zoning|study/.test(heading)){findingsLines.push(text.trim());seen.push(b.id);continue;}
    if(/note|extra|customer/.test(heading)&&text.length>12){const line=("Notion note: "+text.trim()).slice(0,500);if(!evHave.has(line)){newEvents.push({text:line});evHave.add(line);}}
    seen.push(b.id);
   }
   // inline "Fill Out" tables on the card → fill_out rows (site wins per cell; Pat's text is appended when it adds something new)
   const strip=(t:string)=>t.replace(/<\/?b>/g,"").replace(/\[([^\]]+)\]\([^)]*\)/g,"$1").replace(/\\([$~])/g,"$1").replace(/:\s*$/,"").trim();
   const fillRows:{category:string,complete:string,pending:string}[]=[];
   for(const b of blocks){if(b.type!=="child_database")continue;const title=String(b.child_database?.title||"");if(!/fill|intake|customer info/i.test(title))continue;
    let cursor:string|undefined;do{const q=await nf("databases/"+b.id+"/query",{method:"POST",body:JSON.stringify({page_size:100,...(cursor?{start_cursor:cursor}:{})})});for(const r of q.results||[]){const pr=r.properties||{};const titleProp=Object.values(pr).find((x:any)=>x.type==="title") as any;const cat=strip(rich(titleProp?.title||[]));if(!cat)continue;const get=(n:string)=>{const k=Object.keys(pr).find(x=>x.toLowerCase()===n);return k?strip(String(propVal(pr[k])||"")):"";};fillRows.push({category:cat,complete:get("complete"),pending:get("pending")});}cursor=q.has_more?q.next_cursor:undefined;}while(cursor);}
   if(fillRows.length){const cur:any[]=Array.isArray(job.fill_out)?job.fill_out.map((r:any)=>({...r})):[];let touched=false;
    for(const r of fillRows){const i=cur.findIndex((x:any)=>String(x.category).toLowerCase().replace(/[^a-z]/g,"")===r.category.toLowerCase().replace(/[^a-z]/g,""));
     if(i<0){if(r.complete||r.pending){cur.push({category:r.category,complete:r.complete,pending:r.pending});touched=true;}continue;}
     for(const k of ["complete","pending"] as const){const mine=String(cur[i][k]||"").trim();const theirs=r[k].trim();if(!theirs)continue;if(!mine){cur[i][k]=theirs;touched=true;}else if(!mine.toLowerCase().includes(theirs.toLowerCase())&&!mine.includes("Pat: ")){cur[i][k]=mine+" | Pat: "+theirs;touched=true;}}}
    if(touched)fields.fill_out=cur;}
   if(findingsLines.length){const cf=job.code_findings&&typeof job.code_findings==="object"?{...job.code_findings}:{};cf.bullets=Array.isArray(cf.bullets)?[...cf.bullets]:[];const stamp=(page.last_edited_time||"").slice(0,10);const label="From Notion ("+(link.label||"card")+(stamp?", "+stamp:"")+")";if(!cf.bullets.some((x:any)=>x.label===label)){cf.bullets.push({label,text:findingsLines.join(" · ").slice(0,3000)});fields.code_findings=cf;}}
   if(Object.keys(fields).length)await write("awl_jobs?id=eq."+link.job_id,"PATCH",fields);
   for(const e of newEvents)await write("awl_job_events","POST",{job_id:link.job_id,text:e.text,at:e.at||undefined});
   const changed=Object.keys(fields).filter(k=>k!=="code_findings"&&k!=="fill_out");
   if("fill_out" in fields)changed.push("fill-out table");
   if(added.length||changed.length||"code_findings" in fields)await write("awl_job_events","POST",{job_id:link.job_id,text:("Synced from Notion ("+(link.label||"card")+"): "+[added.length?added.length+" file"+(added.length>1?"s":"")+" — "+added.join(", "):"",changed.length?"filled "+changed.join(", "):"","code_findings" in fields?"code findings":""].filter(Boolean).join(" · ")).slice(0,500)});
   const result={files:added.length,fields:changed.length,events:newEvents.length,findings:"code_findings" in fields};
   await write("awl_notion_links?id=eq."+link.id,"PATCH",{seen:seen.slice(-2000),last_edited:page.last_edited_time||null,last_synced_at:new Date().toISOString(),last_result:JSON.stringify(result)});
   return result;
  };

  // ---------- discover new cards on Pat's board ----------
  const discover=async()=>{
   const since=settings.notion_sync_since||"2026-12-15T00:00:00Z";const made:string[]=[];
   const q=await nf("databases/"+DB_ID+"/query",{method:"POST",body:JSON.stringify({filter:{timestamp:"created_time",created_time:{after:since}},page_size:50})});
   const linked=new Set<string>((await read("awl_notion_links?select=page_id")).map((l:any)=>String(l.page_id)));
   const jobs=await read("awl_jobs?select=id,address,name");
   for(const pg of q.results||[]){const p=pid(pg.id);if(linked.has(p))continue;const props=pg.properties||{};const title=String(propVal(props["Project Name"])||"").trim();const address=String(propVal(props["Address"])||"").trim();if(!title)continue;
    const key=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]+/g," ").trim().split(" ").slice(0,3).join(" ");
    let job=address?jobs.find((j:any)=>j.address&&key(j.address)===key(address)):null;
    if(!job)job=jobs.find((j:any)=>key(j.name)===key(title));
    if(!job){const business=title.split(/[–—·|-]/)[0].trim().slice(0,120)||title.slice(0,120);const slug=slugify(title)+"-"+Date.now().toString(36).slice(-4);
     const [nj]=await write("awl_jobs","POST",{slug,name:title.slice(0,120),business,address,client_name:propVal(props["Client"])||"",client_phone:propVal(props["Phone"])||"",client_email:propVal(props["Email"])||"",what_they_want:propVal(props["What they want"])||"",owner_now:"Claude",next_action:"Claude: run the study; Kusha: confirm scope",notion_page_id:p,fill_out:[{category:"Client",complete:propVal(props["Client"])||"",pending:""},{category:"Email",complete:propVal(props["Email"])||"",pending:""},{category:"Phone",complete:propVal(props["Phone"])||"",pending:""},{category:"Business",complete:business,pending:""},{category:"Address",complete:address,pending:""},{category:"Sign Design (Sizing)",complete:propVal(props["What they want"])||"",pending:""},{category:"Sign Cost (Our Cost)",complete:"",pending:"installer price"},{category:"Customer Price (Their Cost)",complete:"",pending:""},{category:"Lowest we can offer Customer",complete:"",pending:""},{category:"Jurisdiction / Zoning",complete:"",pending:"from the study"},{category:"Permit Office",complete:"",pending:"from the study"}],todo:[{who:"Claude",text:"study "+title+" — jurisdiction, parcel, zoning, permit path",done:false}]},"return=representation");
     await write("awl_job_stages","POST",STAGES.map(([n,name,total,owner])=>({job_id:nj.id,stage_no:n,name,total,owner,score:0})));
     await write("awl_job_events","POST",{job_id:nj.id,text:"Job created from Pat's Notion card: "+title});
     if(address&&settings.jobs_api_key){const p=fetch(base+"/functions/v1/awl-jobs-ai",{method:"POST",headers:{"Content-Type":"application/json","x-awl-key":settings.jobs_api_key},body:JSON.stringify({action:"chat",id:nj.id,task_key:"must-findings",provider:"claude",text:"@must:findings"})}).then(async r=>{if(r.ok)await write("awl_job_events","POST",{job_id:nj.id,text:"Claude ran the feasibility study automatically — open Code findings → Claude in Must-haves to review and file it"});}).catch(()=>{});const rt=(globalThis as any).EdgeRuntime;if(rt&&typeof rt.waitUntil==="function")rt.waitUntil(p);}
     job={id:nj.id,address,name:title};jobs.push(job);made.push(title);}
    await write("awl_notion_links?on_conflict=job_id,page_id","POST",{job_id:job.id,page_id:p,label:title.slice(0,120)},"resolution=merge-duplicates,return=minimal");linked.add(p);
   }
   return made;
  };

  const only=typeof data.job_id==="string"&&/^[a-f0-9-]{36}$/.test(data.job_id)?data.job_id:undefined;
  const made=only?[]:await discover();
  const ls=await links(only);const results:any[]=[];
  for(const l of ls){try{results.push({job_id:l.job_id,page:l.label||l.page_id,...(await syncPage(l))});}catch(e:any){const msg=String(e?.message||e).slice(0,200);results.push({job_id:l.job_id,page:l.label||l.page_id,error:msg});await write("awl_notion_links?id=eq."+l.id,"PATCH",{last_synced_at:new Date().toISOString(),last_result:"error: "+msg});}}
  return reply({ok:true,created:made,results});
 }catch(e:any){return reply({error:"Notion sync unavailable",detail:String(e?.message||e).slice(0,300)},503);}
});
