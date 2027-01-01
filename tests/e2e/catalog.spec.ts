import { expect, test, type Page } from "@playwright/test";

/** The catalogue, a page of its own: every way into it, its sections, and the way back from a product. Needs the local database with example data: npm run db:demo */
const words = {
  ar: { plans: "الاشتراكات", every: "كل الاشتراكات", picks: "اشتراكات مختارة", results: "نتائج البحث", browse: "تصفّح الاشتراكات", viewAll: /^عرض الكل/, showEvery: "عرض كل الاشتراكات", open: "فتح البحث", sections: "الأقسام", allSections: "كل الأقسام", back: "العودة للاشتراكات", home: "الرئيسية", fun: "الترفيه" },
  en: { plans: "Subscriptions", every: "All subscriptions", picks: "Selected subscriptions", results: "Search results", browse: "Browse subscriptions", viewAll: /^View all/, showEvery: "Show all subscriptions", open: "Open search", sections: "Sections", allSections: "All sections", back: "Back to subscriptions", home: "Home", fun: "Streaming" },
};
const scrolled = (page: Page) => page.evaluate(() => Math.round(scrollY));
const go = (page: Page, y: number) => page.evaluate((top) => scrollTo({ top, behavior: "instant" }), y);
const heading = (page: Page, name: string) => page.getByRole("heading", { name, exact: true }).filter({ visible: true });
const field = (page: Page) => page.getByRole("searchbox").filter({ visible: true });
const chips = (page: Page) => page.locator(".tabs:visible");
const phone = (page: Page) => page.viewportSize()!.width < 700;
/** The way in that is on screen at this size: the phone's bar, or the links at the top. */
const way = (page: Page, name: string) => page.locator(phone(page) ? ".tabbar:visible" : ".main-nav:visible").getByRole("link", { name, exact: true });
async function search(page: Page, word: string, open: string) {
  if (!(await field(page).count())) await page.getByRole("button", { name: open }).filter({ visible: true }).click();
  await field(page).fill(word);
  await field(page).press("Enter"); // the phone's keyboard goes away, and its bar is there again
}
/** Presses a card that is whole on the screen, so that the test does not move the page itself. */
async function openCard(page: Page) {
  const at = await page.evaluate(() => {
    const r = [...document.querySelectorAll(".card")].map((e) => e.getBoundingClientRect()).find((b) => b.height && b.top > 130 && b.bottom < innerHeight - 70)!;
    return { x: r.x + r.width / 2, y: r.y + 60 };
  });
  await page.mouse.click(at.x, at.y);
  await expect(page).toHaveURL(/\/p\//);
  await expect.poll(() => scrolled(page)).toBeLessThan(40); // its name is on the screen
}
/** The whole catalogue from its top, with no old words and its own mark. */
async function whole(page: Page, lang: "ar" | "en", what: string) {
  const w = words[lang];
  await expect(page, what).toHaveURL(new RegExp(`/${lang}/subscriptions$`));
  await expect(heading(page, w.every), what).toBeVisible();
  await expect.poll(() => scrolled(page), what).toBe(0);
  await expect(chips(page).locator('[aria-pressed="true"]'), what).toHaveCount(1);
  await expect(chips(page).getByRole("button").first(), what).toHaveAttribute("aria-pressed", "true");
  expect(await page.locator(".card:visible").count(), what).toBeGreaterThan(20);
  await expect(way(page, w.plans), what).toHaveAttribute("aria-current", "page");
  await expect(page.locator(phone(page) ? ".tabbar:visible [aria-current]" : ".main-nav:visible [aria-current]"), what).toHaveCount(1);
  if (await field(page).count()) await expect(field(page), what).toHaveValue("");
}

for (const lang of ["ar", "en"] as const) {
  test(`every way in opens the whole catalogue from its top (${lang})`, async ({ page }) => {
    const w = words[lang];
    const ways: [string, string, (() => Promise<void>)?][] = [
      [`/${lang}`, "the bar"],
      [`/${lang}`, "the hero", () => page.getByRole("link", { name: w.browse }).click()],
      [`/${lang}`, "view all", () => page.getByRole("link", { name: w.viewAll }).click()],
      [`/${lang}`, "the footer", () => page.locator("footer:visible").getByRole("link", { name: w.plans, exact: true }).click()],
      [`/${lang}/orders`, "the bar, from no orders"],
      [`/${lang}/orders`, "no orders", () => page.locator("main:visible").getByRole("link", { name: w.every }).click()],
      [`/${lang}/nothing-here`, "a page that is not there", () => page.locator("main:visible").getByRole("link", { name: w.every }).first().click()],
      [`/${lang}/p/netflix`, "a product opened by its address", () => page.getByRole("link", { name: w.back }).click()],
    ];
    for (const [from, what, press] of ways) {
      await page.goto(from);
      await (press ?? (() => way(page, w.plans).click()))();
      await whole(page, lang, what);
    }
  });
}

test("the same press again, from its middle, a section, a word or a search that found nothing, starts the catalogue over", async ({ page }) => {
  const w = words.ar;
  await page.goto("/ar/subscriptions");
  await go(page, 1800);
  await way(page, w.plans).click();
  await whole(page, "ar", "from its middle");
  await chips(page).getByRole("button", { name: w.fun }).click();
  await expect(heading(page, w.fun)).toBeVisible();
  await expect(page).toHaveURL(/\?section=fun$/);
  await way(page, w.plans).click();
  await whole(page, "ar", "from a section");
  await way(page, w.plans).click();
  await whole(page, "ar", "twice");
  await search(page, "canva", w.open);
  await expect(heading(page, w.results)).toBeVisible();
  await way(page, w.plans).click();
  await whole(page, "ar", "from results");
  await search(page, "zzzz", w.open);
  await expect(page.locator(".empty:visible")).toBeVisible();
  // A short results page keeps the footer just above the phone bar or the bottom of the window.
  await expect.poll(() => page.locator(".home-foot:visible").evaluate((footer) => {
    const bar = footer.parentElement?.querySelector(".tabbar")?.getBoundingClientRect();
    return Math.abs(footer.getBoundingClientRect().bottom - (bar?.height ? bar.top : innerHeight));
  })).toBeLessThanOrEqual(1);
  await way(page, w.plans).click();
  await whole(page, "ar", "from no results");
  await search(page, "zzzz", w.open);
  await page.getByRole("link", { name: w.showEvery }).click();
  await whole(page, "ar", "the button under no results");

  // A word typed on the home page stays behind, in both directions.
  await page.goto("/ar");
  await search(page, "zzzz", w.open);
  await page.getByRole("link", { name: w.showEvery }).click();
  await whole(page, "ar", "no results on the home page");
  await way(page, w.home).click();
  await expect(heading(page, w.picks)).toBeVisible();
  await search(page, "canva", w.open);
  await way(page, w.home).click();
  await expect(heading(page, w.picks)).toBeVisible();
  expect(await scrolled(page)).toBe(0);
  await expect(page.locator(".hero:visible")).toBeVisible();
});

test("the home page keeps to the picks, and its sections open in the catalogue", async ({ page }) => {
  const w = words.ar;
  await page.goto("/ar");
  await expect(heading(page, w.picks)).toBeVisible();
  const picks = await page.locator(".card:visible").count();
  expect(picks).toBeLessThan(20);
  await chips(page).getByRole("link", { name: "الذكاء والكتابة" }).click();
  await expect(page).toHaveURL(/\/ar\/subscriptions\?section=ai$/);
  await expect(heading(page, "الذكاء والكتابة")).toBeVisible();
  await expect(way(page, w.plans)).toHaveAttribute("aria-current", "page");
  // The section is in the address, so it is there again when the page is loaded, and a wrong one shows everything.
  await page.reload();
  await expect(heading(page, "الذكاء والكتابة")).toBeVisible();
  await expect(chips(page).getByRole("button", { name: "الذكاء والكتابة" })).toHaveAttribute("aria-pressed", "true");
  await page.goto("/ar/subscriptions?section=nothing");
  await expect(heading(page, w.every)).toBeVisible();
});

test("a section chosen from the middle of a long list shows its name and its first row under the bar, and nothing moves when they already show", async ({ page }) => {
  for (const [lang, width, height] of [["ar", 390, 844], ["en", 360, 740], ["ar", 1366, 768]] as const) {
    const w = words[lang], what = `${lang} ${width}`;
    await page.setViewportSize({ width, height });
    await page.goto(`/${lang}/subscriptions`);
    const shown = () => page.evaluate(() => {
      const at = (s: string) => [...document.querySelectorAll(s)].find((e) => e.getClientRects().length)!.getBoundingClientRect();
      const bar = [...document.querySelectorAll(".tabbar")].map((e) => e.getBoundingClientRect()).find((b) => b.height);
      return { over: at(".list-head").top - at(".shelf").bottom, under: (bar?.top ?? innerHeight) - at(".card").bottom, top: at(".list-head").top };
    });
    for (const from of [700, 2500, 99999]) {
      const sections = chips(page).getByRole("button");
      await sections.first().click();
      await expect(heading(page, w.every)).toBeVisible();
      await go(page, from);
      await expect(page.locator(".shelf:visible")).toBeInViewport();
      await chips(page).getByRole("button", { name: w.fun }).click();
      await expect(heading(page, w.fun), `${what}, from ${from}`).toBeInViewport({ ratio: 1 });
      const at = await shown();
      expect(at.over, `${what}, from ${from}: the name is not under the sections`).toBeGreaterThanOrEqual(-1);
      expect(at.under, `${what}, from ${from}: the first row is whole`).toBeGreaterThanOrEqual(-1);
    }
    // Already in sight, a little down the page: the next choice leaves the page where it is.
    const other = chips(page).getByRole("button").nth(1);
    await other.click();
    await expect(other).toHaveAttribute("aria-pressed", "true");
    const before = [await scrolled(page), (await shown()).top];
    await chips(page).getByRole("button", { name: w.fun }).click();
    await expect(heading(page, w.fun)).toBeVisible();
    expect([await scrolled(page), (await shown()).top], what).toEqual(before);
    // The section that is already chosen leads to its start as well.
    await chips(page).getByRole("button").first().click();
    await expect(heading(page, w.every)).toBeVisible();
    await go(page, 1500);
    await chips(page).getByRole("button").first().click();
    await expect.poll(async () => (await shown()).over, what).toBeGreaterThanOrEqual(-1);
  }
});

test("back from a product finds the section, the word and the place as they were", async ({ page }) => {
  const w = words.ar;
  for (const back of ["the page's link", "the browser"]) {
    const leave = () => (back === "the browser" ? page.goBack() : page.getByRole("link", { name: w.back }).filter({ visible: true }).click());
    await page.goto("/ar/subscriptions");
    await chips(page).getByRole("button", { name: "الذكاء والكتابة" }).click();
    await expect(heading(page, "الذكاء والكتابة")).toBeVisible();
    await go(page, 300);
    const y = await scrolled(page);
    expect(y).toBeGreaterThan(100);
    await openCard(page);
    await leave();
    await expect(page, back).toHaveURL(/\/subscriptions\?section=ai$/);
    await expect(heading(page, "الذكاء والكتابة"), back).toBeVisible();
    await expect.poll(() => scrolled(page), back).toBe(y);
    // From far down, it is there at once instead of sliding along the whole list.
    await page.goto("/ar/subscriptions");
    await expect(heading(page, w.every)).toBeVisible();
    await go(page, 2500);
    await openCard(page);
    await page.evaluate(() => { const steps = new Set<number>(); addEventListener("scroll", () => steps.add(Math.round(scrollY))); Object.assign(window, { steps }); });
    await leave();
    await expect.poll(() => scrolled(page), back).toBe(2500);
    expect(await page.evaluate(() => (window as unknown as { steps: Set<number> }).steps.size), back).toBeLessThan(4);
    await chips(page).getByRole("button", { name: "الذكاء والكتابة" }).click();

    await search(page, "a", w.open);
    await expect(heading(page, w.results)).toBeVisible();
    await go(page, 300);
    const found = await page.locator(".card:visible").count(), at = await scrolled(page);
    await openCard(page);
    await leave();
    await expect(heading(page, w.results), back).toBeVisible();
    await expect(field(page), back).toHaveValue("a");
    await expect(page.locator(".card:visible"), back).toHaveCount(found);
    await expect.poll(() => scrolled(page), back).toBe(at);
  }
});

test("the way back is the same in a browser that does not tell its history", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, "navigation", { value: undefined }));
  await page.goto("/ar/subscriptions?section=ai");
  await expect(heading(page, "الذكاء والكتابة")).toBeVisible();
  await go(page, 300);
  const y = await scrolled(page);
  await openCard(page);
  await page.getByRole("link", { name: words.ar.back }).click();
  await expect(page).toHaveURL(/\?section=ai$/);
  await expect.poll(() => scrolled(page)).toBe(y);
  await page.goto("/ar/p/netflix");
  await page.getByRole("link", { name: words.ar.back }).click();
  await whole(page, "ar", "a product opened by its address");
});

test("on a phone one button opens every section, in both languages", async ({ page }) => {
  for (const lang of ["ar", "en"] as const) for (const width of [320, 390]) {
    const w = words[lang], what = `${lang} ${width}`;
    await page.setViewportSize({ width, height: 700 });
    await page.goto(`/${lang}/subscriptions`);
    const button = page.getByRole("button", { name: w.allSections }).filter({ visible: true });
    const panel = page.getByRole("group", { name: w.allSections });
    await expect(button, what).toHaveAttribute("aria-expanded", "false");
    await button.click({ trial: true }); // the page has settled
    const size = (await button.boundingBox())!;
    expect(Math.min(size.width, size.height), what).toBeGreaterThanOrEqual(44);
    const shelf = (await page.locator(".shelf:visible").boundingBox())!.height;
    await button.click();
    await expect(button, what).toHaveAttribute("aria-expanded", "true");
    expect((await page.locator(".shelf:visible").boundingBox())!.height, what).toBe(shelf); // it lies over the list, nothing moves
    const all = panel.getByRole("button");
    await expect(all, what).toHaveCount(await chips(page).getByRole("button").count());
    for (const one of await all.all()) {
      await expect(one, what).toBeInViewport({ ratio: 1 });
      expect((await one.boundingBox())!.height, what).toBeGreaterThanOrEqual(44);
      expect(await one.evaluate((e) => e.scrollWidth <= e.clientWidth), what).toBe(true);
    }
    await page.keyboard.press("Escape");
    await expect(panel, what).toBeHidden();
    await expect(button, what).toBeFocused();
    await button.click();
    await page.mouse.click(width / 2, 2); // anywhere else
    await expect(panel, what).toBeHidden();
    await go(page, 1500);
    await button.click();
    await panel.getByRole("button").last().click();
    await expect(panel, what).toBeHidden();
    await expect(chips(page).getByRole("button").last(), what).toBeInViewport({ ratio: 0.9 });
    await expect(chips(page).getByRole("button").last(), what).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".list-head:visible"), what).toBeInViewport({ ratio: 1 });
  }
  // On the home page its sections lead to the catalogue.
  await page.goto("/ar");
  await page.getByRole("button", { name: "كل الأقسام" }).click();
  await page.getByRole("group", { name: "كل الأقسام" }).getByRole("link", { name: words.ar.fun }).click();
  await expect(page).toHaveURL(/\?section=fun$/);
  await page.goBack();
  await expect(page.getByRole("group", { name: "كل الأقسام" })).toBeHidden();
  await page.setViewportSize({ width: 1366, height: 800 });
  await expect(page.getByRole("button", { name: "كل الأقسام" })).toBeHidden();
});
