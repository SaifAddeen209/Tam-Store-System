import Image from "next/image";
import { markOf } from "@/lib/logos";
import { AppIcon } from "./app-icon";

/** The logo on a product's card: the bare mark where there is one, otherwise the usual square. The name beside it says what it is. */
export function ProductMark({ id, name }: { id: string; name: string }) {
  const mark = markOf(id);
  if (!mark) return <AppIcon id={id} name={name} size={68} />;
  return (
    <span className="brand-mark" aria-hidden="true">
      <Image className={mark.ink ? "ink-mark" : undefined} src={mark.src} unoptimized alt="" width={100} height={64} />
    </span>
  );
}
