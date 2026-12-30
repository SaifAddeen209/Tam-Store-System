"use client";
import { useSyncExternalStore } from "react";

/**
 * Text typed in the header's search box, kept here so it survives the header being drawn again.
 * `query` filters the list on the home page; `draft` is what is typed elsewhere before it is sent there.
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

const query = box();
const draft = box();
export const setQuery = query.set;
export const useQuery = query.useValue;
export const setDraft = draft.set;
export const useDraft = draft.useValue;
