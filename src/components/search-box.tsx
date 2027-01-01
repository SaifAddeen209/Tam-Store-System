"use client";
import { useAwake } from "./use-awake";
import { useRouter } from "next/navigation";
import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { Lang } from "@/lib/i18n";
import { Icon } from "./icons";
import { plansPath } from "./paths";
import { endSearch, onFresh, setQuery, useQuery } from "./search";

/**
 * On the home page and in the catalogue (`live` says which) it filters as you type. Elsewhere it takes you to the catalogue with the results.
 * Where the bar has no room for the field, a round button at its end opens it in place of `children` and the rest of the bar.
 */
export function SearchBox({ lang, live, labels, children }: {
  lang: Lang; live?: "home" | "catalog"; labels: { field: string; clear: string; open: string; close: string }; children: ReactNode;
}) {
  const router = useRouter();
  const ready = useAwake();
  const words = live ?? "draft";
  const value = useQuery(words);
  const [opened, setOpened] = useState(false);
  const open = opened || value !== ""; // so words that filter the list are never out of sight
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => () => setOpened(false), []); // a page kept in the background comes back closed
  useEffect(() => onFresh(() => setOpened(false)), []);

  function change(next: string) {
    // The bar stays on screen, so typing may start far down the page. The results sit at its top.
    if (live && next && scrollY > 0) scrollTo({ top: 0, behavior: "instant" });
    setQuery(words, next);
  }
  // Drawn at once, because a phone brings up its keyboard only for a field that takes the focus during the tap.
  function show() {
    flushSync(() => setOpened(true));
    input.current?.focus();
  }
  function close() {
    flushSync(() => { setOpened(false); change(""); });
    button.current?.focus();
  }
  // With room for the field nothing was opened, so leaving it leaves nothing to close if the window then gets narrow. A word keeps it open by itself.
  function leave() {
    if (!button.current?.offsetParent) setOpened(false);
  }
  function keys(e: KeyboardEvent) {
    if (e.key !== "Escape" || e.nativeEvent.isComposing || !open || !button.current?.offsetParent) return;
    e.preventDefault();
    close();
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    input.current?.blur(); // puts the phone's keyboard away
    // While searching, the results sit right under the header, so the top of the page shows both.
    if (live) return scrollTo({ top: 0 });
    endSearch();
    setQuery("catalog", value);
    router.push(plansPath(lang));
  }

  return (
    <>
      <form id={id} className="search-box" role="search" data-open={open || undefined} onSubmit={submit} onKeyDown={keys}>
        <Icon name="search" size={20} />
        <input
          ref={input} disabled={!ready} type="search" aria-label={labels.field} placeholder={labels.field} value={value} autoComplete="off" enterKeyHint="search"
          onFocus={() => setOpened(true)} onBlur={leave} onChange={(e) => change(e.target.value)}
        />
        {value && (
          <button type="button" aria-label={labels.clear} onClick={() => { change(""); input.current?.focus(); }}>
            <Icon name="x" size={18} />
          </button>
        )}
      </form>
      {children}
      <button ref={button} disabled={!ready} type="button" className="search-open" aria-expanded={open} aria-controls={id} aria-label={open ? labels.close : labels.open} onClick={open ? close : show} onKeyDown={keys}>
        <Icon name={open ? "x" : "search"} size={22} />
      </button>
    </>
  );
}
