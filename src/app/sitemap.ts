import type { MetadataRoute } from "next";
import { getCatalog } from "@/lib/catalog";

const site = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { products } = await getCatalog();
  return ["", "/subscriptions", ...products.map((p) => `/p/${p.id}`)].map((path) => ({
    url: `${site}/ar${path}`, alternates: { languages: { ar: `${site}/ar${path}`, en: `${site}/en${path}` } },
  }));
}
