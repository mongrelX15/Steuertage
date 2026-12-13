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


def test_public_package_guard_rejects_private_test_entry_points(tmp_path):
    import runpy
    from pathlib import Path

    root = Path(__file__).parents[1]
    guard = root / "scripts" / "check-public-package.py"
    if not guard.exists():
        pytest.skip("Public checkout does not ship private release tooling")
    check = runpy.run_path(str(guard))["check_public_package"]
    component = tmp_path / "custom_components" / "steuertage"
    component.mkdir(parents=True)
    (component / "manifest.json").write_text("{}")
    check(tmp_path)
    scripts = tmp_path / "scripts"
    scripts.mkdir()
    (scripts / "test-isolated-detection.sh").touch()
    with pytest.raises(ValueError, match="Private development file"):
        check(tmp_path)
    with pytest.raises(ValueError, match="Private development file"):
        check(root)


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
        "homeoffice_device": ["device_tracker.computer", "device_tracker.lan"],
        "force_entity_reachability": ["device_tracker.lan"], "homeoffice_signal": "light.desk",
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
    assert reloaded.homeoffice_device_entities == ["device_tracker.computer", "device_tracker.lan"]
    assert not reloaded.computer_probes["device_tracker.computer"].force_entity
    assert reloaded.computer_probes["device_tracker.lan"].force_entity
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
    from test_native_entities import _entity_modules

    sensors, _ = _entity_modules(monkeypatch)
    coordinator = scenario.person("calendar-ticks")
    coordinator.threshold_seconds = 30
    entry = SimpleNamespace(data={}, options={}, entry_id=coordinator.entry_id)
    live = sensors.WorklogLiveSensor(coordinator, entry)
    entity = _calendar(monkeypatch).WorklogCalendar(coordinator, entry)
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
    assert diagnostics_writes == []
    diagnostics = live.extra_state_attributes["worklog_live_diagnostics"]["worklog_computer_reachability"]
    assert diagnostics["duration_minutes"] == 1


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


def test_multiple_computers_share_one_timer_and_work_counter(scenario):
    ids = ["device_tracker.computer", "device_tracker.lan"]
    scenario.set_state(ids[1], "not_home")
    person = scenario.person("multi", homeoffice_device=[*ids, ids[0]])
    person.threshold_seconds = 30
    scenario.tick(person)
    start = person.reachability_diagnostics()["since"]
    assert list(person.computer_probes) == ids
    scenario.set_state(ids[1], "home")
    scenario.tick(person, 60)
    assert person.data["homeoffice_seconds"] == 60
    scenario.set_state(ids[0], "not_home")
    scenario.tick(person, 30)
    assert person.reachability_diagnostics()["since"] == start
    assert person.reachability_diagnostics()["duration_seconds"] == 90
    person = scenario.person("multi", homeoffice_device=ids[::-1])
    scenario.tick(person, 5)
    assert person.reachability_diagnostics()["since"] == start
    scenario.set_state(ids[1], "not_home")
    scenario.tick(person, 5)
    assert person.reachability_diagnostics()["status"] == "unreachable"
    assert person.reachability_diagnostics()["since"] is None


def test_multiple_computers_share_icmp_and_keep_other_confirmations(scenario, icmp):
    wifi, lan = "device_tracker.computer", "device_tracker.lan"
    first, second = "192.168.10.2", "192.168.10.3"
    person = scenario.person("multi-icmp", homeoffice_device=[wifi, lan], homeoffice_method="combined")
    scenario.set_state(wifi, "home", ip=first)
    scenario.set_state(lan, "home", ip=first)
    icmp.results[first] = True
    icmp.tick(person)
    assert icmp.calls == [first]
    start = person.reachability_diagnostics()["since"]
    scenario.set_state(wifi, "home", ip=second)
    icmp.results[second] = None
    icmp.tick(person, 60)
    diagnostic = person.reachability_diagnostics()
    assert diagnostic["since"] == start
    assert [source["status"] for source in diagnostic["sources"]] == ["unavailable", "reachable"]
    assert diagnostic["sources"][0]["issue"] == "probe_unavailable"
    assert "duration_seconds" not in diagnostic["sources"][0]
    assert diagnostic["sources"][1]["duration_seconds"] == 60
    assert not diagnostic["show_group_duration"]
    scenario.set_state("binary_sensor.work", "off")
    icmp.tick(person, 60)
    assert not person.data["homeoffice_active"]
    assert not person.reachability_diagnostics()["long_reachability"]
    icmp.results[first] = False
    icmp.tick(person, 60)
    assert person.reachability_diagnostics()["status"] == "unavailable"
    assert person.reachability_diagnostics()["duration_paused"]
    icmp.results[second] = False
    icmp.tick(person, 60)
    assert person.reachability_diagnostics()["status"] == "unreachable"
    assert person.reachability_diagnostics()["since"] is None


def test_multiple_computers_force_one_source_and_keep_group_hint(scenario, icmp, monkeypatch):
    wifi, lan = "device_tracker.computer", "device_tracker.lan"
    first, second = "192.168.10.2", "192.168.10.3"
    monkeypatch.setattr(scenario.module, "REACHABILITY_LIMIT", timedelta(minutes=1))
    person = scenario.person("multi-mode", homeoffice_device=[wifi, lan], force_entity_reachability=[lan])
    scenario.set_state(wifi, "home", ip=first)
    scenario.set_state(lan, "not_home", ip=second)
    icmp.results[first] = True
    icmp.tick(person)
    start = person.reachability_diagnostics()["since"]
    scenario.set_state(lan, "home", ip=second)
    icmp.results[first] = False
    icmp.tick(person, 61)
    assert icmp.calls == [first, first]
    assert person.reachability_diagnostics()["since"] == start
    assert person.reachability_diagnostics()["long_reachability"]
    assert person.entity_summary()["open_reviews"] == 0
    signal = scenario.person("signal-only", homeoffice_device=[wifi, lan], homeoffice_method="signal")
    icmp.tick(signal, 60)
    assert not signal.computer_probes
    assert signal.reachability_diagnostics() is None


def test_manual_vacation_keeps_detection_and_restores_current_and_historical_results(scenario, modules, monkeypatch):
    from datetime import date

    from test_calendar import _calendar

    s = scenario
    backups, _, clock = modules
    calendar = _calendar(monkeypatch).WorklogCalendar
    settings = {"threshold_hours": 0.5}
    person = s.person("manual-detection", **settings)
    s.tick(person, 120)
    day = person._date

    def override(value):
        asyncio.run(person.async_set_day_override(day, value, changed_by="test"))

    def event():
        return calendar._event_for_day(date.fromisoformat(day), person.export_history()[day], include_recorded_times=True)

    override("vacation")
    s.tick(person)
    for _ in range(20):
        s.tick(person, 90)
    assert person.data["automatic_day_type"] == "home_office"
    assert event().summary == "Urlaub"
    s.set_state("person.test", "office", in_zones=["zone.office", "zone.branch"])
    s.tick(person)
    for _ in range(22):
        s.tick(person, 90)
    record = person.export_history()[day]
    assert record["automatic_day_type"] == "office"
    assert record["mixed_day"]
    assert len(record["automatic_office_site_ids"]) == 2
    assert record["office_seconds"] > record["homeoffice_seconds"] >= 1800
    assert event().summary == "Urlaub"
    assert "STEUERTAGE_MIXED:" not in event().description
    assert "STEUERTAGE_SITES:" not in event().description
    assert "STEUERTAGE_TIMES:" not in event().description
    assert person.entity_summary()["office_month"] == 0
    assert person.entity_summary()["homeoffice_year"] == 0

    person = s.person("manual-detection", **settings)
    assert event().summary == "Urlaub"
    override("automatic")
    assert event().summary == "Arbeitsstätte"
    assert "STEUERTAGE_MIXED:true" in event().description

    override("vacation")
    document = asyncio.run(backups.async_full_backup([person], clock.now()))
    s.tick(person, 86400)
    person.threshold_seconds = record["office_seconds"] + 3600
    asyncio.run(backups.async_restore_histories([(person, backups.backup_people(document)[0])], "replace"))
    assert event().summary == "Urlaub"
    override("automatic")
    restored = person.export_history()[day]
    for key in ("automatic_day_type", "mixed_day", "office_seconds",
                "homeoffice_seconds", "automatic_office_site_ids", "office_site_seconds"):
        assert restored[key] == record[key]
    assert restored["office_site_ids"] == record["automatic_office_site_ids"]
    assert event().summary == "Arbeitsstätte"
    assert "STEUERTAGE_MIXED:true" in event().description
    assert "STEUERTAGE_SITES:" in event().description
    assert '"office_site_seconds":' in event().description


def test_individual_reachability_survives_repeated_handoffs_and_restart(scenario):
    wifi, lan = "device_tracker.computer", "device_tracker.lan"
    settings = {"homeoffice_device": [wifi, lan]}
    person = scenario.person("individual-timer", **settings)
    scenario.set_state(lan, "not_home")

    def diagnostic():
        report = person.reachability_diagnostics()
        return report, {source["entity_id"]: source for source in report["sources"]}

    def advance(minutes):
        for _ in range(minutes):
            scenario.tick(person, 60)

    scenario.tick(person)
    initial_day = person._date
    group, sources = diagnostic()
    start = group["since"]
    assert not group["show_group_duration"]
    assert sources[wifi]["since"] == start
    assert "since" not in sources[lan]

    advance(120)
    assert person._date != initial_day
    scenario.set_state(lan, "home")
    scenario.tick(person)
    assert diagnostic()[0]["show_group_duration"]
    advance(10)
    scenario.set_state(wifi, "not_home")
    scenario.tick(person)
    group, sources = diagnostic()
    assert group["show_group_duration"]
    assert sources[wifi]["status"] == "previously_reachable"
    assert sources[wifi]["duration_seconds"] == 130 * 60

    advance(45)
    scenario.set_state(wifi, "home")
    scenario.tick(person)
    advance(5)
    scenario.set_state(lan, "not_home")
    scenario.tick(person)
    advance(55)
    scenario.set_state(lan, "home")
    scenario.tick(person)
    advance(15)
    scenario.set_state(wifi, "not_home")
    scenario.tick(person)
    advance(50)

    person = scenario.person("individual-timer", **settings)
    scenario.tick(person)
    group, sources = diagnostic()
    assert group["since"] == start
    assert group["show_group_duration"]
    assert group["duration_seconds"] == 300 * 60
    assert sources[wifi]["status"] == "previously_reachable"
    assert sources[wifi]["duration_seconds"] == 75 * 60
    assert sources[wifi]["until"] > sources[wifi]["since"]
    assert sources[lan]["duration_seconds"] == 65 * 60
    assert not sources[lan]["until"]

    scenario.set_state(lan, "not_home")
    scenario.tick(person)
    group, sources = diagnostic()
    assert group["status"] == "unreachable"
    assert not group["show_group_duration"]
    assert all("duration_seconds" not in source for source in sources.values())
    scenario.set_state(wifi, "home")
    scenario.tick(person, 1)
    group, sources = diagnostic()
    assert not group["show_group_duration"]
    assert sources[wifi]["since"] != start
    assert "since" not in sources[lan]

    person = scenario.person("individual-timer", homeoffice_device=[wifi])
    scenario.tick(person)
    report = person.reachability_diagnostics()
    assert "sources" not in report
    assert report["status"] == "reachable"


def test_group_visibility_compares_exact_times_not_rounded_minutes(scenario):
    wifi, lan = "device_tracker.computer", "binary_sensor.lan"
    scenario.set_state(lan, "off")
    person = scenario.person("short-handoff", homeoffice_device=[wifi, lan])
    scenario.tick(person)
    scenario.set_state(lan, "on")
    scenario.tick(person, 1)
    scenario.set_state(wifi, "not_home")
    scenario.tick(person, 1)
    report = person.reachability_diagnostics()
    assert report["duration_minutes"] == 0
    assert report["sources"][1]["duration_seconds"] == 1
    assert report["show_group_duration"]


def test_reachability_timeline_restores_known_spans_and_bounds_handoffs(scenario, monkeypatch):
    s = scenario
    wifi, lan = "device_tracker.computer", "binary_sensor.lan"
    settings = {"homeoffice_device": [wifi, lan]}
    s.set_state(lan, "on")
    person = s.person("timeline", **settings)
    s.tick(person, 120)
    s.tick(person, 60)
    old = person.reachability_diagnostics()
    # Dev 64 stored confirmed per-source intervals but no daily samples.
    next(iter(s.stores.values())).data.pop("reachability_day")
    person = s.person("timeline", **settings)
    seeded = person.reachability_diagnostics()["timeline"]["sources"]
    assert seeded[wifi][0][1] == old["since"]
    assert seeded[wifi] == seeded[lan]
    s.tick(person, 30)
    first = person.reachability_diagnostics()
    assert first["since"] == old["since"]
    assert first["timeline"]["sources"][wifi][1][1] > seeded[wifi][0][2]

    s.tick(person, 60)
    before = person.reachability_diagnostics()["timeline"]["sources"][wifi]
    person = s.person("timeline", **settings)
    s.tick(person, 60)
    after = person.reachability_diagnostics()["timeline"]["sources"][wifi]
    assert len(after) == len(before) + 1
    assert [span[:3] for span in after[:-1]] == [span[:3] for span in before]
    assert all(not span[3] for span in after[:-1])
    assert after[-1][1] > after[-2][2]
    assert after[-1][3]

    monkeypatch.setattr(s.module, "REACHABILITY_SPAN_LIMIT", 4)
    for index in range(10):
        s.set_state(wifi, "home" if index % 2 else "not_home")
        s.tick(person, 60)
    spans = person.reachability_diagnostics()["timeline"]["sources"][wifi]
    # The running deque retains its original bound. Restoring uses the new bound.
    person = s.person("timeline", **settings)
    s.tick(person, 60)
    bounded = person.reachability_diagnostics()["timeline"]["sources"][wifi]
    assert len(bounded) == 4 < len(spans)
    assert bounded[0][1] > first["since"]

    s.set_state(wifi, "not_home")
    s.set_state(lan, "off")
    s.tick(person, 60)
    offline = person.reachability_diagnostics()
    assert offline["since"] is None
    assert offline["timeline"]["duration_seconds"] > 0
    assert len(offline["timeline"]["sources"][lan]) > 1
    s.set_state(lan, "on")
    s.tick(person, 60)
    report = person.reachability_diagnostics()
    assert report["since"] != first["since"]
    assert len(report["timeline"]["sources"][lan]) >= len(offline["timeline"]["sources"][lan])
    changed = s.person("timeline", homeoffice_device=[lan]).reachability_diagnostics()["timeline"]
    assert changed["entities"] == [lan]
    assert list(changed["sources"]) == [lan]
    assert changed["sources"][lan][-1][:3] == report["timeline"]["sources"][lan][-1][:3]


def test_reachability_timeline_keeps_probe_failures_and_address_changes_unknown(scenario, icmp):
    wifi, lan = "device_tracker.computer", "binary_sensor.lan"
    old_ip, new_ip = "192.168.10.2", "192.168.10.3"
    scenario.set_state(lan, "on")
    scenario.set_state(wifi, "home", ip=old_ip)
    person = scenario.person("timeline-icmp", homeoffice_device=[wifi, lan], force_entity_reachability=[lan])
    icmp.results[old_ip] = True
    icmp.tick(person, 120)
    icmp.tick(person, 60)
    icmp.results[old_ip] = None
    icmp.tick(person, 60)
    assert not person.reachability_diagnostics()["timeline"]["sources"][wifi][0][3]
    scenario.set_state(wifi, "home", ip=new_ip)
    icmp.results[new_ip] = False  # No positive reply on this address yet.
    icmp.tick(person, 60)
    assert len(person.reachability_diagnostics()["timeline"]["sources"][wifi]) == 1
    icmp.results[new_ip] = True
    icmp.tick(person, 60)
    icmp.results[new_ip] = False
    icmp.tick(person, 60)
    spans = person.reachability_diagnostics()["timeline"]["sources"][wifi]
    assert [span[0] for span in spans] == ["reachable", "reachable", "unreachable"]
    assert spans[0][2] < spans[1][1]
    assert icmp.calls == [old_ip, old_ip, old_ip, new_ip, new_ip, new_ip]


def test_reachability_span_limit_is_applied_during_live_tracking(scenario, monkeypatch):
    s = scenario
    monkeypatch.setattr(s.module, "REACHABILITY_SPAN_LIMIT", 4)
    wifi, lan = "device_tracker.computer", "binary_sensor.lan"
    s.set_state(lan, "on")
    person = s.person("timeline-cap", homeoffice_device=[wifi, lan])
    s.tick(person)
    for index in range(10):
        s.set_state(wifi, "home" if index % 2 else "not_home")
        s.tick(person, 60)
    data = person._reachability_day_storage()
    assert len(data["spans"][wifi]) == 4
    assert len(data["spans"][lan]) == 1
    assert data["spans"][wifi][0][1] > data["start"]


def test_daily_timeline_retains_single_computer_sessions_while_off_and_after_restart(scenario):
    s = scenario
    wifi = "device_tracker.computer"
    person = s.person("one-computer-day")
    s.tick(person, 120)
    s.tick(person, 60)
    s.set_state(wifi, "not_home")
    s.tick(person, 60)
    s.tick(person, 60)
    before = person.reachability_diagnostics()
    assert before["status"] == "unreachable"
    assert before["since"] is None
    assert before["timeline"]["duration_seconds"] == 60
    assert before["timeline"]["entities"] == [wifi]
    assert [span[0] for span in before["timeline"]["sources"][wifi]] == ["reachable", "unreachable"]

    person = s.person("one-computer-day")
    assert person.reachability_diagnostics()["timeline"]["duration_seconds"] == 60
    s.set_state(wifi, "home")
    s.tick(person, 60)
    s.tick(person, 60)
    after = person.reachability_diagnostics()
    assert after["duration_seconds"] == 60
    assert after["timeline"]["duration_seconds"] == 120
    assert after["timeline"]["sources"][wifi][-1][3]


def test_daily_timeline_clips_at_midnight_without_resetting_running_timer(scenario):
    s = scenario
    person = s.person("midnight")
    s.tick(person)
    s.tick(person, 90)
    yesterday = person.reachability_diagnostics()
    s.tick(person, 90)
    today = person.reachability_diagnostics()
    assert today["since"] == yesterday["since"]
    assert today["duration_seconds"] == 180
    assert today["timeline"]["duration_seconds"] == 60
    assert today["timeline"]["combined"][0][1] == today["timeline"]["start"]
    assert today["timeline"]["start"] == yesterday["timeline"]["end"]
    assert person._reachability_day_storage()["start"] == today["timeline"]["start"]


def test_daily_timeline_counts_overlapping_connections_once(scenario):
    s = scenario
    wifi, lan = "device_tracker.computer", "binary_sensor.lan"
    s.set_state(lan, "off")
    person = s.person("daily-union", homeoffice_device=[wifi, lan])
    s.tick(person, 120)
    s.set_state(lan, "on")
    s.tick(person, 60)
    s.tick(person, 60)
    s.set_state(wifi, "not_home")
    s.tick(person, 60)
    timeline = person.reachability_diagnostics()["timeline"]
    assert timeline["duration_seconds"] == 180
    assert len(timeline["combined"]) == 1
    assert timeline["combined"][0][0] == "reachable"
    assert timeline["combined"][0][3]


@pytest.mark.parametrize(("month", "day", "hours"), [(3, 29, 23), (10, 25, 25)])
def test_daily_timeline_uses_actual_length_of_local_dst_day(scenario, month, day, hours):
    from zoneinfo import ZoneInfo

    local = datetime(2026, month, day, 12, tzinfo=ZoneInfo("Europe/Berlin"))
    start, end = scenario.module.WorklogCoordinator._reachability_day_bounds(local)
    assert end - start == timedelta(hours=hours)
    assert start.astimezone(local.tzinfo).hour == end.astimezone(local.tzinfo).hour == 0
    assert end.astimezone(local.tzinfo).date() - start.astimezone(local.tzinfo).date() == timedelta(days=1)


def test_daily_timeline_restores_legacy_spans_with_unknown_prefix(scenario):
    s = scenario
    wifi, lan = "device_tracker.computer", "binary_sensor.lan"
    s.set_state(lan, "on")
    settings = {"homeoffice_device": [wifi, lan]}
    person = s.person("timeline-upgrade", **settings)
    s.tick(person, 180)
    s.tick(person, 60)
    original = person.reachability_diagnostics()["timeline"]
    stored = next(iter(s.stores.values())).data
    stored["computer_reachability"]["spans"] = stored.pop("reachability_day")["spans"]
    person = s.person("timeline-upgrade", **settings)
    result = person.reachability_diagnostics()["timeline"]
    assert result["duration_seconds"] == original["duration_seconds"] == 60
    assert result["combined"][0][1] > result["start"]
    assert result["sources"][wifi][0][:3] == original["sources"][wifi][0][:3]
    assert not result["sources"][wifi][0][3]


def test_daily_timeline_reuses_earlier_icmp_start_and_repairs_existing_partial_span(scenario, icmp):
    s = scenario
    device = "device_tracker.computer"
    ip = "192.168.10.2"
    s.set_state(device, "home", ip=ip)
    icmp.results[ip] = True
    person = s.person("earlier-timer")
    icmp.tick(person, 14 * 3600 + 19 * 60)  # 14:17 on the next day, with no UI reads.
    saved = next(iter(s.stores.values())).data
    confirmed = datetime.fromisoformat(saved["computer_reachability"]["confirmed"])
    started = confirmed - timedelta(hours=7, minutes=5)
    partial_start = confirmed - timedelta(hours=2, minutes=36)
    saved["computer_reachability"]["since"] = started.isoformat()
    saved["reachability_day"]["spans"][device] = [["reachable", partial_start.isoformat(), confirmed.isoformat()]]

    person = s.person("earlier-timer")
    icmp.tick(person)
    report = person.reachability_diagnostics()
    assert report["duration_seconds"] == report["timeline"]["duration_seconds"] == 7 * 3600 + 5 * 60
    assert report["timeline"]["sources"][device] == [["reachable", started.isoformat(), confirmed.isoformat(), True]]
    person = s.person("earlier-timer")
    assert len(person.reachability_diagnostics()["timeline"]["sources"][device]) == 1
    assert len(icmp.calls) == 2


def test_restored_daily_span_starts_at_today_midnight(scenario):
    s = scenario
    person = s.person("earlier-timer-midnight")
    s.tick(person)
    s.tick(person, 90)
    s.tick(person, 90)
    stored = next(iter(s.stores.values())).data
    stored.pop("reachability_day")
    person = s.person("earlier-timer-midnight")
    report = person.reachability_diagnostics()
    assert report["duration_seconds"] == 180
    assert report["timeline"]["duration_seconds"] == 60
    assert report["timeline"]["combined"][0][1] == report["timeline"]["start"]


def test_group_timer_alone_does_not_create_per_device_timeline(scenario):
    s = scenario
    lan = "binary_sensor.lan"
    s.set_state(lan, "on")
    settings = {"homeoffice_device": ["device_tracker.computer", lan]}
    person = s.person("legacy-group-timer", **settings)
    s.tick(person, 120)
    s.tick(person, 60)
    stored = next(iter(s.stores.values())).data
    stored.pop("reachability_day")
    stored["computer_reachability"].pop("source_intervals")
    person = s.person("legacy-group-timer", **settings)
    report = person.reachability_diagnostics()
    assert report["duration_seconds"] == 60
    assert report["timeline"]["sources"] == {}
    assert report["timeline"]["duration_seconds"] == 0


def test_work_progress_counts_overlapping_zones_once_and_keeps_individual_times(scenario):
    s = scenario
    settings = {"threshold_hours": 0.5}
    person = s.person("work-progress-sites", **settings)
    s.set_state("person.test", "office", in_zones=["zone.office", "zone.branch"])
    s.tick(person)
    s.set_state("person.test", "branch", in_zones=["zone.branch"])
    s.tick(person, 60)
    s.tick(person, 30)
    office = person.detection_progress()["office"]
    assert office["seconds"] == 90
    assert office["remaining"] == 1710
    assert office["visited"] == 2
    assert sorted(site["seconds"] for site in office["sites"].values()) == [60, 90]
    assert sum(site["present"] for site in office["sites"].values()) == 1

    person = s.person("work-progress-sites", **settings)
    s.tick(person)
    assert person.detection_progress()["office"] == office
    s.tick(person, 30)
    progress = person.detection_progress()
    assert progress["date"] == "2026-11-28"
    assert progress["office"]["seconds"] == 0
    assert progress["office"]["visited"] == 0
    assert all(site["seconds"] == 0 for site in progress["office"]["sites"].values())
    assert sorted(person.export_history()["2026-11-27"]["office_site_seconds"].values()) == [60, 90]


@pytest.mark.parametrize("first,second", [("office", "home"), ("home", "office")])
def test_work_progress_reports_second_area_and_manual_override_without_changing_detection(scenario, first, second):
    s = scenario
    person = s.person("work-progress-" + first, homeoffice_method="signal", threshold_hours=0.5)
    person.threshold_seconds = 60
    s.tick(person, 120)
    s.set_state("person.test", first)
    s.tick(person)
    s.tick(person, 60)
    assert person.detection_progress()[first]["remaining"] == 0

    s.set_state("person.test", second)
    s.tick(person)
    s.tick(person, 10)
    progress = person.detection_progress()
    assert (progress[second]["seconds"], progress[second]["remaining"]) == (10, 50)
    assert progress[second]["active"] and progress[second]["valid"]
    assert person.data["mixed_day"]  # The existing rule requires the minimum at one work area.

    def override(value):
        asyncio.run(person.async_set_day_override(progress["date"], value, changed_by="test"))

    override("vacation")
    s.set_state("person.test", "unavailable")
    s.tick(person, 5)
    paused = person.detection_progress()
    assert paused["manual"] and not paused[second]["valid"] and not paused[second]["active"]
    assert paused[second]["seconds"] == 15
    s.tick(person, 10)
    assert person.detection_progress()[second]["seconds"] == 15
    assert person.data["day_type"] == "vacation"

    s.set_state("person.test", second)
    s.tick(person)
    override("automatic")
    assert not person.detection_progress()["manual"]
    s.tick(person, 45)
    assert all(person.detection_progress()[kind]["remaining"] == 0 for kind in (first, second))
    assert person.data["day_type"] == "office"  # The existing tie-break is retained.


@pytest.mark.parametrize(("method", "keys"), [
    ("reachability", {"home_zone", "computer"}),
    ("signal", {"home_zone", "work_status"}),
    ("combined", {"home_zone", "computer", "work_status"}),
    ("legacy", {"work_status"}),
])
def test_homeoffice_diagnostics_only_show_configured_signals(scenario, method, keys):
    s = scenario
    person = s.person("diagnostics", homeoffice_method=method,
                      **({"work_signal": "binary_sensor.work"} if method == "legacy" else {}))
    s.tick(person)
    diagnostic = person.homeoffice_diagnostics()
    assert set(diagnostic["inputs"]) == keys
    assert {key for key, value in diagnostic["inputs"].items() if value["state"] is True} == keys


def test_homeoffice_timeline_credits_only_detector_intervals_and_keeps_restart_gap(scenario):
    from datetime import datetime

    s = scenario
    options = {"homeoffice_method": "combined"}
    person = s.person("diagnostics-history", **options)
    s.set_state("binary_sensor.work", "off")
    s.tick(person)
    s.set_state("binary_sensor.work", "on")
    s.tick(person, 10)
    s.set_state("binary_sensor.work", "unavailable")
    s.tick(person, 30)
    diagnostic = person.homeoffice_diagnostics()
    assert diagnostic["inputs"]["work_status"]["state"] is None
    assert diagnostic["inputs"]["home_zone"]["today_seconds"] == 40
    assert diagnostic["timeline"]["duration_seconds"] == 30
    assert [span[0] for span in diagnostic["timeline"]["sources"]["credited"]] == ["unreachable", "reachable"]

    person = s.person("diagnostics-history", **options)
    s.set_state("binary_sensor.work", "on")
    s.tick(person, 20)
    s.tick(person, 10)
    timeline = person.homeoffice_diagnostics()["timeline"]
    positive = [(datetime.fromisoformat(begin), datetime.fromisoformat(end))
                for state, begin, end, _ in timeline["sources"]["credited"] if state == "reachable"]
    assert sum((end - begin).total_seconds() for begin, end in positive) == timeline["duration_seconds"] == 40
    assert (positive[1][0] - positive[0][1]).total_seconds() == 20
    assert person.detection_progress()["home"]["seconds"] == 40

    person = s.person("diagnostics-history", homeoffice_method="signal")
    s.tick(person)
    assert set(person.homeoffice_diagnostics()["inputs"]) == {"home_zone", "work_status"}
    assert person.homeoffice_diagnostics()["timeline"]["duration_seconds"] == 40


def test_calendar_does_not_reload_on_tracking_ticks_but_updates_on_logged_changes(scenario, monkeypatch):
    from test_calendar import _calendar

    coordinator = scenario.person("calendar-refresh", homeoffice_method="signal")
    coordinator.threshold_seconds = 90
    scenario.tick(coordinator)
    entry = SimpleNamespace(data={}, options={}, entry_id=coordinator.entry_id)
    calendar = _calendar(monkeypatch).WorklogCalendar(coordinator, entry)
    calendar._handle_coordinator_update()
    tracking = calendar.event
    assert tracking.summary == "Erkennung läuft"
    for _ in range(2):
        scenario.tick(coordinator, 20)
        calendar._handle_coordinator_update()
    assert calendar.event == tracking
    assert calendar.writes == 1

    asyncio.run(coordinator.async_set_day_override(coordinator._date, "vacation", changed_by="test"))
    calendar._handle_coordinator_update()
    assert calendar.writes == 2
    assert calendar.event.summary == "Urlaub"
    assert calendar.event.uid == tracking.uid
    scenario.tick(coordinator, 20)
    calendar._handle_coordinator_update()
    assert calendar.writes == 2
    scenario.tick(coordinator, 30)
    calendar._handle_coordinator_update()
    assert coordinator.data["automatic_day_type"] == "home_office"
    assert calendar.event.summary == "Urlaub"
    assert calendar.writes == 3  # The event now records the changed automatic classification.
