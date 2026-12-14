'use strict';
const API='https://byqzgilixiyvcxcszjrv.supabase.co/functions/v1/awl-jobs';
const AI='https://byqzgilixiyvcxcszjrv.supabase.co/functions/v1/awl-jobs-ai';
const $=id=>document.getElementById(id);
const $status=$('status'), $view=$('view'), $nav=$('nav'), $panel=$('panel'), $pbody=$('pbody'), $scrim=$('scrim'), $mscrim=$('mscrim'), $modal=$('modal');
const el=(tag,text,cls)=>{const x=document.createElement(tag);if(text!=null)x.textContent=text;if(cls)x.className=cls;return x;};
const token=()=>{try{return JSON.parse(localStorage.getItem('awl_session')||'null')?.token||null;}catch{return null;}};
const STATUS=[['Not Started','#8a8a92'],['In Progress','#4d8dff'],['Awaiting Permit','#ffcf5c'],['Installation Scheduled','#ff9f5c'],['Completed','#3ddc84']];
const STAGE_LABEL={1:'1 · Intake',2:'2 · Feasibility',3:'3 · Design',4:'4–5 · Pricing',5:'6–8 · Approval · deposit · landlord',6:'9–10 · Permit',7:'11–14 · Build · install'};
const KINDS=[['before','Before photo'],['measure','Measurement photo'],['render','Render'],['zone','Zone markup'],['pamphlet','Pamphlet PDF'],['permit_package','Permit package'],['landlord','Landlord / owner letter'],['sealed','Sealed permit'],['spec','Spec sheet'],['vector','Vector package'],['other','Other']];
const kindName=k=>KINDS.find(x=>x[0]===k)?.[1]||k;
const fmtDate=s=>{if(!s)return '—';return /^\d{4}-\d{2}-\d{2}/.test(s)?new Date(s.slice(0,10)+'T00:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}):s;};
const tier=s=>{if(s.na)return 'n';const p=s.total?s.score/s.total:0;return p>=1?'g':p>=.8?'gt':p>=.5?'y':p>=.3?'o':p>=.2?'p':'r';};
const ownerCls=o=>'pill '+String(o||'').toLowerCase().replace(/[^a-z]/g,'');
function say(text){$status.hidden=false;$status.textContent=text;}
async function call(url,action,payload){const t=token();if(!t)throw Error('Sign in to the Staff workspace first.');const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({token:t,action,...payload})});const d=await r.json().catch(()=>({}));if(r.status===401)throw Error('Staff sign-in required — go to the homepage, sign in, and come back.');if(!r.ok)throw Error((d.error||'Request failed')+(d.detail?' — '+d.detail:''));return d;}
const api=(a,p={})=>call(API,a,p), ai=(p={})=>call(AI,'task',p);
function rich(text){const f=document.createDocumentFragment();String(text||'').split(/(`[^`]+`)/).forEach(p=>{if(p.startsWith('`')&&p.endsWith('`'))f.append(el('code',p.slice(1,-1)));else if(p)f.append(document.createTextNode(p));});return f;}

/* ---------------- BOARD ---------------- */
let JOBS=[];const closed=new Set(JSON.parse(localStorage.getItem('awl_jobs_closed')||'["Completed"]'));
function renderBoard(){
 $view.replaceChildren();
 const board=el('div',null,'board');
 for(const [s,color] of STATUS){const list=JOBS.filter(j=>j.status===s);const col=el('div',null,'col'+(closed.has(s)?' closed':''));const h=el('div',null,'colh');const dot=el('span',null,'dot');dot.style.background=color;h.append(dot,el('b',s),el('span',String(list.length),'n'),el('span',closed.has(s)?'▸':'▾','tw'));h.addEventListener('click',()=>{closed.has(s)?closed.delete(s):closed.add(s);localStorage.setItem('awl_jobs_closed',JSON.stringify([...closed]));renderBoard();});col.append(h);
  const cards=el('div',null,'cards');for(const j of list){const c=el('div',null,'jc'+(CUR&&CUR.id===j.id?' sel':''));c.append(el('b',j.name));c.append(el('div',(j.stage_no||1)+'/14 · '+(j.stage_name||'Intake'),'st'));c.append(el('span',j.owner_now,ownerCls(j.owner_now)));if(j.next_action)c.append(el('div',j.next_action,'next'));c.addEventListener('click',()=>openPanel(j.slug));cards.append(c);}
  if(!list.length)cards.append(el('p','—','dim'));col.append(cards);board.append(col);}
 $view.append(board);
}
async function loadBoard(){say('Loading…');try{const d=await api('list');JOBS=d.jobs;renderBoard();$status.hidden=true;}catch(e){say(e.message);}}

/* ---------------- PANEL ---------------- */
let CUR=null;
async function openPanel(slug){
 $panel.classList.add('on');$scrim.classList.add('on');$pbody.replaceChildren(el('p','Loading…','hint'));$('popen').href='/jobs.html?job='+encodeURIComponent(slug);
 history.replaceState(null,'','/jobs.html?job='+encodeURIComponent(slug));
 await loadJob(slug);
}
function closePanel(){$panel.classList.remove('on');$scrim.classList.remove('on');CUR=null;history.replaceState(null,'','/jobs.html');loadBoard();}
$('pclose').addEventListener('click',closePanel);$scrim.addEventListener('click',closePanel);
async function loadJob(slug){try{const d=await api('get',{slug});CUR=d.job;$pbody.replaceChildren(renderCard(CUR));const i=JOBS.findIndex(x=>x.id===CUR.id);if(i>=0){JOBS[i]={...JOBS[i],...CUR};renderBoard();}document.title=CUR.name+' | Jobs';}catch(e){$pbody.replaceChildren(el('p',e.message,'hint'));}}
const refresh=()=>loadJob(CUR.slug);

/* ---------------- CARD (Notion order) ---------------- */
function renderCard(j){
 const w=el('div');
 const head=el('div',null,'card');const h=el('div',null,'head');h.append(el('h1',j.name));const pills=el('div',null,'pills');pills.append(el('span',(j.stage_no||1)+'/14 · '+(j.stage_name||'Intake'),'pill'),el('span',j.owner_now,ownerCls(j.owner_now)),el('span',j.status,'pill'),el('span','Permit: '+j.permit_status,'pill'));h.append(pills);head.append(h);
 const nl=el('p',null,'nextline');nl.append(el('b','Next: '),document.createTextNode(j.next_action||'—'));head.append(nl);w.append(head);
 w.append(renderFillOut(j),renderTodo(j),renderFindings(j),renderFiles(j),renderLog(j),renderStages(j));
 return w;
}
function renderFillOut(j){
 const c=el('div',null,'card');c.append(el('h2','Fill out'));const rows=Array.isArray(j.fill_out)?j.fill_out:[];
 const t=el('table');const th=el('thead');const tr=el('tr');for(const x of ['Categories','Complete','Pending'])tr.append(el('th',x));th.append(tr);t.append(th);const tb=el('tbody');
 const paint=row=>{row.className=row.children[2].textContent.trim()?'y':'';};
 const addRow=r=>{const row=el('tr');row.append(el('td',r.category));for(const k of ['complete','pending']){const td=el('td',r[k]||'');td.contentEditable='true';td.addEventListener('input',()=>{r[k]=td.textContent.trim();paint(row);sv.hidden=false;});row.append(td);}paint(row);tb.append(row);};
 rows.forEach(addRow);t.append(tb);c.append(t);
 const bar=el('div',null,'row');bar.style.marginTop='8px';const sv=el('button','Save','primary sm');sv.type='button';sv.hidden=true;const add=el('button','+ Row','ghost sm');add.type='button';bar.append(sv,add);c.append(bar);
 sv.addEventListener('click',async()=>{sv.disabled=true;try{await api('save',{id:j.id,fill_out:rows});sv.hidden=true;}catch(e){alert(e.message);}finally{sv.disabled=false;}});
 add.addEventListener('click',()=>{const name=window.prompt('Row name:');if(!name)return;rows.push({category:name,complete:'',pending:''});addRow(rows[rows.length-1]);sv.hidden=false;});
 return c;
}
function whoOf(w){const s=String(w||'').toLowerCase();if(s.includes('claude')||s.includes('grok'))return 'claude';if(s.includes('chatgpt'))return 'chatgpt';if(s.includes('installer')||s.includes('andy'))return 'installer';if(s.includes('customer'))return 'customer';if(s.includes('kusha'))return 'kusha';return '';}
function renderTodo(j){
 const c=el('div',null,'card');c.append(el('h2','To Do Timeline'));c.append(el('p','Click a line. Yours asks you the question and Claude files the answer; Claude’s runs itself; ChatGPT’s gives you the prompt.','hint'));
 const items=Array.isArray(j.todo)?j.todo:[];const ul=el('ul',null,'todo');
 items.forEach((it,i)=>{const li=el('li',null,it.done?'done':'');const box=el('input');box.type='checkbox';box.checked=!!it.done;box.addEventListener('click',e=>{e.stopPropagation();it.done=box.checked;li.className=it.done?'done':'';api('save',{id:j.id,todo:items,...(it.done?{event:'Done: '+it.text.slice(0,120)}:{})}).catch(e=>alert(e.message));});
  const s=el('span');if(it.who)s.append(el('b',it.who+': '));s.append(rich(it.text));li.append(box,s);const who=whoOf(it.who);if(who)li.append(el('span',who==='kusha'?'you':who,ownerCls(who)));li.addEventListener('click',()=>taskDialog(j,items,i));ul.append(li);});
 if(!items.length)ul.append(el('li','Nothing open.','mute'));c.append(ul);
 const row=el('div',null,'row');row.style.marginTop='8px';const who=el('select');for(const o of ['Kusha','Claude','ChatGPT','Installer','Customer',''])who.append(Object.assign(el('option',o||'(no owner)'),{value:o}));who.style.flex='0 0 auto';who.style.width='auto';const text=el('input');text.placeholder='Add a line…';const add=el('button','Add','sm');add.type='button';row.append(who,text,add);c.append(row);
 const go=()=>{const t=text.value.trim();if(!t)return;items.push({who:who.value,text:t,done:false});api('save',{id:j.id,todo:items}).then(refresh).catch(e=>alert(e.message));};add.addEventListener('click',go);text.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();go();}});
 return c;
}
function renderFindings(j){
 const c=el('div',null,'card');const cf=j.code_findings||{};c.append(el('h2','Code findings'+(j.address?' ('+j.address.split(',')[0]+')':'')+(cf.prepared?' – prepared '+cf.prepared:'')));
 const b=Array.isArray(cf.bullets)?cf.bullets:[];if(!b.length){c.append(el('p','Pending — Claude fills this from the study (click the study line in To Do).','hint'));return c;}
 const ul=el('ul');for(const x of b){const li=el('li');if(x.label)li.append(el('b',x.label+': '));li.append(rich(x.text));ul.append(li);}c.append(ul);
 if(Array.isArray(cf.sources)&&cf.sources.length){const p=el('p',null,'hint');p.append('Sources: ');cf.sources.forEach((s,i)=>{if(i)p.append(' | ');const a=el('a',s.label||s.url);a.href=s.url;a.target='_blank';a.rel='noopener noreferrer';p.append(a);});c.append(p);}
 return c;
}
function renderFiles(j){
 const c=el('div',null,'card');c.append(el('h2','Files'));const files=j.files||[];
 const signKinds=['render','before','measure','zone'];const signs=[...new Set(files.filter(f=>signKinds.includes(f.kind)).map(f=>f.sign_no||1))].sort();
 const rm=f=>{const x=el('span','remove','rm');x.addEventListener('click',async()=>{if(!window.confirm('Remove '+f.name+'?'))return;try{await api('file_delete',{file_id:f.id});await refresh();}catch(e){alert(e.message);}});return x;};
 if(signs.length){const g=el('div',null,'cols2');for(const n of signs){const col=el('div');col.append(el('h4','Sign '+n));files.filter(f=>signKinds.includes(f.kind)&&(f.sign_no||1)===n).sort((a,b)=>signKinds.indexOf(a.kind)-signKinds.indexOf(b.kind)).forEach(f=>{if(f.url&&f.type.startsWith('image/')){const a=el('a');a.href=f.url;a.target='_blank';a.rel='noopener noreferrer';const img=el('img');img.src=f.url;img.alt=f.name;img.loading='lazy';a.append(img);col.append(a);}const cap=el('div',null,'hint');cap.append(document.createTextNode(kindName(f.kind)+' · '),rm(f));col.append(cap);});g.append(col);}c.append(g);}
 const docs=files.filter(f=>!signKinds.includes(f.kind));
 if(docs.length){c.append(el('h3','Documents'));const g=el('div',null,'docs');for(const f of docs){const d=el('div',null,'file');d.append(el('div',f.type==='application/pdf'?'PDF':'FILE','pdf'));const a=el('a',f.name);if(f.url){a.href=f.url;a.target='_blank';a.rel='noopener noreferrer';}d.append(a,el('small',kindName(f.kind)),rm(f));g.append(d);}c.append(g);}
 if(!files.length)c.append(el('p','No files yet.','mute'));
 const up=el('div',null,'row');up.style.marginTop='12px';const kind=el('select');kind.style.flex='0 0 auto';kind.style.width='auto';for(const [v,t] of KINDS)kind.append(Object.assign(el('option',t),{value:v}));const sign=el('input');sign.type='number';sign.min='1';sign.max='9';sign.placeholder='Sign #';sign.style.flex='0 0 84px';sign.style.minWidth='0';const pick=el('input');pick.type='file';pick.multiple=true;pick.accept='.png,.jpg,.jpeg,.webp,.gif,.pdf,.zip,.svg';const msg=el('span',null,'hint');up.append(kind,sign,pick,msg);c.append(up);
 pick.addEventListener('change',async()=>{const list=[...pick.files];pick.value='';for(const f of list){msg.textContent='Uploading '+f.name+'…';try{await uploadFile(j,f,kind.value,sign.value?Number(sign.value):null);}catch(e){msg.textContent=e.message;return;}}await refresh();});
 return c;
}
async function uploadFile(j,file,kind,sign){const s=await api('upload',{id:j.id,kind,name:file.name});const put=await fetch(s.put,{method:'PUT',body:file,headers:{'Content-Type':s.type,'x-upsert':'false'}});if(!put.ok)throw Error('Upload failed ('+put.status+')');await api('upload_done',{id:j.id,path:s.path,kind,name:file.name,size:file.size,sign_no:sign||null});}
function renderLog(j){
 const c=el('div',null,'card');c.append(el('h2',"What's happened"));const ul=el('ul',null,'log');for(const e of j.events||[]){const li=el('li');li.append(el('b',fmtDate(e.at)));li.append(document.createTextNode(e.text));ul.append(li);}if(!(j.events||[]).length)ul.append(el('li','Nothing yet.','mute'));c.append(ul);
 const row=el('div',null,'row');row.style.marginTop='8px';const t=el('input');t.placeholder='Add a line…';const b=el('button','Log','sm');b.type='button';row.append(t,b);c.append(row);const go=async()=>{const v=t.value.trim();if(!v)return;try{await api('event',{id:j.id,text:v});await refresh();}catch(e){alert(e.message);}};b.addEventListener('click',go);t.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();go();}});
 return c;
}
function renderStages(j){
 const c=el('div',null,'card');c.append(el('h2','Stages — open a stage for what to say, in order'));
 const t=el('table');const th=el('thead');const tr=el('tr');for(const x of ['Stage','Score','Then'])tr.append(el('th',x));th.append(tr);t.append(th);const tb=el('tbody');const details=[];
 for(const s of j.stages||[]){const row=el('tr',null,tier(s));const td=el('td');const a=el('a',STAGE_LABEL[s.stage_no]||s.name);a.href='#';td.append(a);row.append(td,el('td',s.na?'n/a':s.score+'/'+s.total+(s.score>=s.total&&s.total?' ✓':'')),el('td',s.then_text||'—'));tb.append(row);
  const d=el('details',null,'stg');const sum=el('summary');sum.append(el('span',(STAGE_LABEL[s.stage_no]||s.name)+' · '+(s.na?'n/a':s.score+'/'+s.total)+(s.owner?' · '+s.owner:''),'hl '+tier(s)));d.append(sum);
  const say=Array.isArray(s.say_this)?s.say_this:[];d.append(el('h3','Say this — in order'));if(say.length){const ol=el('ol',null,'say');for(const l of say){const li=el('li');li.append(rich(l));ol.append(li);}d.append(ol);}else d.append(el('p','Nothing yet.','hint'));
  const items=Array.isArray(s.items)?s.items:[];if(items.length){const it=el('table');const h2=el('thead');const r2=el('tr');for(const x of ['Item','Who','Detail','Status'])r2.append(el('th',x));h2.append(r2);it.append(h2);const b=el('tbody');for(const x of items){const r=el('tr',null,x.status==='done'||x.status==='✓'?'g':x.status==='n/a'?'n':'');for(const k of ['item','who','detail','status'])r.append(el('td',x[k]||'—'));b.append(r);}it.append(b);d.append(it);}
  details.push(d);a.addEventListener('click',e=>{e.preventDefault();dd.open=true;d.open=true;d.scrollIntoView({behavior:'smooth',block:'start'});});}
 t.append(tb);c.append(t);const dd=el('details');dd.append(el('summary','Stage details'));details.forEach(d=>dd.append(d));c.append(dd);
 return c;
}

/* ---------------- TASK DIALOG (AI) ---------------- */
function closeModal(){$mscrim.classList.remove('on');$modal.replaceChildren();}
$mscrim.addEventListener('click',e=>{if(e.target===$mscrim)closeModal();});
function taskDialog(j,items,i){
 const it=items[i];const who=whoOf(it.who);$modal.replaceChildren();
 const x=el('button','✕','ghost sm');x.type='button';x.style.float='right';x.addEventListener('click',closeModal);$modal.append(x);
 $modal.append(el('h2',it.text));const w=el('div',null,'who');if(it.who)w.append(el('span',it.who,ownerCls(who)));$modal.append(w);
 const out=el('div');const msg=el('p',null,'hint');
 const finish=r=>{const box=el('div',null,'reply');box.textContent=r.reply||'Filed.';if(r.questions&&r.questions.length){const ul=el('ul');for(const q of r.questions)ul.append(el('li',q));box.append(el('p','Claude needs:'),ul);}out.replaceChildren(box);const ok=el('button','Done','primary');ok.type='button';ok.style.marginTop='10px';ok.addEventListener('click',()=>{closeModal();refresh();});out.append(ok);};
 const markDone=()=>{it.done=true;api('save',{id:j.id,todo:items,event:'Done: '+it.text.slice(0,120)}).then(()=>{closeModal();refresh();}).catch(e=>msg.textContent=e.message);};
 if(who==='claude'){
  $modal.append(el('p','Claude does this itself — research, filing, rescoring — and asks you only what the site can answer.','hint'));
  const row=el('div',null,'row');const run=el('button','Run with Claude','primary');run.type='button';const done=el('button','Mark done','ghost');done.type='button';row.append(run,done);$modal.append(row,msg,out);
  run.addEventListener('click',async()=>{run.disabled=true;msg.textContent='Working… this can take a minute.';try{const r=await ai({id:j.id,task_index:i,mode:'run'});msg.textContent='';finish(r);}catch(e){msg.textContent=e.message;run.disabled=false;}});done.addEventListener('click',markDone);
 }else if(who==='chatgpt'){
  const prompt=`Job: ${j.name}\nAddress: ${j.address||''}\nSign: ${j.what_they_want||''}\nTask: ${it.text}\nCode findings / envelope: ${(j.code_findings&&j.code_findings.bullets||[]).map(b=>(b.label?b.label+': ':'')+b.text).join(' | ')||'see card'}\nDeliver a PDF pamphlet named <Business>_Pamphlet_v1.pdf.`;
  $modal.append(el('p','Paste this into ChatGPT (AWL project), then drop the PDF it makes under Files as Pamphlet.','hint'));const ta=el('textarea');ta.value=prompt;ta.rows=8;$modal.append(ta);
  const row=el('div',null,'row');row.style.marginTop='8px';const cp=el('button','Copy prompt');cp.type='button';cp.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(ta.value);msg.textContent='Copied.';}catch{msg.textContent='Select and copy manually.';}});
  const done=el('button','Mark done','primary');done.type='button';done.addEventListener('click',markDone);row.append(cp,done);$modal.append(row,msg,out);
 }else{
  $modal.append(el('p','Answer in plain words. Claude files it into the right fields, rescores the stage, and logs one line.','hint'));
  const ta=el('textarea');ta.placeholder='e.g. "Both big panels and both strips, LED" · "Jason’s email is j@…" · "Side wall faces the parking lot"';ta.rows=4;$modal.append(ta);
  const up=el('div',null,'row');up.style.marginTop='8px';const kind=el('select');kind.style.flex='0 0 auto';kind.style.width='auto';for(const [v,t] of KINDS)kind.append(Object.assign(el('option',t),{value:v}));const f=el('input');f.type='file';f.multiple=true;f.accept='.png,.jpg,.jpeg,.webp,.gif,.pdf,.zip,.svg';up.append(el('span','Attach:','hint'),kind,f);$modal.append(up);
  const row=el('div',null,'row');row.style.marginTop='10px';const send=el('button','Send to Claude','primary');send.type='button';const done=el('button','Just mark done','ghost');done.type='button';row.append(send,done);$modal.append(row,msg,out);
  send.addEventListener('click',async()=>{const a=ta.value.trim();if(!a&&!f.files.length){msg.textContent='Type an answer or attach a file.';return;}send.disabled=true;try{const names=[...f.files].map(x=>x.name);for(const file of [...f.files]){msg.textContent='Uploading '+file.name+'…';await uploadFile(j,file,kind.value,null);}msg.textContent='Claude is filing it…';const r=await ai({id:j.id,task_index:i,mode:'answer',answer:a||('Attached '+names.join(', ')+' as '+kind.value)});msg.textContent='';finish(r);}catch(e){msg.textContent=e.message;send.disabled=false;}});
  done.addEventListener('click',markDone);
 }
 $mscrim.classList.add('on');
}

/* ---------------- NEW ---------------- */
function renderNew(){
 $view.replaceChildren();const c=el('div',null,'card');c.style.maxWidth='720px';c.append(el('h2','New job'),el('p','Three things to start. The rest is asked on the card, one line at a time.','mute'));
 const g=el('div',null,'grid3');c.append(g);const mk=(l,k,t='text')=>{const lab=el('label',l);const i=el('input');i.type=t;i.dataset.key=k;lab.append(i);g.append(lab);return i;};
 mk('Business','business');mk('Address','address');mk('Phone','client_phone','tel');
 const row=el('div',null,'row');row.style.marginTop='12px';const b=el('button','Create','primary');b.type='button';const msg=el('span',null,'hint');row.append(b,msg);c.append(row);$view.append(c);
 b.addEventListener('click',async()=>{const d={};for(const i of c.querySelectorAll('[data-key]'))d[i.dataset.key]=i.value.trim();if(!d.business){msg.textContent='Business name is required.';return;}b.disabled=true;msg.textContent='Creating…';
  try{const r=await api('create',{...d,name:d.business,owner_now:'Kusha',next_action:'Kusha: answer the To Do lines — client, sign details, photos',fill_out:[{category:'Client',complete:'',pending:'needed'},{category:'Phone',complete:d.client_phone,pending:d.client_phone?'':'needed'},{category:'Email',complete:'',pending:'needed'},{category:'Business',complete:d.business,pending:''},{category:'Address',complete:d.address,pending:d.address?'':'needed'},{category:'Sign Design (Sizing)',complete:'',pending:'type · size · where, per sign'},{category:'Sign Cost (Our Cost)',complete:'',pending:'installer price — Coral'},{category:'Customer Price (Their Cost)',complete:'',pending:''},{category:'Jurisdiction / Zoning',complete:'',pending:'from the study'},{category:'Permit Office',complete:'',pending:'from the study'}],todo:[{who:'Kusha',text:'who is the client — name, phone, email?',done:false},{who:'Kusha',text:'what sign(s) — type · size · text · lit or not · where on the building?',done:false},{who:'Kusha',text:'before photos + measurement photos (attach here)',done:false},{who:'Kusha',text:'anything not needed for this job? (logo/colors for LED screens · design for face swaps · landlord letter if owner-occupied)',done:false},{who:'Claude',text:'name the job Business · Jurisdiction and run the feasibility study',done:false}]});
   location.href='/jobs.html?job='+encodeURIComponent(r.slug);}catch(e){msg.textContent=e.message;b.disabled=false;}});
}

/* ---------------- ROUTER ---------------- */
async function load(){
 const q=new URLSearchParams(location.search);const slug=q.get('job'),isNew=q.get('new');
 for(const a of $nav.querySelectorAll('a[data-view]')){if((a.dataset.view==='today'&&!isNew)||(a.dataset.view==='new'&&isNew))a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');}
 if(!token()){say('Sign in on the homepage (Staff workspace), then open Jobs.');$view.replaceChildren();return;}
 if(isNew){$status.hidden=true;return renderNew();}
 await loadBoard();
 if(slug)await openPanel(slug);
}
window.addEventListener('storage',e=>{if(e.key==='awl_session'||e.key===null)load();});window.addEventListener('keydown',e=>{if(e.key==='Escape'){if($mscrim.classList.contains('on'))closeModal();else if($panel.classList.contains('on'))closePanel();}});load();
