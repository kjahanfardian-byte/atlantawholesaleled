'use strict';
const API='https://byqzgilixiyvcxcszjrv.supabase.co/functions/v1/awl-jobs';
const AI='https://byqzgilixiyvcxcszjrv.supabase.co/functions/v1/awl-jobs-ai';
const $=id=>document.getElementById(id);
const $status=$('status'), $view=$('view'), $nav=$('nav'), $panel=$('panel'), $pbody=$('pbody'), $scrim=$('scrim');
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
const api=(a,p={})=>call(API,a,p), ai=(p={})=>call(AI,'chat',p);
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
function closePanel(){closeChat();$panel.classList.remove('on');$scrim.classList.remove('on');CUR=null;history.replaceState(null,'','/jobs.html');loadBoard();}
$('pclose').addEventListener('click',closePanel);$scrim.addEventListener('click',closePanel);
async function loadJob(slug){try{const d=await api('get',{slug});CUR=d.job;$pbody.replaceChildren(renderCard(CUR));const i=JOBS.findIndex(x=>x.id===CUR.id);if(i>=0){JOBS[i]={...JOBS[i],...CUR};renderBoard();}document.title=CUR.name+' | Jobs';}catch(e){$pbody.replaceChildren(el('p',e.message,'hint'));}}
const refresh=()=>loadJob(CUR.slug);

/* ---------------- CARD (Notion order) ---------------- */
function renderCard(j){
 const w=el('div');
 const head=el('div',null,'card');const h=el('div',null,'head');h.append(el('h1',j.name));const pills=el('div',null,'pills');pills.append(el('span',(j.stage_no||1)+'/14 · '+(j.stage_name||'Intake'),'pill'),el('span',j.owner_now,ownerCls(j.owner_now)),el('span',j.status,'pill'),el('span','Permit: '+j.permit_status,'pill'));h.append(pills);head.append(h);
 const nl=el('p',null,'nextline');nl.append(el('b','Next: '),document.createTextNode(j.next_action||'—'));head.append(nl);w.append(head);
 w.append(renderFillOut(j),renderTodo(j),renderFindings(j),renderFiles(j));const mailHost=el('div');w.append(mailHost,renderLog(j),renderStages(j));call(AI,'inbox',{id:j.id}).then(r=>mailHost.replaceChildren(renderMail(j,r.mail||[]))).catch(()=>mailHost.replaceChildren(renderMail(j,[])));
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
 const c=el('div',null,'card');c.append(el('h2','To Do Timeline'));c.append(el('p','Click a line to open it in chat. Answer, let it propose, say yes — it files itself.','hint'));
 const items=Array.isArray(j.todo)?j.todo:[];const ul=el('ul',null,'todo');
 items.forEach((it,i)=>{const li=el('li',null,it.done?'done':'');const box=el('input');box.type='checkbox';box.checked=!!it.done;box.addEventListener('click',e=>{e.stopPropagation();it.done=box.checked;li.className=it.done?'done':'';api('save',{id:j.id,todo:items,...(it.done?{event:'Done: '+it.text.slice(0,120)}:{})}).catch(e=>alert(e.message));});
  const s=el('span',null,'t');if(it.who)s.append(el('b',it.who+': '));s.append(rich(it.text));li.append(box,s);const who=whoOf(it.who);if(who)li.append(el('span',who==='kusha'?'you':who,ownerCls(who)));li.addEventListener('click',()=>taskDialog(j,items,i));ul.append(li);});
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

/* ---------------- AI CHAT (side drawer) ---------------- */
const $chat=$('chat'), $cmsgs=$('cmsgs'), $cprop=$('cprop'), $cinput=$('cinput'), $ctitle=$('ctitle');
let CH={job:null,items:null,index:null,key:null,provider:localStorage.getItem('awl_ai_provider')||'claude',proposal:null};
function closeChat(){$chat.classList.remove('on');$panel.classList.remove('with-chat');CH.job=null;}
$('cclose').addEventListener('click',closeChat);
$('pclaude').addEventListener('click',()=>setProvider('claude'));$('pgpt').addEventListener('click',()=>setProvider('chatgpt'));
$('creset').addEventListener('click',()=>{if(!CH.job)return;if(!window.confirm('Start this chat over?'))return;chatSend('',true);});
function setProvider(p){CH.provider=p;localStorage.setItem('awl_ai_provider',p);$('pclaude').setAttribute('aria-pressed',String(p==='claude'));$('pgpt').setAttribute('aria-pressed',String(p==='chatgpt'));if(CH.job)chatLoad();}
function addMsg(role,text,who){const d=el('div',null,'msg '+(role==='user'?'me':role==='assistant'?'ai':'sys'));if(role==='assistant')d.append(el('span',who||(CH.provider==='chatgpt'?'ChatGPT':'Claude'),'who'));d.append(document.createTextNode(text));$cmsgs.append(d);$cmsgs.scrollTop=$cmsgs.scrollHeight;return d;}
function openChat(j,items,index,key,title,seed){
 CH={...CH,job:j,items,index,key,proposal:null};$ctitle.textContent=title;setProvider(CH.provider);
 $chat.classList.add('on');$panel.classList.add('with-chat');$cprop.hidden=true;$cmsgs.replaceChildren();
 chatLoad(seed);
}
async function chatLoad(seed){
 $cmsgs.replaceChildren(addMsg('system','Loading…'));$cprop.hidden=true;
 try{const r=await ai({id:CH.job.id,task_index:CH.index,task_key:CH.key,provider:CH.provider,text:''});
  if(r.messages&&r.messages.length){renderMsgs(r.messages,r.provider==='chatgpt'?'ChatGPT':'Claude');}
  else{$cmsgs.replaceChildren();await chatSend(seed||'',false);}
 }catch(e){$cmsgs.replaceChildren(addMsg('system',e.message));if(/API key/i.test(e.message))$cmsgs.append(keyBox());}
}
function renderMsgs(list,who){
 $cmsgs.replaceChildren();let last=null;
 for(const m of list){if(m.role==='user'&&/^(Do this task now|Let's do this line)/.test(m.content))continue;let text=m.content;const pm=text.match(/<<<PROPOSAL\s*([\s\S]*?)\s*PROPOSAL>>>/);if(pm){text=text.replace(pm[0],'').trim();try{last=JSON.parse(pm[1]);}catch{last=null;}}if(text)addMsg(m.role,text,who);}
 if(last)showProposal(last);else $cprop.hidden=true;
}
async function chatSend(text,reset){
 const t=text!=null?text:$cinput.value.trim();if(!reset&&!t&&$cmsgs.children.length)return;
 $cinput.value='';if(t)addMsg('user',t);const w=addMsg('system',CH.provider==='chatgpt'?'ChatGPT is thinking…':'Claude is working… (research can take a minute)');$('csend').disabled=true;
 try{const r=await ai({id:CH.job.id,task_index:CH.index,task_key:CH.key,provider:CH.provider,text:t,reset:!!reset});w.remove();const who=r.provider==='chatgpt'?'ChatGPT':'Claude';if(reset){renderMsgs(r.messages||[],who);}else{if(r.assistant)addMsg('assistant',r.assistant,who);if(r.proposal)showProposal(r.proposal);else $cprop.hidden=true;}}
 catch(e){w.textContent=e.message;if(/API key/i.test(e.message))$cmsgs.append(keyBox());}finally{$('csend').disabled=false;$cinput.focus();}
}
$('csend').addEventListener('click',()=>chatSend());$cinput.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();chatSend();}});
function showProposal(p){
 CH.proposal=p;$cprop.hidden=false;$cprop.replaceChildren();
 $cprop.append(el('h4',p.email?'Email draft — send it?':'Good? This is what gets filed:'),el('div',p.summary||'(no summary)','sum'));
 if(p.email){const em=el('div',null,'em');const to=el('input');to.value=p.email.to||(CH.replyTo&&CH.replyTo.to)||CH.job.client_email||'';const sub=el('input');sub.value=p.email.subject||(CH.replyTo&&CH.replyTo.subject)||'';const body=el('textarea');body.value=p.email.body||'';const l1=el('label','To'),l2=el('label','Subject'),l3=el('label','Message');l1.append(to);l2.append(sub);l3.append(body);em.append(l1,l2,l3);$cprop.append(em);
  const row=el('div',null,'row');row.style.marginTop='10px';const send=el('button','Send email','primary');send.type='button';const no=el('button','No — change it','ghost');no.type='button';const msg=el('span',null,'hint');row.append(send,no,msg);$cprop.append(row);
  send.addEventListener('click',async()=>{send.disabled=true;msg.textContent='Sending…';try{await call(AI,'send_email',{id:CH.job.id,email:{to:to.value.trim(),subject:sub.value.trim(),body:body.value},in_reply_to:CH.replyTo?CH.replyTo.id:undefined});const rest={...p};delete rest.email;if(Object.keys(rest.fields||{}).length||rest.event||rest.todo_done||rest.todo_add||rest.stages)await call(AI,'apply',{id:CH.job.id,proposal:{...rest,event:rest.event||''},provider:CH.provider});addMsg('system','Sent to '+to.value.trim()+'.');$cprop.hidden=true;await refresh();}catch(e){msg.textContent=e.message;send.disabled=false;}});
  no.addEventListener('click',()=>{$cinput.focus();$cinput.placeholder='Tell it what to change…';});
  return;}
 const d=el('details');d.append(el('summary','Show the exact changes'));const pre=el('pre');const show={...p};delete show.summary;pre.textContent=JSON.stringify(show,null,1);d.append(pre);$cprop.append(d);
 const row=el('div',null,'row');row.style.marginTop='8px';const yes=el('button','Yes — file it','primary');yes.type='button';const no=el('button','No — change it','ghost');no.type='button';const msg=el('span',null,'hint');row.append(yes,no,msg);$cprop.append(row);
 yes.addEventListener('click',async()=>{yes.disabled=true;msg.textContent='Filing…';try{const r=await call(AI,'apply',{id:CH.job.id,proposal:p,provider:CH.provider});const ch=(r.changed||[]).filter(k=>k!=='todo'&&k!=='last_ai_update');addMsg('system',ch.length?'Filed: '+ch.join(', ')+'.':'Filed — To-Do updated.');$cprop.hidden=true;await refresh();}catch(e){msg.textContent=e.message;yes.disabled=false;}});
 no.addEventListener('click',()=>{$cinput.focus();$cinput.placeholder='Tell it what to change…';});
}
function keyBox(){
 const box=el('div',null,'cprop');box.style.margin='8px 0';
 const which=CH.provider==='chatgpt'?{k:'openai_api_key',label:'OpenAI API key (sk-…)',where:'platform.openai.com → API keys'}:{k:'anthropic_api_key',label:'Anthropic API key (sk-ant-…)',where:'console.anthropic.com → API Keys'};
 box.append(el('h4','Paste your '+which.label),el('div','Create it at '+which.where+', copy it, paste it here once. It is stored server-side and never shown again.','hint'));
 const row=el('div',null,'row');const inp=el('input');inp.type='password';inp.placeholder=which.label;inp.autocomplete='off';inp.style.flex='1';const save=el('button','Save key','primary');save.type='button';const msg=el('span',null,'hint');row.append(inp,save,msg);box.append(row);
 save.addEventListener('click',async()=>{const v=inp.value.trim();if(!v)return;save.disabled=true;msg.textContent='Saving…';try{await api('set_ai_key',{key_name:which.k,value:v});msg.textContent='Saved.';inp.value='';setTimeout(()=>chatLoad(),400);}catch(e){msg.textContent=e.message;save.disabled=false;}});
 return box;
}
function taskDialog(j,items,i){CH.replyTo=null;const it=items[i];openChat(j,items,i,'todo-'+i,(it.who?it.who+': ':'')+it.text,'');}
function renderMail(j,mail){
 const c=el('div',null,'card');const h=el('div',null,'row');h.append(el('h2','Mail'));const comp=el('button','Compose email','sm');comp.type='button';comp.style.marginLeft='auto';comp.addEventListener('click',()=>{CH.replyTo=null;const what=window.prompt('What should the email do? (e.g. "send Jason the quote", "ask the county if a face swap needs a permit")');if(!what)return;openChat(j,null,null,'email-'+Date.now().toString(36),'Email: '+what,'Draft this email for me: '+what);});h.append(comp);c.append(h);
 if(!mail.length){c.append(el('p','No email matched to this job yet. Mail to patrick@atlantawholesaleled.com that mentions the business, address or client shows up here.','hint'));return c;}
 const ul=el('ul',null,'mail');ul.style.listStyle='none';ul.style.padding='0';
 for(const m of mail){const li=el('li');li.append(el('span',m.direction==='out'?'→':'←','dir'),el('b',(m.direction==='out'?m.to_email:m.from_email)||''),document.createTextNode(' · '+(m.subject||'(no subject)')+' · '+fmtDate(m.created_at)));li.title=(m.text_body||'').slice(0,400);const open=(seed)=>{CH.replyTo=m.direction==='in'?{id:m.id,to:m.from_email,subject:/^re:/i.test(m.subject||'')?m.subject:'Re: '+(m.subject||'')}:null;openChat(j,null,null,'mail-'+m.id,'Email: '+(m.subject||'(no subject)'),seed+'\n\nFrom: '+m.from_email+'\nTo: '+m.to_email+'\nSubject: '+m.subject+'\n\n'+(m.text_body||''));};
 li.addEventListener('click',()=>open('Assess this email and tell me what it means for the job and what to file or reply:'));
 if(m.direction==='in'){const rb=el('button','Reply','sm');rb.type='button';rb.style.marginLeft='8px';rb.addEventListener('click',e=>{e.stopPropagation();open('Draft a reply to this email from Patrick. Use the job context; ask me only for what you cannot know. Put the reply in the proposal email with to = the sender and subject starting Re:.');});li.append(rb);}
 ul.append(li);}
 c.append(ul);return c;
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
window.addEventListener('storage',e=>{if(e.key==='awl_session'||e.key===null)load();});window.addEventListener('keydown',e=>{if(e.key==='Escape'){if($chat.classList.contains('on'))closeChat();else if($panel.classList.contains('on'))closePanel();}});load();
