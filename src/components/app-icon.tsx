import Image from "next/image";
import { logoOf } from "@/lib/logos";

/** A product's logo. It always stands beside the name, so it has no text of its own. */
export function AppIcon({ id, name, size = 52, eager = false }: { id: string; name: string; size?: number; eager?: boolean }) {
  const src = logoOf(id);
  return (
    <span className="app" aria-hidden="true" style={{ width: size, height: size, fontSize: size * 0.46 }}>
      {src ? <Image src={src} unoptimized alt="" width={size} height={size} loading={eager ? "eager" : "lazy"} /> : [...name][0]}
    </span>
  );
}
