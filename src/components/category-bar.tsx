"use client";
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { FreshLink } from "./fresh-link";
import { Icon, sectionIcon } from "./icons";
import { onFresh } from "./search";
import { useAwake } from "./use-awake";

/** With `href` a section opens in the catalogue. Without it, it is chosen where it is. */
type Section = { id: string; name: string; href?: string };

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

function Choice({ section: { id, name, href }, on, onChoose, onSeen }: { section: Section; on: boolean; onChoose: (id: string) => void; onSeen?: (item: HTMLElement) => void }) {
  const ready = useAwake();
  const inside = <><Icon name={sectionIcon(id)} size={22} /><span>{name}</span></>;
  const shared = { "data-on": on || undefined, onFocus: (e: { currentTarget: HTMLElement }) => onSeen?.(e.currentTarget) };
  if (href) return <FreshLink href={href} {...shared}>{inside}</FreshLink>;
  return <button type="button" disabled={!ready} aria-pressed={on} onClick={() => onChoose(id)} {...shared}>{inside}</button>;
}

/**
 * The sections in one row that scrolls sideways when they do not all fit. The chosen one is brought into
 * view, a soft edge shows there is more, and wider screens get a button at each end. On a phone one button opens them all at once.
 */
export function CategoryBar({ sections, chosen, onChoose, labels }: {
  sections: Section[]; chosen: string | null; onChoose: (id: string) => void; labels: { group: string; back: string; more: string; all: string };
}) {
  const ready = useAwake();
  const row = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const panel = useId();
  const [edge, setEdge] = useState<{ back: boolean; more: boolean }>(); // not known before the row is measured
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const check = () => {
      const past = Math.abs(el.scrollLeft); // negative in right-to-left pages
      const back = past > 2;
      const more = el.scrollWidth - el.clientWidth - past > 2;
      setEdge((e) => (e?.back === back && e.more === more ? e : { back, more }));
    };
    // Also tells us once at the start, and again when the fonts change the buttons' widths.
    const sizes = new ResizeObserver(check);
    [el, ...el.children].forEach((child) => sizes.observe(child));
    el.addEventListener("scroll", check, { passive: true });
    return () => { sizes.disconnect(); el.removeEventListener("scroll", check); };
  }, [sections.length]);

  useEffect(() => {
    const item = row.current?.querySelector('[data-on]');
    if (row.current && item) reveal(row.current, item);
  }, [chosen]);

  /** `on` moves towards the end of the list, which is leftwards in Arabic. */
  function step(on: boolean) {
    const el = row.current;
    if (!el) return;
    const rtl = getComputedStyle(el).direction === "rtl";
    el.scrollBy({ left: (on === rtl ? -0.7 : 0.7) * el.clientWidth, behavior: glide() });
  }
  const scrolls = edge && (edge.back || edge.more);

  useLayoutEffect(() => () => setOpen(false), []); // a page kept in the background comes back closed
  useEffect(() => onFresh(() => setOpen(false)), []);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!bar.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  function keys(e: KeyboardEvent) {
    if (e.key !== "Escape" || !open) return;
    setOpen(false);
    opener.current?.focus();
  }

  function choose(id: string) {
    if (open) opener.current?.focus({ preventScroll: true }); // the button that was pressed goes away with the panel
    setOpen(false);
    onChoose(id);
  }
  // Only for the keyboard: moving the row under a pointer that is still down would lose its click.
  const seen = (item: HTMLElement) => { if (row.current && item.matches(":focus-visible")) reveal(row.current, item); };

  return (
    <div ref={bar} className="w tabs-bar" onKeyDown={keys}>
      {scrolls && (
        <button type="button" className="tabs-step back" aria-label={labels.back} aria-disabled={!edge.back} onClick={() => edge.back && step(false)}>
          <Icon name="chevron" size={20} />
        </button>
      )}
      <div ref={row} className="tabs" role="group" aria-label={labels.group} data-back={edge?.back || undefined} data-more={edge?.more || undefined}>
        {sections.map((s) => <Choice key={s.id} section={s} on={chosen === s.id} onChoose={choose} onSeen={seen} />)}
      </div>
      {scrolls && (
        <button type="button" className="tabs-step more" aria-label={labels.more} aria-disabled={!edge.more} onClick={() => edge.more && step(true)}>
          <Icon name="chevron" size={20} />
        </button>
      )}
      {(!edge || scrolls) && (
        <button ref={opener} type="button" disabled={!ready} className="tabs-all" aria-label={labels.all} aria-expanded={open} aria-controls={panel} onClick={() => setOpen(!open)}>
          <Icon name={open ? "x" : "chevron"} size={20} />
        </button>
      )}
      <div id={panel} className="tabs-panel" role="group" aria-label={labels.all} hidden={!open}>
        {open && sections.map((s) => <Choice key={s.id} section={s} on={chosen === s.id} onChoose={choose} />)}
      </div>
    </div>
  );
}
