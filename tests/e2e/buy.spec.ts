import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";

/** Needs the local database with example data: npm run db:demo */
const picture = () => sharp({ create: { width: 900, height: 1600, channels: 3, background: "#ddd" } }).png().toBuffer();
const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
/** On phones the search is a button until it is opened. */
const openSearch = async (page: Page) => {
  const button = page.getByRole("button", { name: "فتح البحث" });
  if (await button.isVisible()) await button.click();
};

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
  await openSearch(page);
  await page.getByLabel("ابحث عن اشتراك").fill("لايوجد");
  await expect(page.getByText("لم نجد اشتراكًا بهذا الاسم.")).toBeVisible();
  await page.getByLabel("ابحث عن اشتراك").fill("chat");
  await page.getByRole("link", { name: /ChatGPT/ }).click();

  await expect(page.getByRole("heading", { name: "ChatGPT" })).toBeVisible();
  await page.getByText("3 أشهر").first().click();
  await expect(page.locator("aside .act:visible")).toContainText("38,250 ر.ي");
  await page.getByText("تفعيل على بريدك").first().click();
  await expect(page.locator("aside .act:visible")).toContainText("95,625 ر.ي");
  await noOverflow(page);
  await shot("2-product");
  await page.getByRole("button", { name: "متابعة إلى الدفع" }).click();

  await expect(page).toHaveURL(/\/ar\/order\/[\w-]{56}$/);
  await expect(page.locator(".pay-to:visible")).toContainText("95,625 ر.ي");
  await noOverflow(page);
  await page.getByRole("button", { name: "متابعة لإرفاق السند" }).click();
  await page.getByRole("button", { name: "إرسال السند" }).click();
  await expect(page.getByText("بقيت 4 حقول لم تكتمل.")).toBeVisible();
  await noOverflow(page);
  await shot("3-pay-errors");
  await page.getByRole("button", { name: "العودة للتحويل" }).click();
  await page.getByLabel("من أين تدفع؟").selectOption("aed");
  await expect(page.locator(".pay-to:visible")).toContainText("220.50 د.إ");
  await page.getByRole("button", { name: "متابعة لإرفاق السند" }).click();
  await page.locator("#file").setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: await picture() });
  await page.getByLabel("رقم العملية في السند").fill("٧٧١٢٠٤٥٨");
  await page.getByLabel("البريد الذي نفعّل عليه الاشتراك").fill("buyer@example.com");
  await page.getByLabel("رقم واتساب مع مفتاح الدولة").fill("+967 771 234 567");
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
  await expect(page.getByRole("heading", { name: "Transfer the amount" })).toBeVisible();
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
  const choose = async (name: string) => {
    await page.getByRole("button", { name: "المظهر" }).click();
    await page.getByRole("menuitemradio", { name }).click();
  };
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/ar");
  await expect(html).toHaveAttribute("data-theme", "light");
  await page.emulateMedia({ colorScheme: "dark" }); // the device changes while the store follows it
  await expect(html).toHaveAttribute("data-theme", "dark");
  await choose("فاتح");
  await expect(html).toHaveAttribute("data-theme", "light");
  await page.goto("/ar/p/netflix");
  await expect(html).toHaveAttribute("data-theme", "light"); // remembered, whatever the device says
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "light");
  await expect(page.getByRole("heading", { name: "Netflix" })).toBeVisible(); // the header is drawn again with it
  await choose("حسب الجهاز");
  await expect(html).toHaveAttribute("data-theme", "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(html).toHaveAttribute("data-theme", "light");
});

test("search, the pay-from choice and the sections work from anywhere", async ({ page }, info) => {
  await page.goto("/ar/p/netflix");
  await page.getByLabel("أدفع من").selectOption("ade");
  await openSearch(page);
  await page.getByLabel("ابحث عن اشتراك").fill("canva");
  await page.getByLabel("ابحث عن اشتراك").press("Enter");
  await expect(page).toHaveURL(/\/ar\/subscriptions$/);
  const results = page.getByRole("heading", { name: "نتائج البحث" });
  const sections = page.getByRole("group", { name: "الأقسام", exact: true });
  await expect(results).toBeVisible();
  // The results are not left behind the sections bar, and the search stays on screen.
  await expect(page.getByRole("searchbox")).toBeInViewport();
  await page.getByRole("searchbox").press("Enter");
  await expect.poll(async () => (await results.boundingBox())!.y - (await sections.boundingBox())!.y).toBeGreaterThan(0);
  await expect(results).toBeInViewport();
  await expect(page.getByRole("link", { name: /Canva/ })).toContainText("ر.ي");
  const from = page.getByLabel("أدفع من").filter({ visible: true });
  if (info.project.name !== "phone") await expect(from).toHaveValue("ade");
  await page.getByRole("button", { name: "مسح البحث" }).click();
  await expect(page.getByRole("heading", { name: "كل الاشتراكات" })).toBeVisible();
  // On phones the open field stands in for the rest of the bar, the pay-from choice with it.
  if (info.project.name === "phone") await page.getByRole("button", { name: "إغلاق البحث" }).click();
  await expect(from).toHaveValue("ade");
  await page.goto("/ar");
  await expect(page.getByRole("heading", { name: "اشتراكات مختارة" })).toBeVisible();
  await page.getByRole("link", { name: "تصفّح الاشتراكات" }).click();
  await expect(page).toHaveURL(/\/ar\/subscriptions$/);
  await expect(sections).toBeInViewport();
  const bar = page.getByRole("navigation", { name: "التنقل السفلي" });
  const under = async () => { const top = (await page.locator(".bar .top:visible").boundingBox())!; return (await sections.boundingBox())!.y - top.y - top.height; };
  await expect.poll(under).toBeLessThan(1); // right under the bar at the top, with the glide there over
  expect(await under()).toBeGreaterThanOrEqual(0); // and not behind it
  await page.getByRole("button", { name: "التعلّم" }).click();
  await expect(page.getByRole("heading", { name: "التعلّم" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Duolingo/ })).toBeVisible();

  if (info.project.name === "phone") {
    await expect(bar.getByRole("link", { name: "الاشتراكات" })).toHaveAttribute("aria-current", "page");
    await bar.getByRole("link", { name: "طلباتي" }).click();
    await expect(page.getByRole("heading", { name: "طلباتي" })).toBeVisible();
  } else await expect(bar).toBeHidden();

  await page.goto("/ar/p/netflix");
  await page.getByRole("link", { name: "English" }).click();
  await expect(page).toHaveURL(/\/en\/p\/netflix$/);
});

test("every product with a logo has its picture", async ({ page, request }) => {
  await page.goto("/ar/subscriptions");
  const pictures = await page.locator(".cards .card img").evaluateAll((all) => all.map((i) => i.getAttribute("src")!));
  expect(pictures.length).toBeGreaterThan(50);
  for (const src of pictures) expect((await request.get(src)).status(), src).toBe(200);
});

test("the first plan buttons are on screen, and view all lists everything", async ({ page }, info) => {
  const phone = info.project.name === "phone";
  await page.goto("/ar");
  // Nothing has been scrolled: the whole first row ends above the fold, and above the phone's bar.
  const limit = phone ? (await page.getByRole("navigation", { name: "التنقل السفلي" }).boundingBox())!.y : page.viewportSize()!.height;
  for (let i = 0; i < (phone ? 2 : 4); i++) {
    const box = (await page.locator(".cards .go").nth(i).boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(limit);
  }
  const sections = page.getByRole("group", { name: "الأقسام", exact: true });
  const viewAll = page.getByRole("link", { name: /^عرض الكل/ });
  const total = Number((await viewAll.textContent())!.match(/\d+/)![0]);
  await viewAll.press("Enter");
  await expect(page).toHaveURL(/\/ar\/subscriptions$/);
  await expect(page.getByRole("heading", { name: "كل الاشتراكات" })).toBeInViewport();
  await expect(page.locator(".cards:visible .card")).toHaveCount(total);
  await expect(sections.getByRole("button", { name: "الكل", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("every section can be reached by keyboard, and by the end buttons on narrower screens", async ({ page }, info) => {
  await page.goto("/ar");
  const sections = page.getByRole("group", { name: "الأقسام", exact: true });
  const first = sections.getByRole("button", { name: "المختارة" });
  const last = sections.getByRole("link", { name: "البرامج" });
  await first.focus();
  for (let i = 0; i < 9; i++) {
    await page.keyboard.press("Tab");
    await expect(page.locator(":focus")).toBeInViewport({ ratio: 0.99 });
  }
  await expect(last).toBeFocused();
  if (info.project.name === "phone") return;

  // The home page's row holds them all from 1024 on in Arabic; an upright tablet still needs the buttons.
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.reload();
  const more = page.getByRole("button", { name: "مزيد من الأقسام" });
  await expect(last).not.toBeInViewport({ ratio: 0.99 });
  await more.click();
  await expect(last).toBeInViewport({ ratio: 0.99 });
  await expect(more).toHaveAttribute("aria-disabled", "true");
  await page.getByRole("button", { name: "الأقسام السابقة" }).click();
  await expect(first).toBeInViewport({ ratio: 0.99 });
});
