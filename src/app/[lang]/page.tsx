import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { AppIcon } from "@/components/app-icon";
import { CatalogView } from "@/components/catalog";
import { Footer, Header } from "@/components/chrome";
import { getCatalog } from "@/lib/catalog";
import { isLang } from "@/lib/i18n";
import { viewRegions } from "@/lib/view";
import mark from "../../../public/mark.webp";

/** The hero shows what the store sells: well-known apps around the store's own mark. */
const wall = ["netflix", "chatgpt", "canva", "duolingo", "claude", "capcut", "gemini", "adobe-creative-cloud", "nordvpn", "disney-plus", "microsoft-office-365", "linkedin", "surfshark", "grammarly", "prime-video", "zoom"];

export const metadata: Metadata = { alternates: { languages: { ar: "/ar", en: "/en" } } };

export default async function Home({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  const { categories, products, regions } = await getCatalog();
  const items = products.map((p) => {
    const kinds = new Set(p.options.map((o) => o.delivery));
    return {
      id: p.id, name: p.name, category: p.category, featured: p.featured, many: p.options.length > 1,
      from: p.options.length ? Math.min(...p.options.map((o) => o.price)) : null,
      kind: kinds.size === 2 ? "both" as const : [...kinds][0] ?? ("none" as const),
    };
  });
  return (
    <>
      <Header lang={lang} other={lang === "ar" ? "/en" : "/ar"} browse={false} band />
      <CatalogView
        art={
          <div className="wall" aria-hidden="true">
            <span className="mark"><Image src={mark} alt="" sizes="170px" loading="eager" /></span>
            {wall.map((id) => <AppIcon key={id} id={id} name={id} size={92} eager />)}
          </div>
        }
        lang={lang} items={items} regions={viewRegions(regions, lang)}
        categories={categories.map((c) => ({ id: c.id, name: lang === "ar" ? c.nameAr : c.nameEn }))}
      />
      <Footer lang={lang} />
    </>
  );
}
