// awl-gmail — connect a Gmail account (futureledsigns1810@gmail.com) and pull its mail into awl_messages (source='gmail').
// POST actions (staff): auth_url → {url}; status → {accounts}; sync {email?} → pulls new mail; disconnect {email}
// GET ?code=…&state=… — Google OAuth callback (no auth; state is HMAC-signed)
const origin = new Set(["https://atlantawholesaleled.com","https://www.atlantawholesaleled.com"]);
const enc=new TextEncoder();
const bytes=(s:string)=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
const b64url=(u:Uint8Array)=>btoa(String.fromCharCode(...u)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const SCOPES="https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/userinfo.email";
const SITE="https://atlantawholesaleled.com/jobs.html?mail=1";

Deno.serve(async (req:Request)=>{
 const site=req.headers.get("Origin")||"";
 const h:Record<string,string>={"Cache-Control":"private, no-store","Content-Type":"application/json","Vary":"Origin","X-Content-Type-Options":"nosniff"};
 if(origin.has(site))Object.assign(h,{"Access-Control-Allow-Origin":site,"Access-Control-Allow-Headers":"content-type, x-awl-key","Access-Control-Allow-Methods":"POST, GET, OPTIONS"});
 const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:h});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:h});
 const base=Deno.env.get("SUPABASE_URL"), service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!base||!service)return reply({error:"Configuration unavailable"},503);
 const sb=(path:string,init:RequestInit={})=>fetch(base+"/rest/v1/"+path,{...init,headers:{apikey:service,Authorization:"Bearer "+service,"Content-Type":"application/json",...(init.headers||{})},cache:"no-store"});
 const read=async(path:string)=>{const r=await sb(path);if(!r.ok)throw Error("read "+path+" "+r.status);return r.json();};
 const write=async(path:string,method:string,payload:unknown,prefer="return=minimal")=>{const r=await sb(path,{method,body:JSON.stringify(payload),headers:{Prefer:prefer}});if(!r.ok)throw Error("write "+path+" "+r.status+" "+await r.text());return prefer.includes("representation")?r.json():null;};
 const settings=Object.fromEntries((await read("awl_settings?select=key,value&key=in.(session_secret,admin_email,jobs_api_key,google_client_id,google_client_secret)")).map((r:{key:string,value:string})=>[r.key,r.value]));
 const redirect=base+"/functions/v1/awl-gmail";
 const hmac=async(s:string)=>{const k=await crypto.subtle.importKey("raw",enc.encode(settings.session_secret||"x"),{name:"HMAC",hash:"SHA-256"},false,["sign"]);return b64url(new Uint8Array(await crypto.subtle.sign("HMAC",k,enc.encode(s))));};

 // ---- OAuth callback (GET) ----
 if(req.method==="GET"){
  const u=new URL(req.url);const code=u.searchParams.get("code"),state=u.searchParams.get("state")||"";
  const back=(msg:string)=>new Response(null,{status:302,headers:{Location:SITE+"&gmail="+encodeURIComponent(msg)}});
  try{
   if(!code)return back("error:"+(u.searchParams.get("error")||"no code"));
   const [ts,sig]=state.split(".");if(!ts||!sig||sig!==await hmac(ts)||Date.now()-Number(ts)>15*60*1000)return back("error:bad state");
   const tr=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({code,client_id:settings.google_client_id,client_secret:settings.google_client_secret,redirect_uri:redirect,grant_type:"authorization_code"})});
   const tok=await tr.json();if(!tr.ok||!tok.access_token)return back("error:"+(tok.error_description||tok.error||"token exchange failed"));
   const pr=await fetch("https://www.googleapis.com/oauth2/v2/userinfo",{headers:{Authorization:"Bearer "+tok.access_token}});const prof=await pr.json();
   const email=String(prof.email||"").toLowerCase();if(!email)return back("error:no email on token");
   if(!tok.refresh_token){const [ex]=await read("awl_mail_accounts?select=refresh_token&email=eq."+encodeURIComponent(email));if(!ex?.refresh_token)return back("error:Google did not return a refresh token — remove the app at myaccount.google.com/permissions and connect again");}
   await write("awl_mail_accounts?on_conflict=email","POST",{email,provider:"gmail",...(tok.refresh_token?{refresh_token:tok.refresh_token}:{}),status:"connected"},"resolution=merge-duplicates,return=minimal");
   return back("connected:"+email);
  }catch(e){return back("error:"+String(e?.message||e).slice(0,120));}
 }

 if(req.method!=="POST")return reply({error:"POST required"},405);
 const unauth=()=>reply({error:"Staff sign-in required"},401);
 const body=await req.text(); if(body.length>100000)return reply({error:"Too large"},413);
 let data:any; try{data=JSON.parse(body);}catch{return reply({error:"Bad JSON"},400);}
 let authed=false;const key=req.headers.get("x-awl-key")||data.key;
 if(typeof key==="string"&&settings.jobs_api_key&&key===settings.jobs_api_key)authed=true;
 if(!authed){try{const token=data.token;if(typeof token!=="string"||!/^([\w-]{10,1500})\.([\w-]{43})$/.test(token))return unauth();const [p,s]=token.split(".");const identity=JSON.parse(new TextDecoder().decode(bytes(p)));if(typeof identity.email!=="string"||!Number.isFinite(identity.exp)||identity.exp<=Date.now())return unauth();if(!settings.session_secret||!settings.admin_email||identity.email.toLowerCase()!==settings.admin_email.toLowerCase())return unauth();const k=await crypto.subtle.importKey("raw",enc.encode(settings.session_secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);if(!await crypto.subtle.verify("HMAC",k,bytes(s),enc.encode(p)))return unauth();}catch{return unauth();}}
 const action=String(data.action||"status");
 try{
  if(action==="status"){const accts=await read("awl_mail_accounts?select=email,status,last_sync,created_at&order=created_at.asc");return reply({accounts:accts,configured:!!(settings.google_client_id&&settings.google_client_secret),redirect_uri:redirect});}
  if(action==="auth_url"){
   if(!settings.google_client_id||!settings.google_client_secret)return reply({error:"Google OAuth client not set up yet (google_client_id / google_client_secret)."},503);
   const ts=String(Date.now());const state=ts+"."+await hmac(ts);
   const url="https://accounts.google.com/o/oauth2/v2/auth?"+new URLSearchParams({client_id:settings.google_client_id,redirect_uri:redirect,response_type:"code",scope:SCOPES,access_type:"offline",prompt:"consent",include_granted_scopes:"true",state,...(data.login_hint?{login_hint:String(data.login_hint)}:{})});
   return reply({url});
  }
  if(action==="disconnect"){const email=String(data.email||"").toLowerCase();await write("awl_mail_accounts?email=eq."+encodeURIComponent(email),"PATCH",{status:"disconnected",refresh_token:null});return reply({ok:true});}
  if(action==="sync"){
   const accts=await read("awl_mail_accounts?select=*&status=eq.connected"+(data.email?"&email=eq."+encodeURIComponent(String(data.email).toLowerCase()):""));
   const out:any[]=[];
   for(const a of accts){
    try{
     const tr=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:settings.google_client_id,client_secret:settings.google_client_secret,refresh_token:a.refresh_token,grant_type:"refresh_token"})});
     const tok=await tr.json();if(!tok.access_token)throw Error(tok.error_description||tok.error||"refresh failed");
     const g=(path:string)=>fetch("https://gmail.googleapis.com/gmail/v1/users/me/"+path,{headers:{Authorization:"Bearer "+tok.access_token}}).then(async r=>{if(!r.ok)throw Error("gmail "+path.split("?")[0]+" "+r.status);return r.json();});
     // list recent messages (last 30 days on first sync, else since last_sync - 1 day), inbox + sent
     const since=a.last_sync?Math.floor((new Date(a.last_sync).getTime()-86400000)/1000):Math.floor((Date.now()-30*86400000)/1000);
     let ids:string[]=[];let pageToken="";
     do{const l=await g("messages?maxResults=100&q="+encodeURIComponent("after:"+since+" -in:spam -in:trash")+(pageToken?"&pageToken="+pageToken:""));ids.push(...(l.messages||[]).map((m:any)=>m.id));pageToken=l.nextPageToken||"";}while(pageToken&&ids.length<400);
     const have=new Set((await read("awl_messages?select=gmail_id&gmail_id=in.("+ids.map(i=>'"'+i+'"').join(",")+")&limit=1000")).map((r:any)=>r.gmail_id));
     let added=0;
     for(const id of ids){
      if(have.has(id))continue;
      const m=await g("messages/"+id+"?format=full");
      const hd=(n:string)=>(m.payload?.headers||[]).find((x:any)=>x.name.toLowerCase()===n.toLowerCase())?.value||"";
      const mid=hd("Message-ID").trim();
      if(mid){const dup=await read("awl_messages?select=id,gmail_id&message_id=eq."+encodeURIComponent(mid)+"&limit=1");if(dup.length){if(!dup[0].gmail_id)await write("awl_messages?id=eq."+dup[0].id,"PATCH",{gmail_id:id});continue;}}
      const parts:any[]=[];const walk=(p:any)=>{if(!p)return;parts.push(p);(p.parts||[]).forEach(walk);};walk(m.payload);
      const dec=(d:string)=>{try{return new TextDecoder().decode(bytes(d));}catch{return "";}};
      const text=parts.find(p=>p.mimeType==="text/plain"&&p.body?.data);const html=parts.find(p=>p.mimeType==="text/html"&&p.body?.data);
      const atts=parts.filter(p=>p.filename&&p.body?.attachmentId).map(p=>({name:p.filename,type:p.mimeType,size:p.body.size,gmail_attachment_id:p.body.attachmentId}));
      const labels:string[]=m.labelIds||[];const fromMe=labels.includes("SENT");
      const row={direction:fromMe?"out":"in",from_email:hd("From"),to_email:hd("To"),cc_email:hd("Cc")||null,subject:hd("Subject"),text_body:text?dec(text.body.data):(html?dec(html.body.data).replace(/<style[\s\S]*?<\/style>/gi,"").replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim():(m.snippet||"")),html_body:html?dec(html.body.data).slice(0,300000):null,message_id:mid||null,in_reply_to:hd("In-Reply-To")||null,references_header:hd("References")||null,status:fromMe?"sent":"received",is_read:!labels.includes("UNREAD"),created_at:new Date(Number(m.internalDate)).toISOString(),source:"gmail",gmail_id:id,archived:!labels.includes("INBOX")&&!fromMe,attachments:atts};
      await write("awl_messages","POST",row);added++;
     }
     await write("awl_mail_accounts?email=eq."+encodeURIComponent(a.email),"PATCH",{last_sync:new Date().toISOString(),status:"connected"});
     out.push({email:a.email,scanned:ids.length,added});
    }catch(e){out.push({email:a.email,error:String(e?.message||e).slice(0,200)});await write("awl_mail_accounts?email=eq."+encodeURIComponent(a.email),"PATCH",{status:"error: "+String(e?.message||e).slice(0,120)});}
   }
   return reply({ok:true,results:out});
  }
  return reply({error:"Unknown action"},400);
 }catch(e){return reply({error:"Gmail unavailable",detail:String(e?.message||e).slice(0,300)},503);}
});
