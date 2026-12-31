import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { signInGoogle, signOut } from "@/app/actions";
import { AppIcon } from "@/components/app-icon";
import { BottomNav } from "@/components/bottom-nav";
import { Footer, Header } from "@/components/chrome";
import { Settled } from "@/components/journey";
import { getUser, loginEnabled } from "@/lib/auth";
import { deviceTokens } from "@/lib/device";
import { dict, isLang, type Lang } from "@/lib/i18n";
import { orderToken, readToken } from "@/lib/links";
import { listOrders } from "@/lib/orders";

type Props = PageProps<"/[lang]/orders">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  return { title: dict[isLang(lang) ? lang : "ar"].ordersTitle, robots: { index: false } };
}

export default async function OrdersPage({ params, searchParams }: Props) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  const t = dict[lang];
  return (
    <>
      <Header lang={lang} other={`/${lang === "ar" ? "en" : "ar"}/orders`} current="orders" tabbar />
      <main className="w page stack">
        <h1 className="title">{t.ordersTitle}</h1>
        <Suspense fallback={<p className="mute" role="status">{t.loading}</p>}>
          <Orders lang={lang} searchParams={searchParams} />
        </Suspense>
      </main>
      <Footer lang={lang} />
      <BottomNav lang={lang} current="orders" />
    </>
  );
}

async function Orders({ lang, searchParams }: { lang: Lang; searchParams: Props["searchParams"] }) {
  const t = dict[lang];
  const [tokens, user, query] = await Promise.all([deviceTokens(), getUser(), searchParams]);
  const orders = tokens.length || user ? await listOrders(tokens.map((x) => readToken(x)!), user?.id ?? null) : [];
  return (
    <>
      {query.login === "failed" && <p className="notice" role="alert">{t.loginFailed}</p>}
      {orders.length > 0 ? (
        <div>
          {orders.map((o) => (
            <Link key={o.id} className="row" prefetch={false} href={`/${lang}/order/${orderToken(o.id)}`}>
              <AppIcon id={o.productId} name={o.product} />
              <span className="grow">
                <bdi className="name">{o.product}</bdi>
                <span className="mute small">{t.months(o.months)}{t.comma} <bdi dir="ltr">T-{o.number}</bdi></span>
              </span>
              <span style={{ fontWeight: 600, textAlign: "end" }}>{t.status[o.status][0]}</span>
            </Link>
          ))}
        </div>
      ) : (
        <div>
          <Settled all />
          <p style={{ fontWeight: 600, marginBottom: 14 }}>{t.noOrders}</p>
          <Link className="btn line" href={`/${lang}`}>{t.allPlans}</Link>
        </div>
      )}
      {loginEnabled && (user ? (
        <form action={signOut}>
          <input type="hidden" name="lang" value={lang} />
          <p className="mute" style={{ marginBottom: 10 }}>{t.signedAs} <bdi>{user.email}</bdi></p>
          <button className="btn line">{t.signOut}</button>
        </form>
      ) : (
        <form action={signInGoogle} className="narrow">
          <input type="hidden" name="lang" value={lang} />
          <h2>{t.loginTitle}</h2>
          <p className="mute" style={{ margin: "6px 0 18px" }}>{t.loginText}</p>
          <button className="btn gold wide">{t.google}</button>
        </form>
      ))}
    </>
  );
}
