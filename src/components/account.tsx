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
    <div className="post-access" aria-busy={busy}>
      {rows.map(([name, value]) => (
        <div key={name} className="post-field">
          <span className="mute small">{name}</span>
          <strong><bdi>{value}</bdi></strong>
        </div>
      ))}
      {failed && <p className="error" role="alert">{t.accountGone}</p>}
      {account ? (
        <div className="post-controls">
          <Copy className="go-on" icon value={rows.map(([n, v]) => `${n}: ${v}`).join("\n")} label={t.copyAll} done={t.copied} failed={t.copyFailed} />
          <button type="button" className="btn line" aria-expanded={true} onClick={() => setAccount(null)}>{t.hide}</button>
        </div>
      ) : <button type="button" className="btn gold wide" aria-expanded={false} onClick={show} disabled={busy}>{busy ? t.working : t.show}</button>}
    </div>
  );
}
