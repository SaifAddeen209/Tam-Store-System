import "server-only";
import { format } from "../money";
import { db } from "../db";
import type { Region } from "../catalog";
import type { Lang } from "../i18n";
import { customerText, queue, site, tellTeam, UNDO_SECONDS } from "../notify";
import { Refusal, Warning } from "./result";
import { log, type Staff } from "./staff";

export type PendingReceipt = {
  receiptId: number; orderId: string; number: number; productId: string; product: string; delivery: string; months: number; kind: string; phone: string;
  tx: string; wallet: string; walletNumber: string; region: string; due: string; received: string | null; at: Date; minutes: number;
  duplicates: number[]; symbol: string;
};

const latest = (sql: ReturnType<typeof db>) => sql`
  from orders o join lateral (select * from receipts where order_id = o.id order by id desc limit 1) r on true
  join wallets w on w.id = r.wallet_id`;

/** Receipts waiting for a decision, oldest first. */
export async function pendingReceipts(): Promise<PendingReceipt[]> {
  const sql = db();
  const rows = await sql<(Omit<PendingReceipt, "region" | "due" | "received" | "symbol"> & { rates: Region[]; regionId: string; amount: number; got: number | null })[]>`
    select r.id::int as "receiptId", o.id as "orderId", o.number::int, o.product_id as "productId", o.product_name as product, o.delivery, o.months, o.kind,
      o.customer_phone as phone, r.tx_number as tx, w.name as wallet, w.account_number as "walletNumber", o.rates, r.region_id as "regionId",
      r.amount::float8, o.amount_received::float8 as got, r.submitted_at as at,
      floor(extract(epoch from now() - r.submitted_at) / 60)::int as minutes,
      array(select distinct p.number::int from receipts x join orders p on p.id = x.order_id
        where x.tx_number = r.tx_number and x.order_id <> o.id order by 1) as duplicates
    ${latest(sql)} where o.status = 'reviewing' order by r.submitted_at limit 100`;
  return rows.map(({ rates, regionId, amount, got, ...x }) => {
    const r = rates.find((y) => y.id === regionId)!;
    return { ...x, region: r.nameAr, symbol: r.symbolAr, due: format(amount, r.decimals, r.symbolAr), received: got === null ? null : format(got, r.decimals, r.symbolAr) };
  });
}

export type Decision =
  | { kind: "accept"; confirmed: boolean } | { kind: "reject"; reason: string } | { kind: "short"; received: number };

export async function decide(by: Staff, receiptId: number, decision: Decision): Promise<{ orderId: string; number: number }> {
  return db().begin(async (tx) => {
    const [o] = await tx<{ id: string; number: number; product: string; lang: Lang; chat: string | null; amount: number; got: number | null; tx: string; latest: number; note: string | null; rates: Region[]; region: string; status: string }[]>`
      select o.id, o.number::int, o.product_name as product, o.lang, o.telegram_chat_id::text as chat, o.amount::float8, o.amount_received::float8 as got,
        r.tx_number as tx, o.review_note as note, o.rates, o.region_id as region, o.status::text,
        (select max(id)::int from receipts where order_id = o.id) as latest
      from receipts r join orders o on o.id = r.order_id where r.id = ${receiptId} for update of o`;
    if (!o || o.status !== "reviewing" || o.latest !== receiptId) throw new Refusal("راجع زميلك هذا السند قبلك. حدّثنا القائمة.");
    let status = "activating", got = o.amount, note: string | null = null;
    if (decision.kind === "accept" && !decision.confirmed) {
      const twins = await tx<{ number: number }[]>`
        select distinct p.number::int from receipts x join orders p on p.id = x.order_id where x.tx_number = ${o.tx} and x.order_id <> ${o.id}`;
      if (twins.length) throw new Warning(`رقم العملية مستخدم في ${twins.map((t) => `T-${t.number}`).join("، ")}. تأكد أن المبلغ وصل مرتين قبل القبول.`);
    }
    if (decision.kind === "reject") {
      note = decision.reason.trim().slice(0, 300);
      if (!note) throw new Refusal("اختر سبب الرفض.");
      // Part of the amount already arrived, so only the rest is still owed.
      status = o.got ? "underpaid" : "rejected";
      got = o.got ?? 0;
    }
    if (decision.kind === "short") {
      if (!(decision.received > 0)) throw new Refusal("اكتب المبلغ الذي وصل.");
      const unit = 10 ** (o.rates.find((r) => r.id === o.region)?.decimals ?? 2);
      got = Math.round(((o.got ?? 0) + decision.received) * unit) / unit;
      if (got >= o.amount) throw new Refusal("هذا المبلغ يغطي الطلب كاملًا. اضغط قبول.");
      status = "underpaid";
    }
    await tx`update orders set status = ${status}::order_status, amount_received = ${got || null}, review_note = ${note}, updated_at = now() where id = ${o.id}`;
    await tx`insert into order_events (order_id, actor, type, data) values (${o.id}, ${`staff:${by.id}`}, 'reviewed',
      ${tx.json({ receipt: receiptId, decision: decision.kind, note, got, before: { got: o.got, note: o.note } })})`;
    await log(tx, by.id, `receipt.${decision.kind}`, `T-${o.number}`, { note, got });
    const message = { accept: "accepted", reject: "rejected", short: "short" } as const;
    await queue(tx, o.chat, customerText(message[decision.kind], o.lang, o.product, o.id), `review:${receiptId}`, UNDO_SECONDS);
    if (status === "activating")
      await tellTeam(tx, ["activator", "manager"], `الطلب T-${o.number} (${o.product}) ينتظر التفعيل.\n${site()}/admin/activate`, `activate:${receiptId}`);
    return { orderId: o.id, number: o.number };
  });
}

/** Puts the last decision back in the queue, as long as nothing happened after it. */
export async function undoReview(by: Staff, orderId: string): Promise<number> {
  return db().begin(async (tx) => {
    const [o] = await tx<{ number: number; status: string }[]>`select number::int, status::text from orders where id = ${orderId} for update`;
    const [e] = await tx<{ type: string; data: { receipt: number; before: { got: number | null; note: string | null } } }[]>`
      select type, data from order_events where order_id = ${orderId} order by id desc limit 1`;
    if (!o || e?.type !== "reviewed" || !["activating", "rejected", "underpaid"].includes(o.status)) throw new Refusal("تغيّر الطلب بعد قرارك، فلا يمكن التراجع.");
    await tx`update orders set status = 'reviewing', amount_received = ${e.data.before.got}, review_note = ${e.data.before.note}, updated_at = now() where id = ${orderId}`;
    await tx`insert into order_events (order_id, actor, type) values (${orderId}, ${`staff:${by.id}`}, 'review_undone')`;
    await tx`delete from outbox where sent_at is null and (dedupe = ${`review:${e.data.receipt}`} or dedupe like ${`activate:${e.data.receipt}:%`})`;
    // A new decision must be able to send its own message.
    await tx`update outbox set dedupe = dedupe || ':undone:' || id where dedupe = ${`review:${e.data.receipt}`} or dedupe like ${`activate:${e.data.receipt}:%`}`;
    await log(tx, by.id, "receipt.undo", `T-${o.number}`);
    return o.number;
  });
}

export async function receiptKey(id: number): Promise<string | null> {
  const [r] = await db()<{ storage_key: string }[]>`select storage_key from receipts where id = ${id}`;
  return r?.storage_key ?? null;
}

