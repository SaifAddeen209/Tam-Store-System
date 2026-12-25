"use client";
import { useState, type KeyboardEvent, type PointerEvent } from "react";

export type Column = { label: string; tick: string; orders: number; sar: number };
const measures = {
  sar: { name: "المبيعات", text: (n: number) => `${n.toLocaleString("en-US", { maximumFractionDigits: 0 })} ر.س` },
  orders: { name: "الاشتراكات", text: (n: number) => n.toLocaleString("en-US") },
} as const;

/** A round number for the top line, so that its half is round too. */
function ceiling(max: number) {
  const unit = 10 ** Math.floor(Math.log10(Math.max(max, 1)));
  const top = [1, 2, 4, 6, 8, 10].find((x) => x * unit >= max)! * unit;
  return Math.max(top, 2);
}
const short = (n: number) => (n >= 10_000 ? `${n / 1000} ألف` : n.toLocaleString("en-US"));

/** Sales over time. The oldest column is on the right, the way the page reads. */
export function SalesChart({ title, points }: { title: string; points: Column[] }) {
  const [by, setBy] = useState<keyof typeof measures>("sar");
  const [at, setAt] = useState<number | null>(null);
  const m = measures[by];
  const top = ceiling(Math.max(...points.map((p) => p[by])));
  const total = points.reduce((n, p) => n + p[by], 0);
  const shown = at === null ? null : points[at];
  const every = Math.ceil(points.length / 7);

  function point(e: PointerEvent<HTMLElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const part = (box.right - e.clientX) / box.width;
    setAt(Math.min(points.length - 1, Math.max(0, Math.floor(part * points.length))));
  }
  function key(e: KeyboardEvent) {
    const move = { ArrowLeft: 1, ArrowRight: -1 }[e.key];
    if (e.key === "Escape") setAt(null);
    if (!move) return;
    e.preventDefault();
    setAt((x) => (x === null ? points.length - 1 : Math.min(points.length - 1, Math.max(0, x + move))));
  }

  return (
    <section className="box chart">
      <div className="chart-head">
        <div>
          <h2>{title}</h2>
          <p className="read" aria-live="polite"><strong>{m.text(shown ? shown[by] : total)}</strong><span className="mute">{shown ? shown.label : "المجموع"}</span></p>
        </div>
        <div className="pills" role="group" aria-label="ما يعرضه الرسم">
          {(Object.keys(measures) as (keyof typeof measures)[]).map((k) => <button key={k} type="button" aria-pressed={k === by} onClick={() => setBy(k)}>{measures[k].name}</button>)}
        </div>
      </div>
      <div
        className={at === null ? "plot" : "plot on"} tabIndex={0} role="group" aria-label={`${title}، ${m.name}. تنقّل بالسهمين يمينًا ويسارًا.`}
        onPointerMove={point} onPointerDown={point} onPointerLeave={() => setAt(null)} onKeyDown={key} onBlur={() => setAt(null)}
      >
        {[1, 0.5, 0].map((part) => <div key={part} className="grid" aria-hidden="true" style={{ top: `${(1 - part) * 100}%` }}><span>{short(top * part)}</span></div>)}
        <ol aria-hidden="true">
          {points.map((p, i) => (
            <li key={i} className={i === at ? "at" : undefined}>
              <i style={{ height: p[by] ? `max(2px, ${(p[by] / top) * 100}%)` : 0 }} />
              {i % every === 0 && <span className={(i / every) % 2 ? "tick odd" : "tick"}>{p.tick}</span>}
            </li>
          ))}
        </ol>
      </div>
      <details>
        <summary>الأرقام في جدول</summary>
        <div className="scroll">
          <table className="t">
            <thead><tr><th scope="col">الوقت</th><th scope="col">الاشتراكات</th><th scope="col">المبيعات</th></tr></thead>
            <tbody>{points.map((p, i) => <tr key={i}><th scope="row">{p.label}</th><td>{p.orders}</td><td>{measures.sar.text(p.sar)}</td></tr>)}</tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
