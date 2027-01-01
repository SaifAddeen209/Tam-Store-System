import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppIcon } from "@/components/app-icon";
import { BottomNav } from "@/components/bottom-nav";
import { HomeList } from "@/components/catalog";
import { Header } from "@/components/chrome";
import { Hero } from "@/components/hero";
import { HomeFooter } from "@/components/home-footer";
import { Faq, Perks, Steps } from "@/components/home-lower";
import { getCatalog } from "@/lib/catalog";
import { dict, isLang } from "@/lib/i18n";
import { viewCategories, viewItems, viewRegions } from "@/lib/view";

export const metadata: Metadata = { alternates: { languages: { ar: "/ar", en: "/en" } } };

export default async function Home({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  const { categories, products, regions } = await getCatalog();
  const t = dict[lang];
  const sold = products.reduce((n, p) => n + p.sold, 0);
  // A ranking of one or two says little, so it waits for a third product.
  const best = products.filter((p) => p.sold > 0).sort((a, b) => b.sold - a.sold).slice(0, 6);
  // Everything the home page draws in its own way hangs on this name, so no other page can take it up.
  return (
    <div className="home">
      <Header lang={lang} other={lang === "ar" ? "/en" : "/ar"} current="home" regions={viewRegions(regions, lang)} live="home" tabbar />
      <HomeList
        hero={<Hero lang={lang} />}
        after={best.length > 2 && (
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
        below={<><Steps lang={lang} /><Perks lang={lang} /><Faq lang={lang} /></>}
        lang={lang} items={viewItems(products)} regions={viewRegions(regions, lang)} categories={viewCategories(categories, lang)}
      />
      <HomeFooter lang={lang} services={products.length} sold={sold} />
      <BottomNav lang={lang} current="home" />
    </div>
  );
}
