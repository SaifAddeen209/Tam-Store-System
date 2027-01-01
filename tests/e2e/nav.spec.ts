import { expect, test, type Locator, type Page } from "@playwright/test";

/** The bar at the top: across the window on every storefront page. Needs the local database with example data: npm run db:demo */
const words = {
  ar: { open: "فتح البحث", close: "إغلاق البحث", clear: "مسح البحث", from: "أدفع من", home: "الرئيسية", plans: "الاشتراكات", mine: "طلباتي", theme: "المظهر", results: "نتائج البحث", picks: "اشتراكات مختارة", other: "English" },
  en: { open: "Open search", close: "Close search", clear: "Clear search", from: "I pay from", home: "Home", plans: "Subscriptions", mine: "My orders", theme: "Appearance", results: "Search results", picks: "Selected subscriptions", other: "العربية" },
};
const t = words.ar;
const bar = (page: Page) => page.locator(".bar .top:visible");
const field = (page: Page) => page.getByRole("searchbox");
const box = async (e: Locator) => (await e.boundingBox())!;
const bottom = async (page: Page) => { const b = await box(bar(page)); return b.y + b.height; };
const scrolled = (page: Page) => page.evaluate(() => Math.round(scrollY));
const go = (page: Page, y: number) => page.evaluate((top) => scrollTo({ top, behavior: "instant" }), y);
const colour = (e: Locator, of: "backgroundColor" | "color") => e.evaluate((x, p) => getComputedStyle(x)[p], of);
const yellow = "rgb(255, 203, 34)", black = "rgb(11, 12, 16)";
/** How far the sections' row starts under the bar. */
const gap = async (page: Page) => (await box(page.locator(".shelf:visible"))).y - (await bottom(page));

for (const lang of ["ar", "en"] as const) {
  test(`one bar, at its size and in its order (${lang})`, async ({ page }) => {
    const w = words[lang];
    const inOrder = async (all: Locator[]) => {
      const at = await Promise.all(all.map(box));
      const line = lang === "ar" ? at.map((b) => -b.x - b.width) : at.map((b) => b.x);
      expect(line).toEqual([...line].sort((a, z) => a - z));
    };
    const nav = page.locator(".main-nav:visible");
    const from = page.locator(".region:visible"), other = page.locator(".lang-link:visible"), look = page.locator(".icon-btn:visible"), logo = page.locator(".logo:visible");

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/${lang}`);
    expect(await box(bar(page))).toEqual({ x: 0, y: 0, width: 1440, height: 62 });
    expect((await box(page.locator(".hero-in"))).y).toBe(78);
    await inOrder([logo, nav.getByRole("link", { name: w.home }), nav.getByRole("link", { name: w.plans }), page.locator(".orders-link:visible"), page.locator(".search-box"), from, other, look]);
    const search = await box(page.locator(".search-box"));
    expect(search.height).toBe(44);
    expect(search.width).toBeGreaterThan(400);
    await expect(page.getByRole("button", { name: w.open })).toBeHidden(); // there is room for the field itself
    const here = nav.getByRole("link", { name: w.home });
    // The page you are on has a yellow underline.
    expect(await here.evaluate((e) => { const s = getComputedStyle(e, "::after"); return [s.backgroundColor, s.height, s.bottom]; })).toEqual([yellow, "3px", "0px"]);
    expect(await colour(here, "backgroundColor")).toBe("rgba(0, 0, 0, 0)");
    await expect(nav.locator("[aria-current]")).toHaveCount(1);

    await page.setViewportSize({ width: 390, height: 844 });
    expect(await box(bar(page))).toEqual({ x: 0, y: 0, width: 390, height: 56 });
    expect((await box(page.locator(".hero-in"))).y).toBe(66);
    const open = page.getByRole("button", { name: w.open });
    await inOrder([logo, from, other, look, open]);
    expect(await box(open)).toMatchObject({ width: 44, height: 44 });
    await expect(field(page)).toBeHidden();
    await expect(page.locator(".orders-link:visible")).toHaveCount(0); // the bar at the bottom has it
    await expect(page.locator(".tabbar").getByRole("link", { name: w.mine })).toBeVisible();

    // My orders uses the same edges, with the current link in exactly one bar.
    for (const [width, at, from] of [[1440, { x: 0, y: 0, width: 1440, height: 62 }, 900], [390, { x: 0, y: 0, width: 390, height: 56 }, 844]] as const) {
      await page.setViewportSize({ width, height: from });
      await page.goto(`/${lang}/orders`);
      expect(await box(bar(page))).toEqual(at);
      const mine = page.locator(".orders-link:visible, .tabbar a[aria-current]:visible");
      await expect(mine).toHaveCount(1);
      await expect(mine).toHaveAccessibleName(w.mine);
      await expect(mine).toHaveAttribute("aria-current", "page");
      expect(await colour(mine, "backgroundColor")).toBe("rgba(0, 0, 0, 0)");
      const line = await mine.evaluate((e, pseudo) => {
        const s = getComputedStyle(e, pseudo);
        return [s.backgroundColor, s.height];
      }, width === 1440 ? "::after" : "::before");
      expect(line).toEqual([yellow, "3px"]);
    }
  });
}

test("nothing in the bar meets, leaves it or is cut, at any size", async ({ page }) => {
  for (const [lang, theme] of [["ar", "light"], ["ar", "dark"], ["en", "light"], ["en", "dark"]] as const) {
    await page.emulateMedia({ colorScheme: theme });
    for (const path of ["", "/p/chatgpt", "/orders"]) {
      await page.goto(`/${lang}${path}`);
      const from = page.getByLabel(words[lang].from).filter({ visible: true });
      if (path !== "/orders") await from.selectOption("sar"); // the longest name
      else await expect(from).toHaveCount(0);
      for (const width of [320, 390, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 844 });
        const wrong = await bar(page).evaluate((top) => {
          const edge = top.getBoundingClientRect(), found: string[] = [];
          const parts = [...top.querySelectorAll<HTMLElement>(":scope > :not(.main-nav), .main-nav a")].filter((e) => e.offsetParent && e.offsetWidth);
          const at = parts.map((e) => e.getBoundingClientRect());
          if (document.documentElement.scrollWidth > innerWidth || edge.left < 0 || edge.right > innerWidth) found.push("too wide");
          at.forEach((r, i) => {
            const name = parts[i].className || parts[i].textContent;
            if (r.left < edge.left + 6 || r.right > edge.right - 6 || r.top < edge.top || r.bottom > edge.bottom) found.push(`${name} leaves the bar`);
            at.slice(i + 1).forEach((z) => { if (Math.min(r.right, z.right) - Math.max(r.left, z.left) > 0.5) found.push(`${name} is over another`); });
          });
          for (const e of top.querySelectorAll<HTMLElement>(".region-name, .main-nav a, .orders-link span")) {
            const r = e.getBoundingClientRect(), p = e.parentElement!.getBoundingClientRect();
            if (e.offsetParent && r.width > 1 && (e.scrollWidth > e.clientWidth + 1 || r.left < p.left - 0.5 || r.right > p.right + 0.5)) found.push(`${e.textContent} is cut`);
          }
          return found;
        });
        expect(wrong, `${lang}${path} ${theme} ${width}`).toEqual([]);
        // Without a bar at the bottom, "My orders" is up here on phones too.
        const phoneBar = await page.locator(".tabbar:visible").count();
        await expect(page.locator(".orders-link:visible"), `${path} ${width}`).toHaveCount(phoneBar ? 0 : 1);
      }
    }
  }
});

test("on a phone the search opens in the bar's place, and closing it leaves no filter behind", async ({ page }, info) => {
  test.skip(info.project.name !== "phone", "the field is always there on wide screens");
  await page.goto("/ar");
  const open = page.getByRole("button", { name: t.open }), close = page.getByRole("button", { name: t.close });
  const cards = page.locator(".cards .card");
  const usual = await cards.count();
  for (const way of ["button", "escape"]) {
    await open.click();
    await expect(field(page)).toBeFocused();
    await expect(open).toHaveCount(0);
    await expect(close).toHaveAttribute("aria-expanded", "true");
    for (const part of [".logo", ".region", ".lang-link", ".icon-btn"]) await expect(page.locator(`.bar ${part}`)).toBeHidden();
    const [f, c, b] = await Promise.all([box(page.locator(".search-box")), box(close), box(bar(page))]);
    expect(f.x).toBeGreaterThan(c.x + c.width);
    expect(f.x + f.width).toBeLessThan(b.x + b.width);
    await field(page).fill("canva");
    await expect(page.getByRole("heading", { name: t.results })).toBeVisible();
    await expect(cards).toHaveCount(1);
    if (way === "button") await close.click();
    else await field(page).press("Escape");
    await expect(open).toBeFocused();
    await expect(open).toHaveAttribute("aria-expanded", "false");
    await expect(field(page)).toBeHidden();
    await expect(page.locator(".bar .region")).toBeVisible();
    await expect(page.getByRole("heading", { name: t.picks })).toBeVisible();
    await expect(cards).toHaveCount(usual);
  }
  // Clearing is not closing: the field stays, ready for another word.
  await open.click();
  await field(page).fill("netflix");
  await page.getByRole("button", { name: t.clear }).click();
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toHaveValue("");
  await expect(cards).toHaveCount(usual);
});

for (const [what, from, to] of [
  ["a window made narrow", { width: 1440, height: 900 }, { width: 390, height: 844 }],
  ["a tablet turned upright", { width: 1024, height: 768 }, { width: 768, height: 1024 }],
] as const) {
  test(`a field left empty where it always shows does not take the bar's place later: ${what}`, async ({ page }) => {
    const open = page.getByRole("button", { name: t.open }), close = page.getByRole("button", { name: t.close });
    const parts = [".logo", ".lang-link", ".icon-btn", ".region"].map((part) => page.locator(`.bar ${part}:visible`)); // a page still arriving keeps an unseen copy for a moment
    const whole = async () => {
      await expect(field(page)).toBeHidden();
      await expect(open).toHaveAttribute("aria-expanded", "false");
      for (const part of parts) await expect(part).toBeVisible();
    };
    const inPlace = async (word: string) => {
      await expect(field(page)).toHaveValue(word);
      await expect(field(page)).toBeVisible();
      await expect(close).toHaveAttribute("aria-expanded", "true");
      for (const part of parts) await expect(part).toBeHidden();
    };
    const leave = () => field(page).evaluate((e) => (e as HTMLElement).blur());
    for (const path of ["/ar", "/ar/p/chatgpt"]) {
      await page.setViewportSize(from);
      await page.goto(path);
      await expect(open).toBeHidden();
      await field(page).click();
      await expect(field(page)).toBeFocused();
      await leave();
      await page.setViewportSize(to);
      await whole();

      // Again with a word: it is kept in sight, and clearing and closing do what they do on a phone.
      await page.setViewportSize(from);
      await field(page).click();
      await field(page).fill("canva");
      await leave();
      await page.setViewportSize(to);
      await inPlace("canva");
      if (path === "/ar") await expect(page.locator(".cards .card")).toHaveCount(1);
      await page.getByRole("button", { name: t.clear }).click();
      await expect(field(page)).toBeFocused();
      await inPlace("");
      await field(page).fill("canva");
      await field(page).press("Escape");
      await expect(open).toBeFocused();
      await whole();
      if (path === "/ar") await expect(page.getByRole("heading", { name: t.picks })).toBeVisible();

      // Still in the field when it gets narrow: it stays, with the keyboard in it.
      await page.setViewportSize(from);
      await field(page).click();
      await page.setViewportSize(to);
      await inPlace("");
      await expect(field(page)).toBeFocused();
      await close.click();
      await whole();
    }
  });
}

test("results found from another page are there with their word, and again on the way back", async ({ page }, info) => {
  const phone = info.project.name === "phone";
  await page.goto("/ar/p/netflix");
  if (phone) await page.getByRole("button", { name: t.open }).click();
  await field(page).fill("canva");
  await field(page).press("Enter");
  await expect(page).toHaveURL(/\/ar$/);
  const results = page.getByRole("heading", { name: t.results });
  const shown = async () => {
    await expect(results).toBeVisible();
    await expect(field(page)).toBeVisible(); // a word that filters the list is never out of sight
    await expect(field(page)).toHaveValue("canva");
  };
  await shown();
  await page.getByRole("link", { name: /Canva/ }).click();
  await expect(page).toHaveURL(/\/p\/canva$/);
  if (phone) await expect(field(page)).toBeHidden();
  else await expect(field(page)).toHaveValue("");
  await page.goBack();
  await expect(page).toHaveURL(/\/ar$/);
  await shown();
  if (!phone) return;
  await page.getByRole("button", { name: t.close }).click();
  await expect(page.getByRole("heading", { name: t.picks })).toBeVisible();
});

test("typing from far down the page brings the results into view", async ({ page }, info) => {
  await page.goto("/ar");
  await go(page, 1500);
  if (info.project.name === "phone") await page.getByRole("button", { name: t.open }).click();
  await field(page).fill("net");
  await expect(page.getByRole("heading", { name: t.results })).toBeInViewport();
  await expect(page.getByRole("link", { name: /Netflix/ })).toBeInViewport();
  expect(await scrolled(page)).toBe(0);
});

test("the button shows the look in use, also when it follows the device, and the three choices are kept", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/ar");
  const button = page.getByRole("button", { name: t.theme });
  const icon = async (name: string) => { await expect(button.locator("svg:visible")).toHaveCount(1); await expect(button.locator("svg:visible")).toHaveAttribute("data-icon", name); };
  const choice = (name: string) => page.getByRole("menuitemradio", { name });
  await icon("sun");
  await page.emulateMedia({ colorScheme: "dark" });
  await icon("moon");
  await button.click();
  await expect(page.getByRole("menuitemradio")).toHaveText(["فاتح", "داكن", "حسب الجهاز"]);
  await expect(choice("حسب الجهاز")).toHaveAttribute("aria-checked", "true");
  await expect(choice("حسب الجهاز")).toBeFocused();
  // The menu hangs under the bar, whole.
  const menu = await box(page.getByRole("menu"));
  expect(menu.y).toBeGreaterThanOrEqual(await bottom(page));
  expect(menu.x).toBeGreaterThanOrEqual(0);
  expect(menu.x + menu.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(button).toBeFocused();
  await button.click();
  await choice("فاتح").click();
  await icon("sun"); // on a dark device
  await page.reload();
  await icon("sun");
  await button.click();
  await expect(choice("فاتح")).toHaveAttribute("aria-checked", "true");
  await choice("حسب الجهاز").click();
  await icon("moon");
  await page.reload();
  await button.click();
  await expect(choice("حسب الجهاز")).toHaveAttribute("aria-checked", "true");
});

test("the chosen look has its own colour in the menu, by day and by night, and the keyboard's ring is apart from it", async ({ page }) => {
  const look = { light: ["rgb(255, 245, 205)", black], dark: ["rgb(58, 48, 22)", yellow] };
  const rows = page.getByRole("menuitemradio");
  const ring = (e: Locator) => e.evaluate((x) => { const s = getComputedStyle(x); return s.outlineStyle === "none" ? "none" : `${s.outlineWidth} ${s.outlineColor}`; });
  await page.goto("/ar");
  // The choice, the device's own setting, and what shows.
  for (const [name, device, shows] of [["فاتح", "dark", "light"], ["داكن", "light", "dark"], ["حسب الجهاز", "light", "light"], ["حسب الجهاز", "dark", "dark"]] as const) {
    const label = `${name}, ${device} device`;
    await page.emulateMedia({ colorScheme: device });
    await page.getByRole("button", { name: t.theme }).click();
    await page.getByRole("menuitemradio", { name }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", shows);
    await page.keyboard.press("Enter"); // the button has the focus again, so the keyboard opens the menu
    const chosen = page.getByRole("menuitemradio", { name });
    await expect(page.locator('[role="menuitemradio"][aria-checked="true"]'), label).toHaveCount(1);
    await expect(chosen, label).toHaveAttribute("aria-checked", "true");
    await expect(chosen, label).toBeFocused();
    const painted = async (what: string) => {
      expect([await colour(chosen, "backgroundColor"), await colour(chosen, "color")], what).toEqual(look[shows]);
      for (const part of [chosen.locator("svg").first(), chosen.locator("span"), chosen.locator(".tick")]) {
        await expect(part, what).toBeVisible();
        expect(await colour(part, "color"), what).toBe(look[shows][1]);
      }
    };
    await painted(`${label}, with the keyboard on it`);
    expect(await ring(chosen), label).toMatch(/^3px /);
    // The ring moves on, the colour stays where the choice is.
    await page.keyboard.press("ArrowDown");
    const next = page.locator('[role="menuitemradio"]:focus');
    await expect(next, label).toHaveAttribute("aria-checked", "false");
    expect(await ring(next), label).toMatch(/^3px /);
    expect(await ring(chosen), label).toBe("none");
    expect(await colour(next, "backgroundColor"), label).not.toBe(look[shows][0]);
    await painted(`${label}, with the keyboard on another`);
    await chosen.hover();
    await painted(`${label}, under the pointer`);
    await expect(rows).toHaveCount(3);
    await page.keyboard.press("Escape");
    await expect(rows).toHaveCount(0);
  }
});

test("the pay-from choice changes the prices and goes along to the other language", async ({ page }) => {
  await page.goto("/ar");
  const card = page.getByRole("link", { name: /ChatGPT/ });
  await expect(card).toContainText("4,200 ر.ي");
  await page.getByLabel(t.from).selectOption("aed");
  await expect(page.locator(".region-name")).toHaveText("الإمارات");
  await expect(card).toContainText("د.إ");
  await page.getByRole("link", { name: t.other }).click();
  await expect(page).toHaveURL(/\/en$/);
  await expect(page.getByLabel(words.en.from).filter({ visible: true })).toHaveValue("aed");
  await expect(page.locator(".region-name:visible")).toHaveText("UAE");
  await expect(card.filter({ visible: true })).toContainText("AED");
});

test("the bar stays while the page moves, and every way to the sections stops right under it", async ({ page }, info) => {
  const phone = info.project.name === "phone";
  await page.emulateMedia({ reducedMotion: "reduce" });
  const landed = async (what: string) => {
    await expect.poll(async () => Math.abs(await gap(page)), what).toBeLessThan(1.5);
    await expect(page.locator(".list-head:visible"), what).toBeInViewport();
    expect((await box(page.locator(".list-head:visible"))).y, what).toBeGreaterThanOrEqual((await box(page.locator(".shelf:visible"))).y + (await box(page.locator(".shelf:visible"))).height - 1);
  };
  await page.goto("/ar");
  const rest = await box(bar(page));
  for (const y of [200, 900, 1800, 9999]) {
    await go(page, y);
    expect(await box(bar(page)), `${y}`).toEqual(rest);
  }
  await go(page, 0);
  await page.getByRole("link", { name: "تصفّح الاشتراكات" }).click();
  await landed("the hero's button");
  // While the row is stuck, no product shows again beside or above the bar.
  const list = await scrolled(page);
  for (const on of [120, 260, 400]) {
    await go(page, list + on);
    expect(Math.abs(await gap(page))).toBeLessThan(1.5);
    const above = await page.evaluate(() => [0.2, 0.3, 0.7, 0.8].flatMap((x) => [3, 8].map((y) => !!document.elementFromPoint(innerWidth * x, y)?.closest(".card"))));
    expect(above, `${on}`).not.toContain(true);
  }
  if (phone) {
    for (const y of [0, 1500]) {
      await go(page, y);
      await page.locator(".tabbar").getByRole("link", { name: "الأقسام" }).click();
      await landed(`the bar at the bottom, from ${y}`);
      await expect(page.locator(".tabbar").getByRole("link", { name: "الأقسام" })).toHaveAttribute("aria-current", "location");
    }
  } else {
    await go(page, 0);
    await page.locator(".main-nav").getByRole("link", { name: t.plans }).click();
    await landed("the bar's own link");
    await page.goto("/ar/p/chatgpt");
    await page.locator(".main-nav:visible").getByRole("link", { name: t.plans }).click();
    await expect(page).toHaveURL(/\/ar#categories-ar$/);
    await landed("the bar's link, from a product");
  }
  await page.goto("/ar/orders");
  await page.goto("/ar#categories-ar");
  await landed("the address itself");
  const y = await scrolled(page);
  await page.locator(".card").first().click();
  await expect(page).toHaveURL(/\/p\//);
  await expect.poll(() => scrolled(page)).toBe(0);
  await page.goBack();
  await expect.poll(() => scrolled(page)).toBe(y); // back where it was
});

test("the bar covers no field, message or summary on the product and payment pages", async ({ page }, info) => {
  await page.goto("/ar/p/chatgpt");
  if (info.project.name !== "phone") {
    await go(page, 9999);
    const slip = await box(page.locator(".side:visible"));
    await go(page, 200);
    expect((await box(page.locator(".side:visible"))).y).toBeGreaterThanOrEqual(await bottom(page));
    expect(slip.height).toBeGreaterThan(0);
  }
  await page.getByRole("button", { name: "متابعة إلى الدفع" }).click();
  await expect(page).toHaveURL(/\/order\//);
  await page.getByRole("button", { name: "متابعة لإرفاق السند" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "إرفاق السند" })).toBeFocused();
  expect(await scrolled(page)).toBe(0);
  const main = page.locator("main.pay-page:visible");
  await go(page, 9999);
  await main.getByRole("button", { name: "إرسال السند" }).click(); // with nothing filled in, the keyboard goes to the first thing missing
  await expect(main.locator(".error").first()).toBeVisible();
  await expect(main.locator("#file")).toBeFocused();
  const behind = () => page.evaluate(() => {
    const e = document.activeElement as HTMLElement;
    if (!e.closest(".pay-page")) return false; // the bar's own parts
    const r = (e.closest(".drop") ?? e).getBoundingClientRect(), b = [...document.querySelectorAll(".bar .top")].find((x) => (x as HTMLElement).offsetParent)!.getBoundingClientRect();
    return r.top < b.bottom - 0.5 && r.bottom > b.top;
  });
  await expect.poll(behind).toBe(false);
  // Going back through the fields with the keyboard never leaves one behind the bar.
  await main.locator("input, select, button").last().focus();
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Shift+Tab");
    await expect.poll(behind).toBe(false); // the page may still be gliding there
  }
});
