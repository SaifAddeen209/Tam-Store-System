import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import postgres from "postgres";

/**
 * The product cards. Needs the local database with example data, and the same DATABASE_URL as the server.
 * It adds two products without a logo, one with a long name, a high price and a sale, one out of stock, and takes them away at the end.
 * The manager it needs for the panel has a random password, and is removed, or shut out for good when the panel's log still names it.
 */
const url = process.env.DATABASE_URL ?? "postgres://postgres@localhost:5433/tam";
if (!["localhost", "127.0.0.1"].includes(new URL(url).hostname)) throw new Error("These tests write example products and orders: use a local database");
const sql = postgres(url, { max: 1 });

const id = (key: "long" | "out") => `test-card-${key}-${test.info().project.name}`; // phone and desktop may run side by side
const longName = "Microsoft Office 365 Professional Plus Family Edition", oneWord = "Storytellingstudio";

/** Takes away one manager made here. The panel's log keeps who did what, so one it names stays, with no password, invitation, session or access. */
async function removeManager(staff: string) {
  await sql`delete from staff_sessions where staff_id = ${staff}`;
  await sql`delete from staff where id = ${staff}`.catch(async (e: { code?: string }) => {
    if (e.code !== "23503") throw e;
    await sql`update staff set active = false, password_hash = null, invite_hash = null, invite_expires_at = null where id = ${staff}`;
  });
  const [left] = await sql`select active, password_hash, invite_hash, (select count(*)::int from staff_sessions where staff_id = s.id) as sessions from staff s where id = ${staff}`;
  if (left) expect(left).toEqual({ active: false, password_hash: null, invite_hash: null, sessions: 0 });
}
/** Changes made straight in the database show at once only after something is saved in the panel. */
async function showCatalog(browser: Browser) {
  const token = randomBytes(32).toString("base64url"), password = randomBytes(24).toString("base64url"), base = test.info().project.use.baseURL;
  const [{ id: staff }] = await sql<{ id: string }[]>`insert into staff (name, email, role, invite_hash, invite_expires_at)
    values ('المدير', ${`${randomBytes(6).toString("hex")}@example.com`}, 'manager', ${createHash("sha256").update(token).digest("base64url")}, now() + interval '1 hour') returning id`;
  try {
    const page = await browser.newPage();
    try {
      await page.goto(`${base}/admin/join/${token}`);
      await page.getByLabel("كلمة المرور، 10 خانات أو أكثر").fill(password);
      await page.getByLabel("كلمة المرور مرة أخرى").fill(password);
      await page.getByRole("button", { name: "حفظ والدخول" }).click();
      await expect(page.getByRole("navigation", { name: "أقسام اللوحة" })).toBeVisible();
      await page.goto(`${base}/admin/products/netflix`);
      await page.getByRole("button", { name: "حفظ المنتج" }).click();
      await expect(page.getByText("حفظت Netflix.")).toBeVisible();
    } finally {
      await page.close();
    }
  } finally {
    await removeManager(staff);
  }
}
async function clear() {
  for (const key of ["long", "out"] as const) {
    await sql`delete from orders where product_id = ${id(key)}`;
    await sql`delete from products where id = ${id(key)}`;
  }
}
test.beforeAll(async ({ browser }) => {
  await clear();
  for (const key of ["long", "out"] as const) {
    await sql`insert into products (id, name, category_id, sort, in_stock) values (${id(key)}, ${key === "long" ? longName : oneWord}, 'ai', 900, ${key === "long"})`;
    for (const months of [1, 3]) await sql`insert into product_options (product_id, delivery, months, price_sar) values (${id(key)}, 'shared', ${months}, ${88888.88 * months})`;
  }
  await sql`insert into orders (lang, product_id, product_name, delivery, months, price_sar, rates, region_id, ip_hash, term_days, status)
    select 'ar', ${id("long")}, ${longName}, 'shared', 1, 88888.88, json_build_array(json_build_object('id', id, 'nameAr', name_ar, 'nameEn', name_en, 'symbolAr', symbol_ar, 'symbolEn', symbol_en, 'decimals', decimals, 'rate', rate)), id, 'test', 30, 'delivered'
    from regions where id = 'san'`;
  await showCatalog(browser);
});
test.afterAll(async ({ browser }) => {
  try {
    await clear();
    await showCatalog(browser);
  } finally {
    await sql.end();
  }
});

const card = (page: Page, product: string) => page.locator(`.cards .card[href$="/p/${product}"]:visible`);
const css = (e: Locator, of: string) => e.evaluate((x, p) => getComputedStyle(x).getPropertyValue(p), of);
const payFrom = (page: Page, region: string) => page.locator(".region:visible select").selectOption(region);
const showAll = async (page: Page) => {
  await page.locator(".view-all").click();
  await expect(page).toHaveURL(/\/subscriptions$/);
  await expect(card(page, id("long"))).toBeVisible();
};
/** Where a part of the card is, counted from the card's own top left corner. */
const parts = (e: Locator) => e.evaluate((c) => {
  const k = c.getBoundingClientRect(), o: Record<string, { w: number; h: number; left: number; right: number; mid: number }> = {};
  for (const [name, find] of Object.entries({ card: null, wave: ".wave", plate: ".plate", mark: ".plate img", name: ".name", kind: ".kind", cut: ".card-cut", price: ".price", from: ".cost small", go: ".go" })) {
    const r = find ? c.querySelector(find)!.getBoundingClientRect() : k;
    o[name] = { w: r.width, h: r.height, left: r.left - k.left, right: k.right - r.right, mid: r.top + r.height / 2 - k.top };
  }
  return o;
});
const near = (got: number, want: number, what: string, by = 0.6) => expect(Math.abs(got - want), `${what}: ${got}, wanted ${want}`).toBeLessThanOrEqual(by);

for (const lang of ["ar", "en"] as const) {
  test(`the ticket has its sizes on a wide screen and on a phone (${lang})`, async ({ page }) => {
    const start = lang === "ar" ? "right" : "left", end = lang === "ar" ? "left" : "right";
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/${lang}`);
    await page.evaluate(() => document.fonts.ready);
    const first = card(page, "chatgpt");
    const row = await page.locator(".cards .card").evaluateAll((all) => all.slice(0, 5).map((e) => e.getBoundingClientRect().toJSON() as DOMRect));
    expect(new Set(row.slice(0, 4).map((r) => r.top)).size).toBe(1);
    expect(row[4].top).toBeGreaterThan(row[0].top);
    near(Math.abs(row[0].left - row[1].left) - row[0].width, 18, "gap");
    let p = await parts(first);
    for (const [what, got, want] of [
      ["width", p.card.w, 286.5], ["height", p.card.h, 252], ["waves", p.wave.h, 90], ["waves reach the sides", p.wave.w, 286.5], ["plate", p.plate.w, 61], ["plate height", p.plate.h, 61], ["logo", p.mark.h, 42.7],
      ["name", p.name.mid, 113], ["badge", p.kind.mid, 146], ["badge height", p.kind.h, 27], ["cut", p.cut.mid, 176], ["button width", p.go.w, 143], ["button height", p.go.h, 48], ["button", p.go.mid, 214],
      ["button from the edge", p.go[end], 17], ["price from the edge", p.price[start], 17],
    ] as const) near(got, want, what);
    expect(p.from.mid).toBeLessThan(p.price.mid - 10); // its words are above it
    expect(await css(first, "border-radius")).toBe("21px");
    const size = async (part: string) => parseFloat(await css(first.locator(part), "font-size"));
    near(await size(".name"), 22, "name's size", 0.1);
    near(await size(".kind"), 15, "badge's size", 0.1);
    // "YER" is wider than "ر.ي", so beside the button the English price is a little smaller.
    if (lang === "ar") near(await size(".price"), 22.6, "price's size", 0.1);
    else expect(await size(".price")).toBeGreaterThan(19.7);

    await page.setViewportSize({ width: 390, height: 844 });
    p = await parts(first);
    for (const [what, got, want] of [
      ["width", p.card.w, 173], ["height", p.card.h, 228], ["waves", p.wave.h, 64], ["plate", p.plate.w, 45], ["name", p.name.mid, 82], ["badge", p.kind.mid, 109], ["badge height", p.kind.h, 23],
      ["cut", p.cut.mid, 131], ["price", p.price.mid, 151], ["button", p.go.mid, 196], ["button height", p.go.h, 44], ["button from one side", p.go.left, 11], ["button from the other", p.go.right, 11],
    ] as const) near(got, want, what);
    near(p.from.mid, p.price.mid, "the price and its words in one line", 5);
    expect(p.from[start]).toBeLessThan(p.price[start]);
    expect(await css(first, "border-radius")).toBe("17px");
    expect(parseFloat(await css(first.locator(".price"), "font-size"))).toBeCloseTo(19.7, 1);
    const [a, b] = await page.locator(".cards .card").evaluateAll((all) => all.slice(0, 2).map((e) => e.getBoundingClientRect().toJSON() as DOMRect));
    near(Math.abs(a.left - b.left) - a.width, 12, "gap");
    near(Math.min(a.left, b.left), 16, "margin");
  });
}

test("the card has its colours by day and by night, also when it follows the device, and logos keep theirs", async ({ page }) => {
  const look = {
    light: { paper: "rgb(255, 255, 255)", go: "rgb(17, 18, 21)", words: "rgb(255, 255, 255)", arrow: "rgb(255, 203, 34)", badge: "rgb(80, 84, 96)", pill: "rgb(243, 244, 246)", dash: "rgb(205, 208, 214)" },
    dark: { paper: "rgb(22, 23, 27)", go: "rgb(255, 203, 34)", words: "rgb(11, 12, 16)", arrow: "rgb(11, 12, 16)", badge: "rgb(214, 216, 222)", pill: "rgb(36, 38, 44)", dash: "rgb(72, 75, 82)" },
  };
  const first = card(page, "chatgpt"), cut = first.locator(".card-cut"), wide = page.viewportSize()!.width >= 1100;
  await page.goto("/ar");
  await expect(first.locator(".kind")).toHaveCSS("font-weight", "600");
  await expect(cut).toHaveCSS("height", "1px");
  // The choice, the device's own setting, and what shows.
  for (const [name, device, shows] of [["فاتح", "dark", "light"], ["داكن", "light", "dark"], ["حسب الجهاز", "light", "light"], ["حسب الجهاز", "dark", "dark"]] as const) {
    await page.emulateMedia({ colorScheme: device });
    await page.getByRole("button", { name: "المظهر" }).click();
    await page.getByRole("menuitemradio", { name }).click();
    await page.mouse.move(1, 1);
    const want = look[shows], go = first.locator(".go");
    await expect(first).toHaveCSS("background-color", want.paper);
    await expect(go).toHaveCSS("background-color", want.go);
    await expect(go).toHaveCSS("color", want.words);
    await expect(go.locator("svg")).toHaveCSS("color", want.arrow);
    await expect(first.locator(".kind")).toHaveCSS("color", want.badge);
    await expect(first.locator(".kind")).toHaveCSS("background-color", want.pill);
    // Dashes of 4px every 7px on a phone, and of 5px every 9px on a wide screen.
    const [on, step] = wide ? [5, 9] : [4, 7];
    await expect(cut).toHaveCSS("background-image", `repeating-linear-gradient(90deg, ${want.dash} 0px, ${want.dash} ${on}px, rgba(0, 0, 0, 0) ${on}px, rgba(0, 0, 0, 0) ${step}px)`);
    await expect(first.locator(".wave")).toHaveCSS("background-image", new RegExp(`/tickets/chatgpt-${shows}\\.webp`));
    await expect(first.locator(".plate")).toHaveCSS("background-image", /rgb\(255, 255, 255\)/);
    await expect(first.locator(".plate img")).toHaveCSS("filter", "none");
    expect(await first.evaluate((e) => getComputedStyle(e, "::before").content)).toBe("none"); // the old gold line is gone
  }
});

test("every card has its waves and its logo, also a product the store has no picture for", async ({ page, request }) => {
  await page.goto("/ar");
  await showAll(page);
  const all = page.locator(".cards .card");
  const seen = await all.evaluateAll((cards) => cards.map((c) => {
    const w = c.querySelector<HTMLElement>(".wave")!, img = c.querySelector(".plate img");
    return { waves: ["--day", "--night"].map((v) => w.style.getPropertyValue(v).replace(/^url\("?|"?\)$/g, "")), logo: img?.getAttribute("src") ?? null, letter: img ? null : c.querySelector(".plate")!.textContent };
  }));
  const files = new Set(seen.flatMap((s) => [...s.waves, ...(s.logo ? [s.logo] : [])]));
  for (const file of files) expect((await request.get(file)).status(), file).toBe(200);
  expect([...files].filter((f) => f.startsWith("/tickets/")).length).toBe(16);
  const own = card(page, id("long"));
  await expect(own.locator(".plate")).toHaveText("M");
  await expect(own.locator(".plate .app")).toHaveCSS("color", "rgb(11, 12, 16)"); // on white, by night too
  await expect(own.locator(".wave")).toHaveCSS("background-image", /\/tickets\/capcut-/);
});

/** The name's lines, as the middle of each from the card's top, and the words that are split over two lines. */
const nameLines = (e: Locator) => e.evaluate((c) => {
  const top = c.getBoundingClientRect().top, name = c.querySelector(".name")!, text = name.firstChild as Text;
  const lines = (from: number, to: number) => { const r = document.createRange(); r.setStart(text, from); r.setEnd(text, to); return [...new Set([...r.getClientRects()].map((x) => +(x.top + x.height / 2 - top).toFixed(1)))]; };
  return { mids: lines(0, text.length), split: [...text.data.matchAll(/\S+/g)].filter((w) => lines(w.index, w.index + w[0].length).length > 1).map((w) => w[0]) };
});

test("a long name takes two smaller lines on a phone, and its row is no taller", async ({ page }) => {
  for (const lang of ["ar", "en"] as const) for (const theme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: theme });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/${lang}`);
    await page.evaluate(() => document.fonts.ready);
    const office = card(page, "microsoft-office-365"), name = office.locator(".name");
    let p = await parts(office), lines = await nameLines(office);
    await expect(name).toHaveText("Microsoft Office 365");
    near(parseFloat(await css(name, "font-size")), 14, "two lines' letters", 0.05);
    near(parseFloat(await css(name, "line-height")), 15, "two lines' height", 0.05);
    expect(lines.mids.length).toBe(2);
    near(lines.mids[0], 74, "first line", 1);
    near(lines.mids[1], 89, "second line", 1);
    for (const [what, got, want] of [["height", p.card.h, 228], ["badge", p.kind.mid, 109], ["badge height", p.kind.h, 23], ["cut", p.cut.mid, 131], ["price", p.price.mid, 151], ["button", p.go.mid, 196]] as const) near(got, want, what);
    await page.setViewportSize({ width: 1440, height: 900 });
    p = await parts(office);
    lines = await nameLines(office);
    expect(lines.mids.length).toBe(1);
    near(lines.mids[0], 113, "one line on a wide screen");
    near(parseFloat(await css(name, "font-size")), 22, "its letters there", 0.1);
    near(p.card.h, 252, "height there");
  }
  // A name too long for two lines makes room for a third; a single long word stays whole, on one line.
  await page.setViewportSize({ width: 390, height: 844 });
  await showAll(page);
  const own = await nameLines(card(page, id("long")));
  expect(own.mids.length).toBe(3);
  expect(own.split).toEqual([]);
  near((await card(page, id("long")).boundingBox())!.height, 228 + 15, "one more line");
  expect(await nameLines(card(page, id("out")))).toMatchObject({ mids: { length: 1 }, split: [] });
});

test("the whole card is one link that shows the keyboard, and reads out what it no longer shows", async ({ page }) => {
  await page.goto("/ar");
  const first = card(page, "chatgpt");
  await expect(first.locator("a, button, [tabindex]")).toHaveCount(0);
  await expect(first).toHaveAccessibleName(/^ChatGPT مشترك أو على بريدك .*يبدأ من 4,200 ر\.ي عرض الباقات$/);
  await expect(first.locator(".kind svg")).toHaveAttribute("data-icon", "users");
  await expect(card(page, "netflix").locator(".kind svg")).toHaveAttribute("data-icon", "users");
  await expect(card(page, "claude").locator(".kind svg")).toHaveAttribute("data-icon", "mail");
  await page.locator(".view-all").focus();
  await page.keyboard.press("Tab");
  await expect(first).toBeFocused();
  expect(await css(first, "outline-style")).toBe("solid");
  expect(await css(first, "outline-width")).toBe("3px");
  await showAll(page);
  // One sale: said to a screen reader, not drawn, and still on the product's own page.
  const sold = card(page, id("long"));
  await expect(sold).toHaveAccessibleName(/بيع مرة واحدة/);
  const said = (await sold.getByText("بيع مرة واحدة").boundingBox())!;
  expect(said.width * said.height).toBeLessThanOrEqual(1);
  await sold.locator(".wave").click(); // anywhere on it
  await expect(page).toHaveURL(new RegExp(`/ar/p/${id("long")}$`));
  await expect(page.getByText("بيع مرة واحدة").filter({ visible: true })).toBeVisible();
  await page.goBack();
  await card(page, "netflix").press("Enter");
  await expect(page).toHaveURL(/\/ar\/p\/netflix$/);
});

test("one long word stays whole on a phone, also in the much wider letters of some devices", async ({ page }) => {
  for (const lang of ["ar", "en"]) {
    await page.goto(`/${lang}/subscriptions`);
    await page.evaluate(() => document.fonts.ready);
    const one = card(page, id("out")), name = one.locator(".name");
    await expect(name).toHaveText(oneWord);
    for (const width of [320, 360, 390, 430]) for (const wide of [0, 11.2]) { // as this computer draws it, and as wide as the widest common bold letters: 11.2 times their size
      await page.setViewportSize({ width, height: 844 });
      await name.evaluate((e, ems) => {
        const own = (e as HTMLElement).style, all = document.createRange();
        own.letterSpacing = "0";
        own.whiteSpace = "nowrap";
        all.selectNodeContents(e);
        const now = all.getBoundingClientRect().width / parseFloat(getComputedStyle(e).fontSize);
        own.whiteSpace = "";
        own.letterSpacing = `${Math.max(0, ems - now) / e.textContent!.length}em`;
      }, wide);
      const what = `${lang} ${width} ${wide}`;
      expect(await nameLines(one), what).toMatchObject({ mids: { length: 1 }, split: [] });
      expect(parseFloat(await css(name, "font-size")), what).toBeGreaterThanOrEqual(11);
      const room = await one.evaluate((c) => {
        const box = c.getBoundingClientRect(), r = document.createRange();
        r.selectNodeContents(c.querySelector(".name")!);
        return Math.min(r.getBoundingClientRect().left - box.left, box.right - r.getBoundingClientRect().right);
      });
      expect(room, what).toBeGreaterThanOrEqual(3);
    }
  }
});

test("long names, high prices, fractions and missing prices stay whole at every size", async ({ page }) => {
  for (const [lang, theme] of [["ar", "light"], ["en", "dark"]] as const) {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto(`/${lang}`);
    await showAll(page);
    await page.mouse.move(0, 0); // a card under the pointer is on the move while it is measured
    await page.evaluate(() => document.fonts.ready);
    for (const region of ["ade", "kwd"] as const) {
      await payFrom(page, region);
      await expect(card(page, id("long")).locator(".price")).toHaveText({ "ar ade": "37,777,774 ر.ي", "en ade": "37,777,774 YER", "ar kwd": "7,288.888 د.ك", "en kwd": "7,288.888 KWD" }[`${lang} ${region}` as const]);
      for (const width of [320, 390, 430, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 844 });
        const wrong = await page.locator(".cards:visible").evaluate((list) => {
          const found: string[] = [], box = (e: Element) => e.getBoundingClientRect();
          if (document.documentElement.scrollWidth > innerWidth) found.push("the page is too wide");
          for (const c of list.querySelectorAll(".card")) {
            const name = c.querySelector(".name")!.textContent, k = box(c), text = c.querySelector(".name")!.firstChild as Text;
            for (const word of text.data.matchAll(/\S+/g)) {
              const r = document.createRange();
              r.setStart(text, word.index);
              r.setEnd(text, word.index + word[0].length);
              if (new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size > 1) found.push(`${name}: a word is split`);
            }
            const all = [".plate", ".name", ".kind", ".price", ".go"].flatMap((s) => { const e = c.querySelector(s); return e ? [{ s, e, r: box(e) }] : []; });
            all.forEach(({ s, e, r }, i) => {
              if (r.left < k.left + 3 || r.right > k.right - 3 || r.bottom > k.bottom - 6) found.push(`${name}: ${s} leaves the card`);
              if (s !== ".plate" && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline") found.push(`${name}: ${s} is cut`);
              // A mark's own drawing covers at most the middle three quarters of its canvas; the wide ones fit whole.
              const mark = e.querySelector<HTMLElement>(":scope > img");
              if (mark && box(mark).width * (e.getAttribute("data-fit") === "wide" ? 1 : 0.75) > r.width) found.push(`${name}: the logo leaves its plate`);
              for (const z of all.slice(i + 1)) if (Math.min(r.right, z.r.right) - Math.max(r.left, z.r.left) > 0.5 && Math.min(r.bottom, z.r.bottom) - Math.max(r.top, z.r.top) > 0.5) found.push(`${name}: ${s} is over ${z.s}`);
            });
            if (box(c.querySelector(".go")!).height < 44) found.push(`${name}: the button is low`);
          }
          return found;
        });
        expect(wrong, `${lang} ${region} ${width}`).toEqual([]);
      }
    }
    // Out of stock: it says so, has no price, and still leads to its page.
    const out = card(page, id("out"));
    await expect(out.locator(".kind")).toHaveText({ ar: "غير متوفر الآن", en: "Not available now" }[lang]);
    await expect(out.locator(".price, .cost")).toHaveCount(0);
    await expect(out).toHaveAttribute("href", `/${lang}/p/${id("out")}`);
  }
});

test("the picks keep their order with a short last row in the middle, and search shows the same cards", async ({ page }) => {
  await page.goto("/ar");
  const all = page.locator(".cards .card");
  const wanted = await sql<{ id: string }[]>`select id from products where active and featured_rank is not null order by featured_rank`;
  expect(await all.evaluateAll((cards) => cards.map((c) => c.getAttribute("href")!.split("/").pop()))).toEqual(wanted.map((p) => p.id));
  if (wanted.length % 4 === 1 && page.viewportSize()!.width >= 1100) {
    const last = (await all.last().boundingBox())!;
    near(last.x + last.width / 2, await page.evaluate(() => document.documentElement.clientWidth / 2), "the last card's middle", 1);
  }
  if ((await page.getByRole("button", { name: "فتح البحث" }).count()) > 0) await page.getByRole("button", { name: "فتح البحث" }).click();
  await page.getByRole("searchbox").fill("net");
  await expect(all).toHaveCount(1);
  await expect(all.locator(".wave")).toHaveCSS("background-image", /\/tickets\/netflix-/);
  await expect(all.locator(".price")).toHaveText("1,680 ر.ي");
  await expect(page.locator(".cards.even")).toHaveCount(0);
});
