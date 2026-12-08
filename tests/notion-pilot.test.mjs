import assert from 'node:assert/strict';
import {makeHandler} from '../netlify/functions/permits-notion-pilot.mjs';
const project='12345678123412341234123456789012', view='abcdef12123412341234123456789012';
const token='fictional_token.'+'a'.repeat(43);
const vars={NOTION_PILOT_ENABLED:'1',NOTION_PILOT_PROJECT_ID:project,NOTION_PILOT_VIEW_ID:view,AWL_PERSONAL_OWNER_EMAIL:'owner@example.test',NOTION_API_KEY:'fixture-key'};
const calls=[];
let email='owner@example.test', childrenDenied=false;
const handler=makeHandler({env:n=>vars[n],request:async(url,opts)=>{
 calls.push([url,opts]);
 if(url.endsWith('/awl-api')){
  assert.deepEqual(JSON.parse(opts.body),{action:'me',token});
  assert.equal(opts.headers.Authorization,undefined);
  return Response.json({email});
 }
 assert.ok(url.startsWith('https://api.notion.com/v1/'));
 assert.equal(opts.method,undefined); assert.equal(opts.headers.Authorization,'Bearer fixture-key');
 assert.equal(opts.redirect,'error');
 if(url.includes('/pages/')) return Response.json({id:project,properties:{Name:{type:'title',title:[{plain_text:'Fixture job'}]},Status:{type:'status',status:{name:'In Progress'}},Documents:{type:'files',files:[{name:'Drawing.pdf',file:{url:'https://not-for-client.example.test/signed'}}]}}});
 if(url.includes('/blocks/'))return childrenDenied?new Response(null,{status:403}):Response.json({has_more:true,results:[{type:'paragraph',paragraph:{rich_text:[{plain_text:'Design note'}]}}]});
 if(url.includes('/comments'))return Response.json({results:[{rich_text:[{plain_text:'Inspect setback'}],created_time:'2026-12-08T01:14:00Z'}]});
 return Response.json({name:'Permit Status',type:'board'});
}});
const run=(host='https://atlantawholesaleled.com',payload={token,projectId:project},origin=host)=>handler(new Request(host+'/pilot',{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(payload)}));
assert.equal((await run('https://deploy-preview.example.test')).status,404);
assert.equal((await run(undefined,undefined,'https://another.example.test')).status,404);
assert.equal((await run(undefined,{token:'bogus',projectId:project})).status,401);
vars.NOTION_PILOT_ENABLED='0'; assert.equal((await run()).status,404); vars.NOTION_PILOT_ENABLED='1';
assert.equal(calls.length,0);
email='staff@example.test'; assert.equal((await run()).status,403); assert.equal(calls.length,1);
email='owner@example.test'; assert.equal((await run(undefined,{token,projectId:'0'.repeat(32)})).status,404); assert.equal(calls.length,2);
const response=await run();assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'private, no-store');
const data=await response.json();assert.deepEqual(data.fields,[{label:'Name',value:'Fixture job'},{label:'Status',value:'In Progress'}]);
assert.deepEqual(data.comments,[{text:'Inspect setback',date:'2026-12-08'}]);
assert.deepEqual(data.files,['Drawing.pdf']);assert.deepEqual(data.view,{name:'Permit Status',type:'board'});assert.equal(data.partial,true);
assert.ok(!JSON.stringify(data).includes('not-for-client'));assert.ok(!JSON.stringify(data).includes('fixture-key'));
childrenDenied=true;assert.equal((await (await run()).json()).notes,null);
console.log('PASS: private owner gate, fixed pilot scope, read-only provider requests, partial data, no cache or leaked tokens');
