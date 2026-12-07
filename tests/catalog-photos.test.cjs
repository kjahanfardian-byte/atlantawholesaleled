const {test}=require("node:test"), a=require("node:assert/strict"), fs=require("node:fs"), path=require("node:path"), {createHash}=require("node:crypto");
const root=path.resolve(__dirname,"..");
const html=fs.readFileSync(path.join(root,"index.html"),"utf8"), photos=fs.readFileSync(path.join(root,"tools/catalog-photos/source.json"),"utf8");
const filesBuild=require("../tools/catalog-photos/build.cjs");
const configuration=fs.readFileSync(path.join(root,"netlify.toml"),"utf8");
const imageMap=JSON.parse(photos),fixtureKey="backlit-1x4-front",alternate="backlit-1x4-angle";
const slice=(start,end)=>{const x=html.indexOf(start),y=html.indexOf(end,x);a.ok(x>=0&&y>x,start);return html.slice(x,y);};
const resolver=slice("const CATALOG_PHOTO_VERSION","function imgFail");
test("clean output preserves every original photo byte with a matching manifest and leaves the permit build first",()=>{
 a.match(configuration,/sh tools\/permit-pdf\/build\.sh && node tools\/catalog-photos\/build\.cjs/);
 a.equal(html.includes("data:image/webp;base64,"),false);
 const output=new Map([["/virtual/permit-assets/pdf-lib.min.js","unchanged fixture"],["/virtual/permit-assets/fontkit.umd.min.js","unchanged fixture"]]),dirs=[];
 const io={
  readFileSync(p){if(p==="/virtual/index.html")return html;if(p==="/virtual/tools/catalog-photos/source.json")return photos;throw Error(p);},
  mkdirSync(p){dirs.push(p);},
  writeFileSync(p,b){output.set(p,b);}
 };
 a.equal(filesBuild.writeCatalog("/virtual",io),Object.keys(imageMap).length);
 const version=createHash("sha256").update(photos).digest("hex").slice(0,16);
 a.deepEqual(dirs,["/virtual/catalog-photos/"+version]);
 a.equal(output.get("/virtual/permit-assets/pdf-lib.min.js"),"unchanged fixture");
 a.equal(output.get("/virtual/permit-assets/fontkit.umd.min.js"),"unchanged fixture");
 for(const [key,dataUri] of Object.entries(imageMap)){
  a.equal(output.get("/virtual/catalog-photos/"+version+"/"+key+".webp").toString("base64"),dataUri.split(",")[1]);
 }
 a.throws(()=>filesBuild.catalogAssets(photos+" ",html),/version\/key manifest/);
});
test("main drawer uses original generated assets and thumbnail click switches the active photo",()=>{
 const elements=new Map(), create=()=>({hidden:true,textContent:"",innerHTML:"",attrs:{},click:null,classList:{add(){},remove(){}},
  setAttribute(k,v){this.attrs[k]=v;},addEventListener(_type,fn){this.click=fn;},focus(){parent.focused=this;},querySelectorAll(){return thumbs;}});
 const parent={body:{style:{}},activeElement:{},getElementById(id){if(!elements.has(id))elements.set(id,create());return elements.get(id);}};
 const thumbs=[create(),create()];
 const pics=[{name:"Fictional panel",cat:0,photos:[["Front",fixtureKey],["Angle",alternate]],specs:[],desc:"Fictional"}];
 const part=slice("function imageFor(","function render()")+slice("function openDrawer(","function closeDrawer()");
 const logic=new Function("document","PRODUCTS","CATS","SIL","thumbs",resolver+
  'const drawer=document.getElementById("drawer"),scrim=document.getElementById("scrim");let current,lastFocus;'+part+';return {openDrawer,photoSrc};')
  (parent,pics,["Indoor"],["<svg></svg>"],thumbs);
 logic.openDrawer(0);
 const main=parent.getElementById("d-ph"), expected=logic.photoSrc(fixtureKey);
 a.match(expected,/^\/catalog-photos\//);
 a.ok(main.innerHTML.includes(expected));
 a.ok(parent.getElementById("d-thumbs").innerHTML.includes(logic.photoSrc(alternate)));
 a.equal(parent.getElementById("drawer").attrs["aria-hidden"],"false");
 thumbs[1].click();
 a.ok(main.innerHTML.includes(logic.photoSrc(alternate)));
 a.equal(thumbs[1].attrs["aria-pressed"],"true");
 a.equal(logic.photoSrc("https://example.invalid/live.png"),"https://example.invalid/live.png");
 a.equal(logic.photoSrc("unknown-photo"),null);
});
test("cold PDF waits for both photo loads, embeds both, and retries a missing built-in instead of silently skipping it",async()=>{
 const events=[], rendered=[],downloads=[], queue=[];
 const pics=[fixtureKey,alternate].map(k=>({name:"Fictional panel",key:["fixture"],photos:[["Front",k]],specs:[],desc:"Fictional"}));
 let failed=true;
 class Img{set src(s){if(!s)return;events.push(s);this.track=s;this.naturalWidth=100;this.naturalHeight=100;queue.push(this);}}
 const el={disabled:false,value:"Demo",textContent:""};
 const doc={getElementById:()=>el,createElement(type){a.equal(type,"canvas");let used;
  return {getContext(){return {fillRect(){},drawImage(im){used=im.track;}};},toDataURL(){return used;}};
 }};
 class Pdf{
  setFillColor(){} rect(){} setTextColor(){} setFont(){} setFontSize(){} text(){} setDrawColor(){} line(){} roundedRect(){} addPage(){}
  splitTextToSize(s){return [s];} save(name){downloads.push(name);} addImage(img){rendered.push(img);}
 }
 const fn=new Function("window","document","Image","location","selected","PRODUCTS","bStatus",resolver+
  slice("const jpegCache","document.getElementById(\"b-build\").addEventListener")+';return buildPdf;')
  ({jspdf:{jsPDF:Pdf}},doc,Img,{origin:"https://example.invalid"},new Set([0,1]),pics,el);
 const first=fn();a.equal(queue.length,2); a.equal(downloads.length,0);
 queue[0].onload();queue[1].onerror();
 await a.rejects(first,/catalog photo couldn’t load/);a.equal(downloads.length,0);
 const retry=fn();a.equal(queue.length,3); a.equal(downloads.length,0);queue[2].onload();await retry;
 a.equal(rendered.length,2);a.equal(downloads.length,1);
 a.ok(rendered[0].endsWith(fixtureKey+".webp"));a.ok(rendered[1].endsWith(alternate+".webp"));
 a.equal(events.length,3);
});
