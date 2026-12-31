"use client";
import Link from "next/link";
import { useDeferredValue, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { dict, type Lang } from "@/lib/i18n";
import { waveOf } from "@/lib/logos";
import { convert, format } from "@/lib/money";
import { CategoryBar } from "./category-bar";
import { Icon } from "./icons";
import { ProductMark } from "./product-mark";
import { useRegion } from "./region";
import { setQuery, useQuery } from "./search";

export type Item = { id: string; name: string; category: string; featured: number | null; sold: number; from: number | null; many: boolean; kind: "both" | "shared" | "email" | "none" };
export type RegionView = { id: string; name: string; symbol: string; decimals: number; rate: number };

/** How wide the display font's letters are, in parts of the letter size. Any other letter counts as 0.72. */
const widths: [number, string][] = [[1.05, "mW"], [0.95, "wM"], [0.79, "ADHNOQ"], [0.75, "GKUX"], [0.7, "BCEPRZbdhpq0"], [0.65, "SVgknou5689"], [0.61, "FTYaevxy2347"], [0.56, "JLcsz+"], [0.44, "frt-/()1"], [0.32, "Iijl"], [0.28, " .,:;'!|"]];
/** How wide a name is, so a long one goes in two smaller lines instead of making its row taller. */
const nameWidth = (name: string) => [...name].reduce((w, c) => w + (widths.find(([, letters]) => letters.includes(c))?.[0] ?? 0.72), 0);

/** The number and its currency, as one text. `--em` is about how wide they are together, so a long one is set a little smaller. */
function Price({ amount, decimals, symbol }: { amount: number; decimals: number; symbol: string }) {
  const n = format(amount, decimals, "").trim();
  const em = [...n].reduce((w, c) => w + (c === "0" ? 0.72 : /\d/.test(c) ? 0.62 : 0.32), 0) + [...symbol].reduce((w, c) => w + (/[A-Z]/.test(c) ? 0.56 : 0.4), 0.28);
  return (
    <strong className="price" style={{ "--em": em.toFixed(2) } as CSSProperties}>
      {n} <span className="unit">{symbol}</span>
    </strong>
  );
}

/** `after` closes the list, inside its width. `below` is the rest of the page, from edge to edge. */
export function CatalogView({ lang, items, categories, regions, hero, after, below }: {
  lang: Lang; hero: ReactNode; after: ReactNode; below: ReactNode; items: Item[]; categories: { id: string; name: string }[]; regions: RegionView[];
}) {
  const t = dict[lang];
  const region = useRegion(regions);
  const query = useQuery();
  const [section, setSection] = useState("picks");
  const title = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const q = useDeferredValue(query).trim().toLowerCase();
  const searching = q !== "";
  // The hero holds the page's top heading; it is put away while searching, so the results take its place.
  const Heading = searching ? "h1" : "h2";
  const list = searching
    ? items.filter((i) => i.name.toLowerCase().includes(q))
    : section === "all" ? items
    : section === "picks" ? items.filter((i) => i.featured !== null).sort((a, b) => a.featured! - b.featured!)
    : items.filter((i) => i.category === section);
  const kinds = { both: t.kindBoth, shared: t.kindShared, email: t.kindEmail, none: t.unavailable };
  const head = searching ? t.results : section === "all" ? t.allPlans : section === "picks" ? t.startHere : categories.find((c) => c.id === section)?.name;
  const all = () => { setQuery(""); setSection("all"); };
  const picks = !searching && section === "picks";
  // The link leaves with the picks, so the keyboard is handed to the new list's heading.
  const viewAll = () => { all(); requestAnimationFrame(() => heading.current?.focus({ preventScroll: true })); };

  return (
    <main>
      {/* While searching the results come right under the header. */}
      {!searching && hero}
      {/* The sections stay in reach along the list, and leave with it. A link from below comes here, because a stuck bar has no place of its own. */}
      <div className="list" id={`list-${lang}`}>
        <div className="shelf" id={`categories-${lang}`}>
          <CategoryBar
            sections={[{ id: "picks", name: t.picks }, { id: "all", name: t.all }, ...categories]}
            chosen={searching ? null : section}
            onChoose={(id) => { setQuery(""); setSection(id); }}
            labels={{ group: t.sections, back: t.tabsBack, more: t.tabsMore }}
          />
        </div>
        <div className="w catalog" id={`catalog-${lang}`}>
          <section aria-labelledby={title}>
            <div className="list-head">
              <Heading id={title} ref={heading} tabIndex={-1}>{head}</Heading>
              {/* Over the picks the number is only read out; the way to everything else takes its place. */}
              <span className={picks ? "sr" : "mute"} role="status">{t.count(list.length)}</span>
              {picks && (
                <button type="button" className="view-all" onClick={viewAll}>
                  {t.viewAll}<span className="sr"> ({t.count(items.length)})</span>
                  <Icon name="arrow" className="forward" />
                </button>
              )}
            </div>
            {/* The picks' short last row sits in the middle, at the same card size. Other lists start at the side. */}
            <div className={picks ? "cards even" : "cards"}>
              {list.map((i) => (
                <Link key={i.id} className="card" href={`/${lang}/p/${i.id}`}>
                  <span className="wave" style={{ "--day": `url(${waveOf(i.id)}-light.webp)`, "--night": `url(${waveOf(i.id)}-dark.webp)` } as CSSProperties}>
                    <ProductMark id={i.id} name={i.name} />
                  </span>
                  <span className="about">
                    <bdi className="name" style={{ "--em": nameWidth(i.name).toFixed(2), ...(!/\s/.test(i.name) && { "--least": 0.69 }) } as CSSProperties}>{i.name}</bdi>
                    <span className="kind">
                      <span>{i.kind !== "none" && <Icon name={i.kind === "email" ? "mail" : "users"} size={17} />}{kinds[i.kind]}</span>
                    </span>
                    {/* Only read out: the picture of the card has no room for it, and the product's page shows it. */}
                    {i.sold > 0 && <span className="sr">{t.sold(i.sold)}</span>}
                  </span>
                  <span className="card-cut" aria-hidden="true" />
                  <span className="deal">
                    {i.from !== null && (
                      <span className="cost">
                        {region && (
                          <>
                            <small>{i.many ? t.from : t.price}</small>{" "}
                            <Price amount={convert(i.from, region.rate, region.decimals)} decimals={region.decimals} symbol={region.symbol} />
                          </>
                        )}
                      </span>
                    )}
                    <span className="go">{t.view}<Icon name="arrow" size={22} className="forward" /></span>
                  </span>
                </Link>
              ))}
            </div>
            {list.length === 0 && (
              <div className="empty">
                <p>{t.noResults}</p>
                <button type="button" className="btn line" onClick={all}>{t.showEvery}</button>
              </div>
            )}
          </section>
          {after}
        </div>
      </div>
      {below}
    </main>
  );
}
