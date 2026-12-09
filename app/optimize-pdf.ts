import { PDFDocument, PDFName, PDFRawStream, PDFNumber } from "pdf-lib";

export async function optimizePdf(original:Uint8Array, quality:number, target?:number){
 const doc=await PDFDocument.load(original,{updateMetadata:false});
 const name=PDFName.of;
 const save=()=>doc.save({useObjectStreams:true,addDefaultPage:false,updateFieldAppearances:false});
 let best=await save();if(best.length>=original.length)best=original;
 let changed=0;
 if(target!==undefined&&best.length<=target)return {bytes:best,changed};
 for(const [ref,obj] of doc.context.enumerateIndirectObjects()){
  if(!(obj instanceof PDFRawStream))continue;
  const d=obj.dict;
  // Only simple RGB JPEG images: preserve masks, color profiles, decode arrays and other formats.
  if(d.get(name("Subtype"))!==name("Image")||d.get(name("Filter"))!==name("DCTDecode")||d.get(name("ColorSpace"))!==name("DeviceRGB")||d.has(name("Mask"))||d.has(name("SMask"))||d.has(name("Decode"))||d.has(name("DecodeParms"))||d.has(name("ImageMask")))continue;
  const w=d.get(name("Width")),h=d.get(name("Height")),bits=d.get(name("BitsPerComponent"));
  if(!(w instanceof PDFNumber)||!(h instanceof PDFNumber)||!(bits instanceof PDFNumber)||bits.asNumber()!==8)continue;
  const width=w.asNumber(),height=h.asNumber();
  const source=obj.getContents();
  if(source.length<32768||width*height>16000000||width<1||height<1)continue;
  let bitmap:ImageBitmap|undefined;let canvas:HTMLCanvasElement|undefined;
  try{
   bitmap=await createImageBitmap(new Blob([new Uint8Array(source)],{type:"image/jpeg"}),{imageOrientation:"none"});
   if(bitmap.width!==width||bitmap.height!==height)continue;
   canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;
   const ctx=canvas.getContext("2d");if(!ctx)continue;
   ctx.drawImage(bitmap,0,0);
   const blob=await new Promise<Blob|null>(resolve=>canvas!.toBlob(resolve,"image/jpeg",quality));
   if(!blob||blob.size>=source.length*.95)continue;
   const bytes=new Uint8Array(await blob.arrayBuffer());
   const dict=d.clone(doc.context);dict.set(name("Length"),PDFNumber.of(bytes.length));
   doc.context.assign(ref,PDFRawStream.of(dict,bytes));changed++;
  }catch{continue;}finally{bitmap?.close();if(canvas){canvas.width=0;canvas.height=0;}}
 }
 if(changed){const candidate=await save();if(candidate.length<best.length)best=candidate;else changed=0;}
 return {bytes:best,changed};
}
