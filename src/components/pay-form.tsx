"use client";
import { useAwake } from "./use-awake";
import Image from "next/image";
import { unstable_rethrow, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { dropOrder } from "@/app/actions";
import { dict, type Lang } from "@/lib/i18n";
import type { OrderError } from "@/lib/orders";
import { cleanEmail, cleanPhone, cleanTx, okEmail, okPhone, okTx } from "@/lib/validate";
import { AppIcon } from "./app-icon";
import { Copy } from "./copy";
import { GoldLines } from "./gold-lines";
import { Icon } from "./icons";
import { JourneyTop, onePress } from "./journey";
import { closePending, isClosed, notePending, setOnItsWay, type Pending } from "./pending";
import { useRegion } from "./region";
import { Flag } from "./region-select";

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
type Errors = Partial<Record<"file" | "tx" | "phone" | "email" | "sure", OrderError>>;

/** How a mobile number looks where the customer pays from. Only an example: any country's number is accepted. */
const phoneExample: Record<string, string> = {
  san: "+967 7XX XXX XXX", ade: "+967 7XX XXX XXX", sar: "+966 5X XXX XXXX", aed: "+971 5X XXX XXXX", kwd: "+965 XXXX XXXX", qar: "+974 XXXX XXXX", bhd: "+973 XXXX XXXX", omr: "+968 XXXX XXXX",
};

const never = () => () => {};
/** The second step has a place of its own in the browser's history, so "back" returns to the first. */
const inReceipt = () => (history.state as { receipt?: boolean } | null)?.receipt === true;

/**
 * Two steps on one page: transfer the amount, then attach the receipt. Only "send" at the end sends anything.
 * `back` is the page before the first of them, and `pending` is what the order was for while it is new and unpaid.
 */
export function PayForm({ lang, token, regions, wallets, fixedRegion, summary, needEmail, phone: savedPhone, email: savedEmail, canCancel, canEdit, back, pending, help, support, follow, planEmail }: {
  lang: Lang; token: string; regions: PayRegion[]; wallets: PayWallet[]; fixedRegion: string | null;
  summary: { id: string; product: string; type: string; duration: string }; needEmail: boolean; phone: string; email: string; canCancel: boolean; canEdit: boolean;
  back: { href: string; label: string }; pending: Omit<Pending, "token"> | null; help: ReactNode; support: ReactNode;
  /** What a renewal or a paid replacement does to the plan the customer has. */
  follow: { kind: string; lines: string[] } | null;
  /** The email a renewal goes on with, unless the customer confirms another. */
  planEmail: string | null;
}) {
  const t = dict[lang];
  const router = useRouter();
  const awake = useAwake();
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
  const [sure, setSure] = useState(""); // the changed email that was confirmed, so that a later change asks again
  const [consent, setConsent] = useState(false);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dropping, setDropping] = useState(false);
  const [problem, setProblem] = useState<OrderError | "network" | "drop" | null>(null);
  const [step, setStep] = useState<1 | 2>(1);
  const [agreed, setAgreed] = useState<string | null>(null);
  const [removed, setRemoved] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const sending = useRef(false);

  // This order can be returned to from its product's page for as long as it is unpaid.
  const { key, product, delivery, months } = pending ?? {};
  useEffect(() => {
    setOnItsWay(false);
    if (!key || !product || !delivery || !months) return;
    if (isClosed(token)) router.refresh(); // the browser's "back" brought up the page as it was before that
    else notePending({ token, key, product, delivery, months });
  }, [router, token, key, product, delivery, months]);
  const over = useSyncExternalStore(never, () => isClosed(token), () => false) && pending !== null;

  // Everything the transfer depends on. The receipt belongs to the one the customer went on with, and to no other.
  const target = wallet ? JSON.stringify([region.id, region.due, wallet.id, wallet.name, wallet.number, wallet.holder]) : null;
  const at = step === 2 && target !== null && target === agreed ? 2 : 1;
  const changed = step === 2 && at === 1;

  // A country or wallet can be marked before the page wakes up. What is marked is what counts.
  useEffect(() => {
    const from = panel.current?.querySelector<HTMLSelectElement>("#pay-region")?.selectedOptions[0];
    const to = panel.current?.querySelector<HTMLInputElement>("input[name=wallet]:checked");
    if (from && !from.defaultSelected) setRegionId(from.value);
    if (to && !to.defaultChecked) setWalletId(Number(to.value));
  }, []);

  useEffect(() => {
    const onBack = () => {
      setStep(inReceipt() ? 2 : 1);
      setProblem((p) => (sending.current || p === "wallet" ? p : null));
    };
    addEventListener("popstate", onBack);
    return () => removeEventListener("popstate", onBack);
  }, []);

  // A new step starts at its top, and a screen reader is told its name.
  const seen = useRef(at);
  useEffect(() => {
    if (seen.current === at) return;
    seen.current = at;
    panel.current?.querySelector("h1")?.focus({ preventScroll: true });
    const top = () => scrollTo({ top: 0, behavior: "instant" });
    top();
    const again = requestAnimationFrame(top); // a smooth scroll that was still under way moves the page once more
    return () => cancelAnimationFrame(again);
  }, [at]);

  /** A choice stays on this step, also when it is the one the receipt was for. Only the button goes on. */
  function choose(set: () => void) {
    set();
    setStep(1);
    setProblem(null);
  }

  const errors: Errors = {};
  if (!file) errors.file = "file";
  if (!okTx(cleanTx(tx))) errors.tx = "tx";
  if (!okPhone(cleanPhone(phone))) errors.phone = "phone";
  if (needEmail && !okEmail(cleanEmail(email))) errors.email = "email";
  const typed = cleanEmail(email);
  // One sent with an earlier receipt of this order was confirmed then.
  const moves = needEmail && planEmail !== null && okEmail(typed) && typed !== planEmail && (canCancel || typed !== savedEmail);
  if (moves && sure !== typed) errors.sure = "emailChange";
  const left = Object.keys(errors).length;
  const show = (k: keyof Errors) => (tried && errors[k] ? <p className="error" id={`${k}-error`}>{t.errors[errors[k]]}</p> : null);
  const mark = (k: keyof Errors) => (tried && errors[k] ? { "aria-invalid": true, "aria-describedby": `${k}-error` } : {});

  function toReceipt() {
    if (!target) return;
    // A receipt for one transfer is never passed on to another. The customer is told, and attaches the right one.
    if (target !== agreed) {
      if (file || tx) setRemoved(true);
      setFile(null);
      setTx("");
      setTried(false);
    }
    setAgreed(target);
    setProblem(null);
    setStep(2);
    if (!inReceipt()) history.pushState({ receipt: true }, "");
  }

  function toTransfer() {
    if (inReceipt()) return history.back();
    setStep(1);
  }

  async function send() {
    if (sending.current || dropping || at !== 2 || !wallet) return;
    setTried(true);
    setProblem(null);
    if (left || !file) {
      const first = (["file", "tx", "phone", "email", "sure"] as const).find((k) => errors[k]);
      panel.current?.querySelector<HTMLElement>(`#${first}`)?.focus();
      return;
    }
    sending.current = true;
    setBusy(true);
    try {
      const data = new FormData();
      data.set("file", await shrink(file), "receipt");
      data.set("region", region.id);
      data.set("wallet", String(wallet.id));
      data.set("tx", tx);
      data.set("phone", phone);
      data.set("email", needEmail ? email : "");
      data.set("emailSure", moves && sure === typed ? "1" : "0");
      data.set("consent", consent ? "1" : "0");
      const res = await fetch(`/api/orders/${token}/receipt`, { method: "POST", body: data });
      if (res.ok) {
        closePending(token);
        router.replace(`/${lang}/order/${token}`);
        router.refresh();
        window.scrollTo(0, 0);
        return; // stays busy until the next page replaces this one
      }
      const body = (await res.json().catch(() => null)) as { error?: OrderError } | null;
      setProblem(body?.error ?? "network");
      if (body?.error === "wallet") {
        // The wallet was withdrawn meanwhile. The choice is made again, from the wallets there are now.
        toTransfer();
        router.refresh();
      }
    } catch {
      setProblem("network");
    }
    sending.current = false;
    setBusy(false);
  }

  /** The order counts as closed only once the store says so, which it does by sending the customer on. */
  async function dropIt(form: FormData) {
    try {
      await dropOrder(form);
    } catch (e) {
      try {
        unstable_rethrow(e);
      } catch {
        closePending(token);
        throw e;
      }
      setProblem("drop");
      setDropping(false);
    }
  }

  const drop = (next: "product" | "order", className: string, label: ReactNode) => (
    <form className={`${className}-form`} action={dropIt} onSubmit={(e) => { if (dropping) return e.preventDefault(); setDropping(true); setProblem(null); }}>
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="token" value={token} />
      <button className={className} name="next" value={next} disabled={busy || dropping}>{label}</button>
    </form>
  );
  const order = (
    <section className="pay-order" aria-label={t.yourOrder}>
      <AppIcon id={summary.id} name={summary.product} size={42} />
      <p className="pay-what"><strong><bdi>{summary.product}</bdi></strong> {follow && <b className="pay-kind">{follow.kind}</b>} <span><span>{summary.type} <span aria-hidden="true">•</span></span> <span>{summary.duration}</span></span></p>
      <p className="pay-due"><span>{t.due}</span> <strong>{region.due}</strong></p>
      {canCancel && canEdit && drop("product", "pay-edit", <><Icon name="pencil" size={17} /><span>{t.edit}</span></>)}
    </section>
  );

  if (over) return <main className="trip-in wait mute" role="status">{t.loading}</main>;
  return (
    <main className="trip-in pay-page" onClickCapture={onePress}>
      <JourneyTop lang={lang} at={at === 2 ? 3 : 2} back={at === 2 ? { go: toTransfer, label: t.backToTransfer, disabled: busy } : back} help={help} />
      <div className="trip-cols" data-step={at}>
        {at === 1 ? (
          <section className="sheet" key="transfer" ref={panel} aria-label={t.paySteps[0]}>
            <h1 tabIndex={-1}>{t.paySteps[0]}</h1>
            {problem && problem !== "drop" ? <p className="notice" role="alert">{t.errors[problem]}</p> : changed && <p className="pay-note" role="status"><Icon name="info" />{t.transferChanged}</p>}
            {order}
            {follow && <div className="pay-note pay-follow"><Icon name="info" /><p><strong>{follow.lines[0]}</strong> {follow.lines.slice(1).join(" ")}</p></div>}
            <div className="pay-from">
              <h2><label htmlFor="pay-region">{t.chooseCountry}</label></h2>
              <span className="pay-region">
                <Flag region={region.id} />
                <select className="field" id="pay-region" autoComplete="off" value={region.id} disabled={regions.length === 1} onChange={(e) => choose(() => setRegionId(e.target.value))}>
                  {regions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
              </span>
            </div>
            <fieldset className="plain">
              <legend><h2>{t.chooseWallet}</h2></legend>
              {wallet ? (
                <div className="wallets">
                  {mine.map((w) => (
                    <label key={w.id} className="wallet">
                      <input type="radio" name="wallet" autoComplete="off" value={w.id} checked={w.id === wallet.id} onChange={() => choose(() => setWalletId(w.id))} />
                      <span className="wallet-icon"><Icon name="wallet" size={21} /></span>
                      <span className="wallet-name"><strong><bdi>{w.name}</bdi></strong>{w.holder && <span><bdi>{w.holder}</bdi></span>}</span>
                      <span className="chosen" aria-hidden="true">{w.id === wallet.id && <Icon name="check" size={14} />}</span>
                    </label>
                  ))}
                </div>
              ) : <div className="notice" role="status"><p>{t.noWallets}</p>{support}</div>}
            </fieldset>
            <p className="pay-tip"><Icon name="clock" size={19} /><span><strong>{t.thenAttach}</strong>{canCancel && <> <span>{t.deadline}</span></>}</span></p>
          </section>
        ) : (
          <section className="sheet" key="receipt" ref={panel} aria-label={t.paySteps[1]}>
            <h1 tabIndex={-1} aria-describedby={removed ? "receipt-removed" : undefined}>{t.paySteps[1]}</h1>
            {order}
            <div className="pay-fields">
              <h2>{t.receiptInfo}</h2>
              {removed && <p className="pay-note" id="receipt-removed" role="status"><Icon name="info" />{t.receiptRemoved}</p>}
              <div>
                <label className="drop" data-has={file ? "" : undefined}>
                  <span className="drop-icon"><Icon name={file ? "image" : "cloudUpload"} size={25} /></span>
                  <span className="drop-text"><strong>{file ? <bdi>{file.name}</bdi> : t.uploadTitle}</strong> <span className="drop-hint">{t.fileHint}</span></span>
                  <span className="drop-pick">{file ? t.changeFile : t.chooseFile}</span>
                  <Icon name="plus" className="drop-plus" />
                  <input id="file" type="file" accept="image/*" disabled={busy} {...mark("file")} onChange={(e) => { setFile(e.target.files?.[0] ?? null); setRemoved(false); }} />
                </label>
                {show("file")}
              </div>
              <div className="pay-row">
                <div>
                  <label className="label" htmlFor="tx">{t.txNumber}</label>
                  <span className="pay-input"><Icon name="hash" /><input className="field" id="tx" dir="ltr" autoComplete="off" autoCapitalize="characters" placeholder={t.txExample} maxLength={40} value={tx} readOnly={busy} {...mark("tx")} onChange={(e) => setTx(e.target.value)} /></span>
                  {show("tx")}
                </div>
                <div>
                  <label className="label" htmlFor="phone">{t.phone}</label>
                  <span className="pay-input"><Icon name="whatsapp" /><input className="field" id="phone" type="tel" dir="ltr" autoComplete="tel" placeholder={phoneExample[region.id] ?? "+XXX XXX XXX XXX"} maxLength={24} value={phone} readOnly={busy} {...mark("phone")} onChange={(e) => setPhone(e.target.value)} /></span>
                  {show("phone")}
                </div>
                {needEmail && (
                  <div className="pay-email">
                    <label className="label" htmlFor="email">{t.yourEmail}</label>
                    <span className="pay-input"><Icon name="mail" /><input className="field" id="email" type="email" dir="ltr" autoComplete="email" maxLength={254} value={email} readOnly={busy} {...mark("email")} onChange={(e) => setEmail(e.target.value)} /></span>
                    {show("email")}
                    {moves && (
                      <div className="pay-sure">
                        <p>{t.emailWas(planEmail)}</p>
                        <label className="pay-consent"><input id="sure" type="checkbox" checked={sure === typed} disabled={busy} {...mark("sure")} onChange={(e) => setSure(e.target.checked ? typed : "")} /><span>{t.emailSure(typed)}</span></label>
                        {show("sure")}
                      </div>
                    )}
                  </div>
                )}
              </div>
              <label className="pay-consent"><input type="checkbox" checked={consent} disabled={busy} onChange={(e) => setConsent(e.target.checked)} /><span>{t.consent} <span className="mute">({t.optional})</span></span></label>
            </div>
            <p className="pay-tip"><Icon name="info" size={19} /><span>{t.thenReview}</span></p>
          </section>
        )}

        <aside className="side" aria-label={at === 2 ? t.transferData : t.dueNow}>
          <div className={at === 2 || !wallet ? "dark flat" : "dark"}>
            <GoldLines />
            {wallet && (
              <div className="pay-to">
                <p className="pay-sum" aria-live="polite" aria-atomic="true">
                  <span>{at === 2 ? t.transferData : t.dueNow}</span> <strong className="display">{region.due}</strong> <span>{t.toWallet} <bdi>{wallet.name}</bdi></span>
                </p>
                <Image className="wallet-art" src="/pay/wallet.webp" alt="" width={280} height={295} unoptimized loading="eager" />
                <dl className="facts">
                  <div className="fact-region"><dt>{t.region}</dt><dd>{region.name}</dd></div>
                  {wallet.holder && <div><dt>{t.holder}</dt><dd><bdi>{wallet.holder}</bdi></dd></div>}
                </dl>
                <div className="pay-number">
                  <p><span>{t.walletNumber}<span className="pay-number-of"> <span aria-hidden="true">•</span> <bdi>{wallet.name}</bdi></span></span> <bdi className="number" dir="ltr">{wallet.number}</bdi></p>
                  <Copy className="gold copy" value={wallet.number} label={t.copyNumber} done={t.copied} failed={t.copyFailed} hint={t.copyByHand} icon />
                </div>
              </div>
            )}
            <div className="act">
              {(at === 2 || problem === "drop") && (
                <div className="act-alert" role="alert">
                  {tried && left > 0 && <p className="error">{t.left(left)}</p>}
                  {problem && <p className="error">{t.errors[problem]}</p>}
                </div>
              )}
              {at === 1
                ? <button type="button" key="next" className="btn go-on" onClick={toReceipt} disabled={!awake || !target || dropping} aria-disabled={!target || undefined}>{t.toReceipt}<Icon name="arrow" className="forward" /></button>
                : <button type="button" key="send" className="btn go-on" onClick={send} disabled={busy || dropping}>{busy ? t.sending : <>{t.send}<Icon name="send" className="forward-send" /></>}</button>}
              {canCancel && <p className="pay-hold"><Icon name="clock" size={18} />{t.priceHeld}</p>}
              {canCancel && drop("order", "pay-cancel", t.cancel)}
            </div>
          </div>
          {wallet && support}
        </aside>
      </div>
    </main>
  );
}
