import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BottomNav } from "@/components/bottom-nav";
import { CatalogList } from "@/components/catalog";
import { Header } from "@/components/chrome";
import { HomeFooter } from "@/components/home-footer";
import { getCatalog } from "@/lib/catalog";
import { dict, isLang } from "@/lib/i18n";
import { viewCategories, viewItems, viewRegions } from "@/lib/view";

export async function generateMetadata({ params }: PageProps<"/[lang]/subscriptions">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLang(lang)) return {};
  return {
    title: dict[lang].allPlans,
    alternates: { canonical: `/${lang}/subscriptions`, languages: { ar: "/ar/subscriptions", en: "/en/subscriptions" } },
  };
}

/** Every subscription in the store, by section. It wears the home page's clothes: the same bar, cards and footer. */
export default async function Subscriptions({ params }: PageProps<"/[lang]/subscriptions">) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  const { categories, products, regions } = await getCatalog();
  return (
    <div className="home">
      <Header lang={lang} other={lang === "ar" ? "/en/subscriptions" : "/ar/subscriptions"} current="catalog" regions={viewRegions(regions, lang)} live="catalog" tabbar />
      <CatalogList lang={lang} items={viewItems(products)} categories={viewCategories(categories, lang)} regions={viewRegions(regions, lang)} />
      <HomeFooter lang={lang} services={products.length} sold={products.reduce((n, p) => n + p.sold, 0)} />
      <BottomNav lang={lang} current="catalog" />
    </div>
  );
}
