"use client";
import { useActionState, useState } from "react";
import { startOrder } from "@/app/actions";
import type { Option } from "@/lib/catalog";
import { dict, type Lang } from "@/lib/i18n";
import { convert, format } from "@/lib/money";
import type { RegionView } from "./catalog";
import { AppIcon } from "./app-icon";
import { useRegion } from "./region";

export function ProductForm({ lang, id, name, tagline, options, regions, sold }: {
  lang: Lang; id: string; name: string; tagline: string; options: Option[]; regions: RegionView[]; sold: number;
}) {
  const t = dict[lang];
  const region = useRegion(regions);
  const [state, act, busy] = useActionState(startOrder, {});
  const [chosen, setChosen] = useState(options[0]);
  const deliveries = [...new Set(options.map((o) => o.delivery))];
  const lengths = options.filter((o) => o.delivery === chosen?.delivery);
  const money = (sar: number) => (region ? format(convert(sar, region.rate, region.decimals), region.decimals, region.symbol) : "");
  const label = { shared: [t.shared, t.sharedText], email: [t.email, t.emailText] };

  const head = (
    <div className="product">
      <AppIcon id={id} name={name} size={88} eager />
      <div>
        <h1 className="title"><bdi>{name}</bdi></h1>
        <p className="mute lead">{tagline}</p>
        {sold > 0 && <p className="sold">{t.sold(sold)}</p>}
      </div>
    </div>
  );
  if (!chosen || !region) return <main className="w page stack">{head}<p className="notice">{t.unavailable}</p></main>;

  return (
    <form action={act}>
      <main className="w page split">
        <input type="hidden" name="lang" value={lang} />
        <input type="hidden" name="region" value={region.id} />
        <div className="stack">
          {head}
          <fieldset className="plain">
            <legend><h2>{t.howDelivered}</h2></legend>
            <div className="options">
              {deliveries.map((d) => {
                const first = options.filter((o) => o.delivery === d);
                return (
                  <label key={d} className="pick">
                    <input type="radio" name="delivery" checked={chosen.delivery === d}
                      onChange={() => setChosen(first.find((o) => o.months === chosen.months) ?? first[0])} />
                    <span className="dot" aria-hidden="true" />
                    <span className="grow"><strong>{label[d][0]}</strong><span className="mute small">{label[d][1]}</span></span>
                    <strong>{money(first[0].price)}</strong>
                  </label>
                );
              })}
            </div>
          </fieldset>
          <fieldset className="plain">
            <legend><h2>{t.howLong}</h2></legend>
            <div className="options">
              {lengths.map((o) => (
                <label key={o.id} className="pick">
                  <input type="radio" name="option" value={o.id} checked={o.id === chosen.id} onChange={() => setChosen(o)} />
                  <span className="dot" aria-hidden="true" />
                  <span className="grow"><strong>{t.months(o.months)}</strong><span className="mute small">{t.days(o.months)}</span></span>
                  <strong>{money(o.price)}</strong>
                </label>
              ))}
            </div>
          </fieldset>
          <section>
            <h2>{t.before}</h2>
            <ul className="rules">
              <li>{t.rules.start}</li>
              {chosen.delivery === "shared" ? <><li>{t.rules.shared}</li><li>{t.rules.replace}</li></> : <li>{t.rules.email}</li>}
              <li>{t.rules.refund}</li>
            </ul>
          </section>
        </div>
        <aside className="paper stick">
          <h2>{t.yourOrder}</h2>
          <dl style={{ marginTop: 10 }}>
            <div className="kv"><dt className="mute">{t.plan}</dt><dd><bdi>{name}</bdi></dd></div>
            <div className="kv"><dt className="mute">{t.delivery}</dt><dd>{label[chosen.delivery][0]}</dd></div>
            <div className="kv"><dt className="mute">{t.duration}</dt><dd>{t.months(chosen.months)}</dd></div>
            <div className="kv"><dt className="mute">{t.payFrom}</dt><dd>{region.name}</dd></div>
          </dl>
          <div className="cut" aria-hidden="true" />
          <div className="buy">
          <div className="kv sum"><span>{t.total}</span><strong className="display">{money(chosen.price)}</strong></div>
          <button className="btn ink wide" disabled={busy}>{busy ? t.working : t.toPay}</button>
          {state.error && <p className="error" role="alert">{t.errors[state.error]}</p>}
          </div>
          <p className="mute small" style={{ marginTop: 12, textAlign: "center" }}>{t.cancelHint}</p>
        </aside>
      </main>
    </form>
  );
}
