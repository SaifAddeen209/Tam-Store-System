"use client";
import Link from "next/link";
import { useEffect, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import { dict, type Lang } from "@/lib/i18n";
import { Icon } from "./icons";
import { closePending, onItsWay, readPending, setOnItsWay } from "./pending";

/** The page before this one in the browser's history, where the browser tells it. */
function before(): string | null {
  const nav = (window as { navigation?: { currentEntry: { index: number } | null; entries(): { url: string | null }[] } }).navigation;
  const url = nav?.currentEntry && nav.entries()[nav.currentEntry.index - 1]?.url;
  return url ? new URL(url).pathname + new URL(url).search : null;
}

/** Back to a page, as it was left when the customer came from it: its place, its choices and what was typed. */
function step(e: MouseEvent<HTMLAnchorElement>, href: string) {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || before() !== href.split("#")[0]) return;
  e.preventDefault();
  history.back();
}

let press = { x: 0, y: 0, at: -Infinity };
/** The second of two presses in one go was meant for the button that was there, not for the one that took its place. */
export function onePress(e: MouseEvent) {
  if (e.detail === 0 || !(e.target as Element).closest("button, a")) return; // the keyboard, or a choice
  const { x, y, at } = press;
  press = { x: e.clientX, y: e.clientY, at: e.timeStamp };
  // The browser counts the presses of a mouse. Those of a finger are told by their time and place.
  const mouse = (e.nativeEvent as PointerEvent).pointerType === "mouse";
  if (mouse ? e.detail === 1 : e.timeStamp - at > 350 || Math.hypot(e.clientX - x, e.clientY - y) > 24) return;
  e.preventDefault();
  e.stopPropagation();
}

export type Back = { label: string } & ({ href: string } | { go: () => void; disabled: boolean });

/** The line over each step: the way back, which only ever moves, and how far the customer has come. */
export function JourneyTop({ lang, at, back, help }: { lang: Lang; at: 1 | 2 | 3; back: Back; help: ReactNode }) {
  const t = dict[lang];
  const words = <><Icon name="arrow" />{back.label}</>;
  return (
    <div className="trip-top">
      {"href" in back
        ? <Link className="trip-back" href={back.href} onClick={(e) => step(e, back.href)}>{words}</Link>
        : <button type="button" className="trip-back" onClick={back.go} disabled={back.disabled}>{words}</button>}
      {help}
      <ol className="trip-steps" aria-label={t.trip.progress}>
        {t.trip.steps.map((name, i) => (
          <li key={name} aria-current={i + 1 === at ? "step" : undefined} data-done={i + 1 < at || undefined}>
            <b>{i + 1 < at ? <><Icon name="check" size={16} /><span className="sr">{t.stepDone}</span></> : i + 1}</b>
            <span>{name}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** For a page that no longer lets this order be paid. `all` is for a device that has no orders, such as after signing out. */
export function Settled({ all = false }: { all?: boolean }) {
  useEffect(() => {
    setOnItsWay(false);
    for (const { token } of readPending()) if (all || location.pathname.endsWith(`/${token}`)) closePending(token);
  }, [all]);
  return null;
}

const never = () => () => {};
/** What shows while an order loads. On the way to pay it looks like the pages on both sides of it. */
export function OrderWait({ children }: { children: ReactNode }) {
  const paying = useSyncExternalStore(never, onItsWay, () => false);
  return <div className={paying ? "home journey" : "contents"}>{children}</div>;
}
