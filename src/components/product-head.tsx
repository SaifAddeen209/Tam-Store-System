import Image from "next/image";
import { dict, type Lang } from "@/lib/i18n";
import { AppIcon } from "./app-icon";
import { Icon } from "./icons";

/** What ChatGPT is for, from its own description: writing, research and code. Other products have no such icons. */
const uses = { chatgpt: ["pencil", "search", "code"] } as const;

/** Its own mark in white on black, where the store has it so, or the usual square. */
function Logo({ id, name, size, eager }: { id: string; name: string; size: number; eager?: boolean }) {
  if (!(id in uses)) return <AppIcon id={id} name={name} size={size} eager={eager} />;
  return <span className="tile" aria-hidden="true"><Image src={`/logos/marks/${id}.svg`} unoptimized alt="" width={100} height={64} loading={eager ? "eager" : "lazy"} /></span>;
}

/** The product in one row: its logo, its name and what it is. */
export function ProductHead({ lang, id, name, tagline, sold }: { lang: Lang; id: string; name: string; tagline: string; sold: number }) {
  return (
    <>
      <div className="plan-head">
        <Logo id={id} name={name} size={52} eager />
        <div className="grow">
          <h1><bdi>{name}</bdi></h1>
          <p>{tagline}</p>
        </div>
      </div>
      {sold > 0 && <p className="sold">{dict[lang].sold(sold)}</p>}
    </>
  );
}

/** The same logo as a tilted tile, for the dark summary. */
export function ProductArt({ id, name }: { id: string; name: string }) {
  const icons = id in uses ? uses[id as keyof typeof uses] : null;
  return (
    <div className="plan-art" aria-hidden="true">
      <Logo id={id} name={name} size={64} />
      {icons?.map((icon) => <span className="use" key={icon}><Icon name={icon} size={14} /></span>)}
    </div>
  );
}
