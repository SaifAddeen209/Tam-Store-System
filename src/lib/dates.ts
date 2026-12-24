import type { Lang } from "./i18n";

const zone = "Asia/Riyadh"; // the same clock as Yemen, Kuwait, Qatar and Bahrain
export const DAY = 86_400_000;

export const showDate = (d: Date, lang: Lang = "ar") =>
  new Intl.DateTimeFormat(lang === "ar" ? "ar-u-nu-latn-ca-gregory" : "en-GB", { timeZone: zone, day: "numeric", month: "long", year: "numeric" }).format(d);
export const showTime = (d: Date) =>
  new Intl.DateTimeFormat("ar-u-nu-latn-ca-gregory", { timeZone: zone, day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }).format(d);
/** The calendar day, as YYYY-MM-DD. */
export const dayOf = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(d);
/** Calendar days from now to `d`: 0 is today, 1 is tomorrow. */
export const daysUntil = (d: Date, now = new Date()) => Math.round((Date.parse(dayOf(d)) - Date.parse(dayOf(now))) / DAY);
export const addDays = (d: Date, days: number) => new Date(d.getTime() + days * DAY);

export const arCount = (n: number, one: string, two: string, few: string, many: string) =>
  n === 1 ? one : n === 2 ? two : n >= 3 && n <= 10 ? `${n} ${few}` : `${n} ${many}`;
export const arDays = (n: number) => arCount(n, "يوم واحد", "يومان", "أيام", "يومًا");
export const inDays = (n: number) => (n < 0 ? `قبل ${arDays(-n)}` : n === 0 ? "اليوم" : n === 1 ? "غدًا" : `بعد ${n === 2 ? "يومين" : arDays(n)}`);
