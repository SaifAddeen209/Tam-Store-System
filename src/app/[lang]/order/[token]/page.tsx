import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { lang as rootLang } from "next/root-params";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { renewOrder, reportBroken } from "@/app/actions";
import { Account } from "@/components/account";
import { CustomerFrame, followNote, LoadingOrders, OrderSummary, termOf } from "@/components/customer";
import { FreshLink } from "@/components/fresh-link";
import { Icon } from "@/components/icons";
import { Header, WhatsApp } from "@/components/chrome";
import { Copy } from "@/components/copy";
import { OrderWait, Settled } from "@/components/journey";
import { HelpCard, HelpLink, JourneyEnd } from "@/components/journey-ends";
import { plansPath } from "@/components/paths";
import { PayForm } from "@/components/pay-form";
import { Refresh } from "@/components/refresh";
import { getSubscriptions, type Subscription } from "@/lib/admin/subs";
import { getUser } from "@/lib/auth";
import { addDays, daysUntil, showDate } from "@/lib/dates";
import { dict, isLang, type Lang } from "@/lib/i18n";
import { chatToken, orderToken, readToken } from "@/lib/links";
import { format } from "@/lib/money";
import { botName } from "@/lib/notify";
import { amountDue, canPay, claimOrder, getOrder, getWallets, type Order } from "@/lib/orders";
import { choiceKey } from "@/lib/plans";
import { standingOf } from "@/lib/standing";

type Props = PageProps<"/[lang]/order/[token]">;

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function OrderPage({ params, searchParams }: Props) {
  const lang = await rootLang();
  if (!lang || !isLang(lang)) notFound();
  return (
    <Suspense fallback={
      <OrderWait>
        <CustomerFrame lang={lang}>
          <main className="trip-in post-body"><LoadingOrders lang={lang} /></main>
        </CustomerFrame>
      </OrderWait>
    }>
      <Body lang={lang} params={params} searchParams={searchParams} />
    </Suspense>
  );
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
  const [sub] = order.status === "delivered" || order.kind !== "new" ? await getSubscriptions([order.id]) : [];
  if (paying) return <Pay lang={lang} order={order} sub={sub} />;
  const next = order.status === "delivered" && sub?.openOrder ? await getOrder(sub.openOrder) : null;
  return (
    <CustomerFrame lang={lang} other={`/${lang === "ar" ? "en" : "ar"}/order/${orderToken(order.id)}`}>
      <Settled />
      {sub && order.status === "delivered" ? <Delivered lang={lang} order={order} sub={sub} next={next} renewOff={(await searchParams).renew === "off"} />
        : <Track lang={lang} order={order} sub={sub} />}
    </CustomerFrame>
  );
}

async function Pay({ lang, order, sub }: { lang: Lang; order: Order; sub?: Subscription }) {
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
  // Before its first receipt, an order that continues a subscription goes to whom the subscription belongs now.
  const contact = sub && order.status === "awaiting_payment" ? sub : order;
  return (
    <div className="home journey">
      <Header lang={lang} current="orders" />
      <div className="trip">
        <PayForm
          lang={lang} token={token} regions={regions} wallets={[...wallets]} fixedRegion={order.regionId}
          summary={{ id: order.productId, product: order.product, type: t.plans[order.delivery].name, duration: order.kind === "replacement" ? t.freshTerm(termOf(lang, order)) : termOf(lang, order) }}
          follow={sub && order.kind !== "new" ? { kind: t.kinds[order.kind], lines: followNote(lang, order, sub) } : null}
          needEmail={order.delivery === "email"} phone={contact.phone ?? order.phone ?? ""} email={contact.email ?? order.email ?? ""}
          planEmail={order.delivery === "email" && order.kind === "renewal" ? sub?.email ?? null : null}
          canCancel={order.status === "awaiting_payment"} canEdit={order.kind === "new"} back={back}
          pending={isNew ? { product, delivery, months, key: choiceKey({ product, delivery, months, price, region, rate: order.rates.find((r) => r.id === region)?.rate }) } : null}
          help={<HelpLink lang={lang} text={ask} />} support={<HelpCard lang={lang} text={ask} />}
        />
        <JourneyEnd lang={lang} />
      </div>
    </div>
  );
}

/** Notification links use the existing chat invitation, never the order's access link. */
function Follow({ lang, order, telegram }: { lang: Lang; order: Order; telegram: boolean }) {
  const t = dict[lang];
  const bot = botName();
  return (
    <div className="post-box post-follow">
      <p>{t.saveLink}</p>
      <Copy className="line wide" icon value={null} label={t.copyLink} done={t.copied} failed={t.copyFailed} />
      {bot && (telegram ? <p className="post-confirm"><Icon name="check" />{t.tgOn}</p> : (
        <section>
          <h2>{t.tgTitle}</h2><p>{t.tgText}</p>
          <a className="btn line wide" href={`https://t.me/${bot}?start=${chatToken("o", order.id)}`} target="_blank" rel="noreferrer">
            <Icon name="send" size={17} />{t.tgButton}
          </a>
        </section>
      ))}
    </div>
  );
}

type DetailProps = { lang: Lang; order: Order };

function Detail({ lang, order, title, lead, facts, children, telegram, closed }: DetailProps & {
  title: string; lead?: string; facts?: ReactNode; children?: ReactNode; telegram: boolean; closed?: boolean;
}) {
  const t = dict[lang];
  return (
    <main className="trip-in post-body">
      <div className="post-title"><h1>{title}</h1>{lead && <p>{lead}</p>}</div>
      <div className="post-grid">
        <OrderSummary lang={lang} order={order}>{facts}</OrderSummary>
        <div className="post-stack post-main">{children}</div>
        <div className="post-stack post-extra">
          {!closed && <Follow lang={lang} order={order} telegram={telegram} />}
          <WhatsApp lang={lang} className="post-help" text={`${t.order} T-${order.number}`}><Icon name="headset" />{t.whatsapp}</WhatsApp>
        </div>
      </div>
    </main>
  );
}

/** The open order that continues this subscription. A paid replacement is told apart from a renewal by its name, its price and its term. */
function Open({ lang, order, sub, next }: DetailProps & { sub: Subscription; next: Order }) {
  const t = dict[lang];
  const region = next.rates.find((r) => r.id === next.regionId) ?? next.rates.find((r) => r.id === order.regionId);
  const due = region && canPay(next.status) ? amountDue(next, region.id) : null;
  const swap = next.kind === "replacement";
  return (
    <>
      {swap && <h2>{t.swapTitle}</h2>}
      {followNote(lang, next, sub).map((line) => <p key={line}>{line}</p>)}
      {swap && (
        <dl className="facts">
          {region && due !== null && <div><dt>{t.swapDue}</dt><dd><bdi>{format(due, region.decimals, lang === "ar" ? region.symbolAr : region.symbolEn)}</bdi></dd></div>}
          <div><dt>{t.duration}</dt><dd>{t.freshTerm(t.termLength(next.termDays))}</dd></div>
        </dl>
      )}
      <Link className="btn go-on wide" prefetch={false} href={`/${lang}/order/${orderToken(next.id)}`}>{swap ? t.swapOpen : t.renewOpen}<Icon name="arrow" /></Link>
    </>
  );
}

function Delivered({ lang, order, sub, next, renewOff }: DetailProps & { sub: Subscription; next: Order | null; renewOff: boolean }) {
  const t = dict[lang];
  const token = orderToken(order.id);
  const standing = standingOf(sub);
  const running = standing !== "ended";
  const left = Math.max(1, daysUntil(sub.endsAt));
  const date = showDate(sub.endsAt, lang);
  return (
    <Detail lang={lang} order={order} telegram={sub.telegram} title={t.standing[standing]}
      facts={<p className="post-total">{running ? t.endsOn : t.endedOn}<strong>{date}</strong></p>}>
      {/* Also while all is well: an account that stops working takes its details off the page. */}
      {running && sub.delivery === "shared" && <Refresh seconds={standing === "ready" ? 60 : 30} />}
      {running && (
        <section className="post-box">
          {sub.delivery === "email" ? (
            <><h2><Icon name="mail" />{t.onEmail}</h2><bdi className="post-email" dir="ltr">{sub.email}</bdi></>
          ) : standing !== "waiting" ? (
            <>
              <h2><Icon name="userLock" />{t.accountTitle}</h2>
              <Account key={`${sub.version}-${sub.problem}`} lang={lang} token={token} />
              <p>{t.keepPassword}</p>
              {sub.problem ? <p className="post-confirm" role="status"><Icon name="check" />{t.brokenSent}</p> : (
                <form action={reportBroken}>
                  <input type="hidden" name="token" value={token} />
                  <button className="post-quiet"><Icon name="info" size={16} />{t.broken}</button>
                </form>
              )}
            </>
          ) : <p className="post-confirm" role="status"><Icon name="clock" />{t.accountWaiting}</p>}
        </section>
      )}
      <section className="post-box post-stack">
        {renewOff && <p className="notice" role="alert">{t.renewOff}</p>}
        {!renewOff && !next && <p>{running ? t.renewEarly(left, showDate(addDays(sub.endsAt, order.months * 30), lang)) : t.renewLate}</p>}
        {next ? <Open lang={lang} order={order} sub={sub} next={next} /> : renewOff ? (
          <FreshLink className="btn line wide" href={plansPath(lang)}>{t.allPlans}</FreshLink>
        ) : (
          <form action={renewOrder}>
            <input type="hidden" name="lang" value={lang} />
            <input type="hidden" name="token" value={token} />
            <button className="btn go-on wide">{t.renew}<Icon name="arrow" /></button>
          </form>
        )}
      </section>
    </Detail>
  );
}

function Track({ lang, order, sub }: DetailProps & { sub?: Subscription }) {
  const t = dict[lang];
  const [title, text] = t.status[order.status];
  const region = order.rates.find((r) => r.id === order.regionId);
  const money = (n: number) => (region ? format(n, region.decimals, lang === "ar" ? region.symbolAr : region.symbolEn) : "");
  const again = `/${lang}/order/${orderToken(order.id)}?step=pay`;
  const closed = order.status === "cancelled" || order.status === "expired";
  const bad = order.status === "rejected" || order.status === "underpaid";
  const at = order.status === "delivered" ? t.track.length : order.status === "activating" ? 2 : 1;
  const names = t.track.map((n, i) => i !== 1 ? n : order.status === "rejected" ? t.trackRejected : order.status === "underpaid" ? t.trackUnderpaid : n);
  const note = order.status === "reviewing" ? t.reviewNote : order.status === "activating" ? t.activatingNote : null;
  const rest = region && order.status === "underpaid" ? amountDue(order, region.id) : null;
  const fix = order.note || (order.status === "rejected" ? t.fixDefault : null);
  return (
    <Detail lang={lang} order={order} title={title} lead={text} telegram={order.telegram} closed={closed}
      facts={region && order.amount !== null && <p className="post-total">{t.total}<strong><bdi>{money(order.amount)}</bdi></strong></p>}>
      {note && <Refresh seconds={20} />}
      {sub && !closed && (
        <section className="post-box post-stack">
          <h2>{order.kind === "replacement" ? t.swapTitle : t.kinds[order.kind]}</h2>
          {followNote(lang, order, sub).map((line) => <p key={line}>{line}</p>)}
        </section>
      )}
      {closed ? (
        <Link className="btn go-on wide" href={`/${lang}/p/${order.productId}`}>{t.orderAgain}<Icon name="arrow" /></Link>
      ) : (
        <>
          {bad && (
            <section className="post-box post-stack">
              {fix && <div className="notice"><strong>{t.howToFix}</strong><p dir="auto">{fix}</p></div>}
              {order.status === "rejected" && <Link className="btn go-on wide" prefetch={false} href={again}><Icon name="cloudUpload" />{t.resend}</Link>}
              {rest !== null && order.received !== null && (
                <>
                  <dl className="facts post-due">
                    <div><dt>{t.received}</dt><dd><bdi>{money(order.received)}</bdi></dd></div>
                    <div><dt>{t.remaining}</dt><dd><bdi>{money(rest)}</bdi></dd></div>
                  </dl>
                  <Link className="btn go-on wide" prefetch={false} href={again}>{t.payRest}<Icon name="arrow" /></Link>
                </>
              )}
            </section>
          )}
          <ol className="post-box post-progress" aria-label={t.orderProgress}>
            {names.map((n, i) => (
              <li key={n} data-done={i < at || undefined} aria-current={i === at ? "step" : undefined} data-fix={(i === at && bad) || undefined}>
                <span aria-hidden="true">{i < at ? <Icon name="check" size={17} /> : i === at && bad ? <Icon name="info" size={18} /> : i + 1}</span>
                <div>{i < at && <span className="sr">{t.stepDone} </span>}{n}{i === at && note && <small>{note}</small>}</div>
              </li>
            ))}
          </ol>
        </>
      )}
    </Detail>
  );
}
