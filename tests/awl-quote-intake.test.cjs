const {test}=require("node:test"),a=require("node:assert/strict");
const {stripTypeScriptTypes}=require("node:module");
const {readFileSync}=require("node:fs");
const src=stripTypeScriptTypes(readFileSync(new URL("../supabase/functions/awl-quote-intake/index.ts","file://"+__filename),"utf8"),{mode:"strip"});
const origin="https://atlantawholesaleled.com";
const id="0cfb62ce-f395-435f-af94-ff0e805ed554";
const receipt="ed2b62ce-f395-435f-af94-ff0e805ed254";
const starter={action:"submit",requestId:id,website:"",name:"Fictional Buyer",company:"Fictional Electric",email:"test@example.invalid",phone:"",business:"Other trade",fulfillment:"Shipping",notes:"Project ZIP",items:[{product:"Fictional Bay",quantity:2}]};
const secret="synthetic staff sign key, not a real secret";
async function tok(email="admin@example.invalid",what=secret,exp=Date.now()+60_000){
 const p=Buffer.from(JSON.stringify({email,exp})).toString("base64url");
 const k=await crypto.subtle.importKey("raw",new TextEncoder().encode(what),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 return p+"."+Buffer.from(await crypto.subtle.sign("HMAC",k,new TextEncoder().encode(p))).toString("base64url");
}
function fixture({enabled=true,drop=false,limited=false}={}){
 let fn, loses=drop, reads=0, calls=0, saved=0;
 const Deno={serve:f=>fn=f,env:{get:key=>({AWL_QUOTE_INTAKE_ENABLED:enabled?"true":"false",AWL_QUOTE_RATE_KEY:"fictional quote limiting key at least long enough",SUPABASE_URL:"https://db.invalid",SUPABASE_SERVICE_ROLE_KEY:"only test"})[key]}};
 const map=new Map();
 const fetch=async(url,req)=>{
  if(url.includes("awl_settings"))return Response.json([{key:"session_secret",value:secret},{key:"admin_email",value:"admin@example.invalid"}]);
  if(url.includes("awl_quote_requests?")){
   reads++;return Response.json([...map.values()].map(x=>({receipt_id:receipt,created_at:"2026-12-07",payload:x})));
  }
  a.match(url,/\/rpc\/awl_store_quote$/);
  const body=JSON.parse(req.body);calls++;
  a.match(body.q_contact,/^[a-f0-9]{64}$/);a.notEqual(body.q_contact,body.q_data.email);
  const previous=map.get(body.q_request);
  if(previous)return Response.json(JSON.stringify(previous)===JSON.stringify(body.q_data)?{status:"existing",receipt}:{status:"conflict"});
  if(limited)return Response.json({status:"limited"});
  map.set(body.q_request,body.q_data);saved++;
  if(loses){loses=false;throw Error("receipt acknowledgement lost");}
  return Response.json({status:"created",receipt});
 };
 new Function("Deno","fetch",src)(Deno,fetch);
 return {
  ask:(body,opts={})=>fn(new Request("https://provider.invalid/quote",{method:opts.method||"POST",headers:{Origin:opts.origin||origin,"Content-Type":opts.mime||"application/json"},body:opts.method==="GET"?undefined:opts.raw??JSON.stringify(body)})),
  tally:()=>({reads,calls,saved})
 };
}
test("public availability is false until explicitly enabled; wrong origin is refused",async()=>{
 const f=fixture({enabled:false});
 a.deepEqual(await (await f.ask(null,{method:"GET"})).json(),{available:false});
 a.equal((await f.ask(starter)).status,503);
 a.equal((await f.ask(starter,{origin:"https://other.invalid"})).status,403);
 a.deepEqual(f.tally(),{reads:0,calls:0,saved:0});
});
test("invalid JSON / size, honeypot, quantities and missing fields are rejected",async()=>{
 const f=fixture();
 for(const x of [{...starter,website:"filled"}, {...starter,items:[{product:"Fixture",quantity:0}]},{...starter,email:"broken"},{...starter,fulfillment:""},{...starter,company:""}])a.equal((await f.ask(x)).status,400);
 a.equal((await f.ask(null,{raw:"a".repeat(12001)})).status,400);
 a.equal((await f.ask(starter,{mime:"text/plain"})).status,415);
 a.equal(f.tally().calls,0);
});
test("ack loss, retries, conflict and real receipt behavior",async()=>{
 const f=fixture({drop:true});
 a.equal((await f.ask(starter)).status,503);
 const again=await f.ask(starter);
 a.equal(again.status,200);
 a.deepEqual(await again.json(),{receipt});
 a.equal((await f.ask({...starter,notes:"modified"})).status,409);
 a.equal(f.tally().saved,1);
 const ordinary=await fixture().ask(starter);
 a.equal(ordinary.status,201);a.deepEqual(await ordinary.json(),{receipt});
});
test("rate limit has no success receipt and does not save",async()=>{
 const f=fixture({limited:true}),r=await f.ask(starter);
 a.equal(r.status,429);a.equal((await r.json()).receipt,undefined);a.equal(f.tally().saved,0);
});
test("staff inbox authorization rejects guest, expiry and forged tokens; admin can read without modifying",async()=>{
 const f=fixture();
 a.equal((await f.ask(starter)).status,201);
 for(const t of [null,await tok("other@example.invalid"),await tok("admin@example.invalid","bad"),await tok(undefined,undefined,Date.now()-10)])
  a.equal((await f.ask({action:"inbox",token:t})).status,401);
 a.equal(f.tally().reads,0);
 const r=await f.ask({action:"inbox",token:await tok()});
 a.equal(r.status,200);
 const payload=await r.json();
 a.equal(payload.requests[0].payload.email,"test@example.invalid");
 a.deepEqual(f.tally(),{reads:1,calls:1,saved:1});
});
