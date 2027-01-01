import { cacheLife } from "next/cache";
import Image from "next/image";
import Link from "next/link";
import { dayOf } from "@/lib/dates";
import { dict, type Lang } from "@/lib/i18n";
import { FreshLink } from "./fresh-link";
import { GoldLines } from "./gold-lines";
import { Icon } from "./icons";
import { plansPath } from "./paths";
import logo from "../../public/logo.webp";

/** The year on the store's own clock. Kept for an hour, so it turns by itself on New Year's Day. */
async function thisYear() {
  "use cache";
  cacheLife("hours");
  return dayOf(new Date()).slice(0, 4);
}

/** The footer of the home page and the catalogue. The other pages keep a short one. */
export async function HomeFooter({ lang, services, sold }: { lang: Lang; services: number; sold: number }) {
  const t = dict[lang];
  const year = await thisYear();
  return (
    <footer className="home-foot">
      <GoldLines />
      <div className="w">
        <div className="hf-main">
          <div className="hf-brand">
            <span className="hf-logo"><Image src={logo} alt={t.brand} sizes="74px" /></span>
            <p className="display"><span>{t.slogan[0]}</span> <span>{t.slogan[1]}</span></p>
          </div>
          <nav aria-labelledby={`foot-${lang}`}>
            <h2 id={`foot-${lang}`}>{t.store}</h2>
            <ul>
              <li><FreshLink href={plansPath(lang)}>{t.subscriptions}</FreshLink></li>
              <li><Link href={`/${lang}/orders`}>{t.myOrders}</Link></li>
            </ul>
          </nav>
          <a className="to-top" href="#top" aria-label={t.toTop}><Icon name="up" /></a>
        </div>
        <div className="hf-end">
          <dl aria-label={t.statsTitle}>
            {sold > 0 && <div><dt>{t.soldAll}</dt><dd>{sold.toLocaleString("en-US")}</dd></div>}
            <div><dt>{t.toolCount}</dt><dd>{services}</dd></div>
            {process.env.NEXT_PUBLIC_WHATSAPP && <div><dt>{t.support}</dt><dd><bdi dir="ltr">24/7</bdi></dd></div>}
          </dl>
          <p><bdi dir="ltr">© {year} TAM</bdi></p>
        </div>
      </div>
    </footer>
  );
}
