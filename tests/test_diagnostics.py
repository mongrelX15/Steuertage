"""Verify the diagnostic allowlist, source relationships and detection settings."""
import copy
from importlib import import_module
import json
import re
import sys

import pytest

from test_backups import modules
from test_detection import scenario


@pytest.fixture
def diagnostics(modules):
    name = "steuertage_backup_tests.diagnostics"
    yield import_module(name)
    sys.modules.pop(name, None)


def test_diagnostics_allowlist_and_shared_sources(scenario, diagnostics, monkeypatch):
    s = scenario
    private = {
        "name": "Private Testperson 873",
        "email": "private-873@example.invalid",
        "host": "secret-873.lan",
        "ip": "192.0.2.173",
        "mac": "02:37:41:58:67:83",
        "latitude": 51.123456789,
        "longitude": 8.987654321,
        "address": "Privatstraße 873",
        "token": "token_secret_873_abcdef",
        "url": "https://private-873.example.invalid",
        "timestamp": "2026-01-03T11:23:00+00:00",
    }
    person_id = "person.hidden_873"
    office = "zone.location_873"
    branch = "zone.branch_873"
    work = "binary_sensor.activity_873"
    laptop = "device_tracker.private_laptop_873"
    unknown = "device_tracker.unknown_873"
    missing = "device_tracker.missing_873"
    calendar = "calendar.private_873"
    s.set_state(person_id, "home", friendly_name=private["name"], nested=private)
    s.set_state(office, "0", friendly_name=private["address"], nested=private)
    s.set_state(branch, "unavailable", nested=private)
    s.set_state(laptop, "home", **private)
    s.set_state(unknown, "unknown", **private)
    s.set_state(work, "on", nested=private)
    first = s.person(
        "profile_secret_873", person_entity=person_id, office_zone=[office, branch],
        homeoffice_method="combined", homeoffice_signal=work, work_calendar=calendar,
        homeoffice_device=[laptop, work, unknown, missing],
        force_entity_reachability=[laptop, unknown], threshold_hours=0.5,
        regular_workdays=["0", "4", private["token"]],
    )
    second = s.person(
        "profile_secret_874", office_zone=office, homeoffice_method="signal", homeoffice_signal=work,
    )
    s.tick(first)
    s.tick(first, 60)
    s.tick(second)
    probe = first.computer_probes[missing]
    probe.active = True
    probe.issue = "address_missing"
    probe.address = private["ip"]
    first.computer_probes[work].issue = private["token"]
    first._history["2026-01-03"] = {"day_type": "vacation", "nested": private}
    first.data.update(
        exception=RuntimeError(private["url"]), manual_override="sick_leave",
        office_seconds={"nested": private}, homeoffice_reason=private["host"],
    )
    first._detection_inputs.update(malicious=private, work_status=private)
    original = copy.deepcopy((first._history, first._detection_inputs, first.office_zone_entities))
    store_snapshots = [copy.deepcopy(store.data) for store in s.stores.values()]

    def write_forbidden(*_args):
        pytest.fail("Diagnostics must not update detection or storage")

    monkeypatch.setattr(first, "_async_update_data", write_forbidden)
    monkeypatch.setattr(first, "_async_save", write_forbidden)
    report = diagnostics.build_diagnostics([first, second], "2026.12.2")
    encoded = json.dumps(report, allow_nan=False, ensure_ascii=False)
    for value in [*private.values(), person_id, office, branch, work, laptop, unknown, missing, calendar,
                  "profile_secret_873", "2026-01-03", "vacation", "sick_leave", "exception", "malicious"]:
        assert str(value) not in encoded
    assert (first._history, first._detection_inputs, first.office_zone_entities) == original
    assert [store.data for store in s.stores.values()] == store_snapshots

    assert set(report) == {"format_version", "system", "timing", "profiles", "sources"}
    assert report["format_version"] == 1
    assert report["system"] == {
        "steuertage_version": diagnostics.PANEL_VERSION, "home_assistant_version": "2026.12.2",
    }
    assert report["timing"] == {
        "detection_interval_seconds": 60, "icmp_interval_seconds": 55,
        "icmp_address_grace_seconds": 120, "icmp_unconfirmed_limit": 3,
    }
    profile, other = report["profiles"]
    assert set(profile) == {"id", "settings", "detection"}
    assert profile["id"] == "profile_1"
    settings = profile["settings"]
    assert set(settings) == {
        "person_entity", "office_zone", "work_calendar", "home_zone", "homeoffice_enabled",
        "homeoffice_method", "homeoffice_device", "force_entity_reachability",
        "homeoffice_signal", "work_signal", "regular_workdays", "threshold_hours",
    }
    assert settings["regular_workdays"] == ["0", "4"]
    assert settings["homeoffice_method"] == "combined"
    assert settings["office_zone"][0] == other["settings"]["office_zone"][0]
    assert settings["home_zone"] == other["settings"]["home_zone"]
    assert other["settings"]["homeoffice_method"] == "signal"
    status = settings["homeoffice_signal"]
    assert status == other["settings"]["homeoffice_signal"] == settings["homeoffice_device"][1]
    detection = profile["detection"]
    assert set(detection) == {
        "evaluated", "threshold_seconds", "automatic_day_type", "manual_override_active", "mixed_day",
        "reason", "inputs", "office", "homeoffice", "computers",
    }
    assert detection["evaluated"] is True and detection["manual_override_active"] is True
    assert detection["threshold_seconds"] == 1800
    assert detection["reason"] is None and detection["inputs"]["work_status"] is None
    assert detection["office"]["seconds"] is None
    assert set(detection["office"]) == {"seconds", "active", "valid"}
    assert set(detection["homeoffice"]) == {"seconds", "active", "valid", "reachability_seconds"}
    forced, fallback, unknown_source, active = detection["computers"]
    assert forced == {"entity": settings["homeoffice_device"][0], "method": "entity",
                      "uses_entity_fallback": False, "reachable": True, "issue": None}
    assert settings["force_entity_reachability"] == [forced["entity"], unknown_source["entity"]]
    assert fallback == {"entity": status, "method": "entity", "uses_entity_fallback": True,
                        "reachable": True, "issue": None}
    assert active == {"entity": settings["homeoffice_device"][-1], "method": "icmp",
                      "uses_entity_fallback": False, "reachable": None, "issue": "address_missing"}
    assert report["sources"][unknown_source["entity"]] == "unknown"
    assert report["sources"][active["entity"]] == "missing"
    assert report["sources"][settings["office_zone"][1]] == "unavailable"
    assert report["sources"][settings["work_calendar"]] == "missing"
    assert all(re.fullmatch(r"[a-z_]+\.diagnostic_[0-9]+", entity) for entity in report["sources"])
    reordered = diagnostics.build_diagnostics([second, first], "2026.12.2")
    assert reordered["profiles"][1]["settings"]["person_entity"] != settings["person_entity"]


@pytest.mark.parametrize("options,method,enabled", [
    ({"homeoffice_method": "reachability"}, "reachability", True),
    ({"homeoffice_method": "combined"}, "combined", True),
    ({"homeoffice_method": "signal"}, "signal", True),
    ({"work_signal": "input_boolean.legacy", "homeoffice_device": None}, "legacy", True),
    ({"homeoffice_enabled": False}, "reachability", False),
])
def test_detection_methods_and_unknown_version(scenario, diagnostics, options, method, enabled):
    coordinator = scenario.person("methods", **options)
    report = diagnostics.build_diagnostics([coordinator], "https://private.example.invalid")
    settings = report["profiles"][0]["settings"]
    assert settings["homeoffice_method"] == method
    assert settings["homeoffice_enabled"] is enabled
    assert report["system"]["home_assistant_version"] is None
    assert report["profiles"][0]["detection"]["evaluated"] is False
    if not enabled:
        assert settings["home_zone"] is None
        assert settings["homeoffice_device"] == []
    if method == "legacy":
        assert settings["work_signal"].startswith("input_boolean.diagnostic_")
