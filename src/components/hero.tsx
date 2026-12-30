import Image from "next/image";
import { dict, type Lang } from "@/lib/i18n";
import { Icon } from "./icons";
import dark from "../../public/hero/hero-dark.webp";
import light from "../../public/hero/hero-light.webp";

const sizes = "(min-width: 1100px) 600px, (min-width: 760px) 52vw, 58vw";

/** The approved artwork for each theme. Lazy pictures that are hidden are never fetched, so only one is. */
export function Hero({ lang }: { lang: Lang }) {
  const t = dict[lang];
  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="w hero-in">
        <div className="hero-copy">
          <h1 id="hero-title"><span>{t.heroLine1}</span> <span className="second">{t.heroLine2}</span></h1>
          <p>{t.heroText}</p>
          <a className="btn cta" href={`#categories-${lang}`}>{t.browse}<Icon name="arrow" className="forward" /></a>
        </div>
        <div className="hero-art">
          <Image className="on-light" src={light} alt={t.heroArt} sizes={sizes} fetchPriority="high" />
          <Image className="on-dark" src={dark} alt={t.heroArt} sizes={sizes} fetchPriority="high" />
        </div>
      </div>
    </section>
  );
}
