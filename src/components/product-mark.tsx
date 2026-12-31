import Image from "next/image";
import { plateOf } from "@/lib/logos";
import { AppIcon } from "./app-icon";

/** The logo on a product's card, on its white plate: the bare mark where there is one, otherwise the usual square. The name below says what it is. */
export function ProductMark({ id, name }: { id: string; name: string }) {
  const { mark, fit } = plateOf(id);
  return (
    <span className="plate" data-fit={fit} aria-hidden="true">
      {mark ? <Image src={mark} unoptimized alt="" width={100} height={64} /> : <AppIcon id={id} name={name} size={61} />}
    </span>
  );
}
