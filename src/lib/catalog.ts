import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "./db";

export type Delivery = "shared" | "email";
export type Option = { id: number; delivery: Delivery; months: number; price: number };
export type Product = {
  id: string; name: string; category: string; taglineAr: string | null; taglineEn: string | null;
  featured: number | null;
  /** Paid and delivered orders since the store opened, renewals included. */
  sold: number;
  options: Option[];
};
export type Region = {
  id: string; nameAr: string; nameEn: string; symbolAr: string; symbolEn: string; decimals: number; rate: number;
};
export type Catalog = { categories: { id: string; nameAr: string; nameEn: string }[]; products: Product[]; regions: Region[] };

/** Everything the public pages show. Cached, so visitors do not reach the database. */
export async function getCatalog(): Promise<Catalog> {
  "use cache";
  cacheLife({ stale: 60, revalidate: 300, expire: 86400 });
  cacheTag("catalog");
  const sql = db();
  const [categories, products, regions] = await Promise.all([
    sql<Catalog["categories"]>`select id, name_ar as "nameAr", name_en as "nameEn" from categories order by sort`,
    sql<Product[]>`
      select p.id, p.name, p.category_id as category, p.tagline_ar as "taglineAr", p.tagline_en as "taglineEn",
        p.featured_rank as featured,
        (select count(*)::int from orders where product_id = p.id and status = 'delivered') as sold,
        coalesce(json_agg(json_build_object('id', o.id, 'delivery', o.delivery, 'months', o.months, 'price', o.price_sar)
          order by o.delivery desc, o.months) filter (where o.id is not null and p.in_stock), '[]') as options
      from products p join categories c on c.id = p.category_id
      left join product_options o on o.product_id = p.id and o.active
      where p.active group by p.id, c.sort order by c.sort, p.sort`,
    sql<Region[]>`
      select id, name_ar as "nameAr", name_en as "nameEn", symbol_ar as "symbolAr", symbol_en as "symbolEn",
        decimals, rate::float8 as rate
      from regions where active and rate is not null order by sort`,
  ]);
  return { categories: [...categories], products: [...products], regions: [...regions] };
}
