import { cacheLife } from "next/cache";
import Image from "next/image";
import Link from "next/link";
import { dayOf } from "@/lib/dates";
import { dict, type Lang } from "@/lib/i18n";
import { Icon } from "./icons";
import logo from "../../public/logo.webp";

/** The year on the store's own clock. Kept for an hour, so it turns by itself on New Year's Day. */
async function thisYear() {
  "use cache";
  cacheLife("hours");
  return dayOf(new Date()).slice(0, 4);
}

/** Thin lines that sweep across the footer's far corner. They start well outside it, so wide screens are covered too. */
const waves =
  "M-900 -118C-740-113-580-129-420-104-280-82-140-87 0 9 22 24 43 47 65 58 88 69 110 71 133 74 159 77 184 70 210 72 233 74 257 76 280 83 302 90 323 101 345 113 368 126 392 150 415 162 443 177 472 179 500 187M-900 -84C-740-79-580-92-420-70-280-51-140-55 0 28 22 41 43 61 65 70 88 79 110 79 133 81 159 83 184 76 210 78 233 80 257 83 280 92 302 100 323 115 345 128 365 140 385 158 405 169 420 177 435 182 450 188M-900 -52C-740-47-580-57-420-38-280-21-140-18 0 47 22 57 43 73 65 80 88 87 110 87 133 88 159 89 184 82 210 85 233 88 257 92 280 102 302 111 323 129 345 142 363 153 382 166 400 176 410 181 420 185 430 190M-900 -22C-740-17-580-25-420-8-280 7-140 10 0 64 22 72 43 86 65 91 88 96 110 95 133 95 159 95 184 87 210 91 233 94 257 101 280 113 302 124 323 144 345 157 361 167 376 176 392 184 398 187 404 189 410 192M-900 6C-740 11-580 6-420 20-280 32-140 35 0 77 22 83 43 94 65 98 88 102 110 101 133 101 159 101 184 95 210 100 233 104 257 113 280 126 297 136 313 150 330 162 341 169 351 177 362 184 368 188 374 191 380 195M-900 32C-740 37-580 35-420 46-280 56-140 57 0 89 22 94 43 102 65 105 88 108 110 106 133 107 157 108 181 104 205 109 226 113 246 120 267 132 281 140 296 153 310 163 320 170 330 177 340 184 345 188 350 191 355 195M-900 56C-740 61-580 61-420 70-280 78-140 73 0 102 17 105 33 111 50 113 70 115 90 112 110 111 123 110 137 108 150 107";

/** The home page's own footer. The other pages keep the short one in chrome.tsx. */
export async function HomeFooter({ lang, services, sold }: { lang: Lang; services: number; sold: number }) {
  const t = dict[lang];
  const year = await thisYear();
  return (
    <footer className="home-foot">
      <div className="w">
        <div className="hf-main">
          <svg className="waves" viewBox="0 0 484 184" aria-hidden="true" focusable="false"><path d={waves} /></svg>
          <div className="hf-brand">
            <span className="hf-logo"><Image src={logo} alt={t.brand} sizes="112px" /></span>
            <p className="display"><span>{t.slogan[0]}</span> <span>{t.slogan[1]}</span></p>
          </div>
          <nav aria-labelledby={`foot-${lang}`}>
            <h2 id={`foot-${lang}`}>{t.store}</h2>
            <ul>
              <li><a href={`#list-${lang}`}>{t.subscriptions}</a></li>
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
