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
const permitOfficeDrafts=new Map();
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
 const key=permitDraftKey(p,s);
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
  try{await navigator.clipboard.writeText(tmp);feedback.textContent=draft.attachment?'Draft text copied. Download and attach the PDF separately when sending.':'Draft copied. Nothing was sent.';}catch{feedback.textContent='Clipboard unavailable. Select and copy the subject or message manually.';}
 });
 const attachment=el('div',null,'permit-draft-attachment');
 draft.refreshAttachment=()=>{attachment.replaceChildren();if(!draft.attachment)return;const latest=designFiles.get(p.project||p.title);const older=!!latest&&draft.attachment.version<latest.version;const name=el('span','Attached in this tab: '+draft.attachment.name+(older?' · A newer PDF is available in Design & PDF.':''));const remove=el('button','Remove PDF');remove.type='button';remove.addEventListener('click',()=>{delete draft.attachment;draft.refreshAttachment();});const copyPdf=el('button','Download attached PDF');copyPdf.type='button';copyPdf.addEventListener('click',()=>{const old=URL.createObjectURL(draft.attachment.blob);const link=el('a');link.href=old;link.download=draft.attachment.name;attachment.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(old),30000);});attachment.append(name,copyPdf,remove);};draft.refreshAttachment();
 const buttons=el('div',null,'permit-compose-actions');buttons.append(action,copy);d.append(attachment,buttons,feedback);box.append(d);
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


const designFiles=new Map();
// Prefer a stored office-task ID; older imports lack one.
const permitTransientKeys=new WeakMap();
let permitTransientSequence=0;
function permitTransientKey(row){
 if(!permitTransientKeys.has(row))permitTransientKeys.set(row,++permitTransientSequence);
 return permitTransientKeys.get(row);
}
function permitOfficeIdentity(s){
 const id=s.officeTaskId??s.office_task_id??s.id;
 if((typeof id==='string'&&id.trim())||(typeof id==='number'&&Number.isSafeInteger(id)))return JSON.stringify(['id',String(id)]);
 return JSON.stringify(['legacy',s.authority||'',s.name||'',s.address||'',[...(s.applicationIds||[])].map(String).sort()]);
}
function permitDraftKey(p,s){
 const project=p.project?['saved',p.project]:['tab',permitTransientKey(p)];
 const office=permitOfficeIdentity(s);
 // Ambiguous imported rows must not share a recipient or PDF.
 const duplicate=(p.sites||[]).filter(row=>permitOfficeIdentity(row)===office).length>1;
 return JSON.stringify([project,office,duplicate?permitTransientKey(s):null]);
}
function clearDesignFiles(){for(const file of designFiles.values())URL.revokeObjectURL(file.url);designFiles.clear();}
function renderTemplatePDF(host,p){
 const token=currentToken(),key=p.project||p.title;
 const form=el('form',null,'permit-pdf-form');
 const msg=el('p',null,'muted');msg.setAttribute('role','status');
 const field=(label,init,max,type='text')=>{
  const wrap=el('label',label),input=el('input');input.type=type;input.value=init;input.maxLength=max;input.required=true;wrap.append(input);form.append(wrap);return input;
 };
 host.append(el('h3','Monument sign PDF'),el('p','Design A · editable layout concept with a placeholder emblem. Not a permit drawing.','muted'));
 const name=field('Project name',String(p.title||'').slice(0,58),58);
 const line1=field('Sign text, line 1','',52);
 const line2=field('Sign text, line 2','',52);
 const color=field('Sign face color','#fecc03',7,'color');
 const button=el('button','Generate PDF');button.type='submit';form.append(button);
 const result=el('div',null,'permit-pdf-result');
 host.append(form,msg,result);
 let revision=0, active=false;
 function invalidate(){revision++;result.replaceChildren();msg.textContent='Generate a new PDF to apply changes.';}
 form.addEventListener('input',invalidate);
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(active||token!==currentToken())return;
  const at=++revision;
  const version=(designFiles.get(key)?.version||0)+1;
  const data={project:name.value,line1:line1.value,line2:line2.value,color:color.value,version};
  result.replaceChildren();active=true;button.disabled=true;msg.textContent='Generating PDF…';
  try {
   if(!window.AwlPermitDesign||!window.PDFLib||!window.fontkit)throw Error('PDF tools are unavailable. Refresh to retry.');
   const r=await fetch('/permit-assets/fonts.json');
   if(!r.ok)throw Error('Template fonts are unavailable.');
   const bytes=await window.AwlPermitDesign.generate(data,{PDFLib:window.PDFLib,fontkit:window.fontkit},await r.json());
   if(at!==revision||token!==currentToken()||!host.isConnected)return;
   const old=designFiles.get(key);if(old)URL.revokeObjectURL(old.url);
   const blob=new Blob([bytes],{type:'application/pdf'});
   const file={blob,version,url:URL.createObjectURL(blob),name:(data.project.trim().replace(/[^a-z0-9.-]+/gi,'-').replace(/^-+|-+$/g,'')||'Project')+'-monument-design-A-v'+version+'.pdf'};
   designFiles.set(key,file);
   for(const s of p.sites||[])permitDrafts.get(permitDraftKey(p,s))?.refreshAttachment?.();
   const open=el('a','Preview PDF');open.href=file.url;open.target='_blank';open.rel='noopener noreferrer';
   const save=el('a','Download PDF');save.href=file.url;save.download=file.name;
   result.append(open,save);
   if(p.sites?.length){
    const l=el('label','Permit office');const sel=el('select');
    const officeChoices=new Map();
    for(const s of p.sites){const officeKey=permitDraftKey(p,s);const o=el('option',s.authority+' · '+s.name+(s.applicationIds?.length?' · '+s.applicationIds.join(' / '):''));o.value=officeKey;officeChoices.set(officeKey,s);sel.append(o);}
    l.append(sel);result.append(l);
    const attach=el('button','Attach to draft');attach.type='button';
    const selectedDraft=()=>officeChoices.has(sel.value)?permitDrafts.get(sel.value):undefined;
    const syncAttach=()=>{const draft=selectedDraft();const current=draft?.attachment;
      attach.textContent=current?.version===file.version?'PDF attached':current?'Replace attachment':'Attach to draft';attach.disabled=!draft||current?.version===file.version;};
    sel.addEventListener('change',syncAttach);syncAttach();
    attach.addEventListener('click',()=>{
      if(token!==currentToken()||at!==revision||!host.isConnected)return;
      const s=officeChoices.get(sel.value), draft=selectedDraft();
      if(!s||!draft||permitDraftKey(p,s)!==sel.value)return;
      draft.attachment={name:file.name,blob:file.blob,version:file.version};
      draft.refreshAttachment?.();syncAttach();
      msg.textContent='Attached to the '+s.authority+' draft in this tab. Nothing was sent.';
    });result.append(attach);
   }
   msg.textContent='PDF ready. Preview before attaching.';
  }catch(error){if(at===revision&&token===currentToken())msg.textContent=error instanceof Error?error.message:'Could not generate the PDF.';}
  finally{active=false;button.disabled=false;}
 });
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
  if(!refs.length)gallery.append(el('p',p.origin==='staff-new-sign'?'No file references for this project yet.':'No file references in this import.','muted'));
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
 const generator=el('section',null,'card');renderTemplatePDF(generator,p);host.append(generator,label,note,info,gallery);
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
function permitNewSignMatchKey(value){return String(value||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();}
function permitNewSignSuggestions(title,list){
 const key=permitNewSignMatchKey(title);
 return key?list.filter(p=>permitNewSignMatchKey(p.title)===key):[];
}
function permitOfficeSiteAddress(project){
 return project.origin==='staff-new-sign'&&typeof project.address==='string'?project.address:'';
}
async function permitNewSignAttemptKey(token,title,address){
 const input=new TextEncoder().encode(JSON.stringify(['permit-sign-retry-v1',token,title,address]));
 const digest=await crypto.subtle.digest('SHA-256',input);
 return 'permit-new-sign-retry:'+Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
}
function renderWorkspace(list,{canCreate=false,selectedId='',message=''}={}){
 const counts=new Map();
 const normalize=s=>String(s||'').trim().toLocaleLowerCase();
 for(const p of list){const k=normalize(p.title);counts.set(k,(counts.get(k)||0)+1);}
 const searchLabel=el('label',null,'permit-project-pick');const search=el('input');search.type='search';search.maxLength=120;search.placeholder='Project or address';
 searchLabel.append(el('span','Find a project'),search);
 const picker=el('label',null,'permit-project-pick');picker.append(el('span','Project'));const select=el('select');picker.append(select);
 const job=el('div');const notice=el('p',message,'muted');notice.setAttribute('role','status');
 projects.append(notice);
 if(canCreate){
  const form=el('form',null,'permit-composer');form.hidden=true;
  const launch=el('button','New Sign');launch.type='button';launch.setAttribute('aria-expanded','false');launch.setAttribute('aria-controls','permit-new-sign');form.id='permit-new-sign';
  const field=(title,max)=>{const label=el('label',null,'permit-compose-field'),input=el('input');input.required=true;input.maxLength=max;label.append(el('span',title),input);form.append(label);return input;};
  const title=field('Project name',120),address=field('Site address',240);
  const submit=el('button','Create project');submit.type='submit';const cancel=el('button','Cancel');cancel.type='button';
  const status=el('p',null,'muted');status.setAttribute('role','status');
  const suggestions=el('div',null,'muted');
  function updateSuggestions(){
   suggestions.replaceChildren();const matches=permitNewSignSuggestions(title.value,list);
   if(!matches.length)return;
   suggestions.append(el('p','Projects with this exact name. Open one below, or create a separate project.'));
   const found=el('ul');
   for(const p of matches){
    const item=el('li'),existing=el('button','Open '+p.title);existing.type='button';
    const ref=String(p.project||'').slice(-8);
    const details=p.origin==='staff-new-sign'?(permitOfficeSiteAddress(p)||'Site address not recorded'):'Imported from Notion';
    existing.setAttribute('aria-label','Open '+p.title+' · '+details+(ref?' · Ref '+ref:''));
    item.append(existing,el('span',' · '+details+(ref?' · Ref '+ref:'')));
    existing.addEventListener('click',()=>{
     projects.replaceChildren();
     renderWorkspace(list,{canCreate:true,selectedId:p.project,message:'Opened existing project.'});
     projects.querySelector('select')?.focus();
    });
    found.append(item);
   }
   suggestions.append(found);
  }
  title.addEventListener('input',updateSuggestions);
  form.append(suggestions,submit,cancel,status);
  const attempts=new Map();
  const toggle=on=>{form.hidden=!on;launch.setAttribute('aria-expanded',String(on));if(on)title.focus();else launch.focus();};
  launch.addEventListener('click',()=>toggle(form.hidden));
  cancel.addEventListener('click',()=>{form.reset();status.textContent='';updateSuggestions();toggle(false);});
  form.addEventListener('submit',async e=>{
   e.preventDefault();if(submit.disabled)return;
   const token=currentToken(),i=request;
   if(!token)return;
   if(!title.value.trim()||!address.value.trim()){status.textContent='Enter a project name and site address.';return;}
   title.disabled=address.disabled=submit.disabled=cancel.disabled=launch.disabled=true;status.textContent='Creating project…';
   try{
    const projectTitle=title.value.trim(),siteAddress=address.value.trim();
    const attemptKey=await permitNewSignAttemptKey(token,projectTitle,siteAddress);
    if(!form.isConnected||i!==request||currentToken()!==token)return;
    let requestId=attempts.get(attemptKey);
    if(!requestId){try{requestId=sessionStorage.getItem(attemptKey);}catch{}}
    if(!requestId)requestId=crypto.randomUUID();
    attempts.set(attemptKey,requestId);
    try{sessionStorage.setItem(attemptKey,requestId);}catch{}
    const clearAttempt=()=>{attempts.delete(attemptKey);try{sessionStorage.removeItem(attemptKey);}catch{}};
    const r=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,action:'create',requestId,title:projectTitle,address:siteAddress}),cache:'no-store'});
    if(!form.isConnected||i!==request||currentToken()!==token)return;
    if(r.status===401||r.status===403){status.textContent='Staff sign-in is required. Sign in again, then reopen Permits.';return;}
    const data=await r.json();
    if(!form.isConnected||i!==request||currentToken()!==token)return;
    if(!r.ok){
     if(r.status===400)clearAttempt();
     status.textContent=(r.status===400||r.status===409)&&typeof data.error==='string'?data.error:'Could not confirm the save. Retry with the same details.';return;
    }
    if(!/^[a-f0-9]{32}$/.test(data.project?.project||'')||!Array.isArray(data.project.sites)||typeof data.created!=='boolean')throw Error('Invalid save result');
    clearAttempt();
    const next=[...list.filter(p=>p.project!==data.project.project),data.project];
    if(permitResizeCleanup){permitResizeCleanup();permitResizeCleanup=null;}
    projects.replaceChildren();
    renderWorkspace(next,{canCreate:true,selectedId:data.project.project,message:data.created?'Draft sign project created.':'This submission was already saved. Opened its project.'});
    projects.querySelector('select')?.focus();
   }catch{if(form.isConnected&&i===request&&currentToken()===token)status.textContent='Could not confirm the save. Retry with the same details.';}
   finally{title.disabled=address.disabled=submit.disabled=cancel.disabled=launch.disabled=false;}
  });
  projects.append(launch,form);
 }
 projects.append(searchLabel,picker,job);
 const options=list.map((p,i)=>{
  const address=p.address||(p.sites||[]).find(s=>s.address)?.address||'';
  const ref=p.project?String(p.project).slice(-8):String(i+1);
  const duplicate=counts.get(normalize(p.title))>1;
  return {p,i,text:p.title+(duplicate?' · '+(address?address+' · ':'')+'Ref '+ref:''),key:normalize([p.title,address,ref].join(' '))};
 });
 function show(){
  job.replaceChildren();
  if(permitResizeCleanup){permitResizeCleanup();permitResizeCleanup=null;}
  const p=select.value!==''?list[Number(select.value)]:null;
  if(p)render(p,job);
  else job.append(el('p',options.length?'No matching projects. Try a shorter search.':'No permit projects yet.','muted'));
 }
 function filter(){
  const prior=select.value,q=normalize(search.value);select.replaceChildren();
  const matched=options.filter(o=>!q||o.key.includes(q));
  for(const o of matched){const opt=el('option',o.text);opt.value=String(o.i);select.append(opt);}
  select.disabled=!matched.length;
  const selected=selectedId&&matched.find(o=>o.p.project===selectedId);selectedId='';
  select.value=selected?String(selected.i):matched.some(o=>String(o.i)===prior)?prior:matched.length?String(matched[0].i):'';
  show();
 }
 search.addEventListener('input',filter);select.addEventListener('change',show);filter();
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

let permitResizeCleanup=null;
function render(source,job,initialPanel='overview') {
  const token=currentToken();
  const temporary=permitOfficeDrafts.get(source.project)||[];
  const p={...source,sites:[...(source.sites||[]),...temporary]};
  const wide=window.matchMedia('(min-width:1100px)');
  const nav=el('div',null,'permit-job-nav');nav.setAttribute('aria-label','Job sections');
  const desk=el('div',null,'permit-workbench');
  const sections={},buttons={};const open={outreach:initialPanel==='outreach',design:false};
  let center='overview',mobile=initialPanel;
  const order=[['outreach','← Outreach'],['overview','Overview'],['activity','Activity'],['design','Design & PDF →']];
  for(const [key,title] of order){
   const button=el('button',title);button.type='button';buttons[key]=button;nav.append(button);
   sections[key]=el('section',null,'permit-job-panel workbench-'+key);sections[key].setAttribute('aria-label',title.replace(/[←→]/g,'').trim());
   const id='permit-panel-'+key;sections[key].id=id;button.setAttribute('aria-controls',id);
   button.addEventListener('click',()=>{if(wide.matches){if(key in open)open[key]=!open[key];else center=key;mobile=key;}else{mobile=mobile===key&&(key in open)?center:key;if(!(key in open))center=key;else open[key]=mobile===key;}draw();});
  }
  const draw=()=>{
    const left=wide.matches&&open.outreach,right=wide.matches&&open.design;
    desk.dataset.side=left&&right?'both':left?'left':right?'right':'none';
    for(const k of Object.keys(sections)){
     const visible=wide.matches?(k in open?open[k]:k===center):k===mobile;
     sections[k].hidden=!visible;buttons[k].setAttribute('aria-pressed',String(visible));
     if(visible)sections[k].activate?.();
    }
  };
  if(permitResizeCleanup)permitResizeCleanup();
  wide.addEventListener('change',draw);permitResizeCleanup=()=>wide.removeEventListener('change',draw);
  desk.append(sections.outreach,sections.overview,sections.activity,sections.design);
  job.append(nav,desk);draw();
  const top=el('section',null,'card');top.append(el('h2',p.title),el('span',p.stage,'pill'),el('p','Deposit paid: '+p.deposit),el('p','Project stage is separate from each permit’s status.','muted'));sections.overview.append(top);
  if(p.address)top.append(el('p',p.address));
  const section=el('section');section.append(el('h3','Permit offices and email drafts'),el('p','Use the official forms and portal links to verify the office and recipient before drafting. Automatic contact lookup is not connected.','muted'));
  const grid=el('div',null,'grid');section.append(grid);
  for(const s of p.sites){
    const box=el('article',null,'card');box.append(el('h3',s.name),el('p',s.address),el('p',s.authority,'muted'));
    box.append(el('p',s.applicationIds.length?'Applications: '+s.applicationIds.join(' · '):'No application ID in the export.'));
    box.append(el('p','Current permit status was not exported. See dated activity.','muted'));
    if(s.contact)box.append(el('p','Permit contact: '+s.contact));
    addLink(box,s.form,s.formUrl);addLink(box,s.portal,s.portalUrl);renderPermitComposer(box,p,s);grid.append(box);
  }
  if(!p.sites.length)grid.append(el('p','No office is listed for this project yet. Add one to start an email draft or attach a PDF.','muted'));
  if(source.project&&token&&temporary.length<10){
    const form=el('form',null,'permit-composer');form.append(el('h4','Add a permit office for this tab'),el('p','This office and its draft stay in this tab. Nothing is saved to the project or sent.','muted'));
    const field=(title,limit,type='text',required=false)=>{const label=el('label',null,'permit-compose-field');const input=el('input');input.type=type;input.required=required;input.maxLength=limit;label.append(el('span',title),input);form.append(label);return input;};
    const office=field('Office name',120,'text',true),location=field('Project site address',240,'text',true),email=field('Office email (optional)',254,'email'),official=field('Official source link (optional)',500,'url');
    location.value=permitOfficeSiteAddress(source);
    const button=el('button','Add office');button.type='submit';const state=el('p',null,'muted');state.setAttribute('role','status');form.append(button,state);
    form.addEventListener('submit',e=>{
      e.preventDefault();
      if(!form.isConnected||currentToken()!==token)return;
      const name=office.value.trim(),address=location.value.trim(),contact=email.value.trim();let portalUrl='';
      if(!name||!address||name.length>120||address.length>240||contact.length>254||official.value.length>500){state.textContent='Enter the office name and site address.';return;}
      if(contact&&!email.validity.valid){state.textContent='Enter a valid office email or leave it blank.';return;}
      if(official.value.trim()){try{const u=new URL(official.value.trim());if(u.protocol!=='https:'||u.username||u.password)throw Error('invalid');portalUrl=u.href;}catch{state.textContent='Use an HTTPS link to the official source.';return;}}
      const offices=permitOfficeDrafts.get(source.project)||[];
      if(offices.length>=10)return;
      const item={officeTaskId:crypto.randomUUID(),authority:name,name,address,contact,applicationIds:[],portal:portalUrl?'Official source':'',portalUrl};
      permitOfficeDrafts.set(source.project,[...offices,item]);
      job.replaceChildren();
      render(source,job,'outreach');
      const composer=job.querySelectorAll('.permit-composer').item(p.sites.length);
      if(composer)composer.open=true;
    });
    section.append(form);
  }
  sections.outreach.append(section);
  const activity=cardDetails('Activity · '+p.events.length);activity.open=true;
  const list=el('ol');for(const event of [...p.events].reverse()) {
    const entry=el('li');const date=el('time',formatDate(event.date));date.dateTime=event.date;
    entry.append(date,event.applicationIds.length?el('small',' · '+event.applicationIds.join(' / ')):el('small',' · Project'),el('p',event.sourceText));list.append(entry);
  }
  activity.append(list,el('p',p.origin==='staff-new-sign'?'No imported Notion activity for projects created here.':'From the Notion job page. Separate discussion comments were not included.','muted'));sections.activity.append(activity);
  renderChecklist(sections.overview,p);
  const fields=cardDetails('Job fields · '+p.rows.length);const fieldGrid=el('div',null,'fields');
  for(const f of p.rows){const row=el('div',null,'field');row.append(el('strong',f.category),el('p','Complete: '+(f.complete||'Not provided')),el('p','Pending: '+(f.pending||'Not provided'),'muted'));fieldGrid.append(row);}
  fields.append(fieldGrid);sections.overview.append(fields);
  renderDesign(p,sections.design);
}
function currentToken(){try{return JSON.parse(localStorage.getItem('awl_session')||'null')?.token;}catch{return null;}}
let request=0;
async function load(){
  const i=++request;if(permitResizeCleanup){permitResizeCleanup();permitResizeCleanup=null;}projects.replaceChildren();retry.hidden=true;statusEl.hidden=false;
  const token=currentToken();if(token!==permitDraftToken){permitDrafts.clear();permitOfficeDrafts.clear();clearPermitFiles();clearArchiveFiles();clearDesignFiles();permitDraftToken=token;}if(!token){statusEl.textContent='Sign in to Atlanta Wholesale LED’s Staff workspace, then open Permits.';return;}
  statusEl.textContent='Checking staff access…';
  try{
    const r=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token}),cache:'no-store'});
    if(i!==request||currentToken()!==token)return;
    if(r.status===401||r.status===403){statusEl.textContent='Staff sign-in is required. Return to the homepage and sign in again.';return;}
    if(!r.ok)throw Error('Unavailable');
    const data=await r.json();if(i!==request||currentToken()!==token)return;
    if(!Array.isArray(data.projects))throw Error('Unavailable');
    if(!data.projects.length&&data.canCreate!==true){statusEl.textContent='No permit projects imported yet.';return;}
    renderWorkspace(data.projects,{canCreate:data.canCreate===true});statusEl.hidden=true;
  }catch{if(i!==request)return;projects.replaceChildren();statusEl.textContent='The permit workspace couldn’t load.';retry.hidden=false;}
}
retry.addEventListener('click',load);window.addEventListener('storage',e=>{if(e.key==='awl_session'||e.key===null)load();});window.addEventListener('pageshow',e=>{if(e.persisted)load();});load();
