const assert = require("node:assert/strict");
const fs = require("node:fs");
const { chromium, webkit } = require("playwright");

const js = fs.readFileSync(process.env.PANEL_PATH || "custom_components/steuertage/www/steuertage_panel.js", "utf8");

async function testEditor(browser, mobile) {
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 760 } : { width: 1120, height: 900 },
    hasTouch: mobile,
  });
  page.setDefaultTimeout(5000);
  try {
    await page.route("https://steuertage.test/**", route => route.fulfill(route.request().isNavigationRequest()
      ? { contentType: "text/html", body: "<meta name='viewport' content='width=device-width, initial-scale=1'><main></main>" }
      : { contentType: "text/javascript", body: js }));
    await page.goto("https://steuertage.test/");
    await page.evaluate(async () => {
      // HA's layered picker behavior. If the editor embeds this picker again,
      // an outside click will dismiss its modal and never reach the editor.
      class NestedPicker extends HTMLElement {
        connectedCallback() {
          if (this.shadowRoot) return;
          const root = this.attachShadow({ mode: "open" });
          root.innerHTML = "<button>Pick entity</button><dialog><input aria-label='Search'></dialog>";
          const overlay = root.querySelector("dialog");
          root.querySelector("button").onclick = () => overlay.showModal();
          overlay.onclick = event => {
            if (event.target === overlay) overlay.close();
          };
        }
      }
      customElements.define("ha-entity-picker", NestedPicker);
      customElements.define("ha-entities-picker", class extends NestedPicker {});
      await import("/steuertage_panel.js");
      const panel = document.createElement("steuertage-panel");
      document.querySelector("main").append(panel);
      panel._tab = "config";
      panel._loadEvents = () => {};
      const record = (entity_id, friendly_name, attributes) => ({
        entity_id, state: "on", attributes: { friendly_name, ...attributes },
      });
      const states = Object.fromEntries([
        record("zone.home", "Home"), record("zone.second", "Second home"),
        record("zone.office", "Office"), record("zone.branch", "Branch"),
        record("device_tracker.wifi", "MacBook Wi-Fi"),
        record("device_tracker.lan", "MacBook LAN"),
        record("device_tracker.spare", "Spare laptop"),
        record("binary_sensor.dock", "Dock"),
        record("input_boolean.work", "Working from home"),
        record("calendar.external", "Work Calendar"),
        record("calendar.profile", "Profile", {
          worklog_person_entity: "person.test", worklog_entry_id: "test",
          worklog_person_name: "Test", worklog_threshold_hours: 2,
        }),
      ].map(state => [state.entity_id, state]));
      const initial = {
        homeoffice_enabled: true, homeoffice_method: "reachability", home_zone: "zone.home",
        homeoffice_device: ["device_tracker.wifi", "device_tracker.lan"],
        force_entity_reachability: ["device_tracker.wifi"], office_zone: ["zone.office"],
        threshold_hours: 2, regular_workdays: ["0", "1", "2", "3", "4"],
      };
      const fixture = window.fixture = { panel, settings: initial, saves: [], reads: 0 };
      panel.hass = {
        locale: { language: "en" }, config: { time_zone: "UTC" }, user: { is_admin: true }, states,
        connection: { sendMessagePromise: async request => {
          if (!request.settings) {
            fixture.reads++;
            return { settings: structuredClone(fixture.settings), work_status_domains: ["input_boolean"] };
          }
          fixture.saves.push(structuredClone(request.settings));
          if (!request.settings.homeoffice_signal) return { errors: { homeoffice_signal: "homeoffice_signal_required" } };
          fixture.settings = request.settings;
          return {};
        } },
      };
      fixture.refresh = (statusOnly = false) => {
        const hass = panel._hass;
        const calendar = hass.states["calendar.profile"];
        const attributes = { ...calendar.attributes };
        if (statusOnly) attributes.worklog_computer_reachability = { method: "icmp", status: "unreachable" };
        else attributes.worklog_threshold_hours++;
        panel.hass = { ...hass, states: { ...hass.states, [calendar.entity_id]: {
          ...calendar, attributes,
        } } };
      };
    });

    const act = locator => mobile ? locator.tap() : locator.click();
    const dialog = page.locator("[data-person-settings-dialog]");
    const popup = dialog.locator("[data-settings-options]");
    const search = popup.locator("input");
    const trigger = key => dialog.locator(`[data-setting-picker="${key}"]`);
    const choice = value => popup.locator(`[data-settings-choice="${value}"]`);
    const row = value => dialog.locator(`[data-computer-row="${value}"]`);
    const method = dialog.locator("[name='homeoffice_method']");
    const open = async button => {
      await act(button);
      assert.equal(await button.getAttribute("aria-expanded"), "true");
      assert.equal(await popup.isVisible(), true);
    };
    const pick = async (button, value) => {
      await open(button);
      await act(choice(value));
      assert.equal(await popup.isVisible(), false);
    };
    const scroll = () => dialog.evaluate(element => element.scrollTop);
    const refresh = (statusOnly = false) => page.evaluate(value => window.fixture.refresh(value), statusOnly);
    const focused = locator => locator.evaluate(element => element.getRootNode().activeElement === element);
    const launch = () => act(page.locator("[data-edit-person]").first());
    await launch();
    assert.equal(await dialog.isVisible(), true);

    const methodButton = trigger("homeoffice_method");
    await methodButton.scrollIntoViewIfNeeded();
    const help = dialog.locator("[data-method-help]");
    const initialHelp = await help.boundingBox();
    const initialScroll = await scroll();
    await open(methodButton);
    assert.deepEqual(await help.boundingBox(), initialHelp, "Opening a dropdown must not move the form");
    assert.equal(await scroll(), initialScroll);
    assert.equal(await focused(choice("reachability")), true);
    await refresh(true);
    assert.equal(await focused(choice("reachability")), true);
    assert.equal(await popup.isVisible(), true);
    await act(choice("signal"));
    assert.equal(await method.inputValue(), "signal");
    assert.equal(await dialog.locator("[data-reachability-field]").isVisible(), false);
    assert.equal(await dialog.getByText("Work status (optional)", { exact: true }).count(), 0);
    await pick(methodButton, "combined");
    assert.equal(await method.inputValue(), "combined");
    await methodButton.press("ArrowDown");
    await choice("combined").press("Escape");
    assert.equal(await popup.isVisible(), false);
    assert.equal(await focused(methodButton), true);

    // Directly switch fields while the old dropdown is still open. A nested
    // modal would swallow this first click even though the next field is visible.
    await methodButton.scrollIntoViewIfNeeded();
    const weekday = dialog.locator("[data-workday='5']");
    await weekday.scrollIntoViewIfNeeded();
    await open(methodButton);
    await act(weekday);
    assert.equal(await weekday.getAttribute("aria-pressed"), "true");
    assert.equal(await popup.isVisible(), false);
    const threshold = dialog.locator("[name='threshold_hours']");
    await threshold.fill("3.5");
    await refresh();
    assert.equal(await focused(threshold), true);
    assert.equal(await threshold.inputValue(), "3.5");

    if (mobile) {
      await open(trigger("office_zone"));
      await act(choice("zone.branch"));
      assert.equal(await choice("zone.branch").getAttribute("aria-pressed"), "true");
      await act(trigger("office_zone"));
    } else {
      await act(dialog.locator("[data-office-zone][value='zone.branch']"));
      assert.equal(await dialog.locator("[data-office-zone][value='zone.branch']").isChecked(), true);
    }
    await pick(trigger("home_zone"), "zone.second");

    const wifi = row("device_tracker.wifi");
    await open(wifi.locator("[data-computer-entity]"));
    await search.fill("spare");
    await refresh();
    assert.equal(await focused(search), true);
    assert.equal(await search.inputValue(), "spare");
    assert.equal(await choice("device_tracker.lan").count(), 0);
    await act(choice("device_tracker.spare"));
    assert.equal(await wifi.count(), 0);
    const spare = row("device_tracker.spare");
    assert.match(await spare.locator("[data-computer-method]").textContent(), /Automatic/);
    await pick(spare.locator("[data-computer-method]"), "entity");
    await pick(dialog.locator("[data-add-computer]"), "binary_sensor.dock");
    assert.equal(await dialog.locator("[data-computer-count]").textContent(), "3 entities");
    await act(row("device_tracker.lan").locator("[data-remove-computer]"));
    assert.equal(await dialog.locator("[data-computer-count]").textContent(), "2 entities");
    assert.equal(await dialog.locator("[data-computer-row]").count(), 2);

    await act(dialog.locator("[name='work_calendar_enabled']"));
    await open(trigger("work_calendar"));
    assert.equal(await choice("calendar.profile").count(), 0);
    await act(choice("calendar.external"));
    await act(dialog.locator("[type='submit']"));
    const status = dialog.locator("[data-person-save-status]");
    await status.waitFor({ state: "visible" });
    assert.match(await status.textContent(), /Work status/);
    assert.equal(await dialog.locator("[data-computer-count]").textContent(), "2 entities");
    await pick(trigger("homeoffice_signal"), "input_boolean.work");

    await act(dialog.locator("[data-person-cancel]"));
    await act(dialog.locator("[data-person-continue]"));
    assert.equal(await threshold.inputValue(), "3.5");
    await act(dialog.locator("[type='submit']"));
    await dialog.waitFor({ state: "detached" });
    const saved = await page.evaluate(() => window.fixture.settings);
    assert.equal(saved.homeoffice_method, "combined");
    assert.equal(saved.threshold_hours, 3.5);
    assert.equal(saved.home_zone, "zone.second");
    assert.equal(saved.homeoffice_signal, "input_boolean.work");
    assert.equal(saved.work_calendar, "calendar.external");
    assert.equal(saved.work_calendar_enabled, true);
    assert.deepEqual(saved.office_zone, ["zone.office", "zone.branch"]);
    assert.deepEqual(saved.regular_workdays, ["0", "1", "2", "3", "4", "5"]);
    assert.deepEqual(saved.homeoffice_device, ["device_tracker.spare", "binary_sensor.dock"]);
    assert.deepEqual(saved.force_entity_reachability, ["device_tracker.spare"]);

    await launch();
    assert.equal(await method.inputValue(), "combined");
    assert.match(await spare.locator("[data-computer-method]").textContent(), /entity state/);
    await threshold.fill("5");
    await act(dialog.locator("[data-person-cancel]"));
    await refresh();
    await act(dialog.locator("[data-person-discard-confirm]"));
    await dialog.waitFor({ state: "detached" });
    await launch();
    assert.equal(await threshold.inputValue(), "3.5");
    assert.equal(await page.evaluate(() => window.fixture.saves.length), 2);
    assert.equal(await page.evaluate(() => window.fixture.reads), 3);
    assert.equal(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth + 1), true);
    await act(dialog.locator("[data-person-cancel]"));
    await dialog.waitFor({ state: "detached" });
  } finally {
    await page.close();
  }
}

(async () => {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch({ executablePath: engine === chromium ? process.env.CHROMIUM_PATH : undefined });
    try {
      for (const mobile of [false, true]) {
        await testEditor(browser, mobile);
        console.log(engine.name(), mobile ? "touch" : "mouse", "person settings passed");
      }
    } finally {
      await browser.close();
    }
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
