import { dict, type Lang } from "@/lib/i18n";
import { WhatsApp } from "./chrome";
import { Icon } from "./icons";

/** The way to a person, beside "back" on phones. */
export function HelpLink({ lang, text }: { lang: Lang; text: string }) {
  return <WhatsApp lang={lang} text={text} className="trip-help"><Icon name="headset" />{dict[lang].trip.help}</WhatsApp>;
}

/** The same way as a card, under the summary on a computer. */
export function HelpCard({ lang, text }: { lang: Lang; text: string }) {
  const t = dict[lang];
  return <WhatsApp lang={lang} text={text} className="help-card"><Icon name="headset" size={22} /><strong>{t.trip.needHelp}</strong> <span>{t.faqAsk}</span></WhatsApp>;
}

/** One quiet line under the steps, so that nothing there leads away from them. */
export function JourneyEnd({ lang }: { lang: Lang }) {
  const t = dict[lang];
  return <footer className="trip-end"><p><strong>{t.brand}</strong> <span>{t.slogan.join(" ")}</span></p></footer>;
}
