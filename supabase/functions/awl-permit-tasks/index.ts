const origin = new Set(["https://atlantawholesaleled.com","https://www.atlantawholesaleled.com"]);
const enc=new TextEncoder();
const bytes=(s:string)=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
Deno.serve(async (req:Request)=>{
 const site=req.headers.get("Origin")||"";
 const h:Record<string,string>={"Cache-Control":"private, no-store","Content-Type":"application/json","Vary":"Origin","X-Content-Type-Options":"nosniff"};
 if(origin.has(site))Object.assign(h,{"Access-Control-Allow-Origin":site,"Access-Control-Allow-Headers":"content-type","Access-Control-Allow-Methods":"POST, OPTIONS"});
 const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:h});
 if(site&&!origin.has(site))return reply({error:"Origin not allowed"},403);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:h});
 if(req.method!=="POST")return reply({error:"POST required"},405);
 const unauth=()=>reply({error:"Staff sign-in required"},401);
 const body=await req.text();
 if(body.length>4096)return unauth();
 let p:string,s:string,identity:{email?:string;exp?:number};
 try{const token=JSON.parse(body).token;
 if(typeof token!=="string"||!/^([\w-]{10,1500})\.([\w-]{43})$/.test(token))return unauth();
 [p,s]=token.split(".");identity=JSON.parse(new TextDecoder().decode(bytes(p)));
 if(typeof identity.email!=="string"||!Number.isFinite(identity.exp)||identity.exp!<=Date.now())return unauth();
 }catch{return unauth();}
 try{
 const base=Deno.env.get("SUPABASE_URL"), service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!base||!service)throw Error("Configuration unavailable");
 async function read(path:string){const res=await fetch(base+"/rest/v1/"+path,{headers:{apikey:service!,Authorization:"Bearer "+service!},cache:"no-store"});if(!res.ok)throw Error("Storage unavailable");return res.json();}
 const lookup=await read("awl_settings?select=key,value&key=in.(session_secret,admin_email)");
 const map=Object.fromEntries(lookup.map((r:{key:string,value:string})=>[r.key,r.value]));
 if(!map.session_secret||!map.admin_email||identity.email.toLowerCase()!==map.admin_email.toLowerCase())return unauth();
 const key=await crypto.subtle.importKey("raw",enc.encode(map.session_secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
 if(!await crypto.subtle.verify("HMAC",key,bytes(s),enc.encode(p)))return unauth();
 const bodyData=JSON.parse(body);
 const project=bodyData.project;
 if(typeof project!=="string"||!/^[a-f0-9]{32}$/.test(project))return reply({error:"Invalid project"},400);
 const table="awl_permit_tasks";
 const byProject=table+"?project_id=eq."+project;
 const projectRows=await read("awl_permit_imports?select=payload&source_id=eq."+project);
 if(projectRows.length!==1)return reply({error:"Project not found"},404);
 const legacy=Array.isArray(projectRows[0].payload.check)?projectRows[0].payload.check:[];
 const listed=async()=>{
   const saved=await read(byProject+"&select=task_id,label,created_at,completed_at&order=created_at.asc.nullsfirst,task_id.asc&limit=500");
   const byId=new Map(saved.map((t:any)=>[t.task_id,t]));
   return [...legacy.map((t:any,i:number)=>({task_id:"legacy-"+i,label:t.label,created_at:null,completed_at:null,...byId.get("legacy-"+i),done:!!t.done||!!byId.get("legacy-"+i)?.completed_at})),...saved.filter((t:any)=>!t.task_id.startsWith("legacy-")).map((t:any)=>({...t,done:!!t.completed_at}))];
 };
 async function write(path:string,method:string,data:unknown,prefer:string){
  const res=await fetch(base+"/rest/v1/"+path,{method,headers:{apikey:service!,Authorization:"Bearer "+service!,"Content-Type":"application/json",Prefer:prefer},body:JSON.stringify(data)});
  if(!res.ok)throw Error("Task storage unavailable");
 }
 if(bodyData.action==="list")return reply({tasks:await listed(),now:new Date().toISOString()});
 const id=bodyData.id;
 if(typeof id!=="string")return reply({error:"Invalid task"},400);
 const newId=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id);
 if(bodyData.action==="add"){
  const label=typeof bodyData.label==="string"?bodyData.label.trim():"";
  if(!newId||!label||label.length>180)return reply({error:"Enter a task name (180 characters max)."},400);
  const existing=await read(byProject+"&select=task_id&limit=500");
  if(existing.length>=500&&!existing.some((t:any)=>t.task_id===id))return reply({error:"Project task limit reached"},409);
  await write(table+"?on_conflict=project_id,task_id","POST",{project_id:project,task_id:id,label,created_at:new Date().toISOString()},"resolution=ignore-duplicates,return=minimal");
 }else if(bodyData.action==="complete"){
  const now=new Date().toISOString();
  if(/^legacy-(0|[1-9]\d{0,3})$/.test(id)){
    const task=legacy[Number(id.slice(7))];
    if(!task||typeof task.label!=="string"||!task.label.trim())return reply({error:"Task not found"},404);
    if(!task.done)await write(table+"?on_conflict=project_id,task_id","POST",{project_id:project,task_id:id,label:task.label,created_at:null,completed_at:now},"resolution=ignore-duplicates,return=minimal");
  }else if(newId){
   const existing=await read(byProject+"&task_id=eq."+id+"&select=task_id");
   if(!existing.length)return reply({error:"Task not found"},404);
   await write(byProject+"&task_id=eq."+id+"&completed_at=is.null","PATCH",{completed_at:now},"return=minimal");
  }else return reply({error:"Invalid task"},400);
 }else return reply({error:"Invalid action"},400);
 return reply({tasks:await listed(),now:new Date().toISOString()});
 }catch{return reply({error:"Checklist unavailable"},503);}
});