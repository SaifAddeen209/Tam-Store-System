import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";
import postgres from "postgres";

/**
 * Choosing a plan. Needs the local database with example data, and the same DATABASE_URL as the server.
 * It adds products of its own, whose lengths differ from one type to the other, and takes them away at the end.
 */
const url = process.env.DATABASE_URL ?? "postgres://postgres@localhost:5433/tam";
if (!["localhost", "127.0.0.1"].includes(new URL(url).hostname)) throw new Error("These tests write example products and orders: use a local database");
const sql = postgres(url, { max: 1 });

type Delivery = "shared" | "email";
const prices: Record<string, [Delivery, number, number][]> = {
  uneven: [["shared", 1, 30], ["shared", 3, 85], ["email", 3, 210], ["email", 6, 400]],
  apart: [["shared", 1, 20], ["email", 3, 50]],
  single: [["email", 1, 60], ["email", 3, 170]],
  fixed: [["shared", 12, 250]],
  out: [["shared", 1, 10]],
  empty: [],
};
/** Phone and desktop may run side by side, so each has its own products. */
const id = (key: string) => `test-${key}-${test.info().project.name}`;

/** Changes made straight in the database show at once only after something is saved in the panel. */
async function showCatalog(page: Page) {
  const token = randomBytes(32).toString("base64url");
  await sql`insert into staff (name, email, role, invite_hash, invite_expires_at)
    values ('المدير', ${`${randomBytes(6).toString("hex")}@example.com`}, 'manager', ${createHash("sha256").update(token).digest("base64url")}, now() + interval '1 hour')`;
  await page.goto(`${test.info().project.use.baseURL}/admin/join/${token}`);
  await page.getByLabel("كلمة المرور، 10 خانات أو أكثر").fill("long-test-password");
  await page.getByLabel("كلمة المرور مرة أخرى").fill("long-test-password");
  await page.getByRole("button", { name: "حفظ والدخول" }).click();
  await expect(page.getByRole("navigation", { name: "أقسام اللوحة" })).toBeVisible();
  await page.goto(`${test.info().project.use.baseURL}/admin/products/netflix`);
  await page.getByRole("button", { name: "حفظ المنتج" }).click();
  await expect(page.getByText("حفظت Netflix.")).toBeVisible();
}
async function clear() {
  for (const key of Object.keys(prices)) {
    await sql`delete from orders where product_id = ${id(key)}`;
    await sql`delete from products where id = ${id(key)}`;
  }
}
test.beforeAll(async ({ browser }) => {
  await clear();
  for (const [key, options] of Object.entries(prices)) {
    await sql`insert into products (id, name, category_id, sort, in_stock) values (${id(key)}, ${`Test ${key}`}, 'ai', 900, ${key !== "out"})`;
    for (const [delivery, months, price] of options)
      await sql`insert into product_options (product_id, delivery, months, price_sar) values (${id(key)}, ${delivery}, ${months}, ${price})`;
  }
  const page = await browser.newPage();
  await showCatalog(page);
  await page.close();
});
test.afterAll(async ({ browser }) => {
  await clear();
  const page = await browser.newPage();
  await showCatalog(page);
  await page.close();
  await sql.end();
});

const optionId = async (product: string, delivery: Delivery, months: number) =>
  (await sql<{ id: number }[]>`select id::int from product_options where product_id = ${product} and delivery = ${delivery} and months = ${months} and active`)[0].id;
const names = { shared: "حساب مشترك", email: "حساب خاص" };
const type = (page: Page, delivery: Delivery) => page.getByRole("radio", { name: new RegExp(`^${names[delivery]}`) });
const length = (page: Page, days: number) => page.getByRole("radio", { name: new RegExp(` ${days} يومًا$`) });
/** Presses the whole label, as a customer does. */
async function choose(radio: Locator) {
  await radio.locator("xpath=ancestor::label").click();
  await expect(radio).toBeChecked();
}
const payFrom = (page: Page, region: string) => page.getByLabel("أدفع من").filter({ visible: true }).selectOption(region);
const summary = (page: Page) => page.getByRole("complementary", { name: "طلبك" });
const payButton = (page: Page) => page.getByRole("button", { name: "متابعة إلى الدفع" });
const sent = (page: Page) => page.locator("form.product-form:visible input[name=option]");
const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

/** Presses the button, and gives back what the browser sent. */
async function pay(page: Page) {
  const posted = page.waitForRequest((r) => r.method() === "POST");
  await payButton(page).click();
  const body = (await posted).postData() ?? "";
  const field = (name: string) => [...body.matchAll(new RegExp(`name="(?:_\\d+_)?${name}"\\r\\n\\r\\n([^\\r]*)`, "g"))].map((m) => m[1]);
  await expect(page).toHaveURL(/\/order\/[\w-]{56}$/);
  await expect(page.locator(".pay-to:visible")).toBeVisible();
  return { option: field("option"), region: field("region") };
}
/** The order that is open on the page. Its address starts with its id. */
const openOrder = async (page: Page) =>
  (await sql`select delivery, months, price_sar::float8 as price, region_id as region, term_days as days from orders
    where id = ${/order\/([0-9a-f]{32})/.exec(page.url())![1]}::uuid`)[0];

test("both prices, the total and the option follow the length and the region at once", async ({ page }) => {
  const product = id("uneven");
  await page.goto(`/ar/p/${product}`);
  const expected = {
    san: { 30: ["4,200", null], 90: ["11,900", "29,400"], 180: [null, "56,000"] },
    ade: { 30: ["12,750", null], 90: ["36,125", "89,250"], 180: [null, "170,000"] },
  };
  await choose(length(page, 90)); // both types are sold for it
  for (const chosen of ["shared", "email"] as const) {
    await choose(length(page, 90));
    await choose(type(page, chosen));
    for (const [region, byDays] of Object.entries(expected)) {
      await payFrom(page, region);
      for (const [days, [shared, email]] of Object.entries(byDays)) {
        await choose(length(page, Number(days)));
        for (const [delivery, price] of [["shared", shared], ["email", email]] as const) {
          // The price on a card is the price of the chosen length, never of the shortest. Without one there is no number that looks like it.
          if (price) await expect(type(page, delivery)).toHaveAccessibleName(new RegExp(` ${price} ر\\.ي لمدة `));
          else await expect(type(page, delivery)).not.toHaveAccessibleName(/ر\.ي/);
        }
        const total = chosen === "shared" ? shared : email;
        if (total) {
          await expect(summary(page)).toContainText(`${total} ر.ي`);
          await expect(sent(page)).toHaveValue(String(await optionId(product, chosen, Number(days) / 30)));
        } else {
          await expect(summary(page)).not.toContainText("ر.ي");
          await expect(sent(page)).toHaveCount(0);
        }
      }
    }
  }
});

for (const [region, delivery, days, sar, due] of [
  ["san", "shared", 30, 30, "4,200"], ["san", "email", 90, 225, "31,500"], ["ade", "shared", 90, 90, "38,250"], ["ade", "email", 30, 75, "31,875"],
] as const) {
  test(`what is shown is what is ordered: ${delivery}, ${days} days, ${region}`, async ({ page }) => {
    await page.goto("/ar/p/chatgpt");
    await payFrom(page, region);
    await choose(length(page, days));
    await choose(type(page, delivery));
    await expect(type(page, delivery)).toHaveAccessibleName(new RegExp(` ${due} ر\\.ي `));
    await expect(summary(page)).toContainText(`${due} ر.ي`);
    const option = String(await optionId("chatgpt", delivery, days / 30));
    await expect(sent(page)).toHaveValue(option);
    expect(await pay(page)).toEqual({ option: [option], region: [region] });
    await expect(page.locator(".pay-to:visible")).toContainText(`${due} ر.ي`);
    expect(await openOrder(page)).toEqual({ delivery, months: days / 30, price: sar, region, days });
  });
}

test("choosing another type never changes the length", async ({ page }) => {
  await page.goto(`/ar/p/${id("uneven")}`);
  await expect(length(page, 30)).toBeChecked();
  // Not sold for one month: it cannot be chosen, says why, and names the lengths it has.
  await expect(type(page, "email")).toBeDisabled();
  await expect(type(page, "email")).toHaveAccessibleName(/غير متوفر لمدة شهر\. متوفر لمدة 3 أشهر أو 6 أشهر\.$/);
  await page.getByText("حساب خاص").filter({ visible: true }).first().click({ force: true });
  await expect(length(page, 30)).toBeChecked();
  await expect(type(page, "shared")).toBeChecked();
  await expect(summary(page)).toContainText("4,200 ر.ي");

  await choose(length(page, 90));
  for (const delivery of ["email", "shared", "email"] as const) {
    await choose(type(page, delivery));
    await expect(length(page, 90)).toBeChecked();
    await expect(summary(page)).toContainText("3 أشهر");
  }
});

test("a length the type is not sold for has to be confirmed before anything is sent", async ({ page }) => {
  const product = id("uneven");
  await page.goto(`/ar/p/${product}`);
  await choose(length(page, 180));
  await expect(length(page, 180)).toBeChecked();
  await expect(type(page, "shared")).toBeDisabled();
  await expect(type(page, "shared")).toHaveAccessibleName(/غير متوفر لمدة 6 أشهر\. متوفر لمدة شهر أو 3 أشهر\.$/);
  await expect(type(page, "email")).toBeEnabled();
  await expect(type(page, "email")).not.toBeChecked(); // offered, not chosen for the customer
  await expect(page.getByRole("status").filter({ hasText: "حساب مشترك" })).toHaveText("«حساب مشترك» غير متوفر لمدة 6 أشهر. اختر «حساب خاص» لتكمل بهذه المدة، أو غيّر المدة.");
  await expect(summary(page)).toContainText("اختر نوع الحساب");
  await expect(summary(page)).not.toContainText("ر.ي");
  await expect(sent(page)).toHaveCount(0);

  // The button sends nothing. It leads to the type that can be chosen.
  await expect(payButton(page)).toBeDisabled();
  const posts: string[] = [];
  page.on("request", (r) => r.method() === "POST" && posts.push(r.url()));
  await payButton(page).dispatchEvent("click");
  await expect(type(page, "email")).toBeFocused();
  expect(posts).toEqual([]);
  expect(await sql`select 1 from orders where product_id = ${product}`).toHaveLength(0);

  await page.keyboard.press("Space");
  await expect(type(page, "email")).toBeChecked();
  await expect(length(page, 180)).toBeChecked();
  await expect(summary(page)).toContainText("56,000 ر.ي");
  await expect(payButton(page)).toBeEnabled();
  const option = String(await optionId(product, "email", 6));
  expect(await pay(page)).toEqual({ option: [option], region: ["san"] });
  expect(await openOrder(page)).toEqual({ delivery: "email", months: 6, price: 400, region: "san", days: 180 });
});

test("types with no length in common do not trap the customer", async ({ page }) => {
  const product = id("apart");
  await page.goto(`/ar/p/${product}`);
  await expect(type(page, "email")).toBeDisabled();
  await choose(length(page, 90));
  await expect(type(page, "shared")).toBeDisabled();
  await choose(type(page, "email"));
  await expect(summary(page)).toContainText("7,000 ر.ي");
  await choose(length(page, 30)); // and back again
  await expect(type(page, "email")).toBeDisabled();
  await choose(type(page, "shared"));
  await expect(summary(page)).toContainText("2,800 ر.ي");
  expect(await pay(page)).toEqual({ option: [String(await optionId(product, "shared", 1))], region: ["san"] });
  expect(await openOrder(page)).toMatchObject({ delivery: "shared", months: 1, price: 20 });
});

test("a product sold in one way says so, without a choice to make", async ({ page }) => {
  const product = id("single");
  await page.goto(`/ar/p/${product}`);
  const main = page.locator("main:visible");
  await expect(main).toContainText("حساب خاص");
  await expect(main).not.toContainText("حساب مشترك");
  await expect(page.locator("input[name=delivery]:visible")).toHaveCount(0);
  await expect(page.getByRole("radio")).toHaveCount(2); // the two lengths
  await expect(page.getByRole("group", { name: "نوع الحساب" })).toContainText("8,400 ر.ي لمدة شهر");
  await choose(length(page, 90));
  await expect(page.getByRole("group", { name: "نوع الحساب" })).toContainText("23,800 ر.ي لمدة 3 أشهر");
  await expect(summary(page)).toContainText("23,800 ر.ي");
  expect(await pay(page)).toEqual({ option: [String(await optionId(product, "email", 3))], region: ["san"] });
  expect(await openOrder(page)).toMatchObject({ delivery: "email", months: 3, price: 170 });

  await page.goto(`/ar/p/${id("fixed")}`); // one type and one length
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(page.getByRole("group", { name: "كم المدة؟" })).toContainText("360 يومًا");
  await expect(summary(page)).toContainText("35,000 ر.ي");
  await expect(sent(page)).toHaveValue(String(await optionId(id("fixed"), "shared", 12)));
});

test("a product that is out of stock, or has no price yet, cannot be ordered", async ({ page }) => {
  for (const key of ["out", "empty"]) {
    await page.goto(`/ar/p/${id(key)}`);
    await expect(page.getByRole("heading", { level: 1, name: `Test ${key}` })).toBeVisible();
    await expect(page.locator("main:visible")).toContainText("غير متوفر الآن");
    await expect(payButton(page)).toHaveCount(0);
    await expect(page.locator("main:visible")).not.toContainText("ر.ي");
    await expect(page.getByRole("link", { name: "عرض كل الاشتراكات" })).toHaveAttribute("href", "/ar#categories-ar");
  }
});

test("an option taken off sale while the page is open is refused, and the choice stays as it was", async ({ page }) => {
  const product = id("uneven");
  await page.goto(`/ar/p/${product}`);
  await choose(length(page, 90));
  await choose(type(page, "email"));
  await sql`update product_options set active = false where product_id = ${product} and delivery = 'email' and months = 3`;
  try {
    await payButton(page).click();
    await expect(page.getByRole("alert").filter({ hasText: "تغيّر هذا الاشتراك" })).toBeVisible();
    // What is marked is still what is shown and what would be sent.
    await expect(length(page, 90)).toBeChecked();
    await expect(type(page, "email")).toBeChecked();
    await expect(summary(page)).toContainText("29,400 ر.ي");
  } finally {
    await sql`update product_options set active = true where product_id = ${product} and delivery = 'email' and months = 3`;
  }
});

test("a plan can be chosen with the keyboard alone, in English too", async ({ page }) => {
  await page.goto("/en/p/chatgpt");
  await expect(page.getByRole("group", { name: "For how long?" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Account type" })).toBeVisible();
  const month = page.getByRole("radio", { name: "1 month 30 days" });
  const quarter = page.getByRole("radio", { name: "3 months 90 days" });
  await expect(month).toBeEnabled();
  await month.focus();
  await page.keyboard.press("ArrowRight");
  await expect(quarter).toBeFocused();
  await expect(quarter).toBeChecked();
  await page.keyboard.press("Tab");
  const shared = page.getByRole("radio", { name: /^Shared account/ });
  await expect(shared).toBeFocused();
  await expect(shared).toHaveAccessibleName(/12,600 YER for 3 months$/);
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: /^Private account/ })).toBeChecked();
  await expect(page.getByRole("status").filter({ hasText: "Total" })).toHaveText("Total: 31,500 YER");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Continue to payment" })).toBeFocused();
});

test("one button, in reach and clear of the page, at every size", async ({ page }) => {
  for (const [path, width, height] of ["/ar/p/chatgpt", "/en/p/chatgpt", `/ar/p/${id("uneven")}`, `/en/p/${id("uneven")}`].flatMap((p) => [[p, 320, 568], [p, 390, 844], [p, 768, 1024], [p, 1440, 900]] as const)) {
    await page.setViewportSize({ width, height });
    await page.goto(path);
    if (path.includes("uneven")) await choose(page.getByRole("radio", { name: /180/ }));
    await noOverflow(page);
    const button = page.getByRole("button", { name: /متابعة إلى الدفع|Continue to payment/ });
    await expect(button).toHaveCount(1);
    await expect(button).toBeInViewport({ ratio: 1 });
    await expect(page.locator(".tabbar:visible")).toHaveCount(0);
    const cards = await page.locator(".type:visible").evaluateAll((all) => all.map((e) => e.getBoundingClientRect().toJSON()));
    expect(cards[1].top).toBeGreaterThanOrEqual(cards[0].bottom + 8); // one under the other, the shared account first
    expect([cards[1].left, cards[1].width]).toEqual([cards[0].left, cards[0].width]);
    const [plans, slip] = await Promise.all([page.locator(".choose:visible").boundingBox(), page.locator(".checkout:visible").boundingBox()]);
    if (width >= 880) {
      if (path.startsWith("/ar")) expect(slip!.x + slip!.width).toBeLessThan(plans!.x);
      else expect(slip!.x).toBeGreaterThan(plans!.x + plans!.width);
    } else {
      expect(slip!.y + slip!.height).toBeCloseTo(height, 0);
      await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
      const last = page.locator(".terms:visible li").last();
      expect((await last.boundingBox())!.y + (await last.boundingBox())!.height).toBeLessThanOrEqual(slip!.y);
    }
  }
});
