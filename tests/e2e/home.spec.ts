import { expect, test, type Page } from "@playwright/test";

/** The lower half of the home page. Needs the local database with example data: npm run db:demo */
const top = (page: Page) => page.evaluate(() => scrollY);
const steps = ["اختر باقتك", "حوّل من محفظتك وارفع السند", "تابع تفعيل اشتراكك"];
const questions = ["ما طرق الدفع المتاحة؟", "متى يبدأ الاشتراك؟", "كيف أتابع طلبي؟"];

test("the steps come in order, once, under the products", async ({ page }) => {
  await page.goto("/ar");
  await expect(page.getByRole("heading", { name: "ثلاث خطوات وبس." })).toHaveCount(1);
  const list = page.locator(".join ol > li");
  await expect(list).toHaveText(steps.map((s, i) => `${i + 1}${s}`));
  const y = async (css: string) => (await page.locator(css).first().boundingBox())!.y;
  const order = [await y(".cards"), await y(".join"), await y(".perks"), await y(".faq"), await y(".home-foot")];
  expect(order).toEqual([...order].sort((a, b) => a - b));
  await expect(page.locator("footer")).toHaveCount(1);
  // The picture is decoration: whole, never stretched, and loaded only when it is near.
  const picture = page.locator("img.join-art");
  await expect(picture).toHaveAttribute("alt", "");
  await expect(picture).toHaveAttribute("loading", "lazy");
  await picture.scrollIntoViewIfNeeded();
  await expect.poll(() => picture.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
  const box = (await picture.boundingBox())!;
  expect(box.width / box.height).toBeCloseTo(1536 / 1024, 1);
});

test("each question opens and closes by keyboard and by touch or mouse", async ({ page }, info) => {
  await page.goto("/ar");
  const rows = page.locator(".faq details");
  await expect(rows).toHaveCount(questions.length);
  for (const [i, question] of questions.entries()) {
    const row = rows.nth(i);
    const button = row.locator("summary");
    const answer = row.locator(".answer");
    await expect(button).toHaveText(question);
    await expect(answer).toBeHidden(); // closed to begin with
    await button.focus();
    await page.keyboard.press("Enter");
    await expect(answer).toBeVisible();
    await page.keyboard.press("Space");
    await expect(answer).toBeHidden();
    await (info.project.name === "phone" ? button.tap() : button.click());
    await expect(answer).toBeVisible();
  }
  // From the last question the keyboard goes on to the link in its answer.
  await rows.last().locator("summary").focus();
  await page.keyboard.press("Tab");
  const orders = rows.last().getByRole("link", { name: "طلباتي" });
  await expect(orders).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/ar\/orders$/);
});

test("support shows only where there is a number, and always the same one", async ({ page }) => {
  await page.goto("/ar");
  const ask = page.getByRole("link", { name: "راسلنا على واتساب" });
  const has = (await ask.count()) > 0;
  await expect(page.locator(".perks li")).toHaveText(has ? ["دفع محلي", "تتبّع الطلب", "دعم مباشر"] : ["دفع محلي", "تتبّع الطلب"]);
  await expect(page.getByText("عندك سؤال آخر؟")).toHaveCount(has ? 1 : 0);
  await expect(page.locator(".home-foot").getByText("24/7")).toHaveCount(has ? 1 : 0);
  const links = await page.locator('a[href*="wa.me"]').evaluateAll((all) => all.map((a) => (a as HTMLAnchorElement).href));
  expect(new Set(links).size).toBe(has ? 1 : 0); // looked at, never opened
});

for (const { lang, all, store, mine } of [
  { lang: "ar", all: "الاشتراكات", store: "المتجر", mine: "طلباتي" },
  { lang: "en", all: "Subscriptions", store: "Store", mine: "My orders" },
]) {
  test(`the footer's links work in ${lang}`, async ({ page }) => {
    await page.goto(`/${lang}`);
    const links = page.getByRole("navigation", { name: store });
    await expect(links.getByRole("link")).toHaveText([all, mine]); // no link to a page that does not exist
    await links.getByRole("link", { name: all }).click();
    await expect(page).toHaveURL(new RegExp(`/${lang}/subscriptions$`));
    const bar = page.locator(".shelf:visible");
    const header = (await page.locator(".bar .top:visible").boundingBox())!;
    await expect.poll(async () => Math.abs((await bar.boundingBox())!.y - header.y - header.height)).toBeLessThan(2);
    // The list is really there under the bar, not left behind it.
    await expect(page.locator(".list-head h1:visible, .list-head h2:visible").first()).toBeInViewport();
    await expect(page.locator(".card:visible").first()).toBeInViewport();
    await links.getByRole("link", { name: mine }).click();
    await expect(page).toHaveURL(new RegExp(`/${lang}/orders$`));
    await expect(page.locator(".home-foot:visible")).toHaveCount(0); // the other pages keep their own footer
  });
}

test("back to top works by keyboard, moves the keyboard too, and respects reduced motion", async ({ page }) => {
  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    await page.emulateMedia({ reducedMotion });
    await page.goto("/ar");
    const up = page.getByRole("link", { name: "العودة إلى أعلى الصفحة" });
    await up.scrollIntoViewIfNeeded();
    await expect.poll(() => top(page)).toBeGreaterThan(600);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe(reducedMotion === "reduce" ? "auto" : "smooth");
    await up.focus();
    await page.keyboard.press("Enter");
    if (reducedMotion === "reduce") await page.waitForTimeout(50); // there at once, with no glide
    else await expect.poll(() => top(page)).toBe(0);
    expect(await top(page)).toBe(0);
    await page.keyboard.press("Tab");
    await expect(page.locator(".bar .logo")).toBeFocused(); // on from the start of the page
  }
});

test("the lower half fits every width in both languages, clear of the phone's bar", async ({ page }) => {
  for (const [width, height] of [[320, 568], [360, 800], [390, 844], [768, 1024], [1280, 800], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    for (const lang of ["ar", "en"]) {
      await page.goto(`/${lang}`);
      await page.locator(".faq details").evaluateAll((all) => all.forEach((d) => ((d as HTMLDetailsElement).open = true)));
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${lang} ${width}`).toBeLessThanOrEqual(0);
      // Nothing reaches past the sides, even where the page hides what does.
      const out = await page.locator(":is(.join, .perks, .faq, .home-foot) :is(h2, p, li, summary, a, dt, dd)").evaluateAll((all) =>
        all.filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.left < -0.5 || r.right > innerWidth + 0.5 || e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline"); }).map((e) => e.textContent));
      expect(out, `${lang} ${width}`).toEqual([]);
      if (width >= 760) continue;
      await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
      const foot = (await page.locator(".home-foot").boundingBox())!;
      expect(foot.y + foot.height, `${lang} ${width}`).toBeLessThanOrEqual((await page.locator(".tabbar").boundingBox())!.y + 1);
    }
  }
});

test("the footer stays yellow by day and by night, and the theme is kept", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/ar");
  const colour = (css: string) => page.locator(css).evaluate((e) => getComputedStyle(e).backgroundColor);
  const night = [await colour(".home-foot"), await colour(".join-in")];
  await page.getByRole("button", { name: "المظهر" }).click();
  await page.getByRole("menuitemradio", { name: "فاتح" }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(await colour(".home-foot")).toBe(night[0]);
  expect(await colour(".join-in")).not.toBe(night[1]);
  await expect(page.locator(".hero-in")).toHaveCSS("background-image", /linear-gradient/); // drawn, not a picture for each theme
});
