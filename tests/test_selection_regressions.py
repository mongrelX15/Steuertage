import json
from pathlib import Path
import re
import subprocess


ROOT = Path(__file__).parents[1]
COMPONENT = ROOT / "custom_components" / "steuertage"


def test_homeoffice_descriptions_have_plain_text_in_every_language():
    files = [COMPONENT / "strings.json", *sorted((COMPONENT / "translations").glob("*.json"))]
    assert len(files) >= 3
    for path in files:
        data = json.loads(path.read_text(encoding="utf-8"))
        descriptions = []

        def walk(value):
            if isinstance(value, dict):
                for key, item in value.items():
                    if key == "description" and isinstance(item, str) and (
                        "FRITZ!Box Tools" in item or "UniFi Network" in item
                    ):
                        descriptions.append(item)
                    walk(item)
            elif isinstance(value, list):
                for item in value:
                    walk(item)

        walk(data)
        assert descriptions, path
        for description in descriptions:
            assert "FRITZ!Box Tools" in description and "UniFi Network" in description, path
            assert "device_tracker" in description, path
            assert not re.search(r"https?://|\[[^]]+\]\([^)]*\)|\x60|\{(?:fritz|unifi)_url\}", description), path


def test_mobile_and_desktop_multi_select_states():
    panel = COMPONENT / "www" / "steuertage_panel.js"
    script = r"""
const fs = require("fs");
const vm = require("vm");
const assert = require("assert/strict");
const source = fs.readFileSync(process.argv[1], "utf8");
const moduleUrl = "https://example.test/steuertage_frontend/0123456789abcdef/steuertage_panel.js?version=1.1.0";
const Panel = vm.runInNewContext(source.replace("import.meta.url", JSON.stringify(moduleUrl)) + "\nSteuertagePanel;", {
  URL, HTMLElement: class {}, customElements: { get() {}, define() {} }, Set,
}, { filename: process.argv[1] });
const panel = Object.create(Panel.prototype);
for (const summary of ["Arbeitsstätte", "Homeoffice-Tag", "Dienstreise", "Arbeitsstätte + Homeoffice"]) {
  const event = {summary, description: "Manuell geändert zu: " + summary + "."};
  assert.equal(panel._isManualWorkday(event), true);
  assert.equal(panel._isManualWorkday({...event, description: "Automatische Tageserkennung: " + summary}), false);
}
for (const summary of ["Kein Arbeitstag", "Urlaub", "Krankheit"]) {
  assert.equal(panel._isManualWorkday({summary, description: "Manuell geändert zu: " + summary + "."}), false);
}
assert.equal(panel._isManualWorkday(undefined), false);
assert.match(source, /markNonWorkday = outsideSchedule && !manualWorkday/);
assert.match(source, /showNonWorkdayLegend \|\|= markNonWorkday/);
const notice = {};
panel.shadowRoot = { querySelector: () => notice };
const apiCalendar = (version, state = "off") => ({
  state, attributes: { worklog_backend_version: version },
});
for (const [connected, calendars, hidden] of [
  [true, [apiCalendar("1.1.0")], true],
  [true, [apiCalendar("1.1.1")], false],
  [false, [apiCalendar("1.1.1")], true],
  [true, [apiCalendar("1.1.1", "unavailable")], true],
  [true, [apiCalendar(undefined)], true],
  [true, [apiCalendar("1.1.1"), apiCalendar("1.1.2")], true],
  [true, [apiCalendar("1.1.1"), apiCalendar("1.1.1")], false],
]) {
  panel._updateFrontendNotice({connected}, calendars);
  assert.equal(notice.hidden, hidden);
}
delete panel.shadowRoot;

assert.match(source, /weekday-filtered:not\(\.manual-non-workday\)/);
panel._month = new Date(2026, 11, 1);
panel._events = [
  { start: "2025-12-31", summary: "Urlaub" },
  { start: "2026-01-01", summary: "Arbeitsstätte" },
  { start: "2026-01-01", summary: "Arbeitsstätte" },
  { start: "2026-12-01", summary: "Homeoffice" },
  { start: "2027-01-01", summary: "Dienstreise" },
];
assert.equal(panel._monthStats().workdays, 1);
assert.equal(panel._monthStats("2026-").workdays, 2);
assert.equal(panel._monthStats("2026-").office, 1);
assert.equal(panel._monthStats("2026-").vacation, 0);
assert.equal(panel._monthStats("2026-").businessTrips, 0);
const hover = source.match(/button:enabled[^\n]+:hover,\s*\.config-info-links a:hover\s*\{([^}]+)\}/);
assert.ok(hover, "shared button hover rule is intact");
assert.doesNotMatch(hover[1], /(?:display|gap|padding|font|transform|line-height|border:)/);
let calendar = { entity_id: "calendar.person_a", attributes: { worklog_regular_workdays: ["0","1","2","3","4"] } };
panel._calendarEntity = () => calendar;
panel._render = () => {};
panel._selectedDates = new Set();
assert.equal([...panel._rangeWeekdays()].join(), "1,2,3,4,5");
panel._setRangeWeekdays(new Set([0, 1]));
assert.equal([...panel._rangeWeekdays()].join(), "0,1");
assert.equal([...panel._regularWorkdays()].join(), "1,2,3,4,5");
panel._month = new Date(2026, 11, 1);
assert.equal([...panel._rangeWeekdays()].join(), "0,1");
calendar = { entity_id: "calendar.person_b", attributes: { worklog_regular_workdays: [] } };
assert.equal(panel._rangeWeekdays().size, 0);
calendar.attributes.worklog_regular_workdays = ["6"];
assert.equal([...panel._rangeWeekdays()].join(), "0");
calendar = { entity_id: "calendar.person_a", attributes: { worklog_regular_workdays: ["0","1","2","3","4"] } };
assert.equal([...panel._rangeWeekdays()].join(), "1,2,3,4,5");
const mobileLabel = {};
const mobileCount = {};
const elements = {
  ".mobile-range-count": mobileCount,
  "[data-action='multi-select']": { setAttribute(k, v) { this[k] = v; } },
  "[data-action='mobile-multi-select']": {
    setAttribute(k, v) { this[k] = v; },
    querySelector(selector) { return selector === ".mobile-multi-label" ? mobileLabel : null; },
  },
};
panel.shadowRoot = {
  querySelector(selector) { return elements[selector] || null; },
  querySelectorAll() { return []; },
};
for (const active of [false, true]) {
  panel._multiSelectMode = active;
  for (const count of [0, 1, 2, 3]) {
    panel._updateVisibleDateSelection(new Set(Array.from({ length: count }, (_, i) => String(i))));
    assert.equal(elements["[data-action='multi-select']"].textContent,
      active ? "Mehrfachauswahl beenden" : "Mehrfachauswahl aktivieren");
    assert.equal(mobileLabel.textContent,
      !active ? "Mehrfachauswahl" : count >= 2 ? "Mehrfachauswahl aufheben" : "Mehrfachauswahl aktiv");
    assert.equal(mobileCount.hidden, count === 0);
    assert.equal(mobileCount.textContent, " (" + count + ")");
    assert.equal(elements["[data-action='multi-select']"]["aria-pressed"], String(active));
    assert.equal(elements["[data-action='mobile-multi-select']"]["aria-pressed"], String(active));
  }
}
panel._multiSelectMode = true;
panel._updateVisibleDateSelection(new Set(["1", "2"]));
panel._updateVisibleDateSelection(new Set(["1"]));
assert.equal(mobileLabel.textContent, "Mehrfachauswahl aktiv");
const title = elements[".selection-card-header h3"] = {};
const status = elements[".selection-card-header .selection-status"] = {};
panel._filteredMultiDates = new Set();
panel._hass = { locale: { language: "de-DE" } };
panel._events = [];
const showSelection = (dates) => {
  panel._setDateSelection(new Set(dates), dates.at(-1));
  panel._updateVisibleDateSelection(panel._selectedDates);
  return title.textContent;
};
assert.equal(showSelection(["2026-12-07"]), "07.12.2026");
assert.equal(status.hidden, false);
assert.equal(showSelection(["2026-12-11", "2026-12-09", "2026-12-07", "2026-12-08", "2026-12-10"]),
  "07.12.2026 bis 11.12.2026");
assert.equal(status.hidden, true);
panel._selectDate("2026-12-09", true);
panel._updateVisibleDateSelection(panel._selectedDates);
assert.equal(title.textContent, "4 ausgewählte Tage");
panel._rangeWeekdays = () => new Set([1, 2, 3, 4, 5]);
panel._applyFilteredRange("2026-12-11", "2026-12-18");
panel._updateVisibleDateSelection(panel._selectedDates);
assert.equal(title.textContent, "6 ausgewählte Tage");
assert.equal(showSelection(["2026-12-31", "2027-01-01"]), "31.12.2026 bis 01.01.2027");
assert.equal(showSelection(["2026-12-31", "2027-01-02"]), "2 ausgewählte Tage");
assert.equal(showSelection(["2026-03-28", "2026-03-29", "2026-03-30"]), "28.03.2026 bis 30.03.2026");
panel._hass.locale.language = "en-GB";
assert.equal(showSelection(["2026-11-30", "2026-12-01"]), "30/11/2026 to 01/12/2026");
assert.equal(showSelection(["2026-11-30", "2026-12-02"]), "2 selected days");
assert.doesNotMatch(source, /class='selection-count'/);
assert.match(source, /this\._desktopMultiSelectLabel\(\) \+ "<\/button>"/);
assert.match(source, /this\._mobileMultiSelectLabel\(selectedDateCount\) \+ "<\/span>"/);
assert.match(source, /mobileSelectionCount \+ "<\/button>"/);
"""
    subprocess.run(["node", "-e", script, str(panel)], check=True)


def test_localized_reachability_duration_markup():
    panel = COMPONENT / "www" / "steuertage_panel.js"
    script = r"""
const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const source = fs.readFileSync(process.argv[1], "utf8");
const moduleUrl = "https://example.test/steuertage_frontend/0123456789abcdef/steuertage_panel.js";
const Panel = vm.runInNewContext(source.replace("import.meta.url", JSON.stringify(moduleUrl)) + "\nSteuertagePanel;", {
  URL, HTMLElement: class {}, customElements: { get() {}, define() {} },
}, { filename: process.argv[1] });
const panel = Object.create(Panel.prototype);
panel._hass = { locale: { language: "de-DE" }, states: {}, config: { time_zone: "UTC" } };
const diagnostic = {
  status: "reachable", method: "icmp", since: "2026-12-01T10:00:00Z",
  last_success: "2026-12-01T10:40:00Z",
};
const calendar = { attributes: { worklog_computer_reachability: diagnostic } };
const render = () => panel._computerReachabilityMarkup(calendar);
assert.doesNotMatch(render(), /reachability-timer/);

for (const [seconds, german, english] of [
  [null, "–", "–"],
  [0, "&lt; 1 Min.", "&lt; 1 min"],
  [59, "&lt; 1 Min.", "&lt; 1 min"],
  [60, "1 Min.", "1 min"],
  [2759, "45 Min.", "45 min"],
  [3599, "59 Min.", "59 min"],
  [3600, "1 Std.", "1 h"],
  [8100, "2 Std. 15 Min.", "2 h 15 min"],
  [86399, "23 Std. 59 Min.", "23 h 59 min"],
  [86400, "1 Tag", "1 day"],
  [86460, "1 Tag 1 Min.", "1 day 1 min"],
  [97200, "1 Tag 3 Std.", "1 day 3 h"],
  [172800, "2 Tage", "2 days"],
  [189300, "2 Tage 4 Std. 35 Min.", "2 days 4 h 35 min"],
  [604800, "7 Tage", "7 days"],
]) {
  diagnostic.duration_seconds = seconds;
  for (const [language, expected] of [["de-DE", german], ["en-GB", english]]) {
    panel._hass.locale.language = language;
    assert.equal(render().match(/reachability-timer'><span>.*?<\/span><strong>(.*?)<\/strong>/)?.[1],
      expected, language + " / " + seconds);
  }
}
panel._hass.locale.language = "de-DE";
diagnostic.duration_seconds = 2458;
diagnostic.duration_paused = true;
assert.match(render(), /Zuletzt bestätigte Dauer<\/span><strong>40 Min\.<\/strong>/);
assert.match(render(), /Erreichbar seit · .*10:00/);
assert.match(render(), /Letzte erfolgreiche Prüfung · .*10:40/);
"""
    subprocess.run(["node", "-e", script, str(panel)], check=True)
