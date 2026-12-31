import Image from "next/image";
import Link from "next/link";
import { dict, type Lang } from "@/lib/i18n";
import { WhatsApp } from "./chrome";
import { Icon, type IconName } from "./icons";
import pass from "../../public/home/tam-pass.webp";

/** Heading, steps, then the picture, which is only decoration: one order for the eye, the keyboard and screen readers at every width. */
export function Steps({ lang }: { lang: Lang }) {
  const t = dict[lang];
  return (
    <section className="join" aria-labelledby={`join-${lang}`}>
      <div className="join-in">
        <div className="join-head">
          <p>{t.howTitle}</p>
          <h2 id={`join-${lang}`}>{t.stepsTitle.join(" ")}</h2>
        </div>
        <ol>
          {t.steps.map((step, i) => <li key={step}><b className="display">{i + 1}</b><span>{step}</span></li>)}
        </ol>
        <Image className="join-art" src={pass} alt="" sizes="(min-width: 760px) 226px, 103px" />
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
            <WhatsApp lang={lang} className="faq-btn"><Icon name="whatsapp" />{t.faqAsk}</WhatsApp>
          </div>
        )}
      </div>
    </section>
  );
}
