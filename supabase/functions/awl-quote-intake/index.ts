// Keep public intake disabled until private storage, staff access and abuse controls are verified.
const origins=new Set(["https://atlantawholesaleled.com","https://www.atlantawholesaleled.com"]);
const encode=new TextEncoder();
const decode=(s:string)=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")),v=>v.charCodeAt(0));
const idPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const receiptPattern=/^[a-f0-9-]{36}$/;
const types=new Set(["Electrical contractor","Electrical distributor","Sign or lighting shop","Property management","Other trade"]);
const fulfill=new Set(["Tucker pickup","Shipping","Not sure yet"]);
function value(v:unknown,n:number){
 if(typeof v!=="string"||v.length>n||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v))throw Error("Invalid field");
 return v.trim();
}
function fields(x:any){
 const name=value(x.name,100), company=value(x.company,150), email=value(x.email,254).toLowerCase(), phone=value(x.phone,40), business=value(x.business,40), fulfillment=value(x.fulfillment,30), notes=value(x.notes,1500);
 if(!name||!company||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!types.has(business)||!fulfill.has(fulfillment))throw Error("Invalid contact");
 if(!Array.isArray(x.items)||x.items.length<1||x.items.length>20)throw Error("Invalid items");
 const items=x.items.map((item:any)=>{
  const product=value(item?.product,160);
  if(!product||!Number.isInteger(item.quantity)||item.quantity<1||item.quantity>9999)throw Error("Invalid item");
  return {product,quantity:item.quantity};
 });
 return {name,company,email,phone,business,fulfillment,notes,items};
}
async function boundedBody(req:Request){
 if(!req.body)throw Error("Missing body");
 const reader=req.body.getReader();
 const out=new Uint8Array(12000);
 let size=0;
 while(true){
  const {done,value}=await reader.read();if(done)break;
  if(size+value.length>out.length){await reader.cancel();throw Error("Request too large");}
  out.set(value,size);size+=value.length;
 }
 return JSON.parse(new TextDecoder().decode(out.subarray(0,size)));
}
const hmac=async (text:string,secret:string)=>{
 const key=await crypto.subtle.importKey("raw",encode.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const hash=await crypto.subtle.sign("HMAC",key,encode.encode(text));
 return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
};
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get("Origin")||"";
 const h:Record<string,string>={"Cache-Control":"private, no-store","Content-Type":"application/json","Vary":"Origin","X-Content-Type-Options":"nosniff"};
 if(!origins.has(origin))return new Response(null,{status:403,headers:h});
 Object.assign(h,{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"content-type","Access-Control-Allow-Methods":"GET, POST, OPTIONS"});
 const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:h});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:h});
 const endpoint=Deno.env.get("SUPABASE_URL"),secret=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),rateKey=Deno.env.get("AWL_QUOTE_RATE_KEY");
 const enabled=Deno.env.get("AWL_QUOTE_INTAKE_ENABLED")==="true"&&!!endpoint&&!!secret&&!!rateKey&&rateKey.length>=32;
 if(req.method==="GET")return reply({available:enabled});
 if(req.method!=="POST")return reply({error:"Method unavailable."},405);
 if(!req.headers.get("Content-Type")?.toLowerCase().startsWith("application/json"))return reply({error:"Use JSON."},415);
 let input:any;
 try{input=await boundedBody(req);if(!input||typeof input!=="object")throw Error("Invalid payload");}
 catch{return reply({error:"Invalid request."},400);}
 const store=async(path:string,init?:RequestInit)=>{
  if(!endpoint||!secret)throw Error("Storage unavailable");
  const r=await fetch(endpoint+"/rest/v1/"+path,{...init,headers:{apikey:secret,Authorization:"Bearer "+secret,"Content-Type":"application/json"},cache:"no-store"});
  if(!r.ok)throw Error("Storage unavailable");
  return r.json();
 };
 if(input.action==="inbox"){
  const denied=()=>reply({error:"Staff sign-in required."},401);
  const token=input.token;
  if(typeof token!=="string"||!/^([\w-]{10,1500})\.([\w-]{43})$/.test(token))return denied();
  const [p,s]=token.split(".");
  let identity:{email?:string;exp?:number};
  try{identity=JSON.parse(new TextDecoder().decode(decode(p)));if(typeof identity.email!=="string"||!Number.isFinite(identity.exp)||!(Number(identity.exp)>Date.now()))return denied();}
  catch{return denied();}
  try{
   const lookup=await store("awl_settings?select=key,value&key=in.(session_secret,admin_email)");
   const map=Object.fromEntries(lookup.map((v:{key:string,value:string})=>[v.key,v.value]));
   if(!map.session_secret||!map.admin_email||identity.email.toLowerCase()!==map.admin_email.toLowerCase())return denied();
   const key=await crypto.subtle.importKey("raw",encode.encode(map.session_secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
   if(!await crypto.subtle.verify("HMAC",key,decode(s),encode.encode(p)))return denied();
   const rows=await store("awl_quote_requests?select=receipt_id,created_at,payload&order=created_at.desc,receipt_id.desc&limit=100");
   return reply({requests:rows});
  }catch{return reply({error:"Quote inbox unavailable."},503);}
 }
 if(input.action!=="submit")return reply({error:"Request not supported."},400);
 if(!enabled)return reply({error:"Online quote requests are unavailable. Use the email draft instead."},503);
 if(input.website!==""||typeof input.requestId!=="string"||!idPattern.test(input.requestId))return reply({error:"Invalid request."},400);
 let data;
 try{data=fields(input);}catch{return reply({error:"Enter your contact details, fulfillment and a valid quantity for each item."},400);}
 try{
  const result=await store("rpc/awl_store_quote",{method:"POST",body:JSON.stringify({q_request:input.requestId,q_contact:await hmac(data.email,rateKey!),q_data:data})});
  if(result.status==="limited")return reply({error:"Too many requests. Please try again later."},429);
  if(result.status==="conflict")return reply({error:"This request already used different details. Nothing was changed."},409);
  if(!["created","existing"].includes(result.status)||!receiptPattern.test(result.receipt))throw Error("No receipt");
  return reply({receipt:result.receipt},result.status==="created"?201:200);
 }catch{return reply({error:"Couldn’t confirm your request. Retry with the same details."},503);}
});
