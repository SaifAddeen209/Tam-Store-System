"use client";
import Link from "next/link";
import { useSyncExternalStore, type MouseEvent } from "react";
import { dict, type Lang } from "@/lib/i18n";
import { Icon, type IconName } from "./icons";

const onScroll = (f: () => void) => {
  addEventListener("scroll", f, { passive: true });
  return () => removeEventListener("scroll", f);
};

/** Where the sections' row stops while the page moves on: right under the bar at the top. */
const stop = (shelf: Element) => parseFloat(getComputedStyle(shelf).top) || 0;
function reached(id: string) {
  const shelf = document.getElementById(id);
  return !!shelf && shelf.getBoundingClientRect().top < stop(shelf) + 120;
}

/** The phone's bar. On the home page it marks "sections" once the list has reached the top. */
export function BottomNav({ lang, current }: { lang: Lang; current?: "home" | "orders" }) {
  const t = dict[lang];
  const inList = useSyncExternalStore(onScroll, () => current === "home" && reached(`categories-${lang}`), () => false);
  const at = current === "home" && inList ? "sections" : current;
  const number = process.env.NEXT_PUBLIC_WHATSAPP;
  const items: { id: string; name: string; icon: IconName; href: string }[] = [
    { id: "home", name: t.home, icon: "house", href: `/${lang}` },
    { id: "sections", name: t.sections, icon: "grid", href: `/${lang}#categories-${lang}` },
    { id: "orders", name: t.myOrders, icon: "bag", href: `/${lang}/orders` },
  ];
  // Already on the home page, so these only move the page. A link alone would not, once the address matches.
  function jump(e: MouseEvent, id: string) {
    if (current !== "home" || (id !== "home" && id !== "sections")) return;
    const list = document.getElementById(`catalog-${lang}`);
    const shelf = document.getElementById(`categories-${lang}`);
    if (!list || !shelf) return;
    e.preventDefault();
    history.replaceState(null, "", id === "home" ? `/${lang}` : `/${lang}#categories-${lang}`);
    scrollTo({ top: id === "home" ? 0 : list.getBoundingClientRect().top + scrollY - shelf.offsetHeight - stop(shelf) });
  }
  return (
    <>
      <div className="tabbar-space" aria-hidden="true" />
      <nav className="tabbar" aria-label={t.tabbar}>
        {items.map((i) => (
          <Link key={i.id} href={i.href} onClick={(e) => jump(e, i.id)} aria-current={at === i.id ? (i.id === "sections" ? "location" : "page") : undefined}>
            <Icon name={i.icon} size={26} />
            <span>{i.name}</span>
          </Link>
        ))}
        {number && (
          <a href={`https://wa.me/${number}`} target="_blank" rel="noreferrer">
            <Icon name="headset" size={26} />
            <span>{t.help}</span>
          </a>
        )}
      </nav>
    </>
  );
}
