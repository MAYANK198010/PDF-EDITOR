import { compactResources } from "./compact-resources";
import { PDFDocument, PDFName, PDFRawStream, PDFNumber, PDFArray, decodePDFRawStream } from "pdf-lib";

export async function optimizePdf(original:Uint8Array, quality:number, target?:number){
 const doc=await PDFDocument.load(original,{updateMetadata:false});
 const name=PDFName.of;
 const save=()=>doc.save({useObjectStreams:true,addDefaultPage:false,updateFieldAppearances:false});
 const duplicates=await compactResources(doc);
 let best=await save();if(best.length>=original.length)best=original;
 let changed=0;
 if(target!==undefined&&best.length<=target)return {bytes:best,changed,duplicates};
 for(const [ref,obj] of doc.context.enumerateIndirectObjects()){
  if(!(obj instanceof PDFRawStream))continue;
  const d=obj.dict;
  // Support simple RGB and grayscale JPEG/Flate images; preserve complex color and mask semantics.
  const filter=d.get(name("Filter")),color=d.get(name("ColorSpace"));const jpeg=filter===name("DCTDecode"),flate=filter===name("FlateDecode"),gray=color===name("DeviceGray");
  const profile=color instanceof PDFArray&&color.size()===2&&color.get(0)===name("ICCBased")?doc.context.lookup(color.get(1)):undefined;
  const iccRGB=flate&&profile instanceof PDFRawStream&&profile.dict.get(name("N")) instanceof PDFNumber&&(profile.dict.get(name("N")) as PDFNumber).asNumber()===3;
  const masked=d.has(name("SMask"));
  if(d.get(name("Subtype"))!==name("Image")||(!jpeg&&!flate)||(!gray&&color!==name("DeviceRGB")&&!iccRGB)||d.has(name("Mask"))||d.has(name("Decode"))||d.has(name("DecodeParms"))||d.has(name("ImageMask")))continue;
  const w=d.get(name("Width")),h=d.get(name("Height")),bits=d.get(name("BitsPerComponent"));
  if(!(w instanceof PDFNumber)||!(h instanceof PDFNumber)||!(bits instanceof PDFNumber)||bits.asNumber()!==8)continue;
  const width=w.asNumber(),height=h.asNumber();
  const source=obj.getContents();
  if(source.length<8192||width*height>16000000||width<1||height<1)continue;
  let bitmap:ImageBitmap|undefined;let canvas:HTMLCanvasElement|undefined;
  try{
   
   canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;
   const ctx=canvas.getContext("2d");if(!ctx)continue;
   if(jpeg){bitmap=await createImageBitmap(new Blob([new Uint8Array(source)],{type:"image/jpeg"}),{imageOrientation:"none"});if(bitmap.width!==width||bitmap.height!==height)continue;ctx.drawImage(bitmap,0,0);}else{const raw=decodePDFRawStream(obj).decode();const channels=gray?1:3;if(raw.length!==width*height*channels)continue;const pixels=ctx.createImageData(width,height);for(let i=0,j=0;i<raw.length;i+=channels,j+=4){pixels.data[j]=raw[i];pixels.data[j+1]=gray?raw[i]:raw[i+1];pixels.data[j+2]=gray?raw[i]:raw[i+2];pixels.data[j+3]=255;}ctx.putImageData(pixels,0,0);}
   const scale=masked||iccRGB?1:Math.min(1,quality<=.65?1800/Math.max(width,height):quality<=.76?2400/Math.max(width,height):quality<=.84?3200/Math.max(width,height):1);if(scale<1){const resized=document.createElement("canvas");resized.width=Math.max(1,Math.round(width*scale));resized.height=Math.max(1,Math.round(height*scale));const rc=resized.getContext("2d");if(!rc)continue;rc.imageSmoothingQuality="high";rc.drawImage(canvas,0,0,resized.width,resized.height);canvas.width=0;canvas.height=0;canvas=resized;}
   const blob=await new Promise<Blob|null>(resolve=>canvas!.toBlob(resolve,"image/jpeg",quality));
   if(!blob||blob.size>=source.length*.95)continue;
   const bytes=new Uint8Array(await blob.arrayBuffer());
   const dict=d.clone(doc.context);dict.set(name("Length"),PDFNumber.of(bytes.length));dict.set(name("Filter"),name("DCTDecode"));if(!iccRGB)dict.set(name("ColorSpace"),name("DeviceRGB"));dict.set(name("Width"),PDFNumber.of(canvas.width));dict.set(name("Height"),PDFNumber.of(canvas.height));
   doc.context.assign(ref,PDFRawStream.of(dict,bytes));changed++;
  }catch{continue;}finally{bitmap?.close();if(canvas){canvas.width=0;canvas.height=0;}}
 }
 if(changed){const candidate=await save();if(candidate.length<best.length)best=candidate;else changed=0;}
 return {bytes:best,changed};
}
