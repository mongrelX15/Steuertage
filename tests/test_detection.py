"""Integration regressions for per-person detection, review and restoration."""
import asyncio
import copy
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest

from test_backups import TestStore, modules


@pytest.fixture
def scenario(modules, monkeypatch):
    _, module, clock = modules
    now = datetime(2026, 11, 27, 23, 58, tzinfo=timezone.utc)
    clock.now = clock.utcnow = lambda: now
    registry = SimpleNamespace(async_get=lambda _: None, async_get_entity_id=lambda *_: None)
    monkeypatch.setattr(module, "entity_registry", SimpleNamespace(async_get=lambda _: registry))
    monkeypatch.setattr(module.WorklogCoordinator.__bases__[0], "__init__",
                        lambda self, hass, **_: setattr(self, "hass", hass))
    stores = {}

    class MemoryStore(TestStore):
        async def async_load(self):
            return copy.deepcopy(self.data)

    monkeypatch.setattr(module, "Store", lambda _hass, _version, key: stores.setdefault(key, MemoryStore()))
    states = {}
    hass = SimpleNamespace(states=states, data={})

    def set_state(entity, value, **attributes):
        states[entity] = SimpleNamespace(state=value, attributes=attributes, last_changed=now)

    for entity in ("zone.home", "zone.office", "zone.branch"):
        set_state(entity, "0")
    set_state("person.test", "home")
    set_state("device_tracker.computer", "home")
    set_state("binary_sensor.work", "on")

    def person(name, **options):
        entry = SimpleNamespace(entry_id=name, options=options, data={
            "person_entity": "person.test", "home_zone": "zone.home",
            "homeoffice_device": "device_tracker.computer", "homeoffice_signal": "binary_sensor.work",
            "office_zone": ["zone.office", "zone.branch"],
        })
        result = module.WorklogCoordinator(hass, entry)
        result.async_set_updated_data = lambda snapshot: setattr(result, "data", snapshot)
        asyncio.run(result.async_initialize())
        return result

    def tick(person, seconds=0):
        nonlocal now
        now += timedelta(seconds=seconds)
        person.data = asyncio.run(person._async_update_data())

    return SimpleNamespace(module=module, person=person, tick=tick, set_state=set_state, stores=stores)


@pytest.mark.parametrize("method,tracker,signal,person,active", [
    ("reachability", "home", "off", "home", True),
    ("reachability", "not_home", "on", "home", False),
    ("combined", "home", "on", "home", True),
    ("combined", "home", "unavailable", "home", False),
    ("combined", "home", "off", "home", False),
    ("combined", "unknown", "on", "home", False),
    ("signal", "not_home", "on", "home", True),
    ("signal", "home", "unknown", "home", False),
    ("signal", "home", "on", "not_home", False),
])
def test_detection_methods(scenario, method, tracker, signal, person, active):
    s = scenario
    coordinator = s.person("methods", homeoffice_method=method)
    coordinator.threshold_seconds = 30
    s.set_state("device_tracker.computer", tracker)
    s.set_state("binary_sensor.work", signal)
    s.set_state("person.test", person)
    s.tick(coordinator)
    assert coordinator.data["day_type"] == ("tracking" if active else "no_work")
    s.tick(coordinator, 29)
    assert coordinator.data["day_type"] == ("tracking" if active else "no_work")
    s.tick(coordinator, 1)
    assert coordinator.data["day_type"] == ("home_office" if active else "no_work")


@pytest.mark.parametrize("domain", ["binary_sensor", "input_boolean", "switch", "light"])
@pytest.mark.parametrize("state", ["on", "off", "unknown", "unavailable", None])
def test_work_status_only_counts_on_for_supported_domains(scenario, domain, state):
    entity_id = domain + ".work_status"
    person = scenario.person("work-status", homeoffice_method="signal", homeoffice_signal=entity_id)
    person.threshold_seconds = 30
    if state is not None:
        scenario.set_state(entity_id, state)
    scenario.tick(person)
    scenario.tick(person, 30)
    assert person.data["day_type"] == ("home_office" if state == "on" else "no_work")


def test_schedule_does_not_limit_manual_records_and_keeps_multiple_offices(scenario):
    s = scenario
    coordinator = s.person("weekdays", regular_workdays=["4"])
    coordinator.threshold_seconds = 30
    s.set_state("person.test", "office", in_zones=["zone.office", "zone.branch"])
    s.tick(coordinator)
    s.tick(coordinator, 30)
    assert coordinator.data["day_type"] == "office"
    assert coordinator.data["office_seconds"] == 30
    assert len(coordinator.data["office_site_ids"]) == 2
    s.tick(coordinator, 90)
    s.tick(coordinator, 30)
    assert coordinator.data["day_type"] == "no_work"
    asyncio.run(coordinator.async_set_day_override("2026-11-28", "office", changed_by="test"))
    assert coordinator.data["day_type"] == "office"
    assert coordinator._history["2026-11-27"]["day_type"] == "office"


def test_reachability_timer_crosses_days_and_only_shows_one_hint_per_phase(scenario):
    s = scenario
    person = s.person("timer")
    person.threshold_seconds = 30
    s.tick(person)
    start = person.reachability_diagnostics()["since"]
    assert start
    for _ in range(16 * 60):
        s.tick(person, 60)
    assert person.reachability_diagnostics()["duration_minutes"] == 16 * 60
    assert not person.reachability_diagnostics()["long_reachability"]
    seconds_at_limit = person.data["homeoffice_seconds"]
    s.tick(person, 60)
    assert person.data["homeoffice_seconds"] == seconds_at_limit + 60
    assert person.reachability_diagnostics()["long_reachability"]
    for _ in range(18 * 60 - 1):
        s.tick(person, 60)
        assert person.reachability_diagnostics()["since"] == start
        assert person.reachability_diagnostics()["long_reachability"]
    assert len(person._history) >= 3
    assert person.reachability_diagnostics()["duration_minutes"] == 34 * 60
    assert person.data["day_type"] == "home_office"
    assert person.entity_summary()["open_reviews"] == 0
    assert all(not day.get("reachability_review") for day in person._history.values())

    s.set_state("device_tracker.computer", "not_home")
    s.tick(person, 60)
    assert person.reachability_diagnostics()["duration_minutes"] is None
    assert not person.reachability_diagnostics()["long_reachability"]
    s.set_state("device_tracker.computer", "home")
    s.tick(person, 60)
    assert person.reachability_diagnostics()["since"] != start
    for _ in range(16 * 60 + 1):
        s.tick(person, 60)
    assert person.reachability_diagnostics()["long_reachability"]


def test_legacy_reachability_reviews_survive_backup_and_manual_confirmation(scenario):
    s = scenario
    person = s.person("hint")
    for day in ("2026-11-21", "2026-11-23", "2026-11-25"):
        person._history[day] = person._normalize_record({
            "day_type": "home_office", "reachability_incident": "incident", "reachability_review": True,
        })
    backup = person.history_backup()
    restored = s.person("restored", homeoffice_hint_dismissed=True)
    restored._stage_history_restore(backup["records"], strategy="replace")
    assert restored.entity_summary()["open_reviews"] == 3
    s.tick(restored)
    assert not restored.reachability_diagnostics()["long_reachability"]
    asyncio.run(restored.async_set_day_override("2026-11-23", "automatic", changed_by="test"))
    assert not restored._history["2026-11-23"].get("reachability_review")
    assert restored._history["2026-11-23"]["reachability_incident"] == "incident"
    assert restored.entity_summary()["open_reviews"] == 2


def test_source_selection_and_workday_defaults_migrate(scenario):
    from datetime import date
    from steuertage_backup_tests.logic import homeoffice_method, workday_enabled

    assert homeoffice_method({"homeoffice_device": "device_tracker.computer"}) == "reachability"
    assert homeoffice_method({"work_signal": "binary_sensor.work"}) == "legacy"
    assert homeoffice_method({"homeoffice_method": "signal"}) == "signal"
    saturday = date(2026, 11, 28)
    assert workday_enabled(saturday, None)
    assert not workday_enabled(saturday, [])
    assert not workday_enabled(saturday, ["0", "1", "2", "3", "4"])


def test_restored_options_control_detection_after_reload(scenario, modules, monkeypatch):
    import sys
    from test_homeoffice_setup_steps import _native_flows

    flows = _native_flows()
    flows["validate_panel_settings"] = dict
    flows["find_person_configuration_conflicts"] = lambda *args, **kwargs: set()
    monkeypatch.setitem(sys.modules, "steuertage_backup_tests.config_flow", SimpleNamespace(
        backup_person_settings=flows["backup_person_settings"],
    ))
    settings = {
        "person_entity": "person.test", "office_zone": ["zone.office", "zone.branch"],
        "home_zone": "zone.home", "homeoffice_enabled": True, "homeoffice_method": "combined",
        "homeoffice_device": "device_tracker.computer", "homeoffice_signal": "light.desk",
        "regular_workdays": ["4"], "threshold_hours": 0.5,
    }
    source = scenario.person("source", **settings)
    source.config_entry = SimpleNamespace(data=settings, options={})
    backups = modules[0]
    exported = asyncio.run(backups.async_full_backup([source], modules[2].utcnow()))
    payload = backups.backup_people(exported)[0]

    target = scenario.person("target")
    entry = SimpleNamespace(
        entry_id="target", domain="steuertage", data={"person_entity": "person.test"}, options={},
    )
    hass = SimpleNamespace(config_entries=SimpleNamespace(
        async_get_entry=lambda key: entry, async_entries=lambda domain: [entry],
    ))
    plan = flows["backup_restore_options"](hass, [(target, payload)])
    asyncio.run(backups.async_restore_histories([(target, payload)], "replace"))
    reloaded = scenario.person("target", **plan[0][1])
    assert reloaded.homeoffice_method == "combined"
    assert reloaded.homeoffice_signal == "light.desk"
    assert reloaded.threshold_seconds == 1800
    assert reloaded.regular_workdays == ["4"]
    assert reloaded.office_zone_entities == ["zone.office", "zone.branch"]
    scenario.set_state("light.desk", "off")
    scenario.tick(reloaded)
    assert reloaded.data["day_type"] == "no_work"
    scenario.set_state("light.desk", "on")
    scenario.tick(reloaded)
    assert reloaded.data["day_type"] == "tracking"
    scenario.tick(reloaded, 120)
    assert reloaded.data["day_type"] == "no_work"  # Saturday is excluded.


def test_native_calendar_suppresses_real_coordinator_ticks(scenario, monkeypatch):
    from test_calendar import _calendar

    coordinator = scenario.person("calendar-ticks")
    coordinator.threshold_seconds = 30
    entity = _calendar(monkeypatch).WorklogCalendar(
        coordinator, SimpleNamespace(data={}, options={}, entry_id=coordinator.entry_id),
    )
    diagnostics_writes = []
    entity.async_write_ha_state = lambda: diagnostics_writes.append(coordinator.reachability_diagnostics())
    scenario.tick(coordinator)
    entity._handle_coordinator_update()
    assert entity.writes == 1
    scenario.tick(coordinator, 10)
    entity._handle_coordinator_update()
    assert entity.writes == 1
    scenario.tick(coordinator, 20)
    entity._handle_coordinator_update()
    assert entity.writes == 2
    scenario.tick(coordinator, 60)
    entity._handle_coordinator_update()
    assert entity.writes == 2
    assert diagnostics_writes[-1]["duration_minutes"] == 1


@pytest.fixture
def icmp(scenario, monkeypatch):
    from importlib import import_module

    module = import_module("steuertage_backup_tests.reachability")
    calls = []
    results = {}
    elapsed = 0

    async def probe(address):
        calls.append(address)
        result = results[address]
        return result() if callable(result) else result

    def tick(person, seconds=0):
        nonlocal elapsed
        elapsed += seconds
        scenario.tick(person, seconds)

    adapter = module._async_probe
    monkeypatch.setattr(module, "monotonic", lambda: elapsed)
    monkeypatch.setattr(module, "_async_probe", probe)
    return SimpleNamespace(module=module, adapter=adapter, calls=calls, results=results, tick=tick)


@pytest.mark.parametrize("tracker,reply,active", [
    ("home", True, True),
    ("home", False, False),
    ("not_home", True, True),
    ("home", None, False),
])
def test_icmp_overrides_tracker_and_distinguishes_unavailable(scenario, icmp, tracker, reply, active):
    person = scenario.person("active")
    scenario.set_state("device_tracker.computer", tracker, ip="192.168.10.2")
    icmp.results["192.168.10.2"] = reply
    icmp.tick(person)
    assert person.data["homeoffice_active"] is active
    assert person.data["homeoffice_source_valid"] is (reply is not None)
    assert person.reachability_diagnostics()["issue"] == ("probe_unavailable" if reply is None else None)
    assert icmp.calls == ["192.168.10.2"]


def test_icmp_retries_a_changed_address_and_keeps_tracker_out_after_restart(scenario, icmp):
    person = scenario.person("active")
    icmp.tick(person, 180)  # Keep the following restart on the same calendar day.
    scenario.set_state("device_tracker.computer", "home", ip="192.168.10.2")

    def change_address():
        scenario.set_state("device_tracker.computer", "not_home", ip_address="192.168.10.3")
        return False

    icmp.results.update({"192.168.10.2": change_address, "192.168.10.3": True})
    icmp.tick(person)
    assert icmp.calls == ["192.168.10.2", "192.168.10.3"]
    diagnostics = person.reachability_diagnostics()
    assert (diagnostics["address"], diagnostics["method"], diagnostics["status"], diagnostics["issue"]) == (
        "192.168.10.3", "icmp", "reachable", None,
    )
    assert diagnostics["last_success"] == diagnostics["since"]
    icmp.tick(person, 30)
    assert person.data["homeoffice_seconds"] == 30
    scenario.set_state("device_tracker.computer", "unavailable")
    icmp.tick(person, 30)
    assert person.data["homeoffice_active"] is True
    icmp.tick(person, 120)
    assert person.reachability_diagnostics()["issue"] == "address_missing"
    assert person.data["homeoffice_active"] is False
    seconds = person.data["homeoffice_seconds"]
    assert seconds >= 30
    scenario.set_state("device_tracker.computer", "home", ip="invalid")
    restored = scenario.person("active")
    icmp.tick(restored)
    assert restored.data["homeoffice_seconds"] == seconds
    assert restored.data["homeoffice_active"] is False
    assert restored.reachability_diagnostics()["method"] == "icmp"
    scenario.set_state("device_tracker.computer", "home", ip="192.168.10.3")
    icmp.results["192.168.10.3"] = False
    for _ in range(3):
        icmp.tick(restored, 60)
    assert restored.reachability_diagnostics()["status"] == "unreachable"
    assert restored.reachability_diagnostics()["issue"] is None


def test_icmp_unconfirmed_and_explicit_entity_override(scenario, icmp):
    person = scenario.person("active")
    scenario.set_state("device_tracker.computer", "home", ip="192.168.10.2")
    icmp.results["192.168.10.2"] = False
    for _ in range(5):
        icmp.tick(person, 1)
    assert icmp.calls == ["192.168.10.2"]
    assert person.reachability_diagnostics()["issue"] is None
    for _ in range(2):
        icmp.tick(person, 60)
    assert person.reachability_diagnostics()["issue"] == "unconfirmed"
    assert person.data["homeoffice_seconds"] == 0
    fallback = scenario.person("active", force_entity_reachability=True)
    icmp.tick(fallback, 60)
    assert fallback.data["homeoffice_active"] is True
    assert fallback.reachability_diagnostics()["method"] == "entity"
    assert len(icmp.calls) == 3


def test_icmp_multiple_methods_keep_home_and_work_status_requirements(scenario, icmp):
    auto = scenario.person("combined", homeoffice_method="combined")
    sensor = scenario.person("binary", homeoffice_device="binary_sensor.ping")
    signal = scenario.person("signal-only", homeoffice_method="signal")
    scenario.set_state("device_tracker.computer", "not_home", ip="192.168.10.2")
    scenario.set_state("binary_sensor.ping", "on")
    icmp.results["192.168.10.2"] = True
    icmp.tick(signal)
    icmp.tick(sensor)
    assert sensor.data["homeoffice_active"] is True
    assert not icmp.calls
    icmp.tick(auto)
    assert auto.data["homeoffice_active"] is True
    scenario.set_state("binary_sensor.work", "off")
    icmp.tick(auto)
    assert auto.data["homeoffice_active"] is False
    scenario.set_state("binary_sensor.work", "on")
    scenario.set_state("person.test", "not_home")
    icmp.tick(auto)
    assert auto.data["homeoffice_active"] is False
    assert icmp.calls == ["192.168.10.2"]


def test_icmp_fallback_without_a_suitable_ip(scenario, icmp):
    person = scenario.person("entity")
    for value in (None, "router.local", "127.0.0.1", "ff02::1", "::", "fe80::1%eth0"):
        scenario.set_state("device_tracker.computer", "home", ip=value)
        icmp.tick(person)
        assert person.data["homeoffice_active"] is True
        assert person.reachability_diagnostics()["method"] == "entity"
    assert not icmp.calls


def test_icmp_keeps_minimum_duration_and_mixed_day_priority(scenario, icmp):
    person = scenario.person("active")
    person.threshold_seconds = 120
    scenario.set_state("device_tracker.computer", "not_home", ip="192.168.10.2")
    icmp.results["192.168.10.2"] = True
    icmp.tick(person)
    icmp.tick(person, 60)
    assert person.data["day_type"] == "tracking"
    icmp.tick(person, 45)
    # This crosses midnight. Qualifying work must start again on the new day.
    icmp.tick(person, 60)
    assert person.data["day_type"] == "tracking"
    icmp.tick(person, 60)
    icmp.tick(person, 60)
    assert person.data["day_type"] == "home_office"
    scenario.set_state("person.test", "office")
    icmp.tick(person)
    for _ in range(4):
        icmp.tick(person, 60)
    assert person.data["mixed_day"] is True
    assert person.data["day_type"] == "office"


def test_icmp_pool_shares_concurrent_requests(icmp, monkeypatch):
    async def exercise():
        pending = asyncio.Event()
        calls = []

        async def probe(address):
            calls.append(address)
            await pending.wait()
            return True

        monkeypatch.setattr(icmp.module, "_async_probe", probe)
        pool = icmp.module.ProbePool()
        first = asyncio.create_task(pool.async_check("192.168.10.2"))
        second = asyncio.create_task(pool.async_check("192.168.10.2"))
        await asyncio.sleep(0)
        first.cancel()
        pending.set()
        assert (await second)[1] is True
        assert (await pool.async_check("192.168.10.2"))[1] is True
        assert calls == ["192.168.10.2"]

    asyncio.run(exercise())


def test_icmp_adapter_retries_and_handles_socket_errors(modules, monkeypatch):
    from importlib import import_module

    module = import_module("steuertage_backup_tests.reachability")
    calls = []

    async def ping(address, **kwargs):
        calls.append((address, kwargs))
        if address == "192.168.10.4":
            raise module.ICMPLibError
        # A single response suffices even when the remaining packets go unanswered.
        replies = {"192.168.10.2": 1, "192.168.10.3": 0}
        return SimpleNamespace(packets_sent=3 if address in replies else 0,
                               is_alive=bool(replies.get(address)))

    monkeypatch.setattr(module, "async_ping", ping)
    assert asyncio.run(module._async_probe("192.168.10.2")) is True
    assert asyncio.run(module._async_probe("192.168.10.3")) is False
    assert asyncio.run(module._async_probe("192.168.10.4")) is None
    assert asyncio.run(module._async_probe("192.168.10.5")) is None
    assert all(params == {"count": 3, "interval": 0.25, "timeout": 1, "privileged": False} for _, params in calls)


@pytest.mark.parametrize("code,output,expected", [
    (0, b"3 packets transmitted, 1 received, 66% packet loss", True),
    (1, b"3 packets transmitted, 0 packets received, 100% packet loss", False),
    (1, b"", None),
    (2, b"3 packets transmitted, 0 received", None),
])
def test_icmp_socket_permission_falls_back_to_process(icmp, monkeypatch, code, output, expected):
    modes = []

    async def socket_ping(address, **kwargs):
        modes.append(kwargs["privileged"])
        raise PermissionError

    async def communicate():
        return output, b""

    async def spawn(*args, **kwargs):
        assert args == ("ping", "-6", "-n", "-q", "-c", "3", "-i", "0.25", "-W", "1", "fd00::2")
        assert kwargs["env"]["LC_ALL"] == "C"
        return SimpleNamespace(returncode=code, communicate=communicate)

    monkeypatch.setattr(icmp.module, "async_ping", socket_ping)
    monkeypatch.setattr(icmp.module.asyncio, "create_subprocess_exec", spawn)
    # The fixture replaces the outer adapter, so invoke its original implementation.
    assert asyncio.run(icmp.adapter("fd00::2")) is expected
    assert modes == [False, True]


def test_icmp_process_missing_is_technical_failure(icmp, monkeypatch):
    async def spawn(*args, **kwargs):
        raise FileNotFoundError

    monkeypatch.setattr(icmp.module.asyncio, "create_subprocess_exec", spawn)
    assert asyncio.run(icmp.module._async_process_probe("192.168.10.2")) is None


def test_icmp_delayed_address_update_rechecks_and_never_uses_old_cache(scenario, icmp):
    person = scenario.person("delayed")
    scenario.set_state("device_tracker.computer", "home", ip="192.168.10.2")
    icmp.results.update({"192.168.10.2": True, "192.168.10.3": False})
    icmp.tick(person)
    icmp.tick(person, 10)
    assert icmp.calls == ["192.168.10.2"]
    scenario.set_state("device_tracker.computer", "home", ip="192.168.10.3")
    icmp.tick(person, 1)
    assert person.data["homeoffice_active"] is False
    scenario.set_state("device_tracker.computer", "home", ip="192.168.10.2")
    icmp.results["192.168.10.2"] = False
    icmp.tick(person, 1)
    assert icmp.calls == ["192.168.10.2", "192.168.10.3", "192.168.10.2"]
    assert person.data["homeoffice_active"] is False


def test_icmp_restart_after_address_change_rechecks_current_address(scenario, icmp):
    person = scenario.person("restart")
    scenario.set_state("device_tracker.computer", "home", ip="192.168.10.2")
    icmp.results.update({"192.168.10.2": True, "192.168.10.3": True})
    icmp.tick(person)
    scenario.set_state("device_tracker.computer", "home", ip="192.168.10.3")
    icmp.tick(person, 1)
    restored = scenario.person("restart")
    icmp.results["192.168.10.3"] = False
    icmp.tick(restored, 1)
    assert icmp.calls == ["192.168.10.2", "192.168.10.3", "192.168.10.3"]
    assert restored.reachability_diagnostics()["address"] == "192.168.10.3"
    assert restored.data["homeoffice_active"] is False


def test_icmp_address_switches_during_probe_invalidate_even_return_to_same_ip(icmp, monkeypatch):
    clock = 0
    calls = []
    hass = SimpleNamespace(states={}, data={})
    computer = icmp.module.ComputerReachability(hass, "device_tracker.test", False)

    def report(ip):
        nonlocal clock
        clock += 1
        state = SimpleNamespace(state="home", attributes={"ip": ip})
        hass.states[computer.entity_id] = state
        computer.observe_address(state)

    async def probe(ip):
        calls.append(ip)
        if len(calls) == 1:
            report("192.168.10.3")
            report("192.168.10.2")
            return True
        return False

    monkeypatch.setattr(icmp.module, "monotonic", lambda: clock)
    monkeypatch.setattr(icmp.module, "_async_probe", probe)
    report("192.168.10.2")
    asyncio.run(computer.async_refresh())
    assert calls == ["192.168.10.2", "192.168.10.2"]
    assert computer.result is False


def test_reachability_timer_resumes_only_after_short_compatible_icmp_restart(scenario, icmp):
    person = scenario.person("restart-timer")
    address = "192.168.10.2"
    scenario.set_state("device_tracker.computer", "home", ip=address)
    icmp.results[address] = True
    icmp.tick(person)
    start = person.reachability_diagnostics()["since"]
    icmp.tick(person, 60)
    scenario.set_state("device_tracker.computer", "unavailable")
    restarted = scenario.person("restart-timer")
    icmp.tick(restarted, 30)
    assert restarted.reachability_diagnostics()["duration_minutes"] == 1
    assert restarted.reachability_diagnostics()["status"] == "unavailable"
    scenario.set_state("device_tracker.computer", "home", ip=address)
    icmp.tick(restarted, 30)
    assert restarted.reachability_diagnostics()["since"] == start
    assert restarted.reachability_diagnostics()["duration_minutes"] == 2

    scenario.tick(scenario.person("unrelated", homeoffice_method="signal"), 181)
    restarted = scenario.person("restart-timer")
    icmp.tick(restarted, 1)
    assert restarted.reachability_diagnostics()["since"] != start
    assert restarted.reachability_diagnostics()["duration_minutes"] == 0


def test_reachability_timer_freezes_on_technical_failure_and_ends_on_no_reply(scenario, icmp):
    person = scenario.person("technical-timer")
    address = "192.168.10.2"
    scenario.set_state("device_tracker.computer", "home", ip=address)
    icmp.results[address] = True
    icmp.tick(person)
    icmp.tick(person, 60)
    confirmed = person.reachability_diagnostics()
    icmp.results[address] = None
    icmp.tick(person, 60)
    failed = person.reachability_diagnostics()
    assert failed["status"] == "unavailable"
    assert failed["duration_minutes"] == confirmed["duration_minutes"] == 1
    assert failed["duration_seconds"] == confirmed["duration_seconds"] == 60
    assert failed["duration_paused"] and not confirmed["duration_paused"]
    assert failed["last_success"] == confirmed["last_success"]
    icmp.results[address] = False
    icmp.tick(person, 60)
    offline = person.reachability_diagnostics()
    assert offline["status"] == "unreachable"
    assert offline["duration_minutes"] is None
    assert offline["duration_seconds"] is None and not offline["duration_paused"]
    assert offline["last_success"] == confirmed["last_success"]


def test_reachability_timer_resets_on_ip_computer_and_route_changes(scenario, icmp):
    person = scenario.person("timer-source")
    first, second = "192.168.10.2", "192.168.10.3"
    scenario.set_state("device_tracker.computer", "home", ip=first)
    icmp.results.update({first: True, second: True})
    icmp.tick(person)
    icmp.tick(person, 60)
    assert person.reachability_diagnostics()["duration_minutes"] == 1
    scenario.set_state("device_tracker.computer", "home", ip=second)
    icmp.tick(person, 1)
    assert person.reachability_diagnostics()["duration_minutes"] == 0
    assert person.reachability_diagnostics()["since"] == person.reachability_diagnostics()["last_success"]
    restarted = scenario.person("timer-source", force_entity_reachability=True)
    icmp.tick(restarted, 60)
    assert restarted.reachability_diagnostics()["duration_minutes"] == 0
    assert restarted.reachability_diagnostics()["last_success"] is None
    assert icmp.calls == [first, first, second]

    scenario.set_state("device_tracker.replacement", "home")
    replacement = scenario.person("timer-source", homeoffice_device="device_tracker.replacement")
    icmp.tick(replacement, 60)
    assert replacement.reachability_diagnostics()["duration_minutes"] == 0


def test_reachability_timer_independent_of_homeoffice_and_no_hint_with_work_status(scenario, monkeypatch):
    s = scenario
    monkeypatch.setattr(s.module, "REACHABILITY_LIMIT", timedelta(minutes=1))
    combined = s.person("timer-combined", homeoffice_method="combined", regular_workdays=[])
    signal = s.person("timer-signal", homeoffice_method="signal")
    s.set_state("person.test", "not_home")
    s.set_state("binary_sensor.work", "off")
    s.tick(combined)
    s.tick(combined, 120)
    assert combined.reachability_diagnostics()["duration_minutes"] == 2
    assert not combined.reachability_diagnostics()["long_reachability"]
    assert combined.data["homeoffice_seconds"] == 0
    s.tick(signal)
    assert signal.reachability_diagnostics() is None
    assert signal.computer_reachability is None
