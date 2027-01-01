import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

/**
 * From the list to the receipt and back again. Needs the local database with example data, and the same DATABASE_URL as the server.
 * It removes the orders it makes. No receipt leaves this machine.
 */
const url = process.env.DATABASE_URL ?? "postgres://postgres@localhost:5433/tam";
if (!["localhost", "127.0.0.1"].includes(new URL(url).hostname)) throw new Error("These tests write example orders: use a local database");
const sql = postgres(url, { max: 1 });
const made = new Set<string>();
test.afterEach(async () => { await sql`delete from orders where id = any(${[...made]}::uuid[])`; made.clear(); });
test.afterAll(() => sql.end());

const pay = (page: Page) => page.getByRole("button", { name: "متابعة إلى الدفع" });
const next = (page: Page) => page.getByRole("button", { name: "متابعة لإرفاق السند" });
const send = (page: Page) => page.getByRole("button", { name: "إرسال السند" });
const toList = (page: Page) => page.getByRole("link", { name: "العودة للاشتراكات" });
const toPlan = (page: Page) => page.getByRole("link", { name: "العودة لتفاصيل الاشتراك" });
const toTransfer = (page: Page) => page.getByRole("button", { name: "العودة للتحويل" });
const type = (page: Page, name: string) => page.getByRole("radio", { name: new RegExp(`^${name}`) });
const months3 = (page: Page) => page.getByRole("radio", { name: / 90 يومًا$/ });
const press = async (page: Page, name: "type" | "length", text: string) => page.locator(`label.${name}:visible`, { hasText: text }).click();
/** Waits for the payment page, and gives back the order it is for. */
async function opened(page: Page) {
  await expect(page).toHaveURL(/\/order\/[\w-]{56}$/);
  await expect(next(page)).toBeEnabled();
  const id = /order\/([0-9a-f]{32})/.exec(page.url())![1].replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
  made.add(id);
  await sql`update orders set ip_hash = null where id = ${id}`; // so that a long run does not reach the store's hourly limit
  return id;
}
const status = async (id: string) => (await sql`select status from orders where id = ${id}`)[0].status;
/** What the page asks the server to change. */
function writes(page: Page) {
  const all: string[] = [];
  page.on("request", (r) => r.method() !== "GET" && all.push(r.url()));
  return all;
}

test("back from a plan returns to the list as it was, and a direct link has a list to go to", async ({ page }) => {
  await page.goto("/ar/subscriptions");
  const card = page.locator(".cards .card").nth(20);
  await expect(() => card.scrollIntoViewIfNeeded({ timeout: 2000 })).toPass(); // the list is drawn once more as the page wakes up
  await expect.poll(async () => { const y = await page.evaluate(() => scrollY); await page.waitForTimeout(120); return (await page.evaluate(() => scrollY)) - y; }).toBe(0);
  const y = await page.evaluate(() => Math.round(scrollY));
  expect(y).toBeGreaterThan(300);
  await card.click();
  await expect(pay(page).or(page.getByText("غير متوفر الآن")).first()).toBeVisible();
  await toList(page).click();
  await expect(page).toHaveURL(/\/ar\/subscriptions$/);
  await expect(page.getByRole("button", { name: "الكل", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => page.evaluate(() => Math.round(scrollY))).toBe(y);

  await page.goto("about:blank");
  await page.goto("/ar/p/chatgpt");
  await expect(toList(page)).toHaveAttribute("href", "/ar/subscriptions");
  await toList(page).click();
  await expect(page).toHaveURL(/\/ar\/subscriptions$/);
  await expect(page.getByRole("group", { name: "الأقسام", exact: true })).toBeInViewport();
});

test("back from the transfer and on again is the same order, however the customer comes back", async ({ page }) => {
  await page.goto("/ar/p/chatgpt");
  await expect(pay(page)).toBeEnabled();
  await press(page, "length", "90 يومًا");
  await press(page, "type", "حساب خاص");
  await pay(page).click();
  const first = await opened(page);
  const token = page.url().split("/").pop()!;
  const sent = writes(page);
  const chosen = async () => {
    await expect(page).toHaveURL(/\/ar\/p\/chatgpt$/); // and nothing of the order in it
    await expect(type(page, "حساب خاص")).toBeChecked();
    await expect(months3(page)).toBeChecked();
    expect(await page.locator(".trip:visible").innerHTML()).not.toContain(token);
  };
  const same = async () => { await pay(page).click(); expect(await opened(page)).toBe(first); };

  await toPlan(page).click(); // the arrow
  await chosen();
  await same();
  await page.goBack(); // the browser's own
  await chosen();
  await page.goForward();
  expect(await opened(page)).toBe(first);
  await toPlan(page).click();
  await chosen();
  await page.reload(); // a page drawn anew
  await expect(pay(page)).toBeEnabled();
  await chosen();
  await same();
  await page.goto("/ar/p/chatgpt"); // the address itself
  await expect(pay(page)).toBeEnabled();
  await chosen();
  await same();
  expect(sent).toEqual([]);
  expect(await status(first)).toBe("awaiting_payment");

  // Another choice is another order, and the first one still waits.
  await toPlan(page).click();
  await press(page, "type", "حساب مشترك");
  await pay(page).click();
  await expect(page).not.toHaveURL(new RegExp(token));
  const second = await opened(page);
  expect(second).not.toBe(first);
  expect(await status(first)).toBe("awaiting_payment");
});

test("an order opened from the list goes back to its own plan, and the same choice returns to it", async ({ page }) => {
  await page.goto("/ar/p/chatgpt");
  await press(page, "type", "حساب خاص");
  await pay(page).click();
  const id = await opened(page);
  await page.evaluate(() => sessionStorage.clear()); // as in a new tab
  await page.goto("/ar/orders");
  await page.getByRole("link", { name: /ChatGPT/ }).first().click();
  expect(await opened(page)).toBe(id);
  await toPlan(page).click();
  await expect(page).toHaveURL(/\/ar\/p\/chatgpt$/);
  await expect(type(page, "حساب خاص")).toBeChecked();
  await pay(page).click();
  expect(await opened(page)).toBe(id);
});

test("two quick presses make one order", async ({ page }) => {
  await page.goto("/ar/p/chatgpt");
  await expect(pay(page)).toBeEnabled();
  const sent = writes(page);
  await pay(page).evaluate((b: HTMLElement) => { b.click(); b.click(); });
  await opened(page);
  expect(sent).toHaveLength(1);
});

test("an order that was changed, cancelled or has ended is never returned to", async ({ page }) => {
  const ids: string[] = [];
  const again = async () => {
    await expect(page).toHaveURL(/\/ar\/p\/chatgpt$/);
    await pay(page).click();
    await expect.poll(() => page.url()).not.toContain((ids.at(-1) ?? "none").replaceAll("-", ""));
    const id = await opened(page);
    expect(ids).not.toContain(id);
    ids.push(id);
  };
  await page.goto("/ar/p/chatgpt");
  await again();
  await page.getByRole("button", { name: "تعديل الطلب" }).click();
  await again();
  expect(await status(ids[0])).toBe("cancelled");
  await page.getByRole("button", { name: "إلغاء الطلب" }).click();
  await expect(page.getByRole("heading", { name: "أُلغي هذا الطلب" })).toBeVisible();
  await page.getByRole("link", { name: "طلب جديد" }).click();
  await again();
  // It ran out while the customer looked at the plan: they are told once, and then start anew.
  await toPlan(page).click();
  await sql`update orders set expires_at = now() - interval '1 minute' where id = ${ids[2]}`;
  await pay(page).click();
  await expect(page.getByRole("heading", { name: "انتهت مدة هذا الطلب" })).toBeVisible();
  await page.getByRole("link", { name: "طلب جديد" }).click();
  await again();
  // A device whose orders were taken off it, as signing out does, starts anew too.
  await page.context().clearCookies();
  await page.goto("/ar/orders");
  await expect(page.getByText("لا توجد طلبات على هذا الجهاز.")).toBeVisible();
  await page.goto("/ar/p/chatgpt");
  await again();
});

test("a renewal, a replacement and a second receipt go back to where they came from, never to a new purchase", async ({ page }) => {
  await page.goto("/ar/p/chatgpt");
  await pay(page).click();
  const id = await opened(page);
  const link = page.url();
  for (const kind of ["renewal", "replacement"]) {
    await sql`update orders set kind = ${kind} where id = ${id}`;
    await page.evaluate(() => sessionStorage.clear());
    await page.goto(link);
    await expect(next(page)).toBeEnabled();
    await expect(toPlan(page)).toHaveCount(0);
    await expect(page.getByRole("link", { name: "العودة لطلباتي" })).toHaveAttribute("href", "/ar/orders");
    expect(await page.evaluate(() => sessionStorage.getItem("tam_pending"))).toBeNull();
  }
  await page.getByRole("link", { name: "العودة لطلباتي" }).click();
  await expect(page.getByRole("heading", { name: "طلباتي" })).toBeVisible();
  expect(await status(id)).toBe("awaiting_payment");

  await sql`update orders set kind = 'new', status = 'rejected' where id = ${id}`;
  await page.goto(link);
  await page.getByRole("link", { name: "رفع سند جديد" }).click();
  await expect(next(page)).toBeEnabled();
  await next(page).click();
  await toTransfer(page).click();
  await page.getByRole("link", { name: "العودة للطلب" }).click();
  await expect(page.getByRole("heading", { name: "نحتاج سندًا أوضح" })).toBeVisible();
  expect(page.url()).toBe(link);
  expect(await status(id)).toBe("rejected");
});

for (const lang of ["ar", "en"] as const) {
  test(`one frame for the three steps, turned round with the language (${lang})`, async ({ page }) => {
    const w = lang === "ar" ? { pay: "متابعة إلى الدفع", next: "متابعة لإرفاق السند", steps: ["الباقة", "التحويل", "السند"] } : { pay: "Continue to payment", next: "Continue to the receipt", steps: ["Plan", "Transfer", "Receipt"] };
    const look = async (at: number) => {
      const steps = page.locator(".trip-steps:visible");
      await expect(steps.locator("li > span")).toHaveText(w.steps);
      await expect(steps.locator("[aria-current=step] > span")).toHaveText(w.steps[at - 1]);
      await expect(steps.locator("[data-done]")).toHaveCount(at - 1);
      for (const [width, height] of [[1440, 900], [390, 844], [360, 740]]) {
        await page.setViewportSize({ width, height });
        await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
        const seen = await page.evaluate(() => {
          const box = (s: string) => { const e = [...document.querySelectorAll<HTMLElement>(s)].find((x) => x.offsetParent || getComputedStyle(x).position === "fixed"); const r = e?.getBoundingClientRect(); return r && { x: r.x, right: r.right, y: r.y, bottom: r.bottom, width: r.width, height: r.height }; };
          const arrow = [...document.querySelectorAll<HTMLElement>(".trip-back svg")].find((x) => x.getBoundingClientRect().width)!;
          return { over: document.documentElement.scrollWidth - innerWidth, form: box(".sheet"), side: box(".side"), back: box(".trip-back"), steps: box(".trip-steps"), act: box(".act"), go: box(".go-on"), turned: getComputedStyle(arrow).transform.startsWith("matrix(-1") };
        });
        const { over, form, side, back, steps: line, act, go } = seen as unknown as Record<string, DOMRect> & { over: number };
        expect(over).toBeLessThanOrEqual(0);
        expect(seen.turned).toBe(lang === "ar"); // the icon points left as drawn
        expect(back.height).toBeGreaterThanOrEqual(44);
        expect(go.height).toBeGreaterThanOrEqual(48);
        if (width === 1440) {
          expect([Math.round(form.width), Math.round(side.width)]).toEqual([752, 424]);
          expect(Math.round(lang === "ar" ? form.x - side.right : side.x - form.right)).toBe(24);
          expect(lang === "ar" ? [side.x, form.right] : [form.x, side.right]).toEqual([120, 1320]);
          expect(Math.abs(line.y + line.height / 2 - back.y - back.height / 2)).toBeLessThan(1); // on one line
        } else {
          expect(line.y).toBeGreaterThanOrEqual(back.bottom - 0.5); // a row of its own
          expect([line.x, line.right]).toEqual([16, width - 16]);
          expect([act.x, act.right, act.bottom]).toEqual([0, width, height]);
          expect(act.height).toBeLessThan(80);
          // The keyboard reaches each thing clear of the bar, and nothing at the end stays under it.
          const under = await page.locator("main:visible").evaluate((main) => {
            const bar = main.querySelector(".act")!;
            return [...main.querySelectorAll<HTMLElement>("input, select, a, button")].filter((e) => e.getBoundingClientRect().width && !bar.contains(e) && !(e as HTMLInputElement).disabled).filter((e) => {
              e.focus({ preventScroll: true }); e.scrollIntoView({ block: "nearest", behavior: "instant" });
              return e.getBoundingClientRect().bottom > bar.getBoundingClientRect().top;
            }).map((e) => e.outerHTML.slice(0, 80));
          });
          expect(under).toEqual([]);
          await page.evaluate(() => scrollTo({ top: 99999, behavior: "instant" }));
          const last = await page.locator(at === 1 ? ".terms:visible li" : ".pay-tip:visible").last().boundingBox();
          expect(last!.y + last!.height).toBeLessThanOrEqual(height - act.height);
          // With the keyboard taking half the window the bar gives its place back.
          await page.setViewportSize({ width, height: 400 });
          expect(await page.locator(".act:visible").evaluate((e) => getComputedStyle(e).position)).toBe("static");
        }
      }
    };
    await page.goto(`/${lang}/p/chatgpt`);
    await look(1);
    await page.getByRole("button", { name: w.pay }).click();
    await expect(page.getByRole("button", { name: w.next })).toBeEnabled();
    made.add(/order\/([0-9a-f]{32})/.exec(page.url())![1].replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-"));
    await look(2);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: w.next }).click();
    await look(3);
  });
}

test("the arrow on the receipt goes back one step and keeps what was typed", async ({ page }) => {
  await page.goto("/ar/p/chatgpt");
  await pay(page).click();
  const id = await opened(page);
  const sent = writes(page);
  await next(page).click();
  await page.locator("#tx:visible").fill("77120458");
  await toTransfer(page).click();
  await expect(page.getByRole("heading", { level: 1, name: "تحويل المبلغ" })).toBeVisible();
  await toPlan(page).click(); // one press more leaves the order as it is
  await expect(page).toHaveURL(/\/ar\/p\/chatgpt$/);
  await pay(page).click();
  expect(await opened(page)).toBe(id);
  await next(page).click();
  await expect(send(page)).toBeVisible();
  await expect(page.locator("#tx:visible")).toHaveValue("77120458");
  expect(sent).toEqual([]);
});

test.describe("orders that wait side by side", () => {
  /** Asks for ChatGPT as it is chosen, from the plan's own address. */
  const ask = async (page: Page, kind: string, region = "san") => {
    await page.goto("/ar/p/chatgpt");
    await page.getByLabel("أدفع من").filter({ visible: true }).selectOption(region);
    await expect(pay(page)).toBeEnabled();
    await press(page, "type", kind);
    await pay(page).click();
    return opened(page);
  };
  const [shared, own] = ["حساب مشترك", "حساب خاص"];

  test("each choice returns to its own order, and no third one is made", async ({ page }) => {
    const a = await ask(page, shared);
    await toPlan(page).click();
    await press(page, "type", own);
    await pay(page).click();
    await expect(page).not.toHaveURL(new RegExp(a.replaceAll("-", "")));
    const b = await opened(page);
    expect(b).not.toBe(a);
    const sent = writes(page);
    await toPlan(page).click();
    await expect(type(page, own)).toBeChecked();
    await press(page, "type", shared);
    await pay(page).click();
    await expect(page).not.toHaveURL(new RegExp(b.replaceAll("-", "")));
    expect(await opened(page)).toBe(a);
    // And the other way round, from pages that are drawn anew.
    expect(await ask(page, own)).toBe(b);
    expect(await ask(page, shared)).toBe(a);
    expect(sent).toEqual([]);
    expect([await status(a), await status(b)]).toEqual(["awaiting_payment", "awaiting_payment"]);
  });

  test("another price or another country is another order, and going back to the first country is the first order", async ({ page }) => {
    const a = await ask(page, shared);
    const b = await ask(page, shared, "ade");
    expect(b).not.toBe(a);
    expect(await ask(page, shared)).toBe(a);
    expect(await ask(page, shared, "ade")).toBe(b);
    // The order was made at a price that is no longer the store's.
    await sql`update orders set price_sar = price_sar + 1 where id = ${a}`;
    await page.goto(`/ar/orders`);
    await page.locator(`a[href*="${a.replaceAll("-", "")}"]:visible`).first().click();
    await opened(page);
    const c = await ask(page, shared);
    expect([a, b]).not.toContain(c);
    expect(await ask(page, shared)).toBe(c);
  });

  test("one that is cancelled or ends is not brought back, and the others stay", async ({ page }) => {
    const a = await ask(page, shared);
    const b = await ask(page, own);
    await page.getByRole("button", { name: "إلغاء الطلب" }).click();
    await expect(page.getByRole("heading", { name: "أُلغي هذا الطلب" })).toBeVisible();
    const c = await ask(page, own);
    expect(c).not.toBe(b);
    expect(await ask(page, shared)).toBe(a);
    for (const [change, title] of [["cancelled", "أُلغي هذا الطلب"], ["expired", "انتهت مدة هذا الطلب"]]) { // from another device, or by the clock
      const id = await ask(page, shared);
      await toPlan(page).click();
      if (change === "expired") await sql`update orders set expires_at = now() - interval '1 minute' where id = ${id}`;
      else await sql`update orders set status = 'cancelled' where id = ${id}`;
      await expect(pay(page)).toBeEnabled();
      await pay(page).click();
      await expect(page.getByRole("heading", { name: title })).toBeVisible(); // told once, with nothing to pay
      await expect(next(page)).toHaveCount(0);
      expect(await ask(page, shared)).not.toBe(id);
      expect(await ask(page, own)).toBe(c);
    }
    expect(await status(b)).toBe("cancelled");
  });
});

for (const [name, button] of [["changing", "تعديل الطلب"], ["cancelling", "إلغاء الطلب"]]) {
  test(`${name} an order that does not reach the store leaves it as it was, and it can be returned to`, async ({ page }) => {
    await page.goto("/ar/p/chatgpt");
    await pay(page).click();
    const id = await opened(page);
    await next(page).click();
    await page.locator("#tx:visible").fill("77120458");
    await page.route("**/order/**", (r) => (r.request().method() === "POST" ? r.abort() : r.continue()));
    await page.getByRole("button", { name: button }).click();
    await expect(page.getByRole("alert").filter({ hasText: "لم نتمكن من تأكيد ذلك" })).toBeVisible();
    await expect(page.locator("#tx:visible")).toHaveValue("77120458"); // nothing that was typed is lost
    expect(await status(id)).toBe("awaiting_payment");
    await toTransfer(page).click();
    await toPlan(page).click();
    await expect(page).toHaveURL(/\/ar\/p\/chatgpt$/);
    await pay(page).click();
    expect(await opened(page)).toBe(id);
    // The connection is back: this time it is confirmed, and the next order is a new one.
    await page.unrouteAll();
    await page.getByRole("button", { name: button }).click();
    if (name === "cancelling") {
      await expect(page.getByRole("heading", { name: "أُلغي هذا الطلب" })).toBeVisible();
      await page.getByRole("link", { name: "طلب جديد" }).click();
    }
    await expect(page).toHaveURL(/\/ar\/p\/chatgpt$/);
    expect(await status(id)).toBe("cancelled");
    await pay(page).click();
    await expect(page).not.toHaveURL(new RegExp(id.replaceAll("-", "")));
    expect(await opened(page)).not.toBe(id);
  });
}

test("until the store confirms a change, the same choice still leads to the same order", async ({ page }) => {
  await page.goto("/ar/p/chatgpt");
  await pay(page).click();
  const id = await opened(page);
  let answer = () => {};
  const held = new Promise<void>((done) => { answer = done; });
  await page.route("**/order/**", async (r) => { if (r.request().method() === "POST") { await held; await r.abort(); } else await r.continue(); });
  await page.getByRole("button", { name: "إلغاء الطلب" }).click();
  await toPlan(page).click();
  await expect(page).toHaveURL(/\/ar\/p\/chatgpt$/);
  expect(await page.evaluate(() => sessionStorage.getItem("tam_pending"))).toContain(id.replaceAll("-", ""));
  answer();
  await pay(page).click();
  expect(await opened(page)).toBe(id);
  expect(await status(id)).toBe("awaiting_payment");
});

test.describe("two presses in one go", () => {
  /** Twice on the same spot, as a hurried hand does. The second one meets whatever is there by then. */
  const twice = async (page: Page, what: ReturnType<Page["locator"]>) => {
    await what.scrollIntoViewIfNeeded();
    const box = (await what.boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    const touch = await page.evaluate(() => navigator.maxTouchPoints > 0);
    for (const n of [1, 2]) {
      if (touch) await page.touchscreen.tap(x, y);
      else { await page.mouse.move(x, y); await page.mouse.down({ clickCount: n }); await page.mouse.up({ clickCount: n }); }
      if (n === 1) await page.waitForTimeout(110);
    }
    await page.waitForTimeout(700);
  };
  const fill = async (page: Page) => {
    await page.locator("#file:visible").setInputFiles({ name: "r.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") });
    await page.locator("#tx:visible").fill("77120458");
    await page.locator("#phone:visible").fill("+967 771 234 567");
  };

  test("going on to the receipt does not also send it", async ({ page }) => {
    await page.goto("/ar/p/chatgpt");
    await pay(page).click();
    const id = await opened(page);
    const sent = writes(page);
    await page.waitForTimeout(500);
    await twice(page, next(page));
    await expect(send(page)).toBeVisible();
    await expect(page.locator(".sheet:visible .error")).toHaveCount(0); // nothing is marked as wrong before it was filled in
    await fill(page);
    await toTransfer(page).click();
    await expect(next(page)).toBeVisible();
    await page.waitForTimeout(500);
    await twice(page, next(page));
    await expect(send(page)).toBeVisible();
    expect(sent).toEqual([]);
    expect(await status(id)).toBe("awaiting_payment");
  });

  test("the arrow on the receipt goes back one step only", async ({ page }) => {
    await page.goto("/ar/p/chatgpt");
    await pay(page).click();
    await opened(page);
    const link = page.url();
    await next(page).click();
    await expect(send(page)).toBeVisible();
    await page.waitForTimeout(500);
    await twice(page, toTransfer(page));
    expect(page.url()).toBe(link);
    await expect(next(page)).toBeVisible();
  });

  test("sending sends one receipt, and changing asks once", async ({ page }) => {
    await page.goto("/ar/p/chatgpt");
    await pay(page).click();
    await opened(page);
    const sent = writes(page);
    await next(page).click();
    await fill(page);
    await page.route("**/receipt", async (r) => { await new Promise((ok) => setTimeout(ok, 400)); await r.abort(); });
    await page.waitForTimeout(500);
    await twice(page, send(page));
    expect(sent.filter((u) => u.endsWith("/receipt"))).toHaveLength(1);
    await page.route("**/order/**", async (r) => { if (r.request().method() === "POST") await new Promise((ok) => setTimeout(ok, 400)); await r.continue(); });
    await twice(page, page.getByRole("button", { name: "تعديل الطلب" }));
    await expect(page).toHaveURL(/\/ar\/p\/chatgpt$/);
    expect(sent.filter((u) => !u.endsWith("/receipt"))).toHaveLength(1);
  });
});

test("the browser's back never offers to pay an order that is closed", async ({ page }) => {
  for (const close of ["إلغاء الطلب", "تعديل الطلب"]) for (const onReceipt of [false, true]) {
    await page.goto("/ar/p/chatgpt");
    await expect(pay(page)).toBeEnabled();
    await pay(page).click();
    const id = await opened(page);
    if (onReceipt) { await next(page).click(); await expect(send(page)).toBeVisible(); }
    await page.getByRole("button", { name: close }).click();
    if (close === "إلغاء الطلب") await expect(page.getByRole("heading", { name: "أُلغي هذا الطلب" })).toBeVisible();
    else await expect(page).toHaveURL(/\/ar\/p\/chatgpt$/);
    await page.goBack();
    await expect(page.getByRole("heading", { name: "أُلغي هذا الطلب" }).or(pay(page)).first(), `${close} ${onReceipt}`).toBeVisible();
    await expect(next(page).or(send(page))).toHaveCount(0);
    await page.goto("/ar/p/chatgpt");
    await pay(page).click();
    await expect(page).not.toHaveURL(new RegExp(id.replaceAll("-", "")));
    await opened(page);
  }
});

test("the order's secret stays out of the plan's page, its requests and the console", async ({ page }) => {
  const said: string[] = [];
  page.on("console", (m) => said.push(m.text()));
  await page.goto("/ar/p/chatgpt");
  await pay(page).click();
  await opened(page);
  const token = page.url().split("/").pop()!;
  await toPlan(page).click();
  await expect(pay(page)).toBeEnabled();
  const asked: string[] = [];
  // The store's own cookie for "my orders" is left out: it goes to the store alone, and no script can read it.
  page.on("request", async (r) => { const { cookie, ...rest } = await r.allHeaders().catch(() => ({}) as Record<string, string>); void cookie; asked.push(r.url(), JSON.stringify(rest), r.postData() ?? ""); });
  await page.reload();
  await expect(pay(page)).toBeEnabled();
  await press(page, "type", "حساب خاص");
  await page.waitForTimeout(800); // whatever it fetches ahead is asked for by then
  expect(asked.length).toBeGreaterThan(3);
  expect(asked.join("\n")).not.toContain(token);
  expect(said.join("\n")).not.toContain(token);
  expect(await page.content()).not.toContain(token);
  expect(page.url()).not.toContain(token);
  expect(await page.evaluate(() => JSON.stringify(localStorage) + document.cookie)).not.toContain(token);
});

test("forward to the receipt after another wallet: nothing moves until the button is pressed", async ({ page }) => {
  await page.goto("/ar/p/chatgpt");
  await pay(page).click();
  const id = await opened(page);
  const wallet = (n: number) => page.locator("label.wallet:visible").nth(n);
  const number = page.locator(".pay-to:visible .number");
  const first = await number.textContent();
  await next(page).click();
  await page.locator("#tx:visible").fill("77120458");
  await page.goBack();
  await wallet(1).click();
  await expect(number).not.toHaveText(first!);
  await page.goForward();
  await expect(page.getByText("تغيّرت بيانات التحويل. راجع المحفظة والمبلغ قبل أن تكمل.")).toBeVisible();
  await expect(send(page)).toHaveCount(0);
  await wallet(0).click(); // back to the first wallet: still on the transfer, with its number shown
  await expect(number).toHaveText(first!);
  await expect(next(page)).toBeVisible();
  await expect(send(page)).toHaveCount(0);
  await next(page).click();
  await expect(page.locator("#tx:visible")).toHaveValue("77120458"); // it is the same transfer
  await toTransfer(page).click();
  await wallet(1).click();
  await next(page).click();
  await expect(page.locator("#tx:visible")).toHaveValue(""); // and this one is not
  await page.goBack();
  await expect(next(page)).toBeVisible();
  await toPlan(page).click();
  await expect(page).toHaveURL(/\/ar\/p\/chatgpt$/);
  await pay(page).click();
  expect(await opened(page)).toBe(id);
});

test("my orders: an empty device, a failed sign-in and a broken link have exits in both languages", async ({ page }) => {
  for (const lang of ["ar", "en"]) {
    await page.goto(`/${lang}/orders?login=failed`);
    await expect(page.locator(".post-empty")).toBeVisible();
    await expect(page.locator(".post-empty a")).toHaveAttribute("href", `/${lang}/subscriptions`);
    await expect(page.locator(".post-body [role=alert]")).toBeVisible();
    await expect(page.locator(".post-list")).toHaveCount(0);
    await page.goto(`/${lang}/order/not-an-order`);
    for (const target of ["ar", "en"]) {
      const exit = page.locator(`.post-empty [lang="${target}"] a`);
      await expect(exit).toBeVisible();
      await expect(exit).toHaveAttribute("href", `/${target}/subscriptions`);
    }
  }
});

test("short and rejected payments keep the original order, display the amounts and never share the private link", async ({ page }) => {
  await page.goto("/ar/p/chatgpt");
  await pay(page).click();
  const id = await opened(page);
  const link = page.url();
  const privatePart = new URL(link).pathname.split("/").pop()!;
  await sql`update orders set status = 'underpaid', region_id = 'sar', amount = 30.50, amount_received = 18.35 where id = ${id}`;
  for (const lang of ["ar", "en"]) {
    await page.goto(`/${lang}/order/${privatePart}`);
    await expect(page.locator(".post-due")).toContainText("18.35");
    await expect(page.locator(".post-due")).toContainText("12.15");
    await expect(page.locator(".post-progress [aria-current=step]")).toHaveAttribute("data-fix", "true");
    await expect(page.locator(".post-main a")).toHaveAttribute("href", `/${lang}/order/${privatePart}?step=pay`);
    const privateText = await page.locator("body").innerText();
    expect(privateText.includes(privatePart)).toBe(false);
    for (const external of await page.locator('a[href^="https:"]').all()) {
      expect((await external.getAttribute("href"))!.includes(privatePart)).toBe(false);
      await expect(external).toHaveAttribute("rel", /noreferrer/);
    }
  }
  const note = "Check the receipt " + "x".repeat(175);
  await sql`update orders set status = 'rejected', review_note = ${note} where id = ${id}`;
  await page.goto(link);
  await expect(page.locator(".post-main .notice")).toContainText(note);
  await expect(page.locator(".post-due")).toHaveCount(0);
  for (const width of [320, 360, 390, 880, 1440]) {
    await page.setViewportSize({ width, height: 822 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.getByRole("link", { name: "رفع سند جديد" }).click();
  await expect(next(page)).toBeEnabled();
  expect(await status(id)).toBe("rejected");
});

test("a delivered email plan hides the address at expiry and does not offer another renewal when one is open", async ({ page }) => {
  await page.goto("/ar/p/chatgpt");
  await press(page, "type", "حساب خاص");
  await pay(page).click();
  const id = await opened(page);
  const link = page.url();
  const email = "fixture@example.test";
  const [sub] = await sql`
    insert into subscriptions (product_id, product_name, delivery, starts_at, ends_at, price_sar, price_days, lang, customer_email, last_order_id)
    select product_id, product_name, 'email', now() - interval '2 days', now() + interval '28 days', price_sar, 30, lang, ${email}, id
    from orders where id = ${id} returning id`;
  try {
    await sql`update orders set status = 'delivered', subscription_id = ${sub.id} where id = ${id}`;
    await page.goto(link);
    await expect(page.locator(".post-email")).toHaveText(email);
    await expect(page.locator(".post-access")).toHaveCount(0);
    await expect(page.locator(".post-main form")).toHaveCount(1);
    await page.goto(link + "?renew=off");
    await expect(page.locator(".post-main [role=alert]")).toBeVisible();
    await expect(page.locator(".post-main form")).toHaveCount(0);
    await sql`update subscriptions set ends_at = now() - interval '1 hour' where id = ${sub.id}`;
    await page.goto(link);
    await expect(page.locator(".post-title h1")).toContainText("انتهى اشتراكك");
    await expect(page.locator(".post-main form")).toHaveCount(1);
    expect((await page.locator("body").innerText()).includes(email)).toBe(false);
    const [follow] = await sql`
      insert into orders (product_id, product_name, delivery, months, price_sar, rates, kind, subscription_id, term_days)
      select product_id, product_name, delivery, months, price_sar, rates, 'renewal', ${sub.id}, term_days from orders where id = ${id} returning id`;
    made.add(follow.id);
    await page.reload();
    await expect(page.locator(".post-main a")).toHaveAttribute("href", /^\/ar\/order\/[\w-]{56}$/);
    await expect(page.locator(".post-main form")).toHaveCount(0);
  } finally {
    await sql`update orders set subscription_id = null where subscription_id = ${sub.id}`;
    await sql`delete from subscriptions where id = ${sub.id}`;
  }
});
