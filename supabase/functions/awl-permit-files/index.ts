const origin = new Set(["https://atlantawholesaleled.com","https://www.atlantawholesaleled.com"]);
const enc=new TextEncoder();
const bytes=(s:string)=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
const bucket="awl-permit-originals";
const sha=async(input:ArrayBuffer|Uint8Array)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",input))).map(a=>a.toString(16).padStart(2,"0")).join("");
const objectKey=async (project:string,name:string)=>project+"/"+await sha(enc.encode(name));
const sendStore=async (base:string,service:string,path:string,init:RequestInit={})=>fetch(base+"/storage/v1/"+path,{...init,headers:{apikey:service,Authorization:"Bearer "+service,...init.headers}});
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
 const data=JSON.parse(body);
 const project=data.project;
 if(typeof project!=="string"||!/^[a-f0-9]{32}$/.test(project))return reply({error:"Invalid project"},400);
 const projectRows=await read("awl_permit_imports?select=payload&source_id=eq."+project);
 if(projectRows.length!==1)return reply({error:"Project not found"},404);
 const refs=projectRows[0].payload.refs||[];
 const names=[...new Set(refs.map((r:{path:string})=>r.path.split("/").pop()))] as string[];
 const types:Record<string,string>={png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",webp:"image/webp",gif:"image/gif",pdf:"application/pdf"};
 const fileType=(name:string)=>types[name.split(".").pop()?.toLowerCase()||""];
 if(data.action==="list"){
  const list=await sendStore(base,service,"object/list/"+bucket,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({prefix:project,limit:500,offset:0})});
  if(!list.ok)throw Error("File listing failed");
  const found=new Set((await list.json()).map((v:{name:string})=>v.name));
  const files=[];
  for(const name of names){const hash=(await objectKey(project,name)).split("/").pop();if(fileType(name)&&found.has(hash))files.push({name,type:fileType(name)});}
  return reply({files});
 }
 if(data.action!=="get"||typeof data.name!=="string"||!names.includes(data.name)||!fileType(data.name))return reply({error:"File not found"},404);
 const asset=await sendStore(base,service,"object/authenticated/"+bucket+"/"+await objectKey(project,data.name));
 if(asset.status===404)return reply({error:"File not found"},404);
 if(!asset.ok)throw Error("Read failed");
 return new Response(asset.body,{headers:{...h,"Content-Type":fileType(data.name),"Content-Disposition":"attachment"}});
 }catch{return reply({error:"Permit files unavailable"},503);}
});