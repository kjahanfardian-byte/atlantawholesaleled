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
function render(p) {
  const top=el('section',null,'card');top.append(el('h2',p.title),el('span',p.stage,'pill'),el('p','Deposit paid: '+p.deposit),el('p','Project stage is separate from each permit’s status.','muted'));projects.append(top);
  const section=el('section');section.append(el('h3','Sites and permit applications'));
  const grid=el('div',null,'grid');section.append(grid);
  for(const s of p.sites){
    const box=el('article',null,'card');box.append(el('h3',s.name),el('p',s.address),el('p',s.authority,'muted'));
    box.append(el('p',s.applicationIds.length?'Applications: '+s.applicationIds.join(' · '):'No application ID in the export.'));
    box.append(el('p','Current permit status was not exported. See dated activity.','muted'));
    if(s.contact)box.append(el('p','Permit contact: '+s.contact));
    addLink(box,s.form,s.formUrl);addLink(box,s.portal,s.portalUrl);grid.append(box);
  }
  projects.append(section);
  const activity=cardDetails('Activity · '+p.events.length);activity.open=true;
  const list=el('ol');for(const event of [...p.events].reverse()) {
    const entry=el('li');const date=el('time',formatDate(event.date));date.dateTime=event.date;
    entry.append(date,event.applicationIds.length?el('small',' · '+event.applicationIds.join(' / ')):el('small',' · Project'),el('p',event.sourceText));list.append(entry);
  }
  activity.append(list,el('p','From the Notion job page. Separate discussion comments were not included.','muted'));projects.append(activity);
  const checklist=cardDetails('Checklist · '+p.check.length);const tasks=el('ul');
  for(const c of p.check)tasks.append(el('li',c.label+' · '+(c.done?'Done':'Open')));
  checklist.append(tasks);projects.append(checklist);
  const fields=cardDetails('Job fields · '+p.rows.length);const fieldGrid=el('div',null,'fields');
  for(const f of p.rows){const row=el('div',null,'field');row.append(el('strong',f.category),el('p','Complete: '+(f.complete||'Not provided')),el('p','Pending: '+(f.pending||'Not provided'),'muted'));fieldGrid.append(row);}
  fields.append(fieldGrid);projects.append(fields);
  const files=cardDetails('Document references · '+p.refs.length);const refs=el('ul');
  for(const f of p.refs){const li=el('li',f.label);if(f.label!==f.path.split('/').pop())li.append(el('small',' · '+f.path.split('/').pop()));refs.append(li);}
  files.append(el('p','Files are listed from the export. The actual PDFs and images were not uploaded.','muted'),refs);projects.append(files);
}
function currentToken(){try{return JSON.parse(localStorage.getItem('awl_session')||'null')?.token;}catch{return null;}}
let request=0;
async function load(){
  const i=++request;projects.replaceChildren();retry.hidden=true;statusEl.hidden=false;
  const token=currentToken();if(!token){statusEl.textContent='Sign in to Atlanta Wholesale LED’s Staff workspace, then open Permits.';return;}
  statusEl.textContent='Checking staff access…';
  try{
    const r=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token}),cache:'no-store'});
    if(i!==request||currentToken()!==token)return;
    if(r.status===401||r.status===403){statusEl.textContent='Staff sign-in is required. Return to the homepage and sign in again.';return;}
    if(!r.ok)throw Error('Unavailable');
    const data=await r.json();if(i!==request||currentToken()!==token)return;
    if(!Array.isArray(data.projects))throw Error('Unavailable');
    if(!data.projects.length){statusEl.textContent='No permit projects imported yet.';return;}
    for(const p of data.projects)render(p);statusEl.hidden=true;
  }catch{if(i!==request)return;projects.replaceChildren();statusEl.textContent='The permit workspace couldn’t load.';retry.hidden=false;}
}
retry.addEventListener('click',load);window.addEventListener('storage',e=>{if(e.key==='awl_session'||e.key===null)load();});window.addEventListener('pageshow',e=>{if(e.persisted)load();});load();
