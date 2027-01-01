import Link from "next/link";
import type { ReactNode } from "react";
import { dict, type Lang } from "@/lib/i18n";
import type { Order, Status } from "@/lib/orders";
import { AppIcon } from "./app-icon";
import { BottomNav } from "./bottom-nav";
import { Header } from "./chrome";
import { GoldLines } from "./gold-lines";
import { Icon, type IconName } from "./icons";

const signs: Record<Status, IconName> = {
  awaiting_payment: "wallet", reviewing: "clock", activating: "sparkles", delivered: "check",
  underpaid: "info", rejected: "cloudUpload", cancelled: "x", expired: "clock",
};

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

/** Keep the entire order object in the server tree. The client never needs the full record. */
export function OrderSummary({ lang, order, children }: { lang: Lang; order: Order; children?: ReactNode }) {
  const t = dict[lang];
  const duration = order.kind === "replacement" ? t.termLength(order.termDays) : t.months(order.months);
  return (
    <section className="paper dark post-ticket">
      <GoldLines />
      <div className="post-product">
        <AppIcon id={order.productId} name={order.product} size={44} />
        <div className="grow"><strong className="display"><bdi>{order.product}</bdi></strong>
          <p>{order.delivery === "shared" ? t.kindShared : t.kindEmail}{t.comma} {duration}</p>
        </div>
        <bdi dir="ltr" aria-label={`${t.order} T-${order.number}`}>T-{order.number}</bdi>
      </div>
      {children}
    </section>
  );
}

export function PlanLink({ lang }: { lang: Lang }) {
  return <Link className="btn go-on" href={`/${lang}`}><Icon name="grid" size={18} />{dict[lang].allPlans}</Link>;
}
