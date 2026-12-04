"""Verify report exports with realistic mixed, reviewed and multi-site days."""
import csv
from pathlib import Path
import subprocess

from test_backups import modules


PANEL = Path(__file__).parents[1] / "custom_components/steuertage/www/steuertage_panel.js"


def test_export_site_counts_sections_and_csv_round_trip(tmp_path):
    script = r"""
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const [panelPath, output] = process.argv.slice(1);
const source = fs.readFileSync(panelPath, "utf8");
const ctx = { measureText: (s) => ({ width: s.length * 5 }) };
const moduleUrl = "https://example.test/steuertage_frontend/0123456789abcdef/steuertage_panel.js?version=1.1.0";
const Panel = vm.runInNewContext(source.replace("import.meta.url", JSON.stringify(moduleUrl)) + "\nSteuertagePanel;", {
  URL, HTMLElement: class {}, customElements: { get() {}, define() {} },
  document: { createElement: () => ({ getContext: () => ctx }) },
});
const panel = Object.create(Panel.prototype);
const sites = [{id:"a", number:1, name:'Nord; "Büro"', active:true},
  {id:"b", number:2, name:"Süd & Mitte", active:true}];
panel._calendarEntity = () => ({attributes:{worklog_office_sites:sites}, entity_id:"calendar.test"});
panel._exportFrom = "2026-01-01";
panel._exportTo = "2026-01-31";
panel._formatDate = (d) => d;
panel._panel = { config: { version: "fixture" } };
panel._exportRows = () => [
  {date:"2026-01-02", type:"office", label:"Arbeitsstätte", officeSiteIds:["a","a","b"], manual:true},
  {date:"2026-01-05", type:"home_office", label:"Homeoffice", officeSiteIds:["b"], mixed:true, review:true},
  {date:"2026-01-06", type:"tracking", label:"Erkennung läuft", officeSiteIds:[]},
];
const report = panel._exportReport();
assert.equal(report.total, 2);
assert.equal(JSON.stringify(report.siteTable.values), JSON.stringify([[1, sites[0].name, 1],[2, sites[1].name, 2]]));
assert.equal(report.days.values.length, 3);
const csv = panel._exportCsv(report);
const html = panel._exportHtml(report, null);
const pdf = panel._exportPdf(report, null);
assert.match(pdf, /^%PDF-1\.4/);
assert.match(pdf, /Arbeitsst\\344tten\\374bersicht/);
assert.match(pdf, /Erkennungsstatus/);
assert.match(pdf, /Weitere Kennzahlen/);
assert.match(html, /Nord; (?:&quot;|")Büro/);
assert.match(html, /Süd &amp; Mitte/);
assert.match(html, /@media screen and \(prefers-color-scheme:dark\)/);
assert.match(html, /@media print\{[^}]*\}body\{background:#fff\}/);
assert.doesNotMatch(html, /<script|https?:\/\//);
for (const [name, content] of [["report.csv",csv],["report.html",html],["report.pdf",pdf]]) {
  fs.writeFileSync(path.join(output, name), content);
}
sites[1].active = false;
const singleSite = panel._exportReport();
assert.equal(singleSite.showSiteTable, false);
assert.doesNotMatch(panel._exportHtml(singleSite, null), /Arbeitsstättenübersicht/);
assert.match(panel._exportCsv(singleSite), /Arbeitsstättenübersicht/);
"""
    subprocess.run(["node", "-e", script, str(PANEL), str(tmp_path)], check=True)
    with (tmp_path / "report.csv").open(encoding="utf-8-sig", newline="") as stream:
        rows = list(csv.reader(stream, delimiter=";"))
    headings = [
        rows.index([heading, "Tage"] if heading in {"Gesamtübersicht", "Erkennungsstatus"} else [heading])
        for heading in ("Gesamtübersicht", "Arbeitsstättenübersicht", "Erkennungsstatus", "Tagesprotokoll")
    ]
    assert headings == sorted(headings)
    assert all(rows[index - 1] == [] for index in headings)
    assert ["1", 'Nord; "Büro"', "1"] in rows
    assert ["2", "Süd & Mitte", "2"] in rows
    assert ["Bitte prüfen", "1"] in rows
    assert ["Erkennung läuft", "1"] in rows
    assert sum(row[:1] == ["Hinweis"] for row in rows) == 4


def test_manual_vacation_and_restored_mixed_day_across_reports(modules, monkeypatch):
    from datetime import date
    import json

    from test_calendar import _calendar

    event_for_day = _calendar(monkeypatch).WorklogCalendar._event_for_day
    record = {
        "automatic_day_type": "office", "mixed_day": True,
        "office_seconds": 7200, "homeoffice_seconds": 5400, "office_site_ids": ["one"],
    }
    events = []
    for day_type, manual in (("vacation", "vacation"), ("office", None)):
        event = event_for_day(date(2026, 11, 26), {**record, "day_type": day_type, "manual_override": manual})
        events.append({"start": event.start.isoformat(), "summary": event.summary, "description": event.description})
    script = r"""
const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const [panelPath, events] = process.argv.slice(1);
const source = fs.readFileSync(panelPath, "utf8");
const ctx = { measureText: (s) => ({ width: s.length * 5 }) };
let download;
class TestURL extends URL {
  static createObjectURL(blob) { download = blob; return "blob:test"; }
}
const Panel = vm.runInNewContext(source.replace("import.meta.url", JSON.stringify("https://example.test/steuertage_panel.js")) +
  "\nSteuertagePanel;", {
  URL: TestURL, Blob, setTimeout() {}, HTMLElement: class {}, customElements: { get() {}, define() {} },
  document: { createElement: () => ({ getContext: () => ctx, click() {} }) },
});
const panel = Object.create(Panel.prototype);
panel._calendarEntity = () => ({ attributes: {
  worklog_homeoffice_enabled: true,
  worklog_office_sites: [{ id: "one", number: 1, name: "Teststandort", active: true }],
}, entity_id: "calendar.test" });
panel._exportFrom = "2026-11-01";
panel._exportTo = "2026-11-30";
panel._exportLogo = async () => null;
panel._panel = { config: { version: "fixture" } };
(async () => {
  for (const [index, event] of JSON.parse(events).entries()) {
    panel._events = panel._exportEvents = [event];
    assert.equal(panel._monthStats("2026-11").mixed, index);
    assert.equal(panel._monthStats("2026").mixed, index);
    assert.equal(panel._exportRows()[0].mixed, Boolean(index));
    assert.equal(panel._exportRows()[0].officeSiteIds.length, index);
    for (const format of ["csv", "html", "pdf", "txt"]) {
      await panel._downloadExport(format);
      const content = await download.text();
      if (!index) assert.match(content, /Urlaub/);
      assert.equal(/\bMischtag\b/.test(content), Boolean(index), format);
    }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
"""
    subprocess.run(["node", "-e", script, str(PANEL), json.dumps(events)], check=True)
