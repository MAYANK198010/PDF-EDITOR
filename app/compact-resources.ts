import { PDFDocument, PDFName, PDFRawStream, PDFDict, PDFArray, PDFRef, PDFObject } from "pdf-lib";

// Exact stream deduplication: dictionary semantics and every encoded byte must match.
export async function compactResources(doc:PDFDocument){
 const ctx=doc.context, aliases=new Map<PDFRef,PDFRef>(), groups=new Map<string,{ref:PDFRef,stream:PDFRawStream}[]>();
 const n=PDFName.of;
 for(const [ref,obj] of ctx.enumerateIndirectObjects()){
  if(!(obj instanceof PDFRawStream))continue;
  const type=obj.dict.get(n("Type"));
  if(type===n("XRef")||type===n("ObjStm")||obj.dict.has(n("StructParent"))||obj.dict.has(n("StructParents")))continue;
  const bytes=obj.getContents();if(bytes.length<128)continue;
  const dict=obj.dict.entries().filter(([k])=>k!==n("Length")).map(([k,v])=>k.toString()+" "+v.toString()).sort().join("\n");
  const digest=await crypto.subtle.digest("SHA-256",new Uint8Array(bytes));
  const key=dict+"|"+Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,"0")).join("");
  const bucket=groups.get(key)||[];
  const match=bucket.find(x=>{const b=x.stream.getContents();return b.length===bytes.length&&b.every((v,i)=>v===bytes[i]);});
  if(match)aliases.set(ref,match.ref);else{bucket.push({ref,stream:obj});groups.set(key,bucket);}
 }
 const visited=new Set<PDFObject>();
 function walk(obj:PDFObject){
  if(visited.has(obj))return;visited.add(obj);
  if(obj instanceof PDFRawStream){walk(obj.dict);return;}
  if(obj instanceof PDFDict){for(const [k,v] of obj.entries()){if(v instanceof PDFRef&&aliases.has(v))obj.set(k,aliases.get(v)!);else if(!(v instanceof PDFRef))walk(v);}}
  if(obj instanceof PDFArray){for(let i=0;i<obj.size();i++){const v=obj.get(i);if(v instanceof PDFRef&&aliases.has(v))obj.set(i,aliases.get(v)!);else if(!(v instanceof PDFRef))walk(v);}}
 }
 for(const [,obj] of ctx.enumerateIndirectObjects())walk(obj);
 // Do not delete objects referenced directly by trailer fields.
 for(const v of Object.values(ctx.trailerInfo))if(v instanceof PDFRef)aliases.delete(v);
 for(const ref of aliases.keys())ctx.delete(ref);
 return aliases.size;
}
