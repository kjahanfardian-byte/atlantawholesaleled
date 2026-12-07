"use strict";
const fs=require("node:fs"), path=require("node:path"), {createHash}=require("node:crypto");
function catalogAssets(source,html){
 const version=createHash("sha256").update(source).digest("hex").slice(0,16);
 const declared=html.match(/const CATALOG_PHOTO_VERSION = "([a-f0-9]{16})";/)?.[1];
 const declaredKeys=html.match(/const CATALOG_PHOTO_KEYS = new Set\((\[[^\n]*\])\);/)?.[1];
 if(declared!==version||!declaredKeys)throw Error("Update the catalog photo version/key manifest before publishing changed artwork.");
 const data=JSON.parse(source), expected=JSON.parse(declaredKeys);
 const keys=Object.keys(data);
 if(!keys.length||keys.length!==expected.length||keys.some((key,i)=>key!==expected[i]))throw Error("Catalog photo key manifest mismatch.");
 const files=new Map();
 for(const key of keys){
  if(!/^[a-z0-9-]{1,100}$/.test(key))throw Error("Invalid catalog photo key.");
  const src=data[key], match=/^data:image\/webp;base64,([A-Za-z0-9+/]+={0,2})$/.exec(src);
  if(!match)throw Error("Invalid catalog WebP: "+key);
  const bytes=Buffer.from(match[1],"base64");
  if(bytes.toString("base64")!==match[1]||bytes.subarray(0,4).toString()!=="RIFF"||bytes.subarray(8,12).toString()!=="WEBP")throw Error("Catalog bytes do not match WebP: "+key);
  files.set(path.join("catalog-photos",version,key+".webp"),bytes);
 }
 return {version,files};
}
function writeCatalog(root,io=fs){
 const source=io.readFileSync(path.join(root,"tools","catalog-photos","source.json"),"utf8");
 const html=io.readFileSync(path.join(root,"index.html"),"utf8");
 const {version,files}=catalogAssets(source,html);
 io.mkdirSync(path.join(root,"catalog-photos",version),{recursive:true});
 for(const [relative,bytes] of files)io.writeFileSync(path.join(root,relative),bytes);
 console.log("Emitted "+files.size+" catalog photos for version "+version+".");
 return files.size;
}
if(require.main===module)writeCatalog(path.resolve(__dirname,"../.."));
module.exports={catalogAssets,writeCatalog};
