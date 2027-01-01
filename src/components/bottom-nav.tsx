import Link from "next/link";
import { dict, type Lang } from "@/lib/i18n";
import { FreshLink } from "./fresh-link";
import { Icon } from "./icons";
import { plansPath } from "./paths";

/** The phone's bar. */
export function BottomNav({ lang, current }: { lang: Lang; current?: "home" | "catalog" | "orders" }) {
  const t = dict[lang];
  const here = (id: typeof current) => (current === id ? "page" : undefined);
  const number = process.env.NEXT_PUBLIC_WHATSAPP;
  return (
    <>
      <div className="tabbar-space" aria-hidden="true" />
      <nav className="tabbar" aria-label={t.tabbar}>
        <FreshLink href={`/${lang}`} aria-current={here("home")}><Icon name="house" size={26} /><span>{t.home}</span></FreshLink>
        <FreshLink href={plansPath(lang)} aria-current={here("catalog")}><Icon name="grid" size={26} /><span>{t.subscriptions}</span></FreshLink>
        <Link href={`/${lang}/orders`} aria-current={here("orders")}><Icon name="bag" size={26} /><span>{t.myOrders}</span></Link>
        {number && <a href={`https://wa.me/${number}`} target="_blank" rel="noreferrer"><Icon name="headset" size={26} /><span>{t.help}</span></a>}
      </nav>
    </>
  );
}
