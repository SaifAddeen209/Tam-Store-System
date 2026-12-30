"use client";
import Link from "next/link";
import { useDeferredValue, useId, useRef, useState, type ReactNode } from "react";
import { dict, type Lang } from "@/lib/i18n";
import { convert, format } from "@/lib/money";
import { CategoryBar } from "./category-bar";
import { Icon } from "./icons";
import { ProductMark } from "./product-mark";
import { useRegion } from "./region";
import { setQuery, useQuery } from "./search";

export type Item = { id: string; name: string; category: string; featured: number | null; sold: number; from: number | null; many: boolean; kind: "both" | "shared" | "email" | "none" };
export type RegionView = { id: string; name: string; symbol: string; decimals: number; rate: number };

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
                  <ProductMark id={i.id} name={i.name} />
                  <bdi className="name">{i.name}</bdi>
                  <span className="kind">{kinds[i.kind]}</span>
                  {i.sold > 0 && <span className="sold">{t.sold(i.sold)}</span>}
                  <span className="cost">
                    {region && i.from !== null && (
                      <>
                        <small>{i.many ? t.from : t.price}</small>{" "}
                        <strong className="price">{format(convert(i.from, region.rate, region.decimals), region.decimals, region.symbol)}</strong>
                      </>
                    )}
                  </span>
                  <span className="go">{t.view}</span>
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
