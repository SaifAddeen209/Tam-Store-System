"use client";
import Link from "next/link";
import type { ComponentProps, MouseEvent } from "react";
import { startAtTop } from "./place";
import { endSearch } from "./search";

/**
 * A way to the home page or to the catalogue. It always opens them from the top and without an old search, also when it is pressed there,
 * where a plain link would leave the words, the section and the place as they are.
 */
export function FreshLink({ href, ...rest }: Omit<ComponentProps<typeof Link>, "href" | "onClick"> & { href: string }) {
  function open(e: MouseEvent) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    endSearch();
    const path = href.split("?")[0];
    if (location.pathname !== path) return startAtTop(path);
    e.preventDefault();
    history.replaceState(null, "", href);
    scrollTo({ top: 0, behavior: "instant" });
  }
  return <Link {...rest} href={href} onClick={open} />;
}
