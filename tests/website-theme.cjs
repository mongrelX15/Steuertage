const assert = require("node:assert/strict");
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
      await page.addInitScript(() => { Math.random = () => location.search.includes("joke=1") ? .1 : .5; });
      await page.clock.install();
      await page.goto(base);
      const speech = page.locator(".speech");
      const line = () => page.locator("#greeting-accessible").innerText();
      const initialHeight = (await speech.boundingBox()).height;
      await page.clock.runFor(4950);
      assert.equal(await line(), "Hallo, ich bin Berta!");
      await page.clock.runFor(3150);
      const comment = await line();
      assert.notEqual(comment, "Hallo, ich bin Berta!");
      assert.equal(await page.locator("#greeting.is-typing").count(), 1);
      await page.clock.runFor(6000);
      assert.equal(await line(), comment);
      await page.clock.runFor(1650);
      assert.notEqual(await line(), comment);
      assert.equal((await speech.boundingBox()).height, initialHeight);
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
      await page.clock.runFor(8000);
      assert.notEqual(await line(), asleep);
      assert.notEqual(await line(), "Oh, da bist du ja wieder!");
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.reload();
      await page.clock.runFor(18000);
      assert.equal(await line(), "Hallo, ich bin Berta!");
      assert.equal(await page.locator("#greeting.is-typing").count(), 0);

      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.goto(base + "?lang=de&joke=1");
      await page.clock.runFor(6500);
      assert.match(await line(), /Wetter-App/);
    } finally { await browser.close(); }
  });
}
