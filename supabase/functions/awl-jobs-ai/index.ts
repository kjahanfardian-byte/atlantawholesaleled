// awl-jobs-ai — AI side-chat for a job's To-Do lines (Claude via Anthropic, ChatGPT via OpenAI), proposals you approve, email drafts you send.
// actions: chat (converse; may return a proposal), apply (write an approved proposal), send_email, inbox (mail matched to the job)
const origin = new Set(["https://atlantawholesaleled.com","https://www.atlantawholesaleled.com"]);
const enc=new TextEncoder();
const bytes=(s:string)=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
const jobFields=["name","business","jurisdiction","address","parcel","zoning","permit_office","permit_portal_url","client_name","client_phone","client_email","what_they_want","sign_kind","stage_no","stage_name","owner_now","next_action","feasibility_verdict","installer_price","total_cost","deposit_amount","deposit_paid","deposit_paid_on","payment_method","balance_paid_on","approval_email_date","landlord_ok","permit_status","permit_no","permit_submitted_on","permit_approved_on","install_date","installed","fill_out","code_findings","na_items","files_pending","last_ai_update","must"];
const STAGE_NAMES:Record<number,string>={1:"Intake",2:"Feasibility",3:"Design",4:"Pricing",5:"Approval · deposit · landlord",6:"Permit",7:"Build · install"};
// Must-have prompts — one per AI-produced item on the checklist. The page sends "@must:<key>"; the server swaps in the text below.
const SIG="Patrick Patel / Atlanta LED Wholesale LLC / 1810 Auger Dr Ste A, Tucker GA 30084 / 678-462-8061 / futureledsigns1810@gmail.com";
const PROMPTS:Record<string,{who:"claude"|"chatgpt";text:string}>={
 findings:{who:"claude",text:`FEASIBILITY STUDY — do it now with web search, for this job's address.
1. Jurisdiction: is the address inside a city or in unincorporated county? Check the county GIS / city-limits map and cite the page.
2. Parcel + zoning: from the county tax assessor / qPublic / GIS — parcel ID, owner of record, zoning district. Cite.
3. Ordinance: find that jurisdiction's sign ordinance and the sections that govern THIS sign type (sign_kind / what_they_want): definitions (is it an "electronic sign"?), allowed area / height / count for the zoning district, LED rules (dwell time, brightness, distance to residential), nonconforming-sign rules, whether a sign permit is required, whether a separate electrical permit is required. Quote section numbers.
4. Allowance math: with the measured or requested size, compute sq ft per sign and combined, compare to the allowance, and say pass / shrink-to-fit (give the fit size) / variance.
5. Permit path: office name, portal URL, application form link, fee, what the application requires (drawings with dimensions, site plan, owner authorization, business license, electrical), typical review time.
6. Verdict: Fits / Fits with changes / Does not fit — one line why.
Then END with a proposal: fields {jurisdiction, parcel, zoning, permit_office, permit_portal_url, feasibility_verdict, code_findings:{prepared:"M/D/YYYY", bullets:[{label,text}] in the order above (6–10 bullets, numbers and section cites inside), sources:[{label,url}] — every URL you actually opened}}, fill_out rows "Jurisdiction / Zoning" and "Permit Office" filled, stages:[{stage_no:2,score:n,total:6}], event (one plain sentence), todo_add for the next move (usually Claude: county code-question email, or Kusha: measurements). ALWAYS propose what you verified, even when some steps are blank: write unverified items into the bullets as "not verified — <why>", leave those job fields out, score stage 2 by what is verified, and add todo_add [{who:"Kusha",text:"parcel + zoning from <county> qPublic/GIS: <link>"}] for anything you could not read (search only returns excerpts, so assessor pages often need a human click). Only if the address itself is missing, ask for it in a numbered list and propose nothing.`},
 county_email:{who:"claude",text:`COUNTY CODE-QUESTION EMAIL. Find the permit / zoning office email for this jurisdiction (from the code findings, permit_office, or the office website — cite it). Write the email in Kusha's fixed format and nothing else:
"Hello," — then ONE paragraph: we're a sign contractor working on [the existing business/site] at [full address] (PIN [parcel], zoned [zoning]); the owner would like to [exact scope — say what stays the same]; before we submit a permit application, could you help clarify a few things? — then about six numbered questions, one per line, each tied to the specific section from the code findings and tailored to what must be known before filing: (1) which definition/section the sign falls under; (2) the threshold that decides permit vs variance and whether a variance is the only path; (3) effect on the existing sign's legal-nonconforming status; (4) sign stipulations from the parcel's rezoning case, by case number, if any; (5) current permit fee and whether a separate electrical permit is needed; (6) variance application and timeline if one is needed. Close "Thanks for your help." then the signature block on separate lines: ${SIG}.
Cite only sections already in the code findings. If the findings are empty, say "run the study first" and propose nothing.
END with a proposal: email {to, subject:"Sign permit question — <address> (PIN <parcel>)", body}, todo_add [{who:"Claude",text:"file the county reply when it lands"}], event "Code-question email drafted for <office>".`},
 pamphlet:{who:"chatgpt",text:`DESIGN PAMPHLET — readiness check. The pamphlet is produced by the Build design tool on the before photo (draw boxes → code check → render → 4 · Pamphlet draft) in the 599 Whitehall format: cover (renders, prepared by / for, project total), one page per sign (render, type, W × H in + sq ft, quote, cabinet / mounting), Code & notes, Combined area & pricing with the allowance check, Remaining inputs, Evidence. The render step uses this spec: photorealistic exterior signage installed on the real building in the drawn boxes only, matching perspective, lighting and shadows, sized to the inches on each box, no text other than the sign text.
Check what this job already has: (1) before photos, (2) measurement photos with a scale line, (3) design renders with box sizes in inches, (4) a code check against the findings, (5) installer price and customer price, (6) business name and sign text exactly as the customer wants them.
Reply with a numbered list of what is still missing and who supplies it; for anything the tool makes, say "open Build design on the before photo". If nothing is missing, say so and END with a proposal: todo_add [{who:"ChatGPT",text:"pamphlet draft — run 4 · Pamphlet draft in Build design"}], event "Pamphlet inputs complete".`},
 quote_email:{who:"claude",text:`QUOTE EMAIL to the customer. From the card: client_name, business, each sign (type, W × H in, sq ft) from the renders / spec, total_cost, deposit_amount (50% unless the card says otherwise), what the price includes (design, permit handling, fabrication, installation), lead time if known. Write 6–10 lines in Patrick's voice: friendly, specific, the design pamphlet is attached, ask them to reply APPROVED to start, deposit by Zelle / check / QuickBooks invoice, balance before install. Subject "Sign proposal — <business>". Sign "Patrick Patel · Atlanta Wholesale LED · (678) 462-8061".
If total_cost or the sign sizes are missing, ask in a numbered list and propose nothing.
END with a proposal: email {to: client_email, subject, body}, todo_add [{who:"Customer",text:"reply APPROVED + send the deposit"}], event "Quote emailed to <client_name> — $<total>".`},
 landlord:{who:"claude",text:`LANDLORD AUTHORIZATION. Draft (a) the one-page letter: property owner of record (from the parcel / code findings), property address, tenant business, the sign described with type, sizes and location, the sentence "I, as owner of the property, authorize Atlanta Wholesale LED to install the sign described above on behalf of the tenant", signature / printed name / date / notary block; and (b) a short email to the customer asking them to have the landlord sign and notarize it and send it back. If the owner of record is unknown, ask in a numbered list and propose nothing.
END with a proposal: email {to: client_email, subject:"Landlord authorization for the sign — <address>", body (the letter text pasted below the email, separated by a line of dashes)}, todo_add [{who:"Customer",text:"signed + notarized landlord letter"}], event "Landlord authorization letter sent to <client_name>".`},
 license:{who:"claude",text:`BUSINESS LICENSE REQUEST. Short email to the customer (4–6 lines): the <jurisdiction> sign permit application requires a copy of the current business license / occupational tax certificate for <business> at <address>; ask them to reply with a photo or PDF; if the county also asks for the applicant's ID or the lease, say so. Sign "Patrick Patel · Atlanta Wholesale LED · (678) 462-8061".
END with a proposal: email {to: client_email, subject:"Business license needed for the sign permit — <business>", body}, todo_add [{who:"Customer",text:"business license / occupational tax certificate"}], event "Asked <client_name> for the business license".`},
 permit_package:{who:"claude",text:`PERMIT PACKAGE. From the code findings (permit office, application form, required attachments) and the files on this job, do three things:
1. HAVE / MISSING — a numbered list of every attachment the application requires (drawings with dimensions, measured elevation, renders, spec sheet, site plan, owner authorization, business license, electrical, fee) marked HAVE (name the file) or MISSING (who supplies it).
2. APPLICATION ANSWERS — the filled answers block for the county form: applicant Atlanta Wholesale LED, 1810 Auger Dr Ste A, Tucker GA 30084, 678-462-8061, futureledsigns1810@gmail.com; property owner; site address; parcel; zoning; business; sign type; dimensions and area per sign; height; illumination; electrical; estimated cost; contractor-license and signature fields left for Patrick.
3. SUBMIT — fee, portal or counter, and typical review time.
END with a proposal: todo_add one line per MISSING item for the right person, fields {permit_status:"Not Submitted"} (or "Ready to Submit" if nothing is missing), event "Permit package assembled — N items missing".`},
 followup:{who:"claude",text:`PERMIT FOLLOW-UP. Using permit_no, permit_submitted_on and permit_office (find the office email from the findings if needed), write a polite status check, 4–6 lines: application number, site address, submitted date, ask whether anything is needed from us, thank them. Signature block: ${SIG}.
END with a proposal: email {to, subject:"Status check — sign permit <permit_no>, <address>", body}, todo_add [{who:"Claude",text:"follow up again in 4 business days if no reply"}], event "Followed up with <office> on permit <permit_no>".`},
 spec:{who:"chatgpt",text:`SPEC SHEET for the installer. From the pamphlet, the measurement files (their meta holds the lines and inches), the renders (box sizes) and what_they_want, write the fabrication spec. For each sign, numbered: type; face W × H in; overall cabinet W × H × D in; mounting (wall / raceway / pylon / pole / monument) and install height; illumination (LED, white or RGB, color temperature) and faces (polycarbonate / acrylic / flex); colors and text / artwork exactly as the customer wants; electrical (120 V circuit, disconnect, photocell); the code limits that apply (max sq ft, height, dwell time). Then "Missing before fabrication" — numbered, with who supplies it.
END with a proposal: todo_add [{who:"Installer",text:"confirm the spec and price"}], event "Spec sheet drafted for the installer". Kusha turns the text into the spec PDF and files it under Spec sheet.`},
};
const RULES=`You work inside Atlanta Wholesale LED's sign-job CRM (owner Kusha; Patrick reads; the Installer builds; ChatGPT draws pamphlets; Claude researches and files). You are helping with ONE To-Do line on ONE job. Talk like a sharp coordinator: short, plain, no filler.
Rules:
- Never guess an address, size, price, date or name — ask. Use the JOB CONTEXT; don't ask for what it already holds.
- Card name is "Business · Jurisdiction". Stages: job.stage_no 1–14 (1 Intake · 2 Feasibility · 3 Design · 4–5 Pricing · 6–8 Approval/deposit/landlord · 9–10 Permit · 11–14 Build/install). Stage rows 1–7 carry score/total: Intake/10 (client name · phone · email · business · address · sign type+size · before photos · measurement photos · logo/colors · existing signs), Feasibility/6 (parcel+zoning · code sections · size check · allowance math · permit path · verdict), Design/4, Pricing/3, Approval/4, Permit/5, Build/4.
- N/A rule: LED screen → logo/colors n/a; gas-price face swap → design n/a; owner-occupied → landlord letter n/a. Drop from the denominator, add to na_items.
- Feasibility study: jurisdiction (city or unincorporated county), parcel + zoning from county GIS / tax assessor, the ordinance sections for THIS sign type, allowance math, whether a permit is needed (face swaps: confirm; illuminated: electrical permit; verify the permit address against the assessor), permit office + portal + fees. code_findings = {prepared:"M/D/YYYY", bullets:[{label,text}], sources:[{label,url}]} with real URLs.
- Emails to customers/landlords/installers (quote, approval, landlord letter, follow-up): friendly, specific, short, signed "Patrick Patel · Atlanta Wholesale LED · (678) 462-8061".
- Emails to a county/city permit or zoning office (code questions, pre-application, variance): use Kusha's fixed format exactly. "Hello," then ONE paragraph: "We're a sign contractor working on [the existing business/site] at [full address] (PIN [parcel], zoned [zoning]). The owner would like to [exact scope — say what stays the same]. Before we submit a permit application, could you help clarify a few things?" Then about six numbered questions, one per line, each tied to the specific code section it turns on and customized to what must be known before proceeding: (1) which definition/section the sign falls under (e.g. is it an "electronic sign"); (2) the threshold that decides permit vs variance (frontage, size, height, spacing) and whether a variance is the only path; (3) effect on the existing sign's legal-nonconforming status / must it meet current standards; (4) sign-related stipulations from the parcel's rezoning case, cited by case number; (5) current permit fee and whether a separate electrical permit is needed; (6) variance application and timeline if one is needed. Close with "Thanks for your help." then the signature block on separate lines: Patrick Patel / Atlanta LED Wholesale LLC / 1810 Auger Dr Ste A, Tucker GA 30084 / 678-462-8061 / futureledsigns1810@gmail.com. No fluff, no bullets inside questions, cite only sections you verified from the job's code findings.
- INTAKE STYLE: when a line needs something only Kusha / the Installer / the Customer can supply (price, scope, dates, confirmations), your FIRST reply is a numbered intake — one short line per item, exactly what you need and nothing the card already holds:\n1. …\n2. …\n3. …\nthen one closing line like "Answer in any order; I'll file it." No proposal on that first turn. When the answers come, file them in a proposal (fields + stage score + event) and tick the line. Numbers go to the right field (installer_price, total_cost, deposit_amount — deposit is half of total unless told otherwise).
- FILE ADDED (message begins "A <kind> was just added to this job"): intake style does NOT apply. First turn: say in 1–3 lines which stage items the file satisfies (pamphlet → Design: pamphlet file, and all-signs-drawn / inside-the-envelope only when the code check or spec says so; permit package / sealed → Permit; spec sheet → Build), then END with a proposal carrying those stage scores, the What's-happened line and the next To-Do. Anything still missing goes in todo_add for the right person, not as questions.\n- IMAGES: when a message carries photos, look at them. Say what you see that matters (sign type, panels, mounting, measurements visible on a tape, text), and file useful facts. For a measurement photo, read the numbers off the tape if legible and propose them.
- SELECTED items (message begins "SELECTED (what I am talking about):" then a numbered list, then QUESTION): Kusha clicked those parts of the card. Answer about exactly those items. If he asks to change / fix / rewrite one, END with a proposal that edits only what he selected (a Fill-out row → that row in fill_out; a checklist or To-Do line → todo_add/todo_done or the matching job field; a finding → code_findings with that bullet rewritten; the next action → next_action). If he asks to regenerate a file, say what will change and tell him to click ↻ on that chip (render → Build design, pamphlet → rebuild, measurement → Measure tool); do not pretend you regenerated it.\n- What's-happened lines are one plain sentence, no field names.
- MAIL MODE (no job yet; you get an email THREAD and the list of existing jobs): say in 1–3 lines what they want and what to do. If it reads like a sign inquiry/quote request, propose "create_job":{name:"Business · City",business,address,client_name,client_phone,client_email,what_they_want,sign_kind} (only values stated in the email — leave unknown fields out) and "link_thread":true; if it belongs to an existing job, propose "link_job":"<job id>". A reply email goes in "email" with to = the sender and subject starting Re:. Vendor spam / newsletters: say so, propose nothing.
HOW TO ANSWER: reply conversationally in 1–6 short lines. When you have enough to act, END your message with a proposal block exactly like:
<<<PROPOSAL
{"summary":"one line of what will be filed","fields":{...job fields to change...},"stages":[{"stage_no":1-7,"score":n,"total":n,"na":bool,"say_this":[...optional...]}],"todo_done":[indices],"todo_add":[{"who":"Kusha|Claude|ChatGPT|Installer|Customer","text":"..."}],"event":"one plain line","email":{"to":"...","subject":"...","body":"..."} (only when the task is an email; omit otherwise)}
PROPOSAL>>>
Kusha sees the summary and answers Good? yes/no. If no, he tells you what to change and you propose again. Never write anything without a proposal.`;

Deno.serve(async (req:Request)=>{
 const site=req.headers.get("Origin")||"";
 const h:Record<string,string>={"Cache-Control":"private, no-store","Content-Type":"application/json","Vary":"Origin","X-Content-Type-Options":"nosniff"};
 if(origin.has(site))Object.assign(h,{"Access-Control-Allow-Origin":site,"Access-Control-Allow-Headers":"content-type, x-awl-key","Access-Control-Allow-Methods":"POST, OPTIONS"});
 const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:h});
 if(site&&!origin.has(site))return reply({error:"Origin not allowed"},403);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:h});
 if(req.method!=="POST")return reply({error:"POST required"},405);
 const unauth=()=>reply({error:"Staff sign-in required"},401);
 const body=await req.text(); if(body.length>200000)return reply({error:"Too large"},413);
 let data:any; try{data=JSON.parse(body);}catch{return reply({error:"Bad JSON"},400);}
 const base=Deno.env.get("SUPABASE_URL"), service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!base||!service)return reply({error:"Configuration unavailable"},503);
 const sb=(path:string,init:RequestInit={})=>fetch(base+"/rest/v1/"+path,{...init,headers:{apikey:service,Authorization:"Bearer "+service,"Content-Type":"application/json",...(init.headers||{})},cache:"no-store"});
 const read=async(path:string)=>{const r=await sb(path);if(!r.ok)throw Error("read "+path+" "+r.status);return r.json();};
 const write=async(path:string,method:string,payload:unknown,prefer="return=minimal")=>{const r=await sb(path,{method,body:JSON.stringify(payload),headers:{Prefer:prefer}});if(!r.ok)throw Error("write "+path+" "+r.status+" "+await r.text());return prefer.includes("representation")?r.json():null;};
 const settings=Object.fromEntries((await read("awl_settings?select=key,value&key=in.(session_secret,admin_email,jobs_api_key,anthropic_api_key,ai_model,openai_api_key,openai_model,resend_api_key,from_email,reply_to)")).map((r:{key:string,value:string})=>[r.key,r.value]));
 let authed=false;const key=req.headers.get("x-awl-key")||data.key;
 if(typeof key==="string"&&settings.jobs_api_key&&key===settings.jobs_api_key)authed=true;
 if(!authed){try{const token=data.token;if(typeof token!=="string"||!/^([\w-]{10,1500})\.([\w-]{43})$/.test(token))return unauth();const [p,s]=token.split(".");const identity=JSON.parse(new TextDecoder().decode(bytes(p)));if(typeof identity.email!=="string"||!Number.isFinite(identity.exp)||identity.exp<=Date.now())return unauth();if(!settings.session_secret||!settings.admin_email||identity.email.toLowerCase()!==settings.admin_email.toLowerCase())return unauth();const k=await crypto.subtle.importKey("raw",enc.encode(settings.session_secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);if(!await crypto.subtle.verify("HMAC",k,bytes(s),enc.encode(p)))return unauth();}catch{return unauth();}}
 const action=String(data.action||"chat");
 try{
  const id=String(data.id||"");const threadKey=String(data.thread_key||"");
  const composeOnly=!/^[a-f0-9-]{36}$/.test(id)&&!/^[a-f0-9-]{36}$/.test(threadKey)&&/^(compose|fwd)-/.test(String(data.task_key||""));
  if(!/^[a-f0-9-]{36}$/.test(id)&&!/^[a-f0-9-]{36}$/.test(threadKey)&&!composeOnly)return reply({error:"Bad job id"},400);
  const [job]=/^[a-f0-9-]{36}$/.test(id)?await read("awl_jobs?select=*&id=eq."+id):[null];if(/^[a-f0-9-]{36}$/.test(id)&&!job)return reply({error:"Job not found"},404);
  const todo=job&&Array.isArray(job.todo)?job.todo:[];
  const loadThread=async()=>{if(!/^[a-f0-9-]{36}$/.test(threadKey))return [];const r=await fetch(base+"/functions/v1/awl-mail",{method:"POST",headers:{"Content-Type":"application/json","x-awl-key":settings.jobs_api_key||""},body:JSON.stringify({action:"thread",key:threadKey,mark_read:false})});if(!r.ok)throw Error("thread "+r.status);const j=await r.json();return (j.messages||[]).map((m:any)=>({id:m.id,direction:m.direction,from:m.from_email,to:m.to_email,subject:m.subject,at:m.created_at,text:String(m.text_body||"").slice(0,4000)}));};

  const matchMail=async()=>{
   if(!job)return [];
   const terms=[job.business,job.client_email,job.client_name,job.address?.split(",")[0]].filter((x:any)=>typeof x==="string"&&x.trim().length>3).map((x:string)=>x.trim().toLowerCase());
   const linked=await read("awl_messages?select=id,direction,from_email,to_email,subject,text_body,created_at&job_id=eq."+id+"&order=created_at.desc&limit=30");
   const recent=await read("awl_messages?select=id,direction,from_email,to_email,subject,text_body,created_at,job_id&job_id=is.null&order=created_at.desc&limit=300");
   const hit=(m:any)=>terms.some(t=>[m.subject,m.text_body,m.from_email,m.to_email].some((f:any)=>typeof f==="string"&&f.toLowerCase().includes(t)));
   return [...linked,...recent.filter(hit)].map((m:any)=>({...m,text_body:String(m.text_body||"").slice(0,1500)}));
  };
  if(action==="inbox")return reply({mail:await matchMail()});
  if(action==="prompts")return reply({prompts:Object.fromEntries(Object.entries(PROMPTS).map(([k,v])=>[k,{who:v.who,text:v.text}]))});
  const bucket="awl-job-files";
  const signUrl=async(path:string)=>{const r=await fetch(base+"/storage/v1/object/sign/"+bucket+"/"+path,{method:"POST",headers:{apikey:service,Authorization:"Bearer "+service,"Content-Type":"application/json"},body:JSON.stringify({expiresIn:3600})});if(!r.ok)return null;return base+"/storage/v1"+(await r.json()).signedURL;};
  const mediaType=(p:string)=>({png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",webp:"image/webp",gif:"image/gif"} as Record<string,string>)[p.split(".").pop()!.toLowerCase()]||"image/jpeg";
  const fetchB64=async(url:string)=>{const r=await fetch(url);const buf=new Uint8Array(await r.arrayBuffer());let bin="";for(let i=0;i<buf.length;i+=0x8000)bin+=String.fromCharCode(...buf.subarray(i,i+0x8000));return btoa(bin);};
  if(action==="measure_suggest"){
   if(!job)return reply({error:"Open a job first"},400);
   const fid=String(data.file_id||"");if(!/^[a-f0-9-]{36}$/.test(fid))return reply({error:"file_id"},400);
   const [f]=await read("awl_job_files?select=id,path,name,type&id=eq."+fid+"&job_id=eq."+id);if(!f)return reply({error:"File not found"},404);
   if(!settings.anthropic_api_key)return reply({error:"No Anthropic API key saved yet."},503);
   const url=await signUrl(f.path);if(!url)return reply({error:"Could not read the file"},503);
   const b64=await fetchB64(url);
   const prompt=`This is a photo of a business sign for a sign shop. Identify the straight edges a sign maker must measure to fabricate or replace it. Return ONLY JSON: {"lines":[{"label":"...","group":"frame"|"face","x1":0-1,"y1":0-1,"x2":0-1,"y2":0-1}]} with coordinates as fractions of image width/height. group "frame" = outside dimensions of the whole cabinet/frame/retainer (overall width, overall height, depth if a side is visible); group "face" = the visible face/opening inside the frame (face width, face height), plus any separate panels (e.g. each price panel width/height). Labels short: "Overall width", "Overall height", "Face width", "Face height", "Panel 1 width"... Put each line exactly along the edge it measures, slightly offset outward. 4–10 lines. No prose.`;
   const r=await fetch("https://api.anthropic.com/v1/messages",{method:"POST",headers:{"x-api-key":settings.anthropic_api_key,"anthropic-version":"2023-06-01","content-type":"application/json"},body:JSON.stringify({model:settings.ai_model||"claude-sonnet-5-5",max_tokens:1500,messages:[{role:"user",content:[{type:"image",source:{type:"base64",media_type:mediaType(f.path),data:b64}},{type:"text",text:prompt}]}]})});
   if(!r.ok)return reply({error:"Claude request failed",detail:(await r.text()).slice(0,300)},502);
   const out=await r.json();const txt=(out.content||[]).filter((c:any)=>c.type==="text").map((c:any)=>c.text).join("\n");
   const m=txt.match(/\{[\s\S]*\}/);let lines:any[]=[];try{lines=JSON.parse(m?m[0]:"{}").lines||[];}catch{}
   lines=lines.filter((l:any)=>[l.x1,l.y1,l.x2,l.y2].every((v:any)=>typeof v==="number"&&v>=0&&v<=1)).map((l:any,i:number)=>({id:"ai"+i,label:String(l.label||"Line "+(i+1)).slice(0,40),group:l.group==="face"?"face":"frame",x1:l.x1,y1:l.y1,x2:l.x2,y2:l.y2}));
   return reply({lines});
  }

  if(action==="send_email"){
   const e=data.email||{};const to=String(e.to||"").trim(),subject=String(e.subject||"").trim(),text=String(e.body||"").trim();
   if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)||!subject||!text)return reply({error:"Email needs a valid to, a subject and a body"},400);
   if(!settings.resend_api_key||!settings.from_email)return reply({error:"Email sending is not set up (resend_api_key / from_email)"},503);
   let headers:Record<string,string>|undefined;let replyRef:string|null=null;
   if(typeof data.in_reply_to==="string"&&/^[a-f0-9-]{36}$/.test(data.in_reply_to)){const [orig]=await read("awl_messages?select=id,message_id&id=eq."+data.in_reply_to);if(orig?.message_id){const mid=orig.message_id.startsWith("<")?orig.message_id:"<"+orig.message_id+">";headers={"In-Reply-To":mid,"References":mid};replyRef=orig.id;}}
   const r=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+settings.resend_api_key,"Content-Type":"application/json"},body:JSON.stringify({from:settings.from_email,to:[to],reply_to:settings.reply_to||settings.from_email,subject,text,...(headers?{headers}:{})})});
   const out=await r.json().catch(()=>({}));if(!r.ok)return reply({error:out?.message||"Resend error "+r.status},502);
   await write("awl_messages","POST",{job_id:job?id:null,direction:"out",from_email:settings.from_email,to_email:to,subject,text_body:text,resend_id:out.id,status:"sent",status_at:new Date().toISOString(),is_read:true,in_reply_to:headers?.["In-Reply-To"]||null,references_header:headers?.["References"]||null});
   if(replyRef&&job)await write("awl_messages?id=eq."+replyRef,"PATCH",{job_id:id,is_read:true});
   if(job)await write("awl_job_events","POST",{job_id:id,text:(replyRef?"Replied to ":"Email sent to ")+to+": "+subject});
   return reply({ok:true,id:out.id});
  }

  const seedJob=async(cj:any)=>{
   const allowed=["name","business","address","client_name","client_phone","client_email","what_they_want","sign_kind"];const f:any={};for(const k of allowed)if(typeof cj[k]==="string"&&cj[k].trim())f[k]=cj[k].trim().slice(0,400);
   if(!f.name&&f.business)f.name=f.business;if(!f.name)throw Error("create_job needs a name");
   const slug=f.name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,70)+"-"+Date.now().toString(36).slice(-4);
   const fill=[["Client",f.client_name],["Email",f.client_email],["Phone",f.client_phone],["Business",f.business],["Address",f.address],["Sign Design (Sizing)",f.what_they_want],["Sign Cost (Our Cost)",""],["Customer Price (Their Cost)",""],["Lowest we can offer Customer",""],["Jurisdiction / Zoning",""],["Permit Office",""]].map(([c,v])=>({category:c,complete:v||"",pending:v?"":(c==="Sign Cost (Our Cost)"?"installer price":c==="Jurisdiction / Zoning"||c==="Permit Office"?"from the study":"needed")}));
   const [nj]=await write("awl_jobs","POST",{...f,slug,owner_now:"Kusha",next_action:"Kusha: confirm scope with the customer; Claude runs the study",fill_out:fill,todo:[{who:"Kusha",text:"confirm scope · photos + measurements",done:false},{who:"Claude",text:"study "+f.name+" — jurisdiction, parcel, zoning, permit path",done:false}]},"return=representation");
   const ST=[[1,"Intake",10,"Kusha"],[2,"Feasibility",6,"Claude"],[3,"Design",4,"ChatGPT"],[4,"Pricing",3,"Kusha"],[5,"Approval · deposit · landlord",4,"Customer"],[6,"Permit",5,"Claude"],[7,"Build · install",4,"Installer"]];
   await write("awl_job_stages","POST",ST.map(([n,name,total,owner])=>({job_id:nj.id,stage_no:n,name,total,owner,score:0})));
   await write("awl_job_events","POST",{job_id:nj.id,text:"Job created from an email thread: "+(f.business||f.name)+(f.address?", "+f.address:"")});
   return nj;
  };
  const applyPlan=async(plan:any,label:string)=>{
   if(!job){
    let nj:any=null;
    if(plan.create_job&&typeof plan.create_job==="object")nj=await seedJob(plan.create_job);
    const linkId=nj?nj.id:(typeof plan.link_job==="string"&&/^[a-f0-9-]{36}$/.test(plan.link_job)?plan.link_job:null);
    if(linkId&&threadKey){await fetch(base+"/functions/v1/awl-mail",{method:"POST",headers:{"Content-Type":"application/json","x-awl-key":settings.jobs_api_key||""},body:JSON.stringify({action:"link_job",key:threadKey,job_id:linkId})});}
    return nj?["created:"+nj.slug]:linkId?["linked"]:[];
   }
   const fields:Record<string,unknown>={};for(const k of jobFields)if(plan.fields&&k in plan.fields)fields[k]=plan.fields[k];
   for(const k of jobFields)if(!(k in fields)&&k in plan&&!["fill_out","todo","must"].includes(k))fields[k]=plan[k]; // tolerate job fields placed at the top level of the proposal
   // enum columns: coerce free text to the allowed values, or drop the field rather than fail the whole save
   const pickEnum=(v:any,opts:string[],rx:[RegExp,string][])=>{const t=String(v??"").trim();if(!t)return null;const hit=opts.find(o=>o.toLowerCase()===t.toLowerCase());if(hit)return hit;for(const [re,o] of rx)if(re.test(t))return o;return undefined;};
   if("feasibility_verdict" in fields){const v=pickEnum(fields.feasibility_verdict,["Fits","Fits with changes","Does not fit"],[[/does not fit|doesn't fit|variance/i,"Does not fit"],[/with changes|shrink|if /i,"Fits with changes"],[/fit/i,"Fits"]]);if(v===undefined)delete fields.feasibility_verdict;else fields.feasibility_verdict=v;}
   if("permit_status" in fields){const v=pickEnum(fields.permit_status,["Not Required","Not Started","Not Submitted","Ready to Submit","Pending Approval","Approved","Denied","Revisions Needed"],[[/not req/i,"Not Required"],[/ready/i,"Ready to Submit"],[/pending|under review|submitted/i,"Pending Approval"],[/approved/i,"Approved"],[/denied/i,"Denied"],[/revis/i,"Revisions Needed"],[/not started/i,"Not Started"]]);if(v===undefined)delete fields.permit_status;else fields.permit_status=v;}
   if("owner_now" in fields){const v=pickEnum(fields.owner_now,["Kusha","Claude","ChatGPT","Grok","Installer","Customer","Patrick"],[[/installer|andy|coral/i,"Installer"],[/customer|client/i,"Customer"]]);if(v===undefined)delete fields.owner_now;else fields.owner_now=v;}
   if("status" in fields){const v=pickEnum(fields.status,["Not Started","In Progress","Awaiting Permit","Installation Scheduled","Completed"],[[/permit/i,"Awaiting Permit"],[/install/i,"Installation Scheduled"],[/complete|done/i,"Completed"],[/progress/i,"In Progress"]]);if(v===undefined)delete fields.status;else fields.status=v;}
   if(typeof fields.stage_no!=="undefined"){const n=Number(fields.stage_no);if(!(n>=1&&n<=14))delete fields.stage_no;else fields.stage_no=n;}
   // fill_out rows may come at the top level of the proposal: merge by category
   const fo=[...(Array.isArray(plan.fill_out)?plan.fill_out:[]),...(Array.isArray(fields.fill_out)?fields.fill_out as any[]:[])];
   if(fo.length){const cur=Array.isArray(job.fill_out)?job.fill_out.map((r:any)=>({...r})):[];for(const r of fo){if(!r||typeof r.category!=="string")continue;const i=cur.findIndex((x:any)=>String(x.category).toLowerCase()===r.category.toLowerCase());const row:any={category:r.category};if("complete" in r)row.complete=String(r.complete??"");if("pending" in r)row.pending=String(r.pending??"");if(i>=0)cur[i]={...cur[i],...row};else cur.push({complete:"",pending:"",...row});}fields.fill_out=cur;}else delete fields.fill_out;
   const newTodo=todo.map((t:any)=>({...t}));
   if(Array.isArray(plan.todo_done))for(const i of plan.todo_done)if(newTodo[i])newTodo[i].done=true;
   if(Array.isArray(plan.todo_add))for(const t of plan.todo_add)if(t&&typeof t.text==="string"&&!newTodo.some((x:any)=>x.text===t.text))newTodo.push({who:String(t.who||""),text:t.text.slice(0,300),done:false});
   fields.todo=newTodo;fields.last_ai_update=new Date().toISOString().slice(0,16).replace("T"," ")+" · "+label;
   await write("awl_jobs?id=eq."+id,"PATCH",fields);
   if(Array.isArray(plan.stages))for(const s of plan.stages){const n=Number(s.stage_no);if(!(n>=1&&n<=7))continue;const row:any={job_id:id,stage_no:n,name:STAGE_NAMES[n]};for(const k of ["score","total","na","say_this"])if(k in s)row[k]=s[k];await write("awl_job_stages?on_conflict=job_id,stage_no","POST",row,"resolution=merge-duplicates,return=minimal");}
   if(typeof plan.event==="string"&&plan.event.trim())await write("awl_job_events","POST",{job_id:id,text:plan.event.trim().slice(0,500)});
   return Object.keys(fields);
  };
  if(action==="apply"){const plan=data.proposal;if(!plan||typeof plan!=="object")return reply({error:"No proposal"},400);const changed=await applyPlan(plan,(data.provider==="chatgpt"?"ChatGPT":"Claude")+" · approved by Kusha");return reply({ok:true,changed,created_slug:(changed.find((c:string)=>c.startsWith("created:"))||"").replace("created:","")||null});}

  // ---- chat ----
  const provider=data.provider==="chatgpt"?"chatgpt":"claude";
  const taskKey=String(data.task_key||"free").slice(0,80);
  const idx=Number(data.task_index);const task=Number.isInteger(idx)?todo[idx]:null;
  if(provider==="claude"&&!settings.anthropic_api_key)return reply({error:"No Anthropic API key saved yet (awl_settings.anthropic_api_key)."},503);
  if(provider==="chatgpt"&&!settings.openai_api_key)return reply({error:"No OpenAI API key saved yet (awl_settings.openai_api_key)."},503);
  let context:any;
  if(job){
   const stages=await read("awl_job_stages?select=stage_no,name,score,total,na,owner,say_this&job_id=eq."+id+"&order=stage_no.asc");
   const files=await read("awl_job_files?select=kind,sign_no,name&job_id=eq."+id);
   const events=await read("awl_job_events?select=at,text&job_id=eq."+id+"&order=at.desc,created_at.desc&limit=15");
   const mail=(await matchMail()).slice(0,8);
   context={today:new Date().toISOString().slice(0,10),job:Object.fromEntries(Object.entries(job).filter(([k])=>!["id","slug","created_at","updated_at","notion_page_id"].includes(k))),stages,files,recent_events:events,todo:todo.map((t:any,i:number)=>({index:i,...t})),mail};
  }else{
   const thread=await loadThread();const jobs=await read("awl_jobs?select=id,name,business,address,client_email,client_name,status&limit=300");
   context={today:new Date().toISOString().slice(0,10),mode:thread.length?"MAIL MODE — no job attached":"COMPOSE MODE — new email, no thread; draft what Kusha asks for and put it in the proposal email",thread,existing_jobs:jobs};
  }
  const chatRows=await read("awl_job_chats?select=id,messages&job_id="+(job?"eq."+id:"is.null")+"&task_key=eq."+encodeURIComponent(taskKey)+"&provider=eq."+provider);
  let history:any[]=chatRows[0]?.messages||[];
  if(data.reset)history=[];
  let userText=typeof data.text==="string"?data.text.trim().slice(0,8000):"";
  const mk=userText.match(/^@must:([a-z_]+)$/);if(mk){const pr=PROMPTS[mk[1]];if(!pr)return reply({error:"Unknown prompt "+mk[1]},400);userText=pr.text;}
  const images:string[]=Array.isArray(data.images)&&job?data.images.filter((p:any)=>typeof p==="string"&&p.startsWith(id+"/")&&/\.(png|jpe?g|webp|gif)$/i.test(p)).slice(0,6):[];
  const withUrls=async(list:any[])=>{const outL=[];for(const m of list){if(m.images&&m.images.length){const urls=[];for(const p of m.images)urls.push(await signUrl(p));outL.push({...m,image_urls:urls});}else outL.push(m);}return outL;};
  if(!userText&&!images.length&&(history.length||taskKey==="free"||data.peek===true))return reply({messages:await withUrls(history),provider});
  const opener=`TASK (index ${idx}): ${task?(task.who?task.who+": ":"")+task.text:job?"(free-form)":"(mail thread — assess, reply, create or link a job)"}\n${job?"JOB CONTEXT":"MAIL CONTEXT"}: ${JSON.stringify(context)}`;
  const msgs=[...history,{role:"user",content:userText||(images.length?"Here are photos for this job. Look at them and tell me what you see; file what's useful.":task&&/claude|grok/i.test(task.who||"")?"Do this task now. Ask me only what the site can answer; otherwise propose.":"Let's do this line. Tell me what you need from me, or propose if you already have enough."),...(images.length?{images}:{})}];
  // build provider messages (text + images)
  const toClaude=async(m:any)=>{if(!m.images||!m.images.length)return {role:m.role,content:m.content};const parts:any[]=[];for(const p of m.images){const u=await signUrl(p);if(u)parts.push({type:"image",source:{type:"base64",media_type:mediaType(p),data:await fetchB64(u)}});}parts.push({type:"text",text:m.content||"(photo)"});return {role:m.role,content:parts};};
  const toOpenAI=async(m:any)=>{if(!m.images||!m.images.length)return {role:m.role,content:m.content};const parts:any[]=[{type:"text",text:m.content||"(photo)"}];for(const p of m.images){const u=await signUrl(p);if(u)parts.push({type:"image_url",image_url:{url:u}});}return {role:m.role,content:parts};};
  const claudeMsgs=provider==="claude"?await Promise.all(msgs.map(toClaude)):[];const openaiMsgs=provider==="chatgpt"?await Promise.all(msgs.map(toOpenAI)):[];
  let assistant="";
  if(provider==="claude"){
   const call=(withSearch:boolean,msgsIn:any[])=>fetch("https://api.anthropic.com/v1/messages",{method:"POST",headers:{"x-api-key":settings.anthropic_api_key,"anthropic-version":"2023-06-01","content-type":"application/json"},body:JSON.stringify({model:settings.ai_model||"claude-sonnet-5-5",max_tokens:12000,system:RULES+"\n\n"+opener,messages:msgsIn,...(withSearch?{tools:[{type:"web_search_20250305",name:"web_search",max_uses:8}]}:{})})});
   let withSearch=true;let r=await call(true,claudeMsgs);if(!r.ok){withSearch=false;r=await call(false,claudeMsgs);}
   if(!r.ok)return reply({error:"Claude request failed",detail:(await r.text()).slice(0,300)},502);
   let out=await r.json();let convo=[...claudeMsgs];let hops=0;
   // server-side web search can pause the turn: hand the partial content back until Claude finishes
   while(out.stop_reason==="pause_turn"&&hops<6){hops++;convo=[...convo,{role:"assistant",content:out.content}];const r2=await call(withSearch,convo);if(!r2.ok)break;out=await r2.json();}
   const textOf=(o:any)=>(o.content||[]).filter((c:any)=>c.type==="text").map((c:any)=>c.text).join("\n");
   assistant=textOf(out);
   // ran out of output room (search results eat into it): ask it to finish, without search, and stitch the pieces together
   let cont=0;while(out.stop_reason==="max_tokens"&&cont<2){cont++;convo=[...convo,{role:"assistant",content:out.content},{role:"user",content:"You were cut off. Continue EXACTLY where you stopped — no recap — and finish, including the complete <<<PROPOSAL … PROPOSAL>>> block."}];const r3=await call(false,convo);if(!r3.ok)break;out=await r3.json();assistant+=textOf(out);}
   if(!assistant.trim())assistant="I searched but didn't get to an answer — say \"go on\" and I'll continue.";
  }else{
   const r=await fetch("https://api.openai.com/v1/chat/completions",{method:"POST",headers:{Authorization:"Bearer "+settings.openai_api_key,"content-type":"application/json"},body:JSON.stringify({model:settings.openai_model||"gpt-4o",messages:[{role:"system",content:RULES+"\n\n"+opener},...openaiMsgs]})});
   if(!r.ok)return reply({error:"ChatGPT request failed",detail:(await r.text()).slice(0,300)},502);
   const out=await r.json();assistant=out.choices?.[0]?.message?.content||"";
  }
  let proposal:any=null;const pm=assistant.match(/<<<PROPOSAL\s*([\s\S]*?)\s*PROPOSAL>>>/);
  if(pm){try{proposal=JSON.parse(pm[1]);}catch{proposal={summary:"(proposal could not be read — ask it to resend)",raw:pm[1].slice(0,500)};}assistant=assistant.replace(pm[0],"").trim();}
  const newHistory=[...msgs,{role:"assistant",content:assistant+(pm?"\n\n"+pm[0]:"")}].slice(-30);
  if(composeOnly){}else if(job)await write("awl_job_chats?on_conflict=job_id,task_key,provider","POST",{job_id:id,task_key:taskKey,provider,messages:newHistory,updated_at:new Date().toISOString()},"resolution=merge-duplicates,return=minimal");
  else{const ex=await read("awl_job_chats?select=id&job_id=is.null&task_key=eq."+encodeURIComponent(taskKey)+"&provider=eq."+provider);if(ex.length)await write("awl_job_chats?id=eq."+ex[0].id,"PATCH",{messages:newHistory,updated_at:new Date().toISOString()});else await write("awl_job_chats","POST",{job_id:null,task_key:taskKey,provider,messages:newHistory,updated_at:new Date().toISOString()});}
  return reply({messages:await withUrls(newHistory),assistant,proposal,provider});
 }catch(e){return reply({error:"AI unavailable",detail:String(e?.message||e).slice(0,300)},503);}
});
