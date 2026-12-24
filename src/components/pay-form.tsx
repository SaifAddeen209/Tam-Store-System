"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { dropOrder } from "@/app/actions";
import { dict, type Lang } from "@/lib/i18n";
import type { OrderError } from "@/lib/orders";
import { cleanEmail, cleanPhone, cleanTx, okEmail, okPhone, okTx } from "@/lib/validate";
import { AppIcon } from "./app-icon";
import { Copy } from "./copy";
import { useRegion } from "./region";

/** Shrinks a photo on the phone, so slow connections send little. */
async function shrink(file: File): Promise<Blob> {
  if (file.size < 400_000) return file;
  try {
    const picture = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, 1800 / Math.max(picture.width, picture.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(picture.width * scale);
    canvas.height = Math.round(picture.height * scale);
    canvas.getContext("2d")!.drawImage(picture, 0, 0, canvas.width, canvas.height);
    picture.close();
    const small = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.82));
    return small && small.size < file.size ? small : file;
  } catch {
    return file; // the server decides whether it can open it
  }
}

export type PayRegion = { id: string; name: string; due: string };
export type PayWallet = { id: number; name: string; number: string; holder: string | null; regions: string[] };
type Errors = Partial<Record<"file" | "tx" | "phone" | "email", OrderError>>;

export function PayForm({ lang, token, regions, wallets, fixedRegion, summary, needEmail, phone: savedPhone, email: savedEmail, canCancel, canEdit }: {
  lang: Lang; token: string; regions: PayRegion[]; wallets: PayWallet[]; fixedRegion: string | null;
  summary: { id: string; product: string; delivery: string; duration: string }; needEmail: boolean; phone: string; email: string; canCancel: boolean; canEdit: boolean;
}) {
  const t = dict[lang];
  const router = useRouter();
  const remembered = useRegion(regions);
  const [regionId, setRegionId] = useState(fixedRegion);
  const region = regions.find((r) => r.id === regionId) ?? remembered ?? regions[0];
  const mine = wallets.filter((w) => w.regions.includes(region.id));
  const [walletId, setWalletId] = useState<number | null>(null);
  const wallet = mine.find((w) => w.id === walletId) ?? mine[0];
  const [file, setFile] = useState<File | null>(null);
  const [tx, setTx] = useState("");
  const [phone, setPhone] = useState(savedPhone);
  const [email, setEmail] = useState(savedEmail);
  const [consent, setConsent] = useState(false);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<OrderError | "network" | null>(null);
  const form = useRef<HTMLDivElement>(null);

  const errors: Errors = {};
  if (!file) errors.file = "file";
  if (!okTx(cleanTx(tx))) errors.tx = "tx";
  if (needEmail && !okEmail(cleanEmail(email))) errors.email = "email";
  if (!okPhone(cleanPhone(phone))) errors.phone = "phone";
  const left = Object.keys(errors).length;
  const show = (k: keyof Errors) => (tried && errors[k] ? <p className="error" id={`${k}-error`}>{t.errors[errors[k]]}</p> : null);
  const mark = (k: keyof Errors) => (tried && errors[k] ? { "aria-invalid": true, "aria-describedby": `${k}-error` } : {});

  async function send() {
    setTried(true);
    setProblem(null);
    if (left || !file) {
      const first = (["file", "tx", "email", "phone"] as const).find((k) => errors[k]);
      form.current?.querySelector<HTMLElement>(`#${first}`)?.focus();
      return;
    }
    setBusy(true);
    try {
      const data = new FormData();
      data.set("file", await shrink(file), "receipt");
      data.set("region", region.id);
      data.set("wallet", String(wallet.id));
      data.set("tx", tx);
      data.set("phone", phone);
      data.set("email", needEmail ? email : "");
      data.set("consent", consent ? "1" : "0");
      const res = await fetch(`/api/orders/${token}/receipt`, { method: "POST", body: data });
      if (res.ok) {
        router.replace(`/${lang}/order/${token}`);
        router.refresh();
        window.scrollTo(0, 0);
        return; // stays busy until the next page replaces this one
      }
      const body = (await res.json().catch(() => null)) as { error?: OrderError } | null;
      setProblem(body?.error ?? "network");
    } catch {
      setProblem("network");
    }
    setBusy(false);
  }

  return (
    <main className="w page split">
      <div className="stack" ref={form}>
        <div>
          <h1 className="title">{t.payTitle}</h1>
          <p className="mute" style={{ marginTop: 6 }}>{t.payText}</p>
        </div>
        <section>
          <h2><label htmlFor="pay-region">{t.step1}</label></h2>
          <select className="field" id="pay-region" style={{ marginTop: 14 }} value={region.id} disabled={regions.length === 1}
            onChange={(e) => setRegionId(e.target.value)}>
            {regions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </section>
        <fieldset className="plain">
          <legend><h2>{t.step2}</h2></legend>
          {wallet ? (
            <>
              <div className="options">
                {mine.map((w) => (
                  <label key={w.id} className="pick">
                    <input type="radio" name="wallet" checked={w.id === wallet.id} onChange={() => setWalletId(w.id)} />
                    <span className="dot" aria-hidden="true" />
                    <span className="grow"><strong>{w.name}</strong>{w.holder && <span className="mute small">{w.holder}</span>}</span>
                  </label>
                ))}
              </div>
              <div className="pay-to">
                <div>
                  <span style={{ fontWeight: 600 }}>{t.transfer} <strong style={{ whiteSpace: "nowrap" }}>{region.due}</strong> {t.to}</span>
                  <bdi className="number display">{wallet.number}</bdi>
                </div>
                <Copy className="ink" value={wallet.number} label={t.copyNumber} done={t.copied} />
              </div>
            </>
          ) : <p className="notice" style={{ marginTop: 14 }}>{t.noWallets}</p>}
        </fieldset>
        <section>
          <h2>{t.step3}</h2>
          <label className="pick file" style={{ marginTop: 14 }}>
            <svg aria-hidden="true" width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V5M7 10l5-5 5 5M5 20h14" /></svg>
            <span className="grow">
              <strong>{file ? file.name : t.chooseFile}</strong>
              <span className="mute small">{file ? t.changeFile : t.fileHint}</span>
            </span>
            <input id="file" type="file" accept="image/*" {...mark("file")} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </label>
          {show("file")}
          <div className="fields">
            <div>
              <label className="label" htmlFor="tx">{t.txNumber}</label>
              <input className="field" id="tx" dir="ltr" autoComplete="off" autoCapitalize="characters" maxLength={40} value={tx} {...mark("tx")} onChange={(e) => setTx(e.target.value)} />
              {show("tx")}
            </div>
            {needEmail && (
              <div>
                <label className="label" htmlFor="email">{t.yourEmail}</label>
                <input className="field" id="email" type="email" dir="ltr" autoComplete="email" maxLength={254} value={email} {...mark("email")} onChange={(e) => setEmail(e.target.value)} />
                {show("email")}
              </div>
            )}
            <div>
              <label className="label" htmlFor="phone">{t.phone}</label>
              <input className="field" id="phone" type="tel" dir="ltr" autoComplete="tel" placeholder="+967" maxLength={24} value={phone} {...mark("phone")} onChange={(e) => setPhone(e.target.value)} />
              {show("phone")}
            </div>
          </div>
          <label className="check"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /><span>{t.consent}</span></label>
        </section>
      </div>
      <aside className="paper stick">
        <h2>{t.yourOrder}</h2>
        <dl style={{ marginTop: 10 }}>
          <div className="kv"><dt className="mute">{t.plan}</dt><dd className="with"><AppIcon id={summary.id} name={summary.product} size={28} /><bdi>{summary.product}</bdi></dd></div>
          <div className="kv"><dt className="mute">{t.delivery}</dt><dd>{summary.delivery}</dd></div>
          <div className="kv"><dt className="mute">{t.duration}</dt><dd>{summary.duration}</dd></div>
        </dl>
        <div className="cut" aria-hidden="true" />
        <div className="kv sum"><span>{t.amount}</span><strong className="display">{region.due}</strong></div>
        {canCancel && <p className="mute small">{t.priceHeld}</p>}
        <button type="button" className="btn ink wide" style={{ marginTop: 16 }} onClick={send} disabled={busy || !wallet}>{busy ? t.sending : t.send}</button>
        <div role="alert">
          {tried && left > 0 && <p className="error">{t.left(left)}</p>}
          {problem && <p className="error">{t.errors[problem]}</p>}
        </div>
        {canCancel && (
          <form action={dropOrder} style={{ display: "grid", gap: 10, marginTop: 10 }}>
            <input type="hidden" name="lang" value={lang} />
            <input type="hidden" name="token" value={token} />
            {canEdit && <button className="btn ink-line" name="next" value="product" disabled={busy}>{t.edit}</button>}
            <button className="btn ink-line" name="next" value="order" disabled={busy}>{t.cancel}</button>
          </form>
        )}
      </aside>
    </main>
  );
}
