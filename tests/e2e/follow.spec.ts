import { createCipheriv, randomBytes } from "node:crypto";
import { loadEnvConfig } from "@next/env";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import sharp from "sharp";

/**
 * After the sale: a paid replacement and a renewal are told apart, the list and the order's page say the same, and a stopped account is never shown.
 * Needs the local database with example data, and the same DATABASE_URL and CREDENTIALS_KEY as the server. It removes what it makes. Nothing leaves this machine.
 */
const url = process.env.DATABASE_URL ?? "postgres://postgres@localhost:5433/tam";
if (!["localhost", "127.0.0.1"].includes(new URL(url).hostname)) throw new Error("These tests write example orders: use a local database");
if (!process.env.CREDENTIALS_KEY) loadEnvConfig(process.cwd(), false, { info() {}, error: console.error });
const sql = postgres(url, { max: 1 });
const made = new Set<string>();
test.afterEach(async () => {
  const ids = [...made];
  const subs = (await sql`select distinct subscription_id::int as id from orders where id = any(${ids}::uuid[]) and subscription_id is not null`).map((s) => s.id as number);
  await sql`update orders set subscription_id = null where id = any(${ids}::uuid[])`;
  await sql`delete from subscriptions where id = any(${subs})`;
  await sql`delete from orders where id = any(${ids}::uuid[])`;
  await sql`delete from accounts where label like 'e2e-%' and not exists (select 1 from subscriptions where account_id = accounts.id)`;
  made.clear();
});
test.afterAll(() => sql.end());

/** As the store seals them. */
function seal(value: unknown) {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", Buffer.from(process.env.CREDENTIALS_KEY!, "base64"), iv);
  const body = Buffer.concat([c.update(JSON.stringify(value), "utf8"), c.final()]);
  return `v1.${Buffer.concat([iv, c.getAuthTag(), body]).toString("base64url")}`;
}
async function account(password: string) {
  const [a] = await sql`insert into accounts (product_id, label, secret, seats) values ('chatgpt', ${`e2e-${randomBytes(6).toString("hex")}`},
    ${seal({ login: "shared@example.test", password, note: "" })}, 5) returning id::int`;
  return a.id as number;
}
const idOf = (link: string) => /order\/([0-9a-f]{32})/.exec(link)![1].replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
/** An order that was delivered 12 days ago, with 18 of its 30 days left. */
async function delivered(page: Page, delivery: "shared" | "email", accountId: number | null = null) {
  await page.goto("/ar/p/chatgpt");
  await page.locator("label.type:visible", { hasText: delivery === "shared" ? "حساب مشترك" : "حساب خاص" }).click();
  await page.getByRole("button", { name: "متابعة إلى الدفع" }).click();
  await expect(page).toHaveURL(/\/order\/[\w-]{56}$/);
  const link = new URL(page.url()).pathname, id = idOf(link);
  made.add(id);
  const [s] = await sql`
    insert into subscriptions (product_id, product_name, delivery, account_id, starts_at, ends_at, price_sar, price_days, lang, customer_phone, customer_email, last_order_id)
    select product_id, product_name, delivery, ${accountId}, now() - interval '12 days', now() + interval '18 days', price_sar, 30, lang, '+967771234567', ${delivery === "email" ? "now@example.test" : null}, id
    from orders where id = ${id} returning id::int, ends_at`;
  await sql`update orders set status = 'delivered', ip_hash = null, subscription_id = ${s.id}, customer_phone = '+967770000000', customer_email = ${delivery === "email" ? "old@example.test" : null} where id = ${id}`;
  return { link, id, sub: s.id as number, ends: s.ends_at as Date };
}
const day = (d: Date, lang: string) => new Intl.DateTimeFormat(lang === "ar" ? "ar-u-nu-latn-ca-gregory" : "en-GB", { timeZone: "Asia/Riyadh", day: "numeric", month: "long", year: "numeric" }).format(d);
const later = (d: Date, days: number) => new Date(d.getTime() + days * 86_400_000);
const main = (page: Page) => page.locator("main:visible");
const title = (page: Page) => page.getByRole("heading", { level: 1 }).filter({ visible: true });

test("a paid replacement with 18 of 30 days left starts 30 new days, and is never shown as a renewal", async ({ page }) => {
  const { link, id, sub, ends } = await delivered(page, "shared", await account("first-password"));
  const [swap] = await sql`
    insert into orders (product_id, product_name, delivery, months, price_sar, rates, region_id, kind, subscription_id, term_days, customer_phone)
    select product_id, product_name, delivery, months, 12, rates, 'san', 'replacement', ${sub}, 30, customer_phone from orders where id = ${id} returning id`;
  made.add(swap.id);
  const words = {
    ar: { kind: "استبدال مدفوع", go: "متابعة طلب الاستبدال", term: "30 يومًا من لحظة التفعيل", left: "18 يومًا", price: "1,680 ر.ي", renew: /تجديد/, track: "طلب الاستبدال المدفوع", open: "له طلب استبدال مفتوح" },
    en: { kind: "Paid replacement", go: "Continue your replacement", term: "30 days from activation", left: "18 days", price: "1,680 YER", renew: /renew/i, track: "Your paid replacement", open: "It has an open replacement" },
  };
  let pay = "";
  for (const lang of ["en", "ar"] as const) {
    const w = words[lang];
    await page.goto(link.replace("/ar/", `/${lang}/`));
    await expect(main(page)).toContainText(w.term);
    await expect(main(page)).toContainText(w.left);
    await expect(main(page)).toContainText(w.price);
    await expect(main(page)).toContainText(day(ends, lang)); // the end stays as it is until then
    await expect(main(page)).not.toContainText(day(later(ends, 30), lang)); // 48 days
    await expect(main(page)).not.toContainText(w.renew);
    await expect(main(page).locator("form").filter({ hasText: w.renew })).toHaveCount(0);

    await page.getByRole("link", { name: w.go }).click();
    await expect(page.locator(".pay-kind:visible")).toHaveText(w.kind); // before any transfer
    await expect(page.locator(".pay-follow:visible")).toContainText(w.left);
    await expect(page.locator(".pay-order:visible")).toContainText(w.term);
    await expect(page.locator(".pay-order:visible")).toContainText(w.price);
    await expect(main(page)).not.toContainText(day(later(ends, 30), lang));
    await expect(main(page)).not.toContainText(w.renew);
    pay = new URL(page.url()).pathname;

    await page.goto(`/${lang}/orders`);
    await expect(page.locator(".post-list:visible")).toContainText(w.open);
  }
  for (const [status, lang] of [["reviewing", "ar"], ["activating", "en"]] as const) {
    await sql`update orders set status = ${status}, amount = 1680 where id = ${swap.id}`;
    await page.goto(pay.replace("/ar/", `/${lang}/`));
    await expect(main(page).getByRole("heading", { name: words[lang].track })).toBeVisible();
    await expect(page.locator(".post-kind:visible")).toHaveText(words[lang].kind);
    await expect(main(page)).toContainText(words[lang].left);
    await expect(main(page)).not.toContainText(day(later(ends, 30), lang));
    await expect(main(page)).not.toContainText(words[lang].renew);
  }
});

test("a renewal says what it adds while the plan runs, and that it starts at activation once it ended", async ({ page }) => {
  const { link, sub, ends } = await delivered(page, "shared", await account("first-password"));
  await page.goto(link);
  await expect(main(page)).toContainText(day(later(ends, 30), "ar"));
  await page.getByRole("button", { name: "تجديد الاشتراك" }).click();
  await expect(page.locator(".pay-kind:visible")).toHaveText("تجديد");
  const renewal = new URL(page.url()).pathname;
  made.add(idOf(renewal));
  await expect(page.locator(".pay-follow:visible")).toContainText(`تُضاف 30 يومًا إلى اشتراكك الحالي، فينتهي في ${day(later(ends, 30), "ar")}`);
  await sql`update subscriptions set ends_at = now() - interval '1 hour' where id = ${sub}`;
  await page.goto(renewal);
  await expect(page.locator(".pay-follow:visible")).toContainText("فتبدأ 30 يومًا جديدة من لحظة التفعيل");
  await expect(page.locator(".pay-follow:visible")).not.toContainText("تُضاف");
  // The same order again, not a second one.
  await page.goto(link);
  await page.getByRole("link", { name: "متابعة طلب التجديد" }).click();
  await expect(page).toHaveURL(new RegExp(`${renewal}$`));
  expect(await sql`select 1 from orders where subscription_id = ${sub} and kind <> 'new'`).toHaveLength(1);
});

test("the list and the order's page say the same at every turn of a plan, in both languages", async ({ page }) => {
  const working = await account("first-password"), other = await account("second-password");
  const { link, id, sub } = await delivered(page, "shared", working);
  const turns: [string, string, string, () => Promise<unknown>][] = [
    ["ready", "اشتراكك جاهز", "Your subscription is ready", async () => {}],
    ["reported", "بلاغك قيد المتابعة", "We’re checking your report", () => sql`update subscriptions set problem_at = now() where id = ${sub}`],
    ["banned, not moved yet", "نجهّز حسابك البديل", "Preparing your replacement", () => sql`update accounts set status = 'banned' where id = ${working}`],
    ["no seat was free", "نجهّز حسابك البديل", "Preparing your replacement", () => sql`update subscriptions set account_id = null, problem_at = null, waiting_since = now() where id = ${sub}`],
    ["moved", "اشتراكك جاهز", "Your subscription is ready", () => sql`update subscriptions set account_id = ${other}, waiting_since = null where id = ${sub}`],
    ["renewed", "اشتراكك جاهز", "Your subscription is ready", () => sql`update subscriptions set ends_at = ends_at + interval '30 days' where id = ${sub}`],
    ["ended", "انتهى اشتراكك", "Your plan has ended", () => sql`update subscriptions set ends_at = now() - interval '1 day' where id = ${sub}`],
    ["ended, the seat is free again", "انتهى اشتراكك", "Your plan has ended", () => sql`update subscriptions set released_at = now() where id = ${sub}`],
  ];
  const [{ number }] = await sql`select number::int from orders where id = ${id}`;
  for (const [what, ar, en, change] of turns) {
    await change();
    const [{ ends_at }] = await sql`select ends_at from subscriptions where id = ${sub}`;
    for (const [lang, name] of [["ar", ar], ["en", en]] as const) {
      await page.goto(`/${lang}/orders`);
      const row = page.locator(".post-list:visible li").filter({ hasText: `T-${number}` });
      await expect(row.locator(".post-state"), what).toContainText(name);
      await expect(row.locator(".post-state"), what).toContainText(day(ends_at, lang));
      await expect(row.locator(".post-kind"), what).toHaveText(lang === "ar" ? "اشتراك جديد" : "New plan");
      await page.goto(link.replace("/ar/", `/${lang}/`));
      await expect(title(page), what).toHaveText(name);
      await expect(page.locator(".post-ticket:visible"), what).toContainText(day(ends_at, lang));
      await expect(page.locator(".post-ticket:visible .post-kind"), what).toHaveText(lang === "ar" ? "اشتراك جديد" : "New plan");
      await expect(page.locator(".post-access:visible"), what).toHaveCount(/wait|banned|no seat|ended/.test(what) ? 0 : 1);
    }
  }
});

test("a banned account leaves the page before the customer is moved, and only the new one is shown after", async ({ page }) => {
  const first = await account("first-password"), second = await account("second-password");
  const { link, sub } = await delivered(page, "shared", first);
  const sent: string[] = [];
  page.on("response", async (r) => { if (r.url().includes("/order/")) sent.push(await r.text().catch(() => "")); });
  const show = page.getByRole("button", { name: "إظهار البيانات" });
  await page.goto(link);
  await show.click();
  await expect(page.getByText("first-password")).toBeVisible();
  await sql`update accounts set status = 'banned' where id = ${first}`;
  sent.length = 0;
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); // the customer comes back to the page
  await expect(title(page)).toHaveText("نجهّز حسابك البديل");
  await expect(page.getByText("first-password")).toHaveCount(0);
  await expect(show).toHaveCount(0);

  // A page that was open from before asks the server, and gets nothing.
  await sql`update accounts set status = 'active' where id = ${first}`;
  await page.goto(link);
  await expect(show).toBeEnabled();
  await sql`update accounts set status = 'banned' where id = ${first}`;
  sent.length = 0;
  await show.click();
  await expect(title(page)).toHaveText("نجهّز حسابك البديل");
  expect(sent.join("")).not.toContain("first-password");
  expect(sent.length).toBeGreaterThan(0);

  await sql`update subscriptions set account_id = ${second} where id = ${sub}`;
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await show.click();
  await expect(page.getByText("second-password")).toBeVisible();
  await expect(page.getByText("first-password")).toHaveCount(0);
  // Left and come back to, it is closed again.
  await page.locator(".orders-link:visible, .tabbar:visible a[href='/ar/orders']").first().click();
  await expect(title(page)).toHaveText("طلباتي");
  await page.goBack();
  await expect(show).toBeVisible();
  await expect(page.getByText("second-password")).toHaveCount(0);
});

test("a missing subscription phone keeps the renewal phone and never replaces the current email", async ({ page }) => {
  const { link, sub } = await delivered(page, "email");
  await sql`update subscriptions set customer_phone = null where id = ${sub}`;
  await page.goto(link);
  await page.getByRole("button", { name: "تجديد الاشتراك" }).click();
  await expect(page.locator(".pay-kind:visible")).toHaveText("تجديد");
  made.add(idOf(new URL(page.url()).pathname));
  await page.getByRole("button", { name: "متابعة لإرفاق السند" }).click();
  await expect(page.locator("#phone:visible")).toHaveValue("+967770000000");
  await expect(page.locator("#email:visible")).toHaveValue("now@example.test");
});

test("a renewal from an old link goes to the plan's email and phone of today, and a changed email is confirmed", async ({ page }) => {
  const { link, sub } = await delivered(page, "email"); // the order has old@, the plan has now@
  await page.goto(link);
  await page.getByRole("button", { name: "تجديد الاشتراك" }).click();
  await expect(page.locator(".pay-kind:visible")).toHaveText("تجديد");
  const renewal = new URL(page.url()).pathname, id = idOf(renewal);
  made.add(id);
  await page.getByRole("button", { name: "متابعة لإرفاق السند" }).click();
  const email = page.locator("#email:visible"), sure = page.locator("#sure:visible"), send = page.getByRole("button", { name: "إرسال السند" });
  await expect(email).toHaveValue("now@example.test");
  await expect(page.locator("#phone:visible")).toHaveValue("+967771234567");
  await expect(sure).toHaveCount(0);

  const buffer = await sharp({ create: { width: 300, height: 500, channels: 3, background: "#dfe7dd" } }).png().toBuffer();
  await page.locator("#file:visible").setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer });
  await page.locator("#tx:visible").fill(`TX${Date.now()}`);
  await email.fill("next@example.test");
  await expect(page.locator(".pay-sure:visible")).toContainText("now@example.test");
  let asked = 0;
  page.on("request", (r) => { if (r.url().includes("/api/orders/")) asked++; });
  await send.click();
  await expect(page.locator("#sure-error:visible")).toBeVisible();
  await expect(sure).toBeFocused();
  expect(asked).toBe(0);
  await sure.check();
  await email.fill("third@example.test"); // another change asks again
  await expect(sure).not.toBeChecked();
  await sure.check();
  // Without the confirmation the server refuses it too.
  const refused = await page.request.post(`/api/orders/${renewal.split("/").pop()}/receipt`, {
    multipart: { file: { name: "r.png", mimeType: "image/png", buffer }, region: "san", wallet: String((await sql`select id::int from wallets where active and 'san' = any(region_ids) order by sort, id`)[0].id), tx: "TX99887766", phone: "+967771234567", email: "third@example.test", consent: "0" },
  });
  expect([refused.status(), await refused.json()]).toEqual([409, { error: "emailChange" }]);
  await send.click();
  await expect(title(page)).toHaveText("وصلنا سندك");
  expect((await sql`select customer_email as email, status from orders where id = ${id}`)[0]).toMatchObject({ email: "third@example.test", status: "reviewing" });
  expect(await sql`select 1 from orders where subscription_id = ${sub} and kind <> 'new'`).toHaveLength(1);
});
