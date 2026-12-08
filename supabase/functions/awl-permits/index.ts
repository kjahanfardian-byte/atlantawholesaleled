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
 const input=JSON.parse(body);
 if(input.action==="create"){
   const clean=(v:unknown,max:number)=>{
     if(typeof v!=="string"||v.length>max||/[\u0000-\u001f\u007f]/.test(v))return "";
     return v.normalize("NFKC").trim().replace(/\s+/g," ");
   };
   const title=clean(input.title,120),address=clean(input.address,240);
   if(!title||title.length>120||!address||address.length>240)return reply({error:"Enter a project name and site address."},400);
   const requestId=input.requestId;
   if(typeof requestId!=="string"||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(requestId))return reply({error:"Invalid sign project request."},400);
   // Reserve one ID per submission; two deliberate submissions can share a title and address.
   const hash=await crypto.subtle.digest("SHA-256",enc.encode(JSON.stringify(["atlanta-new-sign-request-v1",requestId])));
   const project=Array.from(new Uint8Array(hash).subarray(0,16),v=>v.toString(16).padStart(2,"0")).join("");
   const payload={project,title,address,origin:"staff-new-sign",stage:"Draft",deposit:"Not recorded",sites:[],events:[],rows:[],refs:[],check:[]};
   const res=await fetch(base+"/rest/v1/awl_permit_imports?on_conflict=source_id",{method:"POST",headers:{apikey:service,Authorization:"Bearer "+service,"Content-Type":"application/json",Prefer:"resolution=ignore-duplicates,return=representation"},body:JSON.stringify({source_id:project,payload})});
   if(!res.ok)throw Error("Permit project save failed");
   const inserted=await res.json();
   if(!Array.isArray(inserted)||inserted.length>1)throw Error("Invalid insert result");
   const rows=inserted.length?inserted:await read("awl_permit_imports?select=payload&source_id=eq."+project);
   const saved=rows[0]?.payload;
   if(rows.length!==1||saved?.project!==project||saved.origin!==payload.origin||saved.title!==title||saved.address!==address)
     return reply({error:"This submission conflicts with an existing request. No project was changed."},409);
   return reply({project:saved,created:inserted.length===1},inserted.length?201:200);
 }
 if(input.action!==undefined&&input.action!=="list")return reply({error:"Invalid action"},400);
 const projects:unknown[]=[];
 let cursor="";
 for(let page=0;page<11;page++){
   const params=new URLSearchParams({select:"source_id,payload",order:"source_id.asc",limit:"50"});
   if(cursor)params.set("source_id","gt."+cursor);
   const rows=await read("awl_permit_imports?"+params.toString()) as {source_id:string,payload:unknown}[];
   if(!Array.isArray(rows)||rows.length>50)throw Error("Permit list invalid");
   for(const row of rows){
     if(!/^[a-f0-9]{32}$/.test(row.source_id)||row.source_id<=cursor)throw Error("Permit list invalid");
     cursor=row.source_id;
     projects.push(row.payload);
   }
   if(rows.length<50)return reply({projects,canCreate:true});
 }
 throw Error("Permit list exceeds the supported limit");
 }catch{return reply({error:"Permit workspace unavailable"},503);}
});
