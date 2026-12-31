"use client";
import { createContext, useContext, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { undo } from "@/app/admin/actions";
import type { Result } from "@/lib/admin/result";
import { Copy } from "../copy";

type Done = Extract<Result, { ok: string }>;
const Toast = createContext<(r: Done) => void>(() => {});
const UNDO_FOR = 60_000; // customers hear of a decision after this long

/** Keeps the last result on screen after the form that made it is gone. */
export function Toaster({ children }: { children: ReactNode }) {
  const [done, setDone] = useState<Done | null>(null);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const show = (r: Done) => { setError(""); setDone(r); };
  useEffect(() => {
    if (!done || done.link) return; // a link stays until it is used or closed
    const timer = setTimeout(() => setDone(null), done.undo ? UNDO_FOR : 8000);
    return () => clearTimeout(timer);
  }, [done]);
  const back = () => start(async () => {
    const data = new FormData();
    data.set("kind", done!.undo!.kind);
    data.set("id", done!.undo!.id);
    const r = await undo(data);
    if ("ok" in r) show(r);
    else setError("error" in r ? r.error : r.warn);
  });
  return (
    <Toast value={show}>
      {children}
      <div role="status" className={done ? "toast" : undefined}>
        {done && (
          <>
            <span>{error || done.ok}</span>
            <span className="acts">
              {done.link && (done.link.label === "copy"
                ? <Copy className="gold" value={done.link.href} label="نسخ الرابط" done="تم النسخ" failed="تعذّر النسخ" />
                : <a className="btn gold" href={done.link.href} target="_blank" rel="noreferrer">{done.link.label}</a>)}
              {done.undo && !error && <button type="button" className="btn gold" onClick={back} disabled={busy}>تراجع</button>}
              <button type="button" className="btn ink" onClick={() => setDone(null)}>إغلاق</button>
            </span>
          </>
        )}
      </div>
    </Toast>
  );
}

/** A form that runs one admin action. It keeps what was typed when the action refuses. */
export function Act({ action, children, label, kind = "line", busyLabel = "لحظة", clear = false, className }: {
  action: (form: FormData) => Promise<Result>; children?: ReactNode; label: string; kind?: string; busyLabel?: string; clear?: boolean; className?: string;
}) {
  const toast = useContext(Toast);
  const form = useRef<HTMLFormElement>(null);
  const [busy, start] = useTransition();
  const [problem, setProblem] = useState<{ text: string; warn: boolean } | null>(null);
  return (
    <form
      ref={form} className={className} onChange={() => problem && setProblem(null)}
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        const data = new FormData(e.currentTarget);
        if (problem?.warn) data.set("confirm", "1");
        start(async () => {
          let r: Result;
          try {
            r = await action(data);
          } catch {
            r = { error: "لم يصل طلبك. تأكد من الإنترنت ثم حاول مرة أخرى." };
          }
          if ("ok" in r) {
            setProblem(null);
            if (clear) form.current?.reset();
            toast(r);
          } else setProblem("warn" in r ? { text: r.warn, warn: true } : { text: r.error, warn: false });
        });
      }}
    >
      {children}
      {problem && <p role="alert" className={problem.warn ? "note y" : "note r"}>{problem.text}</p>}
      <button className={`btn wide ${kind}`} disabled={busy}>{busy ? busyLabel : problem?.warn ? "متابعة رغم ذلك" : label}</button>
    </form>
  );
}
