import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { lang as rootLang } from "next/root-params";
import { Suspense } from "react";
import { Header } from "@/components/chrome";
import { HelpCard, HelpLink, JourneyEnd } from "@/components/journey-ends";
import { ProductForm } from "@/components/product-form";
import { ProductArt, ProductHead } from "@/components/product-head";
import { getCatalog } from "@/lib/catalog";
import { dict, isLang } from "@/lib/i18n";
import { viewRegions } from "@/lib/view";

type Props = PageProps<"/[lang]/p/[slug]">;

async function load({ params }: Props) {
  const { lang, slug } = await params;
  const catalog = await getCatalog();
  const product = catalog.products.find((p) => p.id === slug);
  if (!isLang(lang) || !product) notFound();
  const section = catalog.categories.find((c) => c.id === product.category)!;
  const ar = lang === "ar";
  const tagline = (ar ? product.taglineAr : product.taglineEn) ?? (ar ? section.nameAr : section.nameEn);
  return { lang, slug, product, tagline, regions: viewRegions(catalog.regions, lang) };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { slug, product, tagline } = await load(props);
  return { title: product.name, description: tagline, alternates: { languages: { ar: `/ar/p/${slug}`, en: `/en/p/${slug}` } } };
}

/**
 * There is no generateStaticParams here on purpose. With it, Next stores the catalogue of the last deploy inside the
 * part all product pages share: a changed price then shows late, and a product added later does not open.
 * Pages are drawn on each visit instead, from the cached catalogue and without reaching the database.
 */
export default async function ProductPage(props: Props) {
  const lang = await rootLang();
  if (!lang || !isLang(lang)) notFound();
  return (
    <Suspense fallback={<div className="home journey"><Header lang={lang} current="product" /><main className="w wait mute" role="status">{dict[lang].loading}</main></div>}>
      <Body {...props} />
    </Suspense>
  );
}

async function Body(props: Props) {
  const { lang, slug, product, tagline, regions } = await load(props);
  return (
    <div className="home journey">
      <Header lang={lang} other={`/${lang === "ar" ? "en" : "ar"}/p/${slug}`} current="product" regions={regions} />
      <div className="trip">
        <ProductForm
          lang={lang} id={slug} name={product.name} options={product.options} regions={regions}
          head={<ProductHead lang={lang} id={slug} name={product.name} tagline={tagline} sold={product.sold} />} art={<ProductArt id={slug} name={product.name} />}
          help={<HelpLink lang={lang} text={product.name} />} support={<HelpCard lang={lang} text={product.name} />}
        />
        <JourneyEnd lang={lang} />
      </div>
    </div>
  );
}
