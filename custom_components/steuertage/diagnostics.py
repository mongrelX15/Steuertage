"""Build a read-only, allowlisted snapshot for a manually shared error report."""
from __future__ import annotations

import re
from collections.abc import Iterable
from math import isfinite

from .const import DETECTION_INTERVAL_SECONDS, PANEL_VERSION
from .logic import WEEKDAYS
from .reachability import ATTRIBUTE_GRACE, PROBE_INTERVAL, UNCONFIRMED_LIMIT

FORMAT_VERSION = 1
VERSION = re.compile(r"[0-9]{1,4}\.[0-9]{1,2}\.[0-9]{1,3}(?:-?(?:dev\.?|beta\.|b|rc\.?|a)[0-9]{1,6})?")
ENTITY_DOMAINS = {
    "person", "zone", "device_tracker", "binary_sensor", "input_boolean",
    "switch", "light", "calendar",
}
HOME_OFFICE_METHODS = {"reachability", "combined", "signal", "legacy"}
AUTOMATIC_TYPES = {"no_work", "tracking", "office", "home_office", "office_and_home_office", "needs_review"}
DETECTION_REASONS = {
    "homeoffice_disabled", "not_evaluated", "signal_active", "signal_inactive",
    "legacy_signal_active", "legacy_signal_inactive", "legacy_signal_unavailable",
    "person_unavailable", "home_zone_unavailable", "person_outside_home_zone",
    "device_unavailable", "device_outside_home_zone", "person_and_device_in_home_zone",
    "device_reachable", "device_unreachable",
}
PROBE_ISSUES = {"address_missing", "address_changed", "probe_unavailable", "unconfirmed"}


def _choice(value, choices):
    return value if type(value) is str and value in choices else None


def _boolean(value):
    return value if type(value) is bool else None


def _seconds(value):
    if type(value) in (int, float) and 0 <= value <= 2**31 - 1 and isfinite(value):
        return round(value)
    return None


def _version(value):
    return value if type(value) is str and VERSION.fullmatch(value) else None


class _Sources:
    """Assign synthetic HA identifiers using a map that stays in memory."""

    def __init__(self):
        self.by_entity = {}
        self.availability = {}

    def reference(self, entity_id, states, default_domain):
        if type(entity_id) is not str or not entity_id:
            return None
        if entity_id in self.by_entity:
            return self.by_entity[entity_id]
        domain = _choice(entity_id.partition(".")[0], ENTITY_DOMAINS) or default_domain
        reference = f"{domain}.diagnostic_{len(self.by_entity) + 1}"
        state = states.get(entity_id)
        state_code = _choice(state.state, {"unknown", "unavailable"}) if state is not None else "missing"
        self.by_entity[entity_id] = reference
        self.availability[reference] = state_code or "available"
        return reference


def _profile(coordinator, sources, number):
    states = coordinator.hass.states

    def ref(entity_id, default_domain):
        return sources.reference(entity_id, states, default_domain)

    settings = {
        "person_entity": ref(coordinator.person_entity, "person"),
        "office_zone": [ref(zone, "zone") for zone in coordinator.office_zone_entities],
        "work_calendar": ref(coordinator.work_calendar_entity, "calendar"),
        "home_zone": ref(coordinator.home_zone_entity, "zone"),
        "homeoffice_enabled": _boolean(coordinator.homeoffice_enabled),
        "homeoffice_method": _choice(coordinator.homeoffice_method, HOME_OFFICE_METHODS),
        "homeoffice_device": [],
        "force_entity_reachability": [],
        "homeoffice_signal": ref(coordinator.homeoffice_signal, "binary_sensor"),
        "work_signal": ref(coordinator.legacy_signal_entity, "binary_sensor"),
        "regular_workdays": [
            day for day in WEEKDAYS
            if coordinator.regular_workdays is None or day in coordinator.regular_workdays
        ],
    }
    threshold = _seconds(coordinator.threshold_seconds)
    settings["threshold_hours"] = threshold / 3600 if threshold is not None else None
    computers = []
    for entity_id, probe in coordinator.computer_probes.items():
        reference = ref(entity_id, "device_tracker")
        settings["homeoffice_device"].append(reference)
        forced = probe.force_entity is True
        if forced:
            settings["force_entity_reachability"].append(reference)

        _, valid, _, reachable = coordinator._computer_entity_signal(probe)
        computers.append({
            "entity": reference,
            "method": "icmp" if probe.active else "entity",
            "uses_entity_fallback": not forced and not probe.active,
            "reachable": _boolean(reachable) if valid else None,
            "issue": _choice(probe.issue, PROBE_ISSUES),
        })

    data = coordinator.data or {}
    inputs = coordinator._detection_inputs
    reachability = coordinator._reachability_duration()
    return {
        "id": f"profile_{number}",
        "settings": settings,
        "detection": {
            "evaluated": coordinator._last_update is not None,
            "threshold_seconds": threshold,
            "automatic_day_type": _choice(data.get("automatic_day_type"), AUTOMATIC_TYPES),
            "manual_override_active": bool(data.get("manual_override")),
            "mixed_day": _boolean(data.get("mixed_day")),
            "reason": _choice(data.get("homeoffice_reason"), DETECTION_REASONS),
            "inputs": {
                key: _boolean(inputs[key])
                for key in ("home_zone", "work_status", "computer")
                if key in inputs
            },
            "office": {
                "seconds": _seconds(data.get("office_seconds")),
                "active": _boolean(data.get("office_active")),
                "valid": _boolean(data.get("office_source_valid")),
            },
            "homeoffice": {
                "seconds": _seconds(data.get("homeoffice_seconds")),
                "active": _boolean(data.get("homeoffice_active")),
                "valid": _boolean(data.get("homeoffice_source_valid")),
                "reachability_seconds": (
                    _seconds(reachability.total_seconds()) if reachability is not None else None
                ),
            },
            "computers": computers,
        },
    }


def build_diagnostics(coordinators: Iterable, home_assistant_version: str) -> dict:
    """Read effective settings and detection signals without refreshing or saving."""
    sources = _Sources()
    profiles = [
        _profile(coordinator, sources, number)
        for number, coordinator in enumerate(coordinators, 1)
    ]
    return {
        "format_version": FORMAT_VERSION,
        "system": {
            "steuertage_version": _version(PANEL_VERSION),
            "home_assistant_version": _version(home_assistant_version),
        },
        "timing": {
            "detection_interval_seconds": DETECTION_INTERVAL_SECONDS,
            "icmp_interval_seconds": PROBE_INTERVAL,
            "icmp_address_grace_seconds": ATTRIBUTE_GRACE,
            "icmp_unconfirmed_limit": UNCONFIRMED_LIMIT,
        },
        "profiles": profiles,
        "sources": sources.availability,
    }
