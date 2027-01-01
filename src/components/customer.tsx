import type { ReactNode } from "react";
import { dict, type Lang } from "@/lib/i18n";
import type { Subscription } from "@/lib/admin/subs";
import { addDays, daysUntil, showDate } from "@/lib/dates";
import type { Order, Status } from "@/lib/orders";
import { standingOf, type Standing } from "@/lib/standing";
import { AppIcon } from "./app-icon";
import { BottomNav } from "./bottom-nav";
import { Header } from "./chrome";
import { FreshLink } from "./fresh-link";
import { GoldLines } from "./gold-lines";
import { Icon, type IconName } from "./icons";
import { plansPath } from "./paths";

const signs: Record<Status, IconName> = {
  awaiting_payment: "wallet", reviewing: "clock", activating: "sparkles", delivered: "check",
  underpaid: "info", rejected: "cloudUpload", cancelled: "x", expired: "clock",
};

/** How a delivered subscription's standing is marked, in the signs the orders already have. */
export const standingMark: Record<Standing, Status> = { ended: "expired", waiting: "reviewing", problem: "reviewing", ready: "delivered" };

export function StatusMark({ status }: { status: Status }) {
  return <span className="post-sign" data-state={status}><Icon name={signs[status]} size={18} /></span>;
}

export function CustomerFrame({ lang, other, children }: { lang: Lang; other?: string; children: ReactNode }) {
  return (
    <div className="home post">
      <Header lang={lang} current="orders" other={other} tabbar />
      <div className="trip">{children}</div>
      <BottomNav lang={lang} current="orders" />
    </div>
  );
}

export function LoadingOrders({ lang }: { lang: Lang }) {
  return (
    <div className="post-loading" role="status" aria-busy="true">
      <span><Icon name="clock" />{dict[lang].loading}</span>
      <div aria-hidden="true"><i /><i /><i /></div>
    </div>
  );
}

/** A paid replacement starts a term of its own, so its length is given in days. */
export const termOf = (lang: Lang, order: Pick<Order, "kind" | "termDays" | "months">) => (order.kind === "replacement" ? dict[lang].termLength(order.termDays) : dict[lang].months(order.months));

/** Keep the entire order object in the server tree. The client never needs the full record. */
export function OrderSummary({ lang, order, children }: { lang: Lang; order: Order; children?: ReactNode }) {
  const t = dict[lang];
  const duration = termOf(lang, order);
  return (
    <section className="paper dark post-ticket">
      <GoldLines />
      <div className="post-product">
        <AppIcon id={order.productId} name={order.product} size={44} />
        <div className="grow"><strong className="display"><bdi>{order.product}</bdi></strong>
          <p>{order.delivery === "shared" ? t.kindShared : t.kindEmail}{t.comma} {duration}</p>
          <p className="post-kind" data-kind={order.kind}>{t.kinds[order.kind]}</p>
        </div>
        <bdi dir="ltr" aria-label={`${t.order} T-${order.number}`}>T-{order.number}</bdi>
      </div>
      {children}
    </section>
  );
}

/** What an order that continues a subscription does to it, in the customer's words: a paid replacement starts a new term, and a renewal adds to this one. */
export function followNote(lang: Lang, order: Pick<Order, "kind" | "termDays">, sub: Subscription): string[] {
  const t = dict[lang], term = t.termLength(order.termDays), running = standingOf(sub) !== "ended", date = showDate(sub.endsAt, lang);
  if (order.kind === "replacement") return [t.swapPay(term), ...(running ? [t.swapLeft(t.termLength(Math.max(1, daysUntil(sub.endsAt)))), t.swapUntil(date)] : [])];
  return [running ? t.renewAdds(term, showDate(addDays(sub.endsAt, order.termDays), lang)) : t.renewStarts(term)];
}

export function PlanLink({ lang }: { lang: Lang }) {
  return <FreshLink className="btn go-on" href={plansPath(lang)}><Icon name="grid" size={18} />{dict[lang].allPlans}</FreshLink>;
}
