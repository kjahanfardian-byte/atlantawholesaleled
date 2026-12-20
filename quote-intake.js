"use strict";
(() => {
 const endpoint="https://byqzgilixiyvcxcszjrv.supabase.co/functions/v1/awl-quote-intake";
 const form=document.getElementById("form");
 if(!form)return;
 const by=id=>document.getElementById(id), txt=id=>by(id).value.trim();
 const rows=by("quote-items"), submit=by("quote-submit"), status=by("quote-status"), again=by("quote-again"), add=by("quote-add");
 let available=false,busy=false,received=false;
 const attempts=new Map(), saltKey="awl-quote-tab-salt";
 function field(label,kind,max){
  const wrap=document.createElement("label");wrap.className="awl-quote-field";
  const caption=document.createElement("span");caption.textContent=label;
  const input=document.createElement("input");input.type=kind;input.required=true;
  if(kind==="number"){input.min="1";input.max="9999";input.step="1";input.inputMode="numeric";}
  else input.maxLength=max;
  wrap.append(caption,input);return [wrap,input];
 }
 function row(product=""){
  if(rows.children.length>=20)return;
  const div=document.createElement("div");div.className="awl-quote-item";
  const [pr,p]=field("Product","text",160), [qr,q]=field("Quantity","number",4);
  p.className="awl-quote-product";q.className="awl-quote-qty";p.placeholder="Fixture or model";q.placeholder="1";
  p.value=product;
  const remove=document.createElement("button");remove.type="button";remove.className="btn ghost";remove.textContent="Remove";remove.setAttribute("aria-label","Remove this product");
  remove.addEventListener("click",()=>{
   if(rows.children.length===1){p.value="";q.value="";p.focus();return;}
   div.remove();add.disabled=false;add.focus();
  });
  div.append(pr,qr,remove);rows.append(div);add.disabled=rows.children.length>=20;
  return {p,q};
 }
 function items(){
  return [...rows.children].map(div=>({
   product:div.querySelector(".awl-quote-product").value.trim(),
   quantity:Number(div.querySelector(".awl-quote-qty").value)
  }));
 }
 async function requestKey(data){
  let salt="";
  try{
   salt=sessionStorage.getItem(saltKey)||crypto.randomUUID();
   sessionStorage.setItem(saltKey,salt);
  }catch{salt=memorySalt;}
  const hashed=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(salt+"\n"+JSON.stringify(data)));
  return "awl-quote-pending:"+Array.from(new Uint8Array(hashed),v=>v.toString(16).padStart(2,"0")).join("");
 }
 const memorySalt=crypto.randomUUID();
 function reset(){
  form.reset();rows.replaceChildren();row();received=false;again.hidden=true;
  submit.disabled=!available;status.textContent=available?"Send directly to Atlanta Wholesale LED. You’ll get a request number.":"Online sending is unavailable. You can still open an email draft.";
 }
 function addProduct(product){
  if(!product||busy)return false;
  if(received)reset();
  const existing=[...rows.children].find(div=>div.querySelector(".awl-quote-product").value===product);
  if(existing){existing.querySelector(".awl-quote-qty").focus({preventScroll:true});return true;}
  const blank=[...rows.children].find(div=>!div.querySelector(".awl-quote-product").value.trim()&&!div.querySelector(".awl-quote-qty").value);
  if(blank){
   blank.querySelector(".awl-quote-product").value=product;
   blank.querySelector(".awl-quote-qty").focus({preventScroll:true});return true;
  }
  const next=row(product);
  if(!next){status.textContent="This request already has 20 items.";return true;}
  next.q.focus({preventScroll:true});return true;
 }
 function emailLines(){
  const picked=items().filter(x=>x.product).map(x=>x.product+" | quantity: "+(x.quantity||""));
  const fulfillment=txt("quote-fulfillment");
  return [fulfillment?"Pickup or shipping: "+fulfillment:"",...picked].filter(Boolean);
 }
 window.AWLQuote={addProduct,emailLines};
 row();
 add.addEventListener("click",()=>{if(!busy&&!received)row()?.p.focus();});
 again.addEventListener("click",()=>{reset();by("f-name").focus();});
 form.addEventListener("submit",async e=>{
  e.preventDefault();
  if(busy||received||!available||!form.reportValidity())return;
  const data={name:txt("f-name"),company:txt("f-co"),email:txt("f-email"),phone:txt("f-phone"),
   business:txt("f-type"),fulfillment:txt("quote-fulfillment"),notes:txt("f-msg"),website:txt("quote-website"),items:items()};
  if(!data.name||!data.company||data.items.some(i=>!i.product||!Number.isInteger(i.quantity)||i.quantity<1||i.quantity>9999)){
   status.textContent="Enter your contact details and a valid quantity for every product.";return;
  }
  busy=true;submit.disabled=true;status.textContent="Sending request…";
  try{
   const key=await requestKey(data);
   let requestId=attempts.get(key);
   if(!requestId){try{requestId=sessionStorage.getItem(key);}catch{}}
   if(!requestId)requestId=crypto.randomUUID();
   attempts.set(key,requestId);
   if(attempts.size>10)attempts.delete(attempts.keys().next().value);
   try{sessionStorage.setItem(key,requestId);}catch{}
   const r=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"submit",requestId,...data}),cache:"no-store"});
   const result=await r.json();
   if(!r.ok){status.textContent=[400,409,429,503].includes(r.status)&&typeof result.error==="string"?result.error:"Couldn’t confirm the request. Retry with the same details.";return;}
   if(!/^[a-f0-9-]{36}$/.test(result.receipt||""))throw Error("No receipt");
   attempts.delete(key);try{sessionStorage.removeItem(key);}catch{}
   received=true;again.hidden=false;
   status.textContent="Request received. Your request number is "+result.receipt.toUpperCase()+".";
   status.focus();
  }catch{status.textContent="Couldn’t confirm the request. Retry with the same details before using email.";}
  finally{busy=false;submit.disabled=received||!available;}
 });
 fetch(endpoint,{cache:"no-store"}).then(async r=>{
  if(!r.ok)throw Error("Unavailable");
  available=(await r.json()).available===true;
  submit.hidden=!available;submit.disabled=!available;
  status.textContent=available?"Send directly to Atlanta Wholesale LED. You’ll get a request number.":"Online sending is unavailable. You can still open an email draft.";
 }).catch(()=>{status.textContent="Online sending is unavailable. You can still open an email draft.";});
})();
