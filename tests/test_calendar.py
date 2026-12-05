"""Regression checks for native calendar events and coordinator notifications."""
import asyncio
from datetime import date, datetime, timezone
from importlib import import_module
import sys
from types import ModuleType, SimpleNamespace

from test_backups import modules, make_person


def _calendar(monkeypatch):
    def stub(name, **attributes):
        module = ModuleType(name)
        module.__dict__.update(attributes)
        monkeypatch.setitem(sys.modules, name, module)

    class CoordinatorEntity:
        @classmethod
        def __class_getitem__(cls, _item):
            return cls

        def __init__(self, coordinator):
            self.coordinator = coordinator
            self.writes = 0

        def _handle_coordinator_update(self):
            self.writes += 1

    class CalendarEvent:
        def __init__(self, *, start, end, summary, description):
            self.start, self.end = start, end
            self.summary, self.description = summary, description

        def __eq__(self, other):
            return isinstance(other, CalendarEvent) and vars(self) == vars(other)

    stub("homeassistant.components", __path__=[])
    stub("homeassistant.components.calendar", CalendarEntity=type("CalendarEntity", (), {}),
         CalendarEvent=CalendarEvent)
    stub("homeassistant.helpers.entity_platform", AddEntitiesCallback=object)
    stub("homeassistant.helpers.update_coordinator", CoordinatorEntity=CoordinatorEntity,
         DataUpdateCoordinator=object)
    return import_module("steuertage_backup_tests.calendar")


def test_future_automatic_days_do_not_create_events(modules, monkeypatch):
    _, coordinator_module, clock = modules
    calendar = _calendar(monkeypatch)
    person = make_person(coordinator_module, "future")
    person.homeoffice_enabled = True
    person.threshold_seconds = 1800
    person.data["date"] = person._date
    future = date(2026, 11, 30)
    record = person._normalize_record({"day_type": "no_work", "automatic_day_type": "no_work"})
    person._history[future.isoformat()] = record
    entity = calendar.WorklogCalendar(person, SimpleNamespace(data={}, options={}, entry_id="future"))
    start = datetime(2026, 11, 29, tzinfo=timezone.utc)
    end = datetime(2026, 12, 2, tzinfo=timezone.utc)

    async def events():
        return await entity.async_get_events(None, start, end)

    assert asyncio.run(events()) == []
    asyncio.run(person.async_set_day_override(future.isoformat(), "no_work", changed_by="test", changed_by_name="Test"))
    assert [event.summary for event in asyncio.run(events())] == ["Kein Arbeitstag"]
    asyncio.run(person.async_set_day_override(future.isoformat(), "automatic", changed_by="test", changed_by_name="Test"))
    assert asyncio.run(events()) == []
    asyncio.run(person.async_set_day_override(future.isoformat(), "vacation", changed_by="test", changed_by_name="Test"))
    assert [event.summary for event in asyncio.run(events())] == ["Urlaub"]
    person._history[future.isoformat()] = person._normalize_record({
        "day_type": "office", "automatic_day_type": "office", "office_seconds": 7200,
    })
    assert [event.summary for event in asyncio.run(events())] == ["Arbeitsstätte"]
    assert calendar.WorklogCalendar._event_for_day(date(2026, 11, 26), record).summary == "Kein Arbeitstag"


def test_calendar_skips_minute_ticks_but_updates_on_real_changes(modules, monkeypatch):
    _, coordinator_module, _ = modules
    calendar = _calendar(monkeypatch)
    person = make_person(coordinator_module, "notify")
    person.homeoffice_enabled = True
    person.threshold_seconds = 1800
    person.data["date"] = person._date
    person._history[person._date] = person._normalize_record({
        "day_type": "no_work", "automatic_day_type": "no_work",
    })
    entity = calendar.WorklogCalendar(person, SimpleNamespace(data={}, options={}, entry_id="notify"))
    entity._handle_coordinator_update()
    assert entity.writes == 1
    person._last_update = datetime(2026, 11, 27, 8, 1, tzinfo=timezone.utc)
    person._history[person._date]["updated_at"] = person._last_update.isoformat()
    entity._handle_coordinator_update()
    assert entity.writes == 1
    asyncio.run(person.async_set_day_override(person._date, "office", changed_by="test", changed_by_name="Test"))
    entity._handle_coordinator_update()
    assert entity.writes == 2
    person._history["2026-11-26"] = person._normalize_record({"day_type": "vacation"})
    person.calendar_revision += 1  # The restore path bumps the revision.
    entity._handle_coordinator_update()
    assert entity.writes == 3


def test_calendar_publishes_diagnostics_without_republishing_events(modules, monkeypatch):
    _, coordinator_module, _ = modules
    calendar = _calendar(monkeypatch)
    person = make_person(coordinator_module, "diagnostics")
    person.data["date"] = person._date
    person.threshold_seconds = 1800
    diagnostics = {"method": "icmp", "address": "192.168.10.2", "status": "reachable"}
    person.reachability_diagnostics = lambda: dict(diagnostics)
    entity = calendar.WorklogCalendar(person, SimpleNamespace(data={}, options={}, entry_id="diagnostics"))
    state_updates = []
    entity.async_write_ha_state = lambda: state_updates.append(dict(diagnostics))
    entity._handle_coordinator_update()
    assert entity.writes == 1
    entity._handle_coordinator_update()
    assert not state_updates
    diagnostics.update(address="192.168.10.3", status="unreachable")
    entity._handle_coordinator_update()
    assert entity.writes == 1
    assert state_updates == [diagnostics]


def test_manual_types_only_expose_compatible_calendar_markers(modules, monkeypatch):
    _, coordinator_module, _ = modules
    calendar = _calendar(monkeypatch).WorklogCalendar
    for manual in coordinator_module.OVERRIDE_TYPES:
        record = {
            "day_type": manual, "manual_override": manual, "automatic_day_type": "office",
            "mixed_day": True, "office_seconds": 7200, "homeoffice_seconds": 5400,
            "office_site_ids": ["one", "two"],
        }
        event = calendar._event_for_day(date(2026, 11, 26), record)
        assert ("STEUERTAGE_MIXED:true" in event.description) == (manual == "office_and_home_office")
        assert ("STEUERTAGE_SITES:" in event.description) == (manual in {"office", "office_and_home_office"})


def test_historical_manual_record_without_automatic_result_returns_to_no_work(modules):
    _, coordinator_module, _ = modules
    person = make_person(coordinator_module, "legacy-manual")
    day = "2026-11-26"
    person._history[day] = person._normalize_record({
        "day_type": "office", "manual_override": "office", "office_site_ids": ["site_2"],
    })
    asyncio.run(person.async_set_day_override(day, "automatic", changed_by="test"))
    assert person._history[day]["day_type"] == "no_work"
    assert not person._history[day]["mixed_day"]
    assert person._history[day]["automatic_office_site_ids"] == []
