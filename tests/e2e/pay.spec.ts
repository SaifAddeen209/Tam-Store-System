import { expect, test, type Locator, type Page, type Request } from "@playwright/test";
import postgres from "postgres";
import sharp from "sharp";

/**
 * Paying in two steps. Needs the local database with example data, and the same DATABASE_URL as the server.
 * It removes the orders and the wallet it adds. No receipt leaves this machine.
 */
const url = process.env.DATABASE_URL ?? "postgres://postgres@localhost:5433/tam";
if (!["localhost", "127.0.0.1"].includes(new URL(url).hostname)) throw new Error("These tests write example orders and wallets: use a local database");
const sql = postgres(url, { max: 1 });

const made: string[] = [];
const testWallet = () => `محفظة مؤقتة ${test.info().project.name}`;
async function clear() {
  if (made.length) await sql`delete from orders where id = any(${made.splice(0)}::uuid[])`;
  await sql`delete from wallets where name = ${testWallet()}`;
}
test.beforeEach(clear);
test.afterEach(clear);
test.afterAll(() => sql.end());

const picture = (background = "#ddd") => sharp({ create: { width: 700, height: 1200, channels: 3, background } }).png().toBuffer();
const wallets = (region: string) => sql<{ id: number; name: string; number: string; holder: string }[]>`
  select id::int, name, account_number as number, account_name as holder from wallets where active and ${region} = any(region_ids) order by sort, id`;
const saved = async (id: string) =>
  (await sql`select status, region_id as region, wallet_id::int as wallet, amount::float8, customer_phone as phone, customer_email as email, notify_consent as consent from orders where id = ${id}`)[0];
const receipts = (id: string) => sql`select tx_number as tx, wallet_id::int as wallet, region_id as region, amount::float8 from receipts where order_id = ${id} order by id`;

/** Orders ChatGPT as a customer does, and gives back the order's id. */
async function order(page: Page, { type = "حساب مشترك", region = "san", lang = "ar" } = {}) {
  await page.goto(`/${lang}/p/chatgpt`);
  await page.getByLabel(lang === "ar" ? "أدفع من" : "Pay from").filter({ visible: true }).selectOption(region);
  await page.locator("label.type", { hasText: type }).click();
  await page.getByRole("button", { name: lang === "ar" ? "متابعة إلى الدفع" : "Continue to payment" }).click();
  await expect(page).toHaveURL(/\/order\/[\w-]{56}$/);
  const id = /order\/([0-9a-f]{32})/.exec(page.url())![1].replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
  made.push(id);
  await sql`update orders set ip_hash = null where id = ${id}`; // so that a long run does not reach the store's hourly limit
  await expect(next(page)).toBeEnabled();
  return id;
}
const card = (page: Page) => page.locator(".pay-to:visible");
const summary = (page: Page) => page.getByRole("region", { name: "طلبك" });
const wallet = (page: Page, name: string) => page.getByRole("radio", { name: new RegExp(`^${name}`) });
const pick = (page: Page, name: string) => page.locator("label.wallet:visible", { hasText: name }).click();
const from = (page: Page) => page.getByLabel("من أين تدفع؟");
const next = (page: Page) => page.getByRole("button", { name: /متابعة لإرفاق السند|Continue to the receipt/ });
const back = (page: Page) => page.getByRole("button", { name: "العودة للتحويل" });
const send = (page: Page) => page.getByRole("button", { name: "إرسال السند" });
const file = (page: Page) => page.locator("#file:visible");
const tx = (page: Page) => page.getByLabel("رقم العملية في السند");
const phone = (page: Page) => page.getByLabel("رقم واتساب مع مفتاح الدولة");
const email = (page: Page) => page.getByLabel("البريد الذي نفعّل عليه الاشتراك");
const step = (page: Page, name: string) => expect(page.getByRole("list", { name: "خطوات الدفع" }).locator("[aria-current=step]")).toContainText(name);
const attach = async (page: Page, name = "receipt.png") => file(page).setInputFiles({ name, mimeType: "image/png", buffer: await picture() });
/** Everything the page sends while the test runs. */
function posts(page: Page) {
  const all: Request[] = [];
  page.on("request", (r) => r.method() !== "GET" && all.push(r));
  return all;
}
const touchable = async (what: Locator) => { for (const one of await what.all()) if (await one.isVisible()) expect((await one.boundingBox())!.height).toBeGreaterThanOrEqual(43.5); };

test("the amount, the wallets and the copied number follow the country, and the steps send nothing", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const id = await order(page);
  const sent = posts(page);
  for (const [region, due] of [["san", "4,200 ر.ي"], ["ade", "12,750 ر.ي"], ["aed", "29.40 د.إ"], ["san", "4,200 ر.ي"]]) {
    await from(page).selectOption(region);
    const all = await wallets(region);
    expect(all.length).toBeGreaterThan(0);
    await expect(page.getByRole("radio")).toHaveCount(all.length);
    await expect(summary(page)).toContainText(due);
    for (const w of all) {
      await pick(page, w.name);
      await expect(wallet(page, w.name)).toBeChecked();
      await expect(card(page)).toContainText(due);
      await expect(card(page)).toContainText(w.name);
      await expect(card(page).locator(".number")).toHaveText(w.number);
      const copy = card(page).getByRole("button");
      await expect(copy).toHaveText("نسخ الرقم"); // what was copied for another wallet no longer counts
      await copy.click();
      await expect(copy).toHaveText("تم النسخ");
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(w.number);
    }
  }
  // A wallet of one country is not kept for another that it does not serve.
  const [first, second] = await wallets("san");
  await pick(page, second.name);
  await from(page).selectOption("ade");
  await expect(card(page).locator(".number")).toHaveText(first.number);
  await next(page).click();
  const data = page.getByRole("complementary", { name: "بيانات التحويل" });
  await expect(data.locator(".number")).toHaveText(first.number);
  await data.getByRole("button", { name: "نسخ الرقم" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(first.number);
  await expect(summary(page)).toContainText("12,750 ر.ي");
  await back(page).click();
  await next(page).click();
  await expect(send(page)).toBeVisible();
  expect(sent).toEqual([]);
  expect((await saved(id)).status).toBe("awaiting_payment");
  expect(await receipts(id)).toHaveLength(0);
});

test("without a wallet there is no number and no way on", async ({ page }) => {
  const id = await order(page);
  // A country that no wallet serves joins the ones this order can be paid from.
  await sql`update orders set rates = rates || ${sql.json([{ id: "none", nameAr: "دولة بلا محفظة", nameEn: "No wallet", symbolAr: "ر.س", symbolEn: "SAR", decimals: 2, rate: 1 }])} where id = ${id}`;
  await page.reload();
  const sent = posts(page);
  await expect(next(page)).toBeEnabled();
  await from(page).selectOption("none");
  await expect(page.getByText("لا توجد محفظة متاحة لهذه الدولة الآن.")).toBeVisible();
  await expect(next(page)).toBeDisabled();
  await expect(card(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "نسخ الرقم" })).toHaveCount(0);
  await expect(page.getByRole("radio")).toHaveCount(0);
  await next(page).click({ force: true });
  await expect(send(page)).toHaveCount(0);
  await from(page).selectOption("san");
  await expect(card(page).locator(".number")).toHaveText((await wallets("san"))[0].number);
  await next(page).click();
  await expect(send(page)).toBeVisible();
  // Forward in the browser does not go round it either.
  await page.goBack();
  await from(page).selectOption("none");
  await page.goForward();
  await expect(next(page)).toBeDisabled();
  await expect(send(page)).toHaveCount(0);
  expect(sent).toEqual([]);
});

test("going back and forward keeps the receipt, and another transfer does not take it over unseen", async ({ page }) => {
  await order(page, { type: "حساب خاص" });
  const [first, second] = await wallets("san");
  await next(page).click();
  await step(page, "السند");
  await attach(page, "my-transfer.png");
  await tx(page).fill("77120458");
  await phone(page).fill("+967 771 234 567");
  await email(page).fill("buyer@example.com");
  await page.getByRole("checkbox").check();
  const kept = async () => {
    await step(page, "السند");
    await expect(page.getByText("my-transfer.png")).toBeVisible();
    await expect(tx(page)).toHaveValue("77120458");
    await expect(phone(page)).toHaveValue("+967 771 234 567");
    await expect(email(page)).toHaveValue("buyer@example.com");
    await expect(page.getByRole("checkbox")).toBeChecked();
    await expect(page.getByText("فأزلنا صورة السند")).toHaveCount(0);
  };
  await back(page).click();
  await step(page, "التحويل");
  await next(page).click();
  await kept();
  await page.goBack(); // the phone's own "back" leaves the step, not the order
  await step(page, "التحويل");
  await page.goForward();
  await kept();
  // Changed and changed back: it is still the same transfer.
  await back(page).click();
  await pick(page, second.name);
  await pick(page, first.name);
  await next(page).click();
  await kept();

  for (const change of [() => pick(page, second.name), () => from(page).selectOption("ade")]) {
    await back(page).click();
    await change();
    await next(page).click();
    await expect(page.getByText("فأزلنا صورة السند ورقم العملية السابقين")).toBeVisible();
    await expect(page.getByText("my-transfer.png")).toHaveCount(0);
    await expect(tx(page)).toHaveValue("");
    await expect(phone(page)).toHaveValue("+967 771 234 567");
    await expect(email(page)).toHaveValue("buyer@example.com");
    await send(page).click();
    await expect(page.getByText("بقي حقلان لم يكتملا.")).toBeVisible();
    await attach(page, "my-transfer.png");
    await tx(page).fill("77120458");
  }
  // Forward after a change does not show the earlier receipt beside the new wallet.
  await page.goBack();
  await from(page).selectOption("san");
  await page.goForward();
  await expect(send(page)).toHaveCount(0);
  await expect(page.getByText("تغيّرت بيانات التحويل. راجع المحفظة والمبلغ قبل أن تكمل.")).toBeVisible();
});

test("the fields are checked, and the email is asked only for a private account", async ({ page }) => {
  await order(page);
  const sent = posts(page);
  await next(page).click();
  await expect(email(page)).toHaveCount(0);
  await send(page).click();
  await expect(page.getByText("بقيت 3 حقول لم تكتمل.")).toBeVisible();
  await expect(file(page)).toBeFocused();
  await attach(page);
  await tx(page).fill("12");
  await phone(page).fill("771234567");
  await send(page).click();
  await expect(tx(page)).toBeFocused();
  await expect(tx(page)).toHaveAccessibleDescription("اكتب رقم العملية كما يظهر في السند، 5 خانات أو أكثر.");
  await tx(page).fill("77120458");
  await send(page).click();
  await expect(phone(page)).toBeFocused();
  await expect(phone(page)).toHaveAccessibleDescription("ابدأ بمفتاح الدولة، مثل +967.");

  await order(page, { type: "حساب خاص" });
  await next(page).click();
  await attach(page);
  await tx(page).fill("77120458");
  await phone(page).fill("+967771234567");
  await email(page).fill("buyer@");
  await send(page).click();
  await expect(email(page)).toBeFocused();
  await expect(email(page)).toHaveAccessibleDescription("اكتب بريدًا صحيحًا، مثل name@gmail.com.");
  expect(sent.filter((r) => r.url().includes("/receipt"))).toEqual([]);
});

test("the receipt's fields say what to write, and the number is copied beside them", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await order(page, { type: "حساب خاص", region: "aed" });
  await next(page).click();
  // Examples only: the fields themselves are empty, and keep their names.
  await expect(tx(page)).toHaveAttribute("placeholder", "مثال 12345678");
  await expect(phone(page)).toHaveAttribute("placeholder", "+971 5X XXX XXXX");
  for (const [field, icon] of [[tx(page), "hash"], [phone(page), "whatsapp"], [email(page), "mail"]] as const) {
    await expect(field).toHaveValue("");
    const [box, mark, room] = await field.evaluate((e, name) => {
      const svg = e.parentElement!.querySelector(`svg[data-icon=${name}]`)!;
      return [e.getBoundingClientRect().toJSON(), svg.getBoundingClientRect().toJSON(), parseFloat(getComputedStyle(e).paddingRight)];
    }, icon);
    expect(box.right - mark.right).toBeGreaterThan(8);
    expect(box.right - mark.left).toBeLessThan(room); // the words never run under the icon
    expect(Math.abs(mark.top + mark.bottom - box.top - box.bottom)).toBeLessThan(3);
  }
  // The arrow of "send" follows its words, as Arabic reads.
  expect(await send(page).evaluate((b) => { const words = document.createRange(); words.selectNodeContents(b.firstChild!); return b.querySelector("svg")!.getBoundingClientRect().right <= words.getBoundingClientRect().left; })).toBe(true);
  await back(page).click();
  await from(page).selectOption("san");
  await next(page).click();
  await expect(phone(page)).toHaveAttribute("placeholder", "+967 7XX XXX XXX");

  const [first] = await wallets("san");
  const data = page.getByRole("complementary", { name: "بيانات التحويل" });
  await expect(data.locator(".number")).toBeVisible();
  await expect(data.locator(".number")).toHaveText(first.number);
  const copy = data.getByRole("button", { name: "نسخ الرقم", exact: true });
  const size = (await copy.boundingBox())!;
  expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(43.5);
  await copy.click();
  const done = data.getByRole("button", { name: "تم النسخ", exact: true });
  await expect(done.locator("svg[data-icon=check]")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(first.number);
});

test("the whole receipt area takes the picture, by touch and by keyboard", async ({ page }) => {
  await order(page);
  await next(page).click();
  const area = page.locator(".drop:visible");
  const narrow = page.viewportSize()!.width < 880;
  const { width, height } = (await area.boundingBox())!;
  if (narrow) expect(height).toBeLessThanOrEqual(80); // one row, with no second button under it
  await expect(area.getByText("اختر صورة", { exact: true })).toBeVisible({ visible: !narrow });
  page.on("filechooser", () => {}); // listens all along: turned on only with each press, it can come after the press
  const choose = async (press: () => Promise<void>, name: string) => {
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), press()]);
    await chooser.setFiles({ name, mimeType: "image/png", buffer: await picture() });
    await expect(area.getByText(name)).toBeVisible();
    await expect(area.getByText("تغيير الصورة", { exact: true })).toBeVisible();
  };
  for (const [i, [x, y]] of [[5, height / 2], [width - 5, height / 2], [width / 2, 5], [width / 2, height - 5]].entries()) await choose(() => area.click({ position: { x, y } }), `touch-${i}.png`);
  await page.getByRole("button", { name: "تعديل الطلب" }).focus();
  await page.keyboard.press("Tab");
  await expect(file(page)).toBeFocused();
  await choose(() => page.keyboard.press("Enter"), "enter.png");
  await choose(() => page.keyboard.press("Space"), "space.png");
  await expect(area.getByText("enter.png")).toHaveCount(0);
});

test("a failed send keeps everything, and sending again records one receipt with what was shown", async ({ page }) => {
  const id = await order(page, { type: "حساب خاص" });
  const chosen = (await wallets("san"))[1];
  await pick(page, chosen.name);
  await next(page).click();
  await attach(page, "my-transfer.png");
  await tx(page).fill("٧٧١٢٠٤٥٨");
  await phone(page).fill("+967 771 234 567");
  await email(page).fill(" Buyer@Example.com ");
  await page.getByRole("checkbox").check();

  const receipt = "**/api/orders/*/receipt";
  await page.route(receipt, (r) => r.abort());
  await send(page).click();
  await expect(page.getByText("لم يصلنا السند. تأكد من الإنترنت ثم اضغط إرسال مرة أخرى.")).toBeVisible();
  await expect(page.getByText("my-transfer.png")).toBeVisible();
  await expect(tx(page)).toHaveValue("٧٧١٢٠٤٥٨");
  expect((await saved(id)).status).toBe("awaiting_payment");
  await page.unroute(receipt);

  // A file that only calls itself a picture is refused by the server, and can be replaced.
  await file(page).setInputFiles({ name: "note.png", mimeType: "image/png", buffer: Buffer.from("not a picture") });
  await send(page).click();
  await expect(page.getByText("هذا الملف ليس صورة نستطيع فتحها.")).toBeVisible();
  expect(await receipts(id)).toHaveLength(0);
  await attach(page, "my-transfer.png");

  // Slow, so that a second press meets the first one still on its way.
  let sends = 0;
  await page.route(receipt, async (r) => { sends++; await new Promise((f) => setTimeout(f, 700)); await r.continue(); });
  await send(page).evaluate((b: HTMLElement) => { b.click(); b.click(); });
  await expect(page.getByRole("button", { name: "نرسل السند" })).toBeDisabled();
  await expect(back(page)).toBeDisabled();
  await expect(page.getByRole("heading", { name: "وصلنا سندك" })).toBeVisible();
  expect(sends).toBe(1);
  expect(await saved(id)).toEqual({ status: "reviewing", region: "san", wallet: chosen.id, amount: 10500, phone: "+967771234567", email: "buyer@example.com", consent: true });
  expect(await receipts(id)).toEqual([{ tx: "77120458", wallet: chosen.id, region: "san", amount: 10500 }]);

  // Neither "back" nor the order's own address brings the sent form back.
  await page.goBack();
  await expect(send(page)).toHaveCount(0);
  await expect(page.getByText("my-transfer.png")).toHaveCount(0);
  expect(await receipts(id)).toHaveLength(1);
});

test("a wallet withdrawn meanwhile is not paid to, and the customer chooses again", async ({ page }) => {
  const id = await order(page, { region: "kwd" });
  const [{ id: gone }] = await sql`insert into wallets (name, account_number, account_name, region_ids, sort) values (${testWallet()}, '555000555', null, '{kwd}', 900) returning id::int`;
  await page.reload();
  await expect(next(page)).toBeEnabled();
  await pick(page, testWallet());
  await expect(card(page).locator(".number")).toHaveText("555000555");
  await expect(card(page)).not.toContainText("اسم المستفيد"); // it has none
  await next(page).click();
  await attach(page, "my-transfer.png");
  await tx(page).fill("77120458");
  await phone(page).fill("+96550001234");
  await sql`update wallets set active = false where id = ${gone}`;
  await send(page).click();
  await expect(page.getByText("هذه المحفظة لم تعد متاحة. اختر محفظة أخرى.")).toBeVisible();
  await step(page, "التحويل");
  await expect(wallet(page, testWallet())).toHaveCount(0);
  await expect(page.getByText("555000555")).toHaveCount(0);
  expect((await saved(id)).status).toBe("awaiting_payment");
  await next(page).click();
  await expect(page.getByText("فأزلنا صورة السند ورقم العملية السابقين")).toBeVisible();
  await attach(page);
  await tx(page).fill("77120459");
  await send(page).click();
  await expect(page.getByRole("heading", { name: "وصلنا سندك" })).toBeVisible();
  const [left] = await wallets("kwd");
  expect(await receipts(id)).toEqual([{ tx: "77120459", wallet: left.id, region: "kwd", amount: 2.46 }]);
});

test("a refused receipt is sent anew each time, and a short payment asks for the rest", async ({ page }) => {
  const id = await order(page);
  const link = page.url();
  const pay = async (number: string) => {
    await next(page).click();
    await expect(page.getByText("ارفع صورة السند", { exact: true })).toBeVisible(); // nothing is left of the receipt before
    await expect(tx(page)).toHaveValue("");
    await attach(page);
    await tx(page).fill(number);
    await phone(page).fill("+967771234567");
    await send(page).click();
    await expect(page.getByRole("heading", { name: "وصلنا سندك" })).toBeVisible();
  };
  await pay("FIRST1");
  for (const number of ["SECOND2", "THIRD3"]) {
    await sql`update orders set status = 'rejected' where id = ${id}`;
    await page.goto(link);
    await page.getByRole("link", { name: "رفع سند جديد" }).click();
    await expect(page.getByRole("heading", { name: "تحويل المبلغ" })).toBeVisible();
    // Money may be on its way, so this order is neither changed nor cancelled from here.
    await expect(page.getByRole("button", { name: "إلغاء الطلب" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "تعديل الطلب" })).toHaveCount(0);
    await expect(page.getByText("24 ساعة")).toHaveCount(0);
    await pay(number);
  }
  // Refused once more without leaving the store: what was sent does not wait in the form.
  await sql`update orders set status = 'rejected' where id = ${id}`;
  await page.getByRole("link", { name: "طلباتي" }).click();
  await page.getByRole("link", { name: /ChatGPT/ }).first().click();
  await page.getByRole("link", { name: "رفع سند جديد" }).click();
  await pay("FOURTH4");

  await sql`update orders set status = 'underpaid', amount_received = 1200 where id = ${id}`;
  await page.goto(link);
  await page.getByRole("link", { name: "دفع الباقي" }).click();
  await expect(card(page)).toContainText("3,000 ر.ي");
  await expect(from(page)).toBeDisabled();
  await pay("REST5");
  expect((await receipts(id)).map((r) => [r.tx, r.amount])).toEqual([["FIRST1", 4200], ["SECOND2", 4200], ["THIRD3", 4200], ["FOURTH4", 4200], ["REST5", 3000]]);
});

test("a short payment shows and records only the rest, in the country it began in", async ({ page }) => {
  const id = await order(page, { type: "حساب خاص", region: "ade" });
  const link = page.url();
  const [first] = await wallets("ade");
  const [other] = await wallets("aed");
  await next(page).click();
  await attach(page);
  await tx(page).fill("SHORT1");
  await phone(page).fill("+967771234567");
  await email(page).fill("buyer@example.com");
  await send(page).click();
  await expect(page.getByRole("heading", { name: "وصلنا سندك" })).toBeVisible();
  const full = (await saved(id)).amount;
  await sql`update orders set status = 'underpaid', amount_received = ${full - 2500} where id = ${id}`;

  // The device now remembers another country. This order still ends where it began.
  await page.evaluate(() => localStorage.setItem("tam_region", "aed"));
  await page.goto(link);
  await page.getByRole("link", { name: "دفع الباقي" }).click();
  await expect(from(page)).toBeDisabled();
  await expect(from(page)).toHaveValue("ade");
  await expect(page.getByRole("radio")).toHaveCount((await wallets("ade")).length);
  const rest = async (where: Locator) => {
    await expect(where).toContainText("2,500 ر.ي");
    await expect(where).not.toContainText(full.toLocaleString("en-US"));
  };
  await rest(summary(page));
  await rest(card(page));
  await next(page).click();
  await rest(summary(page));
  await expect(page.getByRole("complementary", { name: "بيانات التحويل" })).toContainText("اليمن، بسعر عدن");
  await expect(phone(page)).toHaveValue("+967771234567"); // known from the first receipt
  await expect(email(page)).toHaveValue("buyer@example.com");
  await attach(page, "rest.png");
  await tx(page).fill("REST22");
  await back(page).click();
  await rest(card(page));
  await next(page).click();
  await expect(page.getByText("rest.png")).toBeVisible();
  await expect(tx(page)).toHaveValue("REST22");

  // Nor does the store take the rest in another country's money.
  const answer = await page.request.post(`/api/orders/${link.split("/").pop()}/receipt`, {
    multipart: { file: { name: "receipt", mimeType: "image/png", buffer: await picture() }, region: "aed", wallet: String(other.id), tx: "OTHER33", phone: "+967771234567", email: "buyer@example.com", consent: "0" },
  });
  expect([answer.status(), await answer.json()]).toEqual([409, { error: "wallet" }]);
  expect(await receipts(id)).toHaveLength(1);

  await phone(page).fill("+966 51 234 5678"); // a number of any country, whatever the example says
  await send(page).click();
  await expect(page.getByRole("heading", { name: "وصلنا سندك" })).toBeVisible();
  expect(await saved(id)).toEqual({ status: "reviewing", region: "ade", wallet: first.id, amount: full, phone: "+966512345678", email: "buyer@example.com", consent: false });
  expect(await receipts(id)).toEqual([{ tx: "SHORT1", wallet: first.id, region: "ade", amount: full }, { tx: "REST22", wallet: first.id, region: "ade", amount: 2500 }]);
});

test("an unpaid order can be changed or cancelled from either step, and a renewal only cancelled", async ({ page }) => {
  const first = await order(page);
  await next(page).click();
  await page.getByRole("button", { name: "تعديل الطلب" }).click();
  await expect(page).toHaveURL(/\/ar\/p\/chatgpt$/);
  expect((await saved(first)).status).toBe("cancelled");

  const second = await order(page);
  await sql`update orders set kind = 'renewal' where id = ${second}`;
  await page.reload();
  await expect(next(page)).toBeEnabled();
  await expect(page.getByRole("button", { name: "تعديل الطلب" })).toHaveCount(0);
  await next(page).click();
  await page.getByRole("button", { name: "إلغاء الطلب" }).click();
  await expect(page.getByRole("heading", { name: "أُلغي هذا الطلب" })).toBeVisible();
  expect((await saved(second)).status).toBe("cancelled");
});

test("both steps work from the keyboard, and each says its name", async ({ page }) => {
  await order(page);
  const [first, second] = await wallets("san");
  await from(page).focus();
  await page.keyboard.press("Tab");
  await expect(wallet(page, first.name)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(wallet(page, second.name)).toBeChecked();
  await expect(card(page).locator(".number")).toHaveText(second.number);
  await page.keyboard.press("Tab"); // copy
  await page.keyboard.press("Tab");
  await expect(next(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "إرفاق السند" })).toBeFocused();
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "تعديل الطلب" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(file(page)).toBeFocused();
  await back(page).press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "تحويل المبلغ" })).toBeFocused();
  await expect(wallet(page, second.name)).toBeChecked();
});

test("a wallet marked before the page wakes up is the one that is paid to", async ({ page }) => {
  await order(page);
  const second = (await wallets("san"))[1];
  let wake = () => {};
  const asleep = new Promise<void>((f) => { wake = f; });
  await page.route("**/_next/static/**/*.js*", async (r) => { await asleep; await r.continue(); });
  await page.reload({ waitUntil: "commit" });
  await pick(page, second.name);
  await expect(next(page)).toBeDisabled();
  wake();
  await expect(next(page)).toBeEnabled();
  await expect(card(page).locator(".number")).toHaveText(second.number);
  await expect(wallet(page, second.name)).toBeChecked();
});

for (const [lang, theme] of [["ar", "dark"], ["ar", "light"], ["en", "dark"], ["en", "light"]] as const) {
  test(`fits every size, with nothing over the payment (${lang}, ${theme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await order(page, { lang, type: lang === "ar" ? "حساب خاص" : "Private account" });
    const start = page.viewportSize()!;
    const look = async () => {
      for (const width of [320, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: width < 760 ? 740 : 900 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
        await touchable(page.locator("main.pay-page:visible").locator("button, select, label.wallet, .drop, .pay-consent, input:not([type=radio], [type=checkbox])"));
        // What can be pressed is not covered by anything once it is in view, and no bar stays over the page.
        const covered = await page.locator("main.pay-page:visible").evaluate((main) => [...main.querySelectorAll<HTMLElement>("button, a, select, input")].filter((e) => {
          if (!e.offsetParent) return false;
          e.scrollIntoView({ block: "end", behavior: "instant" });
          const b = e.getBoundingClientRect();
          const top = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
          return !(top && (e.contains(top) || top.closest("label")?.contains(e)));
        }).map((e) => e.id || e.textContent));
        expect(covered, `${width}`).toEqual([]);
        await expect(page.locator(".tabbar:visible")).toHaveCount(0);
        await expect(page.locator(".orders-link:visible")).toHaveCount(1);
      }
      await page.setViewportSize(start);
    };
    await look();
    await next(page).click();
    await page.locator("main:visible").getByRole("button", { name: lang === "ar" ? "إرسال السند" : "Send receipt" }).click(); // with every message shown
    await expect(page.locator("main:visible .error")).toHaveCount(5);
    await look();
  });
}

for (const [lang, w] of Object.entries({
  ar: { copy: "نسخ الرقم", done: "تم النسخ", failed: "تعذّر النسخ", hint: "حدّد الرقم وانسخه يدويًا.", back: "العودة للتحويل" },
  en: { copy: "Copy number", done: "Copied", failed: "Could not copy", hint: "Select the number and copy it yourself.", back: "Back to the transfer" },
})) {
  test(`a number that could not be copied is never said to be copied (${lang})`, async ({ page }) => {
    const said: string[] = [];
    page.on("console", (m) => said.push(m.text()));
    // Both ways to copy obey these two, so that each case can be had in turn.
    await page.addInitScript(() => {
      const ways = { first: true, second: false, copied: [] as string[] };
      Object.assign(window, { ways });
      Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text: string) => { if (!ways.first) throw new DOMException("no", "NotAllowedError"); ways.copied.push(text); } } });
      document.execCommand = (what: string) => { if (what === "copy" && ways.second) ways.copied.push((document.activeElement as HTMLTextAreaElement).value); return ways.second; };
    });
    const allow = (first: boolean, second: boolean) => page.evaluate((now) => { Object.assign((window as unknown as { ways: object }).ways, now); }, { first, second });
    const copied = () => page.evaluate(() => (window as unknown as { ways: { copied: string[] } }).ways.copied);
    await order(page, { lang, type: lang === "ar" ? "حساب مشترك" : "Shared account" });
    const [first, second] = await wallets("san");
    const button = card(page).getByRole("button");
    const hint = card(page).getByRole("status");
    await expect(button).toHaveText(w.copy);
    await button.click();
    await expect(button).toHaveText(w.done);

    // The earlier success is not left on another wallet's number, nor on the same number when it fails this time.
    await pick(page, second.name);
    await expect(button).toHaveText(w.copy);
    await allow(false, false);
    await button.click();
    await expect(button).toHaveText(w.failed);
    await expect(hint).toHaveText(w.hint);
    await expect(card(page).getByText(w.done, { exact: true })).toHaveCount(0);
    await expect(card(page).locator(".number")).toHaveText(second.number);
    await expect(button).toBeFocused();
    // The number itself can be taken by hand, whole, with one press on it.
    await card(page).locator(".number").click();
    expect(await page.evaluate(() => getSelection()!.toString().trim())).toBe(second.number);
    await pick(page, first.name);
    await expect(button).toHaveText(w.copy); // and the failure is not left on this one either
    await expect(hint).toHaveCount(0);
    await button.click();
    await expect(button).toHaveText(w.failed);

    // The same on the receipt step, and the way back to a real success.
    await next(page).click();
    await expect(button).toHaveText(w.failed);
    await expect(hint).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect(await copied()).toEqual([first.number]);
    await allow(false, true);
    await button.click();
    await expect(button).toHaveText(w.done);
    await expect(hint).toHaveCount(0);
    expect(await copied()).toEqual([first.number, first.number]);
    expect(said.join("\n")).not.toContain(first.number);
  });
}
