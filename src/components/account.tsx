"use client";
import { useState, useTransition } from "react";
import { showAccount } from "@/app/actions";
import { dict, type Lang } from "@/lib/i18n";
import { Copy } from "./copy";

/** The customer's sign-in details. They are fetched only when asked for. */
export function Account({ lang, token }: { lang: Lang; token: string }) {
  const t = dict[lang];
  const [account, setAccount] = useState<Awaited<ReturnType<typeof showAccount>>>(null);
  const [failed, setFailed] = useState(false);
  const [busy, start] = useTransition();
  const show = () => start(async () => {
    const a = await showAccount(token).catch(() => null);
    setAccount(a);
    setFailed(!a);
  });
  const rows = account ? [[t.login, account.login], [t.password, account.password], [t.yourSeat, account.seat], [t.accountNote, account.note]].filter(([, v]) => v) : [];
  return (
    <div style={{ marginBlock: "12px 14px" }}>
      {rows.map(([name, value]) => (
        <div key={name} style={{ paddingBlock: 12, borderBottom: "1px solid #dad9d3" }}>
          <span className="mute small">{name}</span>
          <strong style={{ display: "block", fontSize: 19, overflowWrap: "anywhere" }}><bdi>{value}</bdi></strong>
        </div>
      ))}
      {failed && <p className="error" role="alert">{t.accountGone}</p>}
      {account ? (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 18 }}>
          <Copy className="ink" value={rows.map(([n, v]) => `${n}: ${v}`).join("\n")} label={t.copyAll} done={t.copied} failed={t.copyFailed} />
          <button type="button" className="btn ink-line" onClick={() => setAccount(null)}>{t.hide}</button>
        </div>
      ) : <button type="button" className="btn ink wide" onClick={show} disabled={busy}>{busy ? t.working : t.show}</button>}
    </div>
  );
}
