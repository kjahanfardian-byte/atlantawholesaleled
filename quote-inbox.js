"use strict";
(() => {
 const endpoint="https://byqzgilixiyvcxcszjrv.supabase.co/functions/v1/awl-quote-intake";
 const container=document.getElementById("requests"),status=document.getElementById("quote-inbox-status"),refresh=document.getElementById("quote-refresh");
 const node=(tag,text)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;return n;};
 const session=()=>{try{return JSON.parse(localStorage.getItem("awl_session")||"null")?.token||"";}catch{return "";}};
 let seq=0;
 function render(r){
  const p=r.payload;
  if(!p||typeof p!=="object"||!Array.isArray(p.items))return;
  const article=node("article");
  const title=node("h2",p.company), details=node("p",p.name+" · "+p.email+(p.phone?" · "+p.phone:""));
  const id=node("p","Request "+String(r.receipt_id||"").toUpperCase());
  const when=node("p",new Date(r.created_at).toLocaleString());
  const items=node("ul");
  for(const x of p.items)items.append(node("li",x.product+" × "+x.quantity));
  article.append(title,details,when,id,node("p",p.business+" · "+p.fulfillment),items);
  if(p.notes)article.append(node("p",p.notes));
  container.append(article);
 }
 async function load(){
  const token=session(),current=++seq;
  container.replaceChildren();
  if(!token){refresh.disabled=false;status.textContent="Staff sign-in is required. Return to the homepage and sign in.";return;}
  refresh.disabled=true;status.textContent="Checking staff access…";
  try{
   const r=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"inbox",token}),cache:"no-store"});
   if(current!==seq||session()!==token)return;
   if(r.status===401||r.status===403){status.textContent="Staff sign-in is required. Return to the homepage and sign in.";return;}
   if(!r.ok)throw Error("Unavailable");
   const data=await r.json();
   if(current!==seq||session()!==token)return;
   if(!Array.isArray(data.requests))throw Error("Unavailable");
   data.requests.forEach(render);
   status.textContent=data.requests.length?data.requests.length+" recent requests.":"No online quote requests yet.";
  }catch{if(current===seq&&session()===token)status.textContent="Quote requests couldn’t load. Try Refresh.";}
  finally{if(current===seq)refresh.disabled=false;}
 }
 refresh.addEventListener("click",load);
 window.addEventListener("storage",e=>{if(e.key==="awl_session"||e.key===null)load();});
 window.addEventListener("pageshow",e=>{if(e.persisted)load();});
 load();
})();
