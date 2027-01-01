import "server-only";
import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import { DAY } from "../dates";
import { db } from "../db";
import type { Lang } from "../i18n";
import { customerText, queue, UNDO_SECONDS } from "../notify";
import { seal, unseal, type Secret } from "../secrets";
import { Refusal, Warning } from "./result";
import { log, type Staff } from "./staff";

type Tx = postgres.TransactionSql;
type Db = postgres.Sql | Tx;

export type Account = {
  id: number; productId: string; product: string; label: string; seats: number; used: number; supplierEndsOn: string | null;
  status: "active" | "banned" | "retired"; early: number;
};
export type Seat = {
  id: number; accountId: number | null; name: string; phone: string | null; productId: string; product: string; startsAt: Date; endsAt: Date;
  orderId: string; orderNumber: number; lang: Lang; problem: boolean; waiting: boolean; price: number; priceDays: number; telegram: boolean;
  delivery: "shared" | "email"; account: string | null; accountStatus: string | null;
};

const accountRows = (sql: Db) => sql`
  select a.id::int, a.product_id as "productId", p.name as product, a.label, a.seats, a.supplier_ends_on::text as "supplierEndsOn", a.status,
    count(s.id)::int as used, count(s.id) filter (where (s.ends_at at time zone 'Asia/Riyadh')::date > a.supplier_ends_on)::int as early
  from accounts a join products p on p.id = a.product_id
  left join subscriptions s on s.account_id = a.id and s.released_at is null`;

export const listAccounts = (productId: string | null = null) => {
  const sql = db();
  return sql<Account[]>`${accountRows(sql)} where a.status <> 'retired' and (${productId}::text is null or a.product_id = ${productId})
    group by a.id, p.name order by a.status = 'banned' desc, p.name, a.id`;
};

const seatRows = (sql: Db) => sql`
  select s.id::int, s.account_id::int as "accountId", coalesce(s.customer_email, s.customer_phone, 'عميل') as name, s.customer_phone as phone,
    s.product_id as "productId", s.product_name as product, s.starts_at as "startsAt", s.ends_at as "endsAt", s.last_order_id as "orderId",
    o.number::int as "orderNumber", s.lang, s.problem_at is not null as problem, s.waiting_since is not null as waiting, s.delivery,
    s.price_sar::float8 as price, s.price_days as "priceDays", s.telegram_chat_id is not null as telegram, a.label as account, a.status as "accountStatus"
  from subscriptions s join orders o on o.id = s.last_order_id left join accounts a on a.id = s.account_id`;

export const seatsOf = (accountId: number) => {
  const sql = db();
  return sql<Seat[]>`${seatRows(sql)} where s.account_id = ${accountId} and s.released_at is null order by s.ends_at`;
};
/** Customers who need staff: no seat, or they said the account does not work. */
export const seatsInTrouble = () => {
  const sql = db();
  return sql<Seat[]>`${seatRows(sql)} where s.released_at is null and s.ends_at > now() and (s.waiting_since is not null or s.problem_at is not null)
    order by s.waiting_since is null, coalesce(s.waiting_since, s.problem_at)`;
};
export const seatsEnding = () => {
  const sql = db();
  return sql<Seat[]>`${seatRows(sql)} where s.released_at is null and s.ends_at > now() and s.ends_at < now() + interval '4 days' order by s.ends_at`;
};
export const seatsEnded = () => {
  const sql = db();
  return sql<Seat[]>`${seatRows(sql)} where s.released_at is null and s.delivery = 'shared' and s.account_id is not null and s.ends_at <= now() order by s.ends_at`;
};

/** Locks a product's accounts, so the last seat goes to one customer. */
async function lockAccounts(tx: Tx, productId: string): Promise<Account[]> {
  await tx`select 1 from accounts where product_id = ${productId} order by id for update`;
  return tx<Account[]>`${accountRows(tx)} where a.product_id = ${productId} group by a.id, p.name order by a.id`;
}

const covers = (a: Pick<Account, "supplierEndsOn">, endsAt: Date) => !a.supplierEndsOn || Date.parse(a.supplierEndsOn) + DAY >= endsAt.getTime();

/** The best free seat: an account that outlives the customer's plan, then the fullest one. */
export function suggest<T extends Pick<Account, "id" | "status" | "seats" | "used" | "supplierEndsOn">>(accounts: T[], endsAt: Date): T | null {
  return accounts.filter((a) => a.status === "active" && a.used < a.seats)
    .sort((a, b) => Number(covers(b, endsAt)) - Number(covers(a, endsAt)) || a.seats - a.used - (b.seats - b.used) || a.id - b.id)[0] ?? null;
}

function takeSeat(accounts: Account[], accountId: number | null, mine: number | null = null): Account {
  const a = accounts.find((x) => x.id === accountId);
  if (!a) throw new Refusal("اختر الحساب.");
  if (a.status !== "active") throw new Refusal(`الحساب ${a.label} موقوف. اختر حسابًا آخر.`);
  if (a.id !== mine && a.used >= a.seats) throw new Refusal(`امتلأ الحساب ${a.label} الآن. اختر حسابًا آخر.`);
  return a;
}

// ---- Activation ----

export type ToActivate = {
  orderId: string; number: number; product: string; productId: string; delivery: "shared" | "email"; months: number; termDays: number;
  kind: "new" | "renewal" | "replacement"; email: string | null; phone: string; minutes: number; accountId: number | null; account: string | null;
  endsAt: Date | null; keeps: boolean;
};
export const toActivate = () => db()<ToActivate[]>`
  select o.id as "orderId", o.number::int, o.product_name as product, o.product_id as "productId", o.delivery, o.months, o.term_days as "termDays", o.kind,
    o.customer_email as email, o.customer_phone as phone, a.id::int as "accountId", a.label as account, s.ends_at as "endsAt",
    coalesce(o.kind = 'renewal' and s.released_at is null and a.status = 'active', false) as keeps,
    floor(extract(epoch from now() - (select max(submitted_at) from receipts where order_id = o.id)) / 60)::int as minutes
  from orders o left join subscriptions s on s.id = o.subscription_id left join accounts a on a.id = s.account_id
  where o.status = 'activating' order by (select max(submitted_at) from receipts where order_id = o.id) limit 100`;

export const recentlyDelivered = () => db()<{ orderId: string; number: number; product: string; phone: string; lang: Lang; at: Date }[]>`
  select id as "orderId", number::int, product_name as product, customer_phone as phone, lang, updated_at as at
  from orders where status = 'delivered' order by updated_at desc limit 6`;

/** Starts, extends or restarts the subscription. The days count from this moment. */
export async function activate(by: Staff, orderId: string, input: { accountId: number | null; seatNote: string }, now = new Date()) {
  return db().begin(async (tx) => {
    const [o] = await tx<{ id: string; number: number; status: string; kind: string; productId: string; product: string; delivery: "shared" | "email"; termDays: number; price: number; lang: Lang; phone: string; email: string | null; chat: string | null; sub: number | null }[]>`
      select id, number::int, status::text, kind, product_id as "productId", product_name as product, delivery, term_days as "termDays", price_sar::float8 as price,
        lang, customer_phone as phone, customer_email as email, telegram_chat_id::text as chat, subscription_id::int as sub
      from orders where id = ${orderId} for update`;
    if (!o || o.status !== "activating") throw new Refusal("فعّل زميلك هذا الطلب قبلك. حدّثنا القائمة.");
    const accounts = o.delivery === "shared" ? await lockAccounts(tx, o.productId) : [];
    const [s] = o.sub === null ? [] : await tx<{ id: number; account: number | null; ends: Date; released: Date | null; chat: string | null }[]>`
      select id::int, account_id::int as account, ends_at as ends, released_at as released, telegram_chat_id::text as chat
      from subscriptions where id = ${o.sub} for update`;

    const holds = s && !s.released ? s.account : null;
    const stays = o.kind === "renewal" && holds !== null && accounts.find((a) => a.id === holds)?.status === "active";
    const accountId = o.delivery === "email" ? null : stays ? holds : takeSeat(accounts, input.accountId, holds).id;
    const note = o.delivery === "shared" && input.seatNote.trim() ? seal(input.seatNote.trim().slice(0, 200)) : null;
    const days = `${o.termDays} days`;
    let id: number;
    if (!s) {
      [{ id }] = await tx<{ id: number }[]>`
        insert into subscriptions (product_id, product_name, delivery, account_id, seat_note, starts_at, ends_at, price_sar, price_days, lang,
          customer_phone, customer_email, telegram_chat_id, last_order_id)
        values (${o.productId}, ${o.product}, ${o.delivery}, ${accountId}, ${note}, ${now}, ${now}::timestamptz + ${days}::interval, ${o.price}, ${o.termDays},
          ${o.lang}, ${o.phone}, ${o.email}, ${o.chat}, ${o.id}) returning id::int`;
    } else {
      id = s.id;
      const early = o.kind === "renewal" && s.ends > now; // an early renewal loses no day
      if (accountId !== s.account)
        await tx`insert into subscription_moves (batch, subscription_id, from_account, to_account, reason, staff_id)
          values (${randomUUID()}, ${id}, ${s.account}, ${accountId}, ${o.kind}, ${by.id})`;
      await tx`update subscriptions set account_id = ${accountId}, seat_note = ${accountId === s.account && !note ? tx`seat_note` : note},
          starts_at = ${early ? tx`starts_at` : now}, ends_at = ${early ? tx`ends_at` : tx`${now}::timestamptz`} + ${days}::interval,
          price_sar = ${o.kind === "renewal" ? o.price : tx`price_sar`}, price_days = ${o.kind === "renewal" ? o.termDays : tx`price_days`},
          lang = ${o.lang}, customer_phone = ${o.phone}, customer_email = ${o.email}, telegram_chat_id = coalesce(${o.chat}::bigint, telegram_chat_id),
          last_order_id = ${o.id}, waiting_since = null, problem_at = null, released_at = null
        where id = ${id}`;
    }
    await tx`update orders set status = 'delivered', subscription_id = ${id}, updated_at = now() where id = ${o.id}`;
    await tx`insert into order_events (order_id, actor, type, data) values (${o.id}, ${`staff:${by.id}`}, 'activated', ${tx.json({ account: accountId })})`;
    await log(tx, by.id, "order.activate", `T-${o.number}`, { account: accounts.find((a) => a.id === accountId)?.label ?? null });
    await queue(tx, o.chat ?? s?.chat ?? null, customerText("ready", o.lang, o.product, o.id), `ready:${o.id}`);
    return { subscriptionId: id, number: o.number, phone: o.phone, text: customerText("ready", o.lang, o.product, o.id) };
  });
}

// ---- Shared accounts ----

export type AccountInput = { productId: string; label: string; secret: Secret; seats: number; supplierEndsOn: string | null };

export async function addAccount(by: Staff, a: AccountInput) {
  return db().begin(async (tx) => {
    const [row] = await tx<{ id: number }[]>`
      insert into accounts (product_id, label, secret, seats, supplier_ends_on)
      select id, ${a.label}, ${seal(a.secret)}, ${a.seats}, ${a.supplierEndsOn}::date from products where id = ${a.productId}
      on conflict (label) do nothing returning id::int`;
    if (!row) throw new Refusal("هذا الاسم مستخدم لحساب آخر.");
    await log(tx, by.id, "account.add", a.label, { product: a.productId, seats: a.seats });
    return row.id;
  });
}

/** Blank login or password keeps the saved one. */
export async function updateAccount(by: Staff, id: number, a: Omit<AccountInput, "productId">) {
  await db().begin(async (tx) => {
    const [old] = await tx<{ secret: string; used: number }[]>`
      select secret, (select count(*)::int from subscriptions where account_id = accounts.id and released_at is null) as used
      from accounts where id = ${id} for update`;
    if (!old) throw new Refusal("لم نجد هذا الحساب.");
    if (a.seats < old.used) throw new Refusal(`في الحساب ${old.used} مشتركين. انقل بعضهم قبل تقليل المقاعد.`);
    const [same] = await tx`select 1 from accounts where label = ${a.label} and id <> ${id}`;
    if (same) throw new Refusal("هذا الاسم مستخدم لحساب آخر.");
    const was = unseal<Secret>(old.secret);
    const secret = { login: a.secret.login || was.login, password: a.secret.password || was.password, note: a.secret.note };
    await tx`update accounts set label = ${a.label}, secret = ${seal(secret)}, seats = ${a.seats}, supplier_ends_on = ${a.supplierEndsOn}::date where id = ${id}`;
    await log(tx, by.id, "account.update", a.label, { seats: a.seats, password: secret.password !== was.password });
    if (secret.password !== was.password || secret.login !== was.login) await tellPassword(tx, id);
  });
}

async function tellPassword(tx: Tx, accountId: number, except = 0) {
  const seats = await tx<{ id: number; chat: string | null; lang: Lang; product: string; order: string }[]>`
    select id::int, telegram_chat_id::text as chat, lang, product_name as product, last_order_id as order from subscriptions
    where account_id = ${accountId} and released_at is null and id <> ${except} and ends_at > now()`;
  for (const s of seats) await queue(tx, s.chat, customerText("password", s.lang, s.product, s.order), `password:${s.id}:${randomUUID()}`);
}

/** Every reading of a password is written to the log. */
export async function revealAccount(by: Staff, id: number): Promise<Secret> {
  return db().begin(async (tx) => {
    const [a] = await tx<{ label: string; secret: string }[]>`select label, secret from accounts where id = ${id}`;
    if (!a) throw new Refusal("لم نجد هذا الحساب.");
    await log(tx, by.id, "account.reveal", a.label);
    return unseal<Secret>(a.secret);
  });
}

export async function setAccountStatus(by: Staff, id: number, status: "active" | "banned" | "retired") {
  await db().begin(async (tx) => {
    const [a] = await tx<{ label: string; used: number }[]>`
      select label, (select count(*)::int from subscriptions where account_id = accounts.id and released_at is null) as used
      from accounts where id = ${id} for update`;
    if (!a) throw new Refusal("لم نجد هذا الحساب.");
    if (status === "retired" && a.used) throw new Refusal("انقل مشتركي الحساب أولًا، ثم أزله.");
    await tx`update accounts set status = ${status} where id = ${id}`;
    await log(tx, by.id, `account.${status}`, a.label);
  });
}

/** Moves customers to other seats. Their end dates never change. Whoever finds no seat waits for one. */
async function move(tx: Tx, by: Staff, productId: string, seats: { id: number; from: number | null; endsAt: Date; chat: string | null; lang: Lang; product: string; order: string }[], reason: string, target: number | null) {
  const accounts = await lockAccounts(tx, productId);
  const batch = randomUUID();
  let moved = 0, waiting = 0;
  for (const s of seats) {
    const to = target !== null ? takeSeat(accounts, target) : suggest(accounts.filter((a) => a.id !== s.from), s.endsAt);
    if (!to && s.from === null) { waiting++; continue; } // still waiting, nothing changed
    await tx`update subscriptions set account_id = ${to?.id ?? null}, seat_note = null, problem_at = null, waiting_since = ${to ? null : tx`now()`} where id = ${s.id}`;
    await tx`insert into subscription_moves (batch, subscription_id, from_account, to_account, reason, staff_id)
      values (${batch}, ${s.id}, ${s.from}, ${to?.id ?? null}, ${reason}, ${by.id})`;
    const from = accounts.find((a) => a.id === s.from);
    if (from) from.used--;
    if (to) {
      to.used++;
      moved++;
      await queue(tx, s.chat, customerText("moved", s.lang, s.product, s.order), `move:${batch}:${s.id}`, UNDO_SECONDS);
    } else waiting++;
  }
  return { batch, moved, waiting };
}

const movable = (tx: Tx) => tx`
  select id::int, account_id::int as from, ends_at as "endsAt", telegram_chat_id::text as chat, lang, product_name as product, last_order_id as order, product_id as "productId"
  from subscriptions where released_at is null and ends_at > now() and delivery = 'shared'`;
type Movable = Parameters<typeof move>[3][number] & { productId: string };

export async function moveOne(by: Staff, id: number, target: number, reason: string) {
  return db().begin(async (tx) => {
    const [found] = await tx<{ productId: string }[]>`select product_id as "productId" from subscriptions where id = ${id}`;
    if (!found) throw new Refusal("لم نجد هذا المشترك.");
    await lockAccounts(tx, found.productId); // always accounts first, so two moves never wait for each other
    const [s] = await tx<Movable[]>`${movable(tx)} and id = ${id} for update`;
    if (!s) throw new Refusal("انتهى هذا الاشتراك، فلا يُنقل.");
    if (s.from === target) throw new Refusal("المشترك في هذا الحساب الآن.");
    const done = await move(tx, by, s.productId, [s], reason, target);
    await log(tx, by.id, "seat.move", String(id), { to: target, reason });
    return done;
  });
}

export async function moveAll(by: Staff, accountId: number, reason: string) {
  return db().begin(async (tx) => {
    const [a] = await tx<{ label: string; productId: string }[]>`select label, product_id as "productId" from accounts where id = ${accountId}`;
    if (!a) throw new Refusal("لم نجد هذا الحساب.");
    await lockAccounts(tx, a.productId);
    const seats = await tx<Movable[]>`${movable(tx)} and account_id = ${accountId} order by ends_at for update`;
    if (!seats.length) throw new Refusal("لا يوجد مشتركون لنقلهم.");
    const done = await move(tx, by, a.productId, [...seats], reason, null);
    await log(tx, by.id, "account.move_all", a.label, { moved: done.moved, waiting: done.waiting });
    return done;
  });
}

export async function placeWaiting(by: Staff, productId: string) {
  return db().begin(async (tx) => {
    await lockAccounts(tx, productId);
    const seats = await tx<Movable[]>`${movable(tx)} and product_id = ${productId} and waiting_since is not null order by waiting_since for update`;
    const done = await move(tx, by, productId, [...seats], "waiting", null);
    if (!done.moved) throw new Refusal("لا يوجد مقعد متاح. أضف حسابًا أولًا.");
    await log(tx, by.id, "seat.place_waiting", productId, { moved: done.moved });
    return done;
  });
}

export async function undoMove(by: Staff, batch: string) {
  return db().begin(async (tx) => {
    const [p] = await tx<{ productId: string }[]>`
      select s.product_id as "productId" from subscription_moves m join subscriptions s on s.id = m.subscription_id where m.batch = ${batch} limit 1`;
    if (!p) throw new Refusal("لم نجد هذا النقل.");
    const accounts = await lockAccounts(tx, p.productId);
    const rows = await tx<{ id: number; sub: number; from: number | null; to: number | null; now: number | null; last: boolean }[]>`
      select m.id::int, m.subscription_id::int as sub, m.from_account::int as from, m.to_account::int as to, s.account_id::int as now,
        not exists (select 1 from subscription_moves x where x.subscription_id = m.subscription_id and x.id > m.id) as last
      from subscription_moves m join subscriptions s on s.id = m.subscription_id where m.batch = ${batch} and m.undone_at is null for update of s`;
    if (!rows.length || rows.some((r) => !r.last || r.now !== r.to)) throw new Refusal("تغيّر أحد المشتركين بعد النقل، فلا يمكن التراجع.");
    for (const r of rows) {
      const back = accounts.find((a) => a.id === r.from);
      if (back && back.used++ >= back.seats) throw new Refusal(`امتلأ الحساب ${back.label}، فلا يمكن التراجع.`);
      await tx`update subscriptions set account_id = ${r.from}, waiting_since = ${r.from === null ? tx`now()` : null} where id = ${r.sub}`;
    }
    await tx`update subscription_moves set undone_at = now() where batch = ${batch}`;
    await tx`delete from outbox where sent_at is null and dedupe like ${`move:${batch}:%`}`;
    await log(tx, by.id, "seat.move_undo", null, { count: rows.length });
    return rows.length;
  });
}

/** Days used so far, their price, and the full term a fresh start gives. */
export function usedValue(s: { startsAt: Date; endsAt: Date; price: number; priceDays: number }, now = new Date()) {
  const total = Math.round((s.endsAt.getTime() - s.startsAt.getTime()) / DAY);
  const used = Math.min(total, Math.max(0, Math.floor((now.getTime() - s.startsAt.getTime()) / DAY)));
  return { used, total, left: total - used, due: Math.round((s.price / s.priceDays) * used * 100) / 100 };
}

/** The customer's other choice when an account fails: pay for the days used and start a full term again. */
export async function offerRestart(by: Staff, id: number, now = new Date()) {
  return db().begin(async (tx) => {
    const [s] = await tx<{ startsAt: Date; endsAt: Date; price: number; priceDays: number; order: string; product: string; chat: string | null; lang: Lang; phone: string | null }[]>`
      select starts_at as "startsAt", ends_at as "endsAt", price_sar::float8 as price, price_days as "priceDays", last_order_id as order, product_name as product,
        telegram_chat_id::text as chat, lang, customer_phone as phone
      from subscriptions where id = ${id} and delivery = 'shared' and released_at is null and ends_at > ${now} for update`;
    if (!s) throw new Refusal("انتهى هذا الاشتراك. يستطيع العميل التجديد من صفحة طلبه.");
    const v = usedValue(s, now);
    if (v.due <= 0) throw new Refusal("لم يستخدم العميل يومًا كاملًا بعد. انقله مجانًا.");
    const [o] = await followUp(tx, s.order, id, "replacement", v.due, v.total);
    if (!o) throw new Refusal("للعميل طلب مفتوح على هذا الاشتراك. أكمله أو انتظر إلغاءه.");
    await tx`insert into order_events (order_id, actor, type) values (${o.id}, ${`staff:${by.id}`}, 'created')`;
    await log(tx, by.id, "seat.restart_offer", `T-${o.number}`, { due: v.due, days: v.total });
    const text = customerText("replacement", s.lang, s.product, o.id);
    await queue(tx, s.chat, text, `offer:${o.id}`);
    return { ...o, ...v, phone: s.phone, text };
  });
}

/** An order that continues a subscription, with today's exchange rates. The customer may open it from an old order, so the phone and the email are the ones the subscription has now. */
export async function followUp(tx: Tx, fromOrder: string, sub: number, kind: "renewal" | "replacement", priceSar: number, days: number) {
  // An unpaid order whose 24 hours passed must not block a new one.
  await tx`update orders set status = 'expired' where subscription_id = ${sub} and status = 'awaiting_payment' and expires_at <= now()`;
  return tx<{ id: string; number: number }[]>`
    insert into orders (lang, product_id, product_name, delivery, months, price_sar, rates, region_id, kind, term_days, subscription_id,
      customer_phone, customer_email, telegram_chat_id, notify_consent, user_id)
    select o.lang, o.product_id, o.product_name, o.delivery, o.months, ${priceSar},
      (select json_agg(json_build_object('id', r.id, 'nameAr', r.name_ar, 'nameEn', r.name_en, 'symbolAr', r.symbol_ar,
        'symbolEn', r.symbol_en, 'decimals', r.decimals, 'rate', r.rate) order by r.sort) from regions r where r.active and r.rate is not null),
      (select id from regions where id = o.region_id and active and rate is not null), ${kind}, ${days}, ${sub},
      coalesce(s.customer_phone, o.customer_phone), coalesce(s.customer_email, o.customer_email),
      o.telegram_chat_id, o.notify_consent, o.user_id
    from orders o join subscriptions s on s.id = ${sub} where o.id = ${fromOrder} and exists (select 1 from regions where active and rate is not null)
    on conflict (subscription_id) where kind <> 'new' and status in ('awaiting_payment', 'reviewing', 'rejected', 'underpaid', 'activating') do nothing
    returning id, number::int`;
}

/** After the plan ends: the customer is out of the account and the password is new, so the seat is free. */
export async function releaseSeat(by: Staff, id: number, password: string, confirmed: boolean) {
  await db().begin(async (tx) => {
    const [s] = await tx<{ account: number; name: string }[]>`
      select account_id::int as account, coalesce(customer_email, customer_phone) as name from subscriptions
      where id = ${id} and released_at is null and account_id is not null and ends_at <= now() for update`;
    if (!s) throw new Refusal("جدّد هذا العميل أو تحرر مقعده قبلك.");
    const [open] = await tx<{ number: number }[]>`
      select number::int from orders where subscription_id = ${id} and status in ('reviewing', 'rejected', 'underpaid', 'activating')`;
    if (open && !confirmed) throw new Warning(`أرسل العميل دفعة تجديد في الطلب T-${open.number}. راجعها قبل تحرير المقعد.`);
    const [a] = await tx<{ label: string; secret: string; status: string }[]>`select label, secret, status from accounts where id = ${s.account} for update`;
    if (a.status === "active") {
      const secret = unseal<Secret>(a.secret);
      if (!password || password === secret.password) throw new Refusal("غيّر كلمة المرور عند المزوّد، ثم اكتب الجديدة هنا.");
      await tx`update accounts set secret = ${seal({ ...secret, password })} where id = ${s.account}`;
      await tellPassword(tx, s.account, id);
    }
    await tx`update subscriptions set released_at = now() where id = ${id}`;
    await log(tx, by.id, "seat.release", a.label, { subscription: id });
  });
}

// ---- What the customer sees ----

/** `hasAccount` is true only for an account that works. `version` changes with the account and its details, so what was shown of the old one goes away. */
export type Subscription = {
  order: string; id: number; startsAt: Date; endsAt: Date; delivery: "shared" | "email"; phone: string | null; email: string | null; hasAccount: boolean;
  problem: boolean; released: boolean; telegram: boolean; version: string; openOrder: string | null; openKind: "renewal" | "replacement" | null;
};
/** The subscriptions behind these orders. An order that continues one has it from the start, also before it is paid. */
export async function getSubscriptions(orderIds: string[]): Promise<Subscription[]> {
  return db()<Subscription[]>`
    select o.id as "order", s.id::int, s.starts_at as "startsAt", s.ends_at as "endsAt", s.delivery, s.customer_phone as phone, s.customer_email as email,
      coalesce(a.status = 'active', false) as "hasAccount", s.problem_at is not null as problem, s.released_at is not null as released,
      s.telegram_chat_id is not null as telegram, md5(concat_ws(' ', s.id, a.id, a.status, a.secret, s.seat_note)) as version, f.id as "openOrder", f.kind as "openKind"
    from orders o join subscriptions s on s.id = o.subscription_id left join accounts a on a.id = s.account_id
    left join lateral (select id, kind from orders where subscription_id = s.id and kind <> 'new' and (status in ('reviewing', 'rejected', 'underpaid', 'activating')
      or (status = 'awaiting_payment' and expires_at > now())) limit 1) f on true
    where o.id = any(${orderIds}::uuid[])`;
}
export async function getSubscription(orderId: string): Promise<Subscription | null> {
  const [s] = await db()`select 1 from orders where id = ${orderId} and status = 'delivered'`;
  return s ? (await getSubscriptions([orderId]))[0] ?? null : null;
}

/** The account behind a delivered order, while the plan is running and the account works. A banned one is never given out. */
export async function revealToCustomer(orderId: string): Promise<(Secret & { seat: string }) | null> {
  const [s] = await db()<{ secret: string; seat: string | null }[]>`
    select a.secret, s.seat_note as seat from orders o join subscriptions s on s.id = o.subscription_id join accounts a on a.id = s.account_id
    where o.id = ${orderId} and o.status = 'delivered' and s.released_at is null and s.ends_at > now() and a.status = 'active'`;
  return s ? { ...unseal<Secret>(s.secret), seat: s.seat ? unseal<string>(s.seat) : "" } : null;
}

export async function reportProblem(orderId: string): Promise<{ number: number; product: string; label: string } | null> {
  const [s] = await db()<{ number: number; product: string; label: string }[]>`
    update subscriptions s set problem_at = now() from orders o, accounts a
    where o.id = ${orderId} and o.status = 'delivered' and s.id = o.subscription_id and a.id = s.account_id
      and s.problem_at is null and s.released_at is null and s.ends_at > now()
    returning o.number::int, s.product_name as product, a.label`;
  return s ?? null;
}

/** Opens the renewal order, or returns the one already open. */
export async function renew(orderId: string): Promise<{ id: string } | { error: "option" }> {
  return db().begin(async (tx): Promise<{ id: string } | { error: "option" }> => {
    const [s] = await tx<{ id: number; price: number | null; days: number }[]>`
      select s.id::int, o.months * 30 as days, (select x.price_sar::float8 from product_options x join products p on p.id = x.product_id
        where x.product_id = o.product_id and x.delivery = o.delivery and x.months = o.months and x.active and p.active) as price
      from orders o join subscriptions s on s.id = o.subscription_id where o.id = ${orderId} and o.status = 'delivered' for update of s`;
    if (!s) return { error: "option" };
    const [made] = s.price === null ? [] : await followUp(tx, orderId, s.id, "renewal", s.price, s.days);
    if (made) {
      await tx`insert into order_events (order_id, actor, type) values (${made.id}, 'customer', 'created')`;
      return made;
    }
    const [open] = await tx<{ id: string }[]>`
      select id from orders where subscription_id = ${s.id} and kind <> 'new' and status in ('awaiting_payment', 'reviewing', 'rejected', 'underpaid', 'activating')`;
    return open ?? { error: "option" };
  });
}

