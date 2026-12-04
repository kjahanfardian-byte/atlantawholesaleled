const {test}=require('node:test'),a=require('node:assert/strict'),{readFileSync}=require('node:fs'),{resolve}=require('node:path');
const js=readFileSync(resolve(__dirname,'../permits.js'),'utf8');
const slice=(from,to)=>{const i=js.indexOf(from),j=js.indexOf(to,i);a.ok(i>=0&&j>=i);return js.slice(i,j);};
const functions=slice('function permitNewSignMatchKey','const taskApi=');
const officeCode=slice('  if(source.project&&token&&temporary.length<10)','  sections.outreach.append(section);');
const base=(project,title,props={})=>({project,title,sites:[],...props});
const legacy=base('1'.repeat(32),'Same Title',{address:'Do not infer this',sites:[{address:'Do not infer either'}]});
const manual=base('2'.repeat(32),'Same Title',{origin:'staff-new-sign',address:'100 Example Rd'});
class Element{
 constructor(tag,text,cls){this.tag=tag;this.textContent=text||'';this.className=cls;this.children=[];this.value='';this.disabled=false;this.handlers={};this.validity={valid:true};}
 append(...children){this.children.push(...children);}
 replaceChildren(...children){this.children=children;}
 addEventListener(name,fn){this.handlers[name]=fn;}
 setAttribute(k,v){this[k]=v;}
 get isConnected(){return true;}
 descendants(){return this.children.flatMap(x=>x instanceof Element?[x,...x.descendants()]:[]);}
 querySelector(tag){return this.descendants().find(x=>x.tag===tag)||null;}
 focus(){}
 reset(){for(const x of this.descendants())if(x.tag==='input')x.value='';}
 async fire(e){return this.handlers[e]?.({preventDefault(){}});}
}
const byText=(node,label)=>{const item=node.descendants().find(el=>el.textContent===label);a.ok(item,label);return item;};
const el=(...p)=>new Element(...p);
function store(){const m=new Map();return {getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};}
test('existing suggestions include imported and manual exact titles; acknowledgement retry and intentional repeat',async()=>{
 const projects=el('main'),sessionStorage=store(),posted=[];
 let failFirst=true;const fetch=async (_url,init)=>{
  const body=JSON.parse(init.body);posted.push(body);
  if(failFirst){failFirst=false;throw Error('ack lost after server save');}
  const created=posted.length!==2;
  const p=base((created?'4':'3').repeat(32),body.title,{origin:'staff-new-sign',address:body.address});
  return Response.json({project:p,created},{status:created?201:200});
 };
 let run=new Function('el','projects','sessionStorage','fetch','currentToken','render',functions+';let request=0,permitResizeCleanup=null;const api="mock";return renderWorkspace;')(el,projects,sessionStorage,fetch,()=>'test-sign-session',()=>{});
 run([legacy,manual,base('5'.repeat(32),'Another Same Title')],{canCreate:true});
 const fill=async()=>{
  await byText(projects,'New Sign').fire('click');
  const ptitle=byText(projects,'Project name'), paddr=byText(projects,'Site address');
  const parent=(n)=>projects.descendants().find(x=>x.children.includes(n));
  const title=parent(ptitle).children[1],address=parent(paddr).children[1];
  title.value='Same Title';await title.fire('input');address.value='100 Example Rd';
  return projects.descendants().find(x=>x.tag==='form');
 };
 let form=await fill();
 a.equal(projects.descendants().filter(x=>x.textContent==='Open Same Title').length,2);
 a.equal(projects.descendants().some(x=>x.textContent.includes('Imported from Notion')),true);
 a.equal(form.descendants().some(x=>x.textContent.includes('Do not infer')),false);
 await form.fire('submit');
 byText(projects,'Could not confirm the save. Retry with the same details.');
 // Reload the component without its in-memory map; session storage still holds the request.
 projects.replaceChildren();
 run([legacy,manual],{canCreate:true});
 form=await fill();await form.fire('submit');
 byText(projects,'This submission was already saved. Opened its project.');
 a.equal(posted[0].requestId,posted[1].requestId);
 form=await fill();await form.fire('submit');
 byText(projects,'Draft sign project created.');
 a.notEqual(posted[1].requestId,posted[2].requestId);
});
test('only staff saved address prefills editable office draft; edited value goes to tab-local draft',async()=>{
 const run=new Function('source','el','permitOfficeDrafts',functions+`
 const token='sample-staff', temporary=[], section=el('section'), job=el('div'), p={sites:[]};
 const currentToken=()=>token, render=()=>{};
 job.querySelectorAll=()=>({item:()=>null});
 `+officeCode+';return section;');
 const map=new Map(), form=run(manual,el,map).querySelector('form');
 const inputs=form.descendants().filter(e=>e.tag==='input');
 a.equal(inputs[1].value,'100 Example Rd');
 inputs[0].value='Sample permit office';inputs[1].value='200 Edited Rd';
 await form.fire('submit');
 a.equal(map.get(manual.project)[0].address,'200 Edited Rd');
 a.equal(manual.address,'100 Example Rd');
 const imported=run(legacy,el,map).querySelector('form');
 a.equal(imported.descendants().filter(e=>e.tag==='input')[1].value,'');
});
