"use client";
import { THEME_KEY, themeColors } from "@/lib/theme";

export function ThemeButton({ label }: { label: string }) {
  function flip() {
    const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", themeColors[next]));
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {} // the choice then lasts until the page closes
  }
  // Both pictures are here and the styles show one, because the server cannot know the theme.
  return (
    <button type="button" className="theme" onClick={flip} aria-label={label} title={label}>
      <svg className="sun" aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="12" cy="12" r="4.4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4" /></svg>
      <svg className="moon" aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" /></svg>
    </button>
  );
}
