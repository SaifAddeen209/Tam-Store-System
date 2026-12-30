"use client";
import { useRouter } from "next/navigation";
import { useRef, type FormEvent } from "react";
import type { Lang } from "@/lib/i18n";
import { Icon } from "./icons";
import { setDraft, setQuery, useDraft, useQuery } from "./search";

/** On the home page it filters as you type. Elsewhere it takes you there with the results. */
export function SearchBox({ lang, live, label, clear }: { lang: Lang; live: boolean; label: string; clear: string }) {
  const router = useRouter();
  const query = useQuery();
  const draft = useDraft();
  const value = live ? query : draft;
  const change = live ? setQuery : setDraft;
  const input = useRef<HTMLInputElement>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    input.current?.blur(); // puts the phone's keyboard away
    // While searching, the results sit right under the header, so the top of the page shows both.
    if (live) return scrollTo({ top: 0 });
    setQuery(draft);
    setDraft("");
    router.push(draft.trim() ? `/${lang}` : `/${lang}#categories-${lang}`);
  }

  return (
    <form className="search-box" role="search" onSubmit={submit}>
      <Icon name="search" size={20} />
      <input ref={input} type="search" aria-label={label} placeholder={label} value={value} onChange={(e) => change(e.target.value)} autoComplete="off" enterKeyHint="search" />
      {value && (
        <button type="button" aria-label={clear} onClick={() => { change(""); input.current?.focus(); }}>
          <Icon name="x" size={18} />
        </button>
      )}
    </form>
  );
}
