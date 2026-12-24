"use client";
import { useParams } from "next/navigation";
import { dict } from "@/lib/i18n";

export default function ErrorPage({ reset }: { reset: () => void }) {
  const t = dict[useParams().lang === "en" ? "en" : "ar"];
  return (
    <main className="w page stack">
      <div>
        <h1 className="title">{t.crash}</h1>
        <p className="mute lead" style={{ marginBottom: 18 }}>{t.crashText}</p>
        <button className="btn gold" onClick={reset}>{t.retry}</button>
      </div>
    </main>
  );
}
