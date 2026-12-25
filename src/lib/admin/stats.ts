import "server-only";
import { db } from "../db";

/** What the panel can look back over: days, the label, and how many days one column covers (0 is one hour). */
export const periods = [
  { days: 1, name: "اليوم", step: 0 }, { days: 7, name: "7 أيام", step: 1 }, { days: 30, name: "30 يومًا", step: 1 }, { days: 84, name: "12 أسبوعًا", step: 7 },
] as const;
export type Period = (typeof periods)[number];
export const periodOf = (d: unknown): Period => periods.find((p) => String(p.days) === d) ?? periods[2];

const zone = "Asia/Riyadh";
/** Midnight at the start of the period, on the store's clock. */
const start = (days: number) => db()`(date_trunc('day', now() at time zone ${zone}) - ${`${days - 1} days`}::interval)`;
const since = (days: number) => db()`${start(days)} at time zone ${zone}`;

export type Sum = { orders: number; sar: number; renewals: number; customers: number };

/** The period beside the same stretch of time before it, so half of today is not held against all of yesterday. */
export async function summary(days: number): Promise<{ now: Sum; before: Sum }> {
  const sql = db();
  const back = `${days} days`;
  const rows = await sql<(Sum & { current: boolean })[]>`
    select updated_at >= ${since(days)} as current, count(*)::int as orders, sum(price_sar)::float8 as sar,
      count(*) filter (where kind = 'renewal')::int as renewals, count(distinct customer_phone)::int as customers
    from orders where status = 'delivered' and updated_at >= ${since(days)} - ${back}::interval
      and (updated_at >= ${since(days)} or updated_at < now() - ${back}::interval)
    group by 1`;
  const none = { orders: 0, sar: 0, renewals: 0, customers: 0 };
  return { now: rows.find((r) => r.current) ?? none, before: rows.find((r) => !r.current) ?? none };
}

export type Point = { at: Date; orders: number; sar: number };
/** Sales in equal steps from the start of the period, with the empty steps in place. */
export const series = (p: Period) => {
  const sql = db();
  const step = p.step ? `${p.step} days` : "1 hour";
  return sql<Point[]>`
    with b as (select generate_series(${start(p.days)}, ${start(p.days)} + ${`${p.days} days`}::interval - ${step}::interval, ${step}::interval) as at),
      s as (select date_bin(${step}::interval, updated_at at time zone ${zone}, ${start(p.days)}) as at, count(*)::int as orders, sum(price_sar)::float8 as sar
        from orders where status = 'delivered' and updated_at >= ${since(p.days)} group by 1)
    select b.at at time zone ${zone} as at, coalesce(s.orders, 0)::int as orders, coalesce(s.sar, 0)::float8 as sar from b left join s using (at) order by b.at`;
};

export type ProductSales = { id: string; name: string; orders: number; sar: number; total: number; running: number };
/** Every product, so the ones that do not sell show too. `total` is since the store opened, and `running` counts subscriptions that work today. */
export const productSales = (days: number) => {
  const sql = db();
  return sql<ProductSales[]>`
    select p.id, p.name, coalesce(o.orders, 0)::int as orders, coalesce(o.sar, 0)::float8 as sar, coalesce(o.total, 0)::int as total, coalesce(s.running, 0)::int as running
    from products p
    left join (select product_id, count(*) as total, count(*) filter (where updated_at >= ${since(days)}) as orders, sum(price_sar) filter (where updated_at >= ${since(days)}) as sar
      from orders where status = 'delivered' group by 1) o on o.product_id = p.id
    left join (select product_id, count(*) as running from subscriptions where released_at is null and ends_at > now() group by 1) s on s.product_id = p.id
    where p.active or o.total > 0 order by orders desc, total desc, p.name`;
};

export type Part = { id: string; name: string; orders: number; sar: number };
/** The same sales split by where the money came from, and by what was sold. */
export async function parts(days: number): Promise<{ regions: Part[]; kinds: Part[]; deliveries: Part[] }> {
  const sql = db();
  const rows = await sql<{ region: string | null; regionName: string | null; kind: string | null; delivery: string | null; orders: number; sar: number }[]>`
    select r.id as region, r.name_ar as "regionName", o.kind, o.delivery, count(*)::int as orders, sum(o.price_sar)::float8 as sar
    from orders o left join regions r on r.id = o.region_id where o.status = 'delivered' and o.updated_at >= ${since(days)}
    group by grouping sets ((r.id, r.name_ar), (o.kind), (o.delivery)) order by orders desc`;
  const pick = (id: "region" | "kind" | "delivery") =>
    rows.filter((x) => x[id] !== null).map((x) => ({ id: x[id]!, name: (id === "region" ? x.regionName : x[id])!, orders: x.orders, sar: x.sar }));
  return { regions: pick("region"), kinds: pick("kind"), deliveries: pick("delivery") };
}

/** From receipt to delivery, and what never became a sale. */
export async function service(days: number) {
  const sql = db();
  const [[speed], [lost]] = await Promise.all([
    sql<{ middle: number | null; late: number; n: number }[]>`
      select percentile_cont(0.5) within group (order by m)::float8 as middle, count(*) filter (where m > 30)::int as late, count(m)::int as n from (
        select extract(epoch from o.updated_at - (select max(submitted_at) from receipts where order_id = o.id)) / 60 as m
        from orders o where o.status = 'delivered' and o.updated_at >= ${since(days)}) t`,
    sql<{ n: number }[]>`
      select count(*)::int as n from orders where updated_at >= ${since(days)}
        and (status in ('cancelled', 'expired') or (status = 'awaiting_payment' and expires_at <= now()))`,
  ]);
  return { ...speed, lost: lost.n };
}

/** How the store stands at this moment, whatever the period. */
export async function standing() {
  const [s] = await db()<{ running: number; ending: number; used: number; seats: number }[]>`
    select (select count(*)::int from subscriptions where released_at is null and ends_at > now()) as running,
      (select count(*)::int from subscriptions where released_at is null and ends_at > now() and ends_at < now() + interval '3 days') as ending,
      (select count(*)::int from subscriptions s join accounts a on a.id = s.account_id where s.released_at is null and a.status = 'active') as used,
      (select coalesce(sum(seats), 0)::int from accounts where status = 'active') as seats`;
  return s;
}
