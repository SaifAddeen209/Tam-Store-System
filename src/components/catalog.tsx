"use client";
import Link from "next/link";
import { useDeferredValue, useState, type ReactNode } from "react";
import { dict, type Lang } from "@/lib/i18n";
import { convert, format } from "@/lib/money";
import { AppIcon } from "./app-icon";
import { setRegion, useRegion } from "./region";

export type Item = { id: string; name: string; category: string; featured: number | null; from: number | null; many: boolean; kind: "both" | "shared" | "email" | "none" };
export type RegionView = { id: string; name: string; symbol: string; decimals: number; rate: number };

export function CatalogView({ lang, items, categories, regions, art }: {
  lang: Lang; art: ReactNode; items: Item[]; categories: { id: string; name: string }[]; regions: RegionView[];
}) {
  const t = dict[lang];
  const region = useRegion(regions);
  const [query, setQuery] = useState("");
  const [section, setSection] = useState("picks");
  const q = useDeferredValue(query).trim().toLowerCase();
  const searching = q !== "";
  const list = searching
    ? items.filter((i) => i.name.toLowerCase().includes(q))
    : section === "all" ? items
    : section === "picks" ? items.filter((i) => i.featured !== null).sort((a, b) => a.featured! - b.featured!)
    : items.filter((i) => i.category === section);
  const kinds = { both: t.kindBoth, shared: t.kindShared, email: t.kindEmail, none: t.unavailable };
  const head = searching ? t.results : section === "all" ? t.allPlans : section === "picks" ? t.startHere : categories.find((c) => c.id === section)?.name;
  const all = () => { setQuery(""); setSection("all"); };

  return (
    <main>
      <section className="hero">
        <div className="w">
          <div className="in">
            <h1>{t.heroTitle}</h1>
            <p className="mute lead">{t.heroText}</p>
            <div className="find">
              <div>
                <label className="label" htmlFor="q">{t.search}</label>
                <input className="field search" id="q" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.searchHint} autoComplete="off" />
              </div>
              {region && (
                <div>
                  <label className="label" htmlFor="region">{t.payFrom}</label>
                  <select className="field" id="region" value={region.id} onChange={(e) => setRegion(e.target.value)}>
                    {regions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                  </select>
                </div>
              )}
            </div>
          </div>
          {art}
        </div>
      </section>
      <div className="w catalog">
      <ol className="steps">
        {t.steps.map((s, i) => <li key={s}><b className="display">{i + 1}</b>{s}</li>)}
      </ol>
      <div className="shelf">
      <div className="tabs" role="group" aria-label={t.sections}>
        {[{ id: "picks", name: t.picks }, { id: "all", name: t.allPlans }, ...categories].map((c) => (
          <button key={c.id} type="button" aria-pressed={!searching && section === c.id} onClick={() => { setQuery(""); setSection(c.id); }}>{c.name}</button>
        ))}
      </div>
      </div>
      <section>
        <div className="list-head">
          <h2>{head}</h2>
          <span className="mute" role="status">{t.count(list.length)}</span>
        </div>
        <div className={!searching && section === "picks" ? "list picks" : "list"}>
          {list.map((i) => (
            <Link key={i.id} className="row" href={`/${lang}/p/${i.id}`}>
              <AppIcon id={i.id} name={i.name} />
              <span className="grow">
                <bdi className="name">{i.name}</bdi>
                <span className="mute small">{kinds[i.kind]}</span>
              </span>
              {region && i.from !== null && <span className="price">{i.many && <small className="mute">{t.from}</small>}{format(convert(i.from, region.rate, region.decimals), region.decimals, region.symbol)}</span>}
            </Link>
          ))}
        </div>
        {list.length === 0 && (
          <div style={{ paddingBlock: 28 }}>
            <p style={{ fontWeight: 600, marginBottom: 14 }}>{t.noResults}</p>
            <button type="button" className="btn line" onClick={all}>{t.showEvery}</button>
          </div>
        )}
        {!searching && section === "picks" && (
          <button type="button" className="btn line" style={{ marginTop: 24 }} onClick={all}>{t.showAll(items.length)}</button>
        )}
      </section>
      </div>
    </main>
  );
}
