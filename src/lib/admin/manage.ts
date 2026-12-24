import "server-only";
import type { Region } from "../catalog";
import { db } from "../db";
import { Refusal, Warning } from "./result";
import { log, type Staff } from "./staff";

// ---- Products ----

export type AdminProduct = {
  id: string; name: string; categoryId: string; category: string; taglineAr: string | null; taglineEn: string | null; featured: number | null;
  inStock: boolean; active: boolean; options: { id: number; delivery: "shared" | "email"; months: number; price: number }[];
};
export const listProducts = (id: string | null = null) => db()<AdminProduct[]>`
  select p.id, p.name, p.category_id as "categoryId", c.name_ar as category, p.tagline_ar as "taglineAr", p.tagline_en as "taglineEn", p.featured_rank as featured,
    p.in_stock as "inStock", p.active, coalesce(json_agg(json_build_object('id', o.id, 'delivery', o.delivery, 'months', o.months, 'price', o.price_sar)
      order by o.delivery desc, o.months) filter (where o.id is not null), '[]') as options
  from products p join categories c on c.id = p.category_id left join product_options o on o.product_id = p.id and o.active
  where ${id}::text is null or p.id = ${id} group by p.id, c.id order by c.sort, p.sort, p.name`;
export const listCategories = () => db()<{ id: string; name: string }[]>`select id, name_ar as name from categories order by sort`;

export type ProductInput = Pick<AdminProduct, "name" | "categoryId" | "taglineAr" | "taglineEn" | "featured" | "inStock" | "active">;

export async function saveProduct(by: Staff, id: string | null, p: ProductInput): Promise<string> {
  return db().begin(async (tx) => {
    let slug = id;
    if (slug === null) {
      slug = p.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
      if (!slug) throw new Refusal("اكتب اسم المنتج بالإنجليزية، مثل Netflix.");
      const [row] = await tx`
        insert into products (id, name, category_id, tagline_ar, tagline_en, featured_rank, in_stock, active, sort)
        select ${slug}, ${p.name}, id, ${p.taglineAr}, ${p.taglineEn}, ${p.featured}, ${p.inStock}, ${p.active},
          (select coalesce(max(sort), 0) + 1 from products where category_id = ${p.categoryId})
        from categories where id = ${p.categoryId} on conflict (id) do nothing returning id`;
      if (!row) throw new Refusal("يوجد منتج بهذا الاسم.");
    } else {
      const [row] = await tx`
        update products set name = ${p.name}, category_id = ${p.categoryId}, tagline_ar = ${p.taglineAr}, tagline_en = ${p.taglineEn},
          featured_rank = ${p.featured}, in_stock = ${p.inStock}, active = ${p.active} where id = ${slug} returning id`;
      if (!row) throw new Refusal("لم نجد هذا المنتج.");
    }
    await log(tx, by.id, id ? "product.update" : "product.add", p.name, p);
    return slug;
  });
}

/** Orders already made keep the price they were made with. */
export async function savePrice(by: Staff, productId: string, delivery: "shared" | "email", months: number, price: number | null, confirmed: boolean) {
  await db().begin(async (tx) => {
    const [old] = await tx<{ price: number }[]>`
      select price_sar::float8 as price from product_options where product_id = ${productId} and delivery = ${delivery} and months = ${months} and active for update`;
    if (price === null) {
      await tx`update product_options set active = false where product_id = ${productId} and delivery = ${delivery} and months = ${months}`;
    } else {
      if (old && !confirmed && Math.abs(price / old.price - 1) > 0.5) throw new Warning(`السعر الحالي ${old.price} ر.س، والجديد ${price} ر.س. تأكد منه.`);
      await tx`insert into product_options (product_id, delivery, months, price_sar) values (${productId}, ${delivery}, ${months}, ${price})
        on conflict (product_id, delivery, months) do update set price_sar = excluded.price_sar, active = true`;
    }
    await log(tx, by.id, price === null ? "price.remove" : "price.save", productId, { delivery, months, price, before: old?.price ?? null });
  });
}

// ---- Exchange rates and wallets ----

export type AdminRegion = Omit<Region, "rate"> & { rate: number | null };
export const listRegions = () => db()<AdminRegion[]>`
  select id, name_ar as "nameAr", name_en as "nameEn", symbol_ar as "symbolAr", symbol_en as "symbolEn", decimals, rate::float8 from regions where active order by sort`;

type Rates = Record<string, number | null>;
/** An empty rate hides that currency from the store. The riyal is always 1. */
export async function saveRates(by: Staff, rates: Rates, confirmed: boolean) {
  return db().begin(async (tx) => {
    const old = await tx<{ id: string; name: string; rate: number | null }[]>`
      select id, name_ar as name, rate::float8 from regions where active and id <> 'sar' order by sort for update`;
    const before: Rates = {}, after: Rates = {}, odd: string[] = [];
    for (const r of old) {
      const next = rates[r.id] ?? null;
      if (next === r.rate) continue;
      before[r.id] = r.rate;
      after[r.id] = next;
      if (r.rate && (!next || Math.abs(next / r.rate - 1) > 0.1)) odd.push(next ? `${r.name} من ${r.rate} إلى ${next}` : `${r.name} سيختفي من المتجر`);
    }
    if (!Object.keys(after).length) throw new Refusal("لم يتغير أي سعر.");
    if (odd.length && !confirmed) throw new Warning(`تغيّر كبير: ${odd.join("، ")}. راجعه قبل الحفظ.`);
    for (const [id, rate] of Object.entries(after)) await tx`update regions set rate = ${rate}, updated_at = now() where id = ${id}`;
    return log(tx, by.id, "rates.save", null, { before, after });
  });
}

export async function undoRates(by: Staff, logId: number) {
  await db().begin(async (tx) => {
    const [last] = await tx<{ id: number; data: { before: Rates } }[]>`select id::int, data from audit_log where action like 'rates.%' order by id desc limit 1 for update`;
    if (last?.id !== logId) throw new Refusal("تغيّرت الأسعار بعد ذلك. عدّلها يدويًا.");
    for (const [id, rate] of Object.entries(last.data.before)) await tx`update regions set rate = ${rate}, updated_at = now() where id = ${id}`;
    await log(tx, by.id, "rates.undo", null, { after: last.data.before });
  });
}

export type AdminWallet = { id: number; name: string; number: string; holder: string | null; regions: string[]; active: boolean };
export const listWallets = () => db()<AdminWallet[]>`
  select id::int, name, account_number as number, account_name as holder, region_ids as regions, active from wallets order by active desc, sort, id`;

export async function saveWallet(by: Staff, id: number | null, w: Omit<AdminWallet, "id">) {
  await db().begin(async (tx) => {
    const [n] = await tx<{ n: number }[]>`select count(*)::int as n from regions where id = any(${w.regions})`;
    if (!w.regions.length || n.n !== w.regions.length) throw new Refusal("اختر عملة واحدة على الأقل.");
    if (id === null)
      await tx`insert into wallets (name, account_number, account_name, region_ids, active, sort)
        values (${w.name}, ${w.number}, ${w.holder}, ${w.regions}, ${w.active}, (select coalesce(max(sort), 0) + 1 from wallets))`;
    else
      await tx`update wallets set name = ${w.name}, account_number = ${w.number}, account_name = ${w.holder}, region_ids = ${w.regions}, active = ${w.active} where id = ${id}`;
    await log(tx, by.id, id === null ? "wallet.add" : "wallet.update", w.name, { number: w.number, active: w.active, regions: w.regions });
  });
}

// ---- Orders, reports and the log ----

export type FoundOrder = { id: string; number: number; product: string; status: string; phone: string | null; at: Date; kind: string };
export async function findOrders(query: string): Promise<FoundOrder[]> {
  const q = query.trim();
  const digits = q.replace(/\D/g, "").slice(0, 15);
  const number = /^(t-?)?\d{4,9}$/i.test(q) ? Number(digits) : null;
  const like = `%${q.toLowerCase().replace(/[\\%_]/g, "\\$&")}%`;
  return db()<FoundOrder[]>`
    select id, number::int, product_name as product, kind, customer_phone as phone, created_at as at,
      case when status = 'awaiting_payment' and expires_at <= now() then 'expired' else status::text end as status
    from orders where ${q} = '' or number = ${number} or (${digits.length >= 6} and customer_phone like ${`%${digits}%`}) or customer_email like ${like}
      or id in (select order_id from receipts where ${q.length >= 5} and tx_number = ${q.toUpperCase().replace(/[^A-Z0-9]/g, "")})
    order by created_at desc limit 50`;
}
export async function orderIdByNumber(number: number) {
  const [o] = await db()<{ id: string }[]>`select id from orders where number = ${number}`;
  return o?.id ?? null;
}
export const orderHistory = (id: string) => db()<{ type: string; who: string | null; data: { decision?: string; note?: string | null; tx?: string }; at: Date }[]>`
  select e.type, s.name as who, e.data, e.at from order_events e left join staff s on e.actor = 'staff:' || s.id where e.order_id = ${id} order by e.id`;
export const orderReceipts = (id: string) => db()<{ id: number; tx: string; at: Date }[]>`
  select id::int, tx_number as tx, submitted_at as at from receipts where order_id = ${id} order by id desc`;

export async function report(days: number) {
  const sql = db();
  const since = sql`(date_trunc('day', now() at time zone 'Asia/Riyadh') - ${`${days - 1} days`}::interval) at time zone 'Asia/Riyadh'`;
  const [[sum], products, [speed]] = await Promise.all([
    sql<{ orders: number; sar: number; renewals: number; cancelled: number }[]>`
      select count(*) filter (where status = 'delivered')::int as orders, coalesce(sum(price_sar) filter (where status = 'delivered'), 0)::float8 as sar,
        count(*) filter (where status = 'delivered' and kind = 'renewal')::int as renewals,
        count(*) filter (where status in ('cancelled', 'expired') or (status = 'awaiting_payment' and expires_at <= now()))::int as cancelled
      from orders where updated_at >= ${since}`,
    sql<{ product: string; orders: number; sar: number }[]>`
      select product_name as product, count(*)::int as orders, sum(price_sar)::float8 as sar from orders
      where status = 'delivered' and updated_at >= ${since} group by 1 order by 3 desc limit 10`,
    sql<{ middle: number | null; late: number }[]>`
      select percentile_cont(0.5) within group (order by m)::float8 as middle, count(*) filter (where m > 30)::int as late from (
        select extract(epoch from o.updated_at - (select max(submitted_at) from receipts where order_id = o.id)) / 60 as m
        from orders o where o.status = 'delivered' and o.updated_at >= ${since}) t`,
  ]);
  return { ...sum, products: [...products], ...speed };
}

export const auditLog = (before: number | null) => db()<{ id: number; who: string | null; action: string; target: string | null; at: Date }[]>`
  select l.id::int, s.name as who, l.action, l.target, l.at from audit_log l left join staff s on s.id = l.staff_id
  where ${before}::bigint is null or l.id < ${before} order by l.id desc limit 60`;

export async function counts() {
  const [c] = await db()<{ receipts: number; activate: number; accounts: number; renewals: number }[]>`
    select (select count(*)::int from orders where status = 'reviewing') as receipts,
      (select count(*)::int from orders where status = 'activating') as activate,
      (select count(*)::int from subscriptions where released_at is null and ends_at > now() and (waiting_since is not null or problem_at is not null
        or account_id in (select id from accounts where status = 'banned'))) as accounts,
      (select count(*)::int from subscriptions where released_at is null and delivery = 'shared' and account_id is not null and ends_at <= now()) as renewals`;
  return c;
}
