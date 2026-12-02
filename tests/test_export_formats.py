"""Verify report exports with realistic mixed, reviewed and multi-site days."""
import csv
from pathlib import Path
import subprocess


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
