"use client";
import { useState } from "react";

export function Copy({ value, label, done, className }: { value: string | null; label: string; done: string; className: string }) {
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
    <button type="button" className={`btn ${className}`} onClick={copy} aria-live="polite">
      {ok ? done : label}
    </button>
  );
}
