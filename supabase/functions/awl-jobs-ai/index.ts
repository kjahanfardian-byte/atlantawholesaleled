// awl-jobs-ai — runs a To-Do task for a job with Claude (Anthropic API) and files the result back into awl_jobs.
// modes: "answer" (Kusha answered the task's question → Claude maps it into fields), "run" (Claude does the task itself, e.g. the study).
const origin = new Set(["https://atlantawholesaleled.com","https://www.atlantawholesaleled.com"]);
const enc=new TextEncoder();
const bytes=(s:string)=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
const jobFields=["name","business","jurisdiction","address","parcel","zoning","permit_office","permit_portal_url","client_name","client_phone","client_email","what_they_want","sign_kind","stage_no","stage_name","owner_now","next_action","feasibility_verdict","installer_price","total_cost","deposit_amount","deposit_paid","deposit_paid_on","payment_method","balance_paid_on","approval_email_date","landlord_ok","permit_status","permit_no","permit_submitted_on","permit_approved_on","install_date","installed","fill_out","code_findings","na_items","files_pending","last_ai_update"];
const STAGE_NAMES:Record<number,string>={1:"Intake",2:"Feasibility",3:"Design",4:"Pricing",5:"Approval · deposit · landlord",6:"Permit",7:"Build · install"};
const SYSTEM=`You are Claude, the single writer for Atlanta Wholesale LED's sign-job CRM (Kusha's company; Patrick reads; the Installer builds; ChatGPT only draws pamphlets). You keep one job card correct. Rules:
- Never guess an address, size, price, date or name. If something is missing, ask in "questions" and leave the field alone.
- Card name is "Business · Jurisdiction" (e.g. "599 Whitehall · Atlanta"). Set it once the jurisdiction is known.
- Stages (stage_no on the job is 1–14): 1 Intake · 2 Feasibility · 3 Design · 4–5 Pricing · 6–8 Approval, deposit, landlord · 9–10 Permit · 11–14 Build, install. Stage rows (awl_job_stages.stage_no 1–7) carry score/total; checklists: Intake/10 (client name · phone · email · business · address · sign type+size · before photos · measurement photos · logo/colors · existing signs), Feasibility/6 (parcel+zoning · code sections · size check · allowance math · permit path · verdict), Design/4, Pricing/3 (customer price · installer price · deposit split), Approval/4 (approval email sent · APPROVED date · deposit in · owner/landlord letter), Permit/5 (package · submitted date+# · corrections cleared · approved · sealed PDF), Build/4 (vectors+spec · building · install date · installed).
- N/A rule: when Kusha says something is not needed (LED screen → logo/colors; face swap / gas price sign → design; owner-occupied → landlord letter) drop it from the denominator, add it to na_items, and say so in one event line.
- Feasibility study (when the task is a study): find jurisdiction (city or unincorporated county), parcel and zoning from the county GIS / tax assessor, the sign ordinance sections that apply to THIS sign type, allowance math, whether a permit is needed (face swaps often need confirmation; electrical permit for any illuminated sign; verify the permit address against the tax assessor), the permit office + portal, fees if published. Write code_findings {prepared:"M/D/YYYY", bullets:[{label,text}], sources:[{label,url}]} with real URLs, set feasibility_verdict, and ask Kusha anything that only the site can answer.
- What's happened lines are plain English, no field names, one sentence.
- Say-this lists on a stage are the exact things Kusha should say or do next, in order.
Return ONLY a JSON object (no prose, no code fences) with keys:
{"fields":{...only job fields you are changing...},"stages":[{"stage_no":1-7,"score":n,"total":n,"na":bool,"say_this":[...optional...]}],"todo_done":[indices of todo items now complete],"todo_add":[{"who":"Kusha|Claude|ChatGPT|Installer|Customer","text":"..."}],"event":"one plain-English line for What's happened (or empty)","questions":["things Kusha must answer, if any"],"reply":"one or two sentences to Kusha about what you did"}`;

Deno.serve(async (req:Request)=>{
 const site=req.headers.get("Origin")||"";
 const h:Record<string,string>={"Cache-Control":"private, no-store","Content-Type":"application/json","Vary":"Origin","X-Content-Type-Options":"nosniff"};
 if(origin.has(site))Object.assign(h,{"Access-Control-Allow-Origin":site,"Access-Control-Allow-Headers":"content-type, x-awl-key","Access-Control-Allow-Methods":"POST, OPTIONS"});
 const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:h});
 if(site&&!origin.has(site))return reply({error:"Origin not allowed"},403);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:h});
 if(req.method!=="POST")return reply({error:"POST required"},405);
 const unauth=()=>reply({error:"Staff sign-in required"},401);
 const body=await req.text(); if(body.length>60000)return reply({error:"Too large"},413);
 let data:any; try{data=JSON.parse(body);}catch{return reply({error:"Bad JSON"},400);}
 const base=Deno.env.get("SUPABASE_URL"), service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!base||!service)return reply({error:"Configuration unavailable"},503);
 const sb=(path:string,init:RequestInit={})=>fetch(base+"/rest/v1/"+path,{...init,headers:{apikey:service,Authorization:"Bearer "+service,"Content-Type":"application/json",...(init.headers||{})},cache:"no-store"});
 const read=async(path:string)=>{const r=await sb(path);if(!r.ok)throw Error("read "+path+" "+r.status);return r.json();};
 const write=async(path:string,method:string,payload:unknown,prefer="return=minimal")=>{const r=await sb(path,{method,body:JSON.stringify(payload),headers:{Prefer:prefer}});if(!r.ok)throw Error("write "+path+" "+r.status+" "+await r.text());return prefer.includes("representation")?r.json():null;};
 const settings=Object.fromEntries((await read("awl_settings?select=key,value&key=in.(session_secret,admin_email,jobs_api_key,anthropic_api_key,ai_model)")).map((r:{key:string,value:string})=>[r.key,r.value]));
 // auth
 let authed=false;const key=req.headers.get("x-awl-key")||data.key;
 if(typeof key==="string"&&settings.jobs_api_key&&key===settings.jobs_api_key)authed=true;
 if(!authed){try{const token=data.token;if(typeof token!=="string"||!/^([\w-]{10,1500})\.([\w-]{43})$/.test(token))return unauth();const [p,s]=token.split(".");const identity=JSON.parse(new TextDecoder().decode(bytes(p)));if(typeof identity.email!=="string"||!Number.isFinite(identity.exp)||identity.exp<=Date.now())return unauth();if(!settings.session_secret||!settings.admin_email||identity.email.toLowerCase()!==settings.admin_email.toLowerCase())return unauth();const k=await crypto.subtle.importKey("raw",enc.encode(settings.session_secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);if(!await crypto.subtle.verify("HMAC",k,bytes(s),enc.encode(p)))return unauth();}catch{return unauth();}}
 if(!settings.anthropic_api_key)return reply({error:"No Anthropic API key saved yet. Add awl_settings.anthropic_api_key."},503);
 try{
  const id=String(data.id||"");if(!/^[a-f0-9-]{36}$/.test(id))return reply({error:"Bad job id"},400);
  const [job]=await read("awl_jobs?select=*&id=eq."+id);if(!job)return reply({error:"Job not found"},404);
  const stages=await read("awl_job_stages?select=stage_no,name,score,total,na,owner,say_this&job_id=eq."+id+"&order=stage_no.asc");
  const files=await read("awl_job_files?select=kind,sign_no,name&job_id=eq."+id);
  const events=await read("awl_job_events?select=at,text&job_id=eq."+id+"&order=at.desc,created_at.desc&limit=20");
  const todo=Array.isArray(job.todo)?job.todo:[];
  const idx=Number(data.task_index);const task=Number.isInteger(idx)?todo[idx]:null;
  const mode=data.mode==="run"?"run":"answer";
  const answer=typeof data.answer==="string"?data.answer.trim().slice(0,6000):"";
  if(mode==="answer"&&!answer&&!task)return reply({error:"Nothing to do"},400);
  const context={job:Object.fromEntries(Object.entries(job).filter(([k])=>!["id","slug","created_at","updated_at","notion_page_id"].includes(k))),stages,files,recent_events:events,todo:todo.map((t:any,i:number)=>({index:i,...t})),today:new Date().toISOString().slice(0,10)};
  const user=mode==="run"
   ?`Do this task yourself now and file the result.\nTASK (index ${idx}): ${task?(task.who?task.who+": ":"")+task.text:String(data.text||"")}\n\nJOB CONTEXT:\n${JSON.stringify(context)}`
   :`Kusha answered a task. File the answer into the right fields, rescore, log one line, and ask follow-ups only if truly needed.\nTASK (index ${idx}): ${task?(task.who?task.who+": ":"")+task.text:"(free-form)"}\nKUSHA'S ANSWER: ${answer}\n\nJOB CONTEXT:\n${JSON.stringify(context)}`;
  const model=settings.ai_model||"claude-sonnet-5-5";
  const call=async(withSearch:boolean)=>fetch("https://api.anthropic.com/v1/messages",{method:"POST",headers:{"x-api-key":settings.anthropic_api_key,"anthropic-version":"2023-06-01","content-type":"application/json"},body:JSON.stringify({model,max_tokens:4000,system:SYSTEM,messages:[{role:"user",content:user}],...(withSearch?{tools:[{type:"web_search_20250305",name:"web_search",max_uses:8}]}:{})})});
  let r=await call(mode==="run");
  if(!r.ok&&mode==="run"){r=await call(false);}
  if(!r.ok)return reply({error:"AI request failed",detail:(await r.text()).slice(0,300)},502);
  const out=await r.json();
  const text=(out.content||[]).filter((c:any)=>c.type==="text").map((c:any)=>c.text).join("\n");
  const m=text.match(/\{[\s\S]*\}/);if(!m)return reply({error:"AI returned no JSON",detail:text.slice(0,300)},502);
  let plan:any;try{plan=JSON.parse(m[0]);}catch{return reply({error:"AI JSON unreadable",detail:m[0].slice(0,300)},502);}
  // apply
  const fields:Record<string,unknown>={};for(const k of jobFields)if(plan.fields&&k in plan.fields)fields[k]=plan.fields[k];
  let newTodo=todo.map((t:any)=>({...t}));
  if(Array.isArray(plan.todo_done))for(const i of plan.todo_done)if(newTodo[i])newTodo[i].done=true;
  if(Array.isArray(plan.todo_add))for(const t of plan.todo_add)if(t&&typeof t.text==="string")newTodo.push({who:String(t.who||""),text:t.text.slice(0,300),done:false});
  if(Array.isArray(plan.questions))for(const q of plan.questions)if(typeof q==="string"&&q.trim()&&!newTodo.some((t:any)=>t.text===q))newTodo.push({who:"Kusha",text:q.trim().slice(0,300),done:false});
  fields.todo=newTodo;fields.last_ai_update=new Date().toISOString().slice(0,16).replace("T"," ")+" · Claude · "+(mode==="run"?"ran":"filed")+" task "+(task?task.text.slice(0,60):"");
  await write("awl_jobs?id=eq."+id,"PATCH",fields);
  if(Array.isArray(plan.stages))for(const s of plan.stages){const n=Number(s.stage_no);if(!(n>=1&&n<=7))continue;const row:any={job_id:id,stage_no:n,name:STAGE_NAMES[n]};for(const k of ["score","total","na","say_this"])if(k in s)row[k]=s[k];await write("awl_job_stages?on_conflict=job_id,stage_no","POST",row,"resolution=merge-duplicates,return=minimal");}
  if(typeof plan.event==="string"&&plan.event.trim())await write("awl_job_events","POST",{job_id:id,text:plan.event.trim().slice(0,500)});
  return reply({ok:true,reply:plan.reply||"",questions:plan.questions||[],changed:Object.keys(fields)});
 }catch(e){return reply({error:"AI task failed",detail:String(e?.message||e).slice(0,300)},503);}
});
