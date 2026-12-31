import { describe, expect, it } from "vitest";
import type { Option } from "@/lib/catalog";
import { dict } from "@/lib/i18n";
import { choiceKey, deliveriesOf, lengthsOf, optionFor } from "@/lib/plans";

/** Lengths that differ from one type to the other, as the admin panel allows. */
const uneven: Option[] = [
  { id: 11, delivery: "shared", months: 1, price: 30 },
  { id: 12, delivery: "shared", months: 3, price: 85 },
  { id: 13, delivery: "email", months: 3, price: 210 },
  { id: 14, delivery: "email", months: 6, price: 400 },
];

describe("the chosen plan", () => {
  it("finds one option for each type and length, with its own price", () => {
    expect(optionFor(uneven, { delivery: "shared", months: 1 })).toEqual(uneven[0]);
    expect(optionFor(uneven, { delivery: "shared", months: 3 })).toEqual(uneven[1]);
    expect(optionFor(uneven, { delivery: "email", months: 3 })).toEqual(uneven[2]);
    expect(optionFor(uneven, { delivery: "email", months: 6 })).toEqual(uneven[3]);
  });
  it("has no option, and never another one, for a length the type is not sold for", () => {
    expect(optionFor(uneven, { delivery: "email", months: 1 })).toBeNull();
    expect(optionFor(uneven, { delivery: "shared", months: 6 })).toBeNull();
    expect(optionFor([], { delivery: "shared", months: 1 })).toBeNull();
  });
  it("is the same choice only with the same product, type, length, price and place to pay from", () => {
    const one = { product: "chatgpt", delivery: "shared" as const, months: 1, price: 30, region: "san", rate: 140 };
    expect(choiceKey({ ...one })).toBe(choiceKey(one));
    const others = [{ product: "claude" }, { delivery: "email" as const }, { months: 3 }, { price: 31 }, { region: "ade" }, { region: null }, { rate: 141 }, { rate: undefined }].map((o) => choiceKey({ ...one, ...o }));
    expect(new Set([choiceKey(one), ...others]).size).toBe(9);
  });
  it("lists every length once, shortest first, whatever the type", () => {
    expect(lengthsOf(uneven)).toEqual([1, 3, 6]);
    expect(lengthsOf(uneven, "shared")).toEqual([1, 3]);
    expect(lengthsOf(uneven, "email")).toEqual([3, 6]);
    expect(lengthsOf([{ id: 1, delivery: "email", months: 12, price: 5 }, { id: 2, delivery: "shared", months: 2, price: 5 }])).toEqual([2, 12]);
    expect(lengthsOf([])).toEqual([]);
  });
  it("lists only the types that are sold", () => {
    expect(deliveriesOf(uneven)).toEqual(["shared", "email"]);
    expect(deliveriesOf(uneven.slice(2))).toEqual(["email"]);
    expect(deliveriesOf([])).toEqual([]);
  });
  it("says which lengths a type is sold for, in both languages", () => {
    expect(dict.ar.plans.soldFor([1, 3])).toBe("متوفر لمدة شهر أو 3 أشهر");
    expect(dict.ar.plans.notFor(2)).toBe("غير متوفر لمدة شهرين");
    expect(dict.en.plans.soldFor([1, 3])).toBe("Available for 1 month or 3 months");
    expect(dict.en.plans.notFor(6)).toBe("Not available for 6 months");
  });
});
