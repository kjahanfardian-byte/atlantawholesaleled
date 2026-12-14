'use strict';
const API='https://byqzgilixiyvcxcszjrv.supabase.co/functions/v1/awl-jobs';
const $status=document.getElementById('status'), $view=document.getElementById('view'), $nav=document.getElementById('nav');
const el=(tag,text,cls)=>{const x=document.createElement(tag);if(text!=null)x.textContent=text;if(cls)x.className=cls;return x;};
const token=()=>{try{return JSON.parse(localStorage.getItem('awl_session')||'null')?.token||null;}catch{return null;}};
const STATUS_ORDER=['Not Started','In Progress','Awaiting Permit','Installation Scheduled','Completed'];
const STAGE_LABEL={1:'1 · Intake',2:'2 · Feasibility',3:'3 · Design',4:'4–5 · Pricing',5:'6–8 · Approval · deposit · landlord',6:'9–10 · Permit',7:'11–14 · Build · install'};
const KINDS=[['before','Before photo'],['measure','Measurement photo'],['render','Render'],['zone','Zone markup'],['pamphlet','Pamphlet PDF'],['permit_package','Permit package'],['landlord','Landlord letter'],['sealed','Sealed permit'],['spec','Spec sheet'],['vector','Vector package'],['other','Other']];
const money=v=>v==null||v===''?'—':'$'+Number(v).toLocaleString('en-US',{maximumFractionDigits:0});
const fmtDate=s=>{if(!s)return '—';const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(s);return m?new Date(s.slice(0,10)+'T00:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}):s;};
const tier=s=>{if(s.na)return 'n';const p=s.total?s.score/s.total:0;return p>=1?'g':p>=.8?'gt':p>=.5?'y':p>=.3?'o':p>=.2?'p':'r';};
const ownerCls=o=>'pill '+String(o||'').toLowerCase();
function say(text){$status.hidden=false;$status.textContent=text;}
async function api(action,payload={}){
 const t=token();if(!t)throw Error('Sign in to the Staff workspace first.');
 const r=await fetch(API,{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({token:t,action,...payload})});
 const d=await r.json().catch(()=>({}));
 if(r.status===401)throw Error('Staff sign-in required. Return to the homepage and sign in again.');
 if(!r.ok)throw Error(d.error+(d.detail?' — '+d.detail:'')||'Request failed');
 return d;
}
// Inline code in text: wrap `x` in <code>
function rich(text){const frag=document.createDocumentFragment();String(text||'').split(/(`[^`]+`)/).forEach(p=>{if(p.startsWith('`')&&p.endsWith('`'))frag.append(el('code',p.slice(1,-1)));else if(p)frag.append(document.createTextNode(p));});return frag;}

// ---------- TODAY ----------
function renderToday(jobs){
 $view.replaceChildren();
 const live=jobs.filter(j=>j.status!=='Completed');
 const board=el('section',null,'card');board.append(el('h2','Live jobs'));
 const cols=el('div',null,'board');
 for(const s of STATUS_ORDER){const list=jobs.filter(j=>j.status===s);if(!list.length)continue;const col=el('div',null,'col');col.append(el('h3',s+' · '+list.length));
  for(const j of list){const a=el('a',null,'job');a.href='/jobs.html?job='+encodeURIComponent(j.slug);a.append(el('b',j.name));a.append(el('span',(j.stage_no||1)+'/14 · '+(j.stage_name||'Intake'),'stage'));a.append(document.createTextNode(' '));a.append(el('span',j.owner_now,ownerCls(j.owner_now)));if(j.next_action)a.append(el('div',j.next_action,'next'));col.append(a);}
  cols.append(col);}
 if(!jobs.length)cols.append(el('p','No jobs yet. Use + New job or the intake form.','muted'));
 board.append(cols);$view.append(board);
 const grid=el('div',null,'grid2');$view.append(grid);
 const table=(title,rows,cols,empty)=>{const c=el('section',null,'card');c.append(el('h2',title));if(!rows.length){c.append(el('p',empty,'muted'));return c;}const t=el('table');const tr=el('tr');for(const h of cols)tr.append(el('th',h[0]));t.append(el('thead')).append(tr);const tb=el('tbody');for(const r of rows){const row=el('tr');for(const h of cols){const td=el('td');const v=h[1](r);if(v instanceof Node)td.append(v);else td.textContent=v??'—';row.append(td);}tb.append(row);}t.append(tb);c.append(t);return c;};
 const link=j=>{const a=el('a',j.name);a.href='/jobs.html?job='+encodeURIComponent(j.slug);return a;};
 grid.append(table('Waiting on Kusha',live.filter(j=>j.owner_now==='Kusha'),[['Job',link],['Stage',j=>(j.stage_no||1)+'/14 · '+j.stage_name],['Do this',j=>j.next_action||'—']],'Nothing waiting on you.'));
 grid.append(table('Files pending',live.filter(j=>j.files_pending),[['Job',link],['Waiting for',j=>j.files_pending]],'No files waiting.'));
 const week=Date.now()-7*864e5;
 grid.append(table('Stalled 7+ days',live.filter(j=>Date.parse(j.updated_at)<week),[['Job',link],['Stage',j=>(j.stage_no||1)+'/14 · '+j.stage_name],['Owner',j=>el('span',j.owner_now,ownerCls(j.owner_now))],['Last touched',j=>fmtDate(j.updated_at)]],'Nothing stalled.'));
 grid.append(table('Money — live jobs',live,[['Job',link],['Customer price',j=>money(j.total_cost)],['Installer',j=>money(j.installer_price)],['Deposit',j=>money(j.deposit_amount)+(j.deposit_paid?' ✓':j.deposit_amount?' · due':'')],['Balance',j=>j.total_cost?money(j.total_cost-(j.deposit_paid?j.deposit_amount||0:0))+(j.balance_paid_on?' ✓':''):'—']],'No priced jobs yet.'));
}

// ---------- JOB ----------
let current=null;
async function openJob(slug){say('Loading job…');try{const d=await api('get',{slug});current=d.job;document.title=current.name+' | Jobs';renderJob(current);$status.hidden=true;}catch(e){say(e.message);}}
function renderJob(j){
 $view.replaceChildren();
 const head=el('section',null,'card');
 const h=el('div',null,'row');h.append(el('h2',j.name));const edit=el('button','Edit details');edit.type='button';h.append(edit);head.append(h);
 const pins=el('div',null,'pins');
 const pin=(k,v)=>{const d=el('div');d.append(el('span',k));if(v instanceof Node)d.append(v);else d.append(document.createTextNode(v||'—'));pins.append(d);};
 pin('Stage',(j.stage_no||1)+'/14 · '+(j.stage_name||'Intake'));pin('Owner now',el('span',j.owner_now,ownerCls(j.owner_now)));pin('Next action',j.next_action);pin('Status',j.status);pin('Permit',j.permit_status);
 head.append(pins);
 const editor=renderEditor(j);editor.hidden=true;head.append(editor);edit.addEventListener('click',()=>{editor.hidden=!editor.hidden;});
 $view.append(head);
 $view.append(renderFillOut(j),renderTodo(j),renderFindings(j),renderFiles(j),renderLog(j),renderStages(j));
}
function field(host,label,key,type='text',opts){const l=el('label',label);let input;if(type==='select'){input=el('select');for(const o of opts){const op=el('option',o||'—');op.value=o;input.append(op);}input.value=current[key]??'';}else if(type==='checkbox'){input=el('input');input.type='checkbox';input.checked=!!current[key];input.style.width='auto';}else if(type==='textarea'){input=el('textarea');input.value=current[key]??'';}else{input=el('input');input.type=type;input.value=current[key]??'';}input.dataset.key=key;input.dataset.type=type;l.append(input);host.append(l);return input;}
function renderEditor(j){
 const box=el('div');box.append(el('p','Claude keeps these in sync on every pass; edit here only when you need to override.','muted'));
 const f=el('div',null,'fields');
 field(f,'Name','name');field(f,'Business','business');field(f,'Jurisdiction','jurisdiction');field(f,'Address','address');field(f,'Parcel','parcel');field(f,'Zoning','zoning');field(f,'Permit office','permit_office');field(f,'Permit portal URL','permit_portal_url','url');
 field(f,'Client','client_name');field(f,'Phone','client_phone');field(f,'Email','client_email','email');field(f,'Sign kind','sign_kind');
 field(f,'Stage #','stage_no','number');field(f,'Stage name','stage_name');field(f,'Owner now','owner_now','select',['Kusha','Claude','ChatGPT','Grok','Installer','Customer','Patrick']);field(f,'Feasibility verdict','feasibility_verdict','select',['','Fits','Fits with changes','Does not fit']);
 field(f,'Installer price','installer_price','number');field(f,'Customer price','total_cost','number');field(f,'Deposit amount','deposit_amount','number');field(f,'Deposit paid','deposit_paid','checkbox');field(f,'Deposit paid on','deposit_paid_on','date');field(f,'Payment method','payment_method','select',['','QuickBooks','Check','Cash','Zelle','Card']);field(f,'Balance paid on','balance_paid_on','date');
 field(f,'Approval email date','approval_email_date','date');field(f,'Landlord OK','landlord_ok','checkbox');field(f,'Permit status','permit_status','select',['Not Required','Not Started','Not Submitted','Ready to Submit','Pending Approval','Approved','Denied','Revisions Needed']);field(f,'Permit #','permit_no');field(f,'Permit submitted','permit_submitted_on','date');field(f,'Permit approved','permit_approved_on','date');field(f,'Install date','install_date','date');field(f,'Installed','installed','checkbox');field(f,'Files pending','files_pending');
 box.append(f);
 const na=el('label','Next action');const nat=el('textarea');nat.value=j.next_action||'';nat.dataset.key='next_action';nat.dataset.type='textarea';na.append(nat);box.append(na);
 const wt=el('label','What they want');const wtt=el('textarea');wtt.value=j.what_they_want||'';wtt.dataset.key='what_they_want';wtt.dataset.type='textarea';wt.append(wtt);box.append(wt);
 const row=el('div',null,'row');const save=el('button','Save details','dark');save.type='button';const msg=el('span',null,'status');row.append(save,msg);box.append(row);
 save.addEventListener('click',async()=>{
  const fields={};for(const i of box.querySelectorAll('[data-key]')){const k=i.dataset.key,t=i.dataset.type;let v=t==='checkbox'?i.checked:i.value;if(t==='number')v=v===''?null:Number(v);if((t==='date'||t==='select'||t==='text'||t==='url'||t==='email'||t==='textarea')&&v==='')v=null;fields[k]=v;}
  save.disabled=true;msg.textContent='Saving…';
  try{await api('save',{id:j.id,...fields});await openJob(j.slug);}catch(e){msg.textContent=e.message;save.disabled=false;}
 });
 return box;
}
function renderFillOut(j){
 const c=el('section',null,'card');c.append(el('h2','Fill out'));
 const rows=Array.isArray(j.fill_out)?j.fill_out:[];
 const t=el('table');const tr=el('tr');for(const h of ['Categories','Complete','Pending'])tr.append(el('th',h));t.append(el('thead')).append(tr);const tb=el('tbody');
 const paint=row=>{row.className=row.children[2].textContent.trim()?'y':'';};
 const addRow=r=>{const row=el('tr');row.append(el('td',r.category));for(const k of ['complete','pending']){const td=el('td',r[k]||'');td.contentEditable='true';td.dataset.k=k;td.addEventListener('input',()=>{r[k]=td.textContent.trim();paint(row);dirty();});row.append(td);}paint(row);tb.append(row);};
 rows.forEach(addRow);t.append(tb);c.append(t);
 const bar=el('div',null,'row');const add=el('button','+ Row');add.type='button';const save=el('button','Save fill out','dark');save.type='button';save.hidden=true;const msg=el('span',null,'status');bar.append(add,save,msg);c.append(bar);
 const dirty=()=>{save.hidden=false;};
 add.addEventListener('click',()=>{const name=window.prompt('Row name (e.g. Related job):');if(!name)return;const r={category:name,complete:'',pending:''};rows.push(r);addRow(r);dirty();});
 save.addEventListener('click',async()=>{save.disabled=true;msg.textContent='Saving…';try{await api('save',{id:j.id,fill_out:rows});msg.textContent='Saved.';save.hidden=true;}catch(e){msg.textContent=e.message;}finally{save.disabled=false;}});
 return c;
}
function renderTodo(j){
 const c=el('section',null,'card');c.append(el('h2','To Do Timeline'));
 const items=Array.isArray(j.todo)?j.todo:[];const ul=el('ul',null,'todo');
 const persist=async(msg)=>{try{await api('save',{id:j.id,todo:items,...(msg?{event:msg}:{})});}catch(e){say(e.message);}};
 const draw=()=>{ul.replaceChildren();items.forEach((it,i)=>{const li=el('li',null,it.done?'done':'');const box=el('input');box.type='checkbox';box.checked=!!it.done;box.addEventListener('change',()=>{it.done=box.checked;draw();persist(box.checked?'Done: '+it.text:null);});const txt=el('span');if(it.who)txt.append(el('b',it.who+': '));txt.append(rich(it.text));const x=el('button','×');x.type='button';x.title='Remove';x.style.marginLeft='auto';x.addEventListener('click',()=>{items.splice(i,1);draw();persist();});li.append(box,txt,x);ul.append(li);});if(!items.length)ul.append(el('li','Nothing open.','muted'));};
 draw();c.append(ul);
 const row=el('div',null,'row');const who=el('select');for(const o of ['Kusha','Claude','ChatGPT','Grok','Installer','Customer',''])who.append(Object.assign(el('option',o||'(no owner)'),{value:o}));who.style.width='auto';const text=el('input');text.placeholder='Add a line…';const add=el('button','Add');add.type='button';row.append(who,text,add);c.append(row);
 const addLine=()=>{const t=text.value.trim();if(!t)return;items.push({who:who.value,text:t,done:false});text.value='';draw();persist();};
 add.addEventListener('click',addLine);text.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();addLine();}});
 return c;
}
function renderFindings(j){
 const c=el('section',null,'card');const cf=j.code_findings||{};
 c.append(el('h2','Code findings'+(j.address?' ('+j.address.split(',')[0]+')':'')+(cf.prepared?' – prepared '+cf.prepared:'')));
 const bullets=Array.isArray(cf.bullets)?cf.bullets:[];
 if(!bullets.length)c.append(el('p','Pending — filled by Claude from the study.','muted'));
 else{const ul=el('ul');for(const b of bullets){const li=el('li');if(b.label)li.append(el('b',b.label+': '));li.append(rich(b.text));ul.append(li);}c.append(ul);}
 if(Array.isArray(cf.sources)&&cf.sources.length){const p=el('p');p.append(el('b','Sources: '));cf.sources.forEach((s,i)=>{if(i)p.append(document.createTextNode(' | '));const a=el('a',s.label||s.url);a.href=s.url;a.target='_blank';a.rel='noopener noreferrer';p.append(a);});c.append(p);}
 return c;
}
function renderFiles(j){
 const c=el('section',null,'card');c.append(el('h2','Files'));
 const files=j.files||[];
 const signKinds=new Set(['render','before','measure','zone']);
 const signs=[...new Set(files.filter(f=>signKinds.has(f.kind)).map(f=>f.sign_no||1))].sort();
 const card=f=>{const d=el('div',null,'file');if(f.type.startsWith('image/')&&f.url){const img=el('img');img.src=f.url;img.alt=f.name;img.loading='lazy';d.append(img);}else{d.append(el('div',f.type==='application/pdf'?'PDF':'FILE','pdf'));}
  const a=el('a',f.name);if(f.url){a.href=f.url;a.target='_blank';a.rel='noopener noreferrer';}d.append(a);d.append(el('small',KINDS.find(k=>k[0]===f.kind)?.[1]||f.kind));
  const x=el('button','Remove');x.type='button';x.addEventListener('click',async()=>{if(!window.confirm('Remove '+f.name+'?'))return;try{await api('file_delete',{file_id:f.id});await openJob(j.slug);}catch(e){say(e.message);}});d.append(x);return d;};
 if(signs.length){const g=el('div',null,'grid2');for(const n of signs){const col=el('div');col.append(el('h3','Sign '+n));const grid=el('div',null,'files');const order=['render','before','measure','zone'];files.filter(f=>signKinds.has(f.kind)&&(f.sign_no||1)===n).sort((a,b)=>order.indexOf(a.kind)-order.indexOf(b.kind)).forEach(f=>grid.append(card(f)));col.append(grid);g.append(col);}c.append(g);}
 const rest=files.filter(f=>!signKinds.has(f.kind));
 if(rest.length){const grid=el('div',null,'files');rest.forEach(f=>grid.append(card(f)));c.append(el('h3','Documents'),grid);}
 if(!files.length)c.append(el('p','No files yet.','muted'));
 const up=el('div',null,'row');const kind=el('select');for(const [v,t] of KINDS)kind.append(Object.assign(el('option',t),{value:v}));kind.style.width='auto';const sign=el('input');sign.type='number';sign.min='1';sign.max='9';sign.placeholder='Sign #';sign.style.width='90px';sign.style.flex='0';const pick=el('input');pick.type='file';pick.multiple=true;pick.accept='.png,.jpg,.jpeg,.webp,.gif,.pdf,.zip,.svg';const msg=el('span',null,'status');up.append(kind,sign,pick,msg);c.append(el('h3','Add files'),up);
 pick.addEventListener('change',async()=>{const list=[...pick.files];pick.value='';let n=0;for(const f of list){msg.textContent='Uploading '+f.name+'…';try{const s=await api('upload',{id:j.id,kind:kind.value,name:f.name});const put=await fetch(s.put,{method:'PUT',body:f,headers:{'Content-Type':s.type,'x-upsert':'false'}});if(!put.ok)throw Error('Upload failed ('+put.status+')');await api('upload_done',{id:j.id,path:s.path,kind:kind.value,name:f.name,size:f.size,sign_no:sign.value?Number(sign.value):null});n++;}catch(e){msg.textContent=e.message;return;}}msg.textContent=n+' uploaded.';await openJob(j.slug);});
 return c;
}
function renderLog(j){
 const c=el('section',null,'card');c.append(el('h2',"What's happened"));
 const ul=el('ul',null,'log');for(const e of j.events||[]){const li=el('li');li.append(el('b',fmtDate(e.at)+' — '));li.append(document.createTextNode(e.text));ul.append(li);}if(!(j.events||[]).length)ul.append(el('li','Nothing logged yet.','muted'));c.append(ul);
 const row=el('div',null,'row');const text=el('input');text.placeholder='Add a plain-English line…';const add=el('button','Log');add.type='button';row.append(text,add);c.append(row);
 const go=async()=>{const t=text.value.trim();if(!t)return;try{await api('event',{id:j.id,text:t});await openJob(j.slug);}catch(e){say(e.message);}};add.addEventListener('click',go);text.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();go();}});
 return c;
}
function renderStages(j){
 const c=el('section',null,'card');c.append(el('h2','Stages — open a stage for what to say, in order'));
 const t=el('table');const tr=el('tr');for(const h of ['Stage','Score','Then'])tr.append(el('th',h));t.append(el('thead')).append(tr);const tb=el('tbody');
 const details=[];
 for(const s of j.stages||[]){const row=el('tr',null,tier(s));const a=el('a',STAGE_LABEL[s.stage_no]||s.name);a.href='#stage-'+s.stage_no;row.append(Object.assign(el('td'),{}));row.firstChild.append(a);row.append(el('td',s.na?'n/a':s.score+'/'+s.total+(s.score>=s.total&&s.total?' ✓':'')));row.append(el('td',s.then_text||'—'));tb.append(row);
  const d=el('details',null,'stage');d.id='stage-'+s.stage_no;const sum=el('summary');sum.append(el('span',(STAGE_LABEL[s.stage_no]||s.name)+' · '+(s.na?'n/a':s.score+'/'+s.total)+(s.owner?' · '+s.owner:''),'hl '+tier(s)));d.append(sum);
  const say=Array.isArray(s.say_this)?s.say_this:[];d.append(el('h3','Say this — in order'));if(say.length){const ol=el('ol',null,'say');for(const line of say){const li=el('li');li.append(rich(line));ol.append(li);}d.append(ol);}else d.append(el('p','Nothing to say yet — Claude fills this when the stage opens.','muted'));
  const items=Array.isArray(s.items)?s.items:[];if(items.length){const it=el('table');const h2=el('tr');for(const h of ['Item','Who','Detail','Status'])h2.append(el('th',h));it.append(el('thead')).append(h2);const b=el('tbody');for(const x of items){const r=el('tr',null,x.status==='done'||x.status==='✓'?'g':x.status==='n/a'?'n':'');for(const k of ['item','who','detail','status'])r.append(el('td',x[k]||'—'));b.append(r);}it.append(b);d.append(it);}
  details.push(d);
  a.addEventListener('click',e=>{e.preventDefault();d.open=true;d.scrollIntoView({behavior:'smooth',block:'start'});});
 }
 t.append(tb);c.append(t);c.append(el('h3','Stage details'));details.forEach(d=>c.append(d));
 return c;
}

// ---------- NEW ----------
function renderNew(){
 $view.replaceChildren();const c=el('section',null,'card');c.append(el('h2','New job'),el('p','Only what you know now. Claude names it Business · Jurisdiction, scores the intake and starts the study.','muted'));
 const f=el('div',null,'fields');const mk=(l,k,t='text')=>{const lab=el('label',l);const i=t==='textarea'?el('textarea'):el('input');if(t!=='textarea')i.type=t;i.dataset.key=k;lab.append(i);f.append(lab);return i;};
 const name=mk('Business','business');mk('Address','address');mk('Client name','client_name');mk('Phone','client_phone','tel');mk('Email','client_email','email');mk('Sign kind (LED screen · channel letters · face swap…)','sign_kind');
 c.append(f);const wt=el('label','What they want — each sign: type · size · text · lit · where');const wtt=el('textarea');wtt.dataset.key='what_they_want';wt.append(wtt);c.append(wt);
 const row=el('div',null,'row');const save=el('button','Create job','dark');save.type='button';const msg=el('span',null,'status');row.append(save,msg);c.append(row);$view.append(c);
 save.addEventListener('click',async()=>{const d={};for(const i of c.querySelectorAll('[data-key]'))d[i.dataset.key]=i.value.trim();if(!d.business){msg.textContent='Business name is required.';return;}
  save.disabled=true;msg.textContent='Creating…';
  try{const r=await api('create',{...d,name:d.business,owner_now:'Claude',next_action:'Claude: name the job Business · Jurisdiction, score the intake, start the study',fill_out:[{category:'Client',complete:d.client_name,pending:d.client_name?'':'needed'},{category:'Email',complete:d.client_email,pending:d.client_email?'':'needed'},{category:'Phone',complete:d.client_phone,pending:d.client_phone?'':'needed'},{category:'Business',complete:d.business,pending:''},{category:'Address',complete:d.address,pending:d.address?'':'needed'},{category:'Sign Design (Sizing)',complete:d.what_they_want,pending:'type · size · where, per sign'},{category:'Sign Cost (Our Cost)',complete:'',pending:'installer price — Coral'},{category:'Customer Price (Their Cost)',complete:'',pending:''},{category:'Lowest we can offer Customer',complete:'',pending:''},{category:'Jurisdiction / Zoning',complete:'',pending:'from the study'},{category:'Permit Office',complete:'',pending:'from the study'}],todo:[{who:'Kusha',text:'before photo(s) + measurement photo(s) → add under Files',done:false},{who:'Claude',text:'score the intake, find the jurisdiction, run the study',done:false}]});
   location.href='/jobs.html?job='+encodeURIComponent(r.slug);}catch(e){msg.textContent=e.message;save.disabled=false;}
 });
}

// ---------- ROUTER ----------
async function load(){
 const q=new URLSearchParams(location.search);const slug=q.get('job'),isNew=q.get('new');
 for(const a of $nav.querySelectorAll('a[data-view]')){if((a.dataset.view==='today'&&!slug&&!isNew)||(a.dataset.view==='new'&&isNew))a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');}
 if(!token()){say('Sign in to Atlanta Wholesale LED’s Staff workspace, then open Jobs.');$view.replaceChildren();return;}
 if(slug)return openJob(slug);
 if(isNew){$status.hidden=true;return renderNew();}
 say('Loading…');try{const d=await api('list');renderToday(d.jobs);$status.hidden=true;}catch(e){say(e.message);}
}
window.addEventListener('storage',e=>{if(e.key==='awl_session'||e.key===null)load();});window.addEventListener('pageshow',e=>{if(e.persisted)load();});load();
