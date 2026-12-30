"use client";
import { useState } from "react";
import { Icon } from "./icons";

/** `short` gives a small button: an icon with that one word, or the icon alone where the page hides the word. Its name stays `label`. */
export function Copy({ value, label, done, className, short }: { value: string | null; label: string; done: string; className: string; short?: string }) {
  const [copied, setCopied] = useState<string | null>(null);
  async function copy() {
    const text = value ?? location.href;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const box = Object.assign(document.createElement("textarea"), { value: text });
      document.body.append(box);
      box.select();
      document.execCommand("copy");
      box.remove();
    }
    setCopied(text);
  }
  const ok = copied !== null && (value === null || copied === value);
  return (
    <button type="button" className={`btn ${className}`} onClick={copy} aria-live="polite" data-done={(short && ok) || undefined}>
      {short ? <><Icon name={ok ? "check" : "copy"} /><span className="copy-word" aria-hidden="true">{ok ? done : short}</span><span className="sr">{ok ? done : label}</span></> : ok ? done : label}
    </button>
  );
}
