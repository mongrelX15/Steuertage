const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { testDiagnosticsDialog } = require("./diagnostics-dialog.cjs");
const lightSnapshots = require("./light-contrast-baseline.json");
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
      // Mirror HA's nested icon button and its 48px default plus themed border.
      customElements.define("ha-menu-button", class extends HTMLElement {
        connectedCallback() {
          if (this.shadowRoot) return;
          this.attachShadow({ mode: "open" }).innerHTML = `
            <style>
              button { display: inline-block; box-sizing: content-box; padding: 0;
                width: var(--ha-icon-button-size, 48px); height: var(--ha-icon-button-size, 48px);
                border: 2px solid currentColor; border-radius: 50%; }
            </style>
            <button type="button" aria-label="Toggle menu">☰</button>`;
        }
      });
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
        if (statusOnly) {
          const live = record("sensor.renamed_diagnostics", "Live diagnostics", {
            worklog_entry_id: attributes.worklog_entry_id,
            worklog_live_diagnostics: { worklog_computer_reachability: { method: "icmp", status: "unreachable" } },
          });
          panel.hass = { ...hass, states: { ...hass.states, [live.entity_id]: live } };
          const merged = panel._calendarEntities().find(item => item.entity_id === calendar.entity_id);
          if (merged.attributes.worklog_computer_reachability?.status !== "unreachable" ||
              panel._hass.states[calendar.entity_id] !== calendar) {
            throw Error("Live diagnostics must reach the panel without changing the calendar entity");
          }
          return;
        }
        attributes.worklog_threshold_hours++;
        panel.hass = { ...hass, states: { ...hass.states, [calendar.entity_id]: {
          ...calendar, attributes,
        } } };
      };
    });

    const act = locator => mobile ? locator.tap() : locator.click();
    await page.evaluate(() => {
      const { panel } = window.fixture;
      const hass = panel._hass;
      const device = "device_tracker.wifi";
      const sensor = "sensor.timeline_diagnostics";
      const date = "2026-11-27";
      const now = date + "T12:00:00Z";
      panel.hass = { ...hass, states: { ...hass.states, [sensor]: {
        entity_id: sensor, state: date, attributes: {
          worklog_entry_id: "test",
          worklog_live_diagnostics: {
            worklog_computer_reachability: {
              method: "icmp", status: "reachable", timeline: {
                start: date + "T00:00:00Z", end: "2026-11-28T00:00:00Z", now, duration_seconds: 900,
                entities: [device], sources: { [device]: [["reachable", date + "T11:45:00Z", now, true]] },
              },
            },
            worklog_detection_progress: {
              date, threshold: 7200, home: { active: true, valid: true, seconds: 900, remaining: 6300 },
            },
          },
        },
      } } };
    });
    const detection = page.locator("[data-detection-calendar='calendar.profile']");
    const timeline = detection.locator("[data-timeline-calendar]");
    const progressBar = detection.getByRole("progressbar");
    await act(timeline.locator("summary"));
    assert.equal(await progressBar.getAttribute("aria-valuenow"), "900");
    for (const mode of ["day", "auto"]) {
      const button = timeline.locator(`[data-timeline-mode="${mode}"]`);
      await act(button);
      assert.equal(await timeline.count(), 1, "The timeline must survive switching time ranges");
      assert.equal(await button.getAttribute("aria-pressed"), "true");
      assert.equal(await progressBar.getAttribute("aria-valuenow"), "900");
    }
    await page.evaluate(() => {
      const { panel } = window.fixture;
      const hass = panel._hass;
      const states = { ...hass.states };
      delete states["sensor.timeline_diagnostics"];
      panel.hass = { ...hass, states };
    });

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
    const checkHomeOfficeOrder = async () => {
      assert.equal(await dialog.locator("[data-homeoffice-fields]").evaluate(group => {
        const zone = group.querySelector("[name='home_zone']");
        const method = group.querySelector("[name='homeoffice_method']");
        const help = group.querySelector("[data-method-help]");
        return Boolean(zone.compareDocumentPosition(method) & Node.DOCUMENT_POSITION_FOLLOWING)
          && Boolean(method.compareDocumentPosition(help) & Node.DOCUMENT_POSITION_FOLLOWING);
      }), true);
    };
    await checkHomeOfficeOrder();
    assert.match(await dialog.textContent(), /Manually recorded vacation days are also included/);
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
    await checkHomeOfficeOrder();
    assert.equal(await dialog.locator("[data-reachability-field]").isVisible(), false);
    assert.equal(await dialog.getByText("Work status (optional)", { exact: true }).count(), 0);
    await pick(methodButton, "combined");
    await checkHomeOfficeOrder();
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

    for (const theme of ["light", "dark", "transparent"]) {
      await page.evaluate(theme => {
        const { panel } = window.fixture;
        const hass = panel._hass;
        const send = hass.connection.sendMessagePromise;
        panel.hass = {
          ...hass,
          themes: {
            theme, darkMode: theme !== "light",
            themes: { [theme]: {
              "primary-color": { light: "#1976d2", dark: "#8bc34a", transparent: "#ff9800" }[theme],
              "ha-card-background": theme === "transparent" ? "transparent" : theme === "dark" ? "#222" : "#fff",
            } },
          },
          connection: { sendMessagePromise: request =>
            request.type === "steuertage/historical_office_sites" ? Promise.resolve({ sites: [], deletions: [] }) :
            request.type === "steuertage/automatic_backups"
              ? new Promise(resolve => { window.fixture.finishBackups = resolve; })
              : send(request),
          },
        };
      }, theme);
      const accent = await page.locator(".view-header .eyebrow").evaluate(node => {
        const style = getComputedStyle(node);
        return [style.color, style.webkitTextStrokeWidth, style.webkitTextStrokeColor, style.textShadow];
      });
      const color = { light: "rgb(25, 118, 210)", dark: "rgb(139, 195, 74)", transparent: "rgb(255, 152, 0)" }[theme];
      assert.deepEqual(accent, [color, "0px", color, "none"]);
      let reference;
      let hoverReference;
      for (const [tab, opener, selector] of [
        ["config", "[data-action='config-info']", "[data-config-info-dialog]"],
        ["config", "[data-edit-person]", "[data-person-settings-dialog]"],
        ["export", "[data-open-data-management]", "[data-data-management-dialog]"],
      ]) {
        await page.evaluate(tab => {
          window.fixture.panel._tab = tab;
          window.fixture.panel._render();
        }, tab);
        const modal = page.locator(selector);
        const close = modal.locator(".dialog-close-header > .dialog-close-button");
        const heading = modal.locator("[autofocus]");
        const appearance = () => close.evaluate(button => {
          const style = getComputedStyle(button);
          return [style.width, style.height, style.backgroundColor, style.border,
            style.borderRadius, style.outlineStyle, style.outlineWidth, style.placeItems];
        });
        const show = async () => {
          if (!mobile) await page.mouse.move(1, 1);
          await act(page.locator(opener).first());
          await modal.waitFor({ state: "visible" });
          assert.equal(await focused(heading), true);
        };
        await show();
        const initialAppearance = await appearance();
        assert.equal(initialAppearance[5], "none");
        reference ??= initialAppearance;
        assert.deepEqual(initialAppearance, reference);
        await act(heading);
        assert.deepEqual(await appearance(), reference);
        if (!mobile) {
          await close.hover();
          const hovered = await appearance();
          hoverReference ??= hovered;
          assert.deepEqual(hovered, hoverReference);
          if (await page.evaluate(() => matchMedia("(hover: hover)").matches)) {
            assert.equal(hovered[5], "solid", `${browser.browserType().name()} ${theme} ${selector}`);
          }
          await page.mouse.move(1, 1);
        }

        if (tab === "export" && !mobile) {
          const box = await close.boundingBox();
          await close.evaluate(button => { window.fixture.originalClose = button; });
          await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await page.mouse.down();
          await page.evaluate(() => window.fixture.finishBackups([]));
          await modal.getByText("No automatic backups yet.").waitFor();
          assert.equal(await close.evaluate(button => button === window.fixture.originalClose), true);
          await page.mouse.up();
        } else {
          await act(close);
        }
        await modal.waitFor({ state: "hidden" });
        await show();
        await page.keyboard.press("Tab");
        assert.equal(await focused(close), true);
        assert.equal((await appearance())[5], "solid");
        await page.keyboard.press("Enter");
        await modal.waitFor({ state: "hidden" });
      }
    }
    for (const tab of ["calendar", "config", "export"]) {
      await act(page.locator(`[data-tab="${tab}"]`));
      assert.equal(await page.locator(".view-header p").isVisible(), !mobile);
    }
    await page.evaluate(() => {
      const fixture = window.fixture;
      const { panel } = fixture;
      const hass = panel._hass;
      const send = hass.connection.sendMessagePromise;
      fixture.contrast = "enhanced";
      panel.panel = { config: { version: "test" } };
      panel.hass = { ...hass, user: { ...hass.user, id: "appearance-test" }, connection: {
        sendMessagePromise: async request => {
          if (request.type !== "steuertage/appearance") return send(request);
          if (request.contrast) {
            if (fixture.failAppearance) throw Error("storage failed");
            fixture.contrast = request.contrast;
          }
          return { contrast: fixture.contrast };
        },
      } };
    });
    await act(page.locator("[data-tab='config']"));
    const mode = value => page.locator(`[data-contrast="${value}"]`);
    const appearance = () => page.locator("steuertage-panel").evaluate(panel => {
      const style = getComputedStyle(panel);
      return [style.getPropertyValue("--steuertage-accent-text").trim(),
        style.getPropertyValue("--steuertage-card-background").trim()];
    });
    assert.equal(await mode("enhanced").getAttribute("aria-pressed"), "true");
    const enhanced = await appearance();
    assert.equal(enhanced[0], "", "Dark Enhanced must not use a single estimated accent across all surfaces");
    assert.equal(enhanced[1], "transparent");
    await act(mode("high"));
    await page.waitForFunction(() => window.fixture.contrast === "high");
    assert.equal(await mode("high").getAttribute("aria-pressed"), "true");
    assert.equal((await appearance())[1], "transparent");
    assert.match(await page.locator(".config-view").evaluate(node => getComputedStyle(node).backgroundColor), /^rgb\(/);
    const setHighTheme = background => page.evaluate(background => {
      const { panel } = window.fixture;
      const hass = panel._hass;
      panel.hass = { ...hass, themes: { theme: "mismatch", darkMode: false, themes: { mismatch: {
        "primary-color": "#f18a00",
        "primary-text-color": background,
        "secondary-text-color": background,
        "primary-background-color": background,
        "ha-card-background": background,
        "secondary-background-color": background,
      } } } };
    }, background);
    const assertReadable = (control, surface) => control.evaluate((node, surface) => {
      const foreground = getComputedStyle(node).color;
      const background = getComputedStyle(node.closest(surface)).backgroundColor;
      const luminance = color => color.match(/[\d.]+/g).slice(0, 3).map(Number)
        .map(n => n / 255).map(n => n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4)
        .reduce((sum, n, i) => sum + n * [.2126, .7152, .0722][i], 0);
      const values = [luminance(foreground), luminance(background)];
      return (Math.max(...values) + .05) / (Math.min(...values) + .05);
    }, surface);
    const originalTheme = await page.evaluate(() => window.fixture.panel._hass.themes);
    for (const background of ["#ffffff", "#111111"]) {
      await setHighTheme(background);
      for (const tab of ["calendar", "export", "config"]) {
        await act(page.locator(`[data-tab="${tab}"]`));
        assert.ok(await assertReadable(page.locator(".view-header h2"), "ha-card") >= 4.5);
      }
      assert.ok(await assertReadable(page.locator(".config-card h3"), ".config-card") >= 4.5);
      await act(page.locator("[data-action='config-info']"));
      const modal = page.locator("[data-config-info-dialog]");
      assert.ok(await assertReadable(modal.locator("h3").first(), "dialog") >= 4.5);
      await act(modal.locator(".dialog-close-header > .dialog-close-button"));
      await modal.waitFor({ state: "hidden" });
    }
    await page.evaluate(themes => {
      const { panel } = window.fixture;
      panel.hass = { ...panel._hass, themes };
    }, originalTheme);
    const checkMobileHeader = async () => {
      if (!mobile) return;
      const panel = page.locator("steuertage-panel");
      for (const width of [320, 390, 600]) {
        await page.setViewportSize({ width, height: 760 });
        for (const previewVersion of [false, true]) {
          const layout = await panel.evaluate((node, previewVersion) => {
            node.panel = { ...node._panel, config: { ...node._panel.config, version: previewVersion ? "1.1.2-beta.1" : "1.1.2" } };
            const header = node.shadowRoot.querySelector(".top");
            const menu = header.querySelector("ha-menu-button").shadowRoot.querySelector("button");
            const logo = header.querySelector(".app-mark");
            if (innerWidth === 390 && previewVersion) {
              const legacy = document.createElement("style");
              legacy.textContent = ".page .top { gap: 8px; } .page .top ha-menu-button { display: inline-block; flex: 0 0 36px; width: 36px; height: 36px; --ha-icon-button-size: 48px; }";
              header.getRootNode().append(legacy);
              const previousGap = logo.getBoundingClientRect().left - menu.getBoundingClientRect().right;
              legacy.remove();
              if (previousGap >= 10) throw Error("The previous header must reproduce the spacing regression");
            }
            const boxes = [menu, logo, ...[".brand", ".header-badge", ".top-action"]
              .map(selector => header.querySelector(selector))].filter(Boolean).map(element => element.getBoundingClientRect());
            return {
              count: boxes.length,
              logo: boxes[1].width,
              gap: boxes[1].left - boxes[0].right,
              titleGap: boxes[2].left - boxes[1].right,
              centered: boxes.every(box => Math.abs(box.top + box.height / 2 - (boxes[1].top + boxes[1].height / 2)) <= 1),
              fits: header.scrollWidth <= header.clientWidth &&
                boxes.every((box, index) => !index || box.left >= boxes[index - 1].right - 1),
            };
          }, previewVersion);
          assert.equal(layout.count, previewVersion ? 5 : 4);
          assert.ok(layout.logo >= 44 && layout.logo <= 48);
          assert.ok(layout.gap >= 10 && layout.titleGap >= 10, JSON.stringify(layout));
          assert.ok(layout.centered && layout.fits, JSON.stringify({ width, previewVersion, layout }));
        }
      }
      await panel.evaluate(node => {
        node.panel = { ...node._panel, config: { ...node._panel.config, version: "1.1.2" } };
      });
      await page.setViewportSize({ width: 390, height: 760 });
    };
    const checkCalendarSurfaces = async (highContrast = true) => {
      await act(page.locator("[data-tab='calendar']"));
      const sample = locator => locator.evaluateAll(nodes => nodes.map(node => {
        const style = getComputedStyle(node);
        return [style.backgroundColor, style.backgroundImage];
      }));
      const transparent = [["rgba(0, 0, 0, 0)", "none"]];
      const calendar = page.locator(".calendar-view");
      const cardBackground = await sample(calendar);
      for (const selector of [".top", ".tabs"]) {
        const surface = page.locator(selector);
        assert.deepEqual(await sample(surface), cardBackground);
        assert.equal(await surface.evaluate(node => {
          const style = getComputedStyle(node);
          return style.backdropFilter || style.webkitBackdropFilter;
        }), "blur(12px)");
      }
      const monthly = page.locator(".calendar-month-stats");
      assert.deepEqual(await monthly.evaluate(node => {
        const style = getComputedStyle(node);
        return [style.outlineStyle, style.borderTopStyle];
      }), ["none", "none"]);
      const cards = monthly.locator(".stat");
      assert.equal(await cards.count(), 5);
      const layout = await cards.evaluateAll(nodes => nodes.map(node => {
        const style = getComputedStyle(node);
        const box = node.getBoundingClientRect();
        return [style.borderRadius, style.padding, box.width, box.height];
      }));
      const bars = await sample(monthly.locator("[data-stat-color] .calendar-year-stat"));
      if (!mobile) assert.ok(bars.every(([color]) => color !== "rgba(0, 0, 0, 0)"));
      if (highContrast) {
        if (!mobile) assert.ok((await sample(cards)).every(([color]) => color !== "rgba(0, 0, 0, 0)"));
        assert.deepEqual(await sample(page.locator(".calendar-view .range-filter")), transparent);
        const counter = page.locator(".calendar-view .range-filter-count");
        assert.deepEqual(await sample(counter), transparent);
        const day = page.locator(".calendar-view [data-date]").first();
        const selection = page.locator(".calendar-view .selection-card");
        if (!await selection.count()) await act(day);
        await selection.waitFor();
        assert.deepEqual(await sample(selection), transparent);
        assert.deepEqual(await sample(counter), transparent);
        if (mobile) assert.deepEqual(await sample(page.locator(".mobile-range-count")), transparent);
      }
      await act(page.locator("[data-tab='config']"));
      return { layout, bars };
    };
    for (const [pageColor, cardTint, headerTint, navTint, accent] of [
      ["#ece8e2", "rgba(255, 210, 170, .16)", "rgba(165, 205, 250, .19)", "rgba(218, 180, 236, .22)", "#ad5b11"],
      ["#151519", "rgba(59, 104, 85, .18)", "rgba(49, 63, 117, .26)", "rgba(108, 72, 131, .2)", "#ff9800"],
    ]) {
      await page.evaluate(({ pageColor, cardTint, headerTint, navTint, accent }) => {
        const { panel } = window.fixture;
        panel.hass = { ...panel._hass, themes: { theme: "glass", darkMode: false, themes: { glass: {
          "primary-background-color": pageColor, "ha-card-background": cardTint,
          "app-header-background-color": headerTint, "secondary-background-color": navTint,
          "primary-color": accent,
        } } } };
      }, { pageColor, cardTint, headerTint, navTint, accent });
      const surfaces = () => Promise.all([".top", ".tabs", ".config-view", ".config-card"].map(selector =>
        page.locator(selector).evaluate(node => getComputedStyle(node).backgroundColor)));
      const changeMode = async contrast => {
        await act(mode(contrast));
        await page.waitForFunction(value => window.fixture.contrast === value, contrast);
      };
      const sampleLight = async () => {
        assert.equal(await page.locator(".top .brand-meta").isVisible(), !mobile);
        return page.locator("steuertage-panel").evaluate(async panel => {
        // Compare settled colors rather than an arbitrary frame of the button transition.
        const button = panel.shadowRoot.querySelector(".appearance-settings .appearance-options button[aria-pressed='true']");
        getComputedStyle(button).borderTopColor;
        await Promise.allSettled(button.getAnimations().map(animation => animation.finished));
        return [".top", ".top h1", ".tabs", ".tabs button.active", ".person-tab[aria-pressed='true']",
          ".config-view", ".config-view .eyebrow", ".config-card", ".config-card h3",
          ".appearance-settings", ".appearance-settings .appearance-options button[aria-pressed='true']", ".app-disclaimer",
          "[data-config-info-dialog]"].map(selector => {
          const node = panel.shadowRoot.querySelector(selector);
          if (!node) return null;
          const style = getComputedStyle(node);
          return [style.color, style.backgroundColor, style.backgroundImage, style.borderTopColor];
        });
      });
      };
      await checkMobileHeader();
      const lightBaseline = { high: await sampleLight() };
      const high = await surfaces();
      assert.equal(high[0], high[2]);
      assert.equal(high[1], high[2]);
      assert.notEqual(high[2], high[3]);
      for (const [control, layer] of [[".top h1", ".top"], [".tabs button:not(.active)", ".tabs"], [".config-card h3", ".config-card"]]) {
        const ratio = await assertReadable(page.locator(control).first(), layer);
        assert.ok(ratio >= 4.5, `${control} on ${pageColor}: ${ratio}`);
      }
      await changeMode("standard");
      const standard = await surfaces();
      await checkMobileHeader();
      lightBaseline.standard = await sampleLight();
      const standardCalendar = await checkCalendarSurfaces(false);
      await changeMode("enhanced");
      assert.deepEqual(await surfaces(), standard);
      await checkMobileHeader();
      lightBaseline.enhanced = await sampleLight();
      assert.deepEqual(await checkCalendarSurfaces(false), standardCalendar);
      const key = [browser.browserType().name(), mobile, pageColor].join("/");
      // The contrast control itself is intentionally redesigned. Keep every other sample exact.
      for (const [level, colors] of Object.entries(lightBaseline)) {
        // Header ink and backgrounds follow the card. Keep their borders and all other samples exact.
        const unchanged = values => values.map((value, index) =>
          index === 10 ? null : [0, 2].includes(index) ? value[3] : value);
        assert.deepEqual(unchanged(colors), unchanged(lightSnapshots[key][level]), "Light mode changed: " + key);
        for (const selector of [".top", ".tabs"]) {
          const surface = await page.locator(selector).evaluate(node => {
            const style = getComputedStyle(node);
            return [style.backdropFilter || style.webkitBackdropFilter, style.backgroundImage];
          });
          assert.equal(surface[0], "blur(12px)");
          assert.equal(surface[1], "none");
        }
      }
      assert.notDeepEqual(high, standard);
      await changeMode("high");
      assert.deepEqual(await surfaces(), high);
      assert.deepEqual(await checkCalendarSurfaces(), standardCalendar);
    }
    await page.evaluate(themes => {
      const { panel } = window.fixture;
      panel.hass = { ...panel._hass, themes };
    }, originalTheme);
    const darkGlass = {
      "primary-background-color": "#18151b",
      "ha-card-background": "rgba(235, 221, 244, .12)",
      "secondary-background-color": "rgba(196, 160, 218, .1)",
      "app-header-background-color": "rgba(110, 142, 183, .16)",
      "primary-color": "#b35b14",
      "primary-text-color": "#ededf2",
      "secondary-text-color": "#777181",
    };
    await page.evaluate(glass => {
      const { panel } = window.fixture;
      panel.hass = { ...panel._hass, themes: { darkMode: true, theme: "glass", themes: { glass } } };
    }, darkGlass);
    const selectContrast = async value => {
      await act(mode(value));
      await page.waitForFunction(value => window.fixture.contrast === value, value);
    };
    const darkPalette = () => page.locator("steuertage-panel").evaluate(panel => {
      const styles = selector => getComputedStyle(panel.shadowRoot.querySelector(selector));
      return {
        heading: styles(".config-view .eyebrow").color,
        backgrounds: [".top", ".tabs", ".config-view", ".config-card"].map(selector => styles(selector).backgroundColor),
        border: styles(".config-view").borderTopColor,
      };
    });
    const rgbChannels = color => color.match(/[0-9.]+/g).map(Number);
    await selectContrast("standard");
    const standardGlass = await darkPalette();
    await checkCalendarSurfaces(false);
    await selectContrast("enhanced");
    const enhancedGlass = await darkPalette();
    await checkCalendarSurfaces(false);
    assert.deepEqual(enhancedGlass.backgrounds, standardGlass.backgrounds);
    assert.equal(enhancedGlass.border, standardGlass.border);
    const accent = rgbChannels(standardGlass.heading);
    assert.ok(rgbChannels(enhancedGlass.heading).every((channel, index) => channel >= accent[index]));
    assert.notEqual(enhancedGlass.heading, standardGlass.heading);
    await selectContrast("high");
    const highGlass = await darkPalette();
    await checkCalendarSurfaces();
    await act(page.locator("[data-tab='calendar']"));
    const monthSummary = page.locator(".mobile-month-summary");
    const monthDetails = page.locator(".calendar-month-stats");
    assert.equal(await monthSummary.isVisible(), mobile);
    assert.equal(await monthDetails.isVisible(), !mobile);
    const avatar = page.locator(".calendar-header-avatar");
    assert.equal((await avatar.boundingBox()).width, mobile ? 40 : 52);
    if (mobile) {
      const chevronCenter = () => monthSummary.evaluate(summary => {
        const row = summary.getBoundingClientRect();
        const arrow = summary.querySelector(".mobile-month-chevron").getBoundingClientRect();
        return Math.abs(arrow.top + arrow.height / 2 - row.top - row.height / 2);
      });
      assert.ok(await chevronCenter() < 1);
      const grid = page.locator(".calendar-view .grid");
      const day = grid.locator("[data-date]").first();
      const bounds = node => node.evaluate(element => {
        const { top, width, height } = element.getBoundingClientRect();
        return { top: top + element.getRootNode().host.scrollTop, width, height };
      });
      const collapsed = await bounds(grid);
      const daySize = (await bounds(day)).height;
      assert.match(await monthSummary.textContent(), /workdays?.*vacation days?/);
      await act(monthSummary);
      assert.equal(await monthSummary.getAttribute("aria-expanded"), "true");
      assert.equal(await monthDetails.isVisible(), true);
      assert.ok(await chevronCenter() < 1);
      const gain = (await bounds(grid)).top - collapsed.top;
      assert.ok(gain > 0, "The collapsed summary must bring the grid up");
      console.log("Mobile calendar collapse saves", Math.round(gain), "CSS px");
      assert.equal((await bounds(day)).height, daySize);
      await act(page.locator("[data-action='next']"));
      await refresh();
      assert.equal(await monthSummary.getAttribute("aria-expanded"), "true");
      const multi = page.locator("[data-action='mobile-multi-select']");
      const controls = await Promise.all([multi, page.locator("[data-action='undo']"),
        page.locator("[data-action='redo']")].map(bounds));
      assert.ok(controls.every(rect => rect.height >= 44 && rect.width >= 44 &&
        Math.abs(rect.top - controls[0].top) <= 1));
      await act(multi);
      assert.equal(await multi.getAttribute("aria-pressed"), "true");
      await act(multi);
      await act(monthSummary);
      assert.equal(await monthDetails.isVisible(), false);
    }
    await act(page.locator("[data-tab='config']"));
    const appearanceHelp = page.locator(".appearance-help");
    assert.match(await appearanceHelp.textContent(), /you can keep the Standard mode enabled/);
    for (const [language, phrase] of [["de", /kannst du den Standard-Modus beibehalten/], ["en", /you can keep the Standard mode enabled/]]) {
      await page.evaluate(language => {
        const { panel } = window.fixture;
        panel.hass = { ...panel._hass, locale: { language } };
      }, language);
      await act(page.locator("[data-tab='calendar']"));
      await act(page.locator("[data-tab='config']"));
      assert.match(await appearanceHelp.textContent(), phrase);
    }
    assert.ok(highGlass.backgrounds.every(color => {
      const channels = rgbChannels(color);
      return channels.length === 3 && Math.max(...channels) < 120;
    }));
    assert.notEqual(highGlass.backgrounds[2], highGlass.backgrounds[3]);
    assert.ok(await assertReadable(page.locator(".config-view .view-header .eyebrow"), "ha-card") >= 4.5);
    for (const [tab, opener, dialog] of [
      ["config", "[data-action='config-info']", "[data-config-info-dialog]"],
      ["config", "[data-edit-person]", "[data-person-settings-dialog]"],
      ["export", "[data-open-data-management]", "[data-data-management-dialog]"],
    ]) {
      await act(page.locator(`[data-tab="${tab}"]`));
      await act(page.locator(opener).first());
      const modal = page.locator(dialog);
      assert.ok(await assertReadable(modal.locator("[autofocus]"), "dialog") >= 4.5);
      await act(modal.locator(".dialog-close-header > .dialog-close-button"));
      await modal.waitFor({ state: "hidden" });
    }
    await act(page.locator("[data-tab='config']"));
    await page.evaluate(themes => {
      const { panel } = window.fixture;
      panel.hass = { ...panel._hass, themes };
    }, originalTheme);
    await page.evaluate(() => {
      const { panel } = window.fixture;
      const glass = {
        "primary-background-color": "#ffffff",
        "lovelace-background": "linear-gradient(rgb(20, 20, 20), rgb(20, 20, 20))",
        "ha-card-background": "rgba(0, 0, 0, .1)",
        "secondary-background-color": "transparent",
        "primary-color": "#ff9800",
      };
      panel.hass = { ...panel._hass, themes: { darkMode: true, theme: "glass", themes: { glass } } };
    });
    const glassInk = selector => page.locator(selector).evaluate(node => {
      const root = node.getRootNode();
      const colors = value => value.match(/[0-9.]+/g).map(Number);
      const gradient = getComputedStyle(root.host).backgroundImage;
      if (!gradient.includes("rgb(20, 20, 20)")) throw Error("Unexpected background: " + gradient);
      const [r, g, b, alpha] = colors(getComputedStyle(node.closest("ha-card")).backgroundColor);
      const background = [r, g, b].map(value => value * (alpha ?? 1) + 20 * (1 - (alpha ?? 1)));
      const color = colors(getComputedStyle(node).color);
      const luminance = rgb => rgb.slice(0, 3).map(value => value / 255)
        .map(n => n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4)
        .reduce((sum, n, i) => sum + n * [.2126, .7152, .0722][i], 0);
      const a = luminance(color), bkg = luminance(background);
      return { color, ratio: (Math.max(a, bkg) + .05) / (Math.min(a, bkg) + .05) };
    });
    await selectContrast("standard");
    const glassLabel = ".config-view .view-header .eyebrow";
    const standardInk = await glassInk(glassLabel);
    await selectContrast("enhanced");
    const enhancedInk = await glassInk(glassLabel);
    assert.ok(enhancedInk.ratio >= standardInk.ratio,
      "Enhanced darkened text over a dark glass gradient: " + JSON.stringify({ standardInk, enhancedInk }));
    assert.deepEqual(enhancedInk.color, standardInk.color, "Already readable orange must be preserved");
    await selectContrast("high");
    await page.evaluate(themes => {
      const { panel } = window.fixture;
      panel.hass = { ...panel._hass, themes };
    }, originalTheme);
    await page.evaluate(() => { window.fixture.failAppearance = true; });
    await act(mode("standard"));
    await page.getByText(/The preference could not be saved or loaded/).waitFor();
    assert.equal(await mode("high").getAttribute("aria-pressed"), "true");
    await page.evaluate(() => { window.fixture.failAppearance = false; });
    await act(mode("standard"));
    await page.waitForFunction(() => window.fixture.contrast === "standard");
    assert.deepEqual(await appearance(), ["", "transparent"]);
    const slider = page.locator(".appearance-settings .appearance-options");
    const sliderBox = await slider.boundingBox();
    assert.equal(await slider.locator("button").count(), 3);
    const segmentWidths = await slider.locator("button").evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().width));
    assert.ok(Math.max(...segmentWidths) - Math.min(...segmentWidths) < 1);
    assert.ok(sliderBox.width > 0);
    if (!mobile) {
      await mode("standard").scrollIntoViewIfNeeded();
      const start = await mode("standard").boundingBox();
      const end = await mode("high").boundingBox();
      await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
      await page.mouse.down();
      await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2, { steps: 6 });
      assert.equal(await slider.evaluate(node => node.hasAttribute("data-dragging")), true);
      assert.equal(await page.evaluate(() => window.fixture.contrast), "standard");
      await page.mouse.up();
      await page.waitForFunction(() => window.fixture.contrast === "high");
    } else {
      await act(mode("high"));
      await page.waitForFunction(() => window.fixture.contrast === "high");
    }
    await mode("high").press("ArrowLeft");
    await page.waitForFunction(() => window.fixture.contrast === "enhanced");
    assert.equal(await focused(mode("enhanced")), true);
    await act(mode("standard"));
    await page.waitForFunction(() => window.fixture.contrast === "standard");
    const logo = page.locator(".app-mark");
    assert.equal(await page.locator(".top .brand p").textContent(), "Your workdays for your tax return");
    const metadata = page.locator(".top .brand-meta");
    assert.equal(await metadata.isVisible(), !mobile);
    assert.equal(await metadata.locator("a").textContent(), "mongrelX15");
    assert.equal(await metadata.locator("a").getAttribute("href"), "https://github.com/mongrelX15");
    assert.equal(await metadata.locator(":scope > span").first().textContent(),
      await page.locator(".app-version-meta > span").first().textContent());
    assert.ok((await logo.boundingBox()).width >= (mobile ? 44 : 60));
    await act(page.locator("[data-action='config-info']"));
    const detectionInfo = page.locator("[data-config-info-dialog]");
    const website = detectionInfo.locator('a[href="https://mongrelx15.github.io/Steuertage/"]');
    const setup = page.locator('a[href="https://mongrelx15.github.io/Steuertage/setup.html"]');
    assert.equal(await website.isVisible(), true);
    assert.equal(await setup.isVisible(), true);
    for (const link of [website, setup]) {
      assert.equal(await link.getAttribute("target"), "_blank");
      assert.equal(await link.getAttribute("rel"), "noopener noreferrer");
    }
    assert.equal(await detectionInfo.locator(".explanation-card li").count(), 7);
    assert.match(await detectionInfo.locator(".explanation-card").textContent(), /Regular workdays.*Manual entry/);
    await act(detectionInfo.locator("[data-action='config-info-close']"));
    await detectionInfo.waitFor({ state: "hidden" });
    await page.evaluate(() => {
      const fixture = window.fixture;
      const { panel } = fixture;
      const hass = panel._hass;
      const source = hass.states["calendar.profile"];
      fixture.exportSubscriptions = [];
      const send = hass.connection.sendMessagePromise;
      hass.connection.sendMessagePromise = request => request.type === "steuertage/historical_office_sites"
        ? Promise.resolve({ sites: [], deletions: [] }) : send(request);
      panel._exportKey = "";
      hass.connection.subscribeMessage = async (receive, request) => {
        fixture.exportSubscriptions.push({ receive, person: request.entity_id });
        return () => {};
      };
      panel.hass = { ...hass, states: { ...hass.states, "calendar.second": {
        ...source, entity_id: "calendar.second",
        attributes: { ...source.attributes, worklog_person_entity: "person.second", worklog_person_name: "Second" },
      } } };
    });
    await act(page.locator("[data-tab='export']"));
    const exportPerson = id => page.locator(`[data-calendar="calendar.${id}"]`);
    const exportStats = page.locator(".export-stats");
    const exportValues = exportStats.locator("strong");
    const exportDownload = page.locator("[data-download='csv']");
    const exportSubscriptionCount = count => page.waitForFunction(count =>
      window.fixture.exportSubscriptions.length >= count, count);
    await exportSubscriptionCount(1);
    await page.evaluate(() => {
      const { panel, exportSubscriptions } = window.fixture;
      exportSubscriptions[0].receive({ events: [{ start: panel._exportFrom, summary: "Arbeitsstätte" }] });
    });
    const originalStats = await exportStats.elementHandle();
    assert.equal(await exportValues.first().textContent(), "1");
    const reportPosition = await exportStats.evaluate(node => node.getBoundingClientRect().top);
    await act(exportPerson("second"));
    await exportSubscriptionCount(2);
    assert.equal(await exportValues.first().textContent(), "1", "A pending person must not blank the visible report");
    assert.equal(await exportPerson("second").getAttribute("aria-busy"), "true");
    assert.equal(await exportStats.evaluate(node => node.getBoundingClientRect().top), reportPosition);
    assert.equal(await exportStats.evaluate(node => node.getAnimations({ subtree: true }).length), 0);
    assert.equal(await exportPerson("profile").getAttribute("aria-pressed"), "true");
    assert.equal(await exportDownload.isDisabled(), true);
    await act(exportPerson("profile"));
    await exportSubscriptionCount(3);
    await page.evaluate(() => {
      const { panel, exportSubscriptions } = window.fixture;
      const send = (index, summary) => exportSubscriptions[index].receive({
        events: [{ start: panel._exportFrom, summary }],
      });
      send(0, "Urlaub");
      send(1, "Urlaub");
    });
    assert.equal(await exportValues.first().textContent(), "1");
    assert.equal(await exportDownload.isDisabled(), true);
    assert.equal(await exportStats.evaluate((node, previous) => node === previous, originalStats), true);
    await page.evaluate(() => {
      const { panel, exportSubscriptions } = window.fixture;
      exportSubscriptions[2].receive({ events: [{ start: panel._exportFrom, summary: "Arbeitsstätte" }] });
    });
    assert.equal(await exportValues.first().textContent(), "1");
    assert.equal(await exportDownload.isEnabled(), true);
    await act(exportPerson("second"));
    await exportSubscriptionCount(4);
    await page.evaluate(() => {
      const { exportSubscriptions } = window.fixture;
      exportSubscriptions[3].receive({ events: [] });
    });
    await page.waitForFunction(() => window.fixture.panel._calendarEntityId === "calendar.second");
    assert.equal(await exportValues.first().textContent(), "0");
    assert.equal(await exportDownload.isEnabled(), true);
    const download = page.waitForEvent("download");
    await act(exportDownload);
    assert.match((await download).suggestedFilename(), /^steuertage-Second-/);
    await act(page.locator("[data-tab='config']"));
    const panel = page.locator("steuertage-panel");
    const bertaButton = page.locator("[data-action='berta']");
    const face = bertaButton.locator("[data-berta-face] svg");
    const speech = page.locator("[data-berta-speech]");
    assert.equal(await page.locator(".top img").count(), 1);
    const checkScrollPause = async () => {
      await page.waitForFunction(() => window.fixture.panel._berta.blinkTimer?.remaining > 0);
      await panel.evaluate(node => {
        window.fixture.scrollBerta = node._berta;
        node.shadowRoot.querySelector(".app-disclaimer").scrollIntoView({ block: "end" });
      });
      await page.waitForFunction(() => window.fixture.panel._berta.pausedAt !== null);
      const snapshot = () => panel.evaluate(node => {
        const { target, coords, angle, cycleTimer, blinkTimer, frame, gazeFrame } = node._berta;
        return { target, coords, angle, cycle: cycleTimer?.remaining, idle: blinkTimer?.remaining,
          suspended: cycleTimer?.id === null && blinkTimer?.id === null && frame === null && gazeFrame === null };
      });
      const paused = await snapshot();
      assert.notEqual(paused.target, "clock");
      assert.equal(paused.suspended, true);
      assert.ok(paused.cycle > 0 && paused.idle > 0);
      await page.clock.runFor(9500);
      assert.deepEqual(await snapshot(), paused);
      await bertaButton.scrollIntoViewIfNeeded();
      await page.waitForFunction(() => window.fixture.panel._berta.pausedAt === null);
      assert.equal(await face.count(), 1);
      const resumed = await panel.evaluate(node => ({
        same: node._berta === window.fixture.scrollBerta,
        cycle: node._berta.cycleTimer?.remaining,
        idle: node._berta.blinkTimer?.remaining,
      }));
      assert.deepEqual(resumed, { same: true, cycle: paused.cycle, idle: paused.idle });
    };
    if (mobile) {
      await bertaButton.scrollIntoViewIfNeeded();
      await page.clock.install();
      await page.evaluate(() => { Math.random = () => .5; });
      const reopen = () => panel.evaluate(node => {
        const parent = node.parentElement;
        const old = node._berta;
        node.remove();
        assertBertaStopped(old);
        parent.append(node);

        function assertBertaStopped(berta) {
          if (!berta.listeners.signal.aborted || berta.overlay.childElementCount ||
              [berta.cycleTimer, berta.blinkTimer, berta.lookTimer, berta.frame, berta.gazeFrame].some(id => id !== null)) {
            throw Error("Mobile Berta was not cleaned up on disconnect");
          }
        }
      });
      const layout = () => Promise.all([".top", ".tabs", ".app-mark", ".top-action"].map(selector =>
        page.locator(selector).boundingBox()));
      const expectSilent = async () => {
        assert.equal(await speech.textContent(), "");
        assert.equal(await speech.isVisible(), false);
        assert.equal(await panel.evaluate(node => node._berta.ambientSpeechTimer), null);
      };

      for (const [width, height, darkMode] of [[390, 844, false], [412, 915, true]]) {
        await page.setViewportSize({ width, height });
        await panel.evaluate((node, darkMode) => {
          node.hass = { ...node._hass, themes: { ...node._hass.themes, darkMode } };
        }, darkMode);
        await reopen();
        await page.waitForFunction(() => window.fixture.panel._berta?.visible);
        const before = await layout();
        assert.equal(await face.count(), 0);
        await page.clock.runFor(4500);
        assert.equal(await face.count(), 0);
        if (darkMode) {
          await bertaButton.tap();
          assert.equal(await face.count(), 1);
          assert.equal(await panel.evaluate(node => node._berta.target), "wink");
        } else {
          await page.clock.runFor(4400);
          assert.equal(await face.count(), 1);
          assert.ok(await panel.evaluate(node => node._berta.angle > 0));
        }
        await page.clock.runFor(2350);
        if (darkMode) {
          await panel.evaluate(node => node._berta.respond("office", "success", () => true));
          assert.equal(await panel.evaluate(node => node._berta.reaction?.key), "office");
        }
        await bertaButton.tap();
        assert.equal(await panel.evaluate(node => node._berta.target), "clock");
        assert.equal(await face.count(), 1, "The return morph uses the existing overlay");
        await panel.evaluate(node => node._berta.respond("error", "error", () => true));
        await page.clock.runFor(2300);
        assert.equal(await face.count(), 0, "A reaction must not interrupt the return to the logo");
        assert.equal(await panel.evaluate(node => node._berta.reaction), null);
        assert.deepEqual(await layout(), before);
        if (darkMode) {
          const targets = await bertaButton.evaluate(button => {
            const berta = button.getRootNode().host._berta;
            const targets = [];
            for (let tap = 0; tap < 4; tap++) {
              button.click();
              targets.push(berta.target === "clock");
            }
            return targets;
          });
          assert.deepEqual(targets, [false, true, false, true]);
          await bertaButton.tap();
          assert.notEqual(await panel.evaluate(node => node._berta.target), "clock");
        } else {
          await page.clock.runFor(5000);
          assert.equal(await face.count(), 0);
          await page.clock.runFor(1000);
          assert.equal(await face.count(), 1, "The normal automatic cycle resumes after holding the logo");
        }
        assert.equal(await face.count(), 1);
        assert.equal(await bertaButton.evaluate(node => getComputedStyle(node).outlineStyle), "none");
        await expectSilent();
        assert.deepEqual(await layout(), before);
      }

      // Finish the return from the logo and let the initial expression settle.
      await page.clock.runFor(2800);
      // Touch devices keep their autonomous gaze but ignore pointer tracking.
      await panel.dispatchEvent("pointermove", { pointerType: "mouse", clientX: 10, clientY: 400 });
      assert.equal(await panel.evaluate(node => node._berta.targetX), 0);
      await page.evaluate(() => { Math.random = () => .8; });
      const untilIdle = await panel.evaluate(node => node._berta.blinkTimer.deadline - performance.now());
      assert.ok(untilIdle > 0);
      await page.clock.runFor(Math.ceil(untilIdle) + 200);
      assert.ok(await panel.evaluate(node => Math.abs(node._berta.gazeX) > .05));
      await page.evaluate(() => { Math.random = () => .5; });
      await page.clock.runFor(1800);
      assert.equal(await panel.evaluate(node => node._berta.target), "smile");
      await checkScrollPause();
      await checkScrollPause();
      await page.clock.fastForward(245000);
      await page.clock.runFor(2300);
      assert.equal(await face.count(), 0);
      await page.clock.runFor(3200);
      assert.equal(await face.count(), 0);
      await page.clock.runFor(3400);
      assert.equal(await face.count(), 1);
      await expectSilent();

      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.waitForFunction(() => window.fixture.panel._berta.motion.matches);
      await page.clock.runFor(80);
      await bertaButton.tap();
      assert.equal(await face.count(), 0);
      await expectSilent();
      await page.clock.runFor(13000);
      assert.equal(await face.count(), 0);
      await reopen();
      assert.equal(await face.count(), 0);
      return;
    }
    const setPreviewVersion = previewVersion => panel.evaluate((node, previewVersion) => {
      node.panel = { ...node._panel, config: { ...node._panel.config, version: previewVersion ? "1.1.2-beta.1" : "1.1.2" } };
    }, previewVersion);
    await setPreviewVersion(true);
    assert.equal(await page.locator(".top .header-badge").textContent(), "BETA");
    await bertaButton.scrollIntoViewIfNeeded();
    for (const width of [651, 820, 1120]) {
      await page.setViewportSize({ width, height: 900 });
      const boxes = await panel.evaluate(node => {
        const box = selector => node.shadowRoot.querySelector(selector).getBoundingClientRect().toJSON();
        return [".top", ".brand h1", ".brand p", ".top-action", ".header-badge", ".berta-speech-slot", ".app-mark"].map(box);
      });
      const [header, title, subtitle, info, badge, speechSlot, mark] = boxes;
      const center = box => box.y + box.height / 2;
      assert.ok(title.right <= info.left && info.left - title.right <= 16 &&
        info.right <= badge.left && badge.right <= speechSlot.left &&
        speechSlot.right <= mark.left && header.right - mark.right <= 20, JSON.stringify(boxes));
      assert.ok(Math.abs(center(title) - center(info)) < 1 && Math.abs(center(title) - center(badge)) < 1,
        JSON.stringify(boxes));
      assert.ok(subtitle.top >= title.bottom);
      assert.ok(mark.width >= 60);
    }

    const infoButton = page.locator("[data-action='config-info']");
    for (const darkMode of [false, true]) {
      await panel.evaluate((node, darkMode) => {
        node.hass = { ...node._hass, themes: { ...node._hass.themes, darkMode } };
      }, darkMode);
      await bertaButton.evaluate(node => node.blur());
      await bertaButton.hover();
      const visual = await bertaButton.evaluate(node => {
        const style = getComputedStyle(node);
        return [style.outlineStyle, style.borderTopWidth, style.backgroundColor, style.boxShadow];
      });
      assert.deepEqual(visual, ["none", "0px", "rgba(0, 0, 0, 0)", "none"]);
      await infoButton.hover();
      assert.equal(await infoButton.evaluate(node => getComputedStyle(node).outlineStyle), "solid");
      await infoButton.focus();
      await page.keyboard.press("Tab");
      assert.equal(await bertaButton.evaluate(node => node.matches(":focus-visible")), true);
      assert.deepEqual(await bertaButton.evaluate(node => {
        const style = getComputedStyle(node);
        return [style.outlineStyle, style.outlineWidth, style.outlineOffset];
      }), ["solid", "2px", "-2px"]);
    }
    await panel.evaluate((node, themes) => { node.hass = { ...node._hass, themes }; }, originalTheme);
    await infoButton.click();
    assert.equal(await page.locator("[data-config-info-dialog]").isVisible(), true);
    await page.keyboard.press("Escape");
    await page.locator("[data-config-info-dialog]").waitFor({ state: "hidden" });
    await setPreviewVersion(false);

    await page.clock.install();
    // Reinitialize Berta with the virtual clock so the idle schedule is deterministic.
    await page.setViewportSize({ width: 600, height: 900 });
    await page.waitForFunction(() => window.fixture.panel._berta?.mobile);
    await page.evaluate(() => { Math.random = () => .5; });
    await page.setViewportSize({ width: 1120, height: 900 });
    await page.waitForFunction(() => {
      const berta = window.fixture.panel._berta;
      return berta?.visible && !berta.mobile && berta.pausedAt === null && berta.cycleTimer?.id != null;
    });
    const before = await Promise.all([".top", ".tabs", ".app-mark", ".top-action"].map(selector =>
      page.locator(selector).boundingBox()));
    const restingLogo = await logo.locator("img").elementHandle();

    await page.clock.runFor(2900);
    assert.equal(await face.count(), 0);
    await page.clock.runFor(3100);
    assert.equal(await face.count(), 1);
    assert.ok(await panel.evaluate(node => node._berta.angle > 0), "Automatic morph should be in progress");
    await page.evaluate(() => { Math.random = () => .8; });
    await page.clock.runFor(6100);
    assert.ok(await panel.evaluate(node => Math.abs(node._berta.gazeX) > .05), "Berta looks around without pointer input");
    await page.evaluate(() => { Math.random = () => .5; });
    await page.clock.runFor(13800);
    assert.equal(await face.count(), 1);
    const automaticLine = await speech.textContent();
    assert.ok(automaticLine.length > 10, "A phrase appears without clicking");
    assert.ok(await panel.evaluate(node => !["surprise", "pondering", "sad"].includes(node._berta.target)));
    assert.ok(await panel.evaluate(node => {
      const random = Math.random;
      try {
        return Array.from({ length: 20 }, (_, i) => {
          Math.random = () => i / 20;
          return node._berta.chooseExpression();
        }).every(mood => !["surprise", "pondering", "sad"].includes(mood));
      } finally {
        Math.random = random;
      }
    }));
    await bertaButton.click();
    assert.equal(await face.count(), 1);
    const firstLine = await speech.textContent();
    await page.clock.runFor(2600);
    const fullLine = await speech.textContent();
    assert.ok(fullLine.length > firstLine.length);
    assert.notEqual(fullLine, automaticLine);
    assert.deepEqual(await Promise.all([".top", ".tabs", ".app-mark", ".top-action"].map(selector =>
      page.locator(selector).boundingBox())), before);
    const bubble = await speech.boundingBox();
    assert.ok(bubble.y >= before[0].y && bubble.y + bubble.height <= before[0].y + before[0].height);
    assert.ok(bubble.x + bubble.width <= before[2].x);

    await page.clock.runFor(600);
    assert.equal(await panel.evaluate(node => node._berta.target), "smile");
    const gaze = face.locator("[data-face] path").first();
    const mouthCurve = () => face.locator("[data-face] path").last().evaluate(node => {
      const [, y0, , y1, , y2] = node.getAttribute("d").match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi).map(Number);
      return y1 - (y0 + y2) / 2;
    });
    // Move over calendar content, far from the mascot, and allow gaze to settle.
    await panel.dispatchEvent("pointerleave");
    await page.clock.runFor(450);
    const neutral = await gaze.getAttribute("d");
    await page.mouse.move(20, 220);
    await page.clock.runFor(450);
    assert.notEqual(await gaze.getAttribute("d"), neutral);
    assert.ok(await mouthCurve() > 0, "Perspective preserves the smile");
    await panel.dispatchEvent("pointerleave");
    await page.clock.runFor(450);
    assert.equal(await gaze.getAttribute("d"), neutral);

    for (const tab of ["calendar", "export", "config"]) {
      await act(page.locator("[data-tab='" + tab + "']"));
      assert.equal(await face.count(), 1);
      assert.equal(await logo.locator("img").evaluate((node, previous) => node === previous, restingLogo), true);
    }
    await checkScrollPause();
    await checkScrollPause();
    await page.clock.runFor(13500);
    assert.equal(await face.count(), 1);
    // Keep fastForward from collapsing the next ambient line onto the return deadline.
    await panel.evaluate(node => node._berta.clearTimer("ambientSpeechTimer"));
    await page.clock.fastForward(245000);
    await page.clock.runFor(2300);
    assert.equal(await face.count(), 0);
    assert.equal(await speech.isVisible(), false);
    await page.clock.runFor(3200);
    assert.equal(await face.count(), 0);
    await page.clock.runFor(3400);
    assert.equal(await face.count(), 1);

    // A due automatic return waits for both typing and display to finish.
    await panel.evaluate(node => node._berta.say());
    assert.equal(await speech.textContent(), "", "The wake morph cannot speak");
    await page.clock.runFor(2300);
    await bertaButton.click();
    const typed = await speech.textContent();
    assert.ok(typed.length > 0);
    await panel.evaluate(node => {
      const berta = node._berta;
      berta.scheduleTimer("cycleTimer", () => berta.returnToLogo(), 80);
    });
    await page.clock.runFor(250);
    assert.ok((await speech.textContent()).length > typed.length);
    assert.notEqual(await panel.evaluate(node => node._berta.target), "clock");
    await page.clock.runFor(1900);
    const held = await speech.textContent();
    assert.ok(held.length > 10);
    await bertaButton.click();
    assert.equal(await speech.textContent(), held, "A click cannot replace the last line while return is due");
    await page.clock.runFor(1000);
    assert.equal(await speech.textContent(), held);
    await page.clock.runFor(2150);
    assert.equal(await speech.textContent(), "");
    assert.equal(await panel.evaluate(node => node._berta.target), "clock");
    await panel.evaluate(node => node._berta.say());
    assert.equal(await speech.textContent(), "", "The return morph cannot speak");
    await page.clock.runFor(2200);
    assert.equal(await face.count(), 0);
    assert.equal(await panel.evaluate(node => node._berta.ambientSpeechTimer), null);

    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.waitForFunction(() => window.fixture.panel._berta.motion.matches);
    await page.clock.runFor(80);
    await face.waitFor({ state: "detached" });
    await bertaButton.click();
    assert.equal(await face.count(), 0);
    assert.equal(await speech.textContent(), "");
    await page.clock.runFor(46000);
    assert.equal(await face.count(), 0);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.waitForFunction(() => !window.fixture.panel._berta.motion.matches);

    for (let iteration = 0; iteration < 2; iteration++) {
      await bertaButton.click();
      assert.equal(await face.count(), 1);
      assert.equal(await speech.textContent(), "", "Click during the wake morph waits for the face");
      if (iteration === 0) {
        await page.clock.runFor(2150);
        assert.ok((await speech.textContent()).length > 0);
      }
      await panel.evaluate(node => {
        const parent = node.parentElement;
        const old = node._berta;
        node.remove();
        if (node._berta !== null || !old.listeners.signal.aborted || old.frame !== null ||
            old.gazeFrame !== null || old.cycleTimer !== null || old.blinkTimer !== null ||
            old.speechTimer !== null || old.ambientSpeechTimer !== null || old.lookTimer !== null ||
            old.overlay.childElementCount || old.speech.textContent) {
          throw Error("Berta was not cleaned up on disconnect");
        }
        parent.append(node);
      });
      await page.waitForFunction(() => window.fixture.panel._berta?.visible);
      assert.equal(await face.count(), 0);
    }
  } finally {
    await page.close();
  }
}

async function testBertaActions(browser, mobile) {
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1120, height: 900 },
    hasTouch: mobile,
  });
  page.setDefaultTimeout(5000);
  try {
    await page.clock.install();
    await page.route("https://steuertage.test/**", route => route.fulfill(route.request().isNavigationRequest()
      ? { contentType: "text/html", body: "<meta name='viewport' content='width=device-width, initial-scale=1'>" }
      : { contentType: "text/javascript", body: js }));
    await page.goto("https://steuertage.test/");
    await page.evaluate(async () => {
      Math.random = () => .5;
      await import("/steuertage_panel.js");
      const panel = document.createElement("steuertage-panel");
      document.body.append(panel);
      window.bertaActions = panel;
      panel._loadEvents = async () => {};
      panel._loadExportEvents = async () => {
        panel._exportEvents = [];
        panel._render();
      };
      panel.hass = {
        locale: { language: "en" }, config: { time_zone: "UTC" }, user: { is_admin: false },
        states: { "calendar.profile": {
          entity_id: "calendar.profile", state: "on",
          attributes: { worklog_person_entity: "person.test", worklog_entry_id: "test", worklog_person_name: "Test" },
        } },
        callService: () => new Promise((resolve, reject) => { window.completeDay = { resolve, reject }; }),
      };
    });
    const panel = page.locator("steuertage-panel");
    const speech = panel.locator("[data-berta-speech]");
    const face = panel.locator("[data-berta-face] svg");
    const reaction = () => panel.evaluate(node => node._berta.reaction?.key);
    const saveDay = () => panel.locator("[data-type='home_office']").evaluate(button => button.click());
    await page.waitForFunction(() => window.bertaActions._berta?.visible &&
      window.bertaActions._berta.pausedAt === null);
    await panel.evaluate(node => {
      node._selectDate(node._isoDate(new Date()));
      node._render();
    });
    await saveDay();
    assert.equal(await reaction(), undefined, "A pending write must never claim success");
    await page.evaluate(() => window.completeDay.reject(new Error("save failed")));
    await page.waitForFunction(() => !window.bertaActions._busy);
    assert.equal(await reaction(), "error");
    assert.equal(await speech.textContent(), "", "The logo morph must complete before speaking");
    await page.clock.runFor(3250);
    if (mobile) {
      assert.equal(await speech.isVisible(), false);
      assert.equal(await speech.textContent(), "");
      assert.equal(await face.count(), 1);
    } else {
      assert.match(await speech.textContent(), /something went wrong|Take a look/);
    }
    await page.clock.runFor(4400);

    await panel.evaluate(node => {
      node.hass = { ...node._hass, locale: { language: "de" }, themes: { darkMode: true } };
      if (!node._berta.mobile) node._berta.say();
    });
    if (!mobile) assert.ok((await speech.textContent()).length, "An ambient line is active");
    await saveDay();
    await page.evaluate(() => window.completeDay.resolve());
    await page.waitForFunction(() => !window.bertaActions._busy);
    assert.equal(await reaction(), "home_office");
    assert.equal(await speech.textContent(), "", "The confirmed calendar change replaces the ambient line");
    await page.clock.runFor(550);
    if (mobile) {
      assert.equal(await panel.evaluate(node => node._berta.target), "content");
      assert.equal(await speech.isVisible(), false);
      assert.equal(await speech.textContent(), "");
    } else {
      assert.ok((await speech.textContent()).length);
      assert.equal(await speech.count(), 1);
      await page.clock.runFor(1200);
      const homePrefix = await speech.textContent();
      assert.ok(await panel.evaluate((node, prefix) => node._berta.linesFor("home_office", [
        ["Homeoffice ist notiert!", ""], ["Homeoffice notiert. Kurzer Arbeitsweg, kurzer Eintrag!", ""],
      ]).some(([line]) => line.startsWith(prefix)), homePrefix));
      const bubble = await speech.boundingBox();
      const logo = await panel.locator("[data-action='berta']").boundingBox();
      assert.ok(bubble.width > 0 && bubble.x >= 0 && bubble.x + bubble.width <= logo.x + 1);
    }
    await page.clock.runFor(5000);

    await panel.locator("[data-tab='export']").evaluate(button => button.click());
    await panel.evaluate(node => {
      node._exportLogo = async () => { throw new Error("export failed"); };
    });
    await panel.locator("[data-download='pdf']").evaluate(button => button.click());
    await page.waitForFunction(() => window.bertaActions._berta.reaction?.key === "error");
    assert.match(await panel.evaluate(node => node._message), /konnte nicht exportiert werden/);

    const download = page.waitForEvent("download");
    await panel.locator("[data-download='csv']").evaluate(button => button.click());
    assert.match((await download).suggestedFilename(), /\.csv$/);
    await page.waitForFunction(() => window.bertaActions._berta.reaction?.key === "csv");
    const first = await panel.evaluate(node => {
      const current = node._berta.reaction;
      node._bertaFeedbackForView()("csv");
      return node._berta.reaction === current;
    });
    assert.equal(first, true, "Rapid repeats are coalesced");
    await page.clock.runFor(2300);
    if (mobile) assert.equal(await speech.textContent(), "");
    else {
      const csvPrefix = await speech.textContent();
      assert.ok(csvPrefix && await panel.evaluate((node, prefix) => node._berta.linesFor("csv", [
        ["Deine CSV-Datei ist bereit!", ""], ["Alles in Reih und Spalte.", ""],
      ]).some(([line]) => line.startsWith(prefix)), csvPrefix));
    }

    await page.evaluate(() => {
      const current = window.bertaActions;
      const saved = new Map();
      window.bertaPreferences = saved;
      window.openBertaProfile = (user, language = "de") => {
        const previous = window.bertaActions;
        const next = document.createElement("steuertage-panel");
        next._tab = "config";
        next.panel = { config: { version: "test" } };
        next.hass = { ...current._hass, locale: { language }, user: { id: user, is_admin: false },
          connection: { sendMessagePromise: async request => {
            if (request.type !== "steuertage/appearance") throw Error(request.type);
            if (request.berta) saved.set(user, request.berta);
            return { contrast: "standard", berta: saved.get(user) };
          } },
        };
        previous.replaceWith(next);
        window.bertaActions = next;
      };
      window.openBertaProfile("account-alpha");
    });
    const group = panel.locator(".personalization");
    const picker = group.locator(".berta-settings");
    const preview = picker.locator(".berta-preview");
    const contrastSettings = group.locator(".appearance-settings");
    const personality = mode => picker.locator(`[data-berta-personality="${mode}"]`);
    const selectedPersonality = () => picker.locator("[aria-pressed='true']").getAttribute("data-berta-personality");
    const example = picker.locator("[data-berta-example]");
    await picker.waitFor({ state: "attached" });
    assert.equal(await picker.isVisible(), !mobile);
    assert.equal(await preview.isVisible(), !mobile);
    assert.equal(await contrastSettings.isVisible(), true);
    assert.equal(await group.locator("h3").textContent(), "Personalisierung");
    assert.equal(await contrastSettings.locator("h4").textContent(), "Kontrast & Lesbarkeit");
    assert.deepEqual(await group.evaluate(node => [...node.children].map(child => child.className)),
      ["section-heading", "export-period berta-settings", "export-period appearance-settings"]);
    assert.equal(await group.evaluate(node =>
      Boolean(node.parentElement.querySelector(".config-card").compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING)), true);
    await page.evaluate(() => window.openBertaProfile("account-alpha", "en"));
    await group.waitFor({ state: "visible" });
    assert.equal(await group.locator("h3").textContent(), "Personalization");
    assert.deepEqual(await picker.locator("button").allTextContents(), ["Berta off", "Matter-of-fact", "Cheeky (default)", "Sarcastic"]);
    assert.equal(await contrastSettings.locator("h4").textContent(), "Contrast & Readability");
    assert.match(await picker.locator(".berta-intro p").first().textContent(), /Steuertage mascot/);
    await page.evaluate(() => window.openBertaProfile("account-alpha"));
    await group.waitFor({ state: "visible" });
    assert.match(await picker.locator(".berta-intro p").first().textContent(), /Steuertage-Maskottchen/);
    assert.equal(await preview.locator("img").getAttribute("src"), await panel.locator(".app-mark img").getAttribute("src"));
    const previewFace = preview.locator("[data-face]");
    const previewState = () => panel.evaluate(node => {
      const current = node._bertaPreview;
      return current ? { target: current.target, animating: current.frame !== null } : null;
    });
    if (!mobile) {
      assert.deepEqual(await previewState(), { target: "happy", animating: false });
      assert.deepEqual(await previewFace.locator("path").evaluateAll(paths => paths.map(path => path.getAttribute("d"))),
        ["M99 123Q108 108 117 123", "M137 123Q146 108 155 123", "M105 144Q127 177 149 144"]);
      const [bounds, intro] = await Promise.all([preview.boundingBox(), picker.locator(".berta-intro").boundingBox()]);
      assert.equal(bounds.width, 72);
      assert.ok(Math.abs(bounds.x + bounds.width - intro.x - intro.width) <= 1);
      await page.setViewportSize({ width: 700, height: 900 });
      assert.equal(await preview.isVisible(), true);
      assert.equal(await group.evaluate(node => node.scrollWidth <= node.clientWidth), true);
      await page.setViewportSize({ width: 1120, height: 900 });
    } else {
      assert.equal(await previewState(), null);
      assert.equal(await previewFace.count(), 0);
      const heading = await group.locator(".section-heading").first().boundingBox();
      const contrast = await contrastSettings.boundingBox();
      assert.equal(Math.round(contrast.y - heading.y - heading.height), 6);
      assert.equal(await group.evaluate(node => node.scrollWidth <= node.clientWidth), true);
    }
    assert.deepEqual(await picker.locator("button").allTextContents(), ["Berta aus", "Sachlich", "Frech (Standard)", "Hämisch"]);
    assert.equal(await selectedPersonality(), "cheeky");
    const examples = {
      factual: "„Der Homeoffice-Tag wurde erfolgreich eingetragen.“",
      cheeky: "„Heute war der Arbeitsweg wieder besonders lang, was?“",
      wry: "„Vom Bett zum Schreibtisch. Hoffentlich hast du den Berufsverkehr überlebt!“",
      off: "Berta bleibt ausgeschaltet. Das Steuertage-Logo wird ohne Animationen angezeigt.",
    };
    assert.equal(await example.textContent(), examples.cheeky);
    await page.waitForFunction(() => window.bertaActions._berta?.visible);
    const logo = panel.locator(".app-mark");
    const logoBefore = await logo.boundingBox();
    if (mobile) {
      await page.evaluate(() => {
        window.bertaPreferences.set("account-alpha", "off");
        window.openBertaProfile("account-alpha");
      });
    } else {
      for (const darkMode of [false, true]) {
        for (const contrast of ["standard", "enhanced", "high"]) {
          const [bertaStyles, contrastStyles] = await panel.evaluate((node, { darkMode, contrast }) => {
            node._appearance.mode = contrast;
            node.hass = { ...node._hass, themes: { ...node._hass.themes, darkMode } };
            return [".berta-settings", ".appearance-settings"].map(selector => {
              const section = node.shadowRoot.querySelector(selector);
              return [".appearance-options", "button[aria-pressed='true']", ".section-heading p", ".appearance-options + p"].map(part => {
                const style = getComputedStyle(section.querySelector(part));
                return [style.backgroundColor, style.borderTopColor, style.fontSize, style.fontWeight, style.color];
              });
            });
          }, { darkMode, contrast });
          assert.deepEqual(bertaStyles, contrastStyles);
          assert.notEqual(await personality("off").evaluate(button => getComputedStyle(button).backgroundColor),
            await personality("factual").evaluate(button => getComputedStyle(button).backgroundColor));
        }
      }
      for (const [mode, pattern, first, final] of [
        ["factual", /Bürotag/, "smile", "smile"], ["wry", /doch noch|gibt es noch/, "pondering", "content"],
        ["cheeky", /Original/, "wink", "happy"],
      ]) {
        await personality(mode).click();
        assert.equal(await example.textContent(), examples[mode]);
        assert.equal(await picker.locator(".appearance-options").evaluate(node =>
          Number(getComputedStyle(node).getPropertyValue("--contrast-position"))), ["off", "factual", "cheeky", "wry"].indexOf(mode));
        assert.equal(await speech.textContent(), "");
        assert.deepEqual(await previewState(), { target: first, animating: true });
        await page.clock.runFor(950);
        assert.deepEqual(await previewState(), { target: final, animating: false });
        await page.waitForFunction(mode => window.bertaPreferences.get("account-alpha") === mode &&
          !window.bertaActions._appearance.bertaSaving, mode);
        const lines = await panel.evaluate(node =>
          node._berta.linesFor("office", [["Original", "Original"]]).map(line => line[0]));
        assert.ok(lines.length > (mode === "cheeky" ? 1 : 2));
        assert.ok(lines.some(line => pattern.test(line)));
      }
      await panel.evaluate(node => { window.bertaBeforeOff = node._berta; });
      await personality("cheeky").press("ArrowRight");
      assert.equal(await selectedPersonality(), "wry");
      assert.equal(await personality("wry").evaluate(button => button.getRootNode().activeElement === button), true);
      await personality("off").click();
      await page.waitForFunction(() => window.bertaPreferences.get("account-alpha") === "off" &&
        !window.bertaActions._appearance.bertaSaving);
      assert.equal(await page.evaluate(() => window.bertaBeforeOff.listeners.signal.aborted &&
        window.bertaBeforeOff.cycleTimer === null && window.bertaBeforeOff.ambientSpeechTimer === null), true);
    }
    await page.waitForFunction(() => window.bertaActions._appearance?.berta === "off");
    assert.equal(await example.textContent(), examples.off);
    assert.equal(await picker.locator(".appearance-options").evaluate(node =>
      Number(getComputedStyle(node).getPropertyValue("--contrast-position"))), 0);
    assert.equal(await preview.isVisible(), !mobile);
    const staticLogo = await logo.boundingBox();
    assert.deepEqual([staticLogo.width, staticLogo.height], [logoBefore.width, logoBefore.height]);
    assert.equal(await panel.locator("[data-action='berta']").isDisabled(), true);
    await page.clock.runFor(9500);
    assert.equal(await previewFace.count(), 0);
    assert.deepEqual(await previewState(), mobile ? null : { target: "clock", animating: false });
    assert.equal(await face.count(), 0);
    assert.equal(await panel.evaluate(node => node._berta === null && node._bertaViewport === null), true);
    await page.evaluate(() => window.openBertaProfile("account-beta"));
    await picker.waitFor({ state: "attached" });
    assert.equal(await selectedPersonality(), "cheeky");
    await page.evaluate(() => window.openBertaProfile("account-alpha"));
    await picker.waitFor({ state: "attached" });
    assert.equal(await selectedPersonality(), "off");
    if (mobile) {
      await page.evaluate(() => {
        window.bertaPreferences.set("account-alpha", "factual");
        window.openBertaProfile("account-alpha");
      });
    } else {
      await personality("factual").click();
      assert.deepEqual(await previewState(), { target: "smile", animating: true });
      await panel.evaluate(async node => {
        for (const mode of ["cheeky", "wry", "off", "factual"]) await node._setBertaPersonality(mode);
      });
      await page.clock.runFor(2600);
      assert.deepEqual(await previewState(), { target: "smile", animating: false });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.waitForFunction(() => window.bertaActions._bertaPreview?.motion.matches);
      await panel.evaluate(node => node._setBertaPersonality("wry"));
      assert.deepEqual(await previewState(), { target: "content", animating: false });
      await panel.evaluate(node => node._setBertaPersonality("off"));
      assert.deepEqual(await previewState(), { target: "clock", animating: false });
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.waitForFunction(() => window.bertaActions._bertaPreview?.motion.matches === false);
      await panel.evaluate(node => node._setBertaPersonality("factual"));
    }
    await logo.scrollIntoViewIfNeeded();
    await page.waitForFunction(() => window.bertaActions._berta?.visible &&
      window.bertaActions._berta.personality === "factual");
    await panel.evaluate(node => node._bertaFeedbackForView()("office"));
    await page.clock.runFor(2450);
    assert.equal(await face.count(), 1);
    if (mobile) assert.equal(await speech.textContent(), "");
    else assert.ok((await speech.textContent()).length);
    await panel.locator("[data-tab=calendar]").evaluate(button => button.click());
    assert.equal(await previewState(), null);
  } finally {
    await page.close();
  }
}

async function testCalendarProgress(browser, mobile) {
  const page = await browser.newPage({ viewport: { width: mobile ? 320 : 1120, height: 900 }, hasTouch: mobile });
  try {
    await page.route("https://steuertage.test/**", route => route.fulfill(route.request().isNavigationRequest()
      ? { contentType: "text/html", body: "<meta name='viewport' content='width=device-width, initial-scale=1'>" }
      : { contentType: "text/javascript", body: js }));
    await page.goto("https://steuertage.test/");
    await page.evaluate(async () => {
      await import("/steuertage_panel.js");
      const panel = document.createElement("steuertage-panel");
      document.body.append(panel);
      panel._loadEvents = () => {};
      panel._month = new Date(2026, 11, 1);
      panel._selectDate("2026-12-17");
      window.showProgress = ({ language, darkMode, state, selected = "2026-12-17", seconds = 900, threshold = 3600 }) => {
        const running = { valid: true, active: true, seconds, remaining: threshold - seconds };
        const progress = { date: "2026-12-17", threshold, home: running };
        const sites = [
          { id: "1", number: 1, name: "Test A", active: true },
          { id: "2", number: 2, name: "Test B", active: true },
        ];
        if (state === "office" || state === "both") {
          if (state === "office") delete progress.home;
          progress.office = { ...running, present: true, visited: 2,
            sites: { "1": { visited: true, seconds: 600 }, "2": { visited: true, seconds: 300 } } };
        }
        if (state === "complete") progress.home = { ...running, seconds: 3600, remaining: 0 };
        if (state === "unavailable") progress.home = { ...running, valid: false };
        if (state === "unreachable") progress.home = { ...running, active: false };
        if (state === "manual") progress.manual = true;
        if (state === "missing") delete progress.home;
        const id = "calendar.profile";
        const languageChanged = panel._hass?.locale.language !== language;
        panel.hass = {
          locale: { language }, themes: { darkMode }, config: { time_zone: "UTC" }, user: { is_admin: false },
          states: { [id]: { entity_id: id, state: "on", attributes: {
            worklog_person_entity: "person.test", worklog_entry_id: "test",
            worklog_regular_workdays: ["0", "1", "2", "3", "4"],
            worklog_holiday_country: "DE", worklog_office_sites: sites, worklog_detection_progress: progress,
          } } },
        };
        if (languageChanged || panel._selected !== selected) {
          if (selected) panel._selectDate(selected, false);
          else panel._clearDateSelection();
          panel._render();
        }
      };
    });
    const details = page.locator(".selection-card");
    const calendar = page.locator(".calendar-progress");
    const header = details.locator(".selection-card-header");
    const badge = header.locator(".work-progress-running");
    const display = (state, language = "de", selected, options) => page.evaluate(
      setup => window.showProgress(setup), { state, language, darkMode: mobile, selected, ...options });
    for (const [state, language, title, label] of [
      ["home", "de", "Homeoffice", "Erkennung läuft"],
      ["office", "en", "Workplace", "Detection in progress"],
    ]) {
      await display(state, language, null);
      const markers = await page.locator(".calendar-legend").evaluate(legend =>
        Array.from(legend.querySelector(".legend-markers").children, item => item.textContent));
      assert.deepEqual(markers, language === "de"
        ? ["15Kein regulärer Arbeitstag", "MMischtag", "FFeiertag", "✦Manuell geändert", label]
        : ["15Non-regular workday", "MMixed day", "FPublic holiday", "✦Manually edited", label]);
      await display(state, language);
      const heading = calendar.locator(".work-progress-heading");
      assert.match(await heading.locator("strong").textContent(), new RegExp("^" + title));
      const inline = heading.locator(".work-progress-running");
      assert.equal(await inline.textContent(), label);
      assert.equal(await inline.evaluate(node => getComputedStyle(node).whiteSpace), "nowrap");
      const bounds = await inline.boundingBox();
      const card = await calendar.boundingBox();
      assert.ok(bounds.x >= card.x && bounds.x + bounds.width <= card.x + card.width);
      assert.equal(await calendar.getByRole("progressbar").getAttribute("aria-valuenow"), "900");
      assert.equal(await badge.textContent(), label);
      assert.equal(await details.locator(".work-progress-running").count(), 1);
      assert.equal(await details.getByRole("progressbar").count(), 0);
      if (state === "office") assert.equal(await details.locator(".work-progress-sites").locator("li").count(), 2);
    }
    const viewports = mobile
      ? [[320, 680, "de"], [390, 844, "en"], [844, 390, "de"], [768, 1024, "en"]]
      : [[1440, 900, "de"], [720, 600, "en"], [640, 600, "de"]];
    for (const [width, height, language] of viewports) {
      await page.setViewportSize({ width, height });
      const reference = width === 1440;
      const seconds = reference ? 6300 : 4200;
      const threshold = reference ? 7200 : 10800;
      await display("home", language, undefined, { seconds, threshold, darkMode: height > width });
      const desktop = calendar.locator(".work-progress-wait-desktop");
      const compact = calendar.locator(".work-progress-wait-mobile");
      const useCompact = await page.evaluate(() => matchMedia(
        "(max-width: 650px), (hover: none) and (pointer: coarse)"
      ).matches);
      assert.equal(await desktop.isVisible(), !useCompact);
      assert.equal(await compact.isVisible(), useCompact);
      assert.equal(await desktop.textContent(), reference ? "Noch 15 Min. warten"
        : language === "de" ? "Noch 1 Std. 50 Min. warten" : "Wait another 1 h 50 min");
      assert.equal(await compact.textContent(), language === "de" ? "Bitte warten" : "Please wait");
      const layout = await calendar.evaluate((card, mobile) => {
        const inset = (node) => {
          const box = node.getBoundingClientRect();
          const outer = card.getBoundingClientRect();
          return [box.left - outer.left, outer.right - box.right];
        };
        const left = card.querySelector("strong");
        const status = card.querySelector(".work-progress-running");
        const time = card.querySelector(".work-progress-time");
        const wait = card.querySelector(mobile ? ".work-progress-wait-mobile" : ".work-progress-wait-desktop");
        const bar = card.querySelector(".work-progress-bar");
        const midY = (node) => node.getBoundingClientRect().top + node.getBoundingClientRect().height / 2;
        const textInset = (container, node) => {
          const text = document.createRange();
          text.selectNodeContents(node);
          return container.getBoundingClientRect().right - text.getBoundingClientRect().right;
        };
        const detail = card.getRootNode().querySelector(".selection-card");
        return {
          waitInset: textInset(card, wait),
          statusInsets: [textInset(card, status.firstElementChild),
            textInset(detail, detail.querySelector(".work-progress-running > span"))],
          edges: [inset(left)[0], inset(status)[1], inset(time)[0], inset(wait)[1], ...inset(bar)],
          offsets: [midY(left) - midY(status), midY(time) - midY(wait)],
          ordered: status.getBoundingClientRect().bottom < time.getBoundingClientRect().top &&
            time.getBoundingClientRect().bottom < bar.getBoundingClientRect().top,
          fits: card.scrollWidth <= card.clientWidth,
        };
      }, useCompact);
      assert.ok(layout.edges.every(edge => edge >= 12 && Math.abs(edge - layout.edges[0]) < 1), JSON.stringify(layout));
      assert.ok(layout.offsets.every(offset => Math.abs(offset) < 1) && layout.ordered && layout.fits,
        JSON.stringify({ width, height, ...layout }));
      assert.ok(layout.waitInset >= 12 && layout.statusInsets.every(inset => Math.abs(inset - layout.waitInset) < 1),
        JSON.stringify({ width, height, ...layout }));
      assert.ok(await header.evaluate(node => {
        const card = node.closest(".selection-card").getBoundingClientRect();
        const title = node.querySelector("h3").getBoundingClientRect();
        const status = node.querySelector(".work-progress-running").getBoundingClientRect();
        return title.left - card.left >= 8 && card.right - status.right >= 8;
      }));
      assert.equal(await calendar.getByRole("progressbar").getAttribute("aria-valuenow"), String(seconds));
    }
    await display("home", "de", undefined, { seconds: 900, threshold: 3600 });
    assert.equal(await calendar.locator(".work-progress-wait-desktop").textContent(), "Noch 45 Min. warten");
    const animation = () => badge.evaluate(node => getComputedStyle(node, "::before").animationName);
    assert.equal(await animation(), "reachability-pulse");
    assert.equal(await badge.evaluate(node => getComputedStyle(node).animationName), "none");
    await page.emulateMedia({ reducedMotion: "reduce" });
    assert.equal(await animation(), "none");
    await display("both");
    assert.equal(await calendar.getByRole("progressbar").count(), 2);
    assert.equal(await calendar.locator("[data-progress-date]").count(), 1);
    assert.equal(await details.locator(".work-progress-running").count(), 1);
    assert.equal(await details.getByRole("progressbar").count(), 0);
    await display("home");
    assert.equal(await badge.textContent(), "Erkennung läuft");
    for (const state of ["complete", "unavailable", "unreachable", "manual", "missing"]) {
      await display(state);
      assert.equal(await page.locator(".work-progress-running").count(), 0, state);
      assert.equal(await calendar.locator(".work-progress-wait").count(), 0, state);
    }
    await display("home", "de", "2026-12-16");
    assert.equal(await badge.count(), 0);
    const progressButton = calendar.locator("[data-progress-date]");
    await (mobile ? progressButton.tap() : progressButton.click());
    assert.equal(await badge.textContent(), "Erkennung läuft");
  } finally {
    await page.close();
  }
}

function testBertaRotation() {
  const { nextBertaLine, HeaderBerta, BERTA_REACTIONS } = vm.runInNewContext(
    js.replace("import.meta.url", '"https://steuertage.test/steuertage_panel.js"') +
      "\n({ nextBertaLine, HeaderBerta, BERTA_REACTIONS });",
    { URL, HTMLElement: class {}, customElements: { get: () => true } },
  );
  const pool = [["A", "A-en"], ["B", "B-en"], ["C", "C-en"]];
  const rotation = { groups: new Map() };
  const pick = (lines, group = "factual:office") => nextBertaLine(rotation, group, lines, (de, en) => en);
  let previous;
  for (let cycle = 0; cycle < 5; cycle++) {
    const lines = pool.map(() => pick(pool));
    assert.deepEqual(lines.slice().sort(), ["A-en", "B-en", "C-en"]);
    assert.notEqual(lines[0], previous);
    previous = lines.at(-1);
  }
  assert.equal(pick([["D", "D-en"]]), "D-en");
  assert.equal(pick([["E", "E-en"]], "wry:office"), "E-en");
  assert.equal(pick(pool.slice(0, 1)), "A-en");
  const linesFor = (personality, event) =>
    HeaderBerta.prototype.linesFor.call({ personality }, event, BERTA_REACTIONS[event].slice(1));
  assert.ok(linesFor("wry", "office").some(([de]) => de.includes("entstaubt")));
  assert.ok(!linesFor("factual", "office").some(([de]) => de.includes("entstaubt")));
  assert.ok(linesFor("cheeky", "html").some(([de]) => de.includes("Frisch exportiert")));
  assert.ok(!linesFor("cheeky", "html").some(([de]) => de.includes("Druckerei")));
  for (const event of ["sick_leave", "error"]) {
    assert.equal(JSON.stringify(linesFor("factual", event)), JSON.stringify(linesFor("wry", event)));
  }
}

(async () => {
  testBertaRotation();
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch({ executablePath: engine === chromium ? process.env.CHROMIUM_PATH : undefined });
    try {
      for (const mobile of [false, true]) {
        await testEditor(browser, mobile);
        await testBertaActions(browser, mobile);
        await testDiagnosticsDialog(browser, mobile);
        await testCalendarProgress(browser, mobile);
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
