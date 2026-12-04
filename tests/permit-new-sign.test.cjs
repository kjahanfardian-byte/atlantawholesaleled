const {test}=require('node:test'),assert=require('node:assert/strict');
const {stripTypeScriptTypes}=require('node:module');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const src=stripTypeScriptTypes(readFileSync(resolve(__dirname,'../supabase/functions/awl-permits/index.ts'),'utf8'),{mode:'strip'});
const secret='fictional shared secret for tests', email='testing@example.invalid';
const req1='12345678-1234-4123-8123-123456789abc',req2='12345678-1234-4123-8123-123456789def';
const domain='https://atlantawholesaleled.com';
const headers={'Content-Type':'application/json',Origin:domain};
async function token(identity={email,exp:Date.now()+60_000},signWith=secret){
 const data=Buffer.from(JSON.stringify(identity)).toString('base64url');
 const enc=new TextEncoder(), key=await crypto.subtle.importKey('raw',enc.encode(signWith),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return data+'.'+Buffer.from(await crypto.subtle.sign('HMAC',key,enc.encode(data))).toString('base64url');
}
function mock(seed=[]){
 const rows=new Map(seed.map(x=>[x.source_id,x]));
 const reads=[],writes=[];
 async function fetch(url,init){
  const {pathname,searchParams:params}=new URL(url);
  if(pathname.endsWith('/awl_settings'))return Response.json([{key:'session_secret',value:secret},{key:'admin_email',value:email}]);
  assert.ok(pathname.endsWith('/awl_permit_imports'));
  if(init.method==='POST'){
   const row=JSON.parse(init.body); writes.push(row);
   assert.equal(init.headers.Prefer,'resolution=ignore-duplicates,return=representation');
   assert.equal(params.get('on_conflict'),'source_id');
   if(rows.has(row.source_id))return Response.json([]);
   rows.set(row.source_id,row);
   return Response.json([row],{status:201});
  }
  reads.push(url);
  const filter=params.get('source_id')||'';
  if(filter.startsWith('eq.'))return Response.json([rows.get(filter.slice(3))].filter(Boolean));
  const after=filter.replace(/^gt\./,'');
  return Response.json([...rows.values()].filter(row=>row.source_id>after).sort((a,b)=>a.source_id.localeCompare(b.source_id)).slice(0,50));
 }
 let handler;const Deno={serve(fn){handler=fn;},env:{get(k){return k==='SUPABASE_URL'?'https://test.invalid':'fictional-service-key';}}};
 new Function('Deno','fetch',src)(Deno,fetch);
 return {rows,reads,writes,ask:(body,h=headers)=>handler(new Request('https://test.invalid/permits',{method:'POST',headers:h,body:JSON.stringify(body)}))};
}
test('existing authenticated list continues to return exact imported payload and capability without writing',async()=>{
 const old={source_id:'0'.repeat(32),payload:{project:'0'.repeat(32),title:'Legacy sample'}};
 const m=mock([old]),r=await m.ask({token:await token()});
 assert.equal(r.status,200);assert.deepEqual(await r.json(),{projects:[old.payload],canCreate:true});assert.equal(m.writes.length,0);
});
test('rejects missing, expired, wrong email, forged token and wrong origin with no writes',async()=>{
 const m=mock();
 for(const t of [null,await token({email,exp:Date.now()-1}),await token({email:'other@example.invalid',exp:Date.now()+60000}),await token(undefined,'invalid signing value')]){
  assert.equal((await m.ask({token:t,action:'create',requestId:req1,title:'Test',address:'123 Example St'})).status,401);
 }
 assert.equal((await m.ask({token:await token(),action:'create',requestId:req1,title:'Test',address:'123 Example St'},{...headers,Origin:'https://not-authorized.invalid'})).status,403);
 assert.equal(m.writes.length,0);
});
test('rejects blank, oversized, control-laden fields before any writes',async()=>{
 const m=mock(),t=await token();
 for(const [title,address] of [['','123 Example St'],['Title','  '],['a'.repeat(121),'123 Example St'],['Title','address\u0000']]){
  assert.equal((await m.ask({token:t,action:'create',requestId:req1,title,address})).status,400);
 }
 assert.equal(m.writes.length,0);
});
test('same request handles concurrent retry; two deliberate repeats get separate records',async()=>{
 const m=mock(),t=await token();
 const data={token:t,action:'create',requestId:req1,title:'Sign Example',address:'123 Example St'};
 const [a,b]=await Promise.all([m.ask(data),m.ask(data)]);
 assert.deepEqual([a.status,b.status].sort(),[200,201]);
 const one=(await a.json()).project,two=(await b.json()).project;
 assert.deepEqual(one,two); assert.match(one.project,/^[a-f0-9]{32}$/); assert.deepEqual(one.sites,[]);assert.deepEqual(one.refs,[]);
 const later=await m.ask({...data,title:'  Sign   Example   ',address:' 123 Example St '});
 assert.equal(later.status,200);assert.equal((await later.json()).project.project,one.project);
 const conflict=await m.ask({...data,address:'345 Example St'});
 assert.equal(conflict.status,409);
 const writes=m.writes.length;
 const invalid=await m.ask({...data,requestId:'garbage'});
 assert.equal(invalid.status,400);assert.equal(m.writes.length,writes);
 const other=await m.ask({...data,requestId:req2});
 assert.equal(other.status,201);assert.notEqual((await other.json()).project.project,one.project);
 const listed=await (await m.ask({token:t})).json();
 assert.equal(listed.projects.length,2);assert.equal(m.rows.size,2);assert.ok(listed.projects.some(p=>p.project===one.project));
});
test('a pre-existing record at the ID is never overwritten',async()=>{
 const t=await token(),data={token:t,action:'create',requestId:req1,title:'Example',address:'123 Example St'}, fresh=mock();
 const project=(await (await fresh.ask(data)).json()).project.project;
 const existing={source_id:project,payload:{project,title:'Legacy import'}};
 const m=mock([existing]); assert.equal((await m.ask(data)).status,409);assert.deepEqual(m.rows.get(project),existing);
});
