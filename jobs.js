'use strict';
const API='https://byqzgilixiyvcxcszjrv.supabase.co/functions/v1/awl-jobs';
const $status=document.getElementById('status'), $view=document.getElementById('view'), $nav=document.getElementById('nav');
const el=(tag,text,cls)=>{const x=document.createElement(tag);if(text!=null)x.textContent=text;if(cls)x.className=cls;return x;};
const token=()=>{try{return JSON.parse(localStorage.getItem('awl_session')||'null')?.token||null;}catch{return null;}};
const STATUS_ORDER=['Not Started','In Progress','Awaiting Permit','Installation Scheduled','Completed'];
const STEPS=[[1,'Intake','1'],[2,'Feasibility','2'],[3,'Design','3'],[4,'Pricing','4–5'],[5,'Approval & deposit','6–8'],[6,'Permit','9–10'],[7,'Build & install','11–14']];
const stepOf=n=>n<=1?1:n===2?2:n===3?3:n<=5?4:n<=8?5:n<=10?6:7;
const KINDS=[['before','Before photo'],['measure','Measurement photo'],['render','Render'],['zone','Zone markup'],['pamphlet','Pamphlet PDF'],['permit_package','Permit package'],['landlord','Landlord / owner letter'],['sealed','Sealed permit'],['spec','Spec sheet'],['vector','Vector package'],['other','Other']];
const kindName=k=>KINDS.find(x=>x[0]===k)?.[1]||k;
const money=v=>v==null||v===''?'—':'$'+Number(v).toLocaleString('en-US',{maximumFractionDigits:0});
const fmtDate=s=>{if(!s)return '—';return /^\d{4}-\d{2}-\d{2}/.test(s)?new Date(s.slice(0,10)+'T00:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}):s;};
const today=()=>new Date().toISOString().slice(0,10);
const ownerCls=o=>'pill '+String(o||'').toLowerCase();
function say(text){$status.hidden=false;$status.textContent=text;}
async function api(action,payload={}){
 const t=token();if(!t)throw Error('Sign in to the Staff workspace first.');
 const r=await fetch(API,{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({token:t,action,...payload})});
 const d=await r.json().catch(()=>({}));
 if(r.status===401)throw Error('Staff sign-in required — go to the homepage, sign in, and come back.');
 if(!r.ok)throw Error((d.error||'Request failed')+(d.detail?' — '+d.detail:''));
 return d;
}
function rich(text){const f=document.createDocumentFragment();String(text||'').split(/(`[^`]+`)/).forEach(p=>{if(p.startsWith('`')&&p.endsWith('`'))f.append(el('code',p.slice(1,-1)));else if(p)f.append(document.createTextNode(p));});return f;}

/* ---------------- TODAY ---------------- */
function renderToday(jobs){
 $view.replaceChildren();
 const live=jobs.filter(j=>j.status!=='Completed');
 const mine=live.filter(j=>j.owner_now==='Kusha');
 const top=el('section',null,'card');top.append(el('h2',mine.length?'Your move · '+mine.length:'Nothing waiting on you'));
 if(mine.length){const ul=el('ul',null,'todo');for(const j of mine){const li=el('li');const a=el('a',j.name);a.href='/jobs.html?job='+encodeURIComponent(j.slug);const s=el('span');s.append(a,document.createTextNode(' — '+(j.next_action||'open the job')));li.append(s);ul.append(li);}top.append(ul);}
 else top.append(el('p','Claude, ChatGPT or the customer has the next step on every live job.','mute'));
 $view.append(top);
 const board=el('section',null,'card');board.append(el('h2','Live jobs · '+live.length));
 const grid=el('div',null,'board');
 for(const s of STATUS_ORDER)for(const j of jobs.filter(x=>x.status===s)){const a=el('a',null,'job');a.href='/jobs.html?job='+encodeURIComponent(j.slug);a.append(el('span',j.status,'st-pill'));a.append(el('b',j.name));a.append(el('span',(j.stage_no||1)+'/14 · '+(j.stage_name||'Intake'),'st'));a.append(document.createTextNode(' '));a.append(el('span',j.owner_now,ownerCls(j.owner_now)));if(j.next_action)a.append(el('div',j.next_action,'next'));grid.append(a);}
 if(!jobs.length)grid.append(el('p','No jobs yet.','mute'));
 board.append(grid);$view.append(board);
 const g=el('div',null,'grid2');$view.append(g);
 const table=(title,rows,cols,empty)=>{const c=el('section',null,'card');c.append(el('h2',title));if(!rows.length){c.append(el('p',empty,'mute'));return c;}const t=el('table');const th=el('thead');const tr=el('tr');for(const h of cols)tr.append(el('th',h[0]));th.append(tr);t.append(th);const tb=el('tbody');for(const r of rows){const row=el('tr');for(const h of cols){const td=el('td');const v=h[1](r);if(v instanceof Node)td.append(v);else td.textContent=v??'—';row.append(td);}tb.append(row);}t.append(tb);c.append(t);return c;};
 const link=j=>{const a=el('a',j.name);a.href='/jobs.html?job='+encodeURIComponent(j.slug);return a;};
 const week=Date.now()-7*864e5;
 g.append(table('Stalled 7+ days',live.filter(j=>Date.parse(j.updated_at)<week),[['Job',link],['Owner',j=>el('span',j.owner_now,ownerCls(j.owner_now))],['Last touched',j=>fmtDate(j.updated_at)]],'Nothing stalled.'));
 g.append(table('Money',live,[['Job',link],['Price',j=>money(j.total_cost)],['Installer',j=>money(j.installer_price)],['Deposit',j=>j.deposit_amount?money(j.deposit_amount)+(j.deposit_paid?' ✓':' · due'):'—'],['Balance',j=>j.total_cost?money(j.total_cost-(j.deposit_paid?j.deposit_amount||0:0))+(j.balance_paid_on?' ✓':''):'—']],'No priced jobs yet.'));
 const fp=live.filter(j=>j.files_pending);if(fp.length)g.append(table('Files pending',fp,[['Job',link],['Waiting for',j=>j.files_pending]],''));
}

/* ---------------- JOB ---------------- */
let J=null, openStep=null;
async function openJob(slug,step){say('Loading…');try{const d=await api('get',{slug});J=d.job;if(step)openStep=step;document.title=J.name+' | Jobs';renderJob();$status.hidden=true;}catch(e){say(e.message);}}
const has=k=>(J.files||[]).some(f=>f.kind===k);
async function save(fields,event){try{await api('save',{id:J.id,...fields,...(event?{event}:{})});await openJob(J.slug);}catch(e){say(e.message);}}
async function advance(toStage,name,owner,next,event,completeStep){
 try{if(completeStep){const s=(J.stages||[]).find(x=>x.stage_no===completeStep);if(s&&!s.na)await api('stage',{id:J.id,stage_no:completeStep,score:s.total,total:s.total});}
  await api('save',{id:J.id,stage_no:toStage,stage_name:name,owner_now:owner,next_action:next,event});openStep=stepOf(toStage);await openJob(J.slug);}catch(e){say(e.message);}
}
function renderJob(){
 $view.replaceChildren();
 const j=J, cur=stepOf(j.stage_no||1);if(!openStep)openStep=cur;
 // header
 const head=el('section',null,'card');const h=el('div',null,'head');h.append(el('h1',j.name));
 const pills=el('div',null,'pills');pills.append(el('span',(j.stage_no||1)+'/14 · '+(j.stage_name||'Intake'),'pill'),el('span',j.owner_now,ownerCls(j.owner_now)),el('span',j.status,'pill'),el('span','Permit: '+j.permit_status,'pill'));h.append(pills);head.append(h);
 const nl=el('p',null,'nextline');nl.append(el('b','Next: '),document.createTextNode(j.next_action||'—'));head.append(nl);
 if(j.address||j.client_name)head.append(el('p',[j.client_name,j.client_phone,j.client_email,j.address].filter(Boolean).join(' · '),'mute'));
 // stepper
 const steps=el('div',null,'steps');
 for(const [n,name,nums] of STEPS){const s=(j.stages||[]).find(x=>x.stage_no===n)||{score:0,total:1};const d=el('div',null,'step'+(s.na?' na':s.score>=s.total&&s.total?' done':n===cur?' now':'')+(n===openStep?' open':''));d.append(el('b',nums+' · '+name));d.append(document.createTextNode(s.na?'n/a':s.score+'/'+s.total+(s.score>=s.total&&s.total?' ✓':'')));d.addEventListener('click',()=>{openStep=n;renderJob();});steps.append(d);}
 head.append(steps);
 head.append(renderStep(openStep,cur));
 $view.append(head);
 $view.append(renderFiles(),renderDetails(),renderLog());
}
function field(host,label,key,type='text',opts){const l=el('label',label);let i;if(type==='select'){i=el('select');for(const o of opts){const op=el('option',o||'—');op.value=o;i.append(op);}i.value=J[key]??'';}else if(type==='checkbox'){const w=el('div',null,'row');i=el('input');i.type='checkbox';i.checked=!!J[key];i.style.width='18px';w.append(i,el('span',label));host.append(w);i.dataset.key=key;i.dataset.type=type;return i;}else if(type==='textarea'){i=el('textarea');i.value=J[key]??'';}else{i=el('input');i.type=type;i.value=J[key]??'';if(type==='number')i.step='0.01';}i.dataset.key=key;i.dataset.type=type;l.append(i);host.append(l);return i;}
function collect(host){const o={};for(const i of host.querySelectorAll('[data-key]')){const k=i.dataset.key,t=i.dataset.type;let v=t==='checkbox'?i.checked:i.value;if(t==='number')v=v===''?null:Number(v);else if(t!=='checkbox'&&typeof v==='string'){v=v.trim();if(v==='')v=null;}o[k]=v;}return o;}
function uploader(host,kind,label,sign){
 const w=el('div',null,'row');const f=el('input');f.type='file';f.multiple=true;f.accept='.png,.jpg,.jpeg,.webp,.gif,.pdf,.zip,.svg';const btn=el('span',label,'hint');const st=el('span',null,'hint');w.append(btn,f,st);host.append(w);
 f.addEventListener('change',async()=>{const list=[...f.files];f.value='';for(const file of list){st.textContent='Uploading '+file.name+'…';try{await uploadFile(file,kind,sign);}catch(e){st.textContent=e.message;return;}}await openJob(J.slug);});
}
async function uploadFile(file,kind,sign){const s=await api('upload',{id:J.id,kind,name:file.name});const put=await fetch(s.put,{method:'PUT',body:file,headers:{'Content-Type':s.type,'x-upsert':'false'}});if(!put.ok)throw Error('Upload failed ('+put.status+')');await api('upload_done',{id:J.id,path:s.path,kind,name:file.name,size:file.size,sign_no:sign||null});}
function stepBox(n,title,sub){const b=el('section',null,'dostep');const s=(J.stages||[]).find(x=>x.stage_no===n)||{};b.append(el('h2',title));if(sub)b.append(el('p',sub,'hint'));const lines=Array.isArray(s.say_this)?s.say_this:[];if(lines.length){const ol=el('ol',null,'say');for(const l of lines){const li=el('li');li.append(rich(l));ol.append(li);}b.append(ol);}const act=el('div',null,'actions');b.append(act);return [b,act,s];}
function saveBtn(act,label,fn){const row=el('div',null,'row');row.style.marginTop='10px';const btn=el('button',label,'primary');btn.type='button';const msg=el('span',null,'hint');row.append(btn,msg);act.append(row);btn.addEventListener('click',async()=>{btn.disabled=true;msg.textContent='Saving…';try{await fn();}catch(e){msg.textContent=e.message;btn.disabled=false;}});return btn;}
function renderStep(n,cur){
 const j=J;
 if(n===1){const [b,act]=stepBox(1,'Intake — what we need to start','Fill what you have. Photos go in below. When it is enough to study, press the button.');const g=el('div',null,'grid3');act.append(g);
  field(g,'Business','business');field(g,'Client name','client_name');field(g,'Phone','client_phone','tel');field(g,'Email','client_email','email');field(g,'Address','address');field(g,'Sign kind','sign_kind');
  const t=el('div');act.append(t);field(t,'What they want — each sign: type · size · text · lit · where','what_they_want','textarea');
  const up=el('div');up.style.marginTop='8px';act.append(up);uploader(up,'before','Before photos ·');uploader(up,'measure','Measurement photos ·');
  const row=el('div',null,'row');row.style.marginTop='10px';const s=el('button','Save');s.type='button';row.append(s);act.append(row);s.addEventListener('click',()=>save(collect(act),'Intake details updated'));
  saveBtn(act,'Intake complete → Claude studies it',async()=>{await api('save',{id:j.id,...collect(act)});await advance(2,'Feasibility','Claude','Claude: run the study — jurisdiction, parcel, code, permit path, verdict','Intake complete. Study requested.',1);});
  return b;}
 if(n===2){const [b,act]=stepBox(2,'Feasibility — can it be built and permitted?','Claude fills this from the study. Override anything here if you know better.');const g=el('div',null,'grid3');act.append(g);
  field(g,'Jurisdiction','jurisdiction');field(g,'Parcel','parcel');field(g,'Zoning','zoning');field(g,'Permit office','permit_office');field(g,'Permit portal URL','permit_portal_url','url');field(g,'Verdict','feasibility_verdict','select',['','Fits','Fits with changes','Does not fit']);
  const cf=j.code_findings||{};if(Array.isArray(cf.bullets)&&cf.bullets.length){const d=el('details',null,'more');d.append(el('summary','Code findings'+(cf.prepared?' · prepared '+cf.prepared:'')));const ul=el('ul');for(const x of cf.bullets){const li=el('li');if(x.label)li.append(el('b',x.label+': '));li.append(rich(x.text));ul.append(li);}d.append(ul);if(Array.isArray(cf.sources)&&cf.sources.length){const p=el('p',null,'hint');p.append('Sources: ');cf.sources.forEach((s,i)=>{if(i)p.append(' | ');const a=el('a',s.label||s.url);a.href=s.url;a.target='_blank';a.rel='noopener noreferrer';p.append(a);});d.append(p);}act.append(d);}
  const na=(j.stages||[]).find(x=>x.stage_no===3)?.na;
  saveBtn(act,'Verdict set → '+(na?'go to pricing':'design it'),async()=>{const f=collect(act);if(!f.feasibility_verdict)throw Error('Pick a verdict first.');await api('save',{id:j.id,...f});if(na)await advance(4,'Installer price','Kusha','Kusha: get the installer price (Coral), set the customer price','Study done: '+f.feasibility_verdict+'. No design needed — pricing next.',2);else await advance(3,'Design','ChatGPT','ChatGPT: design the pamphlet inside the envelope; Kusha adds the PDF under Files','Study done: '+f.feasibility_verdict+'. Design next.',2);});
  return b;}
 if(n===3){const [b,act,s]=stepBox(3,'Design — the pamphlet',s3sub(j));
  if(!s.na){uploader(act,'pamphlet','Pamphlet PDF ·');uploader(act,'render','Renders (one per sign) ·');
   saveBtn(act,'Pamphlet approved → pricing',async()=>{if(!has('pamphlet'))throw Error('Add the pamphlet PDF first.');await advance(4,'Installer price','Kusha','Kusha: upload the pamphlet to Coral, get the installer price','Pamphlet approved.',3);});
   const r=el('div',null,'row');r.style.marginTop='8px';const skip=el('button','No design needed for this job','ghost');skip.type='button';r.append(skip);act.append(r);skip.addEventListener('click',async()=>{await api('stage',{id:j.id,stage_no:3,na:true});await advance(4,'Installer price','Kusha','Kusha: get the installer price (Coral), set the customer price','No design needed (face swap / price sign).');});}
  else act.append(el('p','Marked n/a for this job.','hint'));
  return b;}
 if(n===4){const [b,act]=stepBox(4,'Pricing — ours and theirs','Deposit is half the customer price unless you change it.');const g=el('div',null,'grid3');act.append(g);
  field(g,'Installer price (Coral)','installer_price','number');field(g,'Customer price','total_cost','number');field(g,'Deposit','deposit_amount','number');
  const m=el('p',null,'hint');if(j.total_cost&&j.installer_price)m.textContent='Margin: '+money(j.total_cost-j.installer_price);act.append(m);
  const row=el('div',null,'row');const s=el('button','Save prices');s.type='button';row.append(s);act.append(row);s.addEventListener('click',()=>{const f=collect(act);if(f.total_cost&&!f.deposit_amount)f.deposit_amount=Math.round(f.total_cost/2);save(f,'Prices set: customer '+money(f.total_cost)+(f.installer_price?' · installer '+money(f.installer_price):''));});
  saveBtn(act,'Prices set → send for approval',async()=>{const f=collect(act);if(!f.total_cost||!f.installer_price)throw Error('Both prices are needed.');if(!f.deposit_amount)f.deposit_amount=Math.round(f.total_cost/2);await api('save',{id:j.id,...f});await advance(6,'Customer approval','Customer','Kusha: send the approval email; Claude files APPROVED and the deposit from the inbox','Prices set: customer '+money(f.total_cost)+' · installer '+money(f.installer_price)+'. Approval email next.',4);});
  return b;}
 if(n===5){const [b,act]=stepBox(5,'Approval, deposit, owner letter','Reply with APPROVED + deposit in → the permit can be filed.');const g=el('div',null,'grid3');act.append(g);
  field(g,'Customer approved on','approval_email_date','date');field(g,'Deposit paid on','deposit_paid_on','date');field(g,'Payment method','payment_method','select',['','QuickBooks','Check','Cash','Zelle','Card']);
  const c=el('div');act.append(c);field(c,'Deposit received','deposit_paid','checkbox');field(c,'Owner / landlord letter in hand (or owner-occupied)','landlord_ok','checkbox');
  uploader(act,'landlord','Signed owner / landlord letter ·');
  const row=el('div',null,'row');row.style.marginTop='8px';const s=el('button','Save');s.type='button';row.append(s);act.append(row);s.addEventListener('click',()=>{const f=collect(act);if(f.deposit_paid_on&&!f.deposit_paid)f.deposit_paid=true;save(f,[f.approval_email_date?'Customer approved '+fmtDate(f.approval_email_date):'',f.deposit_paid?'Deposit received':''].filter(Boolean).join(' · ')||'Approval details updated');});
  saveBtn(act,'Approved + deposit in → file the permit',async()=>{const f=collect(act);if(!f.approval_email_date)throw Error('Approval date is needed.');if(!f.deposit_paid&&!f.deposit_paid_on)throw Error('Mark the deposit as received.');if(f.deposit_paid_on)f.deposit_paid=true;await api('save',{id:j.id,...f});await advance(9,'Permit','Claude','Claude: build the permit package; Kusha submits on the portal','Approved '+fmtDate(f.approval_email_date)+', deposit in. Permit next.',5);});
  return b;}
 if(n===6){const [b,act]=stepBox(6,'Permit','Claude builds the package; you press Submit on the portal; the sealed PDF comes back by email.');const g=el('div',null,'grid3');act.append(g);
  field(g,'Permit status','permit_status','select',['Not Required','Not Started','Not Submitted','Ready to Submit','Pending Approval','Approved','Denied','Revisions Needed']);field(g,'Application / permit #','permit_no');field(g,'Submitted on','permit_submitted_on','date');field(g,'Approved on','permit_approved_on','date');
  uploader(act,'permit_package','Permit package PDF ·');uploader(act,'sealed','Sealed permit PDF ·');
  const row=el('div',null,'row');row.style.marginTop='8px';const s=el('button','Save');s.type='button';row.append(s);act.append(row);s.addEventListener('click',()=>{const f=collect(act);save(f,'Permit: '+f.permit_status+(f.permit_no?' · #'+f.permit_no:''));});
  saveBtn(act,'Permit sealed (or not required) → build',async()=>{const f=collect(act);if(!['Approved','Not Required'].includes(f.permit_status))throw Error('Set permit status to Approved or Not Required.');if(f.permit_status==='Approved'&&!has('sealed'))throw Error('Add the sealed permit PDF.');await api('save',{id:j.id,...f});await advance(11,'Build','Installer','Kusha: collect the balance; Installer builds; ChatGPT spec sheet','Permit '+f.permit_status.toLowerCase()+'. Build next.',6);});
  return b;}
 const [b,act]=stepBox(7,'Build & install','Balance → spec sheet + vectors to the installer → install date → done.');const g=el('div',null,'grid3');act.append(g);
 field(g,'Balance paid on','balance_paid_on','date');field(g,'Install date','install_date','date');const c=el('div');act.append(c);field(c,'Installed','installed','checkbox');
 uploader(act,'spec','Spec sheet ·');uploader(act,'vector','Vector package (zip / svg) ·');
 const row=el('div',null,'row');row.style.marginTop='8px';const s=el('button','Save');s.type='button';row.append(s);act.append(row);s.addEventListener('click',()=>{const f=collect(act);save(f,f.install_date?'Install date set: '+fmtDate(f.install_date):'Build details updated');});
 saveBtn(act,'Installed → job complete',async()=>{const f=collect(act);f.installed=true;await api('save',{id:j.id,...f});await advance(14,'Installed','Kusha','Done.','Installed. Job complete.',7);});
 return b;
}
function s3sub(j){return 'ChatGPT draws inside the envelope from the study; add the PDF here. Renders per sign are optional.';}
function renderFiles(){
 const j=J;const c=el('section',null,'card');c.append(el('h2','Photos & files'));
 const files=j.files||[];if(!files.length)c.append(el('p','Nothing yet. Add before photos and measurement photos under Intake, or here.','mute'));
 const card=f=>{const d=el('div',null,'file');if(f.type.startsWith('image/')&&f.url){const img=el('img');img.src=f.url;img.alt=f.name;img.loading='lazy';d.append(img);}else d.append(el('div',f.type==='application/pdf'?'PDF':'FILE','pdf'));const a=el('a',f.name);if(f.url){a.href=f.url;a.target='_blank';a.rel='noopener noreferrer';}d.append(a);d.append(el('small',kindName(f.kind)+(f.sign_no?' · sign '+f.sign_no:'')));const x=el('button','Remove','ghost');x.type='button';x.addEventListener('click',async()=>{if(!window.confirm('Remove '+f.name+'?'))return;try{await api('file_delete',{file_id:f.id});await openJob(j.slug);}catch(e){say(e.message);}});d.append(x);return d;};
 const groups=[['Site photos',['before','measure','zone']],['Design',['render','pamphlet']],['Documents',['permit_package','landlord','sealed','spec','vector','other']]];
 for(const [t,ks] of groups){const list=files.filter(f=>ks.includes(f.kind));if(!list.length)continue;c.append(el('h3',t));const g=el('div',null,'files');list.forEach(f=>g.append(card(f)));c.append(g);}
 const up=el('div',null,'row');up.style.marginTop='12px';const kind=el('select');kind.className='s';for(const [v,t] of KINDS)kind.append(Object.assign(el('option',t),{value:v}));const sign=el('input');sign.type='number';sign.min='1';sign.max='9';sign.placeholder='Sign #';sign.className='s';sign.style.width='84px';const pick=el('input');pick.type='file';pick.multiple=true;pick.accept='.png,.jpg,.jpeg,.webp,.gif,.pdf,.zip,.svg';const msg=el('span',null,'hint');up.append(kind,sign,pick,msg);c.append(up);
 pick.addEventListener('change',async()=>{const list=[...pick.files];pick.value='';for(const f of list){msg.textContent='Uploading '+f.name+'…';try{await uploadFile(f,kind.value,sign.value?Number(sign.value):null);}catch(e){msg.textContent=e.message;return;}}await openJob(j.slug);});
 return c;
}
function renderDetails(){
 const j=J;const c=el('section',null,'card');c.append(el('h2','Details'));
 const rows=Array.isArray(j.fill_out)?j.fill_out:[];const kv=el('div',null,'kv');let dirty=false;
 for(const r of rows){const k=el('div',r.category,'k');const v=el('div',null,'v'+(r.pending?' pend':''));v.textContent=r.complete||r.pending||'—';v.contentEditable='true';v.addEventListener('input',()=>{r.complete=v.textContent.trim();r.pending='';v.className='v';dirty=true;sv.hidden=false;});kv.append(k,v);}
 c.append(kv);
 const row=el('div',null,'row');row.style.marginTop='10px';const sv=el('button','Save details','primary');sv.type='button';sv.hidden=true;const add=el('button','+ Row','ghost');add.type='button';const msg=el('span',null,'hint');row.append(sv,add,msg);c.append(row);
 sv.addEventListener('click',async()=>{sv.disabled=true;try{await api('save',{id:j.id,fill_out:rows});msg.textContent='Saved.';sv.hidden=true;dirty=false;}catch(e){msg.textContent=e.message;}finally{sv.disabled=false;}});
 add.addEventListener('click',()=>{const name=window.prompt('Row name:');if(!name)return;rows.push({category:name,complete:'',pending:''});api('save',{id:j.id,fill_out:rows}).then(()=>openJob(j.slug)).catch(e=>say(e.message));});
 const items=Array.isArray(j.todo)?j.todo:[];if(items.length){const d=el('details',null,'more');d.append(el('summary','Open items · '+items.filter(i=>!i.done).length));const ul=el('ul',null,'todo');const persist=()=>api('save',{id:j.id,todo:items}).catch(e=>say(e.message));items.forEach(it=>{const li=el('li',null,it.done?'done':'');const box=el('input');box.type='checkbox';box.checked=!!it.done;box.addEventListener('change',()=>{it.done=box.checked;li.className=it.done?'done':'';persist();});const s=el('span');if(it.who)s.append(el('b',it.who+': '));s.append(rich(it.text));li.append(box,s);ul.append(li);});d.append(ul);c.append(d);}
 return c;
}
function renderLog(){
 const j=J;const c=el('section',null,'card');c.append(el('h2',"What's happened"));
 const ul=el('ul',null,'log');for(const e of j.events||[]){const li=el('li');li.append(el('b',fmtDate(e.at)));li.append(document.createTextNode(e.text));ul.append(li);}if(!(j.events||[]).length)ul.append(el('li','Nothing yet.','mute'));c.append(ul);
 const row=el('div',null,'row');row.style.marginTop='10px';const t=el('input');t.placeholder='Add a line…';const b=el('button','Log');b.type='button';row.append(t,b);c.append(row);
 const go=async()=>{const v=t.value.trim();if(!v)return;try{await api('event',{id:j.id,text:v});await openJob(j.slug);}catch(e){say(e.message);}};b.addEventListener('click',go);t.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();go();}});
 return c;
}

/* ---------------- NEW ---------------- */
function renderNew(){
 $view.replaceChildren();const c=el('section',null,'card');c.append(el('h2','New job'),el('p','Three things to start. Everything else gets asked on the job page, one step at a time.','mute'));
 const g=el('div',null,'grid3');c.append(g);const mk=(l,k,t='text')=>{const lab=el('label',l);const i=el('input');i.type=t;i.dataset.key=k;lab.append(i);g.append(lab);return i;};
 mk('Business','business');mk('Address','address');mk('Phone','client_phone','tel');
 const row=el('div',null,'row');row.style.marginTop='12px';const b=el('button','Create','primary');b.type='button';const msg=el('span',null,'hint');row.append(b,msg);c.append(row);$view.append(c);
 b.addEventListener('click',async()=>{const d={};for(const i of c.querySelectorAll('[data-key]'))d[i.dataset.key]=i.value.trim();if(!d.business){msg.textContent='Business name is required.';return;}b.disabled=true;msg.textContent='Creating…';
  try{const r=await api('create',{...d,name:d.business,owner_now:'Kusha',next_action:'Kusha: add client name, sign details and photos under Intake',fill_out:[{category:'Client',complete:'',pending:'needed'},{category:'Phone',complete:d.client_phone,pending:d.client_phone?'':'needed'},{category:'Email',complete:'',pending:'needed'},{category:'Business',complete:d.business,pending:''},{category:'Address',complete:d.address,pending:d.address?'':'needed'},{category:'Sign Design (Sizing)',complete:'',pending:'type · size · where, per sign'},{category:'Sign Cost (Our Cost)',complete:'',pending:'installer price — Coral'},{category:'Customer Price (Their Cost)',complete:'',pending:''},{category:'Jurisdiction / Zoning',complete:'',pending:'from the study'},{category:'Permit Office',complete:'',pending:'from the study'}],todo:[{who:'Kusha',text:'before photos + measurement photos under Intake',done:false},{who:'Claude',text:'name the job Business · Jurisdiction, run the study',done:false}]});
   location.href='/jobs.html?job='+encodeURIComponent(r.slug);}catch(e){msg.textContent=e.message;b.disabled=false;}
 });
}

/* ---------------- ROUTER ---------------- */
async function load(){
 const q=new URLSearchParams(location.search);const slug=q.get('job'),isNew=q.get('new');
 for(const a of $nav.querySelectorAll('a[data-view]')){if((a.dataset.view==='today'&&!slug&&!isNew)||(a.dataset.view==='new'&&isNew))a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');}
 if(!token()){say('Sign in on the homepage (Staff workspace), then open Jobs.');$view.replaceChildren();return;}
 if(slug)return openJob(slug);
 if(isNew){$status.hidden=true;return renderNew();}
 say('Loading…');try{const d=await api('list');renderToday(d.jobs);$status.hidden=true;}catch(e){say(e.message);}
}
window.addEventListener('storage',e=>{if(e.key==='awl_session'||e.key===null)load();});window.addEventListener('pageshow',e=>{if(e.persisted)load();});load();
