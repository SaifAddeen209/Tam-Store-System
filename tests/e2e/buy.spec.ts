import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";

/** Needs the local database with example data: npm run db:demo */
const picture = () => sharp({ create: { width: 900, height: 1600, channels: 3, background: "#ddd" } }).png().toBuffer();
const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

test("a customer buys, sends the receipt and follows the order", async ({ page }, info) => {
  const problems: string[] = [];
  page.on("console", (m) => m.type() === "error" && problems.push(`${m.text()} ${m.location().url}`));
  page.on("pageerror", (e) => problems.push(String(e)));
  const shot = (n: string) => page.screenshot({ path: `test-results/shots/${info.project.name}-${n}.png`, fullPage: true });

  await page.goto("/");
  await expect(page).toHaveURL(/\/ar$/);
  await expect(page.getByRole("link", { name: /ChatGPT/ })).toContainText("4,200 ر.ي");
  await noOverflow(page);
  await shot("1-home");
  await page.getByLabel("أدفع من").selectOption("ade");
  await expect(page.getByRole("link", { name: /ChatGPT/ })).toContainText("12,750 ر.ي");
  await page.getByLabel("ابحث عن اشتراك").fill("لايوجد");
  await expect(page.getByText("لم نجد اشتراكًا بهذا الاسم.")).toBeVisible();
  await page.getByLabel("ابحث عن اشتراك").fill("chat");
  await page.getByRole("link", { name: /ChatGPT/ }).click();

  await expect(page.getByRole("heading", { name: "ChatGPT" })).toBeVisible();
  await page.getByText("3 أشهر").first().click();
  await expect(page.locator("aside:visible")).toContainText("38,250 ر.ي");
  await page.getByText("تفعيل على بريدك").first().click();
  await expect(page.locator("aside:visible")).toContainText("95,625 ر.ي");
  await noOverflow(page);
  await shot("2-product");
  await page.getByRole("button", { name: "متابعة إلى الدفع" }).click();

  await expect(page).toHaveURL(/\/ar\/order\/[\w-]{56}$/);
  await expect(page.locator(".pay-to:visible")).toContainText("95,625 ر.ي");
  await page.getByRole("button", { name: "إرسال السند" }).click();
  await expect(page.getByText("بقيت 4 حقول لم تكتمل.")).toBeVisible();
  await noOverflow(page);
  await shot("3-pay-errors");
  await page.getByLabel("من أين تدفع؟").selectOption("aed");
  await expect(page.locator(".pay-to:visible")).toContainText("220.50 د.إ");
  await page.locator("#file").setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: await picture() });
  await page.getByLabel("رقم العملية في السند").fill("٧٧١٢٠٤٥٨");
  await page.getByLabel("البريد الذي نفعّل عليه الاشتراك").fill("buyer@example.com");
  await page.getByLabel("رقم واتساب، مع مفتاح الدولة").fill("+967 771 234 567");
  await shot("4-pay-ready");
  await page.getByRole("button", { name: "إرسال السند" }).click();

  await expect(page.getByRole("heading", { name: "وصلنا سندك" })).toBeVisible();
  await expect(page.locator(".paper:visible")).toContainText("220.50 د.إ");
  await noOverflow(page);
  await shot("5-review");
  const order = page.url();
  await page.getByRole("link", { name: "طلباتي" }).click();
  await expect(page.getByRole("link", { name: /ChatGPT/ })).toContainText("وصلنا سندك");
  await shot("6-orders");

  // The link works on another device; a changed link does not.
  const other = await page.context().browser()!.newContext();
  const guest = await other.newPage();
  await guest.goto(order);
  await expect(guest.getByRole("heading", { name: "وصلنا سندك" })).toBeVisible();
  await guest.goto(order.slice(0, -1) + (order.endsWith("A") ? "B" : "A"));
  await expect(guest.getByText("لم نجد هذه الصفحة")).toBeVisible();
  await guest.goto("/ar/orders");
  await expect(guest.getByText("لا توجد طلبات على هذا الجهاز.")).toBeVisible();
  await other.close();
  expect(problems).toEqual([]);
});

test("English works, and an unpaid order can be cancelled", async ({ page }, info) => {
  await page.goto("/en/p/netflix");
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await page.getByRole("button", { name: "Continue to payment" }).click();
  await expect(page.getByRole("heading", { name: "Transfer the amount and send the receipt" })).toBeVisible();
  await noOverflow(page);
  await page.screenshot({ path: `test-results/shots/${info.project.name}-7-en-pay.png`, fullPage: true });
  await page.getByRole("button", { name: "Cancel order" }).click();
  await expect(page.getByRole("heading", { name: "This order was cancelled" })).toBeVisible();
  await page.getByRole("link", { name: "New order" }).click();
  await expect(page.getByRole("heading", { name: "Netflix" })).toBeVisible();
});

test("fits a very small phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of ["/ar", "/en", "/ar/p/chatgpt", "/ar/p/adobe-creative-cloud", "/en/orders"]) {
    await page.goto(path);
    await noOverflow(page);
  }
});

test("day and night follow the device until the customer chooses", async ({ page }) => {
  const html = page.locator("html");
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/ar");
  await expect(html).toHaveAttribute("data-theme", "light");
  await page.getByRole("button", { name: "تبديل وضع النهار والليل" }).click();
  await expect(html).toHaveAttribute("data-theme", "dark");
  await page.goto("/ar/p/netflix");
  await expect(html).toHaveAttribute("data-theme", "dark");
});

test("every product with a logo has its picture", async ({ page, request }) => {
  await page.goto("/ar");
  await page.getByRole("button", { name: "كل الاشتراكات", exact: true }).click();
  const pictures = await page.locator(".cards .app img").evaluateAll((all) => all.map((i) => i.getAttribute("src")!));
  expect(pictures.length).toBeGreaterThan(50);
  for (const src of pictures) expect((await request.get(src)).status(), src).toBe(200);
});
