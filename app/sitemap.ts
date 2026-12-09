import type { MetadataRoute } from "next";
import { seoTools } from "./seo-tools";
export default function sitemap(): MetadataRoute.Sitemap {return [{url:"https://pdf-editor.uiapp.in/"},...seoTools.map(t=>({url:"https://pdf-editor.uiapp.in/tools/"+t.slug+"/"}))];}
