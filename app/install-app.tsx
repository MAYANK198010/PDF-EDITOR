"use client";
import { useEffect, useState } from "react";
import { Download } from "lucide-react";
interface InstallEvent extends Event { prompt(): Promise<void>; userChoice: Promise<{outcome:string}> }
export default function InstallApp({hero=false}:{hero?:boolean}){
 const [event,setEvent]=useState<InstallEvent|null>(null);
 const [installed,setInstalled]=useState(false);
 const [help,setHelp]=useState(false);
 useEffect(()=>{
 const media=window.matchMedia("(display-mode: standalone)");
 const sync=()=>setInstalled(media.matches || Boolean((navigator as Navigator & {standalone?:boolean}).standalone));
 sync(); media.addEventListener("change",sync);
 const capture=(e:Event)=>{e.preventDefault();setEvent(e as InstallEvent)};
 const done=()=>{setInstalled(true);setEvent(null);setHelp(false)};
 window.addEventListener("beforeinstallprompt",capture);window.addEventListener("appinstalled",done);
 if("serviceWorker" in navigator && process.env.NODE_ENV==="production") navigator.serviceWorker.register("/sw.js").catch(()=>{});
 return ()=>{media.removeEventListener("change",sync);window.removeEventListener("beforeinstallprompt",capture);window.removeEventListener("appinstalled",done)};
 },[]);
 async function install(){if(!event){setHelp(true);return;}try{await event.prompt();const choice=await event.userChoice;if(choice.outcome==="accepted"){setInstalled(true);setHelp(false);}}catch{setHelp(true);}finally{setEvent(null);}}
 return <><button type="button" onClick={install} disabled={installed} className={hero?"inline-flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-700 bg-white px-6 py-3.5 text-sm font-bold text-emerald-800 sm:w-auto disabled:opacity-60":"inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#173f2d] px-3 py-2 text-xs font-bold text-white disabled:opacity-60"}><Download size={16}/>{installed?"App installed":"Download App"}</button>{help&&<div role="dialog" aria-label="Install FREE EDITOR" className="fixed inset-x-4 top-20 z-50 mx-auto max-w-sm rounded-2xl border bg-white p-5 shadow-xl"><h2 className="font-bold">Install FREE EDITOR</h2><p className="mt-2 text-sm">Chrome or Edge: open the browser menu and choose Install app or Add to home screen. On iPhone or iPad: open Safari, tap Share, then Add to Home Screen. Availability depends on your browser.</p><button onClick={()=>setHelp(false)} className="mt-4 rounded-lg border px-4 py-2 text-sm">Close</button></div>}</>;
}
