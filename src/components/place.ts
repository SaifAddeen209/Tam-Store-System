"use client";
import { useLayoutEffect } from "react";

// Going back puts the page at the place it was left. It is there at once: sliding down to it would show the whole list again on the way.
let slides: ReturnType<typeof setTimeout>;
if (typeof window !== "undefined") {
  addEventListener("popstate", () => {
    const { style } = document.documentElement;
    style.scrollBehavior = "auto";
    clearTimeout(slides);
    slides = setTimeout(() => { style.scrollBehavior = ""; }, 400);
  }, { capture: true });
}

let first: string | null = null;
/** The next time this page is shown, it starts from its top. */
export const startAtTop = (path: string) => { first = path; };

/** For a page with a list. The router leaves it as far down as the page before it was. It runs when the page is shown, also when it was kept in the background. */
export function useTop() {
  useLayoutEffect(() => {
    if (first === location.pathname) scrollTo({ top: 0, behavior: "instant" });
    first = null;
  }, []);
}
