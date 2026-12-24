import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Footer, Header } from "@/components/chrome";
import { ProductForm } from "@/components/product-form";
import { getCatalog } from "@/lib/catalog";
import { isLang } from "@/lib/i18n";
import { viewRegions } from "@/lib/view";

type Props = PageProps<"/[lang]/p/[slug]">;

export async function generateStaticParams() {
  return (await getCatalog()).products.map((p) => ({ slug: p.id }));
}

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

export default async function ProductPage(props: Props) {
  const { lang, slug, product, tagline, regions } = await load(props);
  return (
    <>
      <Header lang={lang} other={`/${lang === "ar" ? "en" : "ar"}/p/${slug}`} />
      <ProductForm lang={lang} name={product.name} tagline={tagline} options={product.options} regions={regions} />
      <Footer lang={lang} />
    </>
  );
}
