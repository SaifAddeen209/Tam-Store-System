import "server-only";
import type postgres from "postgres";
import { db } from "./db";
import type { Delivery, Region } from "./catalog";
import type { Lang } from "./i18n";
import { convert } from "./money";
import { site, tellTeam } from "./notify";

export type Status =
  | "awaiting_payment" | "reviewing" | "rejected" | "underpaid" | "activating" | "delivered" | "cancelled" | "expired";
export type OrderError =
  | "option" | "limit" | "state" | "expired" | "wallet" | "email" | "emailChange" | "tx" | "phone" | "file" | "fileType" | "fileSize";
export type Wallet = { id: number; name: string; number: string; holder: string | null; regions: string[] };
export type Order = {
  id: string; number: number; status: Status; productId: string; product: string; delivery: Delivery; months: number;
  price: number; rates: Region[]; regionId: string | null; amount: number | null; received: number | null;
  phone: string | null; email: string | null; note: string | null; userId: string | null; createdAt: Date;
  kind: "new" | "renewal" | "replacement"; termDays: number; telegram: boolean;
};

const ORDERS_PER_HOUR = 40; // for one address: Yemeni networks put many customers behind one

/** States in which the customer may send a receipt. */
export const canPay = (s: Status) => s === "awaiting_payment" || s === "rejected" || s === "underpaid";

export async function createOrder(input: { optionId: number; regionId: string | null; lang: Lang; ipHash: string }) {
  return db().begin(async (tx): Promise<{ id: string } | { error: OrderError }> => {
    const [{ n }] = await tx<{ n: number }[]>`
      select count(*)::int as n from orders where ip_hash = ${input.ipHash} and created_at > now() - interval '1 hour'`;
    if (n >= ORDERS_PER_HOUR) return { error: "limit" };
    const [row] = await tx<{ id: string; number: number; product: string }[]>`
      insert into orders (lang, product_id, product_name, delivery, months, price_sar, rates, region_id, ip_hash, term_days)
      select ${input.lang}, p.id, p.name, o.delivery, o.months, o.price_sar,
        (select json_agg(json_build_object('id', r.id, 'nameAr', r.name_ar, 'nameEn', r.name_en, 'symbolAr', r.symbol_ar,
          'symbolEn', r.symbol_en, 'decimals', r.decimals, 'rate', r.rate) order by r.sort)
          from regions r where r.active and r.rate is not null),
        (select id from regions where id = ${input.regionId} and active and rate is not null), ${input.ipHash}, o.months * 30
      from product_options o join products p on p.id = o.product_id
      where o.id = ${input.optionId} and o.active and p.active and p.in_stock
        and exists (select 1 from regions where active and rate is not null)
      returning id, number::int, product_name as product`;
    if (!row) return { error: "option" };
    await tellTeam(tx, ["manager"], `طلب جديد T-${row.number} (${row.product})، ينتظر الدفع.`, `new:${row.id}`);
    await tx`insert into order_events (order_id, actor, type) values (${row.id}, 'customer', 'created')`;
    return { id: row.id };
  });
}

type Db = postgres.Sql | postgres.TransactionSql;
const select = (sql: Db) => sql`
  select id, number::int, product_id as "productId", product_name as product, delivery, months, price_sar::float8 as price, rates,
    case when status = 'awaiting_payment' and expires_at <= now() then 'expired' else status::text end as status,
    region_id as "regionId", amount::float8, amount_received::float8 as received, customer_phone as phone,
    customer_email as email, review_note as note, user_id as "userId", created_at as "createdAt",
    kind, term_days as "termDays", telegram_chat_id is not null as telegram
  from orders`;

export async function getOrder(id: string): Promise<Order | null> {
  const sql = db();
  const [o] = await sql<Order[]>`${select(sql)} where id = ${id}`;
  return o ?? null;
}

export async function listOrders(ids: string[], userId: string | null): Promise<Order[]> {
  const sql = db();
  return sql<Order[]>`${select(sql)}
    where id = any(${ids}::uuid[]) or (${userId}::uuid is not null and user_id = ${userId}::uuid)
    order by created_at desc limit 50`;
}

/** Ties an order to the account that opened its secret link first. */
export async function claimOrder(id: string, userId: string) {
  await db()`update orders set user_id = ${userId} where id = ${id} and user_id is null`;
}

export async function getWallets(): Promise<Wallet[]> {
  return db()<Wallet[]>`
    select id::int, name, account_number as number, account_name as holder, region_ids as regions
    from wallets where active order by sort, id`;
}

export async function cancelOrder(id: string): Promise<boolean> {
  return db().begin(async (tx) => {
    const done = await tx`
      update orders set status = 'cancelled', updated_at = now() where id = ${id} and status = 'awaiting_payment' returning id`;
    if (done.length) await tx`insert into order_events (order_id, actor, type) values (${id}, 'customer', 'cancelled')`;
    return done.length > 0;
  });
}

export function amountDue(order: Pick<Order, "price" | "rates" | "status" | "regionId" | "amount" | "received">, regionId: string) {
  const region = order.rates.find((r) => r.id === regionId);
  if (!region) return null;
  const full = convert(order.price, region.rate, region.decimals);
  // The rest of a short payment is owed in the currency of the first one.
  if (order.status !== "underpaid" || order.received === null) return full;
  if (order.regionId !== regionId || order.amount === null) return null;
  const unit = 10 ** region.decimals;
  return Math.max(0, Math.round((order.amount - order.received) * unit) / unit);
}

export type ReceiptInput = {
  regionId: string; walletId: number; tx: string; phone: string; email: string; consent: boolean; storageKey: string;
  /** The customer said that the plan goes on with another email than it has now. */
  emailSure?: boolean;
};

/** An email that came with an earlier receipt of this order was confirmed then. */
export const agreedEmail = (order: Pick<Order, "status" | "email">, email: string) => order.status !== "awaiting_payment" && order.email === email;

/** Records a receipt and moves the order to review. Sending twice records one. */
export async function submitReceipt(id: string, input: ReceiptInput): Promise<{ ok: true } | { error: OrderError }> {
  return db().begin(async (tx): Promise<{ ok: true } | { error: OrderError }> => {
    const [order] = await tx<Order[]>`${select(tx)} where id = ${id} for update`;
    if (!order) return { error: "state" };
    if (order.status === "expired") return { error: "expired" };
    if (!canPay(order.status)) return { error: "state" };
    if (order.delivery === "email" && !input.email) return { error: "email" };
    if (!input.emailSure && order.delivery === "email" && order.kind === "renewal") {
      const [now] = await tx<{ email: string | null }[]>`select s.customer_email as email from orders o join subscriptions s on s.id = o.subscription_id where o.id = ${id}`;
      if (now?.email && input.email !== now.email && !agreedEmail(order, input.email)) return { error: "emailChange" };
    }
    const due = amountDue(order, input.regionId);
    const [wallet] = await tx`
      select 1 from wallets where id = ${input.walletId} and active and ${input.regionId} = any(region_ids)`;
    if (!wallet || due === null) return { error: "wallet" };
    const [receipt] = await tx<{ id: number }[]>`
      insert into receipts (order_id, storage_key, tx_number, wallet_id, region_id, amount)
      values (${id}, ${input.storageKey}, ${input.tx}, ${input.walletId}, ${input.regionId}, ${due}) returning id::int`;
    await tx`
      update orders set status = 'reviewing', region_id = ${input.regionId}, wallet_id = ${input.walletId},
        amount = ${order.status === "underpaid" ? order.amount : due}, customer_phone = ${input.phone},
        customer_email = ${input.email || null}, notify_consent = ${input.consent}, review_note = null, updated_at = now()
      where id = ${id}`;
    await tx`
      insert into order_events (order_id, actor, type, data)
      values (${id}, 'customer', 'receipt_sent', ${tx.json({ tx: input.tx, amount: due, region: input.regionId })})`;
    await tellTeam(tx, ["manager", "reviewer"], `سند جديد للطلب T-${order.number} (${order.product}).\n${site()}/admin/receipts`, `receipt:${receipt.id}`);
    return { ok: true };
  });
}
