'use strict';
(function(root){
function inputValue(value,max,label){
 const text=String(value??'').trim();
 if(!text||text.length>max||!/^[ -~]+$/.test(text))throw Error(label+' needs 1–'+max+' basic printable characters.');
 return text;
}
function validate(value){
 const project=inputValue(value.project,58,'Project name');
 const a=inputValue(value.line1,52,'Line 1'),b=inputValue(value.line2,52,'Line 2');
 const color=String(value.color??'');
 if(!/^#[0-9a-f]{6}$/i.test(color))throw Error('Select a valid sign face color.');
 const version=value.version??1;
 if(!Number.isSafeInteger(version)||version<1)throw Error('Invalid layout version.');
 return {project,a,b,color,version};
}
async function generate(value, libs, encoded){
 const i=validate(value),P=libs.PDFLib, doc=await P.PDFDocument.create();
 doc.registerFontkit(libs.fontkit);
 const fetchFont=async k=>doc.embedFont(Uint8Array.from(atob(encoded[k]),c=>c.charCodeAt(0)),{subset:true});
 const [regular,bold,brand]=await Promise.all(['regular','bold','sign'].map(fetchFont));
 const page=doc.addPage([1224,792]);
 const rgb=h=>P.rgb(...(h.match(/../g).map(x=>parseInt(x,16)/255)));
 const black=rgb('111214'),gray=rgb('62656B'),white=rgb('FFFFFF'),accent=rgb('D20B2F');
 const rect=(x,y,width,height,color)=>page.drawRectangle({x,y,width,height,color,borderWidth:0});
 const rounded=(x,y,w,h,r,color)=>{const k=r*.5522847498;page.drawSvgPath('M '+r+' 0 L '+(w-r)+' 0 C '+(w-r+k)+' 0 '+w+' '+(r-k)+' '+w+' '+r+' L '+w+' '+(h-r)+' C '+w+' '+(h-r+k)+' '+(w-r+k)+' '+h+' '+(w-r)+' '+h+' L '+r+' '+h+' C '+(r-k)+' '+h+' 0 '+(h-r+k)+' 0 '+(h-r)+' L 0 '+r+' C 0 '+(r-k)+' '+(r-k)+' 0 '+r+' 0 Z',{x,y:y+h,color,borderWidth:0});};
 const t=(x,y,text,size,font=regular,color=black)=>page.drawText(text,{x,y,size,font,color});
 const center=(x,y,text,size,font)=>t(x-font.widthOfTextAtSize(text,size)/2,y,text,size,font);
 const line=(x1,y1,x2,y2,thickness,color)=>page.drawLine({start:{x:x1,y:y1},end:{x:x2,y:y2},thickness,color});
 rect(0,672,1224,120,rgb('202123'));rect(0,672,12,120,accent);
 t(42,758,i.project+' / SIGN DESIGN PROPOSAL',13,bold,white);
 t(42,715,'Monument sign | Design A',32,bold,white);
 t(42,690,'SIGN C / Refined centered crest / Layout concept',11,regular,rgb('D4D5D7'));
 t(1127,759,'A-03',11,bold,white);
 rounded(42,624,25,25,4,accent);t(49,631,'A',13,bold,white);t(78,630,'Refined centered crest',17,bold);
 const scale=1004/271.5,x=110,y=183,w=271.5,h=113.125,iw=w-18,ih=h-18,cx=9+iw/2,cy=9+ih*.83,d=ih*.23;
 const X=v=>x+scale*v,Y=v=>y+scale*v;
 rect(x,y,w*scale,h*scale,black);rect(X(4),Y(4),(w-8)*scale,(h-8)*scale,rgb(i.color.slice(1)));
 line(X(41),Y(cy),X(cx-d/2-9),Y(cy),.65*scale,black);
 line(X(cx+d/2+9),Y(cy),X(9+iw-32),Y(cy),.65*scale,black);
 page.drawCircle({x:X(cx),y:Y(cy),size:d*scale/2,borderColor:black,borderWidth:.65*scale});
 page.drawCircle({x:X(cx),y:Y(cy),size:d*scale*.40,borderColor:black,borderWidth:.3*scale});
 center(X(cx),Y(cy-1.5),'LOGO',4.4*scale,bold);
 const cap=.65478515625;const size=scale*Math.min(21/cap,(iw-10)/brand.widthOfTextAtSize(i.a,1),(iw-10)/brand.widthOfTextAtSize(i.b,1));
 center(X(cx),Y(9+ih*.4),i.a,size,brand);center(X(cx),Y(9+ih*.075),i.b,size,brand);
 t(42,141,'Design A layout with a placeholder emblem.',12);
 t(42,120,'Replace the placeholder emblem in the approved artwork before production.',11,regular,gray);
 rounded(42,70,1140,34,4,rgb('F2F3F5'));t(55,82,'Layout concept / Not to scale / Not a permit or fabrication drawing.',10,regular,gray);
 line(42,40,1182,40,.5,rgb('CDD0D5'));t(42,25,'MONUMENT SIGN / DESIGN A',8,regular,gray);
 const rev='REV '+String(i.version).padStart(2,'0')+' | 1 / 1';t(1182-regular.widthOfTextAtSize(rev,8),25,rev,8,regular,gray);
 doc.setTitle(i.project+' - Monument Design A');doc.setCreator('Atlanta Wholesale LED');
 return doc.save();
}
 const api={validate,generate};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.AwlPermitDesign=api;
})(globalThis);
