import type { Catalog, Product, Region } from "./catalog";
import type { Lang } from "./i18n";

/** Regions as one language shows them, without what the page does not need. */
export const viewRegions = (regions: Region[], lang: Lang) =>
  regions.map((r) => ({
    id: r.id, rate: r.rate, decimals: r.decimals,
    name: lang === "ar" ? r.nameAr : r.nameEn, symbol: lang === "ar" ? r.symbolAr : r.symbolEn,
  }));

/** Products as a card shows them. */
export const viewItems = (products: Product[]) =>
  products.map((p) => {
    const kinds = new Set(p.options.map((o) => o.delivery));
    return {
      id: p.id, name: p.name, category: p.category, featured: p.featured, sold: p.sold, many: p.options.length > 1,
      from: p.options.length ? Math.min(...p.options.map((o) => o.price)) : null,
      kind: kinds.size === 2 ? "both" as const : [...kinds][0] ?? ("none" as const),
    };
  });

export const viewCategories = (categories: Catalog["categories"], lang: Lang) => categories.map((c) => ({ id: c.id, name: lang === "ar" ? c.nameAr : c.nameEn }));
