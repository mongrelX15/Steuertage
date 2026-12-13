const assert = require("node:assert/strict");
const { join } = require("node:path");
const test = require("node:test");
const { chromium, devices } = require("playwright");

const site = join(__dirname, "../pages");
const origin = "https://steuertage.test";
const prefix = "/Steuertage/";
const oldKey = "steuertage-advisor-v2";
const preferences = { "steuertage-theme": "dark", "steuertage-language": "de", unrelated: "keep me" };
const firstQuestion = /Wo arbeitest du normalerweise/;

for (const [name, options] of [["desktop", { viewport: { width: 1280, height: 900 } }], ["mobile", devices["iPhone 13"]]]) {
  test("advisor only keeps progress in the current page (" + name + ")", async () => {
    const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
    const browser = await chromium.launch(executablePath ? { executablePath } : {});
    try {
      const page = await browser.newPage(options);
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.route(origin + prefix + "**", async route => {
        const path = new URL(route.request().url()).pathname.slice(prefix.length);
        await route.fulfill({ path: join(site, path) });
      });
      const url = origin + prefix + "setup.html";
      await page.goto(origin + prefix + "impressum.html");
      await page.evaluate(({ oldKey, preferences }) => {
        localStorage.setItem(oldKey, JSON.stringify({ answers: { mode: "office" }, current: "sites" }));
        for (const [key, value] of Object.entries(preferences)) localStorage.setItem(key, value);
      }, { oldKey, preferences });
      await page.addInitScript(() => {
        window.storageCalls = [];
        for (const method of ["getItem", "setItem", "removeItem", "clear"]) {
          const original = Storage.prototype[method];
          Storage.prototype[method] = function (...args) {
            window.storageCalls.push([method, args[0]]);
            return original.apply(this, args);
          };
        }
        Object.defineProperty(navigator, "clipboard", {
          value: { writeText: async text => { window.copiedChecklist = text; } },
        });
      });
      await page.goto(url);

      const title = () => page.locator("#advisor-title").innerText();
      const pick = async (label, heading) => {
        const control = page.getByRole("button", { name: label, exact: true });
        // Keyboard activation avoids the separate production guard for rapid pointer taps.
        await control.press("Enter");
        if (heading) assert.match(await title(), heading);
      };

      assert.match(await title(), firstQuestion);
      assert.deepEqual(await page.evaluate(() => ({ ...localStorage })), preferences);
      await pick("Ausschließlich an meiner Arbeitsstätte", /Arbeitsstätten/);
      await pick("Eine Arbeitsstätte", /als Zonen/);
      await pick("Ja", /nicht zu Hause/);
      await pick("Nein", /Mindestarbeitsdauer/);
      await pick("30 Minuten mehr");
      await pick("Weiter", /Wochentagen/);
      await page.getByLabel("Samstag", { exact: true }).check();
      await pick("Zurück", /Mindestarbeitsdauer/);
      assert.equal(await page.locator("#advisor-minutes").inputValue(), "150");
      await pick("Weiter", /Wochentagen/);
      assert.ok(await page.getByLabel("Samstag", { exact: true }).isChecked());
      await pick("Weiter", /Feiertage/);
      await pick("Ja", /Bundesland/);
      await pick("Berlin", /Einrichtungscheckliste/);
      await pick("Zurück", /Bundesland/);
      await pick("Zurück", /Feiertage/);
      await pick("Nein", /Einrichtungscheckliste/);
      await page.locator(".advisor-checklist input").first().check();
      await pick("Checkliste kopieren");
      assert.match(await page.evaluate(() => window.copiedChecklist), /^1\./);
      assert.doesNotMatch(await page.evaluate(() => window.copiedChecklist), /Berlin/);
      assert.equal(await page.locator(".advisor-checklist input:checked").count(), 1);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      assert.deepEqual(await page.evaluate(() => ({ ...localStorage })), preferences);
      assert.deepEqual(await page.evaluate(() => ({
        session: Object.keys(sessionStorage),
        cookies: document.cookie,
      })), { session: [], cookies: "" });
      assert.equal(await page.evaluate(async () => (await indexedDB.databases()).length), 0);
      assert.deepEqual(await page.evaluate(() => caches.keys()), []);
      assert.deepEqual(await page.evaluate(() => window.storageCalls.filter(([method]) => method !== "getItem")), [["removeItem", oldKey]]);
      await pick("Neu starten", firstQuestion);
      await pick("Ausschließlich im Homeoffice", /Mindestarbeitsdauer/);
      await page.evaluate(() => dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
      assert.match(await title(), firstQuestion);
      await pick("Ausschließlich im Homeoffice", /Mindestarbeitsdauer/);
      await page.reload();
      assert.match(await title(), firstQuestion);
      assert.deepEqual(await page.evaluate(() => ({ ...localStorage })), preferences);
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  });
}
