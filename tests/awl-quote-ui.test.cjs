const {test}=require("node:test"),a=require("node:assert/strict"),{readFileSync}=require("node:fs"),{resolve}=require("node:path");
const src=readFileSync(resolve(__dirname,"../quote-intake.js"),"utf8");
class El{
 constructor(tag,doc){this.tag=tag;this.doc=doc;this.children=[];this.value="";this.textContent="";this.disabled=false;this.hidden=false;this.handlers={};}
 append(...children){this.children.push(...children);}
 replaceChildren(...children){this.children=children;}
 remove(){for(const p of this.doc.nodes)if(p.children.includes(this))p.children=p.children.filter(x=>x!==this);}
 setAttribute(k,v){this[k]=v;}
 all(){return this.children.flatMap(c=>[c,...c.all()]);}
 querySelector(sel){return this.all().find(x=>x.className===sel.slice(1));}
 addEventListener(e,f){this.handlers[e]=f;}
 focus(){this.doc.focused=this;}
 reportValidity(){return true;}
 reset(){for(const e of this.doc.nodes)e.value="";}
 fire(e){return this.handlers[e]?.({preventDefault(){}});}
}
const inputIds=["f-name","f-co","f-email","f-phone","f-type","quote-fulfillment","f-msg","quote-website"];
function setup(fetch,shared=new Map()){
 const doc={nodes:[],createElement(tag){const e=new El(tag,this);this.nodes.push(e);return e;}};
 const ids=Object.fromEntries([...inputIds,"form","quote-items","quote-submit","quote-status","quote-again","quote-add"].map(id=>[id,doc.createElement(id)]));
 ids["quote-submit"].hidden=ids["quote-submit"].disabled=true;
 doc.getElementById=id=>ids[id]||null;
 const win={};
 const sessionStorage={getItem:k=>shared.get(k)||null,setItem:(k,v)=>shared.set(k,v),removeItem:k=>shared.delete(k)};
 new Function("document","window","fetch","sessionStorage",src)(doc,win,fetch,sessionStorage);
 return {doc,ids,win,ready:new Promise(r=>setImmediate(r))};
}
function fill(s){
 const defaults=["Sample Buyer","Sample Electric","buyer@example.invalid","","Other trade","Tucker pickup","No live customer",""];
 inputIds.forEach((id,i)=>s.ids[id].value=defaults[i]);
 s.win.AWLQuote.addProduct("Fictional Bay");
 s.doc.focused.value="3";
}
test("disabled online intake keeps a functioning catalog-to-email fallback without a write",async()=>{
 const posted=[];
 const s=setup(async(_url,req)=>{if(req.method==="POST")posted.push(req);return Response.json({available:false});});
 await s.ready;fill(s);
 a.deepEqual(s.win.AWLQuote.emailLines(),["Pickup or shipping: Tucker pickup","Fictional Bay | quantity: 3"]);
 await s.ids.form.fire("submit");
 a.equal(s.ids["quote-submit"].hidden,true);a.deepEqual(posted,[]);
});
test("failed acknowledgement is not success; same-tab reload keeps submission ID; a receipt is shown only on real confirmation",async()=>{
 const posted=[],shared=new Map(),receipt="ed2b62ce-f395-435f-af94-ff0e805ed254";
 const fetch=async(_url,req)=>{
  if(!req.method)return Response.json({available:true});
  posted.push(JSON.parse(req.body));
  if(posted.length===1)throw Error("acknowledgement dropped");
  return Response.json({receipt},{status:200});
 };
 let s=setup(fetch,shared);await s.ready;
 a.equal(s.ids["quote-submit"].hidden,false);
 fill(s);await s.ids.form.fire("submit");
 a.match(s.ids["quote-status"].textContent,/Couldn’t confirm/);
 a.equal(posted[0].items[0].quantity,3);
 a.equal(posted[0].fulfillment,"Tucker pickup");
 a.equal([...shared.keys()].some(k=>k.includes("example.invalid")),false);
 s=setup(fetch,shared);await s.ready;fill(s);
 await s.ids.form.fire("submit");a.equal(posted[0].requestId,posted[1].requestId);
 a.match(s.ids["quote-status"].textContent,new RegExp(receipt.toUpperCase()));
 a.equal(s.ids["quote-submit"].disabled,true);
 await s.ids.form.fire("submit");a.equal(posted.length,2);
 await s.ids["quote-again"].fire("click");fill(s);
 await s.ids.form.fire("submit");a.notEqual(posted[1].requestId,posted[2].requestId);
});
