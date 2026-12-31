"use client";
import { useState } from "react";
import { Icon } from "./icons";

/** The older way, for browsers that refuse the first. It says whether the text was really copied. */
function copyOldWay(text: string) {
  const box = Object.assign(document.createElement("textarea"), { value: text });
  const before = document.activeElement;
  document.body.append(box);
  box.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    box.remove();
    if (before instanceof HTMLElement) before.focus({ preventScroll: true });
  }
}

/** `icon` puts a picture of what it does before its words. `hint` says what to do when the browser does not let it copy. */
export function Copy({ value, label, done, failed, hint, className, icon }: {
  value: string | null; label: string; done: string; failed: string; hint?: string; className: string; icon?: boolean;
}) {
  // What happened belongs to the text it happened to. For another one the button starts anew.
  const [last, setLast] = useState<{ text: string; ok: boolean } | null>(null);
  async function copy() {
    const text = value ?? location.href;
    setLast(null);
    let ok = true;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      ok = copyOldWay(text);
    }
    setLast({ text, ok });
  }
  const now = last && (value === null || last.text === value) ? last : null;
  return (
    <>
      <button type="button" className={`btn ${className}`} onClick={copy} aria-live="polite">
        {icon && <Icon name={now ? (now.ok ? "check" : "info") : "copy"} size={18} />}{now ? (now.ok ? done : failed) : label}
      </button>
      {hint && now && !now.ok && <span className="copy-hint" role="status">{hint}</span>}
    </>
  );
}
