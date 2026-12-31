import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { lang as rootLang } from "next/root-params";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { renewOrder, reportBroken } from "@/app/actions";
import { Account } from "@/components/account";
import { AppIcon } from "@/components/app-icon";
import { BottomNav } from "@/components/bottom-nav";
import { Header, WhatsApp } from "@/components/chrome";
import { Copy } from "@/components/copy";
import { OrderWait, Settled } from "@/components/journey";
import { HelpCard, HelpLink, JourneyEnd } from "@/components/journey-ends";
import { PayForm } from "@/components/pay-form";
import { Refresh } from "@/components/refresh";
import { getSubscription, type Subscription } from "@/lib/admin/subs";
import { getUser } from "@/lib/auth";
import { addDays, daysUntil, showDate } from "@/lib/dates";
import { dict, isLang, type Lang } from "@/lib/i18n";
import { chatToken, orderToken, readToken } from "@/lib/links";
import { format } from "@/lib/money";
import { botName } from "@/lib/notify";
import { amountDue, canPay, claimOrder, getOrder, getWallets, type Order } from "@/lib/orders";
import { choiceKey } from "@/lib/plans";

type Props = PageProps<"/[lang]/order/[token]">;

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function OrderPage({ params, searchParams }: Props) {
  const lang = await rootLang();
  if (!lang || !isLang(lang)) notFound();
  return (
    <Suspense fallback={<OrderWait><Frame lang={lang}><main className="w wait mute" role="status">{dict[lang].loading}</main></Frame></OrderWait>}>
      <Body lang={lang} params={params} searchParams={searchParams} />
    </Suspense>
  );
}

/** The bars around an order that is followed. Paying has its own. */
function Frame({ lang, children }: { lang: Lang; children: ReactNode }) {
  return <><Header lang={lang} current="orders" tabbar />{children}<BottomNav lang={lang} current="orders" /></>;
}

async function Body({ lang, params, searchParams }: { lang: Lang; params: Props["params"]; searchParams: Props["searchParams"] }) {
  await connection();
  const id = readToken((await params).token);
  const order = id ? await getOrder(id) : null;
  if (!order) notFound();
  if (!order.userId) {
    const user = await getUser();
    if (user) await claimOrder(order.id, user.id);
  }
  const paying = order.status === "awaiting_payment" || (canPay(order.status) && (await searchParams).step === "pay");
  if (paying) return <Pay lang={lang} order={order} />;
  if (order.status === "delivered") {
    const sub = await getSubscription(order.id);
    if (sub) return <Frame lang={lang}><Settled /><Delivered lang={lang} order={order} sub={sub} renewOff={(await searchParams).renew === "off"} /></Frame>;
  }
  return <Frame lang={lang}><Settled /><Track lang={lang} order={order} /></Frame>;
}

async function Pay({ lang, order }: { lang: Lang; order: Order }) {
  const t = dict[lang];
  const wallets = await getWallets();
  const regions = order.rates.flatMap((r) => {
    const due = amountDue(order, r.id);
    if (due === null) return [];
    return [{ id: r.id, name: lang === "ar" ? r.nameAr : r.nameEn, due: format(due, r.decimals, lang === "ar" ? r.symbolAr : r.symbolEn) }];
  });
  const token = orderToken(order.id);
  const isNew = order.status === "awaiting_payment" && order.kind === "new";
  // Only a new purchase came from the product's page. The others go back to their order or to the list, and never become a new one.
  const back = isNew ? { href: `/${lang}/p/${order.productId}`, label: t.trip.toPlan }
    : order.status === "awaiting_payment" ? { href: `/${lang}/orders`, label: t.trip.toOrders }
    : { href: `/${lang}/order/${token}`, label: t.trip.toOrder };
  const { productId: product, delivery, months, price, regionId: region } = order;
  const ask = `${t.order} T-${order.number}`;
  return (
    <div className="home journey">
      <Header lang={lang} current="orders" />
      <div className="trip">
        <PayForm
          lang={lang} token={token} regions={regions} wallets={[...wallets]} fixedRegion={order.regionId}
          summary={{ id: order.productId, product: order.product, type: t.plans[order.delivery].name, duration: order.kind === "replacement" ? t.days(order.termDays / 30) : t.months(order.months) }}
          needEmail={order.delivery === "email"} phone={order.phone ?? ""} email={order.email ?? ""}
          canCancel={order.status === "awaiting_payment"} canEdit={order.kind === "new"} back={back}
          pending={isNew ? { product, delivery, months, key: choiceKey({ product, delivery, months, price, region, rate: order.rates.find((r) => r.id === region)?.rate }) } : null}
          help={<HelpLink lang={lang} text={ask} />} support={<HelpCard lang={lang} text={ask} />}
        />
        <JourneyEnd lang={lang} />
      </div>
    </div>
  );
}

function Delivered({ lang, order, sub, renewOff }: { lang: Lang; order: Order; sub: Subscription; renewOff: boolean }) {
  const t = dict[lang];
  const token = orderToken(order.id);
  const running = sub.endsAt > new Date() && !sub.released;
  const left = Math.max(1, daysUntil(sub.endsAt));
  return (
    <main className="w page">
      <div style={{ marginBottom: 26 }}>
        <h1 className="title">{running ? t.status.delivered[0] : `${t.endedOn} ${showDate(sub.endsAt, lang)}`}</h1>
        {running && <p className="mute lead">{t.status.delivered[1]}</p>}
      </div>
      <div className="split">
        <div className="paper">
          <div className="kv ticket">
            <AppIcon id={order.productId} name={order.product} />
            <div className="grow">
              <strong className="display" style={{ display: "block", fontSize: 22 }}><bdi>{order.product}</bdi></strong>
              <span className="mute">{order.delivery === "shared" ? t.kindShared : t.kindEmail}</span>
            </div>
            <span className="mute" style={{ textAlign: "end" }}>{t.order} <bdi dir="ltr">T-{order.number}</bdi></span>
          </div>
          {running && <div className="cut" aria-hidden="true" />}
          {running && sub.delivery === "email" && <><h2>{t.onEmail}</h2><p style={{ marginTop: 6, fontSize: 19, fontWeight: 700, overflowWrap: "anywhere" }}><bdi dir="ltr">{sub.email}</bdi></p></>}
          {running && sub.delivery === "shared" && (sub.hasAccount ? (
            <>
              <h2>{t.accountTitle}</h2>
              <Account lang={lang} token={token} />
              <p className="mute small">{t.keepPassword}</p>
              {sub.problem ? <p className="fix" role="status" style={{ marginBottom: 0 }}>{t.brokenSent}</p> : (
                <form action={reportBroken} style={{ marginTop: 14 }}>
                  <input type="hidden" name="token" value={token} />
                  <button className="btn ink-line wide">{t.broken}</button>
                </form>
              )}
            </>
          ) : <p style={{ fontWeight: 600 }}>{t.accountWaiting}</p>)}
        </div>
        <div className="aside">
          <section>
            {running && <><p className="mute">{t.endsOn}</p><p className="display" style={{ fontSize: 30, fontWeight: 800, lineHeight: 1.4 }}>{showDate(sub.endsAt, lang)}</p></>}
            <p style={{ marginBlock: "6px 16px" }}>{running ? t.renewEarly(left, showDate(addDays(sub.endsAt, order.months * 30), lang)) : t.renewLate}</p>
            {renewOff && <p className="notice" role="alert" style={{ marginBottom: 14 }}>{t.renewOff}</p>}
            {sub.openOrder ? <Link className="btn gold wide" href={`/${lang}/order/${orderToken(sub.openOrder)}`}>{t.renewOpen}</Link> : (
              <form action={renewOrder}>
                <input type="hidden" name="lang" value={lang} />
                <input type="hidden" name="token" value={token} />
                <button className="btn gold wide">{t.renew}</button>
              </form>
            )}
          </section>
          <Telegram lang={lang} order={order} on={sub.telegram} />
          <p>{t.saveLink}</p>
          <Copy className="line" value={null} label={t.copyLink} done={t.copied} failed={t.copyFailed} />
          <WhatsApp lang={lang} className="line" text={`${t.order} T-${order.number}`} />
        </div>
      </div>
    </main>
  );
}

function Telegram({ lang, order, on }: { lang: Lang; order: Order; on: boolean }) {
  const t = dict[lang];
  const bot = botName();
  if (!bot) return null;
  if (on) return <p className="mute">{t.tgOn}</p>;
  return (
    <section>
      <h2>{t.tgTitle}</h2>
      <p className="mute" style={{ margin: "4px 0 16px" }}>{t.tgText}</p>
      <a className="btn line wide" href={`https://t.me/${bot}?start=${chatToken("o", order.id)}`} target="_blank" rel="noreferrer">{t.tgButton}</a>
    </section>
  );
}

function Track({ lang, order }: { lang: Lang; order: Order }) {
  const t = dict[lang];
  const [title, text] = t.status[order.status];
  const region = order.rates.find((r) => r.id === order.regionId);
  const money = (n: number) => (region ? format(n, region.decimals, lang === "ar" ? region.symbolAr : region.symbolEn) : "");
  const again = `/${lang}/order/${orderToken(order.id)}?step=pay`;
  const closed = order.status === "cancelled" || order.status === "expired";
  const bad = order.status === "rejected" || order.status === "underpaid";
  const at = { reviewing: 1, rejected: 1, underpaid: 1, activating: 2, delivered: 4 }[order.status as string] ?? 0;
  const names = t.track.map((n, i) => (i !== 1 ? n : order.status === "rejected" ? t.trackRejected : order.status === "underpaid" ? t.trackUnderpaid : n));
  const note = order.status === "reviewing" ? t.reviewNote : order.status === "activating" ? t.activatingNote : null;
  const rest = region ? amountDue({ ...order, status: "underpaid" }, region.id) : null;

  return (
    <main className="w page">
      {(order.status === "reviewing" || order.status === "activating") && <Refresh seconds={20} />}
      <div style={{ marginBottom: 26 }}>
        <h1 className="title">{title}</h1>
        <p className="mute lead">{text}</p>
      </div>
      <div className="split">
        <div className="paper">
          <div className="kv ticket">
            <AppIcon id={order.productId} name={order.product} />
            <div className="grow">
              <strong className="display" style={{ display: "block", fontSize: 22 }}><bdi>{order.product}</bdi></strong>
              <span className="mute">{order.delivery === "shared" ? t.kindShared : t.kindEmail}{t.comma} {t.months(order.months)}</span>
            </div>
            <div style={{ textAlign: "end" }}>
              {order.amount !== null && <strong style={{ fontSize: 19, whiteSpace: "nowrap" }}>{money(order.amount)}</strong>}
              <span className="mute" style={{ display: "block" }}>{t.order} <bdi dir="ltr">T-{order.number}</bdi></span>
            </div>
          </div>
          {!closed && (
            <>
              <div className="cut" aria-hidden="true" />
              <ol className="track">
                {names.map((n, i) => (
                  <li key={n} className={i < at ? "done" : i === at ? (bad ? "bad" : "now") : ""} aria-current={i === at ? "step" : undefined}>
                    <span className="mark" aria-hidden="true">
                      {i < at && <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#0a0b0e" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 13l4 4L19 7" /></svg>}
                      {i === at && bad && <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>}
                    </span>
                    <span><strong>{n}</strong>{i === at && note && <small className="mute">{note}</small>}</span>
                  </li>
                ))}
              </ol>
            </>
          )}
          {order.status === "rejected" && (
            <>
              <div className="fix"><strong>{t.howToFix}</strong>{order.note || t.fixDefault}</div>
              <Link className="btn ink wide" href={again}>{t.resend}</Link>
            </>
          )}
          {order.status === "underpaid" && rest !== null && order.received !== null && (
            <>
              {order.note && <div className="fix"><strong>{t.howToFix}</strong>{order.note}</div>}
              <div className="cut" aria-hidden="true" />
              <div className="kv"><span className="mute">{t.received}</span><strong>{money(order.received)}</strong></div>
              <div className="kv sum"><span>{t.remaining}</span><strong className="display">{money(rest)}</strong></div>
              <Link className="btn ink wide" style={{ marginTop: 14 }} href={again}>{t.payRest}</Link>
            </>
          )}
          {closed && <Link className="btn ink wide" style={{ marginTop: 22 }} href={`/${lang}/p/${order.productId}`}>{t.orderAgain}</Link>}
        </div>
        <div className="aside">
          {!closed && (
            <>
              <Telegram lang={lang} order={order} on={order.telegram} />
              <p>{t.saveLink}</p>
              <Copy className="gold" value={null} label={t.copyLink} done={t.copied} failed={t.copyFailed} />
            </>
          )}
          <WhatsApp lang={lang} className="line" text={`${t.order} T-${order.number}`} />
        </div>
      </div>
    </main>
  );
}
