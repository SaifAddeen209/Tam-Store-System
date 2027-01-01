import { PlanLink } from "@/components/customer";
import { GoldLines } from "@/components/gold-lines";
import { dict } from "@/lib/i18n";

/** Also works for a malformed link where the language is unknown. */
export default function NotFound() {
  return (
    <main className="home post">
      <div className="trip post-center">
        <div className="post-box post-empty">
          <GoldLines />
          <h1 className="post-code display" dir="ltr">404</h1>
          {(["ar", "en"] as const).map((lang) => (
            <section key={lang} lang={lang} dir={lang === "ar" ? "rtl" : "ltr"}>
              <h2>{dict[lang].notFound}</h2>
              <p>{dict[lang].notFoundText}</p>
              <PlanLink lang={lang} />
            </section>
          ))}
        </div>
      </div>
    </main>
  );
}
