"use client";
import { useState, useTransition } from "react";
import { readAccount } from "@/app/admin/actions";
import type { Secret } from "@/lib/secrets";
import { Copy } from "../copy";

/** The password leaves the server only when someone asks for it, and that is written to the log. */
export function ShowAccount({ id }: { id: number }) {
  const [secret, setSecret] = useState<Secret | null>(null);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  if (!secret) {
    return (
      <div>
        <button type="button" className="btn line" disabled={busy} onClick={() => start(async () => {
          const r = await readAccount(id);
          if ("secret" in r) setSecret(r.secret);
          else setError(r.error);
        })}>إظهار بيانات الدخول</button>
        {error && <p role="alert" className="note r">{error}</p>}
      </div>
    );
  }
  return (
    <div className="stack-s">
      <dl>
        <div className="kv"><dt className="mute">البريد</dt><dd><bdi dir="ltr">{secret.login}</bdi></dd></div>
        <div className="kv"><dt className="mute">كلمة المرور</dt><dd><bdi dir="ltr">{secret.password}</bdi></dd></div>
        {secret.note && <div className="kv"><dt className="mute">ملاحظة</dt><dd>{secret.note}</dd></div>}
      </dl>
      <div className="acts">
        <Copy className="line" value={secret.password} label="نسخ كلمة المرور" done="تم النسخ" failed="تعذّر النسخ" />
        <button type="button" className="btn line" onClick={() => setSecret(null)}>إخفاء</button>
      </div>
    </div>
  );
}
