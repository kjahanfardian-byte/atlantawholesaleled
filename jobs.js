'use strict';
const API='https://byqzgilixiyvcxcszjrv.supabase.co/functions/v1/awl-jobs';
const AI='https://byqzgilixiyvcxcszjrv.supabase.co/functions/v1/awl-jobs-ai';
const MAIL='https://byqzgilixiyvcxcszjrv.supabase.co/functions/v1/awl-mail';
const GMAIL='https://byqzgilixiyvcxcszjrv.supabase.co/functions/v1/awl-gmail';
const DESIGN='https://byqzgilixiyvcxcszjrv.supabase.co/functions/v1/awl-design';
const NOTION='https://byqzgilixiyvcxcszjrv.supabase.co/functions/v1/awl-notion-sync';
const $=id=>document.getElementById(id);
const $status=$('status'), $view=$('view'), $nav=$('nav'), $panel=$('panel'), $pbody=$('pbody'), $scrim=$('scrim');
const el=(tag,text,cls)=>{const x=document.createElement(tag);if(text!=null)x.textContent=text;if(cls)x.className=cls;return x;};
const token=()=>{try{return JSON.parse(localStorage.getItem('awl_session')||'null')?.token||null;}catch{return null;}};
const STATUS=[['Not Started','#8a8a92'],['In Progress','#4d8dff'],['Awaiting Permit','#ffcf5c'],['Installation Scheduled','#ff9f5c'],['Completed','#3ddc84']];
const STAGE_LABEL={1:'1 · Intake',2:'2 · Feasibility',3:'3 · Design',4:'4–5 · Pricing',5:'6–8 · Approval · deposit · landlord',6:'9–10 · Permit',7:'11–14 · Build · install'};
const KINDS=[['before','Before photo'],['measure','Measurement photo'],['render','Render'],['zone','Zone markup'],['pamphlet','Pamphlet PDF'],['permit_package','Permit package'],['landlord','Landlord / owner letter'],['sealed','Sealed permit'],['spec','Spec sheet'],['vector','Vector package'],['license','Business license / occ. tax cert'],['siteplan','Plat map / site plan'],['after','After photo'],['other','Other']];
const kindName=k=>KINDS.find(x=>x[0]===k)?.[1]||k;
const fmtDate=s=>{if(!s)return '—';return /^\d{4}-\d{2}-\d{2}/.test(s)?new Date(s.slice(0,10)+'T00:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}):s;};
const tier=s=>{if(s.na)return 'n';const p=s.total?s.score/s.total:0;return p>=1?'g':p>=.8?'gt':p>=.5?'y':p>=.3?'o':p>=.2?'p':'r';};
const ownerCls=o=>'pill '+String(o||'').toLowerCase().replace(/[^a-z]/g,'');
function say(text){$status.hidden=false;$status.textContent=text;}
async function call(url,action,payload){const t=token();if(!t)throw Error('Sign in to the Staff workspace first.');const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({token:t,action,...payload})});const d=await r.json().catch(()=>({}));if(r.status===401)throw Error('Staff sign-in required — go to the homepage, sign in, and come back.');if(!r.ok)throw Error((d.error||'Request failed')+(d.detail?' — '+d.detail:''));return d;}
const api=(a,p={})=>call(API,a,p), ai=(p={})=>call(AI,'chat',p), mailApi=(a,p={})=>call(MAIL,a,p);
function rich(text){const f=document.createDocumentFragment();String(text||'').split(/(`[^`]+`)/).forEach(p=>{if(p.startsWith('`')&&p.endsWith('`'))f.append(el('code',p.slice(1,-1)));else if(p)f.append(document.createTextNode(p));});return f;}

/* ---------------- BOARD ---------------- */
let JOBS=[];const closed=new Set(JSON.parse(localStorage.getItem('awl_jobs_closed')||'["Completed"]'));
let BQ='';const daysAgo=s=>{if(!s)return null;return Math.floor((Date.now()-new Date(s).getTime())/86400000);};
function renderKpis(){
 const open=JOBS.filter(j=>j.status!=='Completed');const n=x=>Number(x)||0;
 const pipeline=open.reduce((a,j)=>a+n(j.total_cost),0);
 const depDue=open.filter(j=>n(j.deposit_amount)&&!j.deposit_paid).reduce((a,j)=>a+n(j.deposit_amount),0);
 const balDue=open.filter(j=>n(j.total_cost)&&j.deposit_paid&&!j.balance_paid_on).reduce((a,j)=>a+(n(j.total_cost)-n(j.deposit_amount)),0);
 const permits=open.filter(j=>j.permit_status==='Pending Approval').length;
 const stale=open.filter(j=>(daysAgo(j.updated_at)??0)>=7).length;
 const installs=open.filter(j=>j.install_date).length;
 const k=el('div',null,'bkpis');
 for(const [lab,v,cls] of [['Open jobs',String(open.length)],['Pipeline',money(pipeline)||'$0'],['Deposits due',money(depDue)||'$0',depDue?'warn':''],['Balances due',money(balDue)||'$0',balDue?'warn':''],['Permits pending',String(permits)],['Installs set',String(installs)],['Idle 7d+',String(stale),stale?'bad':'']]){const d=el('div',null,'kpi'+(cls?' '+cls:''));d.append(el('small',lab),el('b',v));k.append(d);}
 const q=el('input');q.type='search';q.placeholder='Find a job…';q.value=BQ;q.className='bq';q.addEventListener('input',()=>{BQ=q.value;renderBoard(true);setTimeout(()=>{const i=$view.querySelector('.bq');if(i&&document.activeElement!==i){i.focus();i.setSelectionRange(i.value.length,i.value.length);}},0);});k.append(q);
 return k;
}
function renderBoard(keep){
 $view.replaceChildren();$view.append(renderKpis());
 const board=el('div',null,'board');const ql=BQ.trim().toLowerCase();
 for(const [s,color] of STATUS){const list=JOBS.filter(j=>j.status===s&&(!ql||[j.name,j.business,j.address,j.client_name,j.jurisdiction,j.next_action].some(x=>String(x||'').toLowerCase().includes(ql))));const col=el('div',null,'col'+(closed.has(s)?' closed':''));const h=el('div',null,'colh');const dot=el('span',null,'dot');dot.style.background=color;h.append(dot,el('b',s),el('span',String(list.length),'n'),el('span',closed.has(s)?'▸':'▾','tw'));h.addEventListener('click',()=>{closed.has(s)?closed.delete(s):closed.add(s);localStorage.setItem('awl_jobs_closed',JSON.stringify([...closed]));renderBoard();});col.append(h);
  const cards=el('div',null,'cards');for(const j of list){const c=el('div',null,'jc'+(CUR&&CUR.id===j.id?' sel':''));c.append(el('b',j.name));c.append(el('div',(j.stage_no||1)+'/14 · '+(j.stage_name||'Intake'),'st'));c.append(el('span',j.owner_now,ownerCls(j.owner_now)));const da=daysAgo(j.updated_at);if(da!=null){const ag=el('span',da===0?'today':da+'d',' age'+(da>=7&&j.status!=='Completed'?' stale':''));ag.title='Last change '+fmtDate(String(j.updated_at).slice(0,10));c.append(ag);}if(j.permit_status==='Pending Approval')c.append(el('span','permit pending','pill'));if(j.unread){const u=el('span','✉ '+j.unread,'pill unread');u.title=j.unread+' unread email'+(j.unread>1?'s':'')+' on this job';c.append(u);}if(j.next_action)c.append(el('div',j.next_action,'next'));c.addEventListener('click',()=>openPanel(j.slug));cards.append(c);}
  if(!list.length)cards.append(el('p','—','dim'));col.append(cards);board.append(col);}
 $view.append(board);
}
async function loadBoard(){say('Loading…');try{const d=await api('list');JOBS=d.jobs;renderBoard();$status.hidden=true;}catch(e){say(e.message);}}

/* ---------------- PANEL ---------------- */
let CUR=null;
async function openPanel(slug){$('popen').hidden=false;
 $panel.classList.add('on');$scrim.classList.add('on');$pbody.replaceChildren(el('p','Loading…','hint'));$('popen').href='/jobs.html?job='+encodeURIComponent(slug);
 history.replaceState(null,'','/jobs.html?job='+encodeURIComponent(slug));
 await loadJob(slug);
}
document.addEventListener('dragover',e=>{if($panel.classList.contains('on'))e.preventDefault();});document.addEventListener('drop',e=>{if($panel.classList.contains('on')&&!e.target.closest('.dropzone')){e.preventDefault();const dz=$panel.querySelector('.dropzone');if(dz){dz.dispatchEvent(new DragEvent('drop',{dataTransfer:e.dataTransfer,bubbles:true}));}}});
function closePanel(){closeChat();$panel.classList.remove('on');$scrim.classList.remove('on');CUR=null;if(MS.on){history.replaceState(null,'','/jobs.html?mail=1');mailRefresh();}else{history.replaceState(null,'','/jobs.html');}loadBoard();}
$('pclose').addEventListener('click',closePanel);$scrim.addEventListener('click',closePanel);
async function loadJob(slug){try{const d=await api('get',{slug});CUR=d.job;$pbody.replaceChildren(renderCard(CUR));if(!CH.job||CH.job.id!==CUR.id||!$chat.classList.contains('on'))openChat(CUR,null,null,'free','Ask about '+CUR.name);else CH.job=CUR;const i=JOBS.findIndex(x=>x.id===CUR.id);if(i>=0){JOBS[i]={...JOBS[i],...CUR};renderBoard();}document.title=CUR.name+' | Jobs';}catch(e){$pbody.replaceChildren(el('p',e.message,'hint'));}}
const refresh=()=>CUR?loadJob(CUR.slug):Promise.resolve();

/* ---------------- CARD (Notion order) ---------------- */
function renderCard(j){
 const w=el('div');
 const head=el('div',null,'card');const h=el('div',null,'head');h.append(el('h1',j.name));const pills=el('div',null,'pills');pills.append(el('span',(j.stage_no||1)+'/14 · '+(j.stage_name||'Intake'),'pill'),el('span',j.owner_now,ownerCls(j.owner_now)),el('span',j.status,'pill'),el('span','Permit: '+j.permit_status,'pill'));h.append(pills);head.append(h);
 const nl=el('p',null,'nextline');nl.append(el('b','Next: '),document.createTextNode(j.next_action||'—'));const ns=el('span',null,'nsync');nl.append(ns);head.append(nl);w.append(head);
 call(NOTION,'status',{job_id:j.id}).then(st=>{const ls=st.links||[];if(!ls.length)return;const last=ls.map(l=>l.last_synced_at).filter(Boolean).sort().pop();ns.replaceChildren(document.createTextNode('Notion · '+(st.token?(last?'synced '+fmtDate(last):'not synced yet'):'key missing')+' · '));const a=el('a','sync now');a.href='#';a.addEventListener('click',async e=>{e.preventDefault();a.textContent='syncing…';try{await call(NOTION,'sync',{job_id:j.id});await refresh();}catch(err){a.textContent=err.message;}});ns.append(a);if(!st.token){const k=el('a',' · add key');k.href='#';k.addEventListener('click',e=>{e.preventDefault();openKeys();});ns.append(k);}}).catch(()=>{});
 const mustHost=el('div');mustHost.append(renderMust(j,[]));w.append(mustHost,renderTodo(j),renderFindings(j),renderFiles(j));const mailHost=el('div');w.append(mailHost,renderLog(j),renderStages(j));call(AI,'inbox',{id:j.id}).then(r=>{mailHost.replaceChildren(renderMail(j,r.mail||[]));mustHost.replaceChildren(renderMust(j,r.mail||[]));}).catch(()=>mailHost.replaceChildren(renderMail(j,[])));
 return w;
}
function renderFillOut(j){
 const c=el('div',null,'card');c.append(el('h2','Fill out'));const rows=Array.isArray(j.fill_out)?j.fill_out:[];
 const t=el('table');const th=el('thead');const tr=el('tr');for(const x of ['Categories','Complete','Pending'])tr.append(el('th',x));th.append(tr);t.append(th);const tb=el('tbody');
 const paint=row=>{row.className=row.children[2].textContent.trim()?'y':'';};
 let tmr=null;const autosave=()=>{clearTimeout(tmr);sv.hidden=false;sv.textContent='Saving…';tmr=setTimeout(async()=>{try{await api('save',{id:j.id,fill_out:rows});sv.textContent='Saved ✓';setTimeout(()=>{sv.hidden=true;sv.textContent='Save';},1200);}catch(e){sv.textContent='Save';alert(e.message);}},900);};
 const addRow=r=>{const row=el('tr');row.append(el('td',r.category));for(const k of ['complete','pending']){const td=el('td',r[k]||'');td.contentEditable='true';td.addEventListener('input',()=>{r[k]=td.textContent.trim();paint(row);autosave();});row.append(td);}paint(row);tb.append(row);};
 rows.forEach(addRow);t.append(tb);c.append(t);
 const bar=el('div',null,'row');bar.style.marginTop='8px';const sv=el('button','Save','primary sm');sv.type='button';sv.hidden=true;const add=el('button','+ Row','ghost sm');add.type='button';bar.append(sv,add);c.append(bar);
 sv.addEventListener('click',async()=>{sv.disabled=true;try{await api('save',{id:j.id,fill_out:rows});sv.hidden=true;}catch(e){alert(e.message);}finally{sv.disabled=false;}});
 add.addEventListener('click',()=>{const name=window.prompt('Row name:');if(!name)return;rows.push({category:name,complete:'',pending:''});addRow(rows[rows.length-1]);autosave();});
 return c;
}
function whoOf(w){const s=String(w||'').toLowerCase();if(s.includes('claude')||s.includes('grok'))return 'claude';if(s.includes('chatgpt'))return 'chatgpt';if(s.includes('installer')||s.includes('andy'))return 'installer';if(s.includes('customer'))return 'customer';if(s.includes('kusha'))return 'kusha';return '';}
function renderTodo(j){
 const c=el('div',null,'card');c.append(el('h2','To Do Timeline'));c.append(el('p','Click a line to open it in chat. Answer, let it propose, say yes — it files itself.','hint'));
 const items=Array.isArray(j.todo)?j.todo:[];const ul=el('ul',null,'todo');
 items.forEach((it,i)=>{const li=el('li',null,it.done?'done':'');const box=el('input');box.type='checkbox';box.checked=!!it.done;box.addEventListener('click',e=>{e.stopPropagation();it.done=box.checked;li.className=it.done?'done':'';api('save',{id:j.id,todo:items,...(it.done?{event:'Done: '+it.text.slice(0,120)}:{})}).catch(e=>alert(e.message));});
  const s=el('span',null,'t');if(it.who)s.append(el('b',it.who+': '));s.append(rich(it.text));li.append(box,s);if(it.draft&&it.draft.body){const d=el('span','✉ draft ready — click to send','draft');li.append(d);}const who=whoOf(it.who);if(who)li.append(el('span',who==='kusha'?'you':who,ownerCls(who)));li.addEventListener('click',()=>{if(it.draft&&it.draft.body)openDraft(j,items,i);else taskDialog(j,items,i);});ul.append(li);});
 if(!items.length)ul.append(el('li','Nothing open.','mute'));c.append(ul);
 const row=el('div',null,'row');row.style.marginTop='8px';const who=el('select');for(const o of ['Kusha','Claude','ChatGPT','Installer','Customer',''])who.append(Object.assign(el('option',o||'(no owner)'),{value:o}));who.style.flex='0 0 auto';who.style.width='auto';const text=el('input');text.placeholder='Add a line…';const add=el('button','Add','sm');add.type='button';row.append(who,text,add);c.append(row);
 const go=()=>{const t=text.value.trim();if(!t)return;items.push({who:who.value,text:t,done:false});api('save',{id:j.id,todo:items}).then(refresh).catch(e=>alert(e.message));};add.addEventListener('click',go);text.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();go();}});
 return c;
}

/* ---------------- MUST-HAVES (non-negotiables, from Pat's finished cards) ---------------- */
const MUST=[
 {k:'before',stage:1,who:'Kusha',t:'Before photos of the storefront / sign',detect:(j)=>hasFile(j,'before'),act:{type:'upload',kind:'before'}},
 {k:'measure',stage:1,who:'Kusha',t:'Measurements drawn on the before photo (with frame + face only)',detect:(j)=>hasFile(j,'measure'),act:{type:'measure'}},
 {k:'client',stage:1,who:'Kusha',t:'Customer info — name, phone, email, business, address',detect:(j)=>['client_name','client_phone','client_email','business','address'].every(f=>j[f]&&!/ask|\?/i.test(String(j[f]))),act:{type:'chat',who:'claude',seed:'Intake: list what customer info is still missing on this card (name, phone, email, business name, address, sign type/size) as a numbered list; I will answer and you file it.'}},
 {k:'findings',stage:2,who:'Claude',t:'Code findings — parcel, zoning, sections, allowance, permit path',detect:(j)=>((j.code_findings||{}).bullets||[]).length>=3,act:{type:'chat',who:'claude',seed:'@must:findings'}},
 {k:'county_email',stage:2,who:'Claude',t:'Code-question email to the permit office → reply filed',detect:(j,m)=>ev(j,/(email sent to|replied to|reply received from) [^:]*(permit|zoning|planning|@[^:]*\.gov)/i)||mailHit(m,/permit|zoning|planning|\.gov/i),act:{type:'chat',who:'claude',seed:'@must:county_email'}},
 {k:'pamphlet',stage:3,who:'ChatGPT',t:'Design pamphlet (renders + pricing page)',detect:(j)=>hasFile(j,'pamphlet'),act:{type:'chat',who:'chatgpt',seed:'@must:pamphlet'},extra:{label:'✎ Build design',type:'design'}},
 {k:'installer_price',stage:4,who:'Installer',t:'Installer price received',detect:(j)=>!!j.installer_price,act:{type:'chat',who:'claude',seed:'Intake: installer price. Ask me the numbered questions (installer price, customer price, deposit) and file them.'}},
 {k:'quote_sent',stage:4,who:'Kusha',t:'Pamphlet / quote emailed to the customer',detect:(j,m)=>ev(j,/email sent to [^:]*: .*(quote|proposal|pamphlet|design|estimate)/i)||mailHit(m,/quote|proposal|pamphlet|estimate/i,'out'),act:{type:'chat',who:'claude',seed:'@must:quote_email'}},
 {k:'approved',stage:5,who:'Customer',t:'Customer replied APPROVED (date on card)',detect:(j,m)=>!!j.approval_email_date||mailHit(m,/approved/i,'in'),act:{type:'chat',who:'claude',seed:'Intake: customer approval — ask me for the approval date (or the email it came in) and file approval_email_date + the event.'}},
 {k:'deposit',stage:5,who:'Customer',t:'Deposit paid (50%)',detect:(j)=>!!j.deposit_paid,act:{type:'chat',who:'claude',seed:'Intake: deposit — amount, date received, payment method. Numbered questions, then file deposit_paid, deposit_paid_on, payment_method.'}},
 {k:'landlord',stage:5,who:'Customer',t:'Landlord authorization (signed)',naDefault:(j)=>/owner/i.test(j.client_name||'')||(j.na_items||[]).some(x=>/landlord/i.test(x)),detect:(j)=>hasFile(j,'landlord')||!!j.landlord_ok,act:{type:'chat',who:'claude',seed:'@must:landlord'}},
 {k:'license',stage:5,who:'Customer',t:'Business license / occupational tax certificate from the customer',naWhen:(j)=>j.permit_status==='Not Required',detect:(j)=>hasFile(j,'license'),act:{type:'chat',who:'claude',seed:'@must:license'}},
 {k:'permit_app',stage:6,who:'Claude',t:'Permit application filled + permit package PDF',naWhen:(j)=>j.permit_status==='Not Required',detect:(j)=>hasFile(j,'permit_package'),act:{type:'chat',who:'claude',seed:'@must:permit_package'}},
 {k:'siteplan',stage:6,who:'Kusha',t:'Plat map / site plan (only if the county asks)',naDefault:()=>true,detect:(j)=>hasFile(j,'siteplan'),act:{type:'upload',kind:'siteplan'}},
 {k:'submitted',stage:6,who:'Kusha',t:'Permit submitted — date + permit # — confirmation forwarded to the customer',naWhen:(j)=>j.permit_status==='Not Required',detect:(j)=>!!j.permit_submitted_on,act:{type:'chat',who:'claude',seed:'Intake: permit submission — date submitted, permit #, portal. File permit_submitted_on, permit_no, permit_status = Pending Approval, and draft the short email forwarding the confirmation to the customer.'}},
 {k:'followup',stage:6,who:'Claude',t:'Follow-up to the permit office if no answer in 4 business days',naWhen:(j)=>j.permit_status==='Not Required',detect:(j)=>ev(j,/follow(ed)?[- ]?up/i)||j.permit_status==='Approved',act:{type:'chat',who:'claude',seed:'@must:followup'}},
 {k:'sealed',stage:6,who:'Claude',t:'Sealed / approved permit received → forwarded to the customer',naWhen:(j)=>j.permit_status==='Not Required',detect:(j)=>hasFile(j,'sealed')||j.permit_status==='Approved',act:{type:'upload',kind:'sealed'}},
 {k:'spec',stage:7,who:'ChatGPT',t:'Spec sheet / vector package sent to the installer',detect:(j)=>hasFile(j,'spec')||hasFile(j,'vector'),act:{type:'chat',who:'chatgpt',seed:'@must:spec'}},
 {k:'balance',stage:7,who:'Customer',t:'Balance paid',detect:(j)=>!!j.balance_paid_on,act:{type:'chat',who:'claude',seed:'Intake: balance — date received and method. File balance_paid_on and the event.'}},
 {k:'install',stage:7,who:'Installer',t:'Install date set → installed',detect:(j)=>!!j.installed,act:{type:'chat',who:'claude',seed:'Intake: install — install date, and whether it is done. File install_date / installed and the event.'}},
 {k:'after',stage:7,who:'Kusha',t:'After photos',detect:(j)=>hasFile(j,'after'),act:{type:'upload',kind:'after'}},
];

const money=n=>n==null||n===''?'':'$'+Number(n).toLocaleString('en-US');
const fnames=(j,k,n=3)=>{const f=(j.files||[]).filter(x=>x.kind===k);return f.length?(f.slice(0,n).map(x=>x.name).join(', ')+(f.length>n?' +'+(f.length-n):'')):'';};
const evWhen=(j,re)=>{const e=(j.events||[]).find(x=>re.test(x.text||''));return e?fmtDate(e.at)+' · '+e.text.slice(0,90):'';};
const joinv=(...a)=>a.filter(x=>x&&String(x).trim()).join(' · ');
const MUST_VAL={
 before:j=>fnames(j,'before'),
 measure:j=>{const f=(j.files||[]).filter(x=>x.kind==='measure');const dims=f.flatMap(x=>((x.meta&&x.meta.lines)||[]).filter(l=>l.value).map(l=>(l.label||'')+' '+l.value+'″'));return dims.length?dims.slice(0,4).join(' · '):fnames(j,'measure');},
 client:j=>joinv(j.client_name,j.client_phone,j.client_email,j.business,j.address),
 findings:j=>joinv(j.jurisdiction,j.parcel?'PIN '+j.parcel:'',j.zoning,j.feasibility_verdict?'Verdict: '+j.feasibility_verdict:''),
 county_email:(j,m)=>joinv(j.permit_office,evWhen(j,/(email sent to|replied to|reply received from) [^:]*(permit|zoning|planning|\.gov)/i)),
 pamphlet:j=>fnames(j,'pamphlet'),
 installer_price:j=>money(j.installer_price),
 quote_sent:j=>joinv(money(j.total_cost)?'Customer price '+money(j.total_cost):'',evWhen(j,/email sent to [^:]*: .*(quote|proposal|pamphlet|design|estimate)/i)),
 approved:j=>j.approval_email_date?'Approved '+fmtDate(j.approval_email_date):'',
 deposit:j=>joinv(money(j.deposit_amount),j.deposit_paid?'paid'+(j.deposit_paid_on?' '+fmtDate(j.deposit_paid_on):''):'',j.payment_method),
 landlord:j=>joinv(fnames(j,'landlord'),j.landlord_ok?'landlord OK':''),
 license:j=>fnames(j,'license'),
 permit_app:j=>joinv(fnames(j,'permit_package'),j.permit_portal_url?'portal':''),
 siteplan:j=>fnames(j,'siteplan'),
 submitted:j=>joinv(j.permit_submitted_on?'Submitted '+fmtDate(j.permit_submitted_on):'',j.permit_no?'#'+j.permit_no:'',j.permit_status&&j.permit_status!=='Not Started'?j.permit_status:''),
 followup:j=>evWhen(j,/follow(ed)?[- ]?up/i),
 sealed:j=>joinv(j.permit_approved_on?'Approved '+fmtDate(j.permit_approved_on):'',fnames(j,'sealed')),
 spec:j=>joinv(fnames(j,'spec'),fnames(j,'vector')),
 balance:j=>joinv(j.total_cost&&j.deposit_amount?'Balance '+money(Number(j.total_cost)-Number(j.deposit_amount)):'',j.balance_paid_on?'paid '+fmtDate(j.balance_paid_on):''),
 install:j=>joinv(j.install_date?fmtDate(j.install_date):'',j.installed?'installed':''),
 after:j=>fnames(j,'after'),
};
const MUST_STAGE={1:'Intake',2:'Feasibility',3:'Design',4:'Pricing',5:'Approval · deposit · landlord',6:'Permit',7:'Build · install'};
const hasFile=(j,k)=>(j.files||[]).some(f=>f.kind===k);
const ev=(j,re)=>(j.events||[]).some(e=>re.test(e.text||''));
const mailHit=(m,re,dir)=>(m||[]).some(x=>(!dir||x.direction===dir)&&re.test((x.subject||'')+' '+(x.text_body||'').slice(0,300)));
function mustState(j,item,mail){const o=(j.must||{})[item.k]||{};if(o.na===true)return 'na';if(o.na!==false&&((item.naDefault&&item.naDefault(j))||(item.naWhen&&item.naWhen(j))))return 'na';if(o.done===true)return 'done';if(o.done===false)return 'open';let d=false;try{d=!!item.detect(j,mail);}catch{}return d?'auto':'open';}
function renderMust(j,mail){
 const c=el('div',null,'card must');const states=MUST.map(it=>[it,mustState(j,it,mail)]);const live=states.filter(([,s])=>s!=='na');const done=live.filter(([,s])=>s==='done'||s==='auto').length;
 const h=el('div',null,'head');h.append(el('h2','Must-haves'));h.append(el('span',done+' / '+live.length,'pill'));c.append(h);
 const kp=el('div',null,'kpis');for(const [lab,v] of [['Installer',money(j.installer_price)],['Customer',money(j.total_cost)],['Deposit',money(j.deposit_amount)+(j.deposit_paid?' ✓':'')],['Balance',j.total_cost&&j.deposit_amount?money(Number(j.total_cost)-Number(j.deposit_amount))+(j.balance_paid_on?' ✓':''):''],['Permit',j.permit_status||''],['Install',j.install_date?fmtDate(j.install_date):'']]){const k=el('div',null,'kpi');k.append(el('small',lab),el('b',v||'—'));kp.append(k);}c.append(kp);
 const fo=renderFillOut(j);fo.classList.add('fillin');c.append(fo);
 c.append(el('h3','Checklist'));c.append(el('p','What every finished job on Pat’s board had. ✓ found = seen on this card automatically; click the box to override; “n/a” drops it. Each line opens the tool or chat that produces it.','hint'));
 let stage=0;const ul=el('ul',null,'must');
 for(const [it,st] of states){if(it.stage!==stage){stage=it.stage;ul.append(el('li',stage+' · '+MUST_STAGE[stage],'grp'));}
  const li=el('li',null,st);const box=el('input');box.type='checkbox';box.checked=st==='done'||st==='auto';box.disabled=st==='na';box.title=st==='auto'?'Found on the card (click to untick)':st==='done'?'Ticked by you':'Click when done';
  box.addEventListener('click',async e=>{e.stopPropagation();const m={...(j.must||{})};m[it.k]={...(m[it.k]||{}),done:box.checked};if(box.checked)delete m[it.k].na;j.must=m;try{await api('save',{id:j.id,must:m,...(box.checked&&st!=='auto'?{event:'Done: '+it.t}:{})});}catch(err){alert(err.message);}refresh();});
  const t=el('span',null,'t');t.append(document.createTextNode(it.t));li.append(box,t);let vv='';try{vv=(MUST_VAL[it.k]||(()=>''))(j,mail)||'';}catch{}const v=el('span',vv||'—','v');if(vv)v.title=vv;li.append(v);
  const who=whoOf(it.who);li.append(el('span',who==='kusha'?'you':it.who,ownerCls(who||it.who)));
  if(st==='auto')li.append(el('span','✓ found','chip'));
  const acts=el('span',null,'acts');
  if(st!=='na'&&st!=='done'&&st!=='auto'){const a=el('a',it.act.type==='upload'?'Upload →':it.act.type==='measure'?'Measure →':(it.act.who==='chatgpt'?'ChatGPT →':'Claude →'),'act');a.href='#';if(it.act.seed&&it.act.seed.startsWith('@must:'))a.title='Prompt: '+it.act.seed;a.addEventListener('click',e=>{e.preventDefault();mustAction(j,it,it.act);});acts.append(a);
   if(it.extra){const b=el('a',it.extra.label,'act');b.href='#';b.addEventListener('click',e=>{e.preventDefault();mustAction(j,it,it.extra);});acts.append(b);}}
  const na=el('a',st==='na'?'needed':'n/a','na');na.href='#';na.addEventListener('click',async e=>{e.preventDefault();const m={...(j.must||{})};m[it.k]={...(m[it.k]||{}),na:st!=='na'};j.must=m;try{await api('save',{id:j.id,must:m});}catch(err){alert(err.message);}refresh();});acts.append(na);
  li.append(acts);ul.append(li);}
 c.append(ul);return c;
}
function mustAction(j,it,act){
 const firstBefore=()=>(j.files||[]).find(f=>f.kind==='before'&&/^image\//.test(f.type||''));
 if(act.type==='chat'){CH.provider=act.who||'claude';openChat(j,null,null,'must-'+it.k,it.t,act.seed);return;}
 if(act.type==='measure'){const f=firstBefore();if(!f){alert('Add a before photo first.');return;}openMeasure(j,f);return;}
 if(act.type==='design'){const f=firstBefore();if(!f){alert('Add a before photo first.');return;}openDesign(j,f);return;}
 if(act.type==='upload'){const sel=$panel.querySelector('select[data-kind]');if(sel){sel.value=act.kind;sel.dispatchEvent(new Event('change'));}const dz=$panel.querySelector('.dropzone');if(dz){dz.scrollIntoView({behavior:'smooth',block:'center'});dz.classList.add('flash');setTimeout(()=>dz.classList.remove('flash'),1600);}}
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
 const signKinds=['render','before','measure','zone','after'];const signs=[...new Set(files.filter(f=>signKinds.includes(f.kind)).map(f=>f.sign_no||1))].sort();
 const rm=f=>{const x=el('span','remove','rm');x.addEventListener('click',async()=>{if(!window.confirm('Remove '+f.name+'?'))return;try{await api('file_delete',{file_id:f.id});await refresh();}catch(e){alert(e.message);}});return x;};
 if(signs.length){const g=el('div',null,'cols2');for(const n of signs){const col=el('div');col.append(el('h4','Sign '+n));files.filter(f=>signKinds.includes(f.kind)&&(f.sign_no||1)===n).sort((a,b)=>signKinds.indexOf(a.kind)-signKinds.indexOf(b.kind)).forEach(f=>{if(f.url&&f.type.startsWith('image/')){col.append(imageWrap(f.url,f.name,f.kind==='before'||f.kind==='measure'?[['📐 Measure',()=>openMeasure(j,f),'Mark the lines that need dimensions'],['✎ Build design',()=>openDesign(j,f),'Draw where the signs go; ChatGPT renders them; Claude checks the code']]:null));}const cap=el('div',null,'hint');cap.append(document.createTextNode(kindName(f.kind)+' · '),rm(f));col.append(cap);});g.append(col);}c.append(g);}
 const docs=files.filter(f=>!signKinds.includes(f.kind));
 if(docs.length){c.append(el('h3','Documents'));const g=el('div',null,'docs');for(const f of docs){const d=el('div',null,'file'+(f.type==='application/pdf'?' pdfcard':''));
   if(f.url&&f.type==='application/pdf'){const fr=el('iframe');fr.src=f.url+'#toolbar=0&navpanes=0&view=FitH';fr.loading='lazy';fr.title=f.name;fr.className='pv';d.append(fr);}
   else if(f.url&&/^image\//.test(f.type||'')){const im=el('img');im.src=f.url;im.className='pv';im.loading='lazy';d.append(im);}
   else d.append(el('div',f.type==='application/pdf'?'PDF':'FILE','pdf'));
   const meta=el('div',null,'fmeta');const a=el('a',f.name);if(f.url){a.href=f.url;a.target='_blank';a.rel='noopener noreferrer';}meta.append(a,el('small',kindName(f.kind)));const acts=el('div',null,'facts');if(f.url){const o=el('a','Open','act');o.href=f.url;o.target='_blank';o.rel='noopener noreferrer';acts.append(o);const dl=el('a','⤓','act');dl.href=f.url;dl.download=f.name;dl.title='Download';acts.append(dl);}acts.append(rm(f));meta.append(acts);d.append(meta);g.append(d);}c.append(g);}
 if(!files.length)c.append(el('p','No files yet.','mute'));
 const up=el('div',null,'row');up.style.marginTop='12px';const kind=el('select');kind.dataset.kind='1';kind.style.flex='0 0 auto';kind.style.width='auto';for(const [v,t] of KINDS)kind.append(Object.assign(el('option',t),{value:v}));const sign=el('input');sign.type='number';sign.min='1';sign.max='9';sign.placeholder='Sign #';sign.style.flex='0 0 84px';sign.style.minWidth='0';const pick=el('input');pick.type='file';pick.multiple=true;pick.accept='.png,.jpg,.jpeg,.webp,.gif,.pdf,.zip,.svg';const msg=el('span',null,'hint');up.append(kind,sign,pick,msg);c.append(up);
 let kindTouched=false;kind.addEventListener('change',()=>{kindTouched=true;});
 const guessKind=f=>kindTouched?kind.value:(f.type.startsWith('image/')?'before':f.type==='application/pdf'?'pamphlet':'other');
 const sendAll=async list=>{const filed=[];for(const f of list){msg.textContent='Uploading '+f.name+'…';try{const k=guessKind(f);await uploadFile(j,f,k,sign.value?Number(sign.value):null);filed.push([k,f.name]);}catch(e){msg.textContent=e.message;return;}}await refresh();const hit=filed.find(([k])=>['render','pamphlet','permit_package','sealed','spec','landlord','vector'].includes(k));if(hit)autoFile(j,hit[0],hit[1]);};
 pick.addEventListener('change',async()=>{const list=[...pick.files];pick.value='';await sendAll(list);});
 c.classList.add('dropzone');c.append(el('div','Drag photos or PDFs anywhere on this card to upload — images file as Before photos, PDFs as Pamphlet, unless you pick a type above.','dz'));
 let depth=0;c.addEventListener('dragenter',e=>{e.preventDefault();depth++;c.classList.add('over');});c.addEventListener('dragover',e=>{e.preventDefault();e.dataTransfer.dropEffect='copy';});c.addEventListener('dragleave',()=>{depth=Math.max(0,depth-1);if(!depth)c.classList.remove('over');});
 c.addEventListener('drop',async e=>{e.preventDefault();depth=0;c.classList.remove('over');const list=[...(e.dataTransfer.files||[])].filter(f=>/\.(png|jpe?g|webp|gif|pdf|zip|svg)$/i.test(f.name));if(!list.length){msg.textContent='Drop photos, PDFs, zips or SVGs.';return;}await sendAll(list);});
 return c;
}
async function uploadFile(j,file,kind,sign,opts={}){const s=await api('upload',{id:j.id,kind,name:file.name});const put=await fetch(s.put,{method:'PUT',body:file,headers:{'Content-Type':s.type,'x-upsert':'false'}});if(!put.ok)throw Error('Upload failed ('+put.status+')');await api('upload_done',{id:j.id,path:s.path,kind,name:file.name,size:file.size,sign_no:sign||null,event:opts.event});return s.path;}


/* ---------------- KEYS (Anthropic · OpenAI · Notion) ---------------- */
async function openKeys(){
 const m=el('div',null,'keysm');const box=el('div',null,'box');m.append(box);box.append(el('h3','Keys'));box.append(el('p','Stored server-side, never shown again. Paste once.','hint'));
 let have={};try{const r=await api('ai_keys',{});have=r.keys||{};}catch{}
 let nst={};try{nst=await call(NOTION,'status',{});}catch{}
 const rows=[['Anthropic (Claude)','anthropic_api_key','sk-ant-…',have.anthropic_api_key||''],['OpenAI (ChatGPT)','openai_api_key','sk-…',have.openai_api_key||''],['Notion integration','notion_token','ntn_… — Settings → Connections → Develop or manage integrations → New (internal, read-only); then share the Sign Projects board with it',nst.token?'saved':'']];
 for(const [lab,key,ph,cur] of rows){const r=el('div',null,'krow');r.append(el('label',lab));const inp=el('input');inp.type='password';inp.autocomplete='off';inp.placeholder=cur?'saved '+cur+' — paste to replace':ph;inp.title=ph;const b=el('button','Save','sm');b.type='button';r.append(inp,b);box.append(r);b.addEventListener('click',async()=>{const v=inp.value.trim();if(!v)return;b.disabled=true;try{if(key==='notion_token')await call(NOTION,'set_token',{value:v});else await api('set_ai_key',{key_name:key,value:v});b.textContent='Saved';inp.value='';inp.placeholder='saved';}catch(e){b.textContent='Save';alert(e.message);}finally{b.disabled=false;}});}
 const close=el('button','Close','ghost');close.type='button';close.style.marginTop='10px';close.addEventListener('click',()=>m.remove());box.append(close);m.addEventListener('click',e=>{if(e.target===m)m.remove();});document.body.append(m);
}
document.getElementById('keysbtn')?.addEventListener('click',e=>{e.preventDefault();openKeys();});
/* ---------------- NOTION SYNC (one-way: Pat's board → this job) ---------------- */
function renderNotion(j){
 const c=el('div',null,'card');c.append(el('h2','Notion'));const body=el('div');c.append(body);
 const paint=async()=>{body.replaceChildren(el('p','Checking…','hint'));let st;try{st=await call(NOTION,'status',{job_id:j.id});}catch(e){body.replaceChildren(el('p',e.message,'hint'));return;}body.replaceChildren();
  body.append(el('p','One-way: whatever Pat adds to the linked cards (files, details, notes) lands here and gets sorted. The site always wins — Notion only fills blanks. Runs every 15 minutes; Sync now forces it.','hint'));
  if(!st.token){const box=el('div',null,'cprop');box.append(el('h4','Paste the Notion integration secret'),el('div','Notion → Settings → Connections → Develop or manage integrations → New (internal, read-only) → copy the secret, then share the Sign Projects board with it. Stored server-side, never shown again.','hint'));const row=el('div',null,'row');const inp=el('input');inp.type='password';inp.placeholder='ntn_… or secret_…';inp.autocomplete='off';inp.style.flex='1';const sv=el('button','Save','primary sm');sv.type='button';const m=el('span',null,'hint');row.append(inp,sv,m);box.append(row);sv.addEventListener('click',async()=>{sv.disabled=true;try{const r=await call(NOTION,'set_token',{value:inp.value});m.textContent='Saved '+r.tail;inp.value='';setTimeout(paint,600);}catch(e){m.textContent=e.message;}finally{sv.disabled=false;}});body.append(box);}
  const ul=el('ul',null,'log');for(const l of st.links||[]){const li=el('li');const a=el('a',l.label||l.page_id);a.href=l.url;a.target='_blank';a.rel='noopener noreferrer';li.append(a);let res='';try{const r=JSON.parse(l.last_result||'null');if(r)res=' · '+r.files+' file'+(r.files===1?'':'s')+', '+r.fields+' field'+(r.fields===1?'':'s')+', '+r.events+' note'+(r.events===1?'':'s');}catch{res=l.last_result?' · '+l.last_result:'';}li.append(el('span',(l.last_synced_at?' synced '+fmtDate(l.last_synced_at):' never synced')+res,'hint'));const x=el('span','unlink','rm');x.style.cursor='pointer';x.addEventListener('click',async()=>{if(!window.confirm('Stop syncing this card?'))return;await call(NOTION,'unlink',{job_id:j.id,page:l.page_id});paint();});li.append(' ',x);ul.append(li);}
  if(!(st.links||[]).length)ul.append(el('li','No Notion card linked.','mute'));body.append(ul);
  const row=el('div',null,'row');row.style.marginTop='8px';const inp=el('input');inp.placeholder='Paste a Notion card URL to link it…';const lk=el('button','Link','sm');lk.type='button';const sy=el('button','Sync now','primary sm');sy.type='button';const m=el('span',null,'hint');row.append(inp,lk,sy,m);body.append(row);
  lk.addEventListener('click',async()=>{const v=inp.value.trim();if(!v)return;lk.disabled=true;try{await call(NOTION,'link',{job_id:j.id,page:v});inp.value='';paint();}catch(e){m.textContent=e.message;}finally{lk.disabled=false;}});
  sy.addEventListener('click',async()=>{sy.disabled=true;m.textContent='Syncing… (files are read and sorted; can take a minute)';try{const r=await call(NOTION,'sync',{job_id:j.id});const tot=(r.results||[]).reduce((a,x)=>({f:a.f+(x.files||0),d:a.d+(x.fields||0),e:a.e+(x.events||0),err:a.err+(x.error?1:0)}),{f:0,d:0,e:0,err:0});m.textContent=tot.err?('Error: '+(r.results.find(x=>x.error)||{}).error):('Done — '+tot.f+' files, '+tot.d+' fields, '+tot.e+' notes');await refresh();}catch(e){m.textContent=e.message;sy.disabled=false;}});
 };
 paint();return c;
}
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


/* ---------------- IMAGE TOOLS (hover: copy / open / download / measure) ---------------- */
async function fetchBlob(url){const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw Error('Could not load image');return r.blob();}
async function copyImage(url){const b=await fetchBlob(url);let png=b;if(b.type!=='image/png'){const bmp=await createImageBitmap(b);const c=document.createElement('canvas');c.width=bmp.width;c.height=bmp.height;c.getContext('2d').drawImage(bmp,0,0);png=await new Promise(res=>c.toBlob(res,'image/png'));}await navigator.clipboard.write([new ClipboardItem({'image/png':png})]);}
async function downloadUrl(url,name){const b=await fetchBlob(url);const u=URL.createObjectURL(b);const a=document.createElement('a');a.href=u;a.download=name||'image';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),4000);}
function imageWrap(url,name,extra){
 const w=el('div',null,'imgw');const img=el('img');img.src=url;img.alt=name||'';img.loading='lazy';w.append(img);
 const t=el('div',null,'it');const mk=(label,fn,title)=>{const b=el('button',label);b.type='button';b.title=title||label;b.addEventListener('click',async e=>{e.preventDefault();e.stopPropagation();const old=b.textContent;try{b.textContent='…';await fn();b.textContent='✓';}catch(err){b.textContent='✕';console.warn(err);}setTimeout(()=>b.textContent=old,1200);});t.append(b);return b;};
 mk('Copy',()=>copyImage(url),'Copy full-resolution image to clipboard');mk('Open',()=>window.open(url,'_blank','noopener'),'Open original full size');mk('⤓',()=>downloadUrl(url,name),'Download original');
 if(extra)for(const [label,fn,title] of extra)mk(label,fn,title);
 w.append(t);return w;
}

/* ---------------- AI CHAT (side drawer) ---------------- */
const $chat=$('chat'), $cmsgs=$('cmsgs'), $cprop=$('cprop'), $cinput=$('cinput'), $ctitle=$('ctitle');
let CH={job:null,thread:null,items:null,index:null,key:null,provider:localStorage.getItem('awl_ai_provider')||'claude',proposal:null,replyTo:null,blank:null};
const aiTarget=()=>({id:CH.job?CH.job.id:undefined,thread_key:CH.thread||undefined});
function closeChat(){if(CP.open)$cw.classList.remove('shift');if(typeof setSelMode==='function')setSelMode(false);CH.sel=[];if(typeof renderSel==='function')renderSel();$chat.classList.remove('on');$chat.classList.remove('min');if(typeof $cfab!=='undefined')$cfab.hidden=true;$panel.classList.remove('with-chat');document.querySelector('main').classList.remove('with-chat');CH.job=null;CH.thread=null;}
$('cclose').addEventListener('click',()=>{if(narrow()&&CH.job){minChat();return;}closeChat();});
$('pclaude').addEventListener('click',()=>setProvider('claude'));$('pgpt').addEventListener('click',()=>setProvider('chatgpt'));
$('creset').addEventListener('click',()=>{if(!CH.job&&!CH.thread)return;if(!window.confirm('Start this chat over?'))return;chatSend('',true);});
function setProvider(p){CH.provider=p;localStorage.setItem('awl_ai_provider',p);$('pclaude').setAttribute('aria-pressed',String(p==='claude'));$('pgpt').setAttribute('aria-pressed',String(p==='chatgpt'));if(CH.job||CH.thread)chatLoad();}
function addMsg(role,text,who,imageUrls){const d=el('div',null,'msg '+(role==='user'?'me':role==='assistant'?'ai':'sys'));if(role==='assistant')d.append(el('span',who||(CH.provider==='chatgpt'?'ChatGPT':'Claude'),'who'));d.append(document.createTextNode(text));if(imageUrls&&imageUrls.length){const a=el('div',null,'att');for(const u of imageUrls)if(u)a.append(imageWrap(u,'photo'));d.append(a);}$cmsgs.append(d);$cmsgs.scrollTop=$cmsgs.scrollHeight;return d;}
const $cpend=$('cpend');CH.pending=[];
/* ---------------- SELECT: pick parts of the job card to talk about ---------------- */
CH.sel=[];let SELMODE=false;const $csels=el('div',null,'csels');$cpend.before($csels);
const $cselbtn=el('button','⌖ Select','ghost sm');$cselbtn.type='button';$cselbtn.id='csel';$cselbtn.title='Click parts of the job card to ask about them or change them';$('creset').before($cselbtn);
function renderSel(){$csels.replaceChildren();if(!CH.sel.length){$csels.hidden=true;return;}$csels.hidden=false;for(const [i,x] of CH.sel.entries()){const c=el('span',null,'chip');c.append(document.createTextNode(x.type+' › '+x.label));if(x.file&&['render','pamphlet','measure'].includes(x.file.kind)){const r=el('a','↻','rg');r.href='#';r.title='Regenerate — re-run the tool that made it';r.addEventListener('click',e=>{e.preventDefault();regenFile(x.file);});c.append(r);}const xbtn=el('a','✕','x');xbtn.href='#';xbtn.addEventListener('click',e=>{e.preventDefault();CH.sel.splice(i,1);renderSel();});c.append(xbtn);$csels.append(c);}}
function setSelMode(on){SELMODE=on;$panel.classList.toggle('selmode',on);$cselbtn.setAttribute('aria-pressed',on?'true':'false');$cselbtn.textContent=on?'⌖ Selecting… (Esc to stop)':'⌖ Select';}
$cselbtn.addEventListener('click',()=>setSelMode(!SELMODE));document.addEventListener('keydown',e=>{if(e.key==='Escape'&&SELMODE)setSelMode(false);});
const SELECTABLE=[['.card.must ul.must li:not(.grp)','Checklist',n=>[(n.querySelector('.t')||n).textContent.trim(),(n.querySelector('.v')||{textContent:''}).textContent.trim()]],['.card.must .fillin tbody tr','Fill-out',n=>{const td=n.children;return [td[0].textContent.trim(),'complete: '+(td[1]?.textContent.trim()||'—')+' | pending: '+(td[2]?.textContent.trim()||'—')];}],['.card.must .kpi','Summary',n=>[n.querySelector('small').textContent.trim(),n.querySelector('b').textContent.trim()]],['.docs .file','File',n=>[(n.querySelector('.fmeta a')||n.querySelector('a')).textContent.trim(),'']],['.imgw','Photo',n=>[n.querySelector('img')?.alt||'photo','']],['ul.todo li','To-Do',n=>[n.textContent.trim().slice(0,120),'']],['ul.log li','Log',n=>[n.textContent.trim().slice(0,160),'']],['.stage','Stage',n=>[n.textContent.trim().slice(0,80),'']],['.card li','Finding',n=>[n.textContent.trim().slice(0,80),n.textContent.trim().slice(0,600)]],['.card tr','Row',n=>[n.textContent.trim().slice(0,80),n.textContent.trim().slice(0,400)]],['.nextline','Next action',n=>[n.textContent.trim().slice(0,120),'']],['.card h2','Section',n=>[n.textContent.trim(),'']]];
function selTarget(elm){for(const [q,type,fn] of SELECTABLE){const n=elm.closest(q);if(n&&$panel.contains(n)){const [label,text]=fn(n);let file=null;if(type==='File'||type==='Photo'){const nm=label;file=(CUR?.files||[]).find(f=>f.name===nm)||null;if(file)file={id:file.id,kind:file.kind,name:file.name};}return {node:n,type,label:label.slice(0,120),text:(text||'').slice(0,600),file};}}return null;}
let hov=null;$panel.addEventListener('mousemove',e=>{if(!SELMODE)return;const t=selTarget(e.target);if(hov&&hov!==t?.node)hov.classList.remove('sel-hover');hov=t?t.node:null;if(hov)hov.classList.add('sel-hover');});
$panel.addEventListener('click',e=>{if(!SELMODE)return;const t=selTarget(e.target);if(!t)return;e.preventDefault();e.stopPropagation();if(!CH.sel.some(x=>x.type===t.type&&x.label===t.label))CH.sel.push({type:t.type,label:t.label,text:t.text,file:t.file});renderSel();$cinput.focus();},true);
async function regenFile(f){const j=CUR;if(!j)return;const before=(j.files||[]).find(x=>x.kind==='before'&&/^image\//.test(x.type||''))||(j.files||[]).find(x=>x.kind==='measure'&&/^image\//.test(x.type||''));
 if(f.kind==='pamphlet'){const r=(j.files||[]).find(x=>x.kind==='render');const boxes=(r&&r.meta&&r.meta.boxes)||[];if(!boxes.length){alert('No design boxes on file yet — open Build design on the before photo first.');if(before)openDesign(j,before);return;}const signs=boxes.map(b=>({n:b.n,title:b.prompt||j.sign_kind||'Sign',w_in:b.w_in,h_in:b.h_in,price:null}));try{const out=await call(DESIGN,'pamphlet',{id:j.id,signs});await refresh();autoFile(j,'pamphlet',out.name);}catch(e){alert(e.message);}return;}
 if(f.kind==='render'){if(!before){alert('No before photo to render on.');return;}openDesign(j,before);return;}
 if(f.kind==='measure'){if(!before){alert('No before photo to measure.');return;}openMeasure(j,before);return;}}

function renderPending(){$cpend.replaceChildren();for(const p of CH.pending){const d=el('div',null,'p');const img=el('img');img.src=p.local;d.append(img);const x=el('span','✕','x');x.addEventListener('click',()=>{CH.pending=CH.pending.filter(q=>q!==p);renderPending();});d.append(x);$cpend.append(d);}}
async function attachImages(files){
 if(CP.open){await addComposeFiles(files);const n=[...(files||[])].length;if(n)addMsg('system',n+' file'+(n>1?'s':'')+' attached to the email'+(CP.job?' and filed on the job':'')+'.');return;}
 const list=[...files].filter(f=>f&&f.type&&f.type.startsWith('image/'));if(!list.length){addMsg('system','Drop photos here to show them to the AI, or open an email (Compose / Reply) and drop files there to attach them.');return;}
 if(!CH.job){addMsg('system','Open a job (not just a mail thread) to attach photos — they file on the card. To attach files to an email, use Compose and drop them in the email window.');return;}
 for(const f of list){const named=f.name&&f.name!=='image.png'?f:new File([f],'pasted-'+new Date().toISOString().replace(/[:.]/g,'-')+'.'+(f.type.split('/')[1]||'png'),{type:f.type});const w=addMsg('system','Uploading '+named.name+'…');try{const path=await uploadFile(CH.job,named,'before',null,{event:'Before photo added from chat: '+named.name});CH.pending.push({path,local:URL.createObjectURL(named),name:named.name});w.remove();renderPending();}catch(e){w.textContent=e.message;}}
}
$chat.addEventListener('paste',e=>{const items=[...(e.clipboardData?.items||[])].filter(i=>i.kind==='file'&&i.type.startsWith('image/'));if(!items.length)return;e.preventDefault();attachImages(items.map(i=>i.getAsFile()));});
let cdepth=0;$chat.addEventListener('dragenter',e=>{e.preventDefault();cdepth++;$chat.classList.add('over');});$chat.addEventListener('dragover',e=>{e.preventDefault();});$chat.addEventListener('dragleave',()=>{cdepth=Math.max(0,cdepth-1);if(!cdepth)$chat.classList.remove('over');});$chat.addEventListener('drop',e=>{e.preventDefault();e.stopPropagation();cdepth=0;$chat.classList.remove('over');attachImages(e.dataTransfer.files);});
function openDraft(j,items,i){const it=items[i];const d=it.draft||{};CH.replyTo=null;CH.draftProp={summary:'Sends from patrick@atlantawholesaleled.com; the line gets ticked and the send is logged.',email:{to:d.to||'',subject:d.subject||'',body:d.body||''},todo_done:[i],event:d.event||('Email sent: '+(d.subject||it.text).slice(0,120))};openChat(j,items,i,'todo-'+i,'Email · '+it.text.slice(0,60));}
const narrow=()=>window.matchMedia('(max-width:900px)').matches;const $cfab=el('button','✦ Ask AI','cfab');$cfab.type='button';$cfab.hidden=true;document.body.append($cfab);$cfab.addEventListener('click',()=>{$chat.classList.remove('min');$cfab.hidden=true;$cinput.focus();});
function minChat(){$chat.classList.add('min');$cfab.hidden=false;}

/* ---------------- COMPOSE: Gmail-style email window with attachments ---------------- */
const SIG='Patrick Patel\nAtlanta Wholesale LED\n(678) 462-8061\npatrick@atlantawholesaleled.com';
const CP={open:false,atts:[],replyTo:null,job:null,threadKey:null,after:null,els:null};
const $cw=el('div',null,'compose');$cw.hidden=true;document.body.append($cw);
const fmtSize=n=>n>1048576?(n/1048576).toFixed(1)+' MB':n>1024?Math.round(n/1024)+' KB':n+' B';
function guessKind(f){const n=(f.name||'').toLowerCase();const img=/^image\//.test(f.type||'')||/\.(png|jpe?g|webp|gif|heic)$/.test(n);const pdf=/\.pdf$/.test(n)||f.type==='application/pdf';
 if(/\.(svg|ai|eps)$/.test(n))return 'vector';if(/sealed|approved[_ -]?permit/.test(n))return 'sealed';if(/permit/.test(n))return 'permit_package';if(/licen[sc]e|occupational|tax[_ -]?cert/.test(n))return 'license';if(/landlord|authori[sz]ation|owner[_ -]?letter/.test(n))return 'landlord';if(/spec/.test(n))return 'spec';if(/plat|site[_ -]?plan|survey/.test(n)&&pdf)return 'siteplan';
 if(pdf&&/pamphlet|proposal|design|render|quote|estimate/.test(n))return 'pamphlet';if(img&&/render|mockup|mock-up|concept|design/.test(n))return 'render';if(img&&/after|installed|final/.test(n))return 'after';if(img&&/measure|tape|dimension|_\d+x\d+/.test(n))return 'measure';if(img)return 'before';return 'other';}
function openCompose(o={}){
 CP.open=true;CP.atts=[];CP.replyTo=o.replyTo||null;CP.job=o.job||null;CP.threadKey=o.threadKey||null;CP.after=o.after||null;
 $cw.replaceChildren();$cw.hidden=false;$cw.classList.toggle('shift',$chat.classList.contains('on')&&!$chat.classList.contains('min'));
 const head=el('div',null,'ch');head.append(el('b',o.title||(CP.replyTo?CP.replyTo.subject||'Reply':'New message')));
 const ai=el('button','✦ Draft with Claude','ghost sm');ai.type='button';ai.title='Open the AI beside this window; its draft fills the fields';
 const mn=el('button','–','ghost sm');mn.type='button';mn.title='Minimize';const x=el('button','✕','ghost sm');x.type='button';x.title='Close (keeps nothing)';
 const hb=el('div',null,'hb');hb.append(ai,mn,x);head.append(hb);$cw.append(head);
 const body=el('div',null,'cb');
 const line=(lab,val,ph)=>{const l=el('label');l.append(el('span',lab));const i=el('input');i.value=val||'';i.placeholder=ph||'';l.append(i);return [l,i];};
 const [lTo,to]=line('To',o.to,'name@example.com, another@…');const ccbtn=el('a','Cc / Bcc','cclink');ccbtn.href='#';lTo.append(ccbtn);
 const [lCc,cc]=line('Cc',o.cc,'');const [lBcc,bcc]=line('Bcc',o.bcc,'');lCc.hidden=!o.cc;lBcc.hidden=!o.bcc;ccbtn.addEventListener('click',e=>{e.preventDefault();lCc.hidden=false;lBcc.hidden=false;ccbtn.remove();cc.focus();});
 const [lSub,sub]=line('Subject',o.subject,'');
 const ta=el('textarea');ta.value=o.body!=null&&o.body!==''?o.body:(o.noSig?'':'\n\n'+SIG);ta.placeholder='Write here, or ✦ Draft with Claude…';if(!o.body&&!o.noSig)setTimeout(()=>{ta.focus();ta.setSelectionRange(0,0);},50);
 const atts=el('div',null,'atts');const from=el('div','From: Atlanta Wholesale LED <patrick@atlantawholesaleled.com>'+(CP.job?' · filed on '+(CP.job.name||'this job'):''),'hint');
 body.append(from,lTo,lCc,lBcc,lSub,ta,atts);$cw.append(body);
 const foot=el('div',null,'cf');const send=el('button','Send','primary');send.type='button';const clip=el('button','📎 Attach','ghost');clip.type='button';const fi=el('input');fi.type='file';fi.multiple=true;fi.hidden=true;fi.accept='.png,.jpg,.jpeg,.webp,.gif,.heic,.pdf,.zip,.svg';
 const fromJob=el('button','Attach from job','ghost');fromJob.type='button';fromJob.hidden=!CP.job;const msg=el('span',null,'hint');const trash=el('button','🗑','ghost sm');trash.type='button';trash.title='Discard';trash.style.marginLeft='auto';
 foot.append(send,clip,fromJob,fi,msg,trash);$cw.append(foot);
 CP.els={to,cc,bcc,sub,ta,atts,msg,send};renderAtts();
 clip.addEventListener('click',()=>fi.click());fi.addEventListener('change',()=>{addComposeFiles(fi.files);fi.value='';});
 fromJob.addEventListener('click',()=>pickJobFiles());
 ai.addEventListener('click',()=>{const j=CP.job;const key=CP.replyTo&&CP.replyTo.id?'reply-'+CP.replyTo.id:'compose-'+Date.now().toString(36);CH.replyTo=CP.replyTo?{id:CP.replyTo.id,to:to.value,subject:sub.value,cc:cc.value}:null;const have=[to.value&&'to '+to.value,sub.value&&'subject "'+sub.value+'"'].filter(Boolean).join(', ');openChat(j,null,null,key,'Draft: '+(sub.value||'new email'),'Draft this email for Patrick'+(have?' ('+have+')':'')+'. Ask me what it should say if the card and thread do not tell you; put the result in the proposal email.',CP.threadKey);$cw.classList.add('shift');});
 mn.addEventListener('click',()=>{$cw.classList.toggle('min');mn.textContent=$cw.classList.contains('min')?'▢':'–';});
 x.addEventListener('click',()=>closeCompose());trash.addEventListener('click',()=>{if(CP.atts.length||ta.value.replace(SIG,'').trim()){if(!confirm('Discard this email?'))return;}closeCompose();});
 send.addEventListener('click',async()=>{const tos=to.value.trim();if(!tos){msg.textContent='Add a recipient.';to.focus();return;}if(!sub.value.trim()&&!confirm('Send without a subject?'))return;send.disabled=true;msg.textContent='Sending…';
  try{const r=await mailApi('send',{to:tos,cc:cc.value.trim(),bcc:bcc.value.trim(),subject:sub.value.trim(),body:ta.value,in_reply_to:CP.replyTo&&CP.replyTo.id||undefined,job_id:CP.job?CP.job.id:undefined,attachments:CP.atts.map(a=>({path:a.path,name:a.name}))});
   if(CP.after){const rest={...CP.after};delete rest.email;if(Object.keys(rest.fields||{}).length||rest.event||rest.todo_done||rest.todo_add||rest.stages||rest.create_job||rest.link_job){try{await call(AI,'apply',{...(CP.job?{id:CP.job.id}:{}),...(CP.threadKey?{thread_key:CP.threadKey}:{}),proposal:{...rest,event:rest.event||''},provider:CH.provider});}catch(e){console.warn(e);}}}
   msg.textContent='Sent ✓';if($chat.classList.contains('on'))addMsg('system','Sent to '+tos+(CP.atts.length?' with '+CP.atts.length+' attachment'+(CP.atts.length>1?'s':''):'')+'.');
   if(CP.job&&CUR&&CUR.id===CP.job.id)await refresh();if(MS.on)await mailRefresh();setTimeout(closeCompose,600);
  }catch(e){msg.textContent=e.message;send.disabled=false;}});
 let depth=0;$cw.addEventListener('dragenter',e=>{e.preventDefault();depth++;$cw.classList.add('over');});$cw.addEventListener('dragover',e=>{e.preventDefault();e.dataTransfer.dropEffect='copy';});$cw.addEventListener('dragleave',()=>{depth=Math.max(0,depth-1);if(!depth)$cw.classList.remove('over');});$cw.addEventListener('drop',e=>{e.preventDefault();e.stopPropagation();depth=0;$cw.classList.remove('over');addComposeFiles(e.dataTransfer.files);});
 $cw.addEventListener('paste',e=>{const items=[...(e.clipboardData?.items||[])].filter(i=>i.kind==='file');if(!items.length)return;e.preventDefault();addComposeFiles(items.map(i=>i.getAsFile()));});
 if(o.focusTo)setTimeout(()=>to.focus(),50);
}
function closeCompose(){CP.open=false;CP.atts=[];CP.after=null;$cw.hidden=true;$cw.classList.remove('min','shift');}
function renderAtts(){if(!CP.els)return;const a=CP.els.atts;a.replaceChildren();for(const f of CP.atts){const c=el('span',null,'chip');c.append(el('b',f.name));c.append(el('small',' '+(f.size?fmtSize(f.size):'')+(f.kind?' · '+f.kind.replace('_',' '):'')));const x=el('a','✕','x');x.href='#';x.addEventListener('click',e=>{e.preventDefault();CP.atts=CP.atts.filter(q=>q!==f);renderAtts();});c.append(x);a.append(c);}const tot=CP.atts.reduce((n,f)=>n+(f.size||0),0);if(tot>25*1048576){CP.els.msg.textContent='Attachments over 25 MB — remove one.';CP.els.send.disabled=true;}else{CP.els.send.disabled=false;if(/25 MB/.test(CP.els.msg.textContent))CP.els.msg.textContent='';}}
async function addComposeFiles(files){
 const list=[...(files||[])].filter(f=>f&&/\.(png|jpe?g|webp|gif|heic|pdf|zip|svg)$/i.test(f.name));if(!list.length){if(CP.els)CP.els.msg.textContent='Photos, PDFs, SVG or ZIP only.';return;}
 for(const f of list){if(CP.els)CP.els.msg.textContent='Uploading '+f.name+'…';try{let path,kind=null;
   if(CP.job){kind=guessKind(f);path=await uploadFile(CP.job,f,kind,null,{event:'Attached to an email and filed as '+kind.replace('_',' ')+': '+f.name});}
   else{const s=await mailApi('upload',{name:f.name});const put=await fetch(s.put,{method:'PUT',body:f,headers:{'Content-Type':s.type,'x-upsert':'false'}});if(!put.ok)throw Error('Upload failed ('+put.status+')');path=s.path;}
   CP.atts.push({path,name:f.name,size:f.size,kind});renderAtts();if(CP.els)CP.els.msg.textContent='';}catch(e){if(CP.els)CP.els.msg.textContent=e.message;}}
 if(CP.job&&CUR&&CUR.id===CP.job.id)refresh().catch(()=>{});
}
async function pickJobFiles(){
 if(!CP.job)return;let files=(CUR&&CUR.id===CP.job.id&&CUR.files)||null;if(!files){try{const d=await api('get',{id:CP.job.id});files=d.job.files||[];}catch(e){CP.els.msg.textContent=e.message;return;}}
 if(!files.length){CP.els.msg.textContent='No files on this job yet.';return;}
 const pick=el('div',null,'pick');pick.append(el('div','Attach from '+(CP.job.name||'job'),'hint'));
 const order=['pamphlet','render','spec','permit_package','sealed','landlord','license','siteplan','vector','measure','before','after','zone','other'];
 for(const k of order){const fs=files.filter(f=>f.kind===k);if(!fs.length)continue;pick.append(el('div',kindLabel(k),'grp'));for(const f of fs){const l=el('label');const cb=el('input');cb.type='checkbox';cb.checked=CP.atts.some(a=>a.path===f.path);cb.addEventListener('change',()=>{if(cb.checked){if(!CP.atts.some(a=>a.path===f.path))CP.atts.push({path:f.path,name:f.name,size:f.size,kind:f.kind});}else CP.atts=CP.atts.filter(a=>a.path!==f.path);renderAtts();});l.append(cb,document.createTextNode(' '+f.name+(f.size?' · '+fmtSize(f.size):'')));pick.append(l);}}
 const done=el('button','Done','primary sm');done.type='button';done.addEventListener('click',()=>pick.remove());pick.append(done);
 const old=$cw.querySelector('.pick');if(old)old.remove();$cw.querySelector('.cb').append(pick);
}
function kindLabel(k){return ({before:'Before photos',measure:'Measurement photos',render:'Renders',zone:'Zone markups',pamphlet:'Pamphlet',permit_package:'Permit package',landlord:'Landlord letter',sealed:'Sealed permit',spec:'Spec sheet',vector:'Vector package',license:'Business license',siteplan:'Site plan',after:'After photos',other:'Files'})[k]||'Files';}
function openChat(j,items,index,key,title,seed,thread){
 CH={...CH,job:j,thread:thread||null,items,index,key,proposal:null,pending:[]};renderPending();$ctitle.textContent=title;
 $chat.classList.add('on');if(narrow()&&key==='free')minChat();else{$chat.classList.remove('min');$cfab.hidden=true;}if(j)$panel.classList.add('with-chat');document.querySelector('main').classList.add('with-chat');$cprop.hidden=true;$cmsgs.replaceChildren();
 CH.seed=seed||'';setProvider(CH.provider);
}
async function chatLoad(seed){
 if(seed==null)seed=CH.seed||'';
 if(CH.draftProp){const p=CH.draftProp;CH.draftProp=null;$cmsgs.replaceChildren(addMsg('system','Draft ready. Edit anything below, then Send — it goes out from patrick@atlantawholesaleled.com. Or tell me what to change.'));showProposal(p);return;}
 if(CH.blank){$cmsgs.replaceChildren(addMsg('system','New email — fill it in below, or tell me what to write and I\u2019ll draft it.'));showProposal({summary:'Blank email',email:{to:CH.blank.to||'',subject:CH.blank.subject||'',body:CH.blank.body||''}});CH.blank=null;return;}
 $cmsgs.replaceChildren(addMsg('system','Loading…'));$cprop.hidden=true;
 try{const r=await ai({...aiTarget(),task_index:CH.index,task_key:CH.key,provider:CH.provider,text:'',peek:!!seed});
  if(seed){CH.seed='';if(r.messages&&r.messages.length&&!CH.thread){renderMsgs(r.messages,r.provider==='chatgpt'?'ChatGPT':'Claude');return;}$cmsgs.replaceChildren();await chatSend(seed,false,true);return;}
  if(r.messages&&r.messages.length){renderMsgs(r.messages,r.provider==='chatgpt'?'ChatGPT':'Claude');}
  else if(CH.key==='free'){$cmsgs.replaceChildren(addMsg('system','Ask anything about this job. Use ⌖ Select to click parts of the card (a Fill-out row, a checklist line, a file, a finding) and your question or change applies to them. Changes come back as a proposal you approve.'));}
  else{$cmsgs.replaceChildren();await chatSend(seed||'',false);}
 }catch(e){$cmsgs.replaceChildren(addMsg('system',e.message));if(/API key/i.test(e.message))$cmsgs.append(keyBox());}
}
function renderMsgs(list,who){
 $cmsgs.replaceChildren();let last=null;
 for(const m of list){if(m.role==='user'&&/^(Do this task now|Let's do this line|A [a-z ]+ was just added to this job|@must:|FEASIBILITY STUDY —|COUNTY CODE-QUESTION EMAIL|DESIGN PAMPHLET —|QUOTE EMAIL to|LANDLORD AUTHORIZATION\.|BUSINESS LICENSE REQUEST|PERMIT PACKAGE\.|PERMIT FOLLOW-UP\.|SPEC SHEET for)/.test(m.content))continue;let text=m.content;if(m.role==='user'&&/^SELECTED \(what I am talking about\):/.test(text)){const q=text.split(/\n\nQUESTION: /)[1]||'';const n=(text.match(/^\d+\. /gm)||[]).length;text='['+n+' selected] '+q;}const pm=text.match(/<<<PROPOSAL\s*([\s\S]*?)\s*PROPOSAL>>>/);if(pm){text=text.replace(pm[0],'').trim();try{last=JSON.parse(pm[1]);}catch{last=null;}}if(text||(m.image_urls&&m.image_urls.length))addMsg(m.role,text,who,m.image_urls);}
 if(last)showProposal(last);else $cprop.hidden=true;
}
async function chatSend(text,reset,quiet){
 const t=text!=null?text:$cinput.value.trim();const imgs=CH.pending.map(p=>p.path);const locals=CH.pending.map(p=>p.local);if(!reset&&!t&&!imgs.length&&!(CH.sel||[]).length&&$cmsgs.children.length)return;
 const sel=(CH.sel||[]).slice();const sendText=sel.length?('SELECTED (what I am talking about):\n'+sel.map((x,i)=>(i+1)+'. '+x.type+' › '+x.label+(x.text&&x.text!==x.label?' — '+x.text:'')+(x.file?' [file id '+x.file.id+', kind '+x.file.kind+']':'')).join('\n')+'\n\nQUESTION: '+(t||'Tell me about these.')):t;
 $cinput.value='';if((t||imgs.length||sel.length)&&!quiet){const b=addMsg('user',t||(sel.length?'Tell me about these.':''),null,locals);if(sel.length){const chips=el('div',null,'selchips');for(const x of sel)chips.append(el('span',x.type+' › '+x.label,'chip'));b.prepend(chips);}}CH.pending=[];renderPending();CH.sel=[];renderSel();const w=addMsg('system',CH.provider==='chatgpt'?'ChatGPT is thinking…':'Claude is working… (research can take a minute)');$('csend').disabled=true;
 try{const r=await ai({...aiTarget(),task_index:CH.index,task_key:CH.key,provider:CH.provider,text:sendText,reset:!!reset,images:imgs});if(imgs.length&&CH.job)refresh();w.remove();const who=r.provider==='chatgpt'?'ChatGPT':'Claude';if(reset){renderMsgs(r.messages||[],who);}else{if(r.assistant)addMsg('assistant',r.assistant,who);if(r.proposal)showProposal(r.proposal);else $cprop.hidden=true;}}
 catch(e){w.textContent=e.message;if(/API key/i.test(e.message))$cmsgs.append(keyBox());}finally{$('csend').disabled=false;$cinput.focus();}
}
$('csend').addEventListener('click',()=>chatSend());$cinput.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();chatSend();}});
function showProposal(p){
 CH.proposal=p;$cprop.hidden=false;$cprop.replaceChildren();
 $cprop.append(el('h4',p.email?'Email draft — send it?':p.create_job?'Good? Create this job:':'Good? This is what gets filed:'),el('div',p.summary||'(no summary)','sum'));
 if(p.email){const to0=p.email.to||(CH.replyTo&&CH.replyTo.to)||(CH.job&&CH.job.client_email)||'';const sub0=p.email.subject||(CH.replyTo&&CH.replyTo.subject)||'';
  if(CP.open&&CP.els){if(to0&&!CP.els.to.value.trim())CP.els.to.value=to0;if(sub0)CP.els.sub.value=sub0;const cur=CP.els.ta.value;const keepSig=cur.includes(SIG)&&!(p.email.body||'').includes('Patrick Patel');CP.els.ta.value=(p.email.body||'')+(keepSig?'\n\n'+SIG:'');const rest={...p};delete rest.email;CP.after=rest;CP.els.msg.textContent='Draft from '+(CH.provider==='chatgpt'?'ChatGPT':'Claude')+' placed — edit, attach, Send.';$cprop.replaceChildren(el('div','Draft placed in the email window. Edit it there and press Send, or tell me what to change.','sum'));return;}
  const rest={...p};delete rest.email;openCompose({to:to0,cc:(CH.replyTo&&CH.replyTo.cc)||'',subject:sub0,body:p.email.body||'',replyTo:CH.replyTo&&CH.replyTo.id?{id:CH.replyTo.id,subject:sub0}:null,job:CH.job||null,threadKey:CH.thread||null,after:rest,title:sub0||'Email draft'});$cw.classList.add('shift');
  $cprop.replaceChildren(el('div','Draft placed in the email window. Edit it there and press Send, or tell me what to change.','sum'));return;}
 if(false){const em=el('div',null,'em');const to=el('input');to.value=p.email.to||(CH.replyTo&&CH.replyTo.to)||CH.job.client_email||'';const sub=el('input');sub.value=p.email.subject||(CH.replyTo&&CH.replyTo.subject)||'';const body=el('textarea');body.value=p.email.body||'';const l1=el('label','To'),l2=el('label','Subject'),l3=el('label','Message');l1.append(to);l2.append(sub);l3.append(body);em.append(el('div','From: Atlanta Wholesale LED <patrick@atlantawholesaleled.com>','hint'),l1,l2,l3);$cprop.append(em);
  const row=el('div',null,'row');row.style.marginTop='10px';const send=el('button','Send email','primary');send.type='button';const no=el('button','No — change it','ghost');no.type='button';const msg=el('span',null,'hint');row.append(send,no,msg);$cprop.append(row);
  send.addEventListener('click',async()=>{send.disabled=true;msg.textContent='Sending…';try{
   if(CH.thread||!CH.job)await mailApi('send',{to:to.value.trim(),cc:(CH.replyTo&&CH.replyTo.cc)||'',subject:sub.value.trim(),body:body.value,in_reply_to:CH.replyTo?CH.replyTo.id:undefined,job_id:CH.job?CH.job.id:undefined});
   else await call(AI,'send_email',{id:CH.job.id,email:{to:to.value.trim(),subject:sub.value.trim(),body:body.value},in_reply_to:CH.replyTo?CH.replyTo.id:undefined});
   const rest={...p};delete rest.email;if(Object.keys(rest.fields||{}).length||rest.event||rest.todo_done||rest.todo_add||rest.stages||rest.create_job||rest.link_job){const r=await call(AI,'apply',{...aiTarget(),proposal:{...rest,event:rest.event||''},provider:CH.provider});if(r.created_slug)addMsg('system','Job created: /jobs.html?job='+r.created_slug);}
   addMsg('system','Sent to '+to.value.trim()+'.');$cprop.hidden=true;if(CH.job)await refresh();if(MS.on)await mailRefresh();}catch(e){msg.textContent=e.message;send.disabled=false;}});
  no.addEventListener('click',()=>{$cinput.focus();$cinput.placeholder='Tell it what to change…';});
  return;}
 const d=el('details');d.append(el('summary','Show the exact changes'));const pre=el('pre');const show={...p};delete show.summary;pre.textContent=JSON.stringify(show,null,1);d.append(pre);$cprop.append(d);
 const row=el('div',null,'row');row.style.marginTop='8px';const yes=el('button','Yes — file it','primary');yes.type='button';const no=el('button','No — change it','ghost');no.type='button';const msg=el('span',null,'hint');row.append(yes,no,msg);$cprop.append(row);
 yes.addEventListener('click',async()=>{yes.disabled=true;msg.textContent='Filing…';try{const r=await call(AI,'apply',{...aiTarget(),proposal:p,provider:CH.provider});const ch=(r.changed||[]).filter(k=>k!=='todo'&&k!=='last_ai_update');
   if(r.created_slug){const d=addMsg('system','Job created — ');const a=el('a','open it →');a.href='/jobs.html?job='+r.created_slug;a.addEventListener('click',e=>{e.preventDefault();openPanel(r.created_slug);});d.append(a);}else addMsg('system',ch.includes('linked')?'Thread linked to the job.':ch.length?'Filed: '+ch.join(', ')+'.':'Filed — To-Do updated.');
   $cprop.hidden=true;if(CH.job)await refresh();if(MS.on)await mailRefresh();}catch(e){msg.textContent=e.message;yes.disabled=false;}});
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
 const c=el('div',null,'card');const h=el('div',null,'row');h.append(el('h2','Mail'));const comp=el('button','Compose email','sm');comp.type='button';comp.style.marginLeft='auto';comp.addEventListener('click',()=>{openCompose({job:j,to:j.client_email||'',focusTo:!j.client_email});});h.append(comp);c.append(h);
 if(!mail.length){c.append(el('p','No email matched to this job yet. Mail to patrick@atlantawholesaleled.com that mentions the business, address or client shows up here.','hint'));return c;}
 const ul=el('ul',null,'mail');ul.style.listStyle='none';ul.style.padding='0';
 for(const m of mail){const li=el('li');li.append(el('span',m.direction==='out'?'→':'←','dir'),el('b',(m.direction==='out'?m.to_email:m.from_email)||''),document.createTextNode(' · '+(m.subject||'(no subject)')+' · '+fmtDate(m.created_at)));if(Array.isArray(m.attachments)&&m.attachments.length)li.append(el('span',' 📎'+m.attachments.length,'dir'));li.title=(m.text_body||'').slice(0,400);const open=(seed)=>{CH.replyTo=m.direction==='in'?{id:m.id,to:m.from_email,subject:/^re:/i.test(m.subject||'')?m.subject:'Re: '+(m.subject||'')}:null;openChat(j,null,null,'mail-'+m.id,'Email: '+(m.subject||'(no subject)'),seed+'\n\nFrom: '+m.from_email+'\nTo: '+m.to_email+'\nSubject: '+m.subject+'\n\n'+(m.text_body||''));};
 li.addEventListener('click',()=>open('Assess this email and tell me what it means for the job and what to file or reply:'));
 if(m.direction==='in'){const rb=el('button','Reply','sm');rb.type='button';rb.style.marginLeft='8px';rb.addEventListener('click',e=>{e.stopPropagation();open('Draft a reply to this email from Patrick. Use the job context; ask me only for what you cannot know. Put the reply in the proposal email with to = the sender and subject starting Re:.');});li.append(rb);}
 ul.append(li);}
 c.append(ul);return c;
}


/* ---------------- MAIL (Gmail-style) ---------------- */
const MS={on:false,folder:'inbox',q:'',key:null,threads:[],jobs:[],unread:0};
const short=e=>{const a=String(e||'').replace(/<[^>]+>/g,'').trim();const n=String(e||'').match(/^"?([^"<]+)"?\s*</);return n?n[1].trim():a.split('@')[0]||a;};
const fmtWhen=s=>{const d=new Date(s);const now=new Date();return d.toDateString()===now.toDateString()?d.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'}):d.toLocaleDateString('en-US',{month:'short',day:'numeric'});};
const $mdrawer=$('mdrawer'),$mbody=$('mbody');
function closeMail(){MS.on=false;$mdrawer.classList.remove('on');for(const a of $nav.querySelectorAll('a[data-view]'))a.toggleAttribute('aria-current',a.dataset.view==='today');if(location.search.includes('mail=1'))history.replaceState(null,'','/jobs.html');}
$('mclose').addEventListener('click',closeMail);
function mailBack(){const mw=$('mailw');if(mw)mw.classList.remove('reading');const rows=$('mrows');if(rows){const cur=rows.querySelector('.mrow[aria-current=true]');if(cur)cur.scrollIntoView({block:'nearest'});}}
async function renderMailView(){
 MS.on=true;$mdrawer.classList.add('on');$mbody.replaceChildren();
 const w=el('div',null,'mail');w.id='mailw';const fold=el('div',null,'mfold');const list=el('div',null,'mlist');const read=el('div',null,'mread');w.append(fold,list,read);$mbody.append(w);
 const comp=el('button','✎ Compose','primary compose');comp.type='button';comp.addEventListener('click',()=>mailCompose(null,'new'));fold.append(comp);
 for(const [k,t] of [['inbox','Inbox'],['sent','Sent'],['jobs','Linked to jobs'],['archived','Archived']]){const b=el('button',null,'f');b.type='button';b.append(el('span',t));const n=el('span','','n');b.append(n);b.dataset.folder=k;b.addEventListener('click',()=>{MS.folder=k;MS.key=null;mailBack();mailRefresh();});fold.append(b);}
 const acct=el('div',null,'acct');acct.id='macct';acct.append(el('b','patrick@atlantawholesaleled.com'),document.createTextNode('live · replies forward to Gmail'));fold.append(acct);
 renderGmailStatus();
 const srch=el('div',null,'srch');const q=el('input');q.type='search';q.placeholder='Search mail';q.value=MS.q;let tmr;q.addEventListener('input',()=>{clearTimeout(tmr);tmr=setTimeout(()=>{MS.q=q.value;mailRefresh();},250);});srch.append(q);list.append(srch);
 const rows=el('div',null,'mrows');rows.id='mrows';list.append(rows);
 read.id='mread';read.append(el('div','Select a conversation','mempty'));
 await mailRefresh();
 call(GMAIL,'sync',{}).then(r=>{if((r.results||[]).some(x=>x.added))mailRefresh();}).catch(()=>{});
}
async function renderGmailStatus(){
 const acct=$('macct');if(!acct)return;const q=new URLSearchParams(location.search);const flag=q.get('gmail');
 let st;try{st=await call(GMAIL,'status',{});}catch(e){acct.append(el('div',e.message,'hint'));return;}
 for(const n of [...acct.querySelectorAll('.g')])n.remove();
 const wrap=el('div',null,'g');wrap.style.marginTop='8px';
 const a=(st.accounts||[]).find(x=>x.status==='connected')||(st.accounts||[])[0];
 if(a&&a.status==='connected'){wrap.append(el('b',a.email),document.createTextNode('connected · synced '+(a.last_sync?fmtWhen(a.last_sync):'never')));const sb=el('button','Sync now','ghost sm');sb.type='button';sb.style.marginTop='6px';sb.addEventListener('click',async()=>{sb.disabled=true;sb.textContent='Syncing…';try{const r=await call(GMAIL,'sync',{});sb.textContent='Synced ('+((r.results||[])[0]?.added??0)+' new)';await mailRefresh();}catch(e){sb.textContent=e.message;}finally{sb.disabled=false;}});wrap.append(el('br'),sb);}
 else{wrap.append(el('b','futureledsigns1810@gmail.com'),document.createTextNode(a?String(a.status):'not connected yet'));
  if(st.configured){const cb=el('button','Connect Gmail','primary sm');cb.type='button';cb.style.marginTop='6px';cb.addEventListener('click',async()=>{try{const r=await call(GMAIL,'auth_url',{login_hint:'futureledsigns1810@gmail.com'});location.href=r.url;}catch(e){alert(e.message);}});wrap.append(el('br'),cb);}
  else{const box=el('div');box.style.marginTop='6px';box.append(el('div','Needs a Google OAuth client. Paste its Client ID and Client secret:','hint'));const id=el('input');id.placeholder='Client ID (…apps.googleusercontent.com)';id.style.marginTop='4px';const sec=el('input');sec.type='password';sec.placeholder='Client secret';sec.style.marginTop='4px';const sv=el('button','Save','sm');sv.type='button';sv.style.marginTop='4px';const msg=el('div',null,'hint');sv.addEventListener('click',async()=>{try{sv.disabled=true;if(id.value.trim())await api('set_ai_key',{key_name:'google_client_id',value:id.value.trim()});if(sec.value.trim())await api('set_ai_key',{key_name:'google_client_secret',value:sec.value.trim()});msg.textContent='Saved.';await renderGmailStatus();}catch(e){msg.textContent=e.message;sv.disabled=false;}});box.append(id,sec,sv,msg,el('div','Redirect URI for the Google console: '+st.redirect_uri,'hint'));wrap.append(box);}}
 if(flag){wrap.append(el('div',flag.startsWith('connected')?'✓ '+flag.replace('connected:','')+' connected — syncing…':'Google: '+flag.replace('error:',''),'hint'));if(flag.startsWith('connected')){history.replaceState(null,'','/jobs.html?mail=1');try{await call(GMAIL,'sync',{});await mailRefresh();}catch{}}}
 acct.append(wrap);
}
async function mailRefresh(){
 const rows=$('mrows');if(!rows)return;
 try{const r=await mailApi('threads',{folder:MS.folder,q:MS.q});MS.threads=r.threads||[];MS.jobs=r.jobs||[];MS.unread=r.unread||0;}catch(e){rows.replaceChildren(el('p',e.message,'hint'));return;}
 const mn=$('mailn');if(mn)mn.textContent=MS.unread?' '+MS.unread:'';
 for(const b of document.querySelectorAll('.mfold button.f')){b.setAttribute('aria-current',String(b.dataset.folder===MS.folder));if(b.dataset.folder==='inbox')b.querySelector('.n').textContent=MS.unread||'';}
 rows.replaceChildren();if(!MS.threads.length)rows.append(el('p','Nothing here.','hint')).style.padding='14px';
 for(const t of MS.threads){const d=el('div',null,'mrow'+(t.unread?' unread':''));d.dataset.key=t.key;d.setAttribute('aria-current',String(t.key===MS.key));
  const who=el('div',null,'who');who.textContent=(t.last_from==='me'?'me':short(t.people[0]||t.last_from))+(t.count>1?' ':'');if(t.count>1)who.append(el('span','('+t.count+')','cnt'));
  const sub=el('div',null,'sub');sub.textContent=t.subject;if(t.job_name)sub.append(el('span',t.job_name,'jc'));if(t.atts)sub.append(el('span',(t.imgs&&t.imgs===t.atts?'🖼 ':'📎 ')+(t.atts>1?t.atts:''),'att'));
  d.append(who,el('div',fmtWhen(t.last_at),'d'),sub,el('div',t.snippet,'snip'));d.addEventListener('click',()=>mailOpen(t.key));rows.append(d);}
 if(MS.key)await mailOpen(MS.key,true);
}
async function mailOpen(key,quiet){
 MS.key=key;const read=$('mread');if(!read)return;for(const d of document.querySelectorAll('.mrow'))d.setAttribute('aria-current',String(d.dataset.key===key));
 const mw=$('mailw');if(mw&&!quiet)mw.classList.add('reading');// phones: the list slides away and the thread takes the screen
 if(!quiet)read.replaceChildren(el('div','Loading…','mempty'));
 let r;try{r=await mailApi('thread',{key});}catch(e){read.replaceChildren(el('div',e.message,'mempty'));return;}
 const t=r.thread,msgs=r.messages||[];read.replaceChildren();
 const mh=el('div',null,'mh');
 const back=el('button','‹ '+({inbox:'Inbox',sent:'Sent',jobs:'Linked',archived:'Archived'}[MS.folder]||'Back'),'ghost sm mback');back.type='button';back.addEventListener('click',mailBack);mh.append(back);
 mh.append(el('h2',t.subject));
 const link=el('select');link.append(Object.assign(el('option','— not linked to a job —'),{value:''}));for(const j of MS.jobs)link.append(Object.assign(el('option',j.name),{value:j.id}));link.value=t.job_id||'';link.title='Link this conversation to a job';link.addEventListener('change',async()=>{try{await mailApi('link_job',{key,job_id:link.value||null});await mailRefresh();}catch(e){alert(e.message);}});mh.append(link);
 if(t.job_id){const a=el('a','open job ↗','hint');const js=(MS.jobs.find(j=>j.id===t.job_id)||{}).slug;a.href='/jobs.html?job='+js;a.addEventListener('click',e=>{e.preventDefault();openPanel(js);});mh.append(a);}
 const arch=el('button',t.archived?'Unarchive':'Archive','ghost sm');arch.type='button';arch.addEventListener('click',async()=>{await mailApi('archive',{key,archived:!t.archived});MS.key=null;await mailRefresh();$('mread').replaceChildren(el('div','Select a conversation','mempty'));if(mw)mw.classList.remove('reading');});mh.append(arch);
 read.append(mh);
 // attachments: one signed-URL batch for the whole thread; images show as thumbnails, everything else as a chip
 const isImg=a=>/^image\//i.test(a.type||'')||/\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(a.name||'');const viewable=a=>isImg(a)&&!/\.(heic|heif)$/i.test(a.name||'')&&!/heic|heif/i.test(a.type||'');
 const paths=[...new Set(msgs.flatMap(m=>(m.attachments||[]).map(a=>a.path).filter(Boolean)))];
 const urls=paths.length?await mailApi('att_urls',{paths}).then(r=>r.urls||{}).catch(()=>({})):{};
 const openAtt=async a=>{try{const u=urls[a.path]||(await mailApi('att_url',{path:a.path})).url;window.open(u,'_blank');}catch(err){alert(err.message);}};
 const box=el('div',null,'mmsgs');for(const [i,m] of msgs.entries()){const d=el('div',null,'mmsg'+(m.direction==='out'?' out':'')+(i<msgs.length-1?' closed':''));const mm=el('div',null,'mm');mm.append(el('b',m.direction==='out'?'Atlanta Wholesale LED (me)':short(m.from_email)),el('span','to '+String(m.to_email||'').replace(/<[^>]+>/g,'').trim()+(m.cc_email?' · cc '+m.cc_email:''),'to'),el('span',new Date(m.created_at).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}),'d'));mm.addEventListener('click',()=>d.classList.toggle('closed'));
  const body=m.text_body||String(m.html_body||'').replace(/<style[\s\S]*?<\/style>/gi,'').replace(/<[^>]+>/g,' ').replace(/\s+\n/g,'\n').trim()||'(empty)';d.append(mm,el('div',body,'mb'));
  const atts=Array.isArray(m.attachments)?m.attachments:[];
  if(atts.length){const n=atts.length;mm.append(el('span',(atts.every(isImg)?'🖼 ':'📎 ')+n,'ac'));
   const imgs=atts.filter(a=>a.path&&viewable(a)&&urls[a.path]),rest=atts.filter(a=>!imgs.includes(a));
   if(imgs.length){const g=el('div',null,'mimgs');for(const a of imgs){const lnk=el('a');lnk.href=urls[a.path];lnk.target='_blank';lnk.rel='noopener';lnk.title=(a.name||'image')+(a.size?' · '+fmtSize(a.size):'');const im=el('img');im.loading='lazy';im.alt=a.name||'image';im.src=urls[a.path];lnk.append(im);g.append(lnk);}d.append(g);}
   if(rest.length){const at=el('div',null,'matts');for(const a of rest){const nm=a.name||a.filename||'attachment';const ch=el(a.path?'a':'span',null,'chip');ch.append(el('span',/\.pdf$/i.test(nm)?'📄':isImg(a)?'🖼':'📎'),el('b',nm));if(a.size)ch.append(el('small',fmtSize(a.size)));if(a.path){ch.href=urls[a.path]||'#';ch.target='_blank';ch.rel='noopener';ch.title='Open';if(!urls[a.path])ch.addEventListener('click',e=>{e.preventDefault();openAtt(a);});}else ch.title='This file arrived before attachments were being saved — ask the sender to resend it';at.append(ch);}d.append(at);}
   if(t.job_id&&atts.some(a=>a.path)){const sv=el('button','↓ Save '+(n>1?'all '+n+' to job':'to job'),'mfile');sv.type='button';sv.addEventListener('click',async()=>{sv.disabled=true;sv.textContent='Saving…';let ok=0;for(const a of atts)if(a.path){try{await mailApi('file_on_job',{message_id:m.id,path:a.path,job_id:t.job_id});ok++;}catch{}}sv.textContent=ok?'✓ Saved to the job\u2019s Files':'Could not save';});(d.querySelector('.matts')||d.querySelector('.mimgs')).after(sv);}
  }
  box.append(d);}
 read.append(box);
 const last=[...msgs].reverse().find(m=>m.direction==='in')||msgs[msgs.length-1];
 const act=el('div',null,'mact');
 const mk=(t,fn,cls)=>{const b=el('button',t,cls||'sm');b.type='button';b.addEventListener('click',fn);act.append(b);return b;};
 mk('↩ Reply',()=>mailCompose({t,m:last,msgs},'reply'),'primary sm');mk('↩↩ Reply all',()=>mailCompose({t,m:last,msgs},'replyall'));mk('↪ Forward',()=>mailCompose({t,m:last,msgs},'forward'));
 mk('✦ Ask Claude about this',()=>{CH.replyTo={id:last.id,to:last.direction==='in'?last.from_email:last.to_email,subject:/^re:/i.test(t.subject)?t.subject:'Re: '+t.subject,cc:''};const j=t.job_id?{id:t.job_id,client_email:''}:null;openChat(j,null,null,'mail-'+key,'Email: '+t.subject,'Assess this thread: what do they want, what should we do, and should it be a job?',t.job_id?null:key);});
 read.append(act);
}
function mailCompose(ctx,mode){
 if(mode==='new'){openCompose({job:CUR&&$panel.classList.contains('on')?CUR:null,to:CUR&&$panel.classList.contains('on')?(CUR.client_email||''):'',focusTo:true});return;}
 const {t,m,msgs}=ctx;const sender=m.direction==='in'?m.from_email:m.to_email;const addrs=s=>String(s||'').split(/[,;]/).map(x=>x.replace(/.*<([^>]+)>.*/,'$1').trim().toLowerCase()).filter(x=>x&&!/@atlantawholesaleled\.com$/.test(x)&&x!=='futureledsigns1810@gmail.com');
 const reSub=/^re:/i.test(t.subject)?t.subject:'Re: '+t.subject;const j=t.job_id?{id:t.job_id,client_email:''}:null;const key=t.job_id?null:t.key;
 if(mode==='forward'){const fsub=/^fwd?:/i.test(t.subject)?t.subject:'Fwd: '+t.subject;const quoted=msgs.map(x=>'---------- '+(x.direction==='out'?'Atlanta Wholesale LED':x.from_email)+' · '+new Date(x.created_at).toLocaleString()+' ----------\n'+(x.text_body||'')).join('\n\n');openCompose({subject:fsub,body:'\n\n'+SIG+'\n\n'+quoted,job:j,threadKey:key,title:fsub,focusTo:true});for(const a of (m.attachments||[]))if(a.path)CP.atts.push({path:a.path,name:a.name||'attachment',size:a.size||0,kind:null});renderAtts();return;}
 const cc=mode==='replyall'?[...new Set([...addrs(m.to_email),...addrs(m.cc_email)].filter(x=>x!==addrs(sender)[0]))].join(', '):'';
 CH.replyTo={id:m.id,to:addrs(sender)[0]||sender,subject:reSub,cc};
 const quoted='\n\nOn '+new Date(m.created_at).toLocaleString()+', '+(m.direction==='out'?'Atlanta Wholesale LED':m.from_email)+' wrote:\n'+String(m.text_body||'').split('\n').map(l=>'> '+l).join('\n');
 openCompose({to:addrs(sender)[0]||sender,cc,subject:reSub,body:'\n\n'+SIG+quoted,replyTo:{id:m.id,subject:reSub},job:j,threadKey:key,title:(mode==='replyall'?'Reply all: ':'Reply: ')+t.subject});
}


/* ---------------- MEASURE TOOL ---------------- */
async function openMeasure(j,f){
 const mz=el('div',null,'mz');const stage=el('div',null,'stage');const cv=document.createElement('canvas');stage.append(cv);const side=el('div',null,'side');mz.append(stage,side);document.body.append(mz);
 const img=new Image();img.crossOrigin='anonymous';await new Promise((res,rej)=>{img.onload=res;img.onerror=()=>rej(Error('Could not load image'));img.src=f.url;}).catch(e=>{mz.remove();alert(e.message);});if(!img.width)return;
 cv.width=img.naturalWidth;cv.height=img.naturalHeight;const ctx=cv.getContext('2d');
 let lines=(f.meta&&f.meta.lines)||[];let group='frame';let sel=null;let drag=null;let drawing=null;const colors={frame:'#5b8def',face:'#3ddc84'};
 const N=p=>({x:p.x*cv.width,y:p.y*cv.height});
 const pill=(txt,mx,my,dim)=>{const fs=Math.max(dim?11:15,cv.width/(dim?70:46));ctx.font='700 '+fs+'px DM Sans, Inter, system-ui, sans-serif';const w=ctx.measureText(txt).width+fs*1.1,h=fs*1.7,r=h/2;ctx.beginPath();ctx.moveTo(mx-w/2+r,my-h/2);ctx.arcTo(mx+w/2,my-h/2,mx+w/2,my+h/2,r);ctx.arcTo(mx+w/2,my+h/2,mx-w/2,my+h/2,r);ctx.arcTo(mx-w/2,my+h/2,mx-w/2,my-h/2,r);ctx.arcTo(mx-w/2,my-h/2,mx+w/2,my-h/2,r);ctx.closePath();ctx.fillStyle=dim?'rgba(20,20,22,.6)':'#121214';ctx.fill();ctx.lineWidth=Math.max(1,cv.width/900);ctx.strokeStyle='rgba(255,255,255,.85)';ctx.stroke();ctx.fillStyle='#fff';ctx.textBaseline='middle';ctx.textAlign='center';ctx.fillText(txt,mx,my+fs*0.05);};
 const dimLine=(a,b,opts)=>{const lw=opts.w;const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1;const nx=-dy/len,ny=dx/len;const t=lw*5;ctx.save();ctx.shadowColor='rgba(0,0,0,.55)';ctx.shadowBlur=lw*2.5;ctx.strokeStyle=opts.color;ctx.lineWidth=lw;ctx.lineCap='butt';ctx.setLineDash(opts.dash?[lw*4,lw*3]:[]);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();ctx.setLineDash([]);for(const p of [a,b]){ctx.beginPath();ctx.moveTo(p.x-nx*t,p.y-ny*t);ctx.lineTo(p.x+nx*t,p.y+ny*t);ctx.stroke();}ctx.restore();};
 const fmtVal=l=>{const v=String(l.value||'').trim();if(!v)return '';const n=v.replace(/\s*(in|")$/i,'');return /^[+\-]/.test(n)?(l.label||'Frame').replace(/\s*\(.*\)$/,'')+': '+n+'″':n+'″';};
 function draw(){ctx.drawImage(img,0,0);const lw=Math.max(1.5,cv.width/650);
  for(const l of lines){if(group!=='all'&&l.group!==group)continue;const a=N({x:l.x1,y:l.y1}),b=N({x:l.x2,y:l.y2});const on=!!l.confirmed;ctx.globalAlpha=on?1:.7;dimLine(a,b,{w:l===sel?lw*1.8:lw,color:l===sel?'#9ec1ff':'#fff',dash:!on});
   if(l===sel||!on){ctx.fillStyle=l===sel?'#9ec1ff':'#fff';for(const p of [a,b]){ctx.beginPath();ctx.arc(p.x,p.y,lw*2.4,0,Math.PI*2);ctx.fill();}}
   const txt=fmtVal(l)||(l.label||'');if(txt){pill(txt,(a.x+b.x)/2,(a.y+b.y)/2,!fmtVal(l));}
   ctx.globalAlpha=1;}
  renderSide();}
 const pos=e=>{const r=cv.getBoundingClientRect();return {x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height};};
 const dist=(p,a,b)=>{const dx=b.x-a.x,dy=b.y-a.y;const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));return Math.hypot(p.x-(a.x+t*dx),p.y-(a.y+t*dy));};
 const vis=()=>lines.filter(l=>group==='all'||l.group===group);
 cv.addEventListener('pointerdown',e=>{const p=pos(e);cv.setPointerCapture(e.pointerId);
  for(const l of vis()){for(const end of ['1','2']){if(Math.hypot(p.x-l['x'+end],p.y-l['y'+end])<0.018){drag={l,end};sel=l;draw();return;}}}
  const hit=vis().map(l=>({l,d:dist(p,{x:l.x1,y:l.y1},{x:l.x2,y:l.y2})})).filter(h=>h.d<0.015).sort((a,b)=>a.d-b.d)[0];
  if(hit){sel=hit.l;hit.l.confirmed=!hit.l.confirmed;if(hit.l.confirmed)setTimeout(()=>{const i=side.querySelector('.ln.sel input.val');if(i)i.focus();},0);draw();return;}
  drawing={x1:p.x,y1:p.y};});
 cv.addEventListener('pointermove',e=>{const p=pos(e);if(drag){drag.l['x'+drag.end]=p.x;drag.l['y'+drag.end]=p.y;draw();}else if(drawing){draw();const a=N({x:drawing.x1,y:drawing.y1}),b=N(p);dimLine(a,b,{w:Math.max(1.5,cv.width/650),color:'#fff',dash:true});}});
 cv.addEventListener('pointerup',e=>{const p=pos(e);if(drag){drag=null;draw();return;}if(drawing){if(Math.hypot(p.x-drawing.x1,p.y-drawing.y1)>0.02){const l={id:'u'+Date.now().toString(36),label:'',group:group==='all'?'frame':group,x1:drawing.x1,y1:drawing.y1,x2:p.x,y2:p.y,confirmed:true};lines.push(l);sel=l;}drawing=null;draw();if(sel){const i=side.querySelector('.ln.sel input.lab');if(i)i.focus();}}});
 function renderSide(){side.replaceChildren();side.append(el('h3','Measure — '+f.name));
  const g=el('div',null,'grp');for(const [k,t] of [['frame','With frame'],['face','Face only'],['all','All']]){const b=el('button',t,'sm');b.type='button';b.setAttribute('aria-pressed',String(group===k));b.addEventListener('click',()=>{group=k;draw();});g.append(b);}side.append(g);
  const row=el('div',null,'row');const ai=el('button','✦ Suggest lines (AI)','sm');ai.type='button';ai.addEventListener('click',async()=>{ai.disabled=true;ai.textContent='Looking…';try{const r=await call(AI,'measure_suggest',{id:j.id,file_id:f.id});const fresh=(r.lines||[]).map(l=>({...l,confirmed:false}));lines=[...lines.filter(l=>l.confirmed),...fresh];ai.textContent=fresh.length+' lines suggested';}catch(e){ai.textContent=e.message;}finally{ai.disabled=false;draw();}});row.append(ai);side.append(row);
  side.append(el('div','Click a line to keep it, click again to drop it. Drag an endpoint to fix it. Drag on empty space to draw your own. Unkept lines vanish on save.','hint'));
  const list=vis();if(!list.length)side.append(el('div','No lines yet — click Suggest, or draw one.','hint'));
  for(const l of list){const d=el('div',null,'ln'+(l===sel?' sel':'')+(l.confirmed?'':' off'));const sw=el('span',null,'sw');sw.style.background=colors[l.group];const lab=el('input');lab.className='lab';lab.placeholder='label';lab.value=l.label||'';lab.addEventListener('input',()=>{l.label=lab.value;});lab.addEventListener('focus',()=>{sel=l;});lab.addEventListener('change',draw);const val=el('input');val.className='val';val.placeholder='in';val.inputMode='decimal';val.value=l.value||'';val.addEventListener('input',()=>{l.value=val.value;l.confirmed=!!val.value||l.confirmed;});val.addEventListener('change',draw);const x=el('span','✕','rm');x.style.cursor='pointer';x.addEventListener('click',()=>{lines=lines.filter(q=>q!==l);if(sel===l)sel=null;draw();});d.append(sw,lab,val,x);d.addEventListener('click',e=>{if(e.target.tagName!=='INPUT'&&e.target!==x){sel=l;draw();}});side.append(d);}
  const act=el('div',null,'row');act.style.marginTop='auto';const save=el('button','Save — make the 2 photos','primary');save.type='button';const cancel=el('button','Cancel','ghost');cancel.type='button';cancel.addEventListener('click',()=>mz.remove());const msg=el('span',null,'hint');act.append(save,cancel,msg);side.append(act);
  save.addEventListener('click',async()=>{const kept=lines.filter(l=>l.confirmed);if(!kept.length){msg.textContent='Keep at least one line.';return;}save.disabled=true;msg.textContent='Rendering…';
   try{const base=f.name.replace(/\.[^.]+$/,'');const made=[];const notes=[];
    for(const [gk,suffix,title] of [['frame','with-frame','with frame'],['face','face-only','face only']]){const gl=kept.filter(l=>l.group===gk);if(!gl.length)continue;lines=kept;group=gk;sel=null;draw();const blob=await new Promise(res=>cv.toBlob(res,'image/png'));const file=new File([blob],base+'-'+suffix+'.png',{type:'image/png'});msg.textContent='Uploading '+file.name+'…';const path=await uploadFile(j,file,'measure',f.sign_no||null,{event:false});made.push(path);notes.push(title+': '+gl.map(l=>(l.label||'line')+(l.value?' '+l.value+' in':'')).join(', '));}
    await api('event',{id:j.id,text:'Measured '+f.name+' — '+notes.join(' · ')});
    msg.textContent='Saved.';mz.remove();await refresh();}catch(e){msg.textContent=e.message;save.disabled=false;}});
 }
 draw();
 const esc=e=>{if(e.key==='Escape'){mz.remove();window.removeEventListener('keydown',esc);}};window.addEventListener('keydown',esc);
}


/* ---------------- AUTO-FILE: a workflow file landed → AI says which stage it satisfies ---------------- */
function autoFile(j,kind,name){
 openChat(j,null,null,'file-'+kind+'-'+Date.now().toString(36),'Filed: '+name,'A '+kindName(kind).toLowerCase()+' was just added to this job: "'+name+'". Which stage items does it satisfy (Design: pamphlet file / all signs drawn / inside the envelope; Permit: package built / sealed permit; Build: spec sheet)? Reply now with a proposal (stage scores it earns, any Fill-out details it settles, the What\'s-happened line, the next To-Do). Do not ask intake questions first — anything still missing goes in todo_add for the right person. If the file is a draft with placeholders, still credit the pamphlet-file item and add a To-Do to finalize it.');
}

/* ---------------- BUILD DESIGN ---------------- */
async function openDesign(j,f){
 const mz=el('div',null,'mz');const stage=el('div',null,'stage');const cv=document.createElement('canvas');stage.append(cv);const side=el('div',null,'side');mz.append(stage,side);document.body.append(mz);
 const img=new Image();img.crossOrigin='anonymous';try{await new Promise((res,rej)=>{img.onload=res;img.onerror=()=>rej(Error('Could not load image'));img.src=f.url;});}catch(e){mz.remove();alert(e.message);return;}
 cv.width=img.naturalWidth;cv.height=img.naturalHeight;const ctx=cv.getContext('2d');
 const meta=f.meta||{};let boxes=(meta.design&&meta.design.boxes)||[];let scale=meta.design&&meta.design.scale||null; // scale: {x1,y1,x2,y2,inches}
 let sel=null,mode='box',drag=null,check=null,renderUrl=null,renderPath=null,lastRenderPath=null,status='';
 const pxPerIn=()=>{if(!scale||!scale.inches)return null;const dx=(scale.x2-scale.x1)*cv.width,dy=(scale.y2-scale.y1)*cv.height;return Math.hypot(dx,dy)/scale.inches;};
 const inches=b=>{const k=pxPerIn();if(!k)return null;return {w:b.w*cv.width/k,h:b.h*cv.height/k};};
 const sqft=(w,h)=>Math.round(w*h/144*10)/10;
 const pos=e=>{const r=cv.getBoundingClientRect();return {x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height};};
 function draw(){ctx.drawImage(img,0,0);const lw=Math.max(2,cv.width/400);ctx.font=Math.max(14,cv.width/55)+'px DM Sans, sans-serif';
  if(scale){const a={x:scale.x1*cv.width,y:scale.y1*cv.height},b={x:scale.x2*cv.width,y:scale.y2*cv.height};ctx.strokeStyle='#ffcf5c';ctx.lineWidth=lw;ctx.setLineDash([lw*3,lw*3]);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();ctx.setLineDash([]);if(scale.inches){ctx.fillStyle='#ffcf5c';ctx.fillText(scale.inches+' in (scale)',(a.x+b.x)/2+6,(a.y+b.y)/2-6);}}
  for(const b of boxes){const x=b.x*cv.width,y=b.y*cv.height,w=b.w*cv.width,h=b.h*cv.height;ctx.fillStyle=b===sel?'rgba(91,141,239,.22)':'rgba(91,141,239,.12)';ctx.fillRect(x,y,w,h);ctx.strokeStyle='#5b8def';ctx.lineWidth=b===sel?lw*2:lw;ctx.strokeRect(x,y,w,h);
   const d=inches(b);const tag='Sign '+b.n+(d?' · '+Math.round(d.w)+'×'+Math.round(d.h)+' in':'');const tw=ctx.measureText(tag).width+12,th=Math.max(20,cv.width/40);ctx.fillStyle='rgba(0,0,0,.75)';ctx.fillRect(x,y-th,tw,th);ctx.fillStyle='#fff';ctx.textBaseline='middle';ctx.textAlign='left';ctx.fillText(tag,x+6,y-th/2);
   if(b===sel){ctx.fillStyle='#fff';for(const [hx,hy] of [[x,y],[x+w,y],[x,y+h],[x+w,y+h]]){ctx.beginPath();ctx.arc(hx,hy,lw*2.4,0,Math.PI*2);ctx.fill();}}}
  renderSide();}
 const hitHandle=(p,b)=>{const cs=[[b.x,b.y,'nw'],[b.x+b.w,b.y,'ne'],[b.x,b.y+b.h,'sw'],[b.x+b.w,b.y+b.h,'se']];for(const [hx,hy,k] of cs)if(Math.hypot(p.x-hx,p.y-hy)<0.015)return k;return null;};
 cv.addEventListener('pointerdown',e=>{const p=pos(e);cv.setPointerCapture(e.pointerId);
  if(mode==='scale'){drag={kind:'scale',start:p};scale={x1:p.x,y1:p.y,x2:p.x,y2:p.y,inches:scale&&scale.inches||null};return;}
  if(sel){const hk=hitHandle(p,sel);if(hk){drag={kind:'resize',b:sel,hk};return;}}
  const inside=boxes.slice().reverse().find(b=>p.x>=b.x&&p.x<=b.x+b.w&&p.y>=b.y&&p.y<=b.y+b.h);
  if(inside){sel=inside;drag={kind:'move',b:inside,off:{x:p.x-inside.x,y:p.y-inside.y}};draw();return;}
  const nb={n:boxes.length+1,x:p.x,y:p.y,w:0,h:0,prompt:'',text:''};boxes.push(nb);sel=nb;drag={kind:'new',b:nb,start:p};});
 cv.addEventListener('pointermove',e=>{if(!drag)return;const p=pos(e);
  if(drag.kind==='scale'){scale.x2=p.x;scale.y2=p.y;}
  else if(drag.kind==='move'){drag.b.x=Math.min(Math.max(0,p.x-drag.off.x),1-drag.b.w);drag.b.y=Math.min(Math.max(0,p.y-drag.off.y),1-drag.b.h);}
  else if(drag.kind==='new'){const b=drag.b;b.x=Math.min(drag.start.x,p.x);b.y=Math.min(drag.start.y,p.y);b.w=Math.abs(p.x-drag.start.x);b.h=Math.abs(p.y-drag.start.y);}
  else if(drag.kind==='resize'){const b=drag.b,k=drag.hk;const r=b.x+b.w,btm=b.y+b.h;if(k.includes('w')){b.x=Math.min(p.x,r-0.01);b.w=r-b.x;}if(k.includes('e')){b.w=Math.max(0.01,p.x-b.x);}if(k.includes('n')){b.y=Math.min(p.y,btm-0.01);b.h=btm-b.y;}if(k.includes('s')){b.h=Math.max(0.01,p.y-b.y);}}
  draw();});
 cv.addEventListener('pointerup',()=>{if(!drag)return;if(drag.kind==='new'&&(drag.b.w<0.01||drag.b.h<0.01)){boxes=boxes.filter(b=>b!==drag.b);sel=null;}if(drag.kind==='scale'){mode='box';setTimeout(()=>{const i=side.querySelector('#scale-in');if(i)i.focus();},0);}drag=null;boxes.forEach((b,i)=>b.n=i+1);draw();});
 const saveMeta=()=>api('file_meta',{file_id:f.id,meta:{...meta,design:{boxes,scale}}}).catch(()=>{});
 function renderSide(){side.replaceChildren();side.append(el('h3','Build design — '+f.name));
  side.append(el('div','Drag on the photo to draw a box where a sign goes. Drag inside to move, corners to resize. One line per box tells ChatGPT what to draw.','hint'));
  const sc=el('div',null,'row');const sb=el('button',scale?'↺ Redo scale':'Set scale','sm');sb.type='button';sb.setAttribute('aria-pressed',String(mode==='scale'));sb.addEventListener('click',()=>{mode='scale';renderSide();});const si=el('input');si.id='scale-in';si.placeholder='inches of that line';si.inputMode='decimal';si.value=scale&&scale.inches||'';si.style.flex='1';si.addEventListener('change',()=>{if(scale){scale.inches=Number(si.value)||null;draw();saveMeta();}});sc.append(sb,si);side.append(sc);
  side.append(el('div',mode==='scale'?'Now drag a line along something you know the size of (door = 80 in, brick course, a measured line).':pxPerIn()?'Scale set — box sizes are shown in inches.':'No scale yet — sizes will be unknown until you set one.','hint'));
  for(const b of boxes){const d=el('div',null,'bx'+(b===sel?' sel':''));d.append(el('span','#'+b.n,'n'));const pr=el('input');pr.placeholder='e.g. channel letters, AMOCO, red on white';pr.value=b.prompt||'';pr.addEventListener('input',()=>{b.prompt=pr.value;});pr.addEventListener('focus',()=>{sel=b;});pr.addEventListener('change',saveMeta);d.append(pr);const di=inches(b);const dims=el('div',(di?Math.round(di.w)+' × '+Math.round(di.h)+' in · '+sqft(di.w,di.h)+' sq ft':'size unknown (set scale)'),'dims');const x=el('span',' ✕','rm');x.style.cursor='pointer';x.addEventListener('click',()=>{boxes=boxes.filter(q=>q!==b);sel=null;boxes.forEach((q,i)=>q.n=i+1);draw();saveMeta();});dims.append(x);d.append(dims);
   if(check&&check.boxes){const c=check.boxes.find(c=>Number(c.n)===b.n);if(c){const cd=el('div',null,'chk '+(c.pass?'ok':'no'));cd.textContent=(c.pass?'Pass':'Over the limit')+(c.allowed_sqft?' · allowed ≤ '+c.allowed_sqft+' sq ft':c.allowed_w_in?' · allowed ≤ '+c.allowed_w_in+'×'+c.allowed_h_in+' in':'')+(c.notes?' — '+c.notes:'');if(!c.pass&&c.fit_w_in&&pxPerIn()){const fit=el('button','Shrink to fit → '+Math.round(c.fit_w_in)+'×'+Math.round(c.fit_h_in)+' in','sm');fit.type='button';fit.style.marginTop='4px';fit.addEventListener('click',()=>{const k=pxPerIn();const nw=c.fit_w_in*k/cv.width,nh=c.fit_h_in*k/cv.height;const cx=b.x+b.w/2,cy=b.y+b.h/2;b.w=nw;b.h=nh;b.x=cx-nw/2;b.y=cy-nh/2;c.pass=true;c.sqft=sqft(c.fit_w_in,c.fit_h_in);draw();saveMeta();});cd.append(el('br'),fit);}d.append(cd);}}
   side.append(d);}
  if(!boxes.length)side.append(el('div','No boxes yet.','hint'));
  if(check&&check.overall)side.append(el('div','Overall: '+(check.overall.combined_sqft||'')+' sq ft combined · '+(check.overall.count_ok?'count ok':'sign count over cap')+(check.overall.notes?' — '+check.overall.notes:''),'chk '+(check.overall.count_ok?'ok':'no')));
  if(renderUrl){side.append(el('h3','Render'));const im=el('img',null,'prev');im.src=renderUrl;side.append(im);}
  const steps=el('div',null,'steps');const msg=el('div',status,'hint');const setMsg=t=>{status=t;msg.textContent=t;};
  const mk=(label,fn,cls)=>{const b=el('button',label,cls||'sm');b.type='button';b.addEventListener('click',async()=>{b.disabled=true;const old=b.textContent;b.textContent=old+' …';try{await fn(b);}catch(e){setMsg('✕ '+e.message);}b.disabled=false;b.textContent=old;draw();});steps.append(b);return b;};
  mk('1 · Check the code (Claude)',async()=>{if(!boxes.length)throw Error('Draw at least one box.');const k=pxPerIn();const r=await call(DESIGN,'check',{id:j.id,boxes:boxes.map(b=>{const d=inches(b);return {n:b.n,prompt:b.prompt,w_in:d?d.w:0,h_in:d?d.h:0};}),scale:!!k});check=r.check;setMsg('Checked.');});
  mk('2 · Render into the photo (ChatGPT image)',async(btn)=>{if(!boxes.length)throw Error('Draw at least one box.');setMsg('Preparing image + mask…');
   // letterbox to an OpenAI size so image and mask match exactly
   const land=cv.width>=cv.height;const TW=land?1536:1024,TH=land?1024:1536;const s=Math.min(TW/cv.width,TH/cv.height);const dw=Math.round(cv.width*s),dh=Math.round(cv.height*s),ox=Math.floor((TW-dw)/2),oy=Math.floor((TH-dh)/2);
   const bc=document.createElement('canvas');bc.width=TW;bc.height=TH;const bx=bc.getContext('2d');bx.fillStyle='#808080';bx.fillRect(0,0,TW,TH);bx.drawImage(img,ox,oy,dw,dh);
   const mc=document.createElement('canvas');mc.width=TW;mc.height=TH;const mx=mc.getContext('2d');mx.fillStyle='#000';mx.fillRect(0,0,TW,TH);for(const b of boxes)mx.clearRect(ox+b.x*dw,oy+b.y*dh,b.w*dw,b.h*dh);
   const toFile=(c,name)=>new Promise(res=>c.toBlob(bl=>res(new File([bl],name,{type:'image/png'})),'image/png'));
   const tag=Date.now().toString(36);const baseP=await uploadFile(j,await toFile(bc,'design-base-'+tag+'.png'),'other',null,{event:false});const maskP=await uploadFile(j,await toFile(mc,'design-mask-'+tag+'.png'),'other',null,{event:false});
   setMsg('Rendering (30–60 s)…');const r=await call(DESIGN,'render',{id:j.id,base_path:baseP,mask_path:maskP,boxes:boxes.map(b=>{const d=inches(b);return {n:b.n,prompt:b.prompt,text:b.text||'',w_in:d?d.w:0,h_in:d?d.h:0};}),size:land?'1536x1024':'1024x1536'});
   // crop the letterbox padding back out, replace the stored render with the cropped one
   const ri=new Image();ri.crossOrigin='anonymous';await new Promise((res,rej)=>{ri.onload=res;ri.onerror=rej;ri.src=r.url;});const cc=document.createElement('canvas');cc.width=dw;cc.height=dh;cc.getContext('2d').drawImage(ri,ox,oy,dw,dh,0,0,dw,dh);
   const cropped=await toFile(cc,(j.business||'sign').replace(/[^\w]+/g,'_')+'_design_render.png');await uploadFile(j,cropped,'render',boxes.length===1?1:null,{event:false});
   renderUrl=URL.createObjectURL(cropped);lastRenderPath=r.path;setMsg('Rendered. Filed under Files → Render.');await refresh();
   const d=await api('get',{id:j.id});const pad=(d.job.files||[]).find(x=>x.path===r.path);if(pad)await api('file_delete',{file_id:pad.id});for(const pth of [baseP,maskP]){const t=(d.job.files||[]).find(x=>x.path===pth);if(t)await api('file_delete',{file_id:t.id});}await refresh();});
  mk('3 · File the design (Claude proposes → you confirm)',async()=>{const spec=boxes.map(b=>{const d=inches(b);return 'Sign '+b.n+': '+(b.prompt||'sign')+(d?' — '+Math.round(d.w)+' × '+Math.round(d.h)+' in ('+sqft(d.w,d.h)+' sq ft)':' — size not set');}).join('; ');mz.remove();openChat(j,null,null,'design-'+Date.now().toString(36),'Design: '+f.name,'A design was drawn on '+f.name+' and '+(renderUrl?'rendered':'not yet rendered')+'. Spec: '+spec+'. Code check: '+(check?JSON.stringify(check):'not run')+'. File this: Fill-out "Sign Design (Sizing)" with the spec, Design stage score (all signs drawn, inside the envelope; Kusha approval pending), the What\'s-happened line, and add the To-Do "Kusha: approve the design → pamphlet". Propose it; ask if anything is unclear.');});
  mk('4 · Pamphlet draft (PDF in the 599 format)',async()=>{setMsg('Building the PDF…');const signs=boxes.map(b=>{const d=inches(b);return {n:b.n,title:b.prompt||j.sign_kind||'Sign',w_in:d?d.w:0,h_in:d?d.h:0,price:null};});const r=await call(DESIGN,'pamphlet',{id:j.id,signs,check});setMsg('Pamphlet draft filed ('+r.pages+' pages).');await refresh();mz.remove();autoFile(j,'pamphlet',r.name);});
  const close=el('button','Close','ghost');close.type='button';close.style.marginTop='10px';close.addEventListener('click',()=>{saveMeta();mz.remove();});steps.append(close,msg);side.append(steps);
 }
 draw();
 const esc=e=>{if(e.key==='Escape'){saveMeta();mz.remove();window.removeEventListener('keydown',esc);}};window.addEventListener('keydown',esc);
}

/* ---------------- NEW JOB (side panel intake) ---------------- */
function openNewPanel(){
 closeChat();CUR=null;$panel.classList.add('on');$scrim.classList.add('on');$('popen').hidden=true;
 const w=el('div',null,'intake');w.append(el('h1','New job'),el('p','Only what you know right now. The card asks for the rest, one line at a time.','mute'));
 const f={};const mk=(label,key,type='text',ph='')=>{const l=el('label',label);let i;if(type==='textarea'){i=el('textarea');i.rows=3;}else if(type==='select'){i=el('select');for(const o of ['','Gas price sign — LED price changer','Pylon / monument faces','Channel letters','Cabinet sign','LED screen / display','Window / wall vinyl','Other'])i.append(Object.assign(el('option',o||'— sign type —'),{value:o}));}else{i=el('input');i.type=type;}i.placeholder=ph;l.append(i);w.append(l);f[key]=i;return i;};
 mk('Business','business','text','e.g. Amoco');mk('Sign address','address','text','street, city');mk('Customer name','client_name','text','who is paying');mk('Phone','client_phone','tel');mk('Email','client_email','email');mk('What they want','what_they_want','textarea','in your words — replace faces, new cabinet, LED or static, where it goes');mk('Sign type','sign_kind','select');
 const files=[];const dz=el('div','Drop photos / PDFs here (or click) — they upload once the job is created','dz');const pick=el('input');pick.type='file';pick.multiple=true;pick.hidden=true;pick.accept='.png,.jpg,.jpeg,.webp,.gif,.pdf';dz.addEventListener('click',()=>pick.click());pick.addEventListener('change',()=>{files.push(...pick.files);dz.textContent=files.length+' file(s) ready';});
 dz.addEventListener('dragover',e=>{e.preventDefault();dz.classList.add('over');});dz.addEventListener('dragleave',()=>dz.classList.remove('over'));dz.addEventListener('drop',e=>{e.preventDefault();dz.classList.remove('over');files.push(...[...e.dataTransfer.files].filter(x=>/\.(png|jpe?g|webp|gif|pdf)$/i.test(x.name)));dz.textContent=files.length+' file(s) ready';});
 w.append(dz,pick);
 const row=el('div',null,'row');row.style.marginTop='14px';const b=el('button','Create job','primary');b.type='button';const c=el('button','Cancel','ghost');c.type='button';c.addEventListener('click',closePanel);const msg=el('span',null,'hint');row.append(b,c,msg);w.append(row);
 $pbody.replaceChildren(w);f.business.focus();
 b.addEventListener('click',async()=>{const d={};for(const k in f)d[k]=f[k].value.trim();if(!d.business){msg.textContent='Business name is required.';f.business.focus();return;}if(!d.address){msg.textContent='Sign address is required.';f.address.focus();return;}b.disabled=true;msg.textContent='Creating…';
  const fill=[['Client',d.client_name],['Email',d.client_email],['Phone',d.client_phone],['Business',d.business],['Address',d.address],['Sign Design (Sizing)',[d.sign_kind,d.what_they_want].filter(Boolean).join(' — ')],['Sign Cost (Our Cost)',''],['Customer Price (Their Cost)',''],['Lowest we can offer Customer',''],['Jurisdiction / Zoning',''],['Permit Office','']].map(([cat,v])=>({category:cat,complete:v||'',pending:v?'':(cat==='Sign Cost (Our Cost)'?'installer price':cat==='Jurisdiction / Zoning'||cat==='Permit Office'?'from the study':cat==='Sign Design (Sizing)'?'type · size · where, per sign':'needed')}));
  const todo=[{who:'Kusha',text:[!d.client_name&&'customer name',!d.client_phone&&!d.client_email&&'phone or email',!d.what_they_want&&'what they want (type, LED or static, where)','photos + measurements'].filter(Boolean).join(' · '),done:false},{who:'Claude',text:'study '+d.business+' — jurisdiction, parcel, zoning, sign code, permit path',done:false}];
  try{const r=await api('create',{...d,name:d.business,owner_now:'Kusha',next_action:'Kusha: answer the To Do lines; Claude runs the study',fill_out:fill,todo,event:'Job started from the intake: '+d.business+', '+d.address});
   if(files.length){msg.textContent='Uploading '+files.length+' file(s)…';const jid={id:r.id};for(const x of files){try{await uploadFile(jid,x,x.type.startsWith('image/')?'before':x.type==='application/pdf'?'pamphlet':'other',null);}catch(e){console.warn(e);}}}
   await loadBoard();history.pushState(null,'','/jobs.html?job='+encodeURIComponent(r.slug));$('popen').hidden=false;await openPanel(r.slug);}catch(e){msg.textContent=e.message;b.disabled=false;}});
}
$('fab').addEventListener('click',openNewPanel);
for(const a of $nav.querySelectorAll('a[data-view]'))a.addEventListener('click',e=>{e.preventDefault();if(a.dataset.view==='mail'&&MS.on){closeMail();return;}history.pushState(null,'',a.getAttribute('href'));load();});
window.addEventListener('popstate',()=>load());

/* ---------------- ROUTER ---------------- */
async function load(){
 const q=new URLSearchParams(location.search);const slug=q.get('job'),isNew=q.get('new'),isMail=q.get('mail');MS.on=false;
 for(const a of $nav.querySelectorAll('a[data-view]')){if((a.dataset.view==='today'&&!isNew&&!isMail)||(a.dataset.view==='new'&&isNew)||(a.dataset.view==='mail'&&isMail))a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');}
 if(!token()){say('Sign in on the homepage (Staff workspace), then open Jobs.');$view.replaceChildren();return;}
 if(isNew){$status.hidden=true;await loadBoard();return openNewPanel();}
 if(isMail){if(!JOBS.length)await loadBoard();return renderMailView();}
 closeMail();
 mailApi('threads',{folder:'inbox'}).then(r=>{const mn=$('mailn');if(mn)mn.textContent=r.unread?' '+r.unread:'';}).catch(()=>{});
 await loadBoard();
 if(slug)await openPanel(slug);
}
window.addEventListener('storage',e=>{if(e.key==='awl_session'||e.key===null)load();});window.addEventListener('keydown',e=>{if(e.key==='Escape'){if($chat.classList.contains('on'))closeChat();else if($panel.classList.contains('on'))closePanel();else if(MS.on)closeMail();}});load();
