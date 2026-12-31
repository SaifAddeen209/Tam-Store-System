"use client";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { storeThemeColors, THEME_KEY, type ThemePref } from "@/lib/theme";
import { Icon, type IconName } from "./icons";

const choices: { id: ThemePref; icon: IconName }[] = [{ id: "light", icon: "sun" }, { id: "dark", icon: "moon" }, { id: "system", icon: "monitor" }];
const listeners = new Set<() => void>();

function read(): ThemePref {
  const v = document.documentElement.dataset.themePref;
  return v === "light" || v === "dark" ? v : "system";
}

function apply(pref: ThemePref) {
  const root = document.documentElement;
  const theme = pref === "system" ? (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark") : pref;
  root.dataset.theme = theme;
  root.dataset.themePref = pref;
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", storeThemeColors[theme]));
  try {
    localStorage.setItem(THEME_KEY, pref);
  } catch {} // the choice then lasts until the page closes
  listeners.forEach((f) => f());
}

/** Light, dark, or whatever the device is set to. The button shows the look in use; the server cannot know it, so the styles pick the picture. */
export function ThemeSwitcher({ labels }: { labels: { title: string } & Record<ThemePref, string> }) {
  const pref = useSyncExternalStore((f) => (listeners.add(f), () => listeners.delete(f)), read, (): ThemePref => "system");
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => () => setOpen(false), []); // a page kept in the background comes back closed
  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  function close() {
    setOpen(false);
    button.current?.focus();
  }
  function keys(e: KeyboardEvent) {
    if (e.key === "Escape") return close();
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const items = [...box.current!.querySelectorAll<HTMLElement>('[role="menuitemradio"]')];
    items[(items.indexOf(document.activeElement as HTMLElement) + step + items.length) % items.length]?.focus();
  }

  return (
    <div className="theme-switch" ref={box} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <button ref={button} type="button" className="icon-btn" aria-haspopup="menu" aria-expanded={open} aria-label={labels.title} title={labels.title} onClick={() => setOpen((o) => !o)}>
        <span className="when-light"><Icon name="sun" size={21} /></span>
        <span className="when-dark"><Icon name="moon" size={21} /></span>
      </button>
      {open && (
        <div className="theme-menu" role="menu" aria-label={labels.title} onKeyDown={keys}>
          {choices.map((c) => (
            <button key={c.id} type="button" role="menuitemradio" aria-checked={pref === c.id} tabIndex={-1} onClick={() => { apply(c.id); close(); }}>
              <Icon name={c.icon} size={18} />
              <span>{labels[c.id]}</span>
              <Icon name="check" size={16} className="tick" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
