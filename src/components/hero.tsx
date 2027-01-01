import Image from "next/image";
import { dict, type Lang } from "@/lib/i18n";
import { FreshLink } from "./fresh-link";
import { GoldLines } from "./gold-lines";
import { Icon } from "./icons";
import { plansPath } from "./paths";
import icons from "../../public/hero/hero-icons.webp";

/** One picture with a clear ground serves both themes; the panel, its glow and its lines are drawn by the styles. */
export function Hero({ lang }: { lang: Lang }) {
  const t = dict[lang];
  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="hero-in">
        <GoldLines />
        <div className="hero-copy">
          <h1 id="hero-title">
            <span>{t.heroLine1}</span>{" "}
            <span className="second">
              {t.heroLine2}
              <svg viewBox="0 0 148 10" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="M1.6 4.6C40 2.6 96 1.1 146.2.6c2 0 2 4.7-.2 4.8C98 6.2 48 7.3 2 9.7-.4 9.8-.5 4.7 1.6 4.6Z" /></svg>
            </span>
          </h1>
          <p>{t.heroText}</p>
          <FreshLink className="btn cta" href={plansPath(lang)}><span>{t.browse}</span><Icon name="arrow" className="forward" /></FreshLink>
        </div>
        <Image className="hero-art" src={icons} alt={t.heroArt} sizes="(min-width: 1100px) 473px, (min-width: 760px) 40vw, 188px" loading="eager" fetchPriority="high" />
      </div>
    </section>
  );
}
