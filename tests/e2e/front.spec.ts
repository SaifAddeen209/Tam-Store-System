import { expect, test, type Page } from "@playwright/test";

/** The home page's own look: its sizes, its panels and what they do. Needs the local database with example data: npm run db:demo */
type Part = [x: number | null, y: number | null, width: number | null, height: number | null];
const near = (got: number, want: number, what: string, within: number) => expect(Math.abs(got - want), `${what}: ${got}, wanted ${want}`).toBeLessThanOrEqual(within);
const ready = async (page: Page, path: string) => { await page.goto(path); await page.evaluate(() => document.fonts.ready); };
/** Where a part is on the page, or how far under another it starts. */
const at = (page: Page, css: string) => page.locator(css).first().evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y + scrollY, width: r.width, height: r.height, end: r.bottom + scrollY }; });
const sizes = async (page: Page, parts: Record<string, Part>) => {
  for (const [css, [x, y, width, height]] of Object.entries(parts)) {
    const got = await at(page, css);
    for (const [what, a, b] of [["x", got.x, x], ["y", got.y, y], ["width", got.width, width], ["height", got.height, height]] as const) if (b !== null) near(a, b, `${css} ${what}`, 1.5);
  }
};
const font = (page: Page, css: string) => page.locator(css).first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize));

test("the sizes agreed for a computer, in Arabic", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await ready(page, "/ar");
  await sizes(page, {
    ".bar": [0, 0, 1440, 62], ".logo img": [1263, null, 57, null],
    ".hero-in": [120, 78, 1200, 168], ".hero-art": [null, null, 473, null], ".hero .cta": [null, null, 177, 40],
    ".shelf": [0, 246, 1440, 52], ".list-head": [120, null, 1200, null], ".cards": [120, 348, 1200, null], ".card": [null, 348, 286.5, 252],
    ".join-in": [120, null, 1200, 163], ".perks": [null, null, null, 66], ".faq": [null, null, null, 189], ".home-foot": [0, null, 1440, 176],
  });
  near((await at(page, ".join-in")).y - (await at(page, ".cards")).end, 30, "products to steps", 0.6);
  for (const [css, size] of [[".hero h1", 32.5], [".hero p", 15.7], [".list-head h2", 22], [".main-nav a", 15.5]] as const) near(await font(page, css), size, css, 0.05);
  expect(await page.locator(".hero h1").evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e.querySelector(".second")!); return Math.abs(r.getBoundingClientRect().bottom - e.querySelector("span")!.getBoundingClientRect().bottom) < 8; })).toBe(true); // on one line
  // The steps run in one row.
  const rows = await page.locator(".join li b").evaluateAll((all) => all.map((e) => Math.round(e.getBoundingClientRect().y)));
  expect(new Set(rows).size).toBe(1);
  await expect(page.locator(".tabbar")).toBeHidden();
});

test("the sizes agreed for a phone, in Arabic", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ready(page, "/ar");
  // Without a support number the FAQ omits the 39px contact row and its 4px margin.
  const hasSupport = (await page.locator('.tabbar a[href^="https://wa.me/"]').count()) > 0;
  await expect(page.locator(".faq-ask")).toHaveCount(hasSupport ? 1 : 0);
  await sizes(page, {
    ".bar": [0, 0, 390, 56], ".logo img": [null, null, 53, null],
    ".hero-in": [16, 66, 358, 134], ".hero-art": [null, null, 188, 63], ".hero .cta": [null, null, 138, 39],
    ".shelf": [0, 200, 390, 57], ".cards": [16, 299, 358, null], ".card": [null, 299, 173, 228],
    ".join-in": [16, null, 358, 182], ".perks": [null, null, null, 50], ".faq": [null, null, null, hasSupport ? 233 : 190], ".home-foot": [0, null, 390, 154], ".tabbar": [0, null, 390, 55],
  });
  near((await at(page, ".join-in")).y - (await at(page, ".cards")).end, 24, "products to steps", 0.6);
  for (const [css, size] of [[".hero h1", 19.3], [".hero p", 12.65], [".list-head h2", 17.2]] as const) near(await font(page, css), size, css, 0.1);
  // Two whole rows of products show before anything is moved.
  const second = await page.locator(".card").nth(3).boundingBox();
  expect(second!.y + second!.height).toBeLessThanOrEqual((await page.locator(".tabbar").boundingBox())!.y);
  // The steps run down the panel, and the picture stands beside their heading.
  const rows = await page.locator(".join li b").evaluateAll((all) => all.map((e) => e.getBoundingClientRect().y));
  expect(rows).toEqual([...rows].sort((a, z) => a - z));
  expect(new Set(rows).size).toBe(3);
});

test("one picture with a clear ground serves both looks, and the words keep clear of it at every width", async ({ page }) => {
  test.setTimeout(90_000);
  const seen = new Set<string>();
  for (const theme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: theme });
    for (const lang of ["ar", "en"]) {
      await ready(page, `/${lang}`);
      const art = page.locator(".hero-art");
      await expect(art).toHaveAttribute("loading", "eager");
      await expect.poll(() => art.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
      seen.add(decodeURIComponent((await art.getAttribute("src"))!).replace(/^.*?(hero-icons).*$/, "$1"));
      for (const width of [320, 360, 390, 430, 768, 1024, 1100, 1440]) {
        await page.setViewportSize({ width, height: 844 });
        const wrong = await page.locator(".hero-in").evaluate((panel) => {
          const found: string[] = [], edge = panel.getBoundingClientRect(), art = panel.querySelector(".hero-art")!.getBoundingClientRect();
          if (Math.abs(art.width / art.height - 3) > 0.05) found.push("the picture is stretched");
          if (art.left < edge.left || art.right > edge.right || art.top < edge.top || art.bottom > edge.bottom) found.push("the picture leaves the panel");
          for (const css of ["h1", "p", ".cta"]) {
            const e = panel.querySelector(css)!, range = document.createRange();
            range.selectNodeContents(e);
            const r = css === ".cta" ? e.getBoundingClientRect() : range.getBoundingClientRect();
            // The drawing starts a little inside its own canvas.
            if (Math.min(r.right, art.right - 8) > Math.max(r.left, art.left + 8) && Math.min(r.bottom, art.bottom) > Math.max(r.top, art.top + 4)) found.push(`${css} meets the picture`);
            if (r.left < edge.left + 8 || r.right > edge.right - 8 || r.bottom > edge.bottom - 6) found.push(`${css} leaves the panel`);
          }
          if (document.documentElement.scrollWidth > innerWidth) found.push("the page is too wide");
          return found;
        });
        expect(wrong, `${lang} ${theme} ${width}`).toEqual([]);
      }
    }
  }
  expect([...seen]).toEqual(["hero-icons"]);
});

test("the end of the title is underlined by day and yellow by night on a computer, and plain on a phone", async ({ page }) => {
  const yellow = "rgb(255, 203, 34)";
  for (const [width, theme, brush, coloured] of [[1440, "light", true, false], [1440, "dark", false, true], [390, "light", false, false], [390, "dark", false, false]] as const) {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme: theme });
    await ready(page, "/ar");
    const second = page.locator(".hero .second");
    await expect(second).toHaveText("بكل بساطة.");
    await expect(second.locator("svg"), `${width} ${theme}`).toBeVisible({ visible: brush });
    expect(await second.evaluate((e) => getComputedStyle(e).color) === yellow, `${width} ${theme}`).toBe(coloured);
  }
});

test("what is drawn small is still pressed as 44, in both languages", async ({ page }) => {
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    for (const lang of ["ar", "en"]) {
      await ready(page, `/${lang}`);
      // A press at the ends of a 44px square round the middle has to reach the control itself; presses land on whole pixels, so the last one is left out.
      const small = await page.evaluate(() => {
        const controls = [...document.querySelectorAll<HTMLElement>(".home :is(.top a, .top button, .shelf button, .view-all, .cta, summary, .faq-btn, .home-foot a, .tabbar a)")].filter((e) => e.checkVisibility() && e.offsetWidth);
        return controls.flatMap((e) => {
          e.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
          const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
          const reach = ([[0, -20.9], [0, 20.9], [-20.9, 0], [20.9, 0]] as const).every(([a, b]) => { const hit = document.elementFromPoint(x + a, y + b); return !hit || e.contains(hit); });
          return reach ? [] : [`${e.className || e.tagName} ${e.textContent}`];
        });
      });
      expect(small, `${lang} ${width}`).toEqual([]);
    }
  }
});

test("a section is chosen from its row, marked there, and the row stays under the bar", async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await ready(page, "/ar");
  const picks = await page.locator(".card").count();
  await ready(page, "/ar/subscriptions");
  const row = page.locator(".tabs");
  const all = row.getByRole("button", { name: "الكل", exact: true }), video = row.getByRole("button", { name: "الترفيه" });
  await expect(all).toHaveAttribute("aria-pressed", "true");
  await expect(row.locator('[aria-pressed="true"]')).toHaveCount(1);
  expect(await page.locator(".card").count()).toBeGreaterThan(picks);
  const mark = () => all.evaluate((e) => { const s = getComputedStyle(e, "::before"); return [s.backgroundColor, Math.round(parseFloat(s.height))]; });
  await expect.poll(mark).toEqual(["rgb(255, 203, 34)", info.project.name === "phone" ? 34 : 3]);
  await video.focus();
  await page.keyboard.press("Enter");
  await expect(video).toHaveAttribute("aria-pressed", "true");
  await expect(video).toBeInViewport({ ratio: 0.99 });
  await expect(page.getByRole("link", { name: /Netflix/ })).toBeVisible();
  await all.click();
  await page.evaluate(() => scrollTo({ top: 900, behavior: "instant" }));
  const bar = (await page.locator(".bar").boundingBox())!, shelf = (await page.locator(".shelf").boundingBox())!;
  near(shelf.y, bar.y + bar.height, "the row under the bar", 0.6);
  // No product shows through either of them.
  for (const css of [".bar", ".shelf"]) expect(await page.locator(css).evaluate((e) => getComputedStyle(e).backgroundColor), css).toMatch(/^rgb\(/);
});

test("going through the stuck row with the keyboard does not move the page", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await ready(page, "/ar/subscriptions");
  await page.evaluate(() => scrollTo({ top: 400, behavior: "instant" }));
  const top = () => page.evaluate(() => Math.round(scrollY));
  await expect.poll(async () => { const b = await at(page, ".bar"), s = await at(page, ".shelf"); return Math.abs(s.y - b.end); }).toBeLessThan(1);
  const start = await top();
  expect(start).toBeGreaterThan(100);
  await page.locator(".tabs button").first().evaluate((e) => (e as HTMLElement).focus({ preventScroll: true }));
  for (let i = 1; i < 9; i++) {
    await page.keyboard.press("Tab");
    await expect(page.locator(".tabs button").nth(i)).toBeFocused();
    expect(await top()).toBe(start);
  }
});

test("the numbers in the footer come from the shop, and each reads with its words", async ({ page }) => {
  await ready(page, "/ar");
  const line = page.locator(".hf-end dl > div");
  const services = line.filter({ hasText: "خدمة رقمية" });
  const count = Number((await services.locator("dd").innerText()).replace(/\D/g, ""));
  expect(count).toBeGreaterThan(0);
  await ready(page, "/ar/subscriptions");
  expect(Number((await services.locator("dd").innerText()).replace(/\D/g, ""))).toBe(count);
  expect(count).toBe(await page.locator(".card").count());
  for (const one of await line.all()) {
    const [words, number] = [(await one.locator("dt").boundingBox())!, (await one.locator("dd").boundingBox())!];
    expect(words.x).toBeGreaterThan(number.x); // the words first, from the right
    near(words.y + words.height / 2, number.y + number.height / 2, "one line", 1.5);
  }
});

test("on a phone the bar at the bottom marks the place with a line, and covers nothing at the end of the page", async ({ page }, info) => {
  test.skip(info.project.name !== "phone", "wide screens have no bar at the bottom");
  await ready(page, "/ar");
  const here = page.locator(".tabbar [aria-current]");
  await expect(here).toHaveText("الرئيسية");
  const line = await here.evaluate((e) => { const s = getComputedStyle(e, "::before"); return [s.backgroundColor, s.height, s.top, getComputedStyle(e).backgroundColor]; });
  expect(line).toEqual(["rgb(255, 203, 34)", "3px", "0px", "rgba(0, 0, 0, 0)"]);
  await page.evaluate(() => scrollTo({ top: 99999, behavior: "instant" }));
  const foot = await page.locator(".hf-end p").boundingBox(), bar = await page.locator(".tabbar").boundingBox();
  expect(foot!.y + foot!.height).toBeLessThanOrEqual(bar!.y);
  // The phone's own strip at the bottom is added to the bar and to the room kept for it alike.
  const room = await page.evaluate(() => [...document.styleSheets].flatMap((s) => [...s.cssRules]).flatMap((r) => (r instanceof CSSMediaRule ? [...r.cssRules] : [r])).map((r) => r.cssText).filter((t) => /^\.home \.tabbar(-space)? \{/.test(t)));
  expect(room).toHaveLength(2);
  for (const rule of room) expect(rule).toContain("env(safe-area-inset-bottom");
  // The selected order tab uses the same marker as the home tab.
  await page.goto("/ar/orders");
  if (await page.locator(".tabbar:visible").count()) {
    const mine = page.locator(".tabbar:visible [aria-current]");
    await expect(mine).toHaveAttribute("href", "/ar/orders");
    await expect(mine).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    expect(await mine.evaluate((el) => {
      const marker = getComputedStyle(el, "::before");
      return [marker.backgroundColor, marker.height, marker.top];
    })).toEqual(["rgb(255, 203, 34)", "3px", "0px"]);
  }
});

/** The least room between what is in a button and its sides. */
const inside = (e: Element) => {
  const box = e.getBoundingClientRect(), parts = [...e.children].map((c) => c.getBoundingClientRect());
  return Math.min(...parts.flatMap((r) => [r.left - box.left, box.right - r.right]));
};

for (const fonts of ["with the store's letters", "while they have not arrived"]) {
  test(`English keeps its sizes on phones, ${fonts}`, async ({ page }) => {
    if (fonts !== "with the store's letters") await page.route("**/*.woff2*", (r) => r.abort());
    await ready(page, "/en");
    for (const width of [320, 360, 390, 430]) {
      await page.setViewportSize({ width, height: 844 });
      const [cta, art] = [await at(page, ".hero .cta"), await at(page, ".hero-art")];
      expect(art.x - (cta.x + cta.width), `${width}: the button and the picture`).toBeGreaterThanOrEqual(-4); // the drawing starts 8px inside its canvas
      expect(art.width, `${width}: the picture`).toBeGreaterThan(100);
      // Every badge fills one line, so all the cards are as tall as each other.
      const cards = await page.locator(".card").evaluateAll((all) => all.map((c) => [c.getBoundingClientRect().height, c.querySelector(".kind")!.getBoundingClientRect().height].map((n) => Math.round(n))));
      const kinds = [...new Set(cards.map(([, kind]) => kind))];
      expect(kinds, `${width}: one line in a badge`).toHaveLength(1);
      expect(kinds[0], `${width}: one line in a badge`).toBeLessThanOrEqual(25);
      if (width === 390) expect(new Set(cards.map(([height]) => height))).toEqual(new Set([228]));
      // The button's touch area reaches past its edge, so its words and arrow are measured instead.
      expect(await page.locator(".hero .cta").evaluate(inside), `${width}: the button's words`).toBeGreaterThanOrEqual(4);
      for (const css of [".go", ".view-all", ".tabbar a:nth-child(2)", ".tabbar a:nth-child(3)"]) {
        expect(await page.locator(css).first().evaluate((e) => e.scrollWidth <= e.clientWidth), `${width}: ${css} is cut`).toBe(true);
      }
      const gap = await page.locator(".tabbar a span").evaluateAll((all) => { const r = all.map((e) => e.getBoundingClientRect()); return Math.min(...r.slice(1).map((b, i) => b.left - r[i].right)); });
      expect(gap, `${width}: the words at the bottom`).toBeGreaterThanOrEqual(2);
      for (const [region, name] of [["sar", width < 360 ? "KSA" : "Saudi Arabia"], ["bhd", "Bahrain"], ["san", "Sanaa"]]) {
        await page.locator(".region select").selectOption(region);
        const face = page.locator(".region-name");
        expect((await face.innerText()).trim(), `${width}: ${region}`).toBe(name);
        const room = await face.evaluate((e) => {
          const words = document.createRange(), box = e.parentElement!.getBoundingClientRect();
          words.selectNodeContents([...e.children].find((c) => c.getClientRects().length)!);
          const r = words.getBoundingClientRect();
          return { lines: new Set([...words.getClientRects()].map((x) => Math.round(x.top))).size, out: Math.max(box.left - r.left, r.right - box.right) };
        });
        expect(room.lines, `${width}: ${region} on one line`).toBe(1);
        expect(room.out, `${width}: ${region} is whole`).toBeLessThanOrEqual(0);
      }
    }
  });
  test(`the Arabic button has its size, ${fonts}`, async ({ page }) => {
    if (fonts !== "with the store's letters") await page.route("**/*.woff2*", (r) => r.abort());
    await ready(page, "/ar");
    for (const [width, wanted] of [[390, 138], [1440, 177]]) {
      await page.setViewportSize({ width, height: 844 });
      const cta = page.locator(".hero .cta");
      near((await cta.boundingBox())!.width, wanted, `${width}`, 0.6);
      expect(await cta.evaluate(inside)).toBeGreaterThanOrEqual(4);
    }
  });
}

test("the country beside its flag stays on one line on a product's page, where the bar also holds the orders", async ({ page }) => {
  for (const lang of ["en", "ar"]) {
    await ready(page, `/${lang}/p/chatgpt`);
    const region = page.locator(".region:visible");
    for (const width of [360, 375, 390, 402, 412, 430]) {
      await page.setViewportSize({ width, height: 844 });
      for (const id of ["sar", "san", "bhd"]) {
        await region.locator("select").selectOption(id);
        const apart = await region.evaluate((e) => { const [flag, name] = [".flag", ".region-name"].map((s) => e.querySelector(s)!.getBoundingClientRect()); return Math.abs(flag.y + flag.height / 2 - name.y - name.height / 2); });
        expect(apart, `${lang} ${width} ${id}`).toBeLessThan(3);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${lang} ${width}`).toBeLessThanOrEqual(0);
    }
  }
});
