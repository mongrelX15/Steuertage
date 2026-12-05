"""Config flow for Steuertage."""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

import probatio
import voluptuous as vol
from homeassistant import config_entries
from homeassistant.data_entry_flow import section
from homeassistant.helpers import selector
from homeassistant.helpers.selector import NumberSelectorMode

from .const import (
    CONF_DEVICE_TRACKER,
    CONF_FORCE_ENTITY_REACHABILITY,
    CONF_HA_USER_ID,
    CONF_HOLIDAY_COUNTRY,
    CONF_HOLIDAY_SUBDIVISION,
    CONF_SHOW_HOLIDAYS,
    CONF_HOME_OFFICE_ENABLED,
    CONF_HOME_ZONE,
    CONF_OFFICE_ZONE,
    CONF_PERSON,
    CONF_THRESHOLD_HOURS,
    CONF_THRESHOLD_MINUTES,
    CONF_WORK_CALENDAR,
    CONF_WORK_CALENDAR_ENABLED,
    CONF_WORK_SIGNAL,
    DEFAULT_THRESHOLD_HOURS,
    DOMAIN,
)
from .holiday_dates import supported_countries
from .logic import (
    HINT_DISMISSED, HOME_OFFICE_METHOD, HOME_OFFICE_SIGNAL, METHODS, WEEKDAYS, WORKDAYS,
    find_person_configuration_conflicts, homeoffice_method, normalize_office_zones,
    normalize_computer_entities, entity_only_computers,
)


_SETUP_LINKS = {
    "fritz_url": "https://www.home-assistant.io/integrations/fritz/",
    "unifi_url": "https://www.home-assistant.io/integrations/unifi/",
    "regions_url": "https://pypi.org/project/holidays/#user-content-available-countries",
}


@lru_cache(maxsize=1)
def holiday_region_help() -> dict[str, dict[str, str]]:
    """Read the localized holiday help used by the setup flow."""
    help_by_language = {}
    for language in ("de", "en"):
        path = Path(__file__).with_name("translations") / f"{language}.json"
        translation = json.loads(path.read_text(encoding="utf-8"))
        section = translation["config"]["step"]["user"]["sections"]["holidays"]
        help_by_language[language] = {
            "label": section["data"]["holiday_subdivision"],
            "description": section["data_description"]["holiday_subdivision"],
            "url": _SETUP_LINKS["regions_url"],
        }
    return help_by_language


WORK_STATUS_DOMAINS = ("binary_sensor", "input_boolean", "switch", "light")

_SETUP_SECTIONS = {
    "homeoffice": (CONF_HOME_OFFICE_ENABLED, HOME_OFFICE_METHOD, CONF_HOME_ZONE, CONF_DEVICE_TRACKER, HOME_OFFICE_SIGNAL, CONF_FORCE_ENTITY_REACHABILITY),
    "work_calendar": (CONF_WORK_CALENDAR_ENABLED, CONF_WORK_CALENDAR),
    "holidays": (CONF_SHOW_HOLIDAYS, CONF_HOLIDAY_COUNTRY, CONF_HOLIDAY_SUBDIVISION),
}


def _flatten_setup(values: dict[str, Any]) -> dict[str, Any]:
    return {
        **{key: value for key, value in values.items() if key not in _SETUP_SECTIONS},
        **{key: value for name in _SETUP_SECTIONS for key, value in values.get(name, {}).items()},
    }


def _setup_errors(errors: dict[str, str]) -> dict[str, str]:
    sections_by_field = {
        key: name for name, fields in _SETUP_SECTIONS.items() for key in fields
    }
    section_errors = {}
    for key, error in errors.items():
        section_errors.setdefault(sections_by_field.get(key, key), error)
    return section_errors


def _optional_entity_field(
    fields: dict[Any, Any],
    key: str,
    domain: str | list[str],
    defaults: dict[str, Any],
) -> None:
    """Add an entity selector that stays optional when left blank."""
    default = defaults.get(key)
    marker = probatio.Optional(key, default=default) if default else probatio.Optional(key)
    fields[marker] = selector.EntitySelector(
        selector.EntitySelectorConfig(domain=domain)
    )


def _setup_schema(
    defaults: dict[str, Any] | None = None, *, include_person: bool = True
) -> probatio.Schema:
    """Build the complete one-page setup form."""
    defaults = defaults or {}
    fields: dict[Any, Any] = {}
    sections: dict[str, dict[Any, Any]] = {name: {} for name in _SETUP_SECTIONS}
    root = fields
    if include_person:
        person = defaults.get(CONF_PERSON)
        field = probatio.Required(CONF_PERSON, default=person) if person else probatio.Required(CONF_PERSON)
        fields[field] = selector.EntitySelector(
            selector.EntitySelectorConfig(domain="person")
        )

    fields[probatio.Optional(
        CONF_OFFICE_ZONE,
        default=normalize_office_zones(defaults.get(CONF_OFFICE_ZONE)),
    )] = selector.EntitySelector(selector.EntitySelectorConfig(domain="zone", multiple=True))
    legacy_minutes = defaults.get(CONF_THRESHOLD_MINUTES)
    default_hours = defaults.get(
        CONF_THRESHOLD_HOURS,
        float(legacy_minutes) / 60 if legacy_minutes is not None else DEFAULT_THRESHOLD_HOURS,
    )
    fields[probatio.Required(
        CONF_THRESHOLD_HOURS,
        default=float(default_hours),
    )] = selector.NumberSelector(
        selector.NumberSelectorConfig(
            min=0.5, max=24, step=0.5, mode=NumberSelectorMode.BOX
        )
    )
    root[probatio.Optional(WORKDAYS, default=list(WEEKDAYS) if defaults.get(WORKDAYS) is None else defaults[WORKDAYS])] = selector.SelectSelector(
        selector.SelectSelectorConfig(options=list(WEEKDAYS), multiple=True, translation_key="regular_workdays")
    )
    fields = sections["homeoffice"]
    fields[probatio.Required(
        CONF_HOME_OFFICE_ENABLED,
        default=bool(defaults.get(CONF_HOME_OFFICE_ENABLED, defaults.get(CONF_DEVICE_TRACKER) or defaults.get(CONF_WORK_SIGNAL))),
    )] = selector.BooleanSelector()
    method = homeoffice_method(defaults)
    fields[probatio.Required(HOME_OFFICE_METHOD, default=method)] = selector.SelectSelector(
        selector.SelectSelectorConfig(
            options=[*METHODS, *(["legacy"] if method == "legacy" else [])],
            translation_key="homeoffice_method",
        )
    )
    _optional_entity_field(fields, CONF_HOME_ZONE, "zone", defaults)
    computers = normalize_computer_entities(defaults.get(CONF_DEVICE_TRACKER))
    fields[probatio.Optional(CONF_DEVICE_TRACKER, default=computers)] = selector.EntitySelector(
        selector.EntitySelectorConfig(domain=["device_tracker", "binary_sensor"], multiple=True)
    )
    reachability = defaults.get(CONF_FORCE_ENTITY_REACHABILITY)
    entity_only = entity_only_computers(reachability, computers)
    fields[probatio.Optional(
        CONF_FORCE_ENTITY_REACHABILITY,
        default=reachability is True or (bool(computers) and len(entity_only) == len(computers)),
    )] = selector.BooleanSelector()
    _optional_entity_field(fields, HOME_OFFICE_SIGNAL, list(WORK_STATUS_DOMAINS), defaults)
    fields = sections["work_calendar"]
    fields[probatio.Required(
        CONF_WORK_CALENDAR_ENABLED,
        default=bool(defaults.get(
            CONF_WORK_CALENDAR_ENABLED, bool(defaults.get(CONF_WORK_CALENDAR))
        )),
    )] = selector.BooleanSelector()
    _optional_entity_field(fields, CONF_WORK_CALENDAR, "calendar", defaults)
    fields = sections["holidays"]
    fields[probatio.Optional(
        CONF_SHOW_HOLIDAYS, default=bool(defaults.get(CONF_SHOW_HOLIDAYS))
    )] = selector.BooleanSelector()
    country = defaults.get(CONF_HOLIDAY_COUNTRY)
    country_field = (
        probatio.Optional(CONF_HOLIDAY_COUNTRY, default=country)
        if country
        else probatio.Optional(CONF_HOLIDAY_COUNTRY)
    )
    fields[country_field] = selector.CountrySelector(
        selector.CountrySelectorConfig(countries=sorted(supported_countries()))
    )
    fields[probatio.Optional(
        CONF_HOLIDAY_SUBDIVISION,
        description={"suggested_value": defaults.get(CONF_HOLIDAY_SUBDIVISION) or ""},
    )] = selector.TextSelector()
    for name, fields in sections.items():
        root[probatio.Required(name)] = section(probatio.Schema(fields))
    return probatio.Schema(root)


def _base_schema(
    defaults: dict[str, Any] | None = None, *, include_person: bool = True
) -> vol.Schema:
    """Build the required person, work zone and threshold form."""
    defaults = defaults or {}
    fields: dict[Any, Any] = {}
    if include_person:
        fields[vol.Required(CONF_PERSON)] = selector.EntitySelector(
            selector.EntitySelectorConfig(domain="person")
        )
    fields[vol.Optional(
        CONF_OFFICE_ZONE,
        default=normalize_office_zones(defaults.get(CONF_OFFICE_ZONE)),
    )] = selector.EntitySelector(selector.EntitySelectorConfig(domain="zone", multiple=True))
    legacy_minutes = defaults.get(CONF_THRESHOLD_MINUTES)
    default_hours = defaults.get(
        CONF_THRESHOLD_HOURS,
        float(legacy_minutes) / 60 if legacy_minutes is not None else DEFAULT_THRESHOLD_HOURS,
    )
    fields[vol.Required(
        CONF_THRESHOLD_HOURS,
        default=float(default_hours),
    )] = selector.NumberSelector(
        selector.NumberSelectorConfig(
            min=0.5, max=24, step=0.5, mode=NumberSelectorMode.BOX
        )
    )
    return vol.Schema(fields)


def _homeoffice_schema(
    defaults: dict[str, Any] | None = None,
    *,
    include_legacy_signal: bool = False,
) -> vol.Schema:
    """Build the Homeoffice source form shown only when selected."""
    defaults = defaults or {}
    fields: dict[Any, Any] = {
        vol.Required(
            CONF_HOME_ZONE,
            default=defaults.get(CONF_HOME_ZONE) or "zone.home",
        ): selector.EntitySelector(selector.EntitySelectorConfig(domain="zone")),
        (
            vol.Optional(
                CONF_DEVICE_TRACKER,
                default=defaults.get(CONF_DEVICE_TRACKER) or "",
            )
            if include_legacy_signal
            else vol.Required(
                CONF_DEVICE_TRACKER,
                default=defaults.get(CONF_DEVICE_TRACKER) or "",
            )
        ): selector.EntitySelector(selector.EntitySelectorConfig(domain="device_tracker")),
    }
    if include_legacy_signal:
        fields[vol.Optional(
            CONF_WORK_SIGNAL,
            default=defaults.get(CONF_WORK_SIGNAL) or "",
        )] = selector.EntitySelector(selector.EntitySelectorConfig(domain="binary_sensor"))
    return vol.Schema(fields)


def _work_calendar_schema(defaults: dict[str, Any] | None = None) -> vol.Schema:
    """Build the optional work-calendar form."""
    defaults = defaults or {}
    return vol.Schema({
        vol.Required(
            CONF_WORK_CALENDAR,
            default=defaults.get(CONF_WORK_CALENDAR) or "",
        ): selector.EntitySelector(selector.EntitySelectorConfig(domain="calendar"))
    })


def _configuration(entry) -> dict[str, Any]:
    """Return one entry's effective configuration."""
    return {**entry.data, **entry.options}


def _normalize_base(values: dict[str, Any]) -> dict[str, Any]:
    """Normalize the required fields and legacy options."""
    legacy_minutes = values.pop(CONF_THRESHOLD_MINUTES, None)
    if CONF_THRESHOLD_HOURS not in values:
        values[CONF_THRESHOLD_HOURS] = (
            float(legacy_minutes) / 60
            if legacy_minutes is not None
            else DEFAULT_THRESHOLD_HOURS
        )
    values[CONF_THRESHOLD_HOURS] = max(
        0.5, min(24.0, round(float(values[CONF_THRESHOLD_HOURS]) * 2) / 2)
    )
    values[CONF_HOME_OFFICE_ENABLED] = bool(values.get(
        CONF_HOME_OFFICE_ENABLED, values.get(CONF_DEVICE_TRACKER) or values.get(CONF_WORK_SIGNAL)
    ))
    values[CONF_DEVICE_TRACKER] = normalize_computer_entities(values.get(CONF_DEVICE_TRACKER))
    values[CONF_OFFICE_ZONE] = normalize_office_zones(values.get(CONF_OFFICE_ZONE))
    values[CONF_WORK_CALENDAR_ENABLED] = bool(
        values.get(CONF_WORK_CALENDAR_ENABLED, bool(values.get(CONF_WORK_CALENDAR)))
    )
    # Legacy installations may still contain the old explicit user mapping.
    values[CONF_HA_USER_ID] = None
    for key in (CONF_DEVICE_TRACKER, CONF_HOME_ZONE, CONF_WORK_SIGNAL, CONF_WORK_CALENDAR):
        values[key] = values.get(key) or None
    method = homeoffice_method(values)
    if method != "legacy":
        values[HOME_OFFICE_METHOD] = method
        values[CONF_WORK_SIGNAL] = None
    if method in {"legacy", "signal"}:
        values[CONF_DEVICE_TRACKER] = None
    if method not in {"combined", "signal"}:
        values[HOME_OFFICE_SIGNAL] = None
    if not values[CONF_HOME_OFFICE_ENABLED]:
        values[CONF_HOME_ZONE] = None
        values[CONF_DEVICE_TRACKER] = None
        values[CONF_WORK_SIGNAL] = None
        values[HOME_OFFICE_SIGNAL] = None
    values[CONF_FORCE_ENTITY_REACHABILITY] = entity_only_computers(
        values.get(CONF_FORCE_ENTITY_REACHABILITY), values.get(CONF_DEVICE_TRACKER) or []
    )
    if not values[CONF_WORK_CALENDAR_ENABLED]:
        values[CONF_WORK_CALENDAR] = None
    values[CONF_SHOW_HOLIDAYS] = bool(values.get(CONF_SHOW_HOLIDAYS))
    values[CONF_HOLIDAY_COUNTRY] = (values.get(CONF_HOLIDAY_COUNTRY) or "").strip().upper()
    country = values[CONF_HOLIDAY_COUNTRY]
    subdivision = (values.get(CONF_HOLIDAY_SUBDIVISION) or "").strip()
    if country and subdivision.upper().startswith(country + "-"):
        subdivision = subdivision[len(country) + 1:]
    if subdivision:
        subdivision = next(
            (
                code for code in supported_countries().get(country, [])
                if code.casefold() == subdivision.casefold()
            ),
            subdivision,
        )
    values[CONF_HOLIDAY_SUBDIVISION] = subdivision
    return values


def _base_errors(values: dict[str, Any]) -> dict[str, str]:
    """Require the work zone before offering optional setup."""
    return {}


def _homeoffice_errors(values: dict[str, Any]) -> dict[str, str]:
    """Require a usable Homeoffice source."""
    method = homeoffice_method(values)
    if method not in {*METHODS, "legacy"}:
        return {HOME_OFFICE_METHOD: "invalid_homeoffice_method"}
    errors = {}
    if not values.get(CONF_HOME_ZONE):
        errors[CONF_HOME_ZONE] = "home_zone_required"
    if method == "legacy" and not values.get(CONF_WORK_SIGNAL):
        errors[HOME_OFFICE_METHOD] = "invalid_homeoffice_method"
    if method in {"reachability", "combined"} and not values.get(CONF_DEVICE_TRACKER):
        errors[CONF_DEVICE_TRACKER] = "homeoffice_device_required"
    if method in {"signal", "combined"} and not values.get(HOME_OFFICE_SIGNAL):
        errors[HOME_OFFICE_SIGNAL] = "homeoffice_signal_required"
    elif method in {"signal", "combined"} and (
        values[HOME_OFFICE_SIGNAL].partition(".")[0] not in WORK_STATUS_DOMAINS
    ):
        errors[HOME_OFFICE_SIGNAL] = "homeoffice_signal_invalid"
    return errors


def _feature_errors(values: dict[str, Any]) -> dict[str, str]:
    """Validate optional features only when enabled."""
    days = values.get(WORKDAYS)
    if days is not None and (not isinstance(days, list) or any(day not in WEEKDAYS for day in days)):
        return {WORKDAYS: "invalid_workdays"}
    if values.get(CONF_HOME_OFFICE_ENABLED):
        errors = _homeoffice_errors(values)
        if errors:
            return errors
    if values.get(CONF_WORK_CALENDAR_ENABLED) and not values.get(CONF_WORK_CALENDAR):
        return {CONF_WORK_CALENDAR: "work_calendar_required"}
    if values[CONF_SHOW_HOLIDAYS]:
        subdivisions = supported_countries().get(values[CONF_HOLIDAY_COUNTRY])
        if subdivisions is None:
            return {CONF_HOLIDAY_COUNTRY: "holiday_country_required"}
        subdivision = values[CONF_HOLIDAY_SUBDIVISION]
        if subdivision and subdivision not in subdivisions:
            return {CONF_HOLIDAY_SUBDIVISION: "holiday_subdivision_invalid"}
    return {}


def _find_conflicts(hass, values: dict[str, Any], *, exclude_entry_id: str | None = None) -> set[str]:
    """Prevent ambiguous person and tracker assignments."""
    configurations = [
        {"entry_id": entry.entry_id, "values": _configuration(entry)}
        for entry in hass.config_entries.async_entries(DOMAIN)
    ]
    return find_person_configuration_conflicts(
        values, configurations, exclude_entry_id=exclude_entry_id
    )


PERSON_SETTINGS = {
    CONF_OFFICE_ZONE, CONF_THRESHOLD_HOURS, CONF_HOME_OFFICE_ENABLED, CONF_HOME_ZONE,
    CONF_DEVICE_TRACKER, HOME_OFFICE_METHOD, HOME_OFFICE_SIGNAL, WORKDAYS,
    CONF_WORK_CALENDAR_ENABLED, CONF_WORK_CALENDAR, CONF_SHOW_HOLIDAYS,
    CONF_HOLIDAY_COUNTRY, CONF_HOLIDAY_SUBDIVISION, HINT_DISMISSED, CONF_FORCE_ENTITY_REACHABILITY,
}


def person_settings(entry):
    """Return editable values without exposing immutable person identity."""
    current = _configuration(entry)
    normalized = _normalize_base(dict(current))
    normalized[HINT_DISMISSED] = bool(normalized.get(HINT_DISMISSED))
    return {**{key: normalized.get(key) for key in PERSON_SETTINGS},
            HOME_OFFICE_METHOD: homeoffice_method(current)}


def validate_person_settings(hass, entry, updates, *, check_conflicts=True):
    """Use the same normalization, feature and conflict checks in both editors."""
    current = _configuration(entry)
    raw = {**current, **updates}
    if raw.get(HOME_OFFICE_METHOD) == "legacy" and not raw.get(CONF_WORK_SIGNAL):
        return {}, {HOME_OFFICE_METHOD: "invalid_homeoffice_method"}
    values = _normalize_base(raw)
    errors = _base_errors(values) or _feature_errors(values)
    if not errors and check_conflicts:
        errors = {key: key for key in _find_conflicts(hass, values, exclude_entry_id=entry.entry_id)}
    values.pop(CONF_PERSON, None)
    return values, errors


def validate_panel_settings(updates):
    """Reject malformed websocket payloads before normalizing them."""
    def entity(domain):
        return vol.Match(r"^" + domain + r"\.[a-z0-9_]+$")

    computer = vol.Any(entity("device_tracker"), entity("binary_sensor"))
    return vol.Schema({
        CONF_OFFICE_ZONE: [entity("zone")],
        CONF_THRESHOLD_HOURS: vol.All(vol.Coerce(float), vol.Range(min=0.5, max=24)),
        CONF_HOME_OFFICE_ENABLED: bool,
        CONF_HOME_ZONE: vol.Any(None, entity("zone")),
        CONF_DEVICE_TRACKER: vol.Any(None, computer, [computer]),
        CONF_FORCE_ENTITY_REACHABILITY: vol.Any(bool, [computer]),
        HOME_OFFICE_METHOD: vol.In((*METHODS, "legacy")),
        HOME_OFFICE_SIGNAL: vol.Any(None, *(entity(domain) for domain in WORK_STATUS_DOMAINS)),
        WORKDAYS: vol.Any(None, [vol.In(WEEKDAYS)]),
        CONF_WORK_CALENDAR_ENABLED: bool,
        CONF_WORK_CALENDAR: vol.Any(None, entity("calendar")),
        CONF_SHOW_HOLIDAYS: bool,
        CONF_HOLIDAY_COUNTRY: str,
        CONF_HOLIDAY_SUBDIVISION: str,
        HINT_DISMISSED: bool,
    })(updates)


def backup_person_settings(entry):
    """Export the effective settings, including legacy sources and exact thresholds."""
    current = _configuration(entry)
    hours = current.get(CONF_THRESHOLD_HOURS)
    if hours is None:
        hours = float(current.get(CONF_THRESHOLD_MINUTES, DEFAULT_THRESHOLD_HOURS * 60)) / 60
    hours = max(0.5, min(24.0, float(hours)))
    normalized = _normalize_base({**current, CONF_THRESHOLD_HOURS: hours})
    settings = {key: normalized.get(key) for key in PERSON_SETTINGS}
    settings[HOME_OFFICE_METHOD] = homeoffice_method(current)
    settings[HINT_DISMISSED] = bool(current.get(HINT_DISMISSED))
    settings[CONF_THRESHOLD_HOURS] = hours
    if settings[HOME_OFFICE_METHOD] == "legacy":
        settings[CONF_WORK_SIGNAL] = current.get(CONF_WORK_SIGNAL)
    return settings


def backup_restore_options(hass, operations):
    """Validate all proposed options against the final set of person configurations."""
    options = []
    for coordinator, person in operations:
        if "person_settings" not in person:
            continue
        entry = hass.config_entries.async_get_entry(coordinator.entry_id)
        if entry is None or entry.domain != DOMAIN:
            raise ValueError("Keine passende Steuertage-Person gefunden.")
        raw = person["person_settings"]
        if not isinstance(raw, dict):
            raise ValueError("Ungültige Personeneinstellungen in der Sicherung.")
        updates = validate_panel_settings({key: value for key, value in raw.items() if key != CONF_WORK_SIGNAL})
        if CONF_WORK_SIGNAL in raw:
            updates[CONF_WORK_SIGNAL] = vol.Match(r"^binary_sensor\.[a-z0-9_]+$")(raw[CONF_WORK_SIGNAL])
        values, errors = validate_person_settings(hass, entry, updates, check_conflicts=False)
        if errors:
            raise ValueError("Ungültige Personeneinstellungen: " + ", ".join(sorted(errors.values())))
        if CONF_THRESHOLD_HOURS in updates:
            values[CONF_THRESHOLD_HOURS] = updates[CONF_THRESHOLD_HOURS]
        options.append((entry, values))

    replacements = {entry.entry_id: values for entry, values in options}
    configurations = [
        {"entry_id": entry.entry_id, "values": {**entry.data, **replacements[entry.entry_id]}}
        if entry.entry_id in replacements else {"entry_id": entry.entry_id, "values": _configuration(entry)}
        for entry in hass.config_entries.async_entries(DOMAIN)
    ]
    for entry, values in options:
        errors = find_person_configuration_conflicts(
            {**entry.data, **values}, configurations, exclude_entry_id=entry.entry_id,
        )
        if errors:
            raise ValueError("Konflikt in den gesicherten Personeneinstellungen: " + ", ".join(sorted(errors)))
    return options


def _submitted_person_setup(values, current=None):
    """Keep the original submission for display and clear omitted sources."""
    submitted = _flatten_setup(values)
    current = current or {}
    reachability = submitted.get(CONF_FORCE_ENTITY_REACHABILITY, False)
    if reachability is False:
        # Turning off the global switch restores automatic checks. An existing
        # per-computer mix is edited in the work profile and survives this form.
        computers = normalize_computer_entities(current.get(CONF_DEVICE_TRACKER))
        entity_only = entity_only_computers(current.get(CONF_FORCE_ENTITY_REACHABILITY), computers)
        if len(entity_only) < len(computers):
            reachability = entity_only_computers(
                entity_only, normalize_computer_entities(submitted.get(CONF_DEVICE_TRACKER))
            )
    return {
        **current,
        **submitted,
        **{key: submitted.get(key) for key in (CONF_HOME_ZONE, CONF_DEVICE_TRACKER, HOME_OFFICE_SIGNAL)},
        CONF_FORCE_ENTITY_REACHABILITY: reachability,
    }


class _PersonSetupForm:
    """Share the native one-page form between setup and options."""

    def _show_person_setup(self, defaults, errors=None):
        return self.async_show_form(
            step_id=self._person_setup_step,
            description_placeholders=_SETUP_LINKS,
            data_schema=_setup_schema(defaults, include_person=self._person_setup_step == "user"),
            errors=_setup_errors(errors or {}),
        )


class WorklogConfigFlow(_PersonSetupForm, config_entries.ConfigFlow, domain=DOMAIN):
    """Set up one independently tracked person."""

    VERSION = 2
    _person_setup_step = "user"

    async def async_step_user(self, user_input=None):
        await self.hass.async_add_executor_job(supported_countries)
        if user_input is None:
            return self._show_person_setup({})
        return await self._save_person_setup(_submitted_person_setup(user_input))

    async def _save_person_setup(self, draft):
        values = _normalize_base(dict(draft))
        errors = _base_errors(values) or _feature_errors(values)
        if not errors:
            self._person_entity = values[CONF_PERSON]
            await self.async_set_unique_id(self._person_entity)
            self._abort_if_unique_id_configured()
            errors = {key: key for key in _find_conflicts(self.hass, values)}
        if errors:
            return self._show_person_setup(draft, errors)
        self._draft_config = values
        return await self.async_step_finish()

    async def async_step_features(self, user_input: dict[str, Any] | None = None):
        """Offer optional features explicitly instead of implying inline fields."""
        options = ["basics", "homeoffice", "work_calendar"]
        if self._draft_config.get(CONF_HOME_OFFICE_ENABLED):
            options.append("disable_homeoffice")
        if self._draft_config.get(CONF_WORK_CALENDAR_ENABLED):
            options.append("disable_work_calendar")
        options.append("finish")
        return self.async_show_menu(step_id="features", menu_options=options)

    async def async_step_basics(self, user_input: dict[str, Any] | None = None):
        """Return to and update the required setup details."""
        errors: dict[str, str] = {}
        if user_input is not None:
            values = _normalize_base({**self._draft_config, **user_input})
            errors = _base_errors(values)
            if not errors:
                person_entity = values[CONF_PERSON]
                errors = {key: key for key in _find_conflicts(self.hass, values)}
                if not errors:
                    await self.async_set_unique_id(person_entity)
                    self._person_entity = person_entity
                    self._draft_config.update(values)
                    return await self.async_step_features()
        return self.async_show_form(
            step_id="basics",
            data_schema=_base_schema({**self._draft_config, **(user_input or {})}),
            errors=errors,
        )

    async def async_step_homeoffice(self, user_input: dict[str, Any] | None = None):
        """Configure Homeoffice only after the user selects that feature."""
        errors: dict[str, str] = {}
        if user_input is not None:
            values = {**self._draft_config, **{k: v or None for k, v in user_input.items()}}
            errors = _homeoffice_errors(values)
            if not errors:
                self._draft_config.update({
                    CONF_HOME_OFFICE_ENABLED: True,
                    CONF_HOME_ZONE: values.get(CONF_HOME_ZONE),
                    CONF_DEVICE_TRACKER: values.get(CONF_DEVICE_TRACKER),
                    CONF_WORK_SIGNAL: values.get(CONF_WORK_SIGNAL),
                })
                errors = {key: key for key in _find_conflicts(self.hass, self._draft_config)}
            if not errors:
                return await self.async_step_features()
        return self.async_show_form(
            step_id="homeoffice",
            data_schema=_homeoffice_schema(user_input),
            errors=errors,
        )

    async def async_step_work_calendar(self, user_input: dict[str, Any] | None = None):
        """Configure a work calendar only after the user selects that feature."""
        errors: dict[str, str] = {}
        if user_input is not None:
            calendar_entity = user_input.get(CONF_WORK_CALENDAR) or None
            if not calendar_entity:
                errors[CONF_WORK_CALENDAR] = "work_calendar_required"
            else:
                self._draft_config[CONF_WORK_CALENDAR_ENABLED] = True
                self._draft_config[CONF_WORK_CALENDAR] = calendar_entity
                return await self.async_step_features()
        return self.async_show_form(
            step_id="work_calendar",
            data_schema=_work_calendar_schema(user_input),
            errors=errors,
        )

    async def async_step_disable_homeoffice(self, user_input: dict[str, Any] | None = None):
        """Remove Homeoffice sources from the initial setup."""
        self._draft_config.update({
            CONF_HOME_OFFICE_ENABLED: False,
            CONF_HOME_ZONE: None,
            CONF_DEVICE_TRACKER: None,
            CONF_WORK_SIGNAL: None,
        })
        return await self.async_step_features()

    async def async_step_disable_work_calendar(self, user_input: dict[str, Any] | None = None):
        """Remove the work calendar from the initial setup."""
        self._draft_config[CONF_WORK_CALENDAR_ENABLED] = False
        self._draft_config[CONF_WORK_CALENDAR] = None
        return await self.async_step_features()

    async def async_step_finish(self, user_input: dict[str, Any] | None = None):
        """Finish setup with the selected optional features."""
        self._draft_config.setdefault(CONF_HOME_OFFICE_ENABLED, False)
        self._draft_config.setdefault(CONF_WORK_CALENDAR_ENABLED, False)
        self._draft_config.setdefault(CONF_HOME_ZONE, None)
        self._draft_config.setdefault(CONF_DEVICE_TRACKER, None)
        self._draft_config.setdefault(CONF_WORK_SIGNAL, None)
        self._draft_config.setdefault(CONF_WORK_CALENDAR, None)
        state = self.hass.states.get(self._person_entity)
        title = (
            state.attributes.get("friendly_name", self._person_entity)
            if state else self._person_entity
        )
        return self.async_create_entry(
            title=f"Steuertage – {title}", data=self._draft_config
        )

    @staticmethod
    def async_get_options_flow(config_entry):
        """Return the options flow."""
        return WorklogOptionsFlow()


class WorklogOptionsFlow(_PersonSetupForm, config_entries.OptionsFlow):
    """Update required settings and manage optional feature steps."""

    _person_setup_step = "init"

    async def async_step_init(self, user_input=None):
        await self.hass.async_add_executor_job(supported_countries)
        current = _configuration(self.config_entry)
        if user_input is None:
            return self._show_person_setup(current)
        draft = _submitted_person_setup(user_input, current)
        draft[CONF_OFFICE_ZONE] = user_input.get(CONF_OFFICE_ZONE, [])
        draft[CONF_HOLIDAY_SUBDIVISION] = user_input.get("holidays", {}).get(CONF_HOLIDAY_SUBDIVISION, "")
        return await self._save_person_setup(draft)

    async def _save_person_setup(self, draft):
        values, errors = validate_person_settings(self.hass, self.config_entry, draft)
        if errors:
            return self._show_person_setup(draft, errors)
        return self.async_create_entry(title="", data=values)

    async def async_step_manage(self, user_input: dict[str, Any] | None = None):
        """Show optional features and explicit disable actions."""
        options = ["homeoffice", "work_calendar"]
        if self._draft_config.get(CONF_HOME_OFFICE_ENABLED):
            options.append("disable_homeoffice")
        if self._draft_config.get(CONF_WORK_CALENDAR_ENABLED):
            options.append("disable_work_calendar")
        options.append("finish")
        return self.async_show_menu(step_id="manage", menu_options=options)

    async def async_step_homeoffice(self, user_input: dict[str, Any] | None = None):
        """Configure or enable Homeoffice detection."""
        current = _configuration(self.config_entry)
        include_legacy = bool(current.get(CONF_WORK_SIGNAL))
        errors: dict[str, str] = {}
        if user_input is not None:
            values = {**self._draft_config, **{k: v or None for k, v in user_input.items()}}
            errors = _homeoffice_errors(values)
            if not errors:
                self._draft_config.update({
                    CONF_HOME_OFFICE_ENABLED: True,
                    CONF_HOME_ZONE: values.get(CONF_HOME_ZONE),
                    CONF_DEVICE_TRACKER: values.get(CONF_DEVICE_TRACKER),
                    CONF_WORK_SIGNAL: values.get(CONF_WORK_SIGNAL),
                })
                errors = {key: key for key in _find_conflicts(
                    self.hass, self._draft_config,
                    exclude_entry_id=self.config_entry.entry_id
                )}
            if not errors:
                return await self.async_step_manage()
        return self.async_show_form(
            step_id="homeoffice",
            data_schema=_homeoffice_schema(
                {**self._draft_config, **(user_input or {})},
                include_legacy_signal=include_legacy,
            ),
            errors=errors,
        )

    async def async_step_work_calendar(self, user_input: dict[str, Any] | None = None):
        """Configure or enable the work calendar."""
        errors: dict[str, str] = {}
        if user_input is not None:
            calendar_entity = user_input.get(CONF_WORK_CALENDAR) or None
            if not calendar_entity:
                errors[CONF_WORK_CALENDAR] = "work_calendar_required"
            else:
                self._draft_config[CONF_WORK_CALENDAR_ENABLED] = True
                self._draft_config[CONF_WORK_CALENDAR] = calendar_entity
                return await self.async_step_manage()
        return self.async_show_form(
            step_id="work_calendar",
            data_schema=_work_calendar_schema(
                {**self._draft_config, **(user_input or {})}
            ),
            errors=errors,
        )

    async def async_step_disable_homeoffice(self, user_input: dict[str, Any] | None = None):
        """Disable Homeoffice and clear its sources."""
        self._draft_config.update({
            CONF_HOME_OFFICE_ENABLED: False,
            CONF_HOME_ZONE: None,
            CONF_DEVICE_TRACKER: None,
            CONF_WORK_SIGNAL: None,
        })
        return await self.async_step_manage()

    async def async_step_disable_work_calendar(self, user_input: dict[str, Any] | None = None):
        """Disable the work calendar and clear its selection."""
        self._draft_config[CONF_WORK_CALENDAR_ENABLED] = False
        self._draft_config[CONF_WORK_CALENDAR] = None
        return await self.async_step_manage()

    async def async_step_finish(self, user_input: dict[str, Any] | None = None):
        """Save all option changes."""
        errors = {key: key for key in _find_conflicts(
            self.hass, self._draft_config,
            exclude_entry_id=self.config_entry.entry_id
        )}
        if errors:
            return self.async_show_form(
                step_id="init",
                description_placeholders=_SETUP_LINKS,
                data_schema=_base_schema(self._draft_config, include_person=False),
                errors=errors,
            )
        values = dict(self._draft_config)
        values.pop(CONF_PERSON, None)
        return self.async_create_entry(title="", data=values)
