const assert = require("node:assert/strict");
const fs = require("node:fs");

const js = fs.readFileSync("custom_components/steuertage/www/steuertage_panel.js", "utf8");

async function testDiagnosticsDialog(browser, mobile) {
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 760 } : { width: 1120, height: 900 },
    hasTouch: mobile,
    colorScheme: mobile ? "dark" : "light",
  });
  page.setDefaultTimeout(7500);
  try {
    await page.route("https://steuertage.test/**", route => route.fulfill(route.request().isNavigationRequest()
      ? { contentType: "text/html", body: "<meta name='viewport' content='width=device-width, initial-scale=1'><main></main>" }
      : { contentType: "text/javascript", body: js }));
    await page.goto("https://steuertage.test/");
    await page.evaluate(async (mobile) => {
      await import("/steuertage_panel.js?version=1.2.0");
      const panel = document.createElement("steuertage-panel");
      document.querySelector("main").append(panel);
      panel._tab = "export";
      panel._loadExportEvents = () => {};
      const fixture = window.fixture = { panel, requests: [], clipboard: [] };
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText: async value => fixture.clipboard.push(value) },
      });
      fixture.hass = {
        locale: { language: mobile ? "de" : "en" },
        config: { version: "2026.12.2", time_zone: "UTC" },
        user: { is_admin: true },
        states: {},
        connection: { sendMessagePromise: async request => {
          if (request.type === "steuertage/appearance") return {};
          fixture.requests.push(request);
          if (fixture.fail) throw new Error("sensitive exception");
          return {
            filename: "steuertage-diagnose_1.2.0_2026-12-16.json",
            report: { format_version: 1, profiles: [{ id: "profile_" + fixture.requests.length }] },
          };
        } },
      };
      panel.hass = fixture.hass;
    }, mobile);

    const launch = page.locator("[data-open-bug-report]");
    const dialog = page.locator("[data-bug-report-dialog]");
    const button = action => dialog.locator("[data-bug-report='" + action + "']");
    const requests = () => page.evaluate(() => window.fixture.requests);
    await launch.click();
    await dialog.waitFor();
    assert.ok((await dialog.boundingBox()).width <= page.viewportSize().width);
    assert.equal(await dialog.locator("h2").textContent(), mobile ? "Fehlerbericht erstellen" : "Create error report");
    assert.match(await dialog.locator("[data-bug-report-email]").inputValue(), /1\.2\.0.*[\s\S]*2026\.12\.2/);
    await button("address").click();
    await button("email").click();
    const [address, message] = await page.evaluate(() => window.fixture.clipboard);
    assert.equal(address, "steuertage@schulzex.de");
    const link = dialog.locator("[data-bug-report-mailto]");
    assert.equal(await link.textContent(), address);
    const mailto = new URL(await link.getAttribute("href"));
    assert.equal(mailto.protocol, "mailto:");
    assert.equal(mailto.pathname, address);
    const subjectLine = message.split("\n", 1)[0];
    const prefix = mobile ? "Betreff: " : "Subject: ";
    assert.ok(subjectLine.startsWith(prefix));
    assert.equal(mailto.searchParams.get("subject"), subjectLine.slice(prefix.length));
    assert.equal(mailto.searchParams.get("body"), message.slice(subjectLine.length + 2).replaceAll("\n", "\r\n"));
    assert.match(message, mobile ? /Schritte zur Reproduktion/ : /Steps to reproduce/);
    assert.deepEqual(await requests(), []);

    const preview = dialog.locator("[data-diagnostic-preview]");
    await button("preview").click();
    await preview.waitFor();
    const bytes = await preview.textContent();
    assert.match(bytes, /profile_1/);
    const download = page.waitForEvent("download");
    await button("download").click();
    const file = await download;
    assert.equal(file.suggestedFilename(), "steuertage-diagnose_1.2.0_2026-12-16.json");
    assert.equal(fs.readFileSync(await file.path(), "utf8"), bytes);
    assert.deepEqual(await requests(), [{ type: "steuertage/diagnostics" }]);

    await button("close").click();
    await dialog.waitFor({ state: "hidden" });
    await launch.click();
    assert.equal(await preview.isVisible(), false);
    await page.evaluate(() => { window.fixture.fail = true; });
    await button("preview").click();
    await page.waitForFunction(() => window.fixture.panel.shadowRoot
      .querySelector("[data-bug-report-status]").textContent.match(/versuche es erneut|try again/));
    assert.equal(await preview.isVisible(), false);
    await page.evaluate(() => { window.fixture.fail = false; });
    await button("preview").click();
    await preview.waitFor();
    assert.match(await preview.textContent(), /profile_3/);
    await button("close").click();
    await dialog.waitFor({ state: "hidden" });

    await page.evaluate(() => {
      const { panel, hass } = window.fixture;
      panel.hass = { ...hass, user: { is_admin: false } };
      panel._render();
    });
    await launch.click();
    assert.equal(await button("preview").count(), 0);
    assert.equal(await button("download").count(), 0);
    assert.equal(await button("email").count(), 1);
    assert.equal((await requests()).length, 3);
  } finally {
    await page.close();
  }
}

module.exports = { testDiagnosticsDialog };
