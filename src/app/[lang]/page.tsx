import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppIcon } from "@/components/app-icon";
import { CatalogView } from "@/components/catalog";
import { Footer, Header } from "@/components/chrome";
import { getCatalog } from "@/lib/catalog";
import { dict, isLang } from "@/lib/i18n";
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
      id: p.id, name: p.name, category: p.category, featured: p.featured, sold: p.sold, many: p.options.length > 1,
      from: p.options.length ? Math.min(...p.options.map((o) => o.price)) : null,
      kind: kinds.size === 2 ? "both" as const : [...kinds][0] ?? ("none" as const),
    };
  });
  const t = dict[lang];
  const sold = products.reduce((n, p) => n + p.sold, 0);
  // A ranking of one or two says little, so it waits for a third product.
  const best = products.filter((p) => p.sold > 0).sort((a, b) => b.sold - a.sold).slice(0, 6);
  return (
    <>
      <Header lang={lang} other={lang === "ar" ? "/en" : "/ar"} browse={false} />
      <CatalogView
        art={
          <div className="wall" aria-hidden="true">
            <span className="mark"><Image src={mark} alt="" sizes="140px" loading="eager" /></span>
            {wall.map((id) => <AppIcon key={id} id={id} name={id} size={76} eager />)}
          </div>
        }
        after={
          <>
            {best.length > 2 && (
              <section className="best" aria-labelledby="best">
                <div><h2 id="best">{t.bestTitle}</h2><p className="mute">{t.bestText}</p></div>
                <ol>
                  {best.map((p) => (
                    <li key={p.id}>
                      <Link href={`/${lang}/p/${p.id}`}>
                        <AppIcon id={p.id} name={p.name} size={44} />
                        <span className="grow">
                          <span className="line-up"><bdi className="name">{p.name}</bdi><span>{t.sold(p.sold)}</span></span>
                          <span className="meter" aria-hidden="true"><i style={{ width: `${(p.sold / best[0].sold) * 100}%` }} /></span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ol>
              </section>
            )}
            <section className="how" aria-labelledby="how">
              <h2 id="how">{t.howTitle}</h2>
              <ol>{t.steps.map((s, i) => <li key={s}><b className="display">{i + 1}</b>{s}</li>)}</ol>
              <dl aria-label={t.statsTitle}>
                {sold > 0 && <div><dt>{t.soldAll}</dt><dd className="display">{sold.toLocaleString("en-US")}</dd></div>}
                <div><dt>{t.toolCount}</dt><dd className="display">{products.length}</dd></div>
                <div><dt>{t.support}</dt><dd className="display"><bdi dir="ltr">24/7</bdi></dd></div>
              </dl>
            </section>
          </>
        }
        lang={lang} items={items} regions={viewRegions(regions, lang)}
        categories={categories.map((c) => ({ id: c.id, name: lang === "ar" ? c.nameAr : c.nameEn }))}
      />
      <Footer lang={lang} />
    </>
  );
}
