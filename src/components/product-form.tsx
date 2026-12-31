"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition, useActionState, useEffect, useId, useRef, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { startOrder } from "@/app/actions";
import type { Delivery, Option } from "@/lib/catalog";
import { dict, type Lang } from "@/lib/i18n";
import { convert, format } from "@/lib/money";
import { choiceKey, deliveriesOf, lengthsOf, optionFor, type Choice } from "@/lib/plans";
import type { RegionView } from "./catalog";
import { GoldLines } from "./gold-lines";
import { Icon } from "./icons";
import { JourneyTop, onePress } from "./journey";
import { readPending, setOnItsWay } from "./pending";
import { useRegion } from "./region";

const typeIcon = { shared: "users", email: "userLock" } as const;
const never = () => () => {};
/** False until the page answers to touches. */
const useAwake = () => useSyncExternalStore(never, () => true, () => false);

/** `head` names the product, `art` is its picture for the summary, and `help` and `support` are two ways to the same person, when the store has one. */
export function ProductForm({ lang, id, name, options, regions, head, art, help, support }: {
  lang: Lang; id: string; name: string; options: Option[]; regions: RegionView[]; head: ReactNode; art: ReactNode; help: ReactNode; support: ReactNode;
}) {
  const t = dict[lang];
  const p = t.plans;
  const router = useRouter();
  const region = useRegion(regions);
  const awake = useAwake();
  const [state, act, busy] = useActionState(startOrder, {});
  const [returning, returnTo] = useTransition();
  const [picked, pick] = useState<Choice | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const note = useId();
  const choice: Choice | undefined = picked ?? options[0];

  // A type or length can be marked before the page wakes up, or brought back by the browser. What is marked is what counts.
  // With nothing marked, an order of this product that waits for its payment shows what it was for.
  useEffect(() => {
    if (!form.current) return;
    const marked = new FormData(form.current);
    const delivery = marked.get("delivery") as Delivery | null;
    const months = Number(marked.get("months"));
    const pending = readPending().find((o) => o.product === id && optionFor(options, o));
    pick((c) => {
      if (c) return c;
      const start = options[0];
      const now = { delivery: delivery ?? start.delivery, months: months || start.months };
      const same = now.delivery === start.delivery && now.months === start.months;
      return same && pending ? { delivery: pending.delivery, months: pending.months } : now;
    });
  }, [options, id]);
  useEffect(() => {
    if (state.error) setOnItsWay(false);
  }, [state]);

  const top = <JourneyTop lang={lang} at={1} back={{ href: `/${lang}#categories-${lang}`, label: t.trip.toList }} help={help} />;
  if (!choice || !region) {
    return (
      <main className="trip-in product-page">
        {top}
        <section className="sheet">
          {head}
          <div className="gone">
            <p className="notice">{t.unavailable}</p>
            <Link className="btn line" href={`/${lang}#categories-${lang}`}>{t.showEvery}</Link>
          </div>
        </section>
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

  function proceed(sheet: HTMLFormElement) {
    // Nothing is sent until an available type is confirmed. The customer is taken to it.
    if (!option || !region) return sheet.querySelector<HTMLInputElement>(open.length ? "input[name=delivery]:enabled" : "input[name=months]")?.focus();
    setOnItsWay(true);
    // The same choice again, while its order still waits for the payment: back to that order.
    const key = choiceKey({ ...option, product: id, region: region.id, rate: region.rate });
    const pending = readPending().find((o) => o.key === key);
    if (pending) return returnTo(() => router.push(`/${lang}/order/${pending.token}`));
    // Sent from here, because a form's `action` puts every radio back to where it started when the store refuses an order.
    startTransition(() => act(new FormData(sheet)));
  }

  return (
    <form ref={form} className="product-form" onClickCapture={onePress} onSubmit={(e) => { e.preventDefault(); proceed(e.currentTarget); }}>
      <main className="trip-in product-page">
        {top}
        <input type="hidden" name="lang" value={lang} />
        <input type="hidden" name="region" value={region.id} />
        {option && <input type="hidden" name="option" value={option.id} />}
        <div className="trip-cols">
          <section className="sheet choose">
            {head}
            <fieldset className="plain">
              <legend>{t.howLong}</legend>
              <div className="lengths">
                {lengths.map((months) => {
                  const on = months === choice.months;
                  const words = <><strong>{on && lengths.length > 1 && <Icon name="check" size={16} />}{t.months(months)}</strong>{" "}<span>{t.days(months)}</span></>;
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
              <legend className="big">{p.type}</legend>
              <div className="types">
                {types.map((delivery) => {
                  const o = optionFor(options, { ...choice, delivery });
                  const on = o !== null && o === option;
                  const words = (
                    <>
                      <span className="type-icon"><Icon name={typeIcon[delivery]} size={24} /></span>
                      <span className="type-what">
                        <strong className="type-name">{p[delivery].name}</strong>{" "}
                        <span className="points">{p[delivery].points.map((point) => <span key={point}>{point} </span>)}</span>
                        {!o && <span className="type-why"><strong>{p.notFor(choice.months)}.</strong> <span>{p.soldFor(lengthsOf(options, delivery))}.</span></span>}
                      </span>
                      {o && <span className="type-price"><strong>{price(o)}</strong> <span>{p.priceFor(o.months)}</span></span>}
                    </>
                  );
                  // A product sold in one way only says so. There is nothing to choose.
                  if (types.length === 1) return <div key={delivery} className="type only">{words}</div>;
                  return (
                    <label key={delivery} className="type" data-on={on || undefined} data-off={!o || undefined} data-ask={(o && !option) || undefined}>
                      <input type="radio" name="delivery" value={delivery} checked={on} disabled={!o} onChange={() => pick({ ...choice, delivery })} />
                      <span className="chosen" aria-hidden="true">{on && <Icon name="check" size={14} />}</span>
                      {words}
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <section className="terms">
              <h2><Icon name="info" size={19} />{t.before}</h2>
              <ul className="rules">
                <li>{t.rules.start}</li>
                {terms === "shared" && <><li>{t.rules.shared}</li><li>{t.rules.replace}</li></>}
                {terms === "email" && <li>{t.rules.email}</li>}
                <li>{t.rules.refund}</li>
              </ul>
            </section>
          </section>

          <aside className="side" aria-label={t.yourOrder}>
            <div className="dark flat">
              <GoldLines />
              <div className="dark-head">
                <h2>{t.yourOrder}</h2>
                <p><bdi>{name}</bdi></p>
                {art}
              </div>
              <dl className="facts">
                <div><dt>{p.type}</dt><dd>{type}</dd></div>
                <div><dt>{t.duration}</dt><dd>{length}</dd></div>
                <div><dt>{t.payFrom}</dt><dd>{region.name}</dd></div>
              </dl>
              {/* On phones this part stays at the bottom of the screen, so it says what is being bought. */}
              <div className="act checkout">
                <div className="brief">{option && `${type}${t.comma} `}{length}</div>
                <div className="due"><span>{t.total}</span> {option ? <strong>{price(option)}</strong> : <strong className="due-later">{open.length ? p.chooseType : p.chooseLength}</strong>}</div>
                <button className="btn go-on" disabled={busy || returning || !awake} aria-disabled={!option || undefined} aria-describedby={option ? undefined : note}>
                  {busy || returning ? t.working : <>{t.toPay}<Icon name="arrow" className="forward" /></>}
                </button>
                {state.error && <p className="error" role="alert">{t.errors[state.error]}</p>}
              </div>
              <p className="cancel">{t.cancelHint}</p>
            </div>
            {support}
          </aside>
        </div>
      </main>
    </form>
  );
}
