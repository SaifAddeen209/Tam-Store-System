import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { CatalogView } from "@/components/catalog";
import { Footer, Header } from "@/components/chrome";
import { getCatalog } from "@/lib/catalog";
import { isLang } from "@/lib/i18n";
import { viewRegions } from "@/lib/view";
import logo from "../../../public/logo.webp";

export const metadata: Metadata = { alternates: { languages: { ar: "/ar", en: "/en" } } };

export default async function Home({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  const { categories, products, regions } = await getCatalog();
  const items = products.map((p) => {
    const kinds = new Set(p.options.map((o) => o.delivery));
    return {
      id: p.id, name: p.name, category: p.category, featured: p.featured,
      from: p.options.length ? Math.min(...p.options.map((o) => o.price)) : null,
      kind: kinds.size === 2 ? "both" as const : [...kinds][0] ?? ("none" as const),
    };
  });
  return (
    <>
      <Header lang={lang} other={lang === "ar" ? "/en" : "/ar"} browse={false} />
      <CatalogView
        art={<Image className="art" src={logo} alt="" sizes="(min-width: 1100px) 520px, 1px" />}
        lang={lang} items={items} regions={viewRegions(regions, lang)}
        categories={categories.map((c) => ({ id: c.id, name: lang === "ar" ? c.nameAr : c.nameEn }))}
      />
      <Footer lang={lang} />
    </>
  );
}
