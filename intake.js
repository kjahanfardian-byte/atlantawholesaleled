'use strict';
const form=document.getElementById('f'),msg=document.getElementById('msg');
form.addEventListener('submit',async e=>{
 e.preventDefault();
 const d=Object.fromEntries(new FormData(form).entries());
 if(!d.business.trim()||!d.address.trim()||!(d.client_phone.trim()||d.client_email.trim())){msg.textContent='Please add the business, the address, and a phone or email.';return;}
 const btn=form.querySelector('button');btn.disabled=true;msg.textContent='Sending…';
 try{
  const r=await fetch('https://byqzgilixiyvcxcszjrv.supabase.co/functions/v1/awl-jobs',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'intake',...d})});
  const out=await r.json().catch(()=>({}));
  if(!r.ok)throw Error(out.error||'Could not send');
  form.reset();msg.textContent='Got it — we’ll be in touch shortly. Text photos of the wall or sign to (678) 462-8061.';
 }catch(err){msg.textContent=err.message;btn.disabled=false;}
});
