import Image from "next/image";
import Link from "next/link";
import { dict, type Lang } from "@/lib/i18n";
import { WhatsApp } from "./chrome";
import { Icon, type IconName } from "./icons";
import pass from "../../public/home/tam-pass.webp";

/** The dots that trail off the card, in the picture's own measure. Each is an empty line with round ends, in one of three widths. */
const trail = [
  [5.5, "M-51 526h0M-51 541h0M14 418h0M124 369h0M135 452h0M141 367h0"],
  [9.4, "M-92 590h0M-66 553h0M-46 497h0M-27 527h0M-17 470h0M-14 439h0M-14 501h0M16 386h0M18 484h0M44 404h0M45 435h0M46 474h0M62 362h0M73 395h0M100 354h0M101 387h0M141 346h0M144 395h0M164 428h0M197 372h0M205 443h0M225 451h0"],
  [11.9, "M21 447h0M75 431h0M79 463h0M108 420h0M114 456h0M126 393h0M143 426h0M163 459h0M167 372h0M174 403h0M182 434h0M199 472h0M207 414h0M232 494h0"],
] as const;

/** Heading, picture, then the steps: one order for the eye, the keyboard and screen readers at every width. */
export function Steps({ lang }: { lang: Lang }) {
  const t = dict[lang];
  return (
    <section className="join" aria-labelledby={`join-${lang}`}>
      <div className="w join-in">
        <div className="join-head">
          <p className="display">{t.howTitle}</p>
          <h2 id={`join-${lang}`}>
            {t.stepsTitle[0]}{" "}
            <span className="mark">
              {t.stepsTitle[1]}
              <svg viewBox="0 0 148 24" preserveAspectRatio="none" aria-hidden="true" focusable="false">
                <path d="M5.5 7.9C32 2.6 88-.9 142.4 1.4c7.6.4 7.2 15-.9 15C104 15 52 16.6 6.2 23.1-1.9 24-2 9.3 5.5 7.9Z" />
              </svg>
            </span>
          </h2>
        </div>
        {/* Decoration only, so it has no text of its own. */}
        <div className="join-art">
          <svg viewBox="0 0 1536 1024" aria-hidden="true" focusable="false">
            {trail.map(([width, d]) => <path key={width} d={d} strokeWidth={width} />)}
          </svg>
          <Image src={pass} alt="" sizes="(min-width: 1280px) 720px, (min-width: 760px) 57vw, 76vw" />
        </div>
        <ol>
          {t.steps.map((step, i) => <li key={step}><b className="display">{i + 1}</b><span>{step}</span></li>)}
        </ol>
      </div>
    </section>
  );
}

/** Live support is listed only when there is a number to write to. */
export function Perks({ lang }: { lang: Lang }) {
  const t = dict[lang];
  const perks: [IconName, string][] = [["wallet", t.perks.pay], ["route", t.perks.track]];
  if (process.env.NEXT_PUBLIC_WHATSAPP) perks.push(["headset", t.perks.help]);
  return (
    <div className="perks">
      <ul className="w" aria-label={t.perksTitle}>
        {perks.map(([icon, name]) => <li key={icon}><Icon name={icon} /><span>{name}</span></li>)}
      </ul>
    </div>
  );
}

export function Faq({ lang }: { lang: Lang }) {
  const t = dict[lang];
  return (
    <section className="faq" aria-labelledby={`faq-${lang}`}>
      <div className="w faq-in">
        <h2 id={`faq-${lang}`}>{t.faqTitle}</h2>
        <div className="faq-list">
          {Object.entries(t.faq).map(([id, [question, answer]]) => (
            <details key={id}>
              <summary><span>{question}</span><Icon name="plus" /></summary>
              <div className="answer">
                <p>{answer}</p>
                {id === "track" && <Link href={`/${lang}/orders`}>{t.myOrders}<Icon name="arrow" className="forward" /></Link>}
              </div>
            </details>
          ))}
        </div>
        {process.env.NEXT_PUBLIC_WHATSAPP && (
          <div className="faq-ask">
            <p>{t.faqMore}</p>
            <WhatsApp lang={lang}><Icon name="whatsapp" />{t.faqAsk}</WhatsApp>
          </div>
        )}
      </div>
    </section>
  );
}
