import { readFile, writeFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import sharp from "sharp";
const svg=await readFile("public/icon.svg");
for(const size of [192,512]) await sharp(svg).resize(size,size).png().toFile("out/icon-"+size+".png");
async function walk(dir){const entries=await readdir(dir,{withFileTypes:true});return (await Promise.all(entries.map(e=>e.isDirectory()?walk(dir+"/"+e.name):dir+"/"+e.name))).flat();}
const paths=(await walk("out")).filter(p=>/\.(js|css|mjs|wasm|woff2|png|svg|webmanifest)$/.test(p)||p==="out/index.html").filter(p=>!p.endsWith("/sw.js")).sort();
const hash=createHash("sha256");for(const p of paths)hash.update(await readFile(p));
const version="free-editor-"+hash.digest("hex").slice(0,16);
const urls=paths.map(p=>p==="out/index.html"?"/":p.slice(3));
await writeFile("out/sw.js",`const CACHE=${JSON.stringify(version)};
const ASSETS=${JSON.stringify(urls)};
self.addEventListener("install",event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS))));
self.addEventListener("activate",event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("free-editor-")&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",event=>{const r=event.request;const u=new URL(r.url);if(r.method!=="GET"||u.origin!==self.location.origin)return;if(r.mode==="navigate"){event.respondWith(fetch(r).catch(()=>caches.open(CACHE).then(c=>c.match("/"))));return;}if(ASSETS.includes(u.pathname))event.respondWith(caches.open(CACHE).then(async c=>(await c.match(u.pathname))||fetch(r)));});
`);
