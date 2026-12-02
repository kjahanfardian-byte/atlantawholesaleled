'use strict';
const api='https://byqzgilixiyvcxcszjrv.supabase.co/functions/v1/awl-permits';
const statusEl=document.getElementById('permit-status');
const projects=document.getElementById('permit-projects');
const retry=document.getElementById('permit-retry');
const el=(tag,text,cls)=>{const x=document.createElement(tag);if(text!=null)x.textContent=text;if(cls)x.className=cls;return x;};
function addLink(host,name,url) {
  try { const dest=new URL(url); if(dest.protocol!=='https:')return;
    const a=el('a',name);a.href=dest.href;a.target='_blank';a.rel='noopener noreferrer';host.append(el('p'));
    host.lastChild.append(a);
  } catch { /* Imported link could not be parsed. */ }
}
function cardDetails(title) {
  const d=el('details',null,'card');d.append(el('summary',title));return d;
}
const formatDate=s=>{const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(s);return m?new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(s+'T00:00:00Z')):s;};

const permitDrafts=new Map();
let permitDraftToken=null;
function permitTemplate(kind,p,s){
 const addr=s.address||'[SITE ADDRESS]', name=s.name||'[BUSINESS NAME]', office=s.authority||'[PERMIT OFFICE]';
 if(kind==='jurisdiction')return {
  subject:'Sign Permit Inquiry - '+addr,
  body:`Hello,

We're a sign contractor looking to permit a new sign at ${addr}. The proposed scope is [SIGN TYPE, SIZE, MOUNTING AND ILLUMINATION].

Could you confirm whether your office handles this site, the parcel ID and zoning, and where to file? Which forms and fees apply, and what size, height and setback rules should we check?

Thank you,
[SIGNER NAME]
[COMPANY NAME]`};
 if(kind==='code')return {
  subject:'Sign Code Questions - '+name+' at '+addr,
  body:`Hello,

We are preparing a sign permit application for ${name} at ${addr} (Parcel [PARCEL ID]). The proposed sign is [SIGN TYPE, MOUNTING, DIMENSIONS, HEIGHT AND ILLUMINATION].

Could you confirm the applicable zoning or overlay, allowed sign types, how sign area is measured, required setbacks and any illumination restrictions?

Thank you,
[SIGNER NAME]
[COMPANY NAME]`};
 if(kind==='size')return {
  subject:'Sign Size Question - '+name+', '+addr,
  body:`Hello,

I'm preparing the proposed sign design for ${name} at ${addr} (Parcel [PARCEL ID], [ZONING]). The proposed sign is [SIGN TYPE, MOUNTING, SIZE AND PLACEMENT].

Could you confirm if the proposed size is allowed? If not, what maximum size would you approve? [ADD DESIGN ATTACHMENT BEFORE SENDING]

Thank you,
[SIGNER NAME]
[COMPANY NAME]`};
 if(kind==='followup')return {
  subject:'Re: [ORIGINAL SUBJECT]',
  body:`Hello,

I wanted to follow up on my email from [DATE OF FIRST EMAIL] about the proposed sign for ${name} at ${addr}. Could you help with the following?

[RESTATE THE OPEN QUESTIONS]

Thank you,
[SIGNER NAME]
[COMPANY NAME]`};
 if(kind==='status')return {
  subject:'Re: [ORIGINAL SUBJECT]',
  body:`Hello,

I'm following up with ${office} on the sign permit application for ${name} at ${addr}.

Permit: [SELECT APPLICATION ID]
Parcel: [PARCEL ID]

Could you let us know the current review status and whether you need anything else from us?

Thank you,
[SIGNER NAME]
[COMPANY NAME]`};
 return {subject:'',body:''};
}
function renderPermitComposer(box,p,s){
 const key=JSON.stringify([p.project||p.title,s.name,s.address]);
 let draft=permitDrafts.get(key);
 if(!draft){draft={kind:'jurisdiction',to:s.contact||'',cc:'',...permitTemplate('jurisdiction',p,s),edited:false};permitDrafts.set(key,draft);}
 const d=el('details',null,'permit-composer');d.append(el('summary','Compose email'));
 const note=el('p','Draft only. Gmail is not connected. Drafts stay in this tab and clear on refresh or sign-out. Verify the recipient before sending.','muted');d.append(note);
 const make=(label,tag,initial)=>{
  const wrap=el('label',null,'permit-compose-field');const input=el(tag);if(initial!=null)input.value=initial;
  wrap.append(el('span',label),input);d.append(wrap);return input;
 };
 const kind=make('Template','select');
 for(const [value,title] of [['jurisdiction','Jurisdiction and filing'],['code','Sign code questions'],['size','Design size check'],['followup','Follow-up on inquiry'],['status','Application status'],['blank','Blank email']]){const o=el('option',title);o.value=value;kind.append(o);}
 kind.value=draft.kind;
 const to=make('To','input',draft.to);to.type='email';to.multiple=true;
 const cc=make('CC','input',draft.cc);cc.type='email';cc.multiple=true;
 const subject=make('Subject','input',draft.subject);
 const body=make('Message','textarea',draft.body);body.rows=10;
 for(const [field,input] of Object.entries({to,cc,subject,body}))input.addEventListener('input',()=>{draft[field]=input.value;if(field==='subject'||field==='body')draft.edited=true;});
 const action=el('button','Load template');action.type='button';
 const copy=el('button','Copy draft');copy.type='button';
 const feedback=el('p',null,'muted');feedback.setAttribute('role','status');
 action.addEventListener('click',()=>{
  if(draft.edited&&!window.confirm('Replace the subject and message with this template?'))return;
  draft.kind=kind.value;const t=permitTemplate(kind.value,p,s);draft.subject=subject.value=t.subject;draft.body=body.value=t.body;draft.edited=false;
  feedback.textContent='Template loaded. Review any fields in brackets.';
 });
 copy.addEventListener('click',async()=>{
  const tmp=['To: '+to.value,...(cc.value?['CC: '+cc.value]:[]),'Subject: '+subject.value,'',body.value].join('\n');
  try{await navigator.clipboard.writeText(tmp);feedback.textContent='Draft copied. Nothing was sent.';}catch{feedback.textContent='Clipboard unavailable. Select and copy the subject or message manually.';}
 });
 const buttons=el('div',null,'permit-compose-actions');buttons.append(action,copy);d.append(buttons,feedback);box.append(d);
}


const localPermitFiles=new Map();
const getFileName=path=>String(path||'').split('/').pop();
const acceptedPermitFile=f=>/\.(png|jpe?g|webp|gif|pdf)$/i.test(f.name)&&f.size<=20*1024*1024&&/^(image\/(png|jpeg|webp|gif)|application\/pdf)$/.test(f.type);
function clearPermitFiles(){
 for(const a of localPermitFiles.values())for(const f of a.values())URL.revokeObjectURL(f.url);
 localPermitFiles.clear();
}

const archiveApi='https://byqzgilixiyvcxcszjrv.supabase.co/functions/v1/awl-permit-files';
const archiveFiles=new Map();
function clearArchiveFiles(){
 for(const entries of archiveFiles.values())for(const f of entries.values())if(f.url)URL.revokeObjectURL(f.url);
 archiveFiles.clear();
}
async function archiveRequest(project,token,action,name){
 if(!project||!token||token!==currentToken())throw Error('Staff sign-in required');
 const r=await fetch(archiveApi,{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({project,token,action,name})});
 if(!r.ok||token!==currentToken())throw Error('Original unavailable');
 return r;
}

function renderDesign(p,host){
 host.append(el('h3','Design & files'),el('p','Preview the job’s design images and supporting PDFs. Shared originals open after staff sign-in. If an original is still missing, you can preview your local copy.','muted'));
 const key=p.project||p.title;
 if(!localPermitFiles.has(key))localPermitFiles.set(key,new Map());
 const files=localPermitFiles.get(key);
 const refs=p.refs||[];
 const token=currentToken();
 let shared=archiveFiles.get(key);
 if(!shared){shared=new Map();archiveFiles.set(key,shared);}
 let loaded=false,loadStarted=false, galleryVersion=0;
 async function retrieve(entry,name){
  if(entry.url)return entry.url;
  if(!entry.pending)entry.pending=(async()=>{
    const r=await archiveRequest(p.project,token,'get',name);
    const blob=await r.blob();
    if(currentToken()!==token)throw Error('Session changed');
    entry.url=URL.createObjectURL(blob);return entry.url;
  })().finally(()=>{entry.pending=null;});
  return entry.pending;
 }
 const known=refs.map(r=>getFileName(r.path));
 const label=el('label',null,'permit-file-label');label.append(el('span','Choose files to preview'));
 const pick=el('input');pick.type='file';pick.multiple=true;pick.accept='.png,.jpg,.jpeg,.webp,.gif,.pdf';label.append(pick);
 const note=el('p','Choosing files below previews them on this device only. It does not upload them.','muted');
 const info=el('p',null,'muted');info.setAttribute('role','status');
 const gallery=el('div',null,'permit-gallery');
 function show(){
  const version=++galleryVersion;gallery.replaceChildren();
  for(const r of refs){
   const title=r.label||getFileName(r.path);const name=getFileName(r.path);
   const item=el('article',null,'card');item.append(el('strong',title));
   if(title!==name)item.append(el('div',name,'muted'));
   const f=files.get(name);
   if(!f){
    const publish=shared.get(name);
    if(!publish){item.append(el('p',loaded?'Original file not attached':'Checking for a shared original…','muted'));gallery.append(item);continue;}
    item.append(el('p','Shared with staff','muted'));
    if(publish.type.startsWith('image/')){
      const img=el('img');img.alt=title;img.loading='lazy';img.decoding='async';img.hidden=true;item.append(img);
      const imgState=el('span','Loading image…','muted');item.append(imgState);
      if(publish.url){img.src=publish.url;img.hidden=false;imgState.hidden=true;}
      else retrieve(publish,name).then(url=>{
        if(version===galleryVersion&&item.isConnected){img.src=url;img.hidden=false;imgState.hidden=true;}
      }).catch(()=>{if(version===galleryVersion&&item.isConnected)imgState.textContent='Image unavailable. Try Download original.';});
    }
    const button=el('button',publish.type==='application/pdf'?'Download PDF':'Download original');button.type='button';
    button.addEventListener('click',async()=>{
     button.disabled=true;
     try{const url=await retrieve(publish,name);if(currentToken()!==token||!item.isConnected)return;
      const anchor=el('a');anchor.href=url;anchor.download=name;item.append(anchor);anchor.click();anchor.remove();
     }catch{if(item.isConnected)info.textContent='Could not download the original. Try again.';}
     finally{button.disabled=false;}
    });
    item.append(button);gallery.append(item);continue;
   }
   if(f.type.startsWith('image/')){
    const img=el('img');img.alt=title;img.loading='lazy';img.decoding='async';img.src=f.url;item.append(img);
   }
   const link=el('a',f.type==='application/pdf'?'Download PDF':'Download original');link.href=f.url;link.download=name;item.append(link);
   gallery.append(item);
  }
  if(!refs.length)gallery.append(el('p','No file references in this import.','muted'));
 }
 pick.addEventListener('change',()=>{
  let added=0,skipped=0;
  for(const f of pick.files||[]){
   if(!acceptedPermitFile(f)||known.filter(n=>n===f.name).length!==1){skipped++;continue;}
   if(files.has(f.name))URL.revokeObjectURL(files.get(f.name).url);
   files.set(f.name,{url:URL.createObjectURL(f),type:f.type});added++;
  }
  pick.value='';show();
  info.textContent=added+' matched for preview.'+(skipped?' '+skipped+' skipped. Files must match an original filename and be JPG, PNG, WebP, GIF or PDF, 20 MB or less.':'');
 });
 host.append(label,note,info,gallery);
 const generator=el('section',null,'card');generator.append(el('h3','Generate design'),el('p','The monument-sign template was verified separately. On-site PDF generation and the day/night storefront templates are not connected yet.','muted'));host.append(generator);
 host.activate=async()=>{
  if(loadStarted||!p.project||!token)return;loadStarted=true;
  try{
   const r=await archiveRequest(p.project,token,'list');const data=await r.json();
   if(!Array.isArray(data.files)||!host.isConnected||token!==currentToken())return;
   for(const e of data.files){const old=shared.get(e.name);shared.set(e.name,old||{type:e.type});}
   info.textContent=data.files.length+' of '+refs.length+' shared originals available.';
  }catch{if(host.isConnected)info.textContent='Shared originals could not load. Reopen the workspace to retry.';}
  finally{if(host.isConnected&&token===currentToken()){loaded=true;show();}}
 };
}
function renderWorkspace(list){
 const picker=el('label',null,'permit-project-pick');picker.append(el('span','Project'));
 const select=el('select');for(const [i,p] of list.entries()){const opt=el('option',p.title);opt.value=String(i);select.append(opt);}select.value='0';
 const job=el('div');picker.append(select);projects.append(picker,job);
 const show=()=>{job.replaceChildren();render(list[Number(select.value)]||list[0],job);};
 select.addEventListener('change',show);show();
}


const taskApi='https://byqzgilixiyvcxcszjrv.supabase.co/functions/v1/awl-permit-tasks';
const taskCeil=(v)=>Math.max(0,Math.floor(v));
function permitTaskDuration(start,end){
 if(!start||!end)return 'Duration unknown';
 const delta=Date.parse(end)-Date.parse(start);
 if(!Number.isFinite(delta)||delta<0)return 'Duration unknown';
 const sec=taskCeil(delta/1000), min=taskCeil(sec/60),hour=taskCeil(min/60),day=taskCeil(hour/24);
 return day?day+'d '+hour%24+'h '+min%60+'m':hour?hour+'h '+min%60+'m':min?min+'m '+sec%60+'s':sec+'s';
}
function permitTaskTime(value){if(!value)return 'Unknown';const d=new Date(value);return Number.isNaN(d.getTime())?'Unknown':new Intl.DateTimeFormat('en-US',{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit',timeZoneName:'short'}).format(d);}
const permitTimers=new Set();
setInterval(()=>{for(const item of permitTimers){if(!item.node.isConnected){permitTimers.delete(item);continue;}item.node.textContent='Open · '+permitTaskDuration(item.start,new Date(Date.now()+item.offset).toISOString());}},1000);
function renderChecklist(host,p){
 const checklist=cardDetails('Checklist');checklist.open=true;
 const list=el('ul',null,'permit-tasks');const notice=el('p',null,'muted');notice.setAttribute('role','status');
 const form=el('form',null,'permit-task-add');const label=el('label','New task');const title=el('input');title.required=true;title.maxLength=180;label.append(title);
 const add=el('button','Add task');add.type='submit';add.disabled=true;form.append(label,add);checklist.append(list,notice,form);host.append(checklist);
 const token=currentToken();let current=[],writable=false,busy=false,attempt=null,offset=0;
 const fallback=(p.check||[]).map((t,i)=>({task_id:'legacy-'+i,label:t.label,created_at:null,completed_at:null,done:!!t.done}));
 function show(tasks){
  for(const i of permitTimers)if(list.contains(i.node))permitTimers.delete(i);
  list.replaceChildren();
  for(const t of tasks){
   const li=el('li');const text=el('span',t.label);
   const box=el('input');box.type='checkbox';box.checked=t.done===true;box.disabled=t.done||busy||!writable;box.setAttribute('aria-label','Complete '+t.label);
   box.addEventListener('change',()=>{if(box.checked&&!t.done)act('complete',t.task_id);});
   const heading=el('div',null,'permit-task-name');heading.append(box,text);
   const summary=el('p','Created: '+permitTaskTime(t.created_at)+' · '+(t.done?'Completed: '+permitTaskTime(t.completed_at):'Not completed'),'muted');
   const duration=el('strong',t.done?'Finished · '+permitTaskDuration(t.created_at,t.completed_at):'Open · '+permitTaskDuration(t.created_at,new Date(Date.now()+offset).toISOString()));
   if(!t.done&&t.created_at)permitTimers.add({node:duration,start:t.created_at,offset});
   li.append(heading,summary,duration);list.append(li);
  }
  if(!tasks.length)list.append(el('li','No checklist tasks yet.','muted'));
  add.disabled=busy||!writable;
 }
 async function act(action,id,label){
  if(busy||(!writable&&action!=='list')||token!==currentToken())return;
  busy=true;show(current);notice.textContent=action==='list'?'Loading task history…':'Saving…';
  try{
   const r=await fetch(taskApi,{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({token,project:p.project,action,id,label})});
   if(token!==currentToken()||!checklist.isConnected)return;
   if(!r.ok)throw Error('Unavailable');
   const d=await r.json();if(token!==currentToken()||!checklist.isConnected)return;
   if(!Array.isArray(d.tasks))throw Error('Unavailable');
   const wall=Date.parse(d.now);offset=Number.isFinite(wall)?wall-Date.now():0;
   current=d.tasks;writable=true;
   if(action==='add'){title.value='';attempt=null;}
   notice.textContent=action==='complete'?'Completion recorded.':action==='add'?'Task added.':'';
  }catch{
   if(token!==currentToken()||!checklist.isConnected)return;
   notice.textContent=action==='list'?'Task history unavailable. Imported checklist shown.':'Save not confirmed. Refresh or try again; the same action won’t create a duplicate.';
  }finally{busy=false;if(token===currentToken()&&checklist.isConnected)show(current);}
 }
 form.addEventListener('submit',e=>{e.preventDefault();const name=title.value.trim();if(!name||busy||!writable)return;if(!attempt||attempt.name!==name)attempt={name,id:crypto.randomUUID()};act('add',attempt.id,name);});
 current=fallback;show(current);if(p.project&&token)act('list');
}

function render(p,job) {
  const nav=el('div',null,'permit-job-nav');nav.setAttribute('aria-label','Job sections');
  const sections={};const buttons={};
  const change=key=>{for(const k of Object.keys(sections)){sections[k].hidden=k!==key;buttons[k].setAttribute('aria-pressed',String(k===key));}sections[key]?.activate?.();};
  for(const [key,title] of [['overview','Overview'],['outreach','Outreach'],['design','Design & files'],['activity','Activity']]){
   const button=el('button',title);button.type='button';button.addEventListener('click',()=>change(key));buttons[key]=button;nav.append(button);
   sections[key]=el('section',null,'permit-job-panel');sections[key].setAttribute('aria-label',title);
  }
  job.append(nav,...Object.values(sections));change('overview');

  const top=el('section',null,'card');top.append(el('h2',p.title),el('span',p.stage,'pill'),el('p','Deposit paid: '+p.deposit),el('p','Project stage is separate from each permit’s status.','muted'));sections.overview.append(top);
  const section=el('section');section.append(el('h3','Permit offices and email drafts'),el('p','Use the official forms and portal links to verify the office and recipient before drafting. Automatic contact lookup is not connected.','muted'));
  const grid=el('div',null,'grid');section.append(grid);
  for(const s of p.sites){
    const box=el('article',null,'card');box.append(el('h3',s.name),el('p',s.address),el('p',s.authority,'muted'));
    box.append(el('p',s.applicationIds.length?'Applications: '+s.applicationIds.join(' · '):'No application ID in the export.'));
    box.append(el('p','Current permit status was not exported. See dated activity.','muted'));
    if(s.contact)box.append(el('p','Permit contact: '+s.contact));
    addLink(box,s.form,s.formUrl);addLink(box,s.portal,s.portalUrl);renderPermitComposer(box,p,s);grid.append(box);
  }
  sections.outreach.append(section);
  const activity=cardDetails('Activity · '+p.events.length);activity.open=true;
  const list=el('ol');for(const event of [...p.events].reverse()) {
    const entry=el('li');const date=el('time',formatDate(event.date));date.dateTime=event.date;
    entry.append(date,event.applicationIds.length?el('small',' · '+event.applicationIds.join(' / ')):el('small',' · Project'),el('p',event.sourceText));list.append(entry);
  }
  activity.append(list,el('p','From the Notion job page. Separate discussion comments were not included.','muted'));sections.activity.append(activity);
  renderChecklist(sections.overview,p);
  const fields=cardDetails('Job fields · '+p.rows.length);const fieldGrid=el('div',null,'fields');
  for(const f of p.rows){const row=el('div',null,'field');row.append(el('strong',f.category),el('p','Complete: '+(f.complete||'Not provided')),el('p','Pending: '+(f.pending||'Not provided'),'muted'));fieldGrid.append(row);}
  fields.append(fieldGrid);sections.overview.append(fields);
  renderDesign(p,sections.design);
}
function currentToken(){try{return JSON.parse(localStorage.getItem('awl_session')||'null')?.token;}catch{return null;}}
let request=0;
async function load(){
  const i=++request;projects.replaceChildren();retry.hidden=true;statusEl.hidden=false;
  const token=currentToken();if(token!==permitDraftToken){permitDrafts.clear();clearPermitFiles();clearArchiveFiles();permitDraftToken=token;}if(!token){statusEl.textContent='Sign in to Atlanta Wholesale LED’s Staff workspace, then open Permits.';return;}
  statusEl.textContent='Checking staff access…';
  try{
    const r=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token}),cache:'no-store'});
    if(i!==request||currentToken()!==token)return;
    if(r.status===401||r.status===403){statusEl.textContent='Staff sign-in is required. Return to the homepage and sign in again.';return;}
    if(!r.ok)throw Error('Unavailable');
    const data=await r.json();if(i!==request||currentToken()!==token)return;
    if(!Array.isArray(data.projects))throw Error('Unavailable');
    if(!data.projects.length){statusEl.textContent='No permit projects imported yet.';return;}
    renderWorkspace(data.projects);statusEl.hidden=true;
  }catch{if(i!==request)return;projects.replaceChildren();statusEl.textContent='The permit workspace couldn’t load.';retry.hidden=false;}
}
retry.addEventListener('click',load);window.addEventListener('storage',e=>{if(e.key==='awl_session'||e.key===null)load();});window.addEventListener('pageshow',e=>{if(e.persisted)load();});load();
