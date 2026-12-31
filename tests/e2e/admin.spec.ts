import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import sharp from "sharp";

/** Needs the local database with example data, and the same DATABASE_URL as the server. */
const url = process.env.DATABASE_URL ?? "postgres://postgres@localhost:5433/tam";
if (!["localhost", "127.0.0.1"].includes(new URL(url).hostname)) throw new Error("These tests write example orders: use a local database");
const sql = postgres(url, { max: 1 });
test.afterAll(() => sql.end());

const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

async function invite(role: string, name: string) {
  const token = randomBytes(32).toString("base64url");
  await sql`insert into staff (name, email, role, invite_hash, invite_expires_at)
    values (${name}, ${`${randomBytes(6).toString("hex")}@example.com`}, ${role}::staff_role, ${createHash("sha256").update(token).digest("base64url")}, now() + interval '1 hour')`;
  return `/admin/join/${token}`;
}
async function enter(page: Page, role: string, name: string) {
  await page.goto(await invite(role, name));
  await page.getByLabel("كلمة المرور، 10 خانات أو أكثر").fill("long-test-password");
  await page.getByLabel("كلمة المرور مرة أخرى").fill("long-test-password");
  await page.getByRole("button", { name: "حفظ والدخول" }).click();
  await expect(page.getByRole("navigation", { name: "أقسام اللوحة" })).toBeVisible();
}
async function buy(page: Page) {
  await page.goto("/ar/p/chatgpt");
  await page.getByRole("button", { name: "متابعة إلى الدفع" }).click();
  await expect(page).toHaveURL(/\/order\//);
  await pay(page);
  return page.url();
}
async function pay(page: Page) {
  const buffer = await sharp({ create: { width: 700, height: 1200, channels: 3, background: "#dfe7dd" } }).png().toBuffer();
  await page.getByRole("button", { name: "متابعة لإرفاق السند" }).click();
  await page.locator("#file:visible").setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer });
  await page.locator("#tx:visible").fill(`TX${Date.now()}`);
  await page.locator("#phone:visible").fill("+967771234567");
  await page.getByRole("button", { name: "إرسال السند" }).click();
  await expect(page.getByRole("heading", { name: "وصلنا سندك" })).toBeVisible();
}

test("a sale goes from receipt to delivery, a move and a renewal", async ({ page, browser }, info) => {
  test.setTimeout(120_000);
  await sql`update orders set status = 'cancelled' where status in ('reviewing', 'activating')`; // leftovers of earlier runs
  await sql`update subscriptions set released_at = now() where released_at is null`;
  await sql`update accounts set status = 'retired'`;
  const shot = (p: Page, n: string) => p.screenshot({ path: `test-results/shots/${info.project.name}-admin-${n}.png`, fullPage: true });
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(String(e)));
  page.on("console", (m) => m.type() === "error" && problems.push(`${m.text()} ${m.location().url}`));

  const phone = { viewport: info.project.use.viewport };
  const customer = await (await browser.newContext(phone)).newPage();
  const order = await buy(customer);

  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login$/);
  await enter(page, "manager", "المدير");
  await expect(page).toHaveURL(/\/admin\/overview$/);
  await noOverflow(page);
  await page.getByRole("link", { name: /سندات للمراجعة/ }).click();
  await expect(page).toHaveURL(/\/admin\/receipts$/);
  await noOverflow(page);
  await expect.poll(() => page.locator(".receipt img").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  await shot(page, "receipts");

  // Refuse, take it back, then accept.
  await page.getByText("رفض السند", { exact: true }).click();
  await page.getByRole("button", { name: "تأكيد الرفض" }).click();
  await expect(page.getByText("راجعت كل السندات.")).toBeVisible();
  await page.getByRole("button", { name: "تراجع" }).click();
  await page.getByRole("button", { name: "قبول والانتقال إلى التالي" }).click();
  await expect(page.getByText(/^قبلت سند/)).toBeVisible();

  const label = `GPT-${Date.now()}`;
  const add = async (name: string) => {
    await page.goto("/admin/accounts?p=chatgpt");
    await page.locator("#new-label").fill(name);
    await page.locator("#new-seats").fill("٥");
    await page.locator("#new-login").fill("shared@example.com");
    await page.locator("#new-password").fill(`secret-${name}`);
    await page.getByRole("button", { name: "إضافة الحساب" }).click();
    await expect(page.getByText(`أضفت الحساب ${name}.`)).toBeVisible();
  };
  await add(label);
  await page.goto("/admin/activate");
  await noOverflow(page);
  await shot(page, "activate");
  await page.getByRole("button", { name: "تم التفعيل" }).click();
  await expect(page.getByText(/وبدأ العد الآن/)).toBeVisible();
  await expect(page.getByRole("link", { name: "إبلاغه بواتساب" })).toHaveAttribute("href", /wa\.me\/967771234567/);

  await customer.goto(order);
  await expect(customer.getByRole("heading", { name: "اشتراكك جاهز" })).toBeVisible();
  expect(await customer.content()).not.toContain(`secret-${label}`);
  await customer.getByRole("button", { name: "إظهار البيانات" }).click();
  await expect(customer.getByText(`secret-${label}`)).toBeVisible();
  await noOverflow(customer);
  await shot(customer, "customer-ready");
  await customer.getByRole("button", { name: "الحساب لا يعمل؟ أبلغنا" }).click();
  await expect(customer.getByText("وصلنا بلاغك.")).toBeVisible();

  await add(`${label}-B`);
  await page.getByRole("link", { name: label, exact: true }).first().click();
  await page.getByRole("button", { name: "توقف الحساب أو حُظر" }).click();
  await expect(page.getByText("توجد مقاعد للجميع.")).toBeVisible();
  await noOverflow(page);
  await shot(page, "accounts");
  await page.getByRole("button", { name: "نقل المشترك الآن" }).click();
  await expect(page.getByText("وتاريخ الانتهاء ثابت.")).toBeVisible();
  await customer.reload();
  await customer.getByRole("button", { name: "إظهار البيانات" }).click();
  await expect(customer.getByText(`secret-${label}-B`)).toBeVisible();

  await customer.getByRole("button", { name: "تجديد الاشتراك" }).click();
  await expect(customer.getByRole("heading", { name: "تحويل المبلغ" })).toBeVisible();
  await pay(customer);

  for (const [path, title] of [["renewals", "التجديد"], ["orders", "الطلبات"], ["products", "المنتجات والأسعار"], ["products/chatgpt", "ChatGPT"], ["wallets", "المحافظ وأسعار الصرف"], ["reports", "الإحصائيات"], ["overview", "الرئيسية"], ["staff", "الموظفون"], ["log", "سجل العمليات"]]) {
    await page.goto(`/admin/${path}`);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await noOverflow(page);
    await shot(page, path.replace("/", "-"));
  }

  // The delivered sale is in today's numbers, and the chart reads out one hour at a time.
  await page.goto("/admin/reports?d=1");
  await expect(page.getByRole("row", { name: /ChatGPT/ }).first()).toBeVisible();
  const chart = page.getByRole("group", { name: /مبيعات اليوم بالساعة/ });
  await chart.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByText(/^الساعة /).first()).toBeVisible();
  await page.getByRole("button", { name: "الاشتراكات" }).click();
  await expect(page.locator(".read strong")).not.toContainText("ر.س");
  expect(problems).toEqual([]);
});

test("a new price reaches the store at once, and a large change asks first", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "changes shared prices, so it runs once");
  await enter(page, "manager", "المدير");
  await page.goto("/admin/products/quillbot");
  const save = async (price: string) => {
    await page.getByLabel("السعر (ر.س)").first().fill(price);
    await page.getByRole("button", { name: "حفظ السعر" }).first().click();
  };
  await save("9");
  await expect(page.getByText("حفظت السعر، وظهر في المتجر.")).toBeVisible();
  await page.goto("/ar/p/quillbot");
  await expect(page.locator("main:visible")).toContainText("1,260 ر.ي");
  await page.goto("/admin/products/quillbot");
  await save("90");
  await expect(page.getByText("تأكد منه.")).toBeVisible();
  await save("8");
  await expect(page.getByText("حفظت السعر، وظهر في المتجر.")).toBeVisible();
});

test("each role reaches only its own pages", async ({ page, request }) => {
  const [receipt] = await sql`select id from receipts order by id desc limit 1`;
  expect((await request.get(`/api/admin/receipts/${receipt?.id ?? 1}`)).status()).toBe(404);
  expect((await request.get("/api/cron")).status()).toBe(404);
  expect((await request.post("/api/telegram", { data: {} })).status()).toBe(404);

  await enter(page, "reviewer", "المراجع");
  for (const path of ["accounts", "activate", "products", "wallets", "log", "reports"]) {
    await page.goto(`/admin/${path}`);
    await expect(page).toHaveURL(/\/admin\/receipts$/);
  }
  await page.goto("/admin/orders");
  await page.locator("tbody a").first().click();
  await expect(page.getByRole("heading", { name: "ما حدث" })).toBeVisible();
  await expect(page.getByRole("link", { name: "صفحة العميل" })).toHaveCount(0);
  await page.getByRole("button", { name: "خروج" }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);

  await enter(page, "activator", "المفعّل");
  await expect(page).toHaveURL(/\/admin\/activate$/);
  if (receipt) expect((await page.request.get(`/api/admin/receipts/${receipt.id}`)).status()).toBe(404);
});
