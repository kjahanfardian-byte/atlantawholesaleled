// awl-mail — Gmail-style mailbox for patrick@atlantawholesaleled.com (+ connected Gmail accounts) inside the Jobs page.
// actions: threads {folder,q} · thread {key} · mark_read · archive · link_job (files the thread attachments on the job) · att_url {path} · att_urls {paths} · upload {name} · file_on_job {message_id,path,job_id} · restore_attachment (staff key) · send {to,cc,bcc,subject,body,in_reply_to,job_id,attachments}
const origin = new Set(["https://atlantawholesaleled.com","https://www.atlantawholesaleled.com"]);
const enc=new TextEncoder();
const bytes=(s:string)=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const norm=(s:string)=>String(s||"").replace(/^\s*((re|fw|fwd|aw|sv|automatic reply|auto(matic)?[- ]?reply|autoreply|out of office)\s*:\s*|\[(external|ext)\]\s*)+/i,"").replace(/\s+/g," ").trim().toLowerCase();
const addr=(s:string)=>{const m=String(s||"").match(/<([^>]+)>/);return (m?m[1]:String(s||"")).trim().toLowerCase();};
const ours=(e:string)=>/@atlantawholesaleled\.com$/i.test(e)||/^futureledsigns1810@gmail\.com$/i.test(e);
const isImg=(a:any)=>/^image\//i.test(String(a?.type||""))||/\.(png|jpe?g|webp|gif|heic|heif|bmp|svg)$/i.test(String(a?.name||""));
const PATH_RE=/^(mail\/(in\/)?[\w-]+\/|[a-f0-9-]{36}\/[a-z_]+\/)[^\s]+$/;
// where an emailed file belongs on a job, from its name
const guessKind=(n:string)=>{const x=String(n||"").toLowerCase();if(/landlord|authori[sz]ation|owner[_ -]?letter/.test(x))return "landlord";if(/sealed|approved[_ -]?permit/.test(x))return "sealed";if(/permit|application|z\.sap|affidavit|signed/.test(x))return "permit_package";if(/licen[sc]e|occupational|tax[_ -]?cert/.test(x))return "license";if(/spec/.test(x))return "spec";if(/plat|site[_ -]?plan|survey/.test(x))return "siteplan";if(/pamphlet|proposal|quote|estimate|invoice/.test(x))return "pamphlet";if(/\.(svg|ai|eps)$/.test(x))return "vector";if(/\.(png|jpe?g|webp|gif|heic|heif)$/.test(x))return "before";return "other";};

Deno.serve(async (req:Request)=>{
 const site=req.headers.get("Origin")||"";
 const h:Record<string,string>={"Cache-Control":"private, no-store","Content-Type":"application/json","Vary":"Origin","X-Content-Type-Options":"nosniff"};
 if(origin.has(site))Object.assign(h,{"Access-Control-Allow-Origin":site,"Access-Control-Allow-Headers":"content-type, x-awl-key","Access-Control-Allow-Methods":"POST, OPTIONS"});
 const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:h});
 if(site&&!origin.has(site))return reply({error:"Origin not allowed"},403);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:h});
 if(req.method!=="POST")return reply({error:"POST required"},405);
 const unauth=()=>reply({error:"Staff sign-in required"},401);
 const body=await req.text(); if(body.length>400000)return reply({error:"Too large"},413);
 let data:any; try{data=JSON.parse(body);}catch{return reply({error:"Bad JSON"},400);}
 const base=Deno.env.get("SUPABASE_URL"), service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!base||!service)return reply({error:"Configuration unavailable"},503);
 const sb=(path:string,init:RequestInit={})=>fetch(base+"/rest/v1/"+path,{...init,headers:{apikey:service,Authorization:"Bearer "+service,"Content-Type":"application/json",...(init.headers||{})},cache:"no-store"});
 const read=async(path:string)=>{const r=await sb(path);if(!r.ok)throw Error("read "+path+" "+r.status);return r.json();};
 const write=async(path:string,method:string,payload:unknown,prefer="return=minimal")=>{const r=await sb(path,{method,body:JSON.stringify(payload),headers:{Prefer:prefer}});if(!r.ok)throw Error("write "+path+" "+r.status+" "+await r.text());return prefer.includes("representation")?r.json():null;};
 const store=(path:string,init:RequestInit={})=>fetch(base+"/storage/v1/"+path,{...init,headers:{apikey:service,Authorization:"Bearer "+service,...(init.headers||{})}});
 const bucket="awl-job-files";
 const types:Record<string,string>={png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",webp:"image/webp",gif:"image/gif",heic:"image/heic",pdf:"application/pdf",zip:"application/zip",svg:"image/svg+xml"};
 // copy one stored mail attachment into a job's Files (skips ones already filed from that message)
 const fileOnJob=async(jobId:string,m:any,a:any)=>{
  const have=await read("awl_job_files?select=id&job_id=eq."+jobId+"&meta->>message_id=eq."+m.id+"&name=eq."+encodeURIComponent(String(a.name||"")));
  if(have.length)return null;
  const kind=guessKind(a.name);const jpath=jobId+"/"+kind+"/"+crypto.randomUUID()+"-"+String(a.name||"file").replace(/[^\w.() -]+/g,"_").slice(0,200);
  const cp=await store("object/copy",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({bucketId:bucket,sourceKey:a.path,destinationKey:jpath})});
  if(!cp.ok)return null;
  const type=a.type||types[String(a.name||"").split(".").pop()?.toLowerCase()||""]||"application/octet-stream";
  try{await write("awl_job_files","POST",{job_id:jobId,kind,name:a.name,path:jpath,type,size:a.size||null,meta:{from:"email",message_id:m.id,sender:m.from_email}});}
  catch(e){await store("object/"+bucket+"/"+jpath,{method:"DELETE"}).catch(()=>{});throw e;}
  return kind.replace("_"," ")+": "+a.name;
 };
 const settings=Object.fromEntries((await read("awl_settings?select=key,value&key=in.(session_secret,admin_email,jobs_api_key,resend_api_key,from_email,reply_to)")).map((r:{key:string,value:string})=>[r.key,r.value]));
 let authed=false;const key=req.headers.get("x-awl-key")||data.key;
 if(typeof key==="string"&&settings.jobs_api_key&&key===settings.jobs_api_key)authed=true;
 if(!authed){try{const token=data.token;if(typeof token!=="string"||!/^([\w-]{10,1500})\.([\w-]{43})$/.test(token))return unauth();const [p,s]=token.split(".");const identity=JSON.parse(new TextDecoder().decode(bytes(p)));if(typeof identity.email!=="string"||!Number.isFinite(identity.exp)||identity.exp<=Date.now())return unauth();if(!settings.session_secret||!settings.admin_email||identity.email.toLowerCase()!==settings.admin_email.toLowerCase())return unauth();const k=await crypto.subtle.importKey("raw",enc.encode(settings.session_secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);if(!await crypto.subtle.verify("HMAC",k,bytes(s),enc.encode(p)))return unauth();}catch{return unauth();}}
 const action=String(data.action||"threads");
 try{
  // html bodies (up to 300 KB each) are only fetched for the one thread being read, never for the list
  const cols="id,direction,from_email,to_email,cc_email,subject,text_body,message_id,in_reply_to,references_header,status,is_read,created_at,job_id,source,archived,attachments,prospect_id";
  const loadAll=async()=>{
   const rows=await read("awl_messages?select="+cols+"&order=created_at.desc&limit=1500");
   const jobs=await read("awl_jobs?select=id,slug,name,business,address,client_email,client_name&limit=500");
   return {rows,jobs};
  };
  // thread grouping: union-find over message-id references, then fall back to normalized subject + counterpart address
  const buildThreads=(rows:any[],jobs:any[])=>{
   const byMid=new Map<string,any>();for(const m of rows)if(m.message_id)byMid.set(String(m.message_id).replace(/[<>]/g,""),m);
   const parent=new Map<string,string>();const find=(x:string):string=>{while(parent.get(x)!==x){parent.set(x,parent.get(parent.get(x)!)!);x=parent.get(x)!;}return x;};
   const union=(a:string,b:string)=>{parent.set(find(a),find(b));};
   for(const m of rows)parent.set(m.id,m.id);
   for(const m of rows){
    const refs:string[]=[];if(m.in_reply_to)refs.push(String(m.in_reply_to));if(m.references_header)refs.push(...String(m.references_header).split(/\s+/));
    for(const r of refs){const t=byMid.get(r.replace(/[<>]/g,""));if(t)union(m.id,t.id);}
   }
   // subject+counterpart fallback for mail without headers (our Resend sends)
   const fb=new Map<string,string>();
   for(const m of rows){
    const other=m.direction==="out"?addr(m.to_email):addr(m.from_email);
    const k=norm(m.subject)+"|"+other;if(!norm(m.subject))continue;
    if(fb.has(k))union(m.id,fb.get(k)!);else fb.set(k,m.id);
   }
   const groups=new Map<string,any[]>();for(const m of rows){const r=find(m.id);if(!groups.has(r))groups.set(r,[]);groups.get(r)!.push(m);}
   const jobById=new Map(jobs.map((j:any)=>[j.id,j]));
   const threads=[...groups.values()].map(ms=>{
    ms.sort((a,b)=>a.created_at<b.created_at?-1:1);const last=ms[ms.length-1];const first=ms[0];
    const people=[...new Set(ms.flatMap((m:any)=>[addr(m.from_email),addr(m.to_email)]).filter(e=>e&&!ours(e)))];
    const jobId=ms.map((m:any)=>m.job_id).find(Boolean)||null;
    const atts=ms.reduce((n:number,m:any)=>n+(Array.isArray(m.attachments)?m.attachments.length:0),0);
    const imgs=ms.reduce((n:number,m:any)=>n+(Array.isArray(m.attachments)?m.attachments.filter((a:any)=>isImg(a)).length:0),0);
    return {key:find(first.id),subject:first.subject||last.subject||"(no subject)",snippet:String(last.text_body||"").replace(/<[^>]+>/g," ").replace(/&nbsp;|&#160;/g," ").replace(/\s+/g," ").trim().slice(0,140),last_at:last.created_at,count:ms.length,unread:ms.filter((m:any)=>m.direction==="in"&&!m.is_read).length,people,last_from:last.direction==="out"?"me":addr(last.from_email),has_in:ms.some((m:any)=>m.direction==="in"),has_out:ms.some((m:any)=>m.direction==="out"),archived:ms.every((m:any)=>m.archived),job_id:jobId,job_name:jobId?jobById.get(jobId)?.name||null:null,prospect:ms.some((m:any)=>m.prospect_id),atts,imgs,ids:ms.map((m:any)=>m.id)};
   });
   threads.sort((a,b)=>a.last_at<b.last_at?1:-1);
   return threads;
  };
  if(action==="threads"){
   const {rows,jobs}=await loadAll();let threads=buildThreads(rows,jobs);
   const folder=String(data.folder||"inbox");const q=String(data.q||"").trim().toLowerCase();
   if(folder==="inbox")threads=threads.filter(t=>t.has_in&&!t.archived);
   else if(folder==="sent")threads=threads.filter(t=>t.has_out);
   else if(folder==="jobs")threads=threads.filter(t=>t.job_id);
   else if(folder==="archived")threads=threads.filter(t=>t.archived);
   if(q)threads=threads.filter(t=>[t.subject,t.snippet,...t.people,t.job_name||""].some(x=>String(x).toLowerCase().includes(q)));
   const unreadInbox=buildThreads(rows,jobs).filter(t=>t.has_in&&!t.archived).reduce((n,t)=>n+t.unread,0);
   return reply({threads:threads.slice(0,300).map(({ids,...t})=>t),unread:unreadInbox,jobs:jobs.map((j:any)=>({id:j.id,name:j.name,slug:j.slug}))});
  }
  const threadIds=async(keyId:string)=>{const {rows,jobs}=await loadAll();const t=buildThreads(rows,jobs).find(t=>t.key===keyId);if(!t)throw Error("Thread not found");return {t,rows};};
  if(action==="thread"){
   if(!uuid.test(String(data.key||"")))return reply({error:"key"},400);
   const {t,rows}=await threadIds(data.key);const set=new Set(t.ids);
   const htmlRows=await read("awl_messages?select=id,html_body&id=in.("+t.ids.join(",")+")");const htmlById=new Map(htmlRows.map((r:any)=>[r.id,r.html_body]));for(const m of rows)if(set.has(m.id))m.html_body=htmlById.get(m.id)||null;
   const msgs=rows.filter((m:any)=>set.has(m.id)).sort((a:any,b:any)=>a.created_at<b.created_at?-1:1).map((m:any)=>({id:m.id,direction:m.direction,from_email:m.from_email,to_email:m.to_email,cc_email:m.cc_email,subject:m.subject,text_body:m.text_body,html_body:m.html_body?String(m.html_body).slice(0,200000):null,created_at:m.created_at,is_read:m.is_read,status:m.status,job_id:m.job_id,source:m.source,attachments:m.attachments||[]}));
   const unread=t.ids.filter((id:string)=>{const m=rows.find((x:any)=>x.id===id);return m&&m.direction==="in"&&!m.is_read;});
   if(unread.length&&data.mark_read!==false)await write("awl_messages?id=in.("+unread.join(",")+")","PATCH",{is_read:true});
   return reply({thread:{...t,ids:undefined},messages:msgs});
  }
  if(action==="mark_read"||action==="archive"||action==="link_job"){
   if(!uuid.test(String(data.key||"")))return reply({error:"key"},400);
   const {t}=await threadIds(data.key);const patch:any={};
   if(action==="mark_read")patch.is_read=!!data.read;
   if(action==="archive")patch.archived=!!data.archived;
   if(action==="link_job"){if(data.job_id!==null&&!uuid.test(String(data.job_id||"")))return reply({error:"job_id"},400);patch.job_id=data.job_id;}
   await write("awl_messages?id=in.("+t.ids.join(",")+")","PATCH",patch);
   if(action==="link_job"&&data.job_id){
    // the thread's attachments go onto the job's Files too
    const filed:string[]=[];const msgs=(await read("awl_messages?select=id,from_email,subject,attachments&id=in.("+t.ids.join(",")+")"));
    for(const m of msgs)for(const a of (Array.isArray(m.attachments)?m.attachments:[]))if(a?.path&&PATH_RE.test(a.path)){try{const f=await fileOnJob(data.job_id,m,a);if(f)filed.push(f);}catch{}}
    await write("awl_job_events","POST",{job_id:data.job_id,text:"Email thread linked: "+t.subject+(filed.length?" · filed "+filed.join(", ").slice(0,400):"")});
   }
   return reply({ok:true});
  }
  if(action==="att_url"){
   // one-hour link to an attachment stored in the mail/ or job folders
   const path=String(data.path||"");if(!PATH_RE.test(path))return reply({error:"Bad path"},400);
   const r=await store("object/sign/"+bucket+"/"+path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({expiresIn:3600})});
   if(!r.ok)return reply({error:"Attachment not found"},404);return reply({url:base+"/storage/v1"+(await r.json()).signedURL});
  }
  if(action==="att_urls"){
   // one-hour links for a whole thread's attachments in one call (thumbnails)
   const paths=[...new Set((Array.isArray(data.paths)?data.paths:[]).map(String).filter(p=>PATH_RE.test(p)))].slice(0,60);
   if(!paths.length)return reply({urls:{}});
   const r=await store("object/sign/"+bucket,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({expiresIn:3600,paths})});
   if(!r.ok)throw Error("sign batch "+r.status);const out:Record<string,string>={};for(const x of await r.json())if(x?.signedURL&&!x.error)out[x.path]=base+"/storage/v1"+x.signedURL;
   return reply({urls:out});
  }
  if(action==="file_on_job"){
   // put one attachment from a thread onto a job's Files by hand
   if(!uuid.test(String(data.message_id||""))||!uuid.test(String(data.job_id||"")))return reply({error:"ids"},400);
   const [m]=await read("awl_messages?select=id,from_email,subject,attachments&id=eq."+data.message_id);if(!m)return reply({error:"Message not found"},404);
   const a=(Array.isArray(m.attachments)?m.attachments:[]).find((x:any)=>x.path===data.path);if(!a)return reply({error:"Attachment not found"},404);
   const f=await fileOnJob(data.job_id,m,a);
   if(f)await write("awl_job_events","POST",{job_id:data.job_id,text:"Filed from "+m.from_email+"'s email \""+String(m.subject||"").slice(0,80)+"\": "+f});
   return reply({ok:true,filed:f||"already on the job"});
  }
  if(action==="restore_attachment"){
   // staff-key only: rebuild an attachment that the old inbound pipeline dropped, from base64 chunks staged in awl_blob_chunks(key,seq,data)
   if(!(typeof key==="string"&&key===settings.jobs_api_key))return unauth();
   if(!uuid.test(String(data.message_id||"")))return reply({error:"message_id"},400);
   const ck=String(data.chunk_key||"");if(!/^[\w-]{4,80}$/.test(ck))return reply({error:"chunk_key"},400);
   const name=String(data.name||"").replace(/[^\w.() -]+/g,"_").slice(0,200);const type=String(data.type||types[name.split(".").pop()?.toLowerCase()||""]||"application/octet-stream");if(!name)return reply({error:"name"},400);
   const [m]=await read("awl_messages?select=id,job_id,from_email,subject,attachments&id=eq."+data.message_id);if(!m)return reply({error:"Message not found"},404);
   const chunks=await read("awl_blob_chunks?select=seq,data&chunk_key=eq."+encodeURIComponent(ck)+"&order=seq.asc");if(!chunks.length)return reply({error:"No chunks staged"},400);
   const bin=atob(chunks.map((c:any)=>c.data).join(""));const buf=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)buf[i]=bin.charCodeAt(i);
   const path="mail/in/"+m.id+"/"+name;
   const up=await store("object/"+bucket+"/"+path,{method:"POST",headers:{"Content-Type":type,"x-upsert":"true"},body:buf});if(!up.ok)throw Error("upload "+up.status+" "+await up.text());
   const att={name,path,size:buf.length,type};const atts=(Array.isArray(m.attachments)?m.attachments:[]).filter((a:any)=>a.path!==path).concat([att]);
   await write("awl_messages?id=eq."+m.id,"PATCH",{attachments:atts});
   let filed:string|null=null;if(m.job_id&&data.file_on_job!==false){filed=await fileOnJob(m.job_id,m,att);if(filed)await write("awl_job_events","POST",{job_id:m.job_id,text:"Filed from "+m.from_email+"'s email \""+String(m.subject||"").slice(0,80)+"\": "+filed});}
   await sb("awl_blob_chunks?chunk_key=eq."+encodeURIComponent(ck),{method:"DELETE"});
   return reply({ok:true,attachment:att,filed});
  }
  if(action==="upload"){
   // attachment for an email with no job: signed upload under mail/<id>/<name> in the job-files bucket
   const name=String(data.name||"").replace(/[^\w.() -]+/g,"_").slice(0,200);const ext=name.split(".").pop()?.toLowerCase()||"";const type=types[ext];
   if(!name||!type)return reply({error:"Unsupported file"},400);
   const path="mail/"+crypto.randomUUID()+"/"+name;
   const r=await store("object/upload/sign/"+bucket+"/"+path,{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"});
   if(!r.ok)throw Error("sign upload "+r.status);const {url}=await r.json();
   return reply({ok:true,path,type,put:base+"/storage/v1"+url});
  }
  if(action==="send"){
   const to=String(data.to||"").split(/[,;\s]+/).map(addr).filter(Boolean);const cc=String(data.cc||"").split(/[,;\s]+/).map(addr).filter(Boolean);const bcc=String(data.bcc||"").split(/[,;\s]+/).map(addr).filter(Boolean);
   // attachments: files already in the job-files bucket (a job's folder or mail/…), fetched server-side and sent base64; 25 MB total
   const attIn:any[]=Array.isArray(data.attachments)?data.attachments.slice(0,15):[];const attachments:any[]=[];const attMeta:any[]=[];let total=0;
   for(const a of attIn){const path=String(a?.path||"");if(!/^(mail\/(in\/)?[\w-]+\/|[a-f0-9-]{36}\/[a-z_]+\/)[^\s]+$/.test(path))return reply({error:"Bad attachment path"},400);
    const r=await store("object/"+bucket+"/"+path);if(!r.ok)return reply({error:"Attachment not found: "+(a.name||path)},400);
    const buf=new Uint8Array(await r.arrayBuffer());total+=buf.length;if(total>25*1048576)return reply({error:"Attachments total more than 25 MB"},413);
    let b64="";for(let i=0;i<buf.length;i+=0x8000)b64+=String.fromCharCode(...buf.subarray(i,i+0x8000));
    const filename=String(a.name||path.split("/").pop()||"file").slice(0,200);attachments.push({filename,content:btoa(b64)});attMeta.push({name:filename,path,size:buf.length});}
   const subject=String(data.subject||"").trim(),text=String(data.body||"").trim();
   if(!to.length||[...to,...cc,...bcc].some(e=>!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e))||!text)return reply({error:"Needs a valid recipient and a body"},400);
   if(!settings.resend_api_key||!settings.from_email)return reply({error:"Sending is not set up (resend_api_key / from_email)"},503);
   let headers:Record<string,string>|undefined;let orig:any=null;
   if(uuid.test(String(data.in_reply_to||""))){[orig]=await read("awl_messages?select=id,message_id,references_header,job_id&id=eq."+data.in_reply_to);if(orig?.message_id){const mid=orig.message_id.startsWith("<")?orig.message_id:"<"+orig.message_id+">";headers={"In-Reply-To":mid,"References":((orig.references_header||"")+" "+mid).trim()};}}
   const r=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+settings.resend_api_key,"Content-Type":"application/json"},body:JSON.stringify({from:settings.from_email,to,...(cc.length?{cc}:{}),...(bcc.length?{bcc}:{}),reply_to:settings.reply_to||settings.from_email,subject:subject||"(no subject)",text,...(headers?{headers}:{}),...(attachments.length?{attachments}:{})})});
   const out=await r.json().catch(()=>({}));if(!r.ok)return reply({error:out?.message||"Resend error "+r.status},502);
   const jobId=uuid.test(String(data.job_id||""))?data.job_id:(orig?.job_id||null);
   await write("awl_messages","POST",{job_id:jobId,direction:"out",from_email:settings.from_email,to_email:to.join(", "),cc_email:[...cc,...bcc.map(b=>"bcc:"+b)].join(", ")||null,subject:subject||"(no subject)",text_body:text,resend_id:out.id,status:"sent",status_at:new Date().toISOString(),is_read:true,in_reply_to:headers?.["In-Reply-To"]||null,references_header:headers?.["References"]||null,attachments:attMeta.length?attMeta:null});
   if(orig&&jobId&&!orig.job_id)await write("awl_messages?id=eq."+orig.id,"PATCH",{job_id:jobId});
   if(jobId)await write("awl_job_events","POST",{job_id:jobId,text:(orig?"Replied to ":"Email sent to ")+to.join(", ")+": "+(subject||"(no subject)")+(attMeta.length?" · "+attMeta.length+" attachment"+(attMeta.length>1?"s":"")+" ("+attMeta.map(a=>a.name).join(", ").slice(0,200)+")":"")});
   return reply({ok:true,id:out.id});
  }
  return reply({error:"Unknown action"},400);
 }catch(e){return reply({error:"Mail unavailable",detail:String(e?.message||e).slice(0,300)},503);}
});
