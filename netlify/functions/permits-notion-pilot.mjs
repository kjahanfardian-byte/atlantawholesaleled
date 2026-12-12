const site = 'https://atlantawholesaleled.com';
const identityEndpoint = 'https://byqzgilixiyvcxcszjrv.supabase.co/functions/v1/awl-api';
const notionEndpoint = 'https://api.notion.com/v1';
const headers = {'Content-Type':'application/json', 'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff'};
const response = (status, body) => Response.json(body, {status, headers});
const id = value => typeof value === 'string' && /^(?:[a-f\d]{32}|[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})$/i.test(value) ? value.replaceAll('-', '').toLowerCase() : '';
const previewLimit=2000;
const fullText=parts=>Array.isArray(parts)?parts.map(part=>part?.plain_text??'').join(''):'';
const clipped=value=>value.length>previewLimit?value.slice(0,previewLimit-1)+'…':value;
const safeList = value => Array.isArray(value) ? value : [];
function fieldValue(label,property){
 const value=property?.[property.type];
 switch(property?.type){
  case 'status':case 'select':return value?.name;
  case 'title':case 'rich_text':return fullText(value);
  case 'number':case 'checkbox':return value == null ? '' : String(value);
  case 'date':return [value?.start,value?.end].filter(v=>typeof v==='string'&&v.length).join(' to ');
  case 'last_edited_time':
   return label==='Last edited time'&&typeof value==='string'&&Number.isFinite(Date.parse(value))?value:'';
  case 'multi_select':return safeList(value).map(v=>v.name).join(', ');
  default:return '';
 }
}
function fieldPreview(properties){
 if(!properties||typeof properties!=='object'||Array.isArray(properties))return {fields:null,status:'unavailable'};
 const rows=[];
 let partial=false;
 for(const [label,prop] of Object.entries(properties)){
  if(prop?.type==='files')continue; // Covered separately by the file preview.
  if(!prop||typeof prop.type!=='string'||!Object.hasOwn(prop,prop.type)){partial=true;continue;}
  const raw=prop[prop.type];
  const value=fieldValue(label,prop);
  const populated=Array.isArray(raw)?raw.length>0:raw!=null&&raw!=='';
  if(prop.has_more===true||(!value&&populated))partial=true;
  if(typeof value==='string'&&value.length){
   if(value.length>previewLimit||label.length>180)partial=true;
   rows.push({label:label.slice(0,180),value:clipped(value)});
  }
 }
 return {fields:rows.slice(0,40),status:partial||rows.length>40?'partial':'checked'};
}
function fileNames(page, blocks){
 const props=Object.values(page.properties??{}).flatMap(p=>p.type==='files'?safeList(p.files).map(f=>f?.name):[]);
 const files=blocks.flatMap(b=>['file','image','pdf','video','audio'].includes(b.type)?[b[b.type]?.name || fullText(b[b.type]?.caption) || b.type]:[]);
 return [...new Set([...props,...files].filter(v=>typeof v==='string'))];
}
export function makeHandler({env, request}) {
 return async function handle(req) {
  if(req.method!=='POST')return response(405,{error:'Unsupported method.'});
  if(new URL(req.url).origin!==site || req.headers.get('origin')!==site)return response(404,{error:'Not available here.'});
  const owner=env('AWL_PERSONAL_OWNER_EMAIL')?.trim().toLowerCase();
  const pilot=id(env('NOTION_PILOT_PROJECT_ID'));
  const key=env('NOTION_API_KEY');
  if(env('NOTION_PILOT_ENABLED')!=='1'||!key||!pilot||!owner)return response(404,{error:'Notion pilot is not enabled.'});
  if(req.headers.get('content-type')?.split(';')[0]!=='application/json')return response(415,{error:'Expected JSON.'});
  let body;
  try{
   const raw=await req.text();
   if(raw.length>4096)return response(413,{error:'Request is too large.'});
   body=JSON.parse(raw);
  }catch{return response(400,{error:'Invalid request.'});}
  if(!/^([\w-]{10,1500})\.([\w-]{43})$/.test(typeof body?.token==='string'?body.token:''))return response(401,{error:'Please sign in again.'});
  try{
   // Trust only the authenticated server result, not an email supplied by the browser.
   const auth=await request(identityEndpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'me',token:body.token}),redirect:'error',signal:AbortSignal.timeout(6000)});
   if(!auth.ok)return response(403,{error:'This Notion pilot is private.'});
   const account=await auth.json();
   if(typeof account.email!=='string'||account.email.trim().toLowerCase()!==owner)return response(403,{error:'This Notion pilot is private.'});
   if(id(body.projectId)!==pilot)return response(404,{error:'This project is not part of the Notion pilot.'});
   const viewId=id(env('NOTION_PILOT_VIEW_ID'));
   const notion=(path)=>request(notionEndpoint+path,{headers:{Authorization:'Bearer '+key,'Notion-Version':'2026-12-01'},redirect:'error',signal:AbortSignal.timeout(8000)});
   const optional=async(path)=>{
    try{const result=await notion(path);return result.ok?await result.json():null;}catch{return null;}
   };
   const res=await notion('/pages/'+pilot);
   if(!res.ok)return response(502,{error:'Notion did not return the selected page. Check the connection and page access.'});
   const page=await res.json();
   if(id(page.id)!==pilot||page.archived||page.in_trash)return response(404,{error:'The selected Notion page is not available.'});
   const [children,comments,view]=await Promise.all([optional('/blocks/'+pilot+'/children?page_size=30'),optional('/comments?block_id='+pilot+'&page_size=20'),viewId?optional('/views/'+viewId):null]);
   const blocks=Array.isArray(children?.results)?children.results:null;
   const notes=blocks?.map(b=>fullText(b[b.type]?.rich_text)).filter(Boolean)??null;
   const commentsList=Array.isArray(comments?.results)?comments.results.map(c=>({
    text:fullText(c.rich_text),date:typeof c.created_time==='string'?c.created_time:''
   })).filter(c=>c.text):null;
   const fields=fieldPreview(page.properties);
   const files=fileNames(page,blocks??[]);
   const nested=blocks?.some(b=>b.has_children);
   const blockScopeIncomplete=!blocks||nested||children.has_more;
   const status={
    fields:fields.status,
    notes:!blocks?'unavailable':blockScopeIncomplete||notes.some(x=>x.length>previewLimit)?'partial':'checked',
    comments:!commentsList?'unavailable':comments.has_more||commentsList.some(x=>x.text.length>previewLimit)?'partial':'checked',
    files:!blocks&&!files.length?'unavailable':blockScopeIncomplete||files.length>30||files.some(x=>x.length>200)?'partial':'checked'
   };
   return response(200,{url:'https://www.notion.so/'+pilot,
    fields:fields.fields,
    notes:notes?.map(clipped)??null,
    comments:commentsList?.map(c=>({...c,text:clipped(c.text)}))??null,
    files:status.files==='unavailable'?null:files.slice(0,30).map(x=>x.slice(0,200)),
    view:view&&typeof view.name==='string'?{name:view.name.slice(0,120),type:typeof view.type==='string'?view.type.slice(0,40):''}:null,
    status});
  }catch{return response(502,{error:"Couldn't verify the connection right now. Try again."});}
 };
}
export default makeHandler({env:name=>globalThis.Netlify?.env.get(name),request:(...args)=>fetch(...args)});
