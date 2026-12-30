import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { dict, type Lang } from "@/lib/i18n";
import { Icon } from "./icons";
import { RegionSelect } from "./region-select";
import { SearchBox } from "./search-box";
import { ThemeSwitcher } from "./theme-switcher";
import logo from "../../public/logo.webp";

/**
 * `other` is this page's address in the other language, when it has one. `regions` shows the pay-from choice,
 * `live` lets the search filter the list as you type, and `tabbar` says the page has the phone's bottom bar.
 */
export function Header({ lang, other, current, regions, live = false, tabbar = false }: {
  lang: Lang; other?: string; current?: "home" | "catalog" | "orders"; regions?: { id: string; name: string }[]; live?: boolean; tabbar?: boolean;
}) {
  const t = dict[lang];
  return (
    <header className={tabbar ? "bar has-tabbar" : "bar"}>
      <div className="w top">
        <Link className="logo" href={`/${lang}`} aria-label={`${t.brand}, ${t.home}`}>
          <Image src={logo} alt="" width={72} loading="eager" />
        </Link>
        <nav className="main-nav" aria-label={t.mainNav}>
          <Link href={`/${lang}`} aria-current={current === "home" ? "page" : undefined}>{t.home}</Link>
          <Link href={`/${lang}#categories-${lang}`} aria-current={current === "catalog" ? "true" : undefined}>{t.subscriptions}</Link>
        </nav>
        <SearchBox lang={lang} live={live} label={t.search} clear={t.clearSearch} />
        {regions && <RegionSelect regions={regions.map(({ id, name }) => ({ id, name }))} label={t.payFrom} />}
        <Link className="orders-link" href={`/${lang}/orders`} aria-current={current === "orders" ? "page" : undefined}>
          <Icon name="bag" /><span>{t.myOrders}</span>
        </Link>
        <ThemeSwitcher labels={{ title: t.theme, ...t.themes }} />
        {other && (
          <Link className="lang-link" href={other} lang={lang === "ar" ? "en" : "ar"}>
            <span className="short">{lang === "ar" ? "En" : "عربي"}</span>{" "}
            <span className="full">{lang === "ar" ? "English" : "العربية"}</span>
          </Link>
        )}
      </div>
    </header>
  );
}

/** `children` replaces the usual label. */
export function WhatsApp({ lang, text, className = "gold", children }: { lang: Lang; text?: string; className?: string; children?: ReactNode }) {
  const number = process.env.NEXT_PUBLIC_WHATSAPP;
  if (!number) return null;
  return (
    <a className={`btn ${className}`} href={`https://wa.me/${number}${text ? `?text=${encodeURIComponent(text)}` : ""}`} target="_blank" rel="noreferrer">
      {children ?? dict[lang].whatsapp}
    </a>
  );
}

export function Footer({ lang }: { lang: Lang }) {
  const t = dict[lang];
  if (!process.env.NEXT_PUBLIC_WHATSAPP) return null;
  return (
    <footer className="foot">
      <div className="w">
        <div>
          <strong className="display">{t.talk}</strong>
          <p className="mute">{t.talkText}</p>
        </div>
        <WhatsApp lang={lang} />
      </div>
    </footer>
  );
}
