import type { Region } from "./catalog";
import type { Lang } from "./i18n";

/** Regions as one language shows them, without what the page does not need. */
export const viewRegions = (regions: Region[], lang: Lang) =>
  regions.map((r) => ({
    id: r.id, rate: r.rate, decimals: r.decimals,
    name: lang === "ar" ? r.nameAr : r.nameEn, symbol: lang === "ar" ? r.symbolAr : r.symbolEn,
  }));
