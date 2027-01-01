import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { signInGoogle, signOut } from "@/app/actions";
import { AppIcon } from "@/components/app-icon";
import { WhatsApp } from "@/components/chrome";
import { CustomerFrame, LoadingOrders, PlanLink, standingMark, StatusMark, termOf } from "@/components/customer";
import { FreshLink } from "@/components/fresh-link";
import { GoldLines } from "@/components/gold-lines";
import { Icon } from "@/components/icons";
import { Settled } from "@/components/journey";
import { plansPath } from "@/components/paths";
import { getSubscriptions } from "@/lib/admin/subs";
import { getUser, loginEnabled } from "@/lib/auth";
import { showDate } from "@/lib/dates";
import { deviceTokens } from "@/lib/device";
import { dict, isLang, type Lang } from "@/lib/i18n";
import { orderToken, readToken } from "@/lib/links";
import { listOrders } from "@/lib/orders";
import { standingOf } from "@/lib/standing";

type Props = PageProps<"/[lang]/orders">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  return { title: dict[isLang(lang) ? lang : "ar"].ordersTitle, robots: { index: false } };
}

export default async function OrdersPage({ params, searchParams }: Props) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  return (
    <CustomerFrame lang={lang} other={`/${lang === "ar" ? "en" : "ar"}/orders`}>
      <main className="trip-in post-body">
        <div className="post-top"><h1>{dict[lang].ordersTitle}</h1>
          <FreshLink href={plansPath(lang)}>{dict[lang].subscriptions}<Icon name="arrow" size={17} /></FreshLink>
        </div>
        <Suspense fallback={<LoadingOrders lang={lang} />}>
          <Orders lang={lang} searchParams={searchParams} />
        </Suspense>
      </main>
    </CustomerFrame>
  );
}

async function Orders({ lang, searchParams }: { lang: Lang; searchParams: Props["searchParams"] }) {
  const t = dict[lang];
  const [tokens, user, query] = await Promise.all([deviceTokens(), getUser(), searchParams]);
  const orders = tokens.length || user ? await listOrders(tokens.map((x) => readToken(x)!), user?.id ?? null) : [];
  const delivered = orders.filter((o) => o.status === "delivered").map((o) => o.id);
  const subs = new Map((delivered.length ? await getSubscriptions(delivered) : []).map((s) => [s.order, s]));
  return (
    <>
      {query.login === "failed" && <p className="notice" role="alert">{t.loginFailed}</p>}
      <div className="post-grid">
        {orders.length > 0 ? (
          <ul className="post-list">
            {orders.map((o) => {
              const sub = subs.get(o.id), standing = sub && standingOf(sub);
              return (
              <li key={o.id}>
                <Link prefetch={false} href={`/${lang}/order/${orderToken(o.id)}`}>
                  <AppIcon id={o.productId} name={o.product} size={42} />
                  <span className="post-id">
                    <strong><bdi>{o.product}</bdi></strong>
                    <span><bdi dir="ltr">T-{o.number}</bdi> · {termOf(lang, o)}</span>
                    <span className="post-kind" data-kind={o.kind}>{t.kinds[o.kind]}</span>
                  </span>
                  <span className="post-state">
                    <StatusMark status={standing ? standingMark[standing] : o.status} />
                    <span>
                      {standing ? t.standing[standing] : t.status[o.status][0]}
                      {sub && <small>{standing === "ended" ? t.endedOn : t.endsOn} {showDate(sub.endsAt, lang)}</small>}
                      {sub?.openKind && <small>{t.followOpen[sub.openKind]}</small>}
                    </span>
                  </span>
                  <Icon name="chevron" className="post-forward" size={19} />
                </Link>
              </li>
              );
            })}
          </ul>
        ) : (
          <section className="post-box post-empty">
            <Settled all />
            <span className="post-seal"><Icon name="bag" size={28} /></span>
            <h2>{t.noOrders}</h2>
            <PlanLink lang={lang} />
          </section>
        )}
        <aside className="post-stack">
          {loginEnabled && (
            <form action={user ? signOut : signInGoogle} className="dark post-login">
              <GoldLines />
              <input type="hidden" name="lang" value={lang} />
              <Icon name="userLock" size={25} />
              {user ? (
                <>
                  <h2>{user.email ? t.signedAs : t.accountLabel}</h2>
                  {user.email && <p><bdi dir="ltr">{user.email}</bdi></p>}
                  <button className="btn line wide">{t.signOut}</button>
                </>
              ) : (
                <>
                  <h2>{t.loginTitle}</h2>
                  <p>{t.loginText}</p>
                  <button className="btn gold wide">{t.google}</button>
                </>
              )}
            </form>
          )}
          <WhatsApp lang={lang} className="post-help"><Icon name="headset" />{t.whatsapp}</WhatsApp>
        </aside>
      </div>
    </>
  );
}
