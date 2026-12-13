"""Regression checks for native calendar events and coordinator notifications."""
import asyncio
from datetime import date, datetime, timezone
from importlib import import_module
import sys
from types import ModuleType, SimpleNamespace

from test_backups import modules, make_person as make_backup_person


def make_person(module, entry_id):
    person = make_backup_person(module, entry_id)
    person.hass = SimpleNamespace(states={})
    person.data["date"] = person._date
    person.home_zone_entity = "zone.home"
    person.office_zone_entities = []
    person.homeoffice_device_entity = None
    person.legacy_signal_entity = None
    person.threshold_hours = 1
    person.threshold_minutes = 60
    person.regular_workdays = None
    person.work_calendar_entity = None
    return person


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
            self.hass = coordinator.hass
            self.available = True
            self.writes = 0

        def _handle_coordinator_update(self):
            self.writes += 1

    class CalendarEvent:
        def __init__(self, *, start, end, summary, description, uid=None):
            self.start, self.end = start, end
            self.summary, self.description = summary, description
            self.uid = uid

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


def test_calendar_ignores_live_diagnostics_and_detects_availability_changes(modules, monkeypatch):
    _, coordinator_module, _ = modules
    calendar = _calendar(monkeypatch)
    person = make_person(coordinator_module, "diagnostics")
    person.data["date"] = person._date
    person.threshold_seconds = 1800
    diagnostics = {"method": "icmp", "status": "reachable"}
    progress = {"seconds": 0}
    person.reachability_diagnostics = lambda: dict(diagnostics)
    person.detection_progress = lambda: dict(progress)
    person.homeoffice_diagnostics = lambda: {"timeline": {"now": progress["seconds"]}}
    entity = calendar.WorklogCalendar(person, SimpleNamespace(data={}, options={}, entry_id="diagnostics"))
    entity._handle_coordinator_update()
    for seconds in (60, 120, 180):
        progress["seconds"] = seconds
        diagnostics["status"] = "unreachable"
        entity._handle_coordinator_update()
    assert entity.writes == 1
    assert all(key not in entity.extra_state_attributes for key in (
        "worklog_computer_reachability", "worklog_homeoffice_diagnostics", "worklog_detection_progress",
    ))

    entity.available = False
    entity._handle_coordinator_update()
    entity._handle_coordinator_update()
    assert entity.writes == 2
    entity.available = True
    entity._handle_coordinator_update()
    assert entity.writes == 3


def test_event_order_and_identity_are_stable_across_years_and_profiles(modules, monkeypatch):
    _, coordinator_module, _ = modules
    calendar = _calendar(monkeypatch)
    start = datetime(2026, 12, 31, tzinfo=timezone.utc)
    end = datetime(2027, 1, 2, tzinfo=timezone.utc)

    def setup(entry_id):
        person = make_person(coordinator_module, entry_id)
        person._history.update({
            "2027-01-01": person._normalize_record({"day_type": "sick_leave"}),
            "2026-12-31": person._normalize_record({"day_type": "vacation"}),
        })
        entry = SimpleNamespace(data={}, options={}, entry_id=entry_id)
        return person, entry

    def events(person, entry):
        entity = calendar.WorklogCalendar(person, entry)
        return asyncio.run(entity.async_get_events(None, start, end))

    person, entry = setup("first")
    other, other_entry = setup("second")
    initial = events(person, entry)
    assert [event.start for event in initial] == [date(2026, 12, 31), date(2027, 1, 1)]
    assert [event.summary for event in initial] == ["Urlaub", "Krankheit"]
    assert {event.uid for event in initial}.isdisjoint(event.uid for event in events(other, other_entry))
    person._history = dict(reversed(list(person._history.items())))
    assert events(person, entry) == initial
    asyncio.run(person.async_set_day_override("2027-01-01", "vacation", changed_by="test"))
    edited = events(person, entry)
    assert [event.uid for event in edited] == [event.uid for event in initial]
    assert [event.summary for event in edited] == ["Urlaub", "Urlaub"]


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
