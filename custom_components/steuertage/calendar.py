"""Read-only daily work-day history calendar."""
from __future__ import annotations

import json
from datetime import date, datetime, time, timedelta
from typing import Any

from homeassistant.components.calendar import CalendarEntity, CalendarEvent
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity
from homeassistant.util import dt as dt_util

from .const import (
    CONF_HOLIDAY_COUNTRY,
    CONF_HOLIDAY_SUBDIVISION,
    CONF_SHOW_HOLIDAYS,
    DOMAIN,
    PANEL_VERSION,
)
from .coordinator import WorklogCoordinator
from .logic import automatic_mixed_day, primary_day_type

DAY_LABELS = {
    "no_work": "Kein Arbeitstag",
    "tracking": "Erkennung läuft",
    "home_office": "Homeoffice-Tag",
    "office": "Arbeitsstätte",
    "office_and_home_office": "Arbeitsstätte + Homeoffice",
    "needs_review": "Bitte prüfen",
    "business_trip": "Dienstreise",
    "vacation": "Urlaub",
    "sick_leave": "Krankheit",
}


async def async_setup_entry(
    hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    """Create one daily history calendar per person."""
    coordinator: WorklogCoordinator = hass.data[DOMAIN][entry.entry_id]
    async_add_entities([WorklogCalendar(coordinator, entry)])


class WorklogCalendar(CoordinatorEntity[WorklogCoordinator], CalendarEntity):
    """Expose one all-day event for every tracked date."""

    _attr_has_entity_name = True
    _attr_name = "Arbeitskalender"
    _attr_icon = "mdi:calendar-month"

    def __init__(self, coordinator: WorklogCoordinator, entry: ConfigEntry) -> None:
        super().__init__(coordinator)
        settings = {**entry.data, **entry.options}
        self._holiday_country = (
            settings.get(CONF_HOLIDAY_COUNTRY) if settings.get(CONF_SHOW_HOLIDAYS) else None
        )
        self._holiday_subdivision = (
            settings.get(CONF_HOLIDAY_SUBDIVISION) if self._holiday_country else None
        )
        self._attr_unique_id = f"{entry.entry_id}_work_calendar"
        self._published_event = None
        self._published_revision = None
        self._published_reachability = None
        self._published_progress = None
        self._published_homeoffice = None
        self._attr_device_info = {
            "identifiers": {(DOMAIN, entry.entry_id)},
            "name": f"Steuertage – {coordinator.person_name}",
            "manufacturer": "Steuertage",
            "model": "Steuertage",
        }

    def _handle_coordinator_update(self) -> None:
        """Notify calendar subscribers only when visible calendar data changes."""
        current_event = self.event
        revision = self.coordinator.calendar_revision
        reachability = self.coordinator.reachability_diagnostics()
        progress = self.coordinator.detection_progress()
        diagnostics_changed = (reachability, progress) != (self._published_reachability, self._published_progress)
        self._published_reachability, self._published_progress = reachability, progress
        homeoffice = self.coordinator.homeoffice_diagnostics()
        diagnostics_changed = diagnostics_changed or homeoffice != self._published_homeoffice
        self._published_homeoffice = homeoffice
        if (current_event, revision) == (self._published_event, self._published_revision):
            if diagnostics_changed:
                self.async_write_ha_state()
            return
        self._published_event, self._published_revision = current_event, revision
        super()._handle_coordinator_update()

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        """Expose the panel's calendar-to-person mapping."""
        person_state = self.hass.states.get(self.coordinator.person_entity)
        return {
            "worklog_backend_version": PANEL_VERSION,
            "worklog_person_entity": self.coordinator.person_entity,
            "worklog_person_name": self.coordinator.person_name,
            "worklog_user_id": (
                person_state.attributes.get("user_id") if person_state else None
            ),
            "worklog_entry_id": self.coordinator.entry_id,
            "worklog_home_zone_entity": self.coordinator.home_zone_entity,
            "worklog_office_zone_entity": self.coordinator.office_zone_entities[0] if self.coordinator.office_zone_entities else None,
            "worklog_office_zone_entities": self.coordinator.office_zone_entities,
            "worklog_office_sites": self.coordinator.panel_office_sites(),
            "worklog_device_tracker": self.coordinator.homeoffice_device_entity,
            "worklog_device_trackers": list(getattr(self.coordinator, "computer_probes", {})),
            "worklog_computer_reachability": self.coordinator.reachability_diagnostics(),
            "worklog_homeoffice_diagnostics": self.coordinator.homeoffice_diagnostics(),
            "worklog_detection_progress": self.coordinator.detection_progress(),
            "worklog_homeoffice_signal": self.coordinator.homeoffice_signal,
            "worklog_legacy_signal": self.coordinator.legacy_signal_entity,
            "worklog_threshold_hours": self.coordinator.threshold_hours,
            "worklog_threshold_minutes": self.coordinator.threshold_minutes,
            "worklog_regular_workdays": self.coordinator.regular_workdays,
            "worklog_homeoffice_enabled": self.coordinator.homeoffice_enabled,
            "worklog_homeoffice_method": (
                "legacy" if getattr(self.coordinator, "legacy_mode", False)
                else method if (method := getattr(self.coordinator, "homeoffice_method", None)) in {"signal", "combined"}
                else "reachability"
            ),
            "worklog_homeoffice_years": self.coordinator.homeoffice_years(),
            "worklog_work_calendar_entity": self.coordinator.work_calendar_entity,
            "worklog_holiday_country": self._holiday_country,
            "worklog_holiday_subdivision": self._holiday_subdivision,
        }

    @property
    def event(self) -> CalendarEvent | None:
        """Return today's all-day calendar event."""
        today = dt_util.now().date()
        record = self._record_for_day(today)
        if record is None:
            return None
        return self._event_for_day(today, record)

    def _record_for_day(self, day: date) -> dict[str, Any] | None:
        """Return live data for today and stored data for previous days."""
        stored = self.coordinator._history.get(day.isoformat(), {})
        if day.isoformat() == self.coordinator.data["date"]:
            return {**self.coordinator.data, **{key: stored[key] for key in (
                "reachability_review", "change_history"
            ) if key in stored}}
        return self.coordinator._history.get(day.isoformat())

    @staticmethod
    def _event_for_day(day: date, record: dict[str, Any], *, include_recorded_times: bool = False) -> CalendarEvent | None:
        """Create an all-day event including the full manual-change history."""
        day_type = record.get("day_type", "needs_review")
        # A future automatic date with no recorded signal has not yet been
        # classified. An explicit manual 'no_work' remains a calendar event.
        if (
            day > dt_util.now().date()
            and record.get("manual_override") is None
            and day_type == "no_work"
            and not record.get("office_seconds", 0)
            and not record.get("homeoffice_seconds", 0)
        ):
            return None
        automatic = record.get("automatic_day_type", day_type)
        manual_override = record.get("manual_override")
        mixed_day = (
            manual_override == "office_and_home_office"
            if manual_override
            else day_type in {"office", "home_office", "office_and_home_office"}
            and automatic_mixed_day(record)
        )
        show_sites = (
            manual_override in {"office", "office_and_home_office"} if manual_override
            else day_type in {"office", "office_and_home_office"} or mixed_day
        )
        day_type = primary_day_type(day_type, record)
        automatic = primary_day_type(automatic, record)
        summary = DAY_LABELS.get(day_type, DAY_LABELS["needs_review"])
        automatic_summary = DAY_LABELS.get(automatic, DAY_LABELS["needs_review"])
        description = f"Automatische Tageserkennung: {automatic_summary}."
        if mixed_day:
            description += "\nSTEUERTAGE_MIXED:true"
            description += f"\nSTEUERTAGE_PRIMARY:{day_type}"
        if manual_override:
            description += f" Manuell geändert zu: {summary}."
        if record.get("reachability_review") and not manual_override:
            description += "\nSTEUERTAGE_REVIEW:reachability"
        site_ids = record.get("office_site_ids", [])
        if show_sites and site_ids:
            description += "\nSTEUERTAGE_SITES:" + json.dumps(site_ids, ensure_ascii=False, separators=(",", ":"))
        change_history = record.get("change_history", [])
        if change_history:
            description += "\nSTEUERTAGE_HISTORY:" + json.dumps(
                change_history, ensure_ascii=False, separators=(",", ":")
            )
        if include_recorded_times and not manual_override:
            times = {key: record[key] for key in ("office_seconds", "homeoffice_seconds", "office_site_seconds")
                     if record.get(key)}
            if times:
                description += "\nSTEUERTAGE_TIMES:" + json.dumps(times, separators=(",", ":"))
        return CalendarEvent(
            start=day,
            end=day + timedelta(days=1),
            summary=summary,
            description=description,
        )

    async def async_get_events(
        self,
        hass: HomeAssistant,
        start_date: datetime,
        end_date: datetime,
    ) -> list[CalendarEvent]:
        """Return history events overlapping the requested range."""
        records = dict(self.coordinator._history)
        today = dt_util.now().date()
        current = self._record_for_day(today)
        if current is not None:
            records[today.isoformat()] = current

        events: list[CalendarEvent] = []
        for day_string, record in records.items():
            try:
                day = date.fromisoformat(day_string)
            except ValueError:
                continue
            local_start = datetime.combine(day, time.min, tzinfo=start_date.tzinfo)
            local_end = datetime.combine(
                day + timedelta(days=1), time.min, tzinfo=start_date.tzinfo
            )
            if local_end > start_date and local_start < end_date:
                event = self._event_for_day(day, record, include_recorded_times=day < today)
                if event is not None:
                    events.append(event)
        return sorted(events, key=lambda item: item.start)
