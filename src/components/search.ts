"use client";
import { useSyncExternalStore } from "react";

/**
 * Text typed in the header's search box, kept here so it survives the header being drawn again.
 * The home page and the catalogue each filter their own list with their own words; `draft` is what is typed elsewhere before it is sent to the catalogue.
 */
function box() {
  const listeners = new Set<() => void>();
  let value = "";
  const subscribe = (f: () => void) => (listeners.add(f), () => listeners.delete(f));
  return {
    set(next: string) {
      value = next;
      listeners.forEach((f) => f());
    },
    useValue: () => useSyncExternalStore(subscribe, () => value, () => ""),
  };
}

export type Searched = "home" | "catalog" | "draft";
const boxes = { home: box(), catalog: box(), draft: box() };
export const setQuery = (where: Searched, words: string) => boxes[where].set(words);
export const useQuery = (where: Searched) => boxes[where].useValue();

const fields = new Set<() => void>();
/** Tells an open search field to close, when the customer goes to a list from its start. */
export const onFresh = (close: () => void) => (fields.add(close), () => void fields.delete(close));
/** Leaves no search behind, on any page. */
export function endSearch() {
  for (const b of Object.values(boxes)) b.set("");
  fields.forEach((close) => close());
}
