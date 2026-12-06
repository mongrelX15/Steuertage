const assert = require("node:assert/strict");
const fs = require("node:fs");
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
        for (const development of [false, true]) {
          const layout = await panel.evaluate((node, development) => {
            node.panel = { ...node._panel, config: { ...node._panel.config, development } };
            const header = node.shadowRoot.querySelector(".top");
            const menu = header.querySelector("ha-menu-button").shadowRoot.querySelector("button");
            const logo = header.querySelector(".app-mark");
            if (innerWidth === 390 && development) {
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
          }, development);
          assert.equal(layout.count, development ? 5 : 4);
          assert.ok(layout.logo >= 44 && layout.logo <= 48);
          assert.ok(layout.gap >= 10 && layout.titleGap >= 10, JSON.stringify(layout));
          assert.ok(layout.centered && layout.fits, JSON.stringify({ width, development, layout }));
        }
      }
      await panel.evaluate(node => {
        node.panel = { ...node._panel, config: { ...node._panel.config, development: false } };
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
        const button = panel.shadowRoot.querySelector(".appearance-options button[aria-pressed='true']");
        getComputedStyle(button).borderTopColor;
        await Promise.allSettled(button.getAnimations().map(animation => animation.finished));
        return [".top", ".top h1", ".tabs", ".tabs button.active", ".person-tab[aria-pressed='true']",
          ".config-view", ".config-view .eyebrow", ".config-card", ".config-card h3",
          ".appearance-settings", ".appearance-options button[aria-pressed='true']", ".app-disclaimer",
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
      assert.equal(new Set(high).size, high.length);
      const channels = color => color.match(/[0-9.]+/g).map(Number);
      assert.ok(channels(high[0])[2] > channels(high[0])[0], "Header retains its blue tint");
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
        const outsideControl = values => values.filter((_, index) => index !== 10);
        assert.deepEqual(outsideControl(colors), outsideControl(lightSnapshots[key][level]), "Light mode changed: " + key);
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
    await selectContrast("enhanced");
    const enhancedGlass = await darkPalette();
    assert.deepEqual(enhancedGlass.backgrounds, standardGlass.backgrounds);
    assert.equal(enhancedGlass.border, standardGlass.border);
    const accent = rgbChannels(standardGlass.heading);
    assert.ok(rgbChannels(enhancedGlass.heading).every((channel, index) => channel >= accent[index]));
    assert.notEqual(enhancedGlass.heading, standardGlass.heading);
    await selectContrast("high");
    const highGlass = await darkPalette();
    await checkCalendarSurfaces();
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
    const slider = page.locator(".appearance-options");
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
    const originalStats = await exportStats.elementHandle();
    await act(exportPerson("second"));
    await exportSubscriptionCount(2);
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
    assert.equal(await exportValues.first().textContent(), "–");
    assert.equal(await exportDownload.isDisabled(), true);
    assert.equal(await exportStats.evaluate((node, previous) => node === previous, originalStats), true);
    await page.evaluate(() => {
      const { panel, exportSubscriptions } = window.fixture;
      exportSubscriptions[2].receive({ events: [{ start: panel._exportFrom, summary: "Arbeitsstätte" }] });
    });
    assert.equal(await exportValues.first().textContent(), "1");
    assert.equal(await exportDownload.isEnabled(), true);
    await act(page.locator("[data-tab='config']"));
    const berta = logo.locator("[data-berta-face] svg");
    const size = async () => logo.evaluate(node => [node.offsetWidth, node.offsetHeight]);
    const originalSize = await size();
    await page.clock.install();
    await act(logo);
    assert.equal(await berta.count(), 1);
    await page.clock.runFor(800);
    assert.match(await berta.locator("[data-face] path").first().getAttribute("d"), /^M108 118/);
    await act(logo);
    await act(page.locator("[data-tab='calendar']"));
    assert.equal(await berta.count(), 1);
    assert.deepEqual(await size(), originalSize);
    await page.clock.runFor(10000);
    assert.equal(await berta.count(), 0);
    assert.deepEqual(await size(), originalSize);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await act(logo);
    assert.match(await berta.locator("[data-face] path").first().getAttribute("d"), /^M108 118/);
    await page.clock.fastForward(10000);
    assert.equal(await berta.count(), 0);
    await act(logo);
    await page.evaluate(() => {
      const { panel } = window.fixture;
      const face = panel.shadowRoot.querySelector("[data-berta-face]");
      panel.remove();
      if (face.childElementCount) throw Error("Berta was not cleaned up on disconnect");
    });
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
