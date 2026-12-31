import type { Delivery, Option } from "./catalog";

/**
 * What the customer asks for. The option, and with it the price and the id that is ordered, is always looked up
 * from these two. It is never kept beside them, so an old price or an old option cannot be left behind.
 */
export type Choice = { delivery: Delivery; months: number };

export const optionFor = (options: Option[], { delivery, months }: Choice): Option | null =>
  options.find((o) => o.delivery === delivery && o.months === months) ?? null;

export const deliveriesOf = (options: Option[]) => [...new Set(options.map((o) => o.delivery))];

/** Every length the product is sold for, shortest first, or only those of one kind. */
export const lengthsOf = (options: Option[], delivery?: Delivery) =>
  [...new Set(options.filter((o) => !delivery || o.delivery === delivery).map((o) => o.months))].sort((a, b) => a - b);

/** One choice as one word: the same product, type and length, paid from the same place at the same price. */
export const choiceKey = (o: Choice & { product: string; price: number; region: string | null; rate: number | undefined }) =>
  [o.product, o.delivery, o.months, o.price, o.region, o.rate].join("|");
