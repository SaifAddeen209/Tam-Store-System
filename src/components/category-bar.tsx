"use client";
import { useEffect, useRef, useState } from "react";
import { Icon, sectionIcon } from "./icons";

type Section = { id: string; name: string };

const glide = (): ScrollBehavior => (matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");

/**
 * Brings a section fully into view by moving the row only, never the page. Works in both directions.
 * It always stops where a section starts, because the row snaps to those places and would drift off any other.
 */
function reveal(row: HTMLElement, item: Element) {
  const { direction, scrollPaddingLeft } = getComputedStyle(row);
  const rtl = direction === "rtl";
  const box = row.getBoundingClientRect();
  const edge = parseFloat(scrollPaddingLeft) || 0;
  const start = (e: Element) => (rtl ? box.right - e.getBoundingClientRect().right : e.getBoundingClientRect().left - box.left);
  const from = start(item);
  const to = from + item.getBoundingClientRect().width;
  if (from >= edge && to <= box.width - edge) return;
  const first = from < edge ? item : ([...row.children].find((e) => to - start(e) <= box.width - 2 * edge) ?? item);
  row.scrollBy({ left: (start(first) - edge) * (rtl ? -1 : 1), behavior: glide() });
}

/**
 * The sections in one row that scrolls sideways when they do not all fit. The chosen one is brought into
 * view, a soft edge shows there is more, and wider screens get a button at each end.
 */
export function CategoryBar({ sections, chosen, onChoose, labels }: {
  sections: Section[]; chosen: string | null; onChoose: (id: string) => void; labels: { group: string; back: string; more: string };
}) {
  const row = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ back: false, more: false });

  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const check = () => {
      const past = Math.abs(el.scrollLeft); // negative in right-to-left pages
      const back = past > 2;
      const more = el.scrollWidth - el.clientWidth - past > 2;
      setEdge((e) => (e.back === back && e.more === more ? e : { back, more }));
    };
    // Also tells us once at the start, and again when the fonts change the buttons' widths.
    const sizes = new ResizeObserver(check);
    [el, ...el.children].forEach((child) => sizes.observe(child));
    el.addEventListener("scroll", check, { passive: true });
    return () => { sizes.disconnect(); el.removeEventListener("scroll", check); };
  }, [sections.length]);

  useEffect(() => {
    const item = row.current?.querySelector('[aria-pressed="true"]');
    if (row.current && item) reveal(row.current, item);
  }, [chosen]);

  /** `on` moves towards the end of the list, which is leftwards in Arabic. */
  function step(on: boolean) {
    const el = row.current;
    if (!el) return;
    const rtl = getComputedStyle(el).direction === "rtl";
    el.scrollBy({ left: (on === rtl ? -0.7 : 0.7) * el.clientWidth, behavior: glide() });
  }
  const scrolls = edge.back || edge.more;

  return (
    <div className="w tabs-bar">
      {scrolls && (
        <button type="button" className="tabs-step back" aria-label={labels.back} aria-disabled={!edge.back} onClick={() => edge.back && step(false)}>
          <Icon name="chevron" size={20} />
        </button>
      )}
      <div ref={row} className="tabs" role="group" aria-label={labels.group} data-back={edge.back || undefined} data-more={edge.more || undefined}>
        {sections.map((s) => (
          <button
            key={s.id} type="button" aria-pressed={chosen === s.id} onClick={() => onChoose(s.id)}
            // Only for the keyboard: moving the row under a pointer that is still down would lose its click.
            onFocus={(e) => e.currentTarget.matches(":focus-visible") && reveal(row.current!, e.currentTarget)}
          >
            <Icon name={sectionIcon(s.id)} size={22} />
            <span>{s.name}</span>
          </button>
        ))}
      </div>
      {scrolls && (
        <button type="button" className="tabs-step more" aria-label={labels.more} aria-disabled={!edge.more} onClick={() => edge.more && step(true)}>
          <Icon name="chevron" size={20} />
        </button>
      )}
    </div>
  );
}
