"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { GoldLines } from "@/components/gold-lines";
import { Icon } from "@/components/icons";
import { dict } from "@/lib/i18n";

export default function ErrorPage({ reset, retry }: { reset: () => void; retry?: () => void }) {
  const lang = useParams().lang === "en" ? "en" : "ar";
  const t = dict[lang];
  return (
    <main className="home post">
      <div className="trip post-center">
        <div className="post-box post-empty">
          <GoldLines />
          <span className="post-seal"><Icon name="info" size={28} /></span>
          <div role="alert"><h1>{t.crash}</h1><p>{t.crashText}</p></div>
          <button className="btn go-on wide" onClick={retry ?? reset}>{t.retry}</button>
          <Link className="post-quiet" href={`/${lang}/orders`}>{t.myOrders}</Link>
        </div>
      </div>
    </main>
  );
}
