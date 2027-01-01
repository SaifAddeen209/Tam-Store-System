"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useDeferredValue, useId, useLayoutEffect, useReducer, useRef, type CSSProperties, type ReactNode } from "react";
import { dict, type Lang } from "@/lib/i18n";
import { waveOf } from "@/lib/logos";
import { convert, format } from "@/lib/money";
import { CategoryBar } from "./category-bar";
import { FreshLink } from "./fresh-link";
import { Icon } from "./icons";
import { leaveList } from "./journey";
import { plansPath } from "./paths";
import { useTop } from "./place";
import { ProductMark } from "./product-mark";
import { useRegion } from "./region";
import { setQuery, useQuery } from "./search";

export type Item = { id: string; name: string; category: string; featured: number | null; sold: number; from: number | null; many: boolean; kind: "both" | "shared" | "email" | "none" };
export type RegionView = { id: string; name: string; symbol: string; decimals: number; rate: number };

/** How wide the display font's letters are, in parts of the letter size. Any other letter counts as 0.72. */
const widths: [number, string][] = [[1.05, "mW"], [0.95, "wM"], [0.79, "ADHNOQ"], [0.75, "GKUX"], [0.7, "BCEPRZbdhpq0"], [0.65, "SVgknou5689"], [0.61, "FTYaevxy2347"], [0.56, "JLcsz+"], [0.44, "frt-/()1"], [0.32, "Iijl"], [0.28, " .,:;'!|"]];
/** How wide a name is, so a long one goes in two smaller lines instead of making its row taller. */
const nameWidth = (name: string) => [...name].reduce((w, c) => w + (widths.find(([, letters]) => letters.includes(c))?.[0] ?? 0.72), 0);

/** The wider half of a name, turned at its best place. One word has no halves and never turns. */
const nameHalf = (name: string) => {
  const words = name.split(/\s+/);
  return Math.min(...words.map((_, i) => Math.max(nameWidth(words.slice(0, i + 1).join(" ")), nameWidth(words.slice(i + 1).join(" ")))));
};
/** What the card's style needs to know of a name. One word cannot turn, so it is counted wide enough for a device whose own bold letters are much wider. */
function nameStyle(name: string) {
  const one = !/\s/.test(name);
  return { "--em": (nameWidth(name) * (one ? 1.22 : 1)).toFixed(2), "--half": one ? 999 : nameHalf(name).toFixed(2), ...(one && { "--least": 0.63, "--floor": "11px", "--side": "6px" }) } as CSSProperties;
}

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

/** Brings the list's heading and its first row under the stuck sections, at once. Nothing moves when both are in sight. */
function showStart(box: HTMLElement) {
  const under = box.querySelector(".shelf")!.getBoundingClientRect().bottom;
  const catalog = box.querySelector(".catalog")!;
  const first = catalog.querySelector(".card, .empty") ?? catalog;
  const bar = box.closest(".home")?.querySelector(".tabbar")?.getBoundingClientRect();
  const floor = bar?.height ? bar.top : innerHeight;
  if (catalog.querySelector(".list-head")!.getBoundingClientRect().top >= under - 1 && first.getBoundingClientRect().bottom <= floor + 1) return;
  scrollBy({ top: catalog.getBoundingClientRect().top - under, behavior: "instant" });
}

type Lists = { lang: Lang; items: Item[]; categories: { id: string; name: string }[]; regions: RegionView[] };

/** The home page's list: what the store picked, and the results of a search typed there. Everything else is in the catalogue. */
export function HomeList({ hero, after, below, ...lists }: Lists & { hero: ReactNode; after: ReactNode; below: ReactNode }) {
  return <ListView {...lists} where="home" section="picks" hero={hero} after={after} below={below} />;
}

/** All the subscriptions, whole or one section of them. The address names the section, so it can be shared and is there again after a product. */
export function CatalogList(lists: Lists) {
  return <Suspense fallback={<ListView {...lists} where="catalog" section="all" />}><AtSection {...lists} /></Suspense>;
}
function AtSection(lists: Lists) {
  const asked = useSearchParams().get("section");
  return <ListView {...lists} where="catalog" section={lists.categories.some((c) => c.id === asked) ? asked! : "all"} />;
}

/** `after` closes the list, inside its width. `below` is the rest of the page, from edge to edge. */
function ListView({ lang, items, categories, regions, where, section, hero, after, below }: Lists & {
  where: "home" | "catalog"; section: string; hero?: ReactNode; after?: ReactNode; below?: ReactNode;
}) {
  useTop();
  const t = dict[lang];
  const home = where === "home";
  const region = useRegion(regions);
  const query = useQuery(where);
  const title = useId();
  const box = useRef<HTMLDivElement>(null);
  const chosen = useRef<string>(null);
  const [, press] = useReducer((n: number) => n + 1, 0);
  const q = useDeferredValue(query).trim().toLowerCase();
  const searching = q !== "";
  // The hero holds the home page's top heading; it is put away while searching, so the results take its place.
  const Heading = searching || !home ? "h1" : "h2";
  const list = searching
    ? items.filter((i) => i.name.toLowerCase().includes(q))
    : section === "all" ? items
    : section === "picks" ? items.filter((i) => i.featured !== null).sort((a, b) => a.featured! - b.featured!)
    : items.filter((i) => i.category === section);
  const kinds = { both: t.kindBoth, shared: t.kindShared, email: t.kindEmail, none: t.unavailable };
  const head = searching ? t.results : section === "all" ? t.allPlans : section === "picks" ? t.startHere : categories.find((c) => c.id === section)?.name;
  const picks = !searching && section === "picks";

  function choose(id: string) {
    setQuery(where, "");
    if (!home) history.replaceState(null, "", plansPath(lang, id === "all" ? undefined : id));
    chosen.current = id;
    press();
  }
  // Once the chosen section is drawn. A list that was left in its middle would show the new one from there, or only its end.
  useLayoutEffect(() => {
    if (searching || chosen.current !== section || !box.current) return;
    chosen.current = null;
    showStart(box.current);
  });

  return (
    <main>
      {/* While searching the results come right under the header. */}
      {!searching && hero}
      {/* The sections stay in reach along the list, and leave with it. */}
      <div className="list" ref={box}>
        <div className="shelf">
          <CategoryBar
            sections={home
              ? [{ id: "picks", name: t.picks }, { id: "all", name: t.all, href: plansPath(lang) }, ...categories.map((c) => ({ ...c, href: plansPath(lang, c.id) }))]
              : [{ id: "all", name: t.all }, ...categories]}
            chosen={searching ? null : section}
            onChoose={choose}
            labels={{ group: t.sections, back: t.tabsBack, more: t.tabsMore, all: t.allSections }}
          />
        </div>
        <div className="w catalog">
          <section aria-labelledby={title}>
            <div className="list-head">
              <Heading id={title}>{head}</Heading>
              {/* Over the picks the number is only read out; the way to everything else takes its place. */}
              <span className={picks ? "sr" : "mute"} role="status">{t.count(list.length)}</span>
              {picks && (
                <FreshLink className="view-all" href={plansPath(lang)}>
                  {t.viewAll}<span className="sr"> ({t.count(items.length)})</span>
                  <Icon name="arrow" className="forward" />
                </FreshLink>
              )}
            </div>
            {/* The picks' short last row sits in the middle, at the same card size. Other lists start at the side. */}
            <div className={picks ? "cards even" : "cards"}>
              {list.map((i) => (
                <Link key={i.id} className="card" href={`/${lang}/p/${i.id}`} onClick={leaveList}>
                  <span className="wave" style={{ "--day": `url(${waveOf(i.id)}-light.webp)`, "--night": `url(${waveOf(i.id)}-dark.webp)` } as CSSProperties}>
                    <ProductMark id={i.id} name={i.name} />
                  </span>
                  <span className="about">
                    <bdi className="name" style={nameStyle(i.name)}>{i.name}</bdi>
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
                <FreshLink className="btn line" href={plansPath(lang)}>{t.showEvery}</FreshLink>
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
