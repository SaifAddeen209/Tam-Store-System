import Image from "next/image";
import Link from "next/link";
import { dict, type Lang } from "@/lib/i18n";
import { ThemeButton } from "./theme";
import logo from "../../public/logo.webp";

/** `other` is this page's address in the other language, when it has one. `band` joins the header to the coloured hero. */
export function Header({ lang, other, browse = true, band = false }: { lang: Lang; other?: string; browse?: boolean; band?: boolean }) {
  const t = dict[lang];
  return (
    <header className={band ? "band" : undefined}>
      <div className="w top">
      <Link className="logo" href={`/${lang}`} aria-label={`${t.brand}, ${t.home}`}>
        <Image src={logo} alt="" width={100} loading="eager" />
      </Link>
      <nav>
        {browse && <Link className="browse" href={`/${lang}`}>{t.allPlans}</Link>}
        <Link href={`/${lang}/orders`}>{t.myOrders}</Link>
        {other && (
          <Link href={other} lang={lang === "ar" ? "en" : "ar"}>
            {lang === "ar" ? "English" : "العربية"}
          </Link>
        )}
        <ThemeButton label={t.theme} />
      </nav>
      </div>
    </header>
  );
}

export function WhatsApp({ lang, text, className = "gold" }: { lang: Lang; text?: string; className?: string }) {
  const number = process.env.NEXT_PUBLIC_WHATSAPP;
  if (!number) return null;
  return (
    <a className={`btn ${className}`} href={`https://wa.me/${number}${text ? `?text=${encodeURIComponent(text)}` : ""}`} target="_blank" rel="noreferrer">
      {dict[lang].whatsapp}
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
