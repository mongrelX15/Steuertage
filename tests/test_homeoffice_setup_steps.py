"""Exercise setup and options schemas and submissions without HA runtime."""
import ast
import asyncio
from dataclasses import dataclass
from pathlib import Path
import runpy
from types import SimpleNamespace


COMPONENT = Path(__file__).parents[1] / "custom_components" / "steuertage"


@dataclass(frozen=True)
class Field:
    name: str
    optional: bool

    def __init__(self, name, optional, default=None):
        object.__setattr__(self, "name", name)
        object.__setattr__(self, "optional", optional)
        object.__setattr__(self, "default", default)


class Flow:
    def __init_subclass__(cls, **kwargs):
        super().__init_subclass__()

    def async_show_form(self, **form):
        return form

    def async_create_entry(self, **entry):
        return entry

    async def async_set_unique_id(self, value):
        pass

    def _abort_if_unique_id_configured(self):
        pass


def _native_flows():
    source = COMPONENT / "config_flow.py"
    tree = ast.parse(source.read_text())
    names = {
        "_flatten_setup", "_setup_errors", "_optional_entity_field", "_setup_schema",
        "_configuration", "_normalize_base", "_base_errors", "_homeoffice_errors",
        "_feature_errors", "validate_person_settings", "_submitted_person_setup",
        "_PersonSetupForm", "WorklogConfigFlow", "WorklogOptionsFlow",
        "backup_person_settings", "backup_restore_options",
    }
    nodes = [
        node for node in tree.body
        if getattr(node, "name", "") in names
        or isinstance(node, ast.ImportFrom) and node.module == "__future__"
        or isinstance(node, ast.Assign) and any(
            getattr(target, "id", "") in {"_SETUP_SECTIONS", "_SETUP_LINKS", "WORK_STATUS_DOMAINS", "PERSON_SETTINGS"} for target in node.targets
        )
    ]
    selectors = SimpleNamespace(BooleanSelector=lambda: "bool")
    for kind in ("Entity", "Number", "Select", "Country", "Text"):
        setattr(selectors, kind + "Selector", lambda config=None: config)
        setattr(selectors, kind + "SelectorConfig", dict)
    scope = {
        **runpy.run_path(str(COMPONENT / "const.py")),
        "config_entries": SimpleNamespace(ConfigFlow=Flow, OptionsFlow=Flow),
        "probatio": SimpleNamespace(
            Schema=dict,
            Optional=lambda name, default=None, **_: Field(name, True, default),
            Required=lambda name, default=None: Field(name, False, default),
        ),
        "selector": selectors, "NumberSelectorMode": SimpleNamespace(BOX="box"), "section": dict,
        "HOME_OFFICE_METHOD": "homeoffice_method", "HOME_OFFICE_SIGNAL": "homeoffice_signal",
        "HINT_DISMISSED": "homeoffice_hint_dismissed", "WORKDAYS": "regular_workdays", "METHODS": ("reachability", "combined", "signal"),
        "WEEKDAYS": tuple(str(day) for day in range(7)),
        "homeoffice_method": lambda values: values.get("homeoffice_method", "reachability"),
        "normalize_office_zones": lambda zones: zones or [],
        "supported_countries": lambda: {},
        "_find_conflicts": lambda *args, **kwargs: set(),
    }
    logic = ast.parse((COMPONENT / "logic.py").read_text())
    helpers = [node for node in logic.body if getattr(node, "name", "") in {
        "normalize_computer_entities", "entity_only_computers",
    }]
    nodes.extend(helpers)
    exec(compile(ast.Module(body=nodes, type_ignores=[]), str(source), "exec"), scope)
    return scope


def test_native_homeoffice_single_page_sources_validation_and_persistence():
    flows = _native_flows()

    async def run_executor(job):
        return job()

    tracker, signal, zone = "homeoffice_device", "homeoffice_signal", "home_zone"
    initial_options = {tracker: "device_tracker.previous", signal: "binary_sensor.previous"}
    for flow_name, step in (("WorklogConfigFlow", "user"), ("WorklogOptionsFlow", "init")):
        flow = flows[flow_name]()
        flow.hass = SimpleNamespace(async_add_executor_job=run_executor, states={})
        flow.config_entry = SimpleNamespace(
            entry_id="test", data={"person_entity": "person.example"}, options=initial_options,
        )
        submit = getattr(flow, "async_step_" + step)
        schema = asyncio.run(submit())["data_schema"]
        assert [field.name for field in schema].index("regular_workdays") == [field.name for field in schema].index("threshold_hours") + 1
        home = next(group for field, group in schema.items() if field.name == "homeoffice")
        fields = {field.name: (field, selector) for field, selector in home.items()}
        domains = ["binary_sensor", "input_boolean", "switch", "light"]
        for key, domain in [(tracker, ["device_tracker", "binary_sensor"]), (signal, domains)]:
            assert fields[key][0].optional
            assert fields[key][1]["domain"] == domain
        assert fields[tracker][1]["multiple"] is True
        assert fields["force_entity_reachability"][1] == "bool"
        assert fields["force_entity_reachability"][0].default is False
        assert not hasattr(flow, "async_step_homeoffice_sources")

        for method, required in [
            ("reachability", {tracker}), ("combined", {tracker, signal}), ("signal", {signal}),
        ]:
            draft = {
                "person_entity": "person.example",
                "homeoffice": {"homeoffice_enabled": True, "homeoffice_method": method, zone: "zone.home"},
            }
            if step == "init":
                draft.pop("person_entity")
            missing = asyncio.run(submit(draft))
            assert missing["step_id"] == step
            missing_key = tracker if tracker in required else signal
            assert missing["errors"] == {"homeoffice": missing_key + "_required"}
            home_fields = next(group for field, group in missing["data_schema"].items() if field.name == "homeoffice")
            assert next(field.default for field in home_fields if field.name == "homeoffice_method") == method
            assert next(field.default for field in home_fields if field.name == zone) == "zone.home"
            if method == "combined":
                partial = asyncio.run(submit({**draft, "homeoffice": {**draft["homeoffice"], tracker: "device_tracker.test"}}))
                assert partial["errors"] == {"homeoffice": "homeoffice_signal_required"}
                home_fields = next(group for field, group in partial["data_schema"].items() if field.name == "homeoffice")
                assert next(field.default for field in home_fields if field.name == tracker) == ["device_tracker.test"]
            for domain in domains:
                sources = {tracker: "device_tracker.test", signal: domain + ".test"}
                complete = {**draft, "homeoffice": {**draft["homeoffice"], **sources}}
                saved = asyncio.run(submit(complete))["data"]
                assert saved["homeoffice_method"] == method
                for key in (tracker, signal):
                    assert saved[key] == (([sources[key]] if key == tracker else sources[key]) if key in required else None)
            if signal in required:
                unsupported = {**draft, "homeoffice": {
                    **draft["homeoffice"], tracker: "device_tracker.test", signal: "sensor.temperature",
                }}
                assert asyncio.run(submit(unsupported))["errors"] == {"homeoffice": "homeoffice_signal_invalid"}


def test_native_reachability_switch_and_existing_per_computer_settings():
    flows = _native_flows()

    async def run_executor(job):
        return job()

    key = "force_entity_reachability"
    wifi, lan = "device_tracker.wifi", "device_tracker.lan"
    home = {
        "homeoffice_enabled": True, "homeoffice_method": "reachability",
        "home_zone": "zone.home", "homeoffice_device": [wifi, lan],
    }
    hass = SimpleNamespace(async_add_executor_job=run_executor, states={})
    setup = flows["WorklogConfigFlow"]()
    setup.hass = hass
    for choice, expected in ((True, [wifi, lan]), (False, [])):
        saved = asyncio.run(setup.async_step_user({
            "person_entity": "person.example", "homeoffice": {**home, key: choice},
        }))
        assert saved["data"][key] == expected

    options = flows["WorklogOptionsFlow"]()
    options.hass = hass
    for current, default, expected_when_off in (
        ([], False, []), ([wifi], False, [wifi]), ([wifi, lan], True, []), (True, True, []),
    ):
        options.config_entry = SimpleNamespace(
            entry_id="test", data={"person_entity": "person.example", **home, key: current}, options={},
        )
        schema = asyncio.run(options.async_step_init())["data_schema"]
        fields = next(group for field, group in schema.items() if field.name == "homeoffice")
        assert next(field.default for field in fields if field.name == key) is default
        for choice, expected in ((True, [wifi, lan]), (False, expected_when_off)):
            saved = asyncio.run(options.async_step_init({"homeoffice": {**home, key: choice}}))
            assert saved["data"][key] == expected
    options.config_entry.data[key] = [wifi]
    saved = asyncio.run(options.async_step_init({
        "homeoffice": {**home, "homeoffice_device": [lan], key: False},
    }))
    assert saved["data"][key] == []


def test_backup_options_validate_final_assignments_and_preserve_legacy_sources():
    import re
    import pytest

    flows = _native_flows()
    logic = ast.parse((COMPONENT / "logic.py").read_text())
    functions = [node for node in logic.body if getattr(node, "name", "") in {
        "find_person_configuration_conflicts", "homeoffice_method",
    }]
    exec(compile(ast.Module(body=functions, type_ignores=[]), "<logic>", "exec"), flows)
    flows["validate_panel_settings"] = dict

    def match(pattern):
        def validate(value):
            if not isinstance(value, str) or not re.fullmatch(pattern, value):
                raise ValueError("Invalid legacy source")
            return value
        return validate

    flows["vol"] = SimpleNamespace(Match=match)

    def entry(key, **data):
        return SimpleNamespace(
            domain="steuertage", entry_id=key, options={},
            data={"person_entity": "person." + key, "home_zone": "zone.home", **data},
        )

    a = entry("a", work_signal="binary_sensor.legacy", threshold_minutes=75,
              office_zone=["zone.one", "zone.two"], regular_workdays=["0", "2"],
              homeoffice_hint_dismissed=True)
    b = entry("b", homeoffice_device="device_tracker.b")
    configs = {person.entry_id: person for person in (a, b)}
    hass = SimpleNamespace(config_entries=SimpleNamespace(
        async_get_entry=configs.get, async_entries=lambda domain: configs.values(),
    ))
    settings = flows["backup_person_settings"](a)
    assert settings["work_signal"] == "binary_sensor.legacy"
    assert settings["threshold_hours"] == 1.25
    assert settings["office_zone"] == ["zone.one", "zone.two"]
    assert settings["regular_workdays"] == ["0", "2"]
    assert settings["homeoffice_hint_dismissed"] is True
    a.options = {"homeoffice_method": "reachability", "work_signal": None,
                 "homeoffice_device": "device_tracker.a"}
    plan = flows["backup_restore_options"](hass, [(a, {"person_settings": settings})])
    assert plan[0][1]["homeoffice_method"] == "legacy"
    assert plan[0][1]["work_signal"] == settings["work_signal"]
    assert plan[0][1]["threshold_hours"] == 1.25

    def assignment(device):
        return {"person_settings": {"homeoffice_method": "reachability", "homeoffice_device": device}}

    swaps = flows["backup_restore_options"](hass, [
        (a, assignment("device_tracker.b")), (b, assignment("device_tracker.a")),
    ])
    assert [values["homeoffice_device"] for _, values in swaps] == [["device_tracker.b"], ["device_tracker.a"]]
    with pytest.raises(ValueError, match="Konflikt"):
        flows["backup_restore_options"](hass, [
            (a, assignment("device_tracker.b")), (b, assignment("device_tracker.b")),
        ])
    assert a.options["homeoffice_device"] == "device_tracker.a"
    modern = {"person_settings": {
        "homeoffice_method": "reachability",
        "homeoffice_device": ["device_tracker.a", "device_tracker.lan", "device_tracker.a"],
        "force_entity_reachability": ["device_tracker.lan"],
    }}
    values = flows["backup_restore_options"](hass, [(a, modern)])[0][1]
    assert values["homeoffice_device"] == ["device_tracker.a", "device_tracker.lan"]
    assert values["force_entity_reachability"] == ["device_tracker.lan"]
    old = assignment("device_tracker.a")
    old["person_settings"]["force_entity_reachability"] = True
    values = flows["backup_restore_options"](hass, [(a, old)])[0][1]
    assert values["homeoffice_device"] == values["force_entity_reachability"] == ["device_tracker.a"]

    assert b.options == {}
