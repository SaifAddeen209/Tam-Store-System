import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { dict, type Lang } from "@/lib/i18n";
import { FreshLink } from "./fresh-link";
import { Icon } from "./icons";
import { plansPath } from "./paths";
import { RegionSelect } from "./region-select";
import { SearchBox } from "./search-box";
import { ThemeSwitcher } from "./theme-switcher";
import logo from "../../public/logo.webp";

/**
 * The floating bar. `other` is this page's address in the other language, when it has one. `regions` shows the pay-from
 * choice, `live` names the list that the search filters as you type, and `tabbar` says the page has the phone's bottom bar.
 */
export function Header({ lang, other, current, regions, live, tabbar = false }: {
  lang: Lang; other?: string; current?: "home" | "catalog" | "product" | "orders"; regions?: { id: string; name: string }[]; live?: "home" | "catalog"; tabbar?: boolean;
}) {
  const t = dict[lang];
  return (
    <header className={tabbar ? "bar has-tabbar" : "bar"}>
      <div className="top">
        <FreshLink className="logo" href={`/${lang}`} aria-label={`${t.brand}, ${t.home}`}>
          <Image src={logo} alt="" width={72} loading="eager" />
        </FreshLink>
        <nav className="main-nav" aria-label={t.mainNav}>
          <FreshLink href={`/${lang}`} aria-current={current === "home" ? "page" : undefined}>{t.home}</FreshLink>
          <FreshLink href={plansPath(lang)} aria-current={current === "catalog" ? "page" : current === "product" ? "true" : undefined}>{t.subscriptions}</FreshLink>
        </nav>
        <Link className="orders-link" href={`/${lang}/orders`} aria-current={current === "orders" ? "page" : undefined}>
          <Icon name="bag" /><span>{t.myOrders}</span>
        </Link>
        <SearchBox lang={lang} live={live} labels={{ field: t.search, clear: t.clearSearch, open: t.openSearch, close: t.closeSearch }}>
          {regions && <RegionSelect regions={regions.map(({ id, name }) => ({ id, name }))} label={t.payFrom} />}
          {other && (
            <Link className="lang-link" href={other} lang={lang === "ar" ? "en" : "ar"}>
              <Icon name="globe" />
              <span className="short">{lang === "ar" ? "EN" : "عربي"}</span>{" "}
              <span className="full">{lang === "ar" ? "English" : "العربية"}</span>
            </Link>
          )}
          <ThemeSwitcher labels={{ title: t.theme, ...t.themes }} />
        </SearchBox>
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
