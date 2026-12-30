import Image from "next/image";
import { dict, type Lang } from "@/lib/i18n";
import { AppIcon } from "./app-icon";
import { Icon } from "./icons";

/** What ChatGPT is for, from its own description: writing, research and code. Other products have no such icons. */
const uses = { chatgpt: ["pencil", "search", "code"] } as const;

/** The product's name and description, beside its logo in a thin golden orbit. */
export function ProductBanner({ lang, id, name, tagline, sold }: { lang: Lang; id: string; name: string; tagline: string; sold: number }) {
  const icons = id in uses ? uses[id as keyof typeof uses] : null;
  return (
    <section className="intro">
      <div className="intro-copy">
        <h1><bdi>{name}</bdi></h1>
        <p>{tagline}</p>
        {sold > 0 && <p className="sold">{dict[lang].sold(sold)}</p>}
      </div>
      <div className={icons ? "intro-art with-uses" : "intro-art"} aria-hidden="true">
        {/* The far half of the orbit passes behind the logo, and the near half in front of it. */}
        <svg className="far" viewBox="0 0 300 190"><path d="M12 119A141 47 -12 0 1 288 71" /></svg>
        {icons ? <span className="tile"><Image src="/logos/marks/chatgpt.svg" unoptimized alt="" width={100} height={64} loading="eager" /></span> : <AppIcon id={id} name={name} size={108} eager />}
        <svg className="near" viewBox="0 0 300 190"><path d="M12 119A141 47 -12 0 0 288 71" /><circle cx="12" cy="119" r="3.5" /><circle cx="288" cy="71" r="3.5" /></svg>
        {icons?.map((icon) => <span className="use" key={icon}><Icon name={icon} size={18} /></span>)}
      </div>
    </section>
  );
}
