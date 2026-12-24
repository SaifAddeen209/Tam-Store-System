import Image from "next/image";
import { logos } from "@/lib/logos";

/** A product's logo. It always stands beside the name, so it has no text of its own. */
export function AppIcon({ id, name, size = 52, eager = false }: { id: string; name: string; size?: number; eager?: boolean }) {
  return (
    <span className="app" aria-hidden="true" style={{ width: size, height: size, fontSize: size * 0.46 }}>
      {logos.has(id) ? <Image src={`/logos/${id}.svg`} alt="" width={size} height={size} loading={eager ? "eager" : "lazy"} /> : [...name][0]}
    </span>
  );
}
