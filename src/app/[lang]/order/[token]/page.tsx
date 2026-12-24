import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { lang as rootLang } from "next/root-params";
import { connection } from "next/server";
import { Suspense } from "react";
import { Header, WhatsApp } from "@/components/chrome";
import { Copy } from "@/components/copy";
import { PayForm } from "@/components/pay-form";
import { Refresh } from "@/components/refresh";
import { getUser } from "@/lib/auth";
import { dict, isLang, type Lang } from "@/lib/i18n";
import { orderToken, readToken } from "@/lib/links";
import { format } from "@/lib/money";
import { amountDue, canPay, claimOrder, getOrder, getWallets, type Order } from "@/lib/orders";

type Props = PageProps<"/[lang]/order/[token]">;

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function OrderPage({ params, searchParams }: Props) {
  const lang = await rootLang();
  if (!isLang(lang)) notFound();
  return (
    <>
      <Header lang={lang} browse={false} />
      <Suspense fallback={<main className="w wait mute" role="status">{dict[lang].loading}</main>}>
        <Body lang={lang} params={params} searchParams={searchParams} />
      </Suspense>
    </>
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
  return paying ? <Pay lang={lang} order={order} /> : <Track lang={lang} order={order} />;
}

async function Pay({ lang, order }: { lang: Lang; order: Order }) {
  const t = dict[lang];
  const wallets = await getWallets();
  const regions = order.rates.flatMap((r) => {
    const due = amountDue(order, r.id);
    if (due === null) return [];
    return [{ id: r.id, name: lang === "ar" ? r.nameAr : r.nameEn, due: format(due, r.decimals, lang === "ar" ? r.symbolAr : r.symbolEn) }];
  });
  return (
    <PayForm
      lang={lang} token={orderToken(order.id)} regions={regions} wallets={[...wallets]} fixedRegion={order.regionId}
      summary={{ product: order.product, delivery: order.delivery === "shared" ? t.shared : t.email, duration: t.months(order.months) }}
      needEmail={order.delivery === "email"} phone={order.phone ?? ""} email={order.email ?? ""}
      canCancel={order.status === "awaiting_payment"}
    />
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
          <div className="kv" style={{ paddingBlock: 0 }}>
            <div>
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
              <p>{t.saveLink}</p>
              <Copy className="gold" value={null} label={t.copyLink} done={t.copied} />
            </>
          )}
          <WhatsApp lang={lang} className="line" text={`${t.order} T-${order.number}`} />
        </div>
      </div>
    </main>
  );
}
