"use client";
import Link from "next/link";
import { startTransition, useActionState, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { startOrder } from "@/app/actions";
import type { Delivery, Option } from "@/lib/catalog";
import { dict, type Lang } from "@/lib/i18n";
import { convert, format } from "@/lib/money";
import { deliveriesOf, lengthsOf, optionFor, type Choice } from "@/lib/plans";
import type { RegionView } from "./catalog";
import { Icon } from "./icons";
import { useRegion } from "./region";

const typeIcon = { shared: "users", email: "userLock" } as const;
const never = () => () => {};
/** False until the page answers to touches. */
const useAwake = () => useSyncExternalStore(never, () => true, () => false);

/** `banner` opens the page, and `support` is the way to ask a person, when the store has one. */
export function ProductForm({ lang, name, options, regions, banner, support }: {
  lang: Lang; name: string; options: Option[]; regions: RegionView[]; banner: ReactNode; support: ReactNode;
}) {
  const t = dict[lang];
  const p = t.plans;
  const region = useRegion(regions);
  const awake = useAwake();
  const [state, act, busy] = useActionState(startOrder, {});
  const [picked, pick] = useState<Choice | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const note = useId();
  const choice: Choice | undefined = picked ?? options[0];

  // A type or length can be marked before the page wakes up, or brought back by the browser. What is marked is what counts.
  useEffect(() => {
    if (!form.current) return;
    const marked = new FormData(form.current);
    const delivery = marked.get("delivery") as Delivery | null;
    const months = Number(marked.get("months"));
    if (delivery || months) pick((c) => ({ delivery: delivery ?? (c ?? options[0]).delivery, months: months || (c ?? options[0]).months }));
  }, [options]);

  if (!choice || !region) {
    return (
      <main className="w page product-page">
        {banner}
        <div className="gone">
          <p className="notice">{t.unavailable}</p>
          <Link className="btn line" href={`/${lang}#categories-${lang}`}>{t.showEvery}</Link>
        </div>
      </main>
    );
  }

  const types = deliveriesOf(options);
  const lengths = lengthsOf(options);
  // The one source for the price, the summary and what is ordered. Null while the type is not sold for this length.
  const option = optionFor(options, choice);
  const open = types.filter((delivery) => optionFor(options, { ...choice, delivery }));
  const price = (o: Option) => format(convert(o.price, region.rate, region.decimals), region.decimals, region.symbol);
  const length = t.months(choice.months);
  const type = option ? p[option.delivery].name : p.notChosen;
  // The conditions of the type that is chosen, or of the only one left to choose.
  const terms = option?.delivery ?? open[0];

  return (
    <form
      ref={form} className="product-form"
      onSubmit={(e) => {
        e.preventDefault();
        const sheet = e.currentTarget;
        // Sent from here, because a form's `action` puts every radio back to where it started when the store refuses an order.
        if (option) startTransition(() => act(new FormData(sheet)));
        // Nothing is sent until an available type is confirmed. The customer is taken to it.
        else sheet.querySelector<HTMLInputElement>(open.length ? "input[name=delivery]:enabled" : "input[name=months]")?.focus();
      }}
    >
      <main className="w page product-page">
        {banner}
        <input type="hidden" name="lang" value={lang} />
        <input type="hidden" name="region" value={region.id} />
        {option && <input type="hidden" name="option" value={option.id} />}
        <div className="choose">
          <div className="choose-head">
            <h2>{p.title}</h2>
            <p>{t.payFrom} <strong>{region.name}</strong></p>
          </div>

          <fieldset className="plain">
            <legend>{t.howLong}</legend>
            <div className="lengths">
              {lengths.map((months) => {
                const on = months === choice.months;
                const words = <><strong>{on && lengths.length > 1 && <Icon name="check" size={16} />}{t.months(months)}</strong><span>{t.days(months)}</span></>;
                if (on && lengths.length === 1) return <p key={months} className="length">{words}</p>;
                return (
                  <label key={months} className="length" data-on={on || undefined}>
                    <input type="radio" name="months" value={months} checked={on} onChange={() => pick({ ...choice, months })} />
                    {words}
                  </label>
                );
              })}
            </div>
          </fieldset>

          <p id={note} className={option ? "sr" : "choose-note"} role="status">
            {option ? `${t.total}: ${price(option)}` : <><Icon name="info" />{open.length ? p.confirm(p[choice.delivery].name, choice.months, p[open[0]].name) : p.pickLength}</>}
          </p>

          <fieldset className="plain">
            <legend>{p.type}</legend>
            <div className="types">
              {types.map((delivery) => {
                const o = optionFor(options, { ...choice, delivery });
                const on = o !== null && o === option;
                const words = (
                  <>
                    <span className="type-icon"><Icon name={typeIcon[delivery]} size={24} /></span>
                    <strong className="type-name">{p[delivery].name}</strong>
                    <span className="points">{p[delivery].points.map((point) => <span key={point}>{point}</span>)}</span>
                    {o ? (
                      <span className="type-price"><strong>{price(o)}</strong> <span>{p.priceFor(o.months)}</span></span>
                    ) : (
                      <span className="type-why"><strong>{p.notFor(choice.months)}.</strong> <span>{p.soldFor(lengthsOf(options, delivery))}.</span></span>
                    )}
                  </>
                );
                // A product sold in one way only says so. There is nothing to choose.
                if (types.length === 1) return <div key={delivery} className="type only">{words}</div>;
                return (
                  <label key={delivery} className="type" data-on={on || undefined} data-off={!o || undefined} data-ask={(o && !option) || undefined}>
                    <input type="radio" name="delivery" value={delivery} checked={on} disabled={!o} onChange={() => pick({ ...choice, delivery })} />
                    <span className="chosen" aria-hidden="true">{on && <Icon name="check" size={16} />}</span>
                    {words}
                  </label>
                );
              })}
            </div>
          </fieldset>

          <section className="terms">
            <h2>{t.before}</h2>
            <ul className="rules">
              <li>{t.rules.start}</li>
              {terms === "shared" && <><li>{t.rules.shared}</li><li>{t.rules.replace}</li></>}
              {terms === "email" && <li>{t.rules.email}</li>}
              <li>{t.rules.refund}</li>
            </ul>
          </section>
        </div>

        <aside className="slip" aria-label={t.yourOrder}>
          <h2>{t.yourOrder}</h2>
          <dl>
            <div><dt>{t.plan}</dt><dd><bdi>{name}</bdi></dd></div>
            <div><dt>{p.type}</dt><dd>{type}</dd></div>
            <div><dt>{t.duration}</dt><dd>{length}</dd></div>
            <div><dt>{t.payFrom}</dt><dd>{region.name}</dd></div>
          </dl>
          <div className="tear" aria-hidden="true" />
          {/* On phones this part stays at the bottom of the screen, so it says what is being bought. */}
          <div className="checkout">
            <div className="brief">{option && `${type}${t.comma} `}{length}</div>
            <div className="due"><span>{t.total}</span> {option ? <strong>{price(option)}</strong> : <strong className="due-later">{open.length ? p.chooseType : p.chooseLength}</strong>}</div>
            <button className="btn" disabled={busy || !awake} aria-disabled={!option || undefined} aria-describedby={option ? undefined : note}>{busy ? t.working : t.toPay}</button>
            {state.error && <p className="error" role="alert">{t.errors[state.error]}</p>}
          </div>
          <p className="cancel">{t.cancelHint}</p>
          {support}
        </aside>
      </main>
    </form>
  );
}
