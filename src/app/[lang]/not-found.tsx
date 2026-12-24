import Link from "next/link";
import { dict } from "@/lib/i18n";

/** The address does not say which language the visitor reads, so this shows both. */
export default function NotFound() {
  return (
    <main className="w page stack">
      {(["ar", "en"] as const).map((lang) => (
        <div key={lang} lang={lang} dir={lang === "ar" ? "rtl" : "ltr"}>
          <h1 className="title">{dict[lang].notFound}</h1>
          <p className="mute lead" style={{ marginBottom: 18 }}>{dict[lang].notFoundText}</p>
          <Link className="btn line" href={`/${lang}`}>{dict[lang].allPlans}</Link>
        </div>
      ))}
    </main>
  );
}
