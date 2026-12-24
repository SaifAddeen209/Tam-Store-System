"use client";
import { useActionState } from "react";
import { join, signIn } from "@/app/admin/actions";

export function SignInForm() {
  const [state, action, busy] = useActionState(signIn, {});
  return (
    <form action={action} className="stack-s">
      <div><label className="lab" htmlFor="email">البريد</label><input className="f" id="email" name="email" type="email" dir="ltr" autoComplete="username" required /></div>
      <div><label className="lab" htmlFor="password">كلمة المرور</label><input className="f" id="password" name="password" type="password" dir="ltr" autoComplete="current-password" required /></div>
      {state.error && <p role="alert" className="note r">{state.error}</p>}
      <button className="btn gold wide" disabled={busy}>{busy ? "لحظة" : "دخول"}</button>
    </form>
  );
}

export function JoinForm({ token, email }: { token: string; email: string }) {
  const [state, action, busy] = useActionState(join, {});
  return (
    <form action={action} className="stack-s">
      <input type="hidden" name="token" value={token} />
      <div><label className="lab" htmlFor="email">البريد</label><input className="f" id="email" type="email" dir="ltr" value={email} readOnly autoComplete="username" /></div>
      <div>
        <label className="lab" htmlFor="password">كلمة المرور، 10 خانات أو أكثر</label>
        <input className="f" id="password" name="password" type="password" dir="ltr" minLength={10} autoComplete="new-password" required />
      </div>
      <div><label className="lab" htmlFor="again">كلمة المرور مرة أخرى</label><input className="f" id="again" name="again" type="password" dir="ltr" minLength={10} autoComplete="new-password" required /></div>
      {state.error && <p role="alert" className="note r">{state.error}</p>}
      <button className="btn gold wide" disabled={busy}>{busy ? "لحظة" : "حفظ والدخول"}</button>
    </form>
  );
}
