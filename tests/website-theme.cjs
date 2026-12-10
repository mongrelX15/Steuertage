const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { runInNewContext } = require("node:vm");
const { join } = require("node:path");
const test = require("node:test");
const { chromium, devices } = require("playwright");

const pages = join(__dirname, "../pages");
const base = "https://steuertage.test/Steuertage/";
const sizes = [["desktop", { viewport: { width: 1360, height: 940 } }], ["mobile", devices["iPhone 13"]]];

async function serve(page) {
  await page.route(base + "**", route => {
    const path = new URL(route.request().url()).pathname.split("/Steuertage/")[1] || "index.html";
    return route.fulfill({ path: join(pages, path) });
  });
}

async function launch() {
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  return chromium.launch(executablePath ? { executablePath } : {});
}

for (const [label, options] of sizes) {
  test("system theme and tab override (" + label + ")", async () => {
    const browser = await launch();
    try {
      const page = await browser.newPage({ ...options, colorScheme: "dark" });
      await serve(page);
      const mode = () => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
      const theme = page.locator("#theme");
      const expectMode = async expected => {
        await page.locator('#theme[aria-pressed="' + String(expected === "dark") + '"]').waitFor();
        assert.equal(await mode(), expected);
        assert.equal(await theme.getAttribute("aria-pressed"), String(expected === "dark"));
        const color = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
        assert.equal(color, expected === "dark" ? "rgb(16, 20, 29)" : "rgb(247, 248, 250)");
      };
      await page.goto(base);
      await expectMode("dark");
      assert.deepEqual(await page.evaluate(() => Object.keys(sessionStorage)), []);
      await page.emulateMedia({ colorScheme: "light" });
      await expectMode("light");
      await theme.click();
      await expectMode("dark");
      await page.emulateMedia({ colorScheme: "dark" });
      await expectMode("dark");
      await page.emulateMedia({ colorScheme: "light" });
      await expectMode("dark");
      for (const path of ["setup.html", "roadmap.html", "documentation.html", "impressum.html", "index.html"]) {
        await page.goto(base + path);
        await expectMode("dark");
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      }
      await theme.click();
      await expectMode("light");
      await page.emulateMedia({ colorScheme: "dark" });
      await page.reload();
      await expectMode("light");
      const demo = page.locator(".ha-preview").first();
      await demo.evaluate(node => scrollTo({ top: scrollY + node.getBoundingClientRect().top - innerHeight * .3, behavior: "instant" }));
      await page.locator('.ha-preview[data-preview-theme="dark"]:not([data-static-preview])').waitFor({ state: "attached" });
      assert.equal(await demo.getAttribute("data-preview-theme"), "dark");
      await expectMode("light");
      assert.equal(await page.evaluate(() => sessionStorage.getItem("steuertage-theme")), "light");
      assert.deepEqual(await page.evaluate(() => [localStorage.getItem("steuertage-theme"), document.cookie]), [null, ""]);

      const fresh = await browser.newPage({ ...options, colorScheme: "dark" });
      await serve(fresh);
      await fresh.goto(base);
      assert.equal(await fresh.evaluate(() => getComputedStyle(document.documentElement).colorScheme), "dark");
      assert.deepEqual(await fresh.evaluate(() => Object.keys(sessionStorage)), []);
      await fresh.goto(base + "setup.html");
      await fresh.emulateMedia({ colorScheme: "light" });
      assert.equal(await fresh.evaluate(() => getComputedStyle(document.documentElement).colorScheme), "light");
    } finally { await browser.close(); }
  });

  test("Berta rotates comments without moving the layout (" + label + ")", async () => {
    const browser = await launch();
    try {
      const page = await browser.newPage(options);
      await serve(page);
      await page.clock.install();
      await page.goto(base);
      const speech = page.locator(".speech");
      const line = () => page.locator("#greeting-accessible").innerText();
      const bubble = speech.locator(".speech-bubble");
      const greeting = page.locator("#greeting");
      const initialBounds = await speech.boundingBox();
      const mascotBounds = await page.locator("#mascot").boundingBox();
      const bubbleBounds = await bubble.boundingBox();
      assert.ok(Math.abs((bubbleBounds.x + bubbleBounds.width / 2) - (mascotBounds.x + mascotBounds.width / 2)) < 1);
      assert.ok(bubbleBounds.y >= mascotBounds.y + mascotBounds.height, "bubble sits below Berta");
      const lightGlass = await bubble.evaluate(node => getComputedStyle(node).backgroundColor);
      await page.emulateMedia({ colorScheme: "dark" });
      assert.notEqual(await bubble.evaluate(node => getComputedStyle(node).backgroundColor), lightGlass);
      await page.clock.runFor(7900);
      assert.equal(await line(), "Hallo, ich bin Berta!");
      for (let elapsed = 0; elapsed < 4000 && await line() === "Hallo, ich bin Berta!"; elapsed += 100) {
        await page.clock.runFor(100);
      }
      const comment = await line();
      assert.notEqual(comment, "Hallo, ich bin Berta!");
      const typed = await greeting.textContent();
      assert.ok(typed.length > 0 && typed.length < comment.length && comment.startsWith(typed));
      assert.equal(await page.locator("#greeting.is-typing").count(), 1);
      const duringTyping = await bubble.boundingBox();
      await page.clock.runFor(4700);
      assert.equal(await greeting.textContent(), comment);
      assert.equal(await page.locator("#greeting.is-typing").count(), 0);
      assert.deepEqual(await bubble.boundingBox(), duringTyping);
      assert.deepEqual(await speech.boundingBox(), initialBounds);
      assert.deepEqual(await page.locator("#mascot").boundingBox(), mascotBounds);
      await page.locator("#export").scrollIntoViewIfNeeded();
      await page.clock.runFor(350);
      const offscreen = await line();
      await page.clock.runFor(12500);
      assert.equal(await line(), offscreen);
      await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
      await page.waitForTimeout(160);
      await page.clock.runFor(22500);
      const asleep = "Ich mache kurz ein Nickerchen …";
      assert.equal(await line(), asleep);
      await page.clock.runFor(11000);
      assert.equal(await line(), asleep);
      await page.keyboard.press("Tab");
      await page.clock.runFor(350);
      assert.equal(await line(), "Oh, da bist du ja wieder!");
      await page.clock.runFor(12000);
      assert.notEqual(await line(), asleep);
      assert.notEqual(await line(), "Oh, da bist du ja wieder!");
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.reload();
      await page.clock.runFor(18000);
      assert.equal(await greeting.textContent(), "Hallo, ich bin Berta!");
      assert.equal(await page.locator("#greeting.is-typing").count(), 0);

    } finally { await browser.close(); }
  });
}

test("Berta reads each shuffled bag without repeats and scales the display time", () => {
  for (const language of [0, 1]) {
    const script = readFileSync(join(pages, "js/home.js"), "utf8");
    const speech = { parentElement: { dataset: {} }, classList: { add() {}, remove() {} }, animate: () => ({ cancel() {} }) };
    const accessible = {};
    const events = new Map();
    const host = { addEventListener: (name, callback) => events.set(name, callback) };
    const jobs = new Map();
    let id = 0;
    runInNewContext(script, {
      document: {
        querySelector: selector => ({ "#mascot": host, "#greeting": speech, "#greeting-accessible": accessible })[selector],
        addEventListener() {},
      },
      window: { SteuertageSite: { label: (...values) => values[language], motion: { addEventListener() {} } } },
      SteuertageMascot: class {},
      matchMedia() {},
      setTimeout: (callback, delay) => { jobs.set(++id, { callback, delay }); return id; },
      clearTimeout: handle => jobs.delete(handle),
    });
    function runTimer(matches) {
      const match = [...jobs].find(([, job]) => matches(job.delay));
      assert.ok(match, "expected timer");
      jobs.delete(match[0]);
      match[1].callback();
      return match[1].delay;
    }
    events.get("berta-visibility")({ detail: true });
    runTimer(delay => delay === 430);
    runTimer(delay => delay >= 8000);
    const delays = new Map();
    let previous;
    let firstBag;
    for (let cycle = 0; cycle < 3; cycle++) {
      const bag = new Set();
      for (let index = 0; index < 30; index++) {
        const value = accessible.textContent;
        assert.notEqual(value, previous);
        assert.ok(!bag.has(value), "no repeats before the bag is exhausted");
        bag.add(value);
        previous = value;
        let writingTime = 0;
        while ([...jobs.values()].some(job => job.delay < 8000)) {
          writingTime += runTimer(delay => delay < 8000);
        }
        assert.equal(speech.textContent, value);
        const duration = runTimer(delay => delay >= 8000);
        assert.ok(duration - writingTime >= 6500, "time to read after typing");
        delays.set(Array.from(value).length, duration);
      }
      if (firstBag) assert.deepEqual(bag, firstBag);
      firstBag = bag;
    }
    const ordered = [...delays].sort(([a], [b]) => a - b).map(([, duration]) => duration);
    assert.ok(ordered[0] >= 8000 && ordered[0] <= 10000);
    assert.ok(ordered.some(duration => duration >= 11000 && duration <= 13000));
    assert.ok(ordered.at(-1) >= 14000 && ordered.at(-1) <= 15000);
    assert.deepEqual(ordered, [...ordered].sort((a, b) => a - b));
  }
});

test("Berta's bubble fits at narrow and intermediate widths in both themes", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    await serve(page);
    await page.goto(base);
    for (const width of [320, 390, 641, 741, 768, 851, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const colorScheme of ["light", "dark"]) {
        await page.emulateMedia({ colorScheme });
        const layout = await page.locator(".speech-bubble").evaluate(bubble => {
          const text = bubble.querySelector("#greeting");
          text.textContent = "Der Weg vom Bett zum Schreibtisch ist mein kürzester Arbeitsweg.";
          bubble.dataset.line = text.textContent;
          const bounds = bubble.getBoundingClientRect();
          const content = text.getBoundingClientRect();
          const mascot = document.querySelector("#mascot").getBoundingClientRect();
          const nav = document.querySelector(".top").getBoundingClientRect();
          return { left: bounds.left, right: bounds.right, top: bounds.top, bottom: bounds.bottom,
            textTop: content.top, textBottom: content.bottom, mascotBottom: mascot.bottom, navBottom: nav.bottom,
            anchorOffset: Math.abs((bounds.left + bounds.right - mascot.left - mascot.right) / 2),
            areaBottom: bubble.parentElement.getBoundingClientRect().bottom,
            scrollWidth: document.documentElement.scrollWidth };
        });
        assert.ok(layout.anchorOffset < 1 && layout.left >= 0 && layout.right <= width &&
          layout.top >= layout.navBottom && layout.top >= layout.mascotBottom &&
          layout.top - layout.mascotBottom <= 6 && layout.bottom < layout.areaBottom &&
          layout.textTop > layout.top && layout.textBottom < layout.bottom && layout.scrollWidth <= width,
          "bubble fits at " + width + "px in " + colorScheme + ": " + JSON.stringify(layout));
      }
    }
  } finally { await browser.close(); }
});
