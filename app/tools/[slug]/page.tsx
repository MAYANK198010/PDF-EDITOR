import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { seoTools } from "../../seo-tools";
export const dynamicParams=false;
export function generateStaticParams(){return seoTools.map(t=>({slug:t.slug}));}
export function generateMetadata({params}:{params:{slug:string}}):Metadata{
 const t=seoTools.find(t=>t.slug===params.slug);if(!t)return {};
 const url="https://pdf-editor.uiapp.in/tools/"+t.slug+"/";
 return {title:t.title+" Online Free",description:t.description,alternates:{canonical:url},openGraph:{title:t.title+" Online Free",description:t.description,url},twitter:{card:"summary",title:t.title+" Online Free",description:t.description}};
}
export default function ToolPage({params}:{params:{slug:string}}){
 const t=seoTools.find(t=>t.slug===params.slug);if(!t)notFound();
 return <main className="shell py-10"><nav aria-label="Breadcrumb" className="mb-8 text-sm"><Link href="/">Free PDF Editor</Link> / {t.title}</nav><h1 className="text-3xl font-extrabold md:text-5xl">{t.title} Online Free</h1><p className="mt-4 max-w-2xl text-lg leading-8">{t.description}</p><Link href={"/?tool="+t.id} className="mt-6 inline-flex min-h-12 items-center rounded-xl bg-[#173f2d] px-6 font-bold text-white">Open {t.title} tool</Link><section className="mt-10 max-w-2xl"><h2 className="text-2xl font-bold">How to use {t.title}</h2><p className="mt-3 leading-7">{t.steps}</p><h2 className="mt-8 text-2xl font-bold">Use on mobile or desktop</h2><p className="mt-3 leading-7">No account required. Files are processed in your browser. Available memory and browser capabilities may limit large documents.</p></section><section className="mt-10"><h2 className="text-xl font-bold">More free PDF tools</h2><div className="mt-4 grid gap-3 sm:grid-cols-2">{seoTools.filter(x=>x.slug!==t.slug).map(x=><Link key={x.slug} href={"/tools/"+x.slug+"/"} className="rounded-xl border bg-white p-4 font-semibold">{x.title}</Link>)}</div></section></main>;
}
