"""Coordinator that recognizes qualifying work days and stores per-person history."""
from __future__ import annotations

import asyncio
import copy
import logging
import math
import re
from collections import defaultdict, deque
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store
from homeassistant.helpers import entity_registry
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator
from homeassistant.util import dt as dt_util

from .const import (
    BETA_THRESHOLD_SECONDS,
    CONF_DEVICE_TRACKER,
    CONF_FORCE_ENTITY_REACHABILITY,
    CONF_HOME_OFFICE_ENABLED,
    CONF_HOME_ZONE,
    CONF_OFFICE_ZONE,
    CONF_PERSON,
    CONF_THRESHOLD_HOURS,
    CONF_THRESHOLD_MINUTES,
    CONF_WORK_CALENDAR,
    CONF_WORK_SIGNAL,
    DEFAULT_THRESHOLD_HOURS,
    DEFAULT_THRESHOLD_MINUTES,
    DOMAIN,
)
from .logic import (
    normalize_office_zones,
    normalize_computer_entities,
    entity_only_computers,
    homeoffice_method,
    workday_enabled,
    HOME_OFFICE_SIGNAL,
    WORKDAYS,
    append_manual_change,
    automatic_mixed_day,
    classify_day,
    detect_homeoffice,
    make_storage_key,
    normalize_day_record,
    primary_day_type,
    within_zone_coordinates,
)
from .reachability import ComputerReachability

_LOGGER = logging.getLogger(__name__)
REACHABILITY_SPAN_LIMIT = 64
REACHABILITY_LIMIT = timedelta(hours=16)
REACHABILITY_GAP_TOLERANCE = timedelta(minutes=3)
DAY_TYPES = (
    "no_work",
    "tracking",
    "home_office",
    "office",
    "office_and_home_office",
    "needs_review",
    "business_trip",
    "vacation",
    "sick_leave",
)
OVERRIDE_TYPES = (*DAY_TYPES,)


@dataclass
class SourceReachability:
    """The latest confirmed interval of one source within the group phase."""

    method: str
    address: str | None
    since: datetime
    confirmed: datetime
    revision: int | None = None
    ended: bool = False


class WorklogCoordinator(DataUpdateCoordinator[dict[str, Any]]):
    """Track one person's office and home-office signals independently."""

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry) -> None:
        super().__init__(hass, logger=_LOGGER, name=f"{DOMAIN}_{entry.entry_id}", update_interval=None)
        config = {**entry.data, **entry.options}
        self.entry_id = entry.entry_id
        self.person_entity = config[CONF_PERSON]
        person_state = hass.states.get(self.person_entity)
        self.person_name = (
            person_state.attributes.get("friendly_name", self.person_entity)
            if person_state
            else self.person_entity
        )
        self.homeoffice_enabled = bool(config.get(CONF_HOME_OFFICE_ENABLED, True))
        self.home_zone_entity = (
            config.get(CONF_HOME_ZONE) or "zone.home"
            if self.homeoffice_enabled
            else None
        )
        self.homeoffice_method = homeoffice_method(config)
        self.homeoffice_device_entities = (
            normalize_computer_entities(config.get(CONF_DEVICE_TRACKER))
            if self.homeoffice_enabled and self.homeoffice_method in {"reachability", "combined"} else []
        )
        self.homeoffice_device_entity = next(iter(self.homeoffice_device_entities), None)
        self.legacy_signal_entity = config.get(CONF_WORK_SIGNAL) if self.homeoffice_enabled else None
        force_entity = set(entity_only_computers(
            config.get(CONF_FORCE_ENTITY_REACHABILITY), self.homeoffice_device_entities
        ))
        self.computer_probes = {
            entity: ComputerReachability(hass, entity, entity in force_entity)
            for entity in self.homeoffice_device_entities
        }
        self.computer_reachability = next(iter(self.computer_probes.values()), None)
        self._computer_group_source = (
            "group", self.home_zone_entity,
            "|".join(f"{entity}:{int(entity in force_entity)}" for entity in sorted(self.computer_probes)),
        )
        self.homeoffice_signal = config.get(HOME_OFFICE_SIGNAL) if self.homeoffice_enabled else None
        self.regular_workdays = config.get(WORKDAYS)
        self._reachable_since: datetime | None = None
        self._reachable_last: datetime | None = None
        self._reachability_source: tuple[str, str | None, str | None] | None = None
        self._reachability_address_revision: int | None = None
        self._last_successful_probe: datetime | None = None
        self._source_reachability: dict[str, SourceReachability] = {}
        self._reachability_spans: dict[str, deque[tuple[str, datetime, datetime]]] = {}
        self._span_carry: dict[str, tuple[str, datetime]] = {}
        self._span_day_start: datetime | None = None
        self._span_sources: dict[str, tuple[bool, int | None]] = {}
        self.legacy_mode = bool(
            self.homeoffice_enabled
            and self.homeoffice_method == "legacy"
            and not self.homeoffice_device_entity
            and self.legacy_signal_entity
        )
        self.office_zone_entities = normalize_office_zones(config.get(CONF_OFFICE_ZONE))
        self.work_calendar_entity = config.get(CONF_WORK_CALENDAR) or None
        raw_threshold_hours = config.get(CONF_THRESHOLD_HOURS)
        if raw_threshold_hours is None:
            raw_threshold_hours = (
                float(config.get(CONF_THRESHOLD_MINUTES, DEFAULT_THRESHOLD_MINUTES)) / 60
            )
        self.threshold_hours = max(0.5, min(24.0, float(raw_threshold_hours)))
        self.threshold_minutes = round(self.threshold_hours * 60)
        self.threshold_seconds = round(self.threshold_hours * 3600)
        self.store = Store(hass, 1, make_storage_key(entry.entry_id))
        self._office_seconds = 0.0
        self._homeoffice_seconds = 0.0
        self._history_lock = asyncio.Lock()
        self._next_site_number = 1
        self._configured_sites: set[str] = set()
        self._site_deletions: list[dict[str, Any]] = []
        self._office_sites: list[dict[str, Any]] = []
        self._office_site_ids: set[str] = set()
        self._active_office_site_ids: set[str] = set()
        self._office_site_seconds: dict[str, float] = {}
        self._last_update: datetime | None = None
        self._office_active = False
        self._homeoffice_active = False
        self._detection_inputs: dict[str, bool | None] = {}
        self._detection_since: dict[str, datetime] = {}
        self._detection_spans: dict[str, deque[tuple[bool, datetime, datetime]]] = {}
        self._detection_recording: bool | None = None
        self._location: str | None = None
        self._office_source_valid = not bool(self.office_zone_entities)
        self._homeoffice_source_valid = not self.homeoffice_enabled
        self._person_source_valid = False
        self._device_source_valid = False
        self._person_status = "unknown"
        self._device_status = "unknown"
        self._homeoffice_reason = "not_evaluated"
        self._history: dict[str, dict[str, Any]] = {}
        self.calendar_revision = 0
        self._date = dt_util.now().date().isoformat()

    async def async_initialize(self) -> None:
        """Restore today's totals and preserve previously stored history."""
        saved = await self.store.async_load()
        today = dt_util.now().date().isoformat()
        self._date = today

        if saved:
            saved_probes = saved.get("computer_probes", {})
            for entity, probe in self.computer_probes.items():
                probe.restore(saved_probes.get(entity, saved))
            now = dt_util.utcnow()
            self._restore_reachability(saved.get("computer_reachability"), now)
            self._restore_reachability_day(saved, now)
            self._restore_detection_spans(saved.get("homeoffice_detection_day"), now)
            self._seed_restored_reachability_spans()
            self._office_sites = [site for site in saved.get("office_sites", []) if isinstance(site, dict) and isinstance(site.get("id"), str) and isinstance(site.get("number"), int)]
            self._office_site_ids = {item for item in saved.get("office_site_ids", []) if isinstance(item, str)} if isinstance(saved.get("office_site_ids"), list) else set()
            self._next_site_number = saved.get("next_site_number", 1)
            self._site_deletions = saved.get("site_deletions", [])
            history = saved.get("history", {})
            if isinstance(history, dict):
                self._history = {
                    day: self._normalize_record(record)
                    for day, record in history.items()
                    if isinstance(day, str) and isinstance(record, dict)
                }

            saved_date = saved.get("date")
            if saved_date == today:
                if "office_seconds" in saved or "homeoffice_seconds" in saved:
                    self._office_seconds = float(saved.get("office_seconds", 0))
                    self._homeoffice_seconds = float(saved.get("homeoffice_seconds", 0))
                else:
                    # Beta 0.1.0-beta.3 stored one combined counter.
                    legacy_seconds = float(saved.get("seconds", 0))
                    legacy_type = saved.get("day_type")
                    if legacy_type == "office" or saved.get("location") == "office":
                        self._office_seconds = legacy_seconds
                    elif legacy_type == "home_office" or saved.get("location") == "home":
                        self._homeoffice_seconds = legacy_seconds
            elif isinstance(saved_date, str) and saved_date < today:
                self._history.setdefault(saved_date, self._normalize_record(saved))

        self._sync_office_sites()
        self._backfill_sole_office_site()
        self._office_site_ids.update(self._history.get(today, {}).get("automatic_office_site_ids", []))
        self._office_site_seconds = dict(self._history.get(today, {}).get("office_site_seconds", {}))
        self.data = self._snapshot()
        self._history[today] = self._history_record()
        await self._async_save()

    def _sync_office_sites(self) -> None:
        """Assign persistent numbers and resolve entity-ID changes through the registry."""
        registry = entity_registry.async_get(self.hass)
        for site in self._office_sites:
            platform, unique_id = site.get("platform"), site.get("unique_id")
            if platform and unique_id:
                current = registry.async_get_entity_id("zone", platform, unique_id)
                if current and site.get("entity_id") in self.office_zone_entities:
                    self.office_zone_entities = [current if zone == site["entity_id"] else zone for zone in self.office_zone_entities]
                    site["entity_id"] = current
        self._next_site_number = max(
            self._next_site_number,
            max((site["number"] for site in self._office_sites), default=0) + 1,
        )
        self._configured_sites.clear()
        for zone in self.office_zone_entities:
            entry = registry.async_get(zone)
            site = next((item for item in self._office_sites if
                (entry and item.get("platform") == entry.platform and item.get("unique_id") == entry.unique_id)
                or (item.get("entity_id") == zone and (not entry or not item.get("unique_id")))), None)
            state = self.hass.states.get(zone)
            if site is None:
                next_number = self._next_site_number
                site = {"id": f"site_{next_number}", "number": next_number, "entity_id": zone,
                        "name": state.attributes.get("friendly_name", zone) if state else zone}
                self._office_sites.append(site)
                self._next_site_number += 1
            self._configured_sites.add(site["id"])
            site["entity_id"] = zone
            if entry:
                site["platform"], site["unique_id"] = entry.platform, entry.unique_id
            if state:
                site["name"] = state.attributes.get("friendly_name", zone)

    def office_sites(self) -> list[dict[str, Any]]:
        """Provide configured and historical sites for this person's panel."""
        return copy.deepcopy(self._office_sites)

    def homeoffice_years(self) -> list[int]:
        """Years containing effective Homeoffice days for the calendar legend."""
        return sorted({int(day[:4]) for day, record in self._history.items()
                       if record.get("day_type") in {"home_office", "office_and_home_office"}})

    def _office_sites_for_day(self, day_type: str, sites: list[str]) -> list[str]:
        """Infer a missing site only when this person has no other known site."""
        if (
            not sites and day_type in {"office", "office_and_home_office"}
            and len(self._configured_sites) == len(self._office_sites) == 1
        ):
            return list(self._configured_sites)
        return sites

    def _backfill_sole_office_site(self) -> None:
        """Persist inferred locations without rewriting existing assignments."""
        if not self._office_sites_for_day("office", []):
            return
        for day, record in self._history.items():
            sites = self._office_sites_for_day(record["day_type"], record["office_site_ids"])
            automatic_sites = self._office_sites_for_day(
                record["automatic_day_type"], record["automatic_office_site_ids"]
            )
            manual_sites = record["manual_office_site_ids"]
            if record["manual_override"] in {"office", "office_and_home_office"}:
                manual_sites = manual_sites or sites
            if (sites, automatic_sites, manual_sites) != (
                record["office_site_ids"], record["automatic_office_site_ids"], record["manual_office_site_ids"]
            ):
                self._history[day] = {
                    **record, "office_site_ids": sites, "automatic_office_site_ids": automatic_sites,
                    "manual_office_site_ids": manual_sites,
                }

    def panel_office_sites(self) -> list[dict[str, Any]]:
        """Include the configuration status of each site."""
        return [{**site, "active": site["id"] in self._configured_sites} for site in self.office_sites()]

    def history_backup(self) -> dict[str, Any]:
        """Build a per-person backup for downloads and historical-site deletion."""
        return {
            "format": "steuertage_backup",
            "version": 1,
            "person_entity": self.person_entity,
            "person_name": self.person_name,
            "created_at": dt_util.now().isoformat(),
            "records": self.export_history(),
            "current_day": {
                "date": self._date,
                "office_seconds": self._office_seconds,
                "homeoffice_seconds": self._homeoffice_seconds,
                "automatic_office_site_ids": sorted(self._office_site_ids),
            },
            "office_sites": self.office_sites(),
            "next_site_number": self._next_site_number,
            "site_deletions": copy.deepcopy(self._site_deletions),
        }

    def historical_office_sites(self) -> dict[str, Any]:
        """Return inactive sites and their day counts across all years."""
        sites = {
            site["id"]: {**site, "days": 0}
            for site in self.office_sites() if site["id"] not in self._configured_sites
        }
        for record in self._history.values():
            if record.get("day_type") in {"office", "office_and_home_office", "home_office"}:
                for site_id in set(record.get("office_site_ids", [])) & sites.keys():
                    sites[site_id]["days"] += 1
        return {
            "sites": sorted(sites.values(), key=lambda site: site["number"]),
            "deletions": copy.deepcopy(self._site_deletions),
        }

    async def async_delete_office_site(
        self, site_id: str, confirmed_days: int, *, changed_by: str, changed_by_name: str
    ) -> dict[str, Any]:
        """Back up and remove an inactive site without changing any day types."""
        async with self._history_lock:
            site = next((site for site in self.historical_office_sites()["sites"] if site["id"] == site_id), None)
            if site is None:
                raise ValueError("Nur historische Arbeitsstandorte können gelöscht werden.")
            if site["days"] != confirmed_days:
                raise ValueError("Die Zahl betroffener Tage hat sich geändert. Bitte erneut bestätigen.")
            backup = Store(self.hass, 1, make_storage_key(self.entry_id) + "_pre_site_delete")
            await backup.async_save(self.history_backup())

            history = self._history.copy()
            site_label = {key: site[key] for key in ("id", "number", "name")}
            timestamp = dt_util.utcnow().isoformat()
            for day, original in self._history.items():
                record = original.copy()
                for key in ("office_site_ids", "automatic_office_site_ids", "manual_office_site_ids"):
                    ids = original.get(key)
                    if isinstance(ids, list) and site_id in ids:
                        record[key] = [item for item in ids if item != site_id]
                if site_id in original.get("office_site_seconds", {}):
                    record["office_site_seconds"] = {
                        key: seconds for key, seconds in original["office_site_seconds"].items() if key != site_id
                    }
                    if not record["office_site_seconds"]:
                        record.pop("office_site_seconds")
                if record == original:
                    continue
                old_sites = original.get("office_site_ids", [])
                if record["office_site_ids"] != old_sites:
                    value = original["manual_override"] or original["day_type"]
                    changes = append_manual_change(
                        original["change_history"], person_id=self.person_entity,
                        changed_by=changed_by, timestamp=timestamp, old_value=value, new_value=value,
                        reason="Historischer Arbeitsstandort gelöscht",
                    )
                    changes[-1].update(
                        changed_by_name=changed_by_name, old_office_site_ids=old_sites,
                        new_office_site_ids=record["office_site_ids"], deleted_office_site=site_label,
                    )
                    record["change_history"] = changes
                record["updated_at"] = timestamp
                history[day] = record

            previous = (self._history, self._office_sites, self._office_site_ids, self._site_deletions,
                        self._office_site_seconds)
            self._history = history
            self._office_sites = [item for item in self._office_sites if item["id"] != site_id]
            self._office_site_ids = self._office_site_ids - {site_id}
            self._office_site_seconds = {
                key: seconds for key, seconds in self._office_site_seconds.items() if key != site_id
            }
            self._site_deletions = [{
                **site_label, "days": site["days"], "timestamp": timestamp,
                "changed_by": changed_by, "changed_by_name": changed_by_name,
            }, *self._site_deletions]
            self._backfill_sole_office_site()
            snapshot = self._snapshot()
            try:
                await self._async_save(snapshot)
            except Exception:
                (self._history, self._office_sites, self._office_site_ids, self._site_deletions,
                 self._office_site_seconds) = previous
                raise
            self.calendar_revision += 1
            self.async_set_updated_data(snapshot)
            return self.historical_office_sites()

    @staticmethod
    def _normalize_record(record: dict[str, Any]) -> dict[str, Any]:
        """Migrate older daily records without dropping manual audit entries."""
        return normalize_day_record(
            record,
            day_types=DAY_TYPES,
            override_types=OVERRIDE_TYPES,
        )

    def _history_record(self) -> dict[str, Any]:
        """Return the current record while preserving its manual change history."""
        previous = self._history.get(self._date, {})
        return {
            **{key: previous[key] for key in (
                "reachability_incident", "reachability_session", "reachability_review"
            ) if key in previous},
            "day_type": self.data["day_type"],
            "automatic_day_type": self.data["automatic_day_type"],
            "manual_override": self.data["manual_override"],
            "mixed_day": self.data["mixed_day"],
            "office_seconds": round(self._office_seconds),
            "homeoffice_seconds": round(self._homeoffice_seconds),
            **({"office_site_seconds": {site: round(seconds) for site, seconds in self._office_site_seconds.items()}}
               if getattr(self, "_office_site_seconds", None) else {}),
            "office_site_ids": list(self.data["office_site_ids"]),
            "automatic_office_site_ids": self._office_sites_for_day(
                self.data["automatic_day_type"], sorted(self._office_site_ids)
            ),
            "manual_office_site_ids": previous.get("manual_office_site_ids"),
            "change_history": list(previous.get("change_history", [])),
            "updated_at": dt_util.now().isoformat(),
        }

    def export_history(self) -> dict[str, dict[str, Any]]:
        """Return a detached copy of all saved day records, including today."""
        records = {
            day: copy.deepcopy(record)
            for day, record in self._history.items()
            if isinstance(day, str) and isinstance(record, dict)
        }
        current = self._history_record()
        if tracked_at := self._history.get(self._date, {}).get("updated_at"):
            current["updated_at"] = tracked_at
        records[self._date] = copy.deepcopy(current)
        return records

    def entity_summary(self) -> dict[str, Any]:
        """Read dashboard values from the same effective daily records as the calendar."""
        today = dt_util.now().date().isoformat()
        month = today[:7]
        year = today[:4]
        counts = {
            "homeoffice_month": 0, "office_month": 0,
            "homeoffice_year": 0, "office_year": 0, "open_reviews": 0,
        }
        for day, record in {**self._history, self._date: self.data}.items():
            if not isinstance(day, str) or not isinstance(record, dict):
                continue
            day_type = record.get("day_type")
            if record.get("manual_override") == "office_and_home_office":
                day_type = primary_day_type(day_type, record)
            review = self._history.get(day, {}).get("reachability_review")
            if day_type == "needs_review" or (review and not record.get("manual_override")):
                counts["open_reviews"] += 1
            if day[:4] != year:
                continue
            if day_type in {"home_office", "office_and_home_office"}:
                counts["homeoffice_year"] += 1
                if day[:7] == month:
                    counts["homeoffice_month"] += 1
            if day_type in {"office", "office_and_home_office"}:
                counts["office_year"] += 1
                if day[:7] == month:
                    counts["office_month"] += 1
        return counts

    def _restore_state(self) -> tuple:
        return (
            self._history, self._office_sites, self._next_site_number, self._site_deletions,
            self._office_seconds, self._homeoffice_seconds, self._office_site_ids, self.data,
            getattr(self, "_office_site_seconds", {}),
        )

    def _set_restore_state(self, state: tuple) -> None:
        (
            self._history, self._office_sites, self._next_site_number, self._site_deletions,
            self._office_seconds, self._homeoffice_seconds, self._office_site_ids, self.data,
            self._office_site_seconds,
        ) = state

    def _stage_history_restore(
        self,
        records: dict[str, Any],
        *,
        strategy: str = "merge_newer",
        backup_created_at: str | None = None,
        office_sites: list[dict[str, Any]] | None = None,
        next_site_number: int = 1,
        site_deletions: list[dict] | None = None,
        current_day: dict[str, Any] | None = None,
    ) -> dict[str, int]:
        """Validate and stage a person's restore under the history lock."""
        if not isinstance(records, dict):
            raise ValueError("Die Sicherungsdatei enthält keine Tagesliste.")
        if strategy not in {"replace", "merge_newer"}:
            raise ValueError("Unbekannte Wiederherstellungsart.")

        if type(next_site_number) is not int or next_site_number < 1:
            raise ValueError("Ungültige nächste Standortnummer.")
        if backup_created_at is not None and not isinstance(backup_created_at, str):
            raise ValueError("Ungültiges Sicherungsdatum.")
        backup_time = dt_util.parse_datetime(backup_created_at) if backup_created_at else None
        if backup_created_at and (backup_time is None or backup_time.tzinfo is None):
            raise ValueError("Ungültiges Sicherungsdatum.")
        if current_day is not None:
            try:
                current_date = current_day["date"]
                if date.fromisoformat(current_date).isoformat() != current_date or current_date not in records:
                    raise ValueError
                for field in ("office_seconds", "homeoffice_seconds"):
                    value = current_day[field]
                    if (type(value) not in {int, float} or not math.isfinite(value) or value < 0
                            or round(value) != round(float(records[current_date][field]))):
                        raise ValueError
                ids = current_day["automatic_office_site_ids"]
                if not isinstance(ids, list) or any(not isinstance(item, str) for item in ids):
                    raise ValueError
            except (KeyError, TypeError, ValueError, OverflowError) as err:
                raise ValueError("Ungültige laufende Tagesdaten in der Sicherung.") from err
        self._history = self._history.copy()
        self._office_sites = self._office_sites.copy()
        if site_deletions is not None:
            if not isinstance(site_deletions, list) or any(
                not isinstance(item, dict)
                or not all(isinstance(item.get(key), str) for key in ("id", "timestamp", "name"))
                or not all(type(item.get(key)) is int and item[key] >= 0 for key in ("number", "days"))
                for item in site_deletions
            ):
                raise ValueError("Ungültiges Standort-Löschprotokoll.")
            events = {(item["id"], item["timestamp"]): item for item in [*site_deletions, *self._site_deletions]}
            self._site_deletions = sorted(events.values(), key=lambda item: item["timestamp"], reverse=True)
        if office_sites is not None:
            if not isinstance(office_sites, list):
                raise ValueError("Ungültige Standortliste.")
            known = {site["id"]: site for site in self._office_sites}
            numbers = {site["number"]: site["id"] for site in self._office_sites}
            additions = []
            for site in office_sites:
                if (not isinstance(site, dict) or not isinstance(site.get("id"), str)
                        or type(site.get("number")) is not int or site["number"] < 1
                        or not isinstance(site.get("name"), str)):
                    raise ValueError("Ungültige Standortliste.")
                current = known.get(site["id"])
                if current:
                    identity_mismatch = (
                        (current.get("platform") and site.get("platform") and current["platform"] != site["platform"])
                        or (current.get("unique_id") and site.get("unique_id") and current["unique_id"] != site["unique_id"])
                    )
                    same_registry_entity = (
                        current.get("unique_id") and current.get("unique_id") == site.get("unique_id")
                        and current.get("platform") == site.get("platform")
                    )
                    zone_mismatch = (
                        current.get("entity_id") and site.get("entity_id")
                        and current["entity_id"] != site["entity_id"] and not same_registry_entity
                    )
                    if current["number"] != site["number"] or identity_mismatch or zone_mismatch:
                        raise ValueError("Standortkennung der Sicherung widerspricht der vorhandenen Konfiguration.")
                    continue
                if site["number"] in numbers:
                    raise ValueError("Standortnummer der Sicherung ist bereits vergeben.")
                known[site["id"]] = site
                numbers[site["number"]] = site["id"]
                additions.append(copy.deepcopy(site))
            self._office_sites.extend(additions)
        self._next_site_number = max(
            self._next_site_number, next_site_number,
            max((site["number"] for site in self._office_sites), default=0) + 1,
        )
        imported = replaced = preserved_newer = invalid = 0
        changed_today = False
        for day_string, record in records.items():
            try:
                parsed = date.fromisoformat(day_string)
                if parsed.isoformat() != day_string or not isinstance(record, dict):
                    raise ValueError("Ungültiger Datensatz.")
                for field in ("office_seconds", "homeoffice_seconds", "seconds"):
                    if field in record:
                        seconds = float(record[field])
                        if not math.isfinite(seconds) or seconds < 0:
                            raise ValueError("Ungültige Zeitangabe.")
                for field in ("office_site_ids", "automatic_office_site_ids", "manual_office_site_ids"):
                    ids = record.get(field)
                    if (field in record and not (field == "manual_office_site_ids" and ids is None)
                            and (not isinstance(ids, list) or any(not isinstance(item, str) for item in ids))):
                        raise ValueError("Ungültige Standortzuordnung.")
                normalized = self._normalize_record(record)
                timestamp = normalized.get("updated_at")
                if timestamp:
                    parsed_timestamp = dt_util.parse_datetime(timestamp)
                    if parsed_timestamp is None or parsed_timestamp.tzinfo is None:
                        raise ValueError("Ungültiger Zeitstempel.")
                current = self._history.get(day_string)
                if current and normalized["day_type"] in {"office", "home_office", "office_and_home_office"}:
                    # Legacy exports without location fields carry no instruction to clear them.
                    for field in ("office_site_ids", "automatic_office_site_ids", "manual_office_site_ids"):
                        if field not in record:
                            normalized[field] = current[field]
                if current is None:
                    self._history[day_string] = normalized
                    imported += 1
                    changed_today = changed_today or day_string == self._date
                    continue
                if strategy == "merge_newer":
                    local_time = dt_util.parse_datetime(str(current.get("updated_at", "")))
                    saved_time = dt_util.parse_datetime(str(normalized.get("updated_at", "")))
                    saved_time = saved_time or backup_time
                    if local_time is None or (saved_time is not None and local_time > saved_time):
                        preserved_newer += 1
                        continue
                    if saved_time is None:
                        preserved_newer += 1
                        continue
                self._history[day_string] = normalized
                replaced += 1
                changed_today = changed_today or day_string == self._date
            except (TypeError, ValueError, OverflowError) as err:
                raise ValueError(f"Ungültiger Datensatz für {day_string}.") from err

        if imported or replaced or office_sites is not None or next_site_number > 1:
            self._backfill_sole_office_site()
            if changed_today and self._date in self._history:
                restored_today = self._history[self._date]
                self._office_seconds = float(restored_today.get("office_seconds", 0))
                self._homeoffice_seconds = float(restored_today.get("homeoffice_seconds", 0))
                self._office_site_ids = set(restored_today.get("automatic_office_site_ids", restored_today.get("office_site_ids", [])))
                self._office_site_seconds = dict(restored_today.get("office_site_seconds", {}))
                if current_day and current_day["date"] == self._date:
                    self._office_seconds = float(current_day["office_seconds"])
                    self._homeoffice_seconds = float(current_day["homeoffice_seconds"])
                    self._office_site_ids = set(current_day["automatic_office_site_ids"])
                self.data = self._snapshot()
                self._history[self._date] = self._history_record()
                if tracked_at := restored_today.get("updated_at"):
                    self._history[self._date]["updated_at"] = tracked_at
            self.data = self._snapshot()
        return {
            "imported": imported,
            "replaced": replaced,
            "preserved_newer": preserved_newer,
            "invalid": invalid,
        }

    async def async_set_day_override(
        self,
        day_string: str,
        day_type: str,
        *,
        changed_by: str,
        changed_by_name: str | None = None,
        reason: str | None = None,
        office_site_ids: list[str] | None = None,
    ) -> None:
        """Persist a manual correction and append an authenticated audit record."""
        async with self._history_lock:
            if self._set_day_override(
                day_string, day_type, changed_by=changed_by, changed_by_name=changed_by_name,
                reason=reason, office_site_ids=office_site_ids,
            ):
                self.data = self._snapshot()
                await self._async_save()
                self.calendar_revision += 1
                self.async_set_updated_data(self.data)

    async def async_toggle_office_site(
        self, days: list[str], site_id: str, *, changed_by: str, changed_by_name: str,
    ) -> list[dict[str, Any]]:
        """Apply one site change to a selection while retaining its other assignments."""
        keys = sorted({date.fromisoformat(day).isoformat() for day in days})
        async with self._history_lock:
            if site_id not in {site["id"] for site in self._office_sites}:
                raise ValueError("Unbekannter Arbeitsstandort.")
            records = {day: self._history.get(day, {}) for day in keys}
            remove = site_id not in self._configured_sites or all(
                site_id in record.get("office_site_ids", [])
                and record.get("day_type") in {"office", "office_and_home_office"}
                for record in records.values()
            )
            operations = []
            try:
                for day, record in records.items():
                    before_sites = record.get("office_site_ids", [])
                    is_office = record.get("day_type") in {"office", "office_and_home_office"}
                    assigned = is_office and site_id in before_sites
                    if assigned != remove:
                        continue
                    after_sites = [item for item in before_sites if item != site_id]
                    if not remove:
                        after_sites.append(site_id)
                    after = "office_and_home_office" if record.get("day_type") == "office_and_home_office" else "office"
                    if self._set_day_override(
                        day, after, changed_by=changed_by, changed_by_name=changed_by_name,
                        office_site_ids=after_sites,
                    ):
                        operations.append({
                            "date": day, "before": record.get("manual_override") or "automatic",
                            "beforeSites": before_sites, "after": after, "afterSites": after_sites,
                        })
                if operations:
                    snapshot = self._snapshot()
                    await self._async_save(snapshot)
                    self.calendar_revision += 1
                    self.async_set_updated_data(snapshot)
            except Exception:
                for day, record in records.items():
                    if record:
                        self._history[day] = record
                    else:
                        self._history.pop(day, None)
                raise
            return operations

    def _set_day_override(
        self, day_string: str, day_type: str, *, changed_by: str,
        changed_by_name: str | None, reason: str | None = None,
        office_site_ids: list[str] | None = None,
    ) -> bool:
        if not self.homeoffice_enabled and day_type in {"home_office", "office_and_home_office"}:
            raise ValueError("Homeoffice-Tage sind für diese Person nicht aktiviert.")
        day = date.fromisoformat(day_string)
        key = day.isoformat()
        existing = self._history.get(key, {})
        if key == self._date:
            automatic = self.data.get("automatic_day_type", self.data["day_type"])
            office_seconds = round(self._office_seconds)
            homeoffice_seconds = round(self._homeoffice_seconds)
        else:
            office_seconds = int(existing.get("office_seconds", 0))
            homeoffice_seconds = int(existing.get("homeoffice_seconds", 0))
            fallback = "no_work" if existing.get("manual_override") else existing.get("day_type", "no_work")
            automatic = existing.get("automatic_day_type", fallback)

        known_sites = {site["id"] for site in self._office_sites}
        if office_site_ids is not None and (
            not isinstance(office_site_ids, list)
            or any(not isinstance(site_id, str) or site_id not in known_sites for site_id in office_site_ids)
        ):
            raise ValueError("Unbekannter Arbeitsstandort.")
        previous_sites = list(existing.get("office_site_ids", []))
        new_sites = (list(dict.fromkeys(office_site_ids)) if office_site_ids is not None
                     else previous_sites)
        if day_type not in {"office", "office_and_home_office", "automatic"}:
            new_sites = []
        automatic_sites = (sorted(self._office_site_ids) if key == self._date else
                           list(existing.get("automatic_office_site_ids", [] if existing.get("manual_override") else previous_sites)))
        if day_type == "automatic":
            new_sites = automatic_sites
        override = None if day_type == "automatic" else day_type
        new_value = override or automatic
        new_sites = self._office_sites_for_day(new_value, new_sites)
        manual_sites = existing.get("manual_office_site_ids")
        if day_type == "automatic":
            manual_sites = None
        elif office_site_ids is not None or (new_sites and self._office_sites_for_day(day_type, [])):
            manual_sites = new_sites
        # Repeating the same manual choice is a no-op. For "automatic", only
        # skip if both the effective and stored automatic classifications match.
        if override is not None and existing.get("manual_override") == override and previous_sites == new_sites:
            return False
        if (
            override is None
            and existing.get("manual_override") is None
            and not existing.get("reachability_review")
            and existing.get("day_type") == new_value
            and existing.get("automatic_day_type") == automatic
            and previous_sites == new_sites
        ):
            return False
        old_value = existing.get("manual_override") or automatic
        new_value = override or automatic
        change_history = append_manual_change(
            list(existing.get("change_history", [])),
            person_id=self.person_entity,
            changed_by=changed_by,
            timestamp=dt_util.utcnow().isoformat(),
            old_value=old_value,
            new_value=new_value,
            reason=reason,
        )
        change_history[-1]["changed_by_name"] = changed_by_name
        change_history[-1]["old_office_site_ids"] = previous_sites
        change_history[-1]["new_office_site_ids"] = new_sites
        self._history[key] = {
            **{field: existing[field] for field in ("reachability_incident", "reachability_session")
               if field in existing},
            "day_type": new_value,
            "automatic_day_type": automatic,
            "manual_override": override,
            "mixed_day": self.data.get("mixed_day", False) if key == self._date else automatic_mixed_day(existing),
            "office_seconds": office_seconds,
            "homeoffice_seconds": homeoffice_seconds,
            **({"office_site_seconds": dict(existing["office_site_seconds"])}
               if existing.get("office_site_seconds") else {}),
            "office_site_ids": new_sites,
            "automatic_office_site_ids": automatic_sites,
            "manual_office_site_ids": manual_sites,
            "change_history": change_history,
            "updated_at": dt_util.now().isoformat(),
        }
        return True

    async def _async_save(self, snapshot: dict[str, Any] | None = None) -> None:
        """Persist this person's counters and history under their own key."""
        await self.store.async_save(self._storage_data(snapshot))

    def _storage_data(self, snapshot: dict[str, Any] | None = None) -> dict[str, Any]:
        return {
            "date": self._date,
            "office_seconds": self._office_seconds,
            "homeoffice_seconds": self._homeoffice_seconds,
            "day_type": (snapshot or self.data)["day_type"],
            "location": self._location,
            "history": self._history,
            "office_sites": self._office_sites,
            "next_site_number": self._next_site_number,
            "site_deletions": self._site_deletions,
            "office_site_ids": sorted(self._office_site_ids),
            "computer_probes": {entity: probe.storage()
                                for entity, probe in getattr(self, "computer_probes", {}).items()},
            **({"homeoffice_detection_day": self._detection_storage(self._last_update or dt_util.utcnow())}
               if getattr(self, "_detection_spans", None) else {}),
            **({"reachability_day": self._reachability_day_storage()} if getattr(self, "_reachability_spans", None) else {}),
            **({"computer_reachability": self._reachability_storage()}
               if getattr(self, "_reachability_source", None) else {}),
        }

    @staticmethod
    def _zone_tokens(zone_entity: str, zone_state) -> set[str]:
        """Return Home Assistant state forms that identify a selected zone."""
        tokens = {zone_entity.split(".", 1)[-1].casefold()}
        if zone_state is not None:
            friendly_name = str(zone_state.attributes.get("friendly_name", "")).strip()
            if friendly_name:
                tokens.add(friendly_name.casefold())
                tokens.add(re.sub(r"[^a-z0-9]+", "_", friendly_name.casefold()).strip("_"))
        if zone_entity == "zone.home":
            tokens.add("home")
        return {token for token in tokens if token}

    def _is_in_zone(self, entity_state, zone_entity: str | None) -> bool:
        """Check an entity against Home Assistant's zone state."""
        if entity_state is None or zone_entity is None:
            return False
        if entity_state.state in ("unknown", "unavailable", ""):
            return False
        if zone_entity in entity_state.attributes.get("in_zones", []):
            return True
        zone_state = self.hass.states.get(zone_entity)
        if zone_state is None or zone_state.state in ("unknown", "unavailable"):
            return False
        return entity_state.state.casefold() in self._zone_tokens(zone_entity, zone_state)

    def _is_at_office_site(self, person, zone_entity: str) -> bool:
        """Include every intersecting office zone without changing day classification."""
        if self._is_in_zone(person, zone_entity):
            return True
        zone = self.hass.states.get(zone_entity)
        return bool(person and zone and zone.state not in ("unknown", "unavailable")
                    and within_zone_coordinates(person.attributes, zone.attributes))

    def _presence(self) -> tuple[str | None, bool, bool]:
        """Update source diagnostics and return location and Homeoffice status."""
        person = self.hass.states.get(self.person_entity)
        person_valid = person is not None and person.state not in ("unknown", "unavailable")
        self._person_status = person.state if person else "unavailable"

        home_zone = (
            self.hass.states.get(self.home_zone_entity)
            if self.homeoffice_enabled and self.home_zone_entity
            else None
        )
        home_zone_valid = bool(
            not self.homeoffice_enabled
            or (
                home_zone is not None
                and home_zone.state not in ("unknown", "unavailable")
            )
        )
        self._person_source_valid = bool(person_valid and home_zone_valid)

        available_office_zones = [
            zone for zone in self.office_zone_entities
            if (state := self.hass.states.get(zone)) is not None
            and state.state not in ("unknown", "unavailable")
        ]
        office_zone_valid = not self.office_zone_entities or bool(available_office_zones)
        if not person_valid:
            location = None
        elif self.homeoffice_enabled and self._is_in_zone(person, self.home_zone_entity):
            location = "home"
        elif any(self._is_in_zone(person, zone) for zone in available_office_zones):
            location = "office"
        else:
            location = "other"

        inputs = {}
        if self.homeoffice_enabled and not self.legacy_mode:
            inputs["home_zone"] = location == "home" if person_valid and home_zone_valid else None

        if not self.homeoffice_enabled:
            self._device_status = "disabled"
            self._device_source_valid = True
            self._homeoffice_source_valid = True
            self._homeoffice_reason = "homeoffice_disabled"
            homeoffice_active = False
        elif self.homeoffice_method == "signal":
            signal = self.hass.states.get(self.homeoffice_signal)
            self._device_status = signal.state if signal else "unavailable"
            self._device_source_valid = self._device_status in {"on", "off"}
            inputs["work_status"] = self._device_status == "on" if self._device_source_valid else None
            self._homeoffice_source_valid = bool(person_valid and home_zone_valid and self._device_source_valid)
            homeoffice_active = bool(self._homeoffice_source_valid and location == "home" and self._device_status == "on")
            self._homeoffice_reason = "signal_active" if homeoffice_active else "signal_inactive"
        elif self.legacy_mode:
            signal = self.hass.states.get(self.legacy_signal_entity)
            signal_valid = signal is not None and signal.state not in ("unknown", "unavailable")
            self._device_status = signal.state if signal else "unavailable"
            self._device_source_valid = bool(signal_valid)
            inputs["work_status"] = signal.state == "on" if signal_valid else None
            self._homeoffice_source_valid = bool(signal_valid and home_zone_valid)
            homeoffice_active = bool(signal_valid and signal.state == "on")
            self._homeoffice_reason = (
                "legacy_signal_active" if homeoffice_active
                else "legacy_signal_inactive" if signal_valid
                else "legacy_signal_unavailable"
            )
        else:
            self._device_status, device_valid, self._device_source_valid, device_home = self._computer_signal()
            inputs["computer"] = device_home if device_valid else None
            person_home = self._is_in_zone(person, self.home_zone_entity)
            self._homeoffice_source_valid = bool(
                person_valid and home_zone_valid and self._device_source_valid
            )
            homeoffice_active, self._homeoffice_reason = detect_homeoffice(
                person_valid,
                home_zone_valid,
                device_valid,
                person_home,
                device_home,
            )
            if any(probe.active for probe in self.computer_probes.values()):
                if homeoffice_active:
                    self._homeoffice_reason = "device_reachable"
                elif self._homeoffice_reason == "device_outside_home_zone":
                    self._homeoffice_reason = "device_unreachable"

        if self.homeoffice_enabled and self.homeoffice_method == "combined":
            signal = self.hass.states.get(self.homeoffice_signal)
            inputs["work_status"] = signal.state == "on" if signal and signal.state in {"on", "off"} else None
            self._homeoffice_source_valid = bool(
                self._homeoffice_source_valid and signal and signal.state in {"on", "off"}
            )
            if not signal or signal.state != "on":
                homeoffice_active = False
                self._homeoffice_reason = "signal_inactive"

        calendar_state = (
            self.hass.states.get(self.work_calendar_entity)
            if self.work_calendar_entity
            else None
        )
        calendar_source_valid = bool(
            not self.work_calendar_entity
            or (
                calendar_state is not None
                and calendar_state.state not in ("unknown", "unavailable")
                and not calendar_state.attributes.get("worklog_person_entity")
            )
        )
        self._office_source_valid = bool(
            person_valid and office_zone_valid and calendar_source_valid
        )
        self._detection_inputs = inputs
        return location, bool(person_valid), homeoffice_active

    def _work_calendar_allows_office(self, now: datetime) -> bool:
        """Allow office-zone accumulation during a timed or all-day work event."""
        if not self.work_calendar_entity:
            return True
        state = self.hass.states.get(self.work_calendar_entity)
        if (
            state is None
            or state.state != "on"
            or state.attributes.get("worklog_person_entity")
        ):
            return False
        start_value = state.attributes.get("start_time")
        end_value = state.attributes.get("end_time")
        if not isinstance(start_value, str) or not isinstance(end_value, str):
            return False
        local_now = dt_util.as_local(now)
        has_start_time = "T" in start_value
        has_end_time = "T" in end_value
        if has_start_time != has_end_time:
            return False
        if not has_start_time:
            try:
                start_date = date.fromisoformat(start_value[:10])
                end_date = date.fromisoformat(end_value[:10])
            except ValueError:
                return False
            # Calendar all-day event end dates are exclusive.
            return start_date <= local_now.date() < end_date
        start = dt_util.parse_datetime(start_value)
        end = dt_util.parse_datetime(end_value)
        if start is None or end is None:
            return False
        if start.tzinfo is None:
            start = start.replace(tzinfo=local_now.tzinfo)
        else:
            start = dt_util.as_local(start)
        if end.tzinfo is None:
            end = end.replace(tzinfo=local_now.tzinfo)
        else:
            end = dt_util.as_local(end)
        return start <= local_now < end

    def _computer_signal(self) -> tuple[str, bool, bool, bool]:
        probes = list(self.computer_probes.values())
        if not probes:
            return "unavailable", False, False, False
        if len(probes) == 1:
            return self._computer_entity_signal(probes[0])
        signals = [self._computer_entity_signal(probe) for probe in probes]
        if any(valid and reachable for _, valid, _, reachable in signals):
            return "on", True, True, True
        if all(valid for _, valid, _, _ in signals):
            return "off", True, True, False
        return "unavailable", False, False, False

    def _computer_entity_signal(self, probe) -> tuple[str, bool, bool, bool]:
        if probe.active:
            if probe.result is None:
                return "unavailable", False, False, False
            return ("on" if probe.result else "off"), True, True, probe.result

        entity_id = probe.entity_id
        device = self.hass.states.get(entity_id) if entity_id else None
        status = device.state if device else "unavailable"
        valid = device is not None and status not in {"unknown", "unavailable"}
        if entity_id and entity_id.startswith("binary_sensor."):
            return status, status in {"on", "off"}, device is not None, status == "on"
        # An existing tracker can be unavailable while powered down.
        return status, valid, device is not None, self._is_in_zone(device, self.home_zone_entity)

    def reachability_diagnostics(self) -> dict[str, Any] | None:
        """Expose only the live values needed by the configuration panel."""
        probe = getattr(self, "computer_reachability", None)
        if probe is None:
            legacy = self.hass.states.get(self.legacy_signal_entity) if getattr(self, "legacy_mode", False) else None
            if not legacy or legacy.state not in {"on", "off"}:
                return None
            return {"method": "entity", "status": "reachable" if legacy.state == "on" else "unreachable"}
        _, valid, _, reachable = self._computer_signal()
        duration = self._reachability_duration()
        multiple = len(self.computer_probes) > 1
        sources = []
        show_group_duration = False
        if multiple:
            confirmed_intervals = []
            online_count = 0
            for source in self.computer_probes.values():
                _, checked, _, online = self._computer_entity_signal(source)
                status = ("reachable" if online else "unreachable") if checked else "unavailable"
                interval = self._source_reachability.get(source.entity_id)
                timing = {}
                if checked and online:
                    online_count += 1
                if interval and self._last_update and self._reachable_since:
                    if status == "unreachable" and interval.ended:
                        status = "previously_reachable"
                    if status == "previously_reachable" or (status == "reachable" and not interval.ended):
                        if status == "reachable":
                            confirmed_intervals.append((interval.since, interval.confirmed))
                        timing = {
                            "since": interval.since.isoformat(),
                            "until": interval.confirmed.isoformat() if interval.ended else None,
                            "duration_seconds": int((interval.confirmed - interval.since).total_seconds()),
                            "duration_paused": source.active and not source.address_reported,
                        }
                sources.append({
                    "entity_id": source.entity_id,
                    "method": "icmp" if source.active else "entity",
                    "address": source.address,
                    "status": status,
                    "issue": source.issue,
                    **timing,
                })
            show_group_duration = bool(
                duration is not None and online_count
                and (online_count > 1 or confirmed_intervals != [(self._reachable_since, self._reachable_last)])
                and self._last_update
            )
        return {
            **({"sources": sources, "show_group_duration": show_group_duration} if multiple else {}),
            "timeline": self._reachability_timeline(self._last_update or dt_util.utcnow()),
            "method": "group" if multiple else "icmp" if probe.active else "entity",
            "address": None if multiple else probe.address,
            "status": ("reachable" if reachable else "unreachable") if valid else "unavailable",
            "issue": None if multiple else probe.issue,
            "since": self._reachable_since.isoformat() if self._reachable_since else None,
            "duration_minutes": int(duration.total_seconds() // 60) if duration is not None else None,
            "duration_seconds": int(duration.total_seconds()) if duration is not None else None,
            "duration_paused": not valid or (reachable and not any(self._confirmed_computers(self._last_update or dt_util.utcnow()))),
            "last_success": self._last_successful_probe.isoformat() if probe.active and self._last_successful_probe else None,
            "long_reachability": self.homeoffice_method == "reachability" and duration is not None
            and duration > REACHABILITY_LIMIT,
        }

    def _restore_reachability(self, saved, now: datetime) -> None:
        probe = self.computer_reachability
        if not probe or not isinstance(saved, dict):
            return
        source = saved.get("source")
        method = "icmp" if probe.active else "entity"
        if len(self.computer_probes) > 1:
            if source != list(self._computer_group_source):
                return
        elif (not isinstance(source, list) or len(source) != 3
                or source[:2] != [probe.entity_id, method]
                or (method == "entity" and source[2] != self.home_zone_entity)):
            return
        self._reachability_source = tuple(source)
        started = self._saved_reachability_time(saved.get("since"), now)
        confirmed = self._saved_reachability_time(saved.get("confirmed"), now)
        self._last_successful_probe = self._saved_reachability_time(saved.get("last_success"), now)
        if started and confirmed and started <= confirmed and now - confirmed <= REACHABILITY_GAP_TOLERANCE:
            self._reachable_since = started
            self._reachable_last = confirmed
            if len(self.computer_probes) > 1:
                self._restore_source_intervals(saved.get("source_intervals"), started, confirmed)

    def _restore_source_intervals(self, saved, started: datetime, confirmed: datetime) -> None:
        if not isinstance(saved, dict):
            return
        for entity, item in saved.items():
            if entity not in self.computer_probes or not isinstance(item, dict):
                continue
            since = self._saved_reachability_time(item.get("since"), confirmed)
            end = self._saved_reachability_time(item.get("confirmed"), confirmed)
            method, address = item.get("method"), item.get("address")
            if since and end and started <= since <= end and method in {"icmp", "entity"}:
                self._source_reachability[entity] = SourceReachability(
                    method, address, since, end, ended=item.get("ended") is True
                )

    @staticmethod
    def _reachability_day_bounds(local_now: datetime) -> tuple[datetime, datetime]:
        day = local_now.date()
        start = datetime.combine(day, time.min, tzinfo=local_now.tzinfo)
        end = datetime.combine(day + timedelta(days=1), time.min, tzinfo=local_now.tzinfo)
        return start.astimezone(timezone.utc), end.astimezone(timezone.utc)

    def _reachability_timeline(self, now: datetime) -> dict[str, Any]:
        start, end = self._reachability_day_bounds(now.astimezone(dt_util.now().tzinfo))
        spans = self._reachability_spans if self._span_day_start == start else {}
        sources = {
            entity: [[state, begin.isoformat(), finish.isoformat(),
                      index == len(entries) - 1 and state == "reachable" and entity in self._span_sources]
                     for index, (state, begin, finish) in enumerate(entries)]
            for entity, entries in spans.items()
        }

        # Sweep the endpoints once. Reachability is the union of positive
        # observations; a gap is confirmed offline only when all sources agree.
        edges = defaultdict(lambda: [0, 0])
        active_ends = set()
        for entity, entries in spans.items():
            for state, begin, finish in entries:
                column = 0 if state == "reachable" else 1
                edges[begin][column] += 1
                edges[finish][column] -= 1
            if entity in self._span_sources and entries[-1][0] == "reachable":
                active_ends.add(entries[-1][2])
        combined = []
        previous = start
        online = offline = 0
        for stamp, (online_change, offline_change) in sorted(edges.items()):
            state = ("reachable" if online else "unreachable"
                     if offline == len(self.computer_probes) else None)
            if state and previous < stamp:
                if combined and combined[-1][0] == state and combined[-1][2] == previous:
                    combined[-1] = (state, combined[-1][1], stamp)
                else:
                    combined.append((state, previous, stamp))
            online += online_change
            offline += offline_change
            previous = stamp

        return {
            "start": start.isoformat(), "end": end.isoformat(), "now": now.isoformat(),
            "entities": list(self.computer_probes), "sources": sources,
            "combined": [[state, begin.isoformat(), finish.isoformat(),
                          state == "reachable" and finish in active_ends]
                         for state, begin, finish in combined],
            "duration_seconds": int(sum(
                (finish - begin).total_seconds() for state, begin, finish in combined if state == "reachable"
            )),
        }

    def _restore_reachability_day(self, saved, now: datetime) -> None:
        if not self.computer_probes:
            return
        start, _ = self._reachability_day_bounds(now.astimezone(dt_util.now().tzinfo))
        self._span_day_start = start
        day = saved.get("reachability_day")
        if isinstance(day, dict):
            if day.get("start") != start.isoformat():
                return
        else:
            # Dev 65 already saved observed spans for the last group phase.
            day = saved.get("computer_reachability")
        if not isinstance(day, dict) or not isinstance(spans := day.get("spans"), dict):
            return
        source = day.get("source")
        if (not isinstance(source, list) or len(source) != 3
                or source[:2] != list(self._computer_group_source[:2]) or not isinstance(source[2], str)):
            return
        matching = set(source[2].split("|")) & set(self._computer_group_source[2].split("|"))
        self._restore_reachability_spans(
            {entity: spans.get(entity) for entity, probe in self.computer_probes.items()
             if f"{entity}:{int(probe.force_entity)}" in matching},
            start, now,
        )

    def _seed_restored_reachability_spans(self) -> None:
        """Recover the known prefix of a saved phase without filling sample gaps."""
        day_start = self._span_day_start
        if day_start is None:
            return

        if len(self.computer_probes) == 1:
            entity = next(iter(self.computer_probes))
            intervals = [(entity, self._reachable_since, self._reachable_last)]
        else:
            intervals = [
                (entity, interval.since, interval.confirmed)
                for entity, interval in self._source_reachability.items() if not interval.ended
            ]

        for entity, since, confirmed in intervals:
            if since is None or confirmed is None or max(since, day_start) >= confirmed:
                continue
            begin = max(since, day_start)
            spans = self._reachability_spans.get(entity)
            if not spans:
                self._reachability_spans[entity] = deque(
                    [("reachable", begin, confirmed)], maxlen=REACHABILITY_SPAN_LIMIT,
                )
            elif len(spans) == 1:
                state, start, end = spans[0]
                if state == "reachable" and begin < start <= confirmed:
                    spans[0] = (state, begin, end)

    def _reachability_day_storage(self) -> dict[str, Any]:
        return {
            "start": self._span_day_start.isoformat(),
            "source": list(self._computer_group_source),
            "spans": {
                entity: [[state, start.isoformat(), end.isoformat()] for state, start, end in spans]
                for entity, spans in self._reachability_spans.items()
            },
        }

    def _restore_reachability_spans(self, saved, day_start: datetime, now: datetime) -> None:
        if not isinstance(saved, dict):
            return
        for entity in self.computer_probes:
            entries = saved.get(entity)
            if not isinstance(entries, list):
                continue
            spans = deque(maxlen=REACHABILITY_SPAN_LIMIT)
            for entry in entries[-REACHABILITY_SPAN_LIMIT:]:
                if not isinstance(entry, list) or len(entry) != 3 or entry[0] not in ("reachable", "unreachable"):
                    continue
                start = self._saved_reachability_time(entry[1], now)
                end = self._saved_reachability_time(entry[2], now)
                if start and end and start <= end and day_start <= end:
                    start = max(start, day_start)
                    if not spans or spans[-1][2] <= start:
                        spans.append((entry[0], start, end))
            if spans:
                self._reachability_spans[entity] = spans

    @staticmethod
    def _saved_reachability_time(value, now: datetime) -> datetime | None:
        parsed = dt_util.parse_datetime(value) if isinstance(value, str) else None
        return parsed if parsed and parsed.tzinfo and parsed <= now else None

    def _reachability_storage(self) -> dict[str, Any]:
        return {
            "source": list(self._reachability_source),
            "since": self._reachable_since.isoformat() if self._reachable_since else None,
            "confirmed": self._reachable_last.isoformat() if self._reachable_last else None,
            "last_success": self._last_successful_probe.isoformat() if self._last_successful_probe else None,
            **({"source_intervals": {
                entity: {
                    "method": interval.method, "address": interval.address,
                    "since": interval.since.isoformat(), "confirmed": interval.confirmed.isoformat(),
                    "ended": interval.ended,
                }
                for entity, interval in self._source_reachability.items()
            }} if self._source_reachability else {}),
        }

    def _confirmed_computers(self, now):
        for probe in self.computer_probes.values():
            _, valid, _, reachable = self._computer_entity_signal(probe)
            if valid and reachable:
                if confirmed := self._source_confirmation(probe, now):
                    yield confirmed

    @staticmethod
    def _source_confirmation(probe: ComputerReachability, now: datetime) -> datetime | None:
        if not probe.active:
            return now
        return probe.last_success if probe.address_reported else None

    def _record_reachability(self, now: datetime) -> None:
        """Track the computer independently of presence, workdays and work status."""
        probe = self.computer_reachability
        if not probe:
            return

        if len(self.computer_probes) > 1:
            self._reachability_source = self._computer_group_source
            previous_start = self._reachable_since
            self._update_reachability_timer(now, max(self._confirmed_computers(now), default=None))
            if self._reachable_since != previous_start or self._reachable_since is None:
                self._source_reachability.clear()
            if self._reachable_since is not None:
                self._record_source_intervals(now, self._reachable_since)
            return

        address, revision = probe.address_identity
        if address is None:
            revision = self._reachability_address_revision
        # A tracker that has not yet supplied its address after restart can still
        # confirm the saved phase once the address becomes available.
        if probe.active and address is None and self._reachability_source:
            address = self._reachability_source[2]
        source = (probe.entity_id, "icmp", address) if probe.active else (
            probe.entity_id, "entity", self.home_zone_entity)
        if (source != self._reachability_source
                or self._reachability_address_revision not in {None, revision}):
            self._reachability_source = source
            self._reachable_since = self._reachable_last = self._last_successful_probe = None
        self._reachability_address_revision = revision

        _, valid, _, _ = self._computer_signal()
        if probe.active and probe.last_success:
            self._last_successful_probe = probe.last_success

        confirmed = now if valid else None
        if probe.active:
            confirmed = probe.last_success if valid and probe.address_reported else None

        self._update_reachability_timer(now, confirmed)

    def _record_source_intervals(self, now: datetime, group_start: datetime) -> None:
        for entity, probe in self.computer_probes.items():
            _, valid, _, reachable = self._computer_entity_signal(probe)
            interval = self._source_reachability.get(entity)
            method = "icmp" if probe.active else "entity"
            address, revision = probe.address_identity if probe.active else (None, None)
            if interval and (
                interval.method != method
                or (address is not None and address != interval.address)
                or (address is not None and interval.revision not in {None, revision})
            ):
                del self._source_reachability[entity]
                interval = None
            if not valid:
                continue
            if not reachable:
                if interval:
                    interval.ended = True
                continue
            confirmed = self._source_confirmation(probe, now)
            if confirmed is None or not group_start <= confirmed <= now:
                continue
            if now - confirmed > REACHABILITY_GAP_TOLERANCE:
                continue
            if interval is None or interval.ended or confirmed - interval.confirmed > REACHABILITY_GAP_TOLERANCE:
                self._source_reachability[entity] = SourceReachability(method, address, confirmed, confirmed, revision)
            else:
                interval.confirmed = max(interval.confirmed, confirmed)
                interval.revision = revision

    def _record_reachability_spans(self, now: datetime) -> None:
        day_start, _ = self._reachability_day_bounds(now.astimezone(dt_util.now().tzinfo))
        if day_start != self._span_day_start:
            self._span_carry = {
                entity: (spans[-1][0], spans[-1][2])
                for entity, spans in self._reachability_spans.items()
                if entity in self._span_sources and timedelta(0) <= day_start - spans[-1][2]
                <= REACHABILITY_GAP_TOLERANCE
            }
            self._reachability_spans.clear()
            self._span_day_start = day_start
        for entity, probe in self.computer_probes.items():
            _, valid, _, reachable = self._computer_entity_signal(probe)
            address, revision = probe.address_identity
            known = valid and (not probe.active or (
                probe.address_reported and (reachable or probe.verified_address == address)
            ))
            if not known:
                self._span_sources.pop(entity, None)
                self._span_carry.pop(entity, None)
                continue
            measured = probe.last_check if probe.active else now
            if measured is None or not day_start <= measured <= now:
                continue
            state = "reachable" if reachable else "unreachable"
            source = (probe.active, revision if probe.active else None)
            spans = self._reachability_spans.get(entity)
            if spans is None:
                spans = self._reachability_spans[entity] = deque(maxlen=REACHABILITY_SPAN_LIMIT)
            if spans:
                previous, start, end = spans[-1]
                if measured < end:
                    continue
                if measured == end and state == previous and entity not in self._span_sources:
                    self._span_sources[entity] = source
                    continue
                if (state == previous and self._span_sources.get(entity) == source
                        and measured - end <= REACHABILITY_GAP_TOLERANCE):
                    if measured != end:
                        spans[-1] = (state, start, measured)
                    continue
            begin = measured
            if previous_day := self._span_carry.pop(entity, None):
                old_state, finish = previous_day
                if (old_state == state and self._span_sources.get(entity) == source
                        and timedelta(0) <= measured - finish <= REACHABILITY_GAP_TOLERANCE):
                    begin = day_start
            spans.append((state, begin, measured))
            self._span_sources[entity] = source

    def _update_reachability_timer(self, now: datetime, confirmed: datetime | None) -> None:
        status, valid, _, reachable = self._computer_signal()
        if valid and (not reachable or status == "not_home"):
            self._reachable_since = self._reachable_last = None
            return
        if (self._reachable_last and (now < self._reachable_last
                or now - self._reachable_last > REACHABILITY_GAP_TOLERANCE)):
            self._reachable_since = self._reachable_last = None
        if confirmed is not None and timedelta(0) <= now - confirmed <= REACHABILITY_GAP_TOLERANCE:
            if self._reachable_since is None:
                self._reachable_since = confirmed
            self._reachable_last = max(self._reachable_last or confirmed, confirmed)

    def _reachability_duration(self) -> timedelta | None:
        if self._reachable_since and self._reachable_last:
            return self._reachable_last - self._reachable_since
        return None

    async def _async_update_data(self) -> dict[str, Any]:
        """Accumulate each configured signal independently."""
        async with self._history_lock:
            if self.computer_probes:
                await asyncio.gather(*(probe.async_refresh() for probe in self.computer_probes.values()))
            now = dt_util.utcnow()
            current_date = dt_util.now().date().isoformat()
            same_date = current_date == self._date
            if not same_date:
                self._history[self._date] = self._history_record()
                self._date = current_date
                self._office_seconds = 0.0
                self._homeoffice_seconds = 0.0
                self._office_site_ids = set()
                self._office_site_seconds = {}
                self._detection_spans.clear()

            previous_inputs = self._detection_inputs
            if same_date and self._last_update is not None:
                elapsed = min(max(0.0, (now - self._last_update).total_seconds()), 90.0)
                if self._office_active:
                    self._office_seconds += elapsed
                    self._office_site_ids.update(self._active_office_site_ids)
                    for site in self._active_office_site_ids:
                        self._office_site_seconds[site] = self._office_site_seconds.get(site, 0) + elapsed
                if self._homeoffice_active:
                    self._homeoffice_seconds += elapsed
                finish = self._last_update + timedelta(seconds=elapsed)
                if self.homeoffice_enabled:
                    self._record_detection_span("credited", self._detection_recording, self._last_update, finish)
                    for key, state in previous_inputs.items():
                        if key != "computer":
                            self._record_detection_span(key, state, self._last_update, finish)

            location, person_valid, homeoffice_active = self._presence()
            self._location = location
            self._active_office_site_ids = {
                site["id"] for site in self._office_sites
                if site["id"] in self._configured_sites
                and self._is_at_office_site(self.hass.states.get(self.person_entity), site["entity_id"])
            } if location == "office" else set()
            self._office_active = bool(
                self.office_zone_entities
                and person_valid
                and location == "office"
                and self._work_calendar_allows_office(now)
            )
            enabled_today = workday_enabled(dt_util.now().date(), self.regular_workdays)
            self._office_active = self._office_active and enabled_today
            self._homeoffice_active = homeoffice_active and enabled_today
            known = self._homeoffice_active or not enabled_today or False in self._detection_inputs.values() or all(
                value is not None for value in self._detection_inputs.values()
            )
            self._detection_recording = self._homeoffice_active if known else None
            continuous = self._last_update and now - self._last_update <= timedelta(seconds=90)
            self._detection_since = {
                key: self._detection_since.get(key, now)
                if continuous and key in previous_inputs and previous_inputs[key] == state else now
                for key, state in self._detection_inputs.items() if key != "computer"
            }
            self._last_update = now
            self.data = self._snapshot()
            self._history[self._date] = self._history_record()
            self._record_reachability(now)
            if self.computer_probes:
                self._record_reachability_spans(now)
            await self._async_save()
            return self.data

    def _detection_signal_ids(self) -> dict[str, str]:
        signals = {}
        if self.homeoffice_enabled:
            if not self.legacy_mode:
                signals["home_zone"] = self.home_zone_entity
            if self.homeoffice_method in {"signal", "combined"} or self.legacy_mode:
                signals["work_status"] = self.legacy_signal_entity if self.legacy_mode else self.homeoffice_signal
            if self.homeoffice_method in {"reachability", "combined"}:
                signals["computer"] = ""
        return signals

    def _record_detection_span(self, key: str, state: bool | None, start: datetime, end: datetime) -> None:
        if state is None or end <= start:
            return
        spans = self._detection_spans.setdefault(key, deque(maxlen=REACHABILITY_SPAN_LIMIT))
        if spans and spans[-1][0] == state and spans[-1][2] == start:
            spans[-1] = (state, spans[-1][1], end)
        else:
            spans.append((state, start, end))

    def _detection_storage(self, now: datetime) -> dict[str, Any]:
        start, _ = self._reachability_day_bounds(now.astimezone(dt_util.now().tzinfo))
        return {
            "start": start.isoformat(),
            "signals": self._detection_signal_ids(),
            "spans": {
                key: [[state, begin.isoformat(), finish.isoformat()] for state, begin, finish in spans]
                for key, spans in self._detection_spans.items()
            },
        }

    def _restore_detection_spans(self, saved, now: datetime) -> None:
        start, _ = self._reachability_day_bounds(now.astimezone(dt_util.now().tzinfo))
        if not isinstance(saved, dict) or saved.get("start") != start.isoformat():
            return
        spans = saved.get("spans")
        signals = saved.get("signals")
        if not isinstance(spans, dict) or not isinstance(signals, dict):
            return
        keys = ["credited", *(key for key, entity in self._detection_signal_ids().items()
                              if key != "computer" and signals.get(key) == entity)]
        for key in keys:
            entries = spans.get(key)
            if not isinstance(entries, list):
                continue
            for entry in entries[-REACHABILITY_SPAN_LIMIT:]:
                if not isinstance(entry, list) or len(entry) != 3 or type(entry[0]) is not bool:
                    continue
                state, raw_begin, raw_end = entry
                begin = self._saved_reachability_time(raw_begin, now)
                end = self._saved_reachability_time(raw_end, now)
                previous = self._detection_spans.get(key)
                if begin and end and start <= begin < end and (not previous or begin >= previous[-1][2]):
                    self._record_detection_span(key, state, begin, end)

    def homeoffice_diagnostics(self) -> dict[str, Any] | None:
        """Publish the actual detection inputs and the observed portion of today's history."""
        if not getattr(self, "_detection_inputs", None) or not self._last_update:
            return None
        now = self._last_update
        start, end = self._reachability_day_bounds(now.astimezone(dt_util.now().tzinfo))
        inputs = {}
        sources = {}
        for key, entity in self._detection_signal_ids().items():
            state = self._detection_inputs.get(key)
            since = self._detection_since.get(key)
            spans = self._detection_spans.get(key, ())
            inputs[key] = {
                "entity": entity,
                "state": state,
                "since": since.isoformat() if since else None,
                "duration_seconds": int((now - since).total_seconds()) if since and state else None,
                "today_seconds": int(sum((finish - begin).total_seconds()
                                         for on, begin, finish in spans if on)) if spans else None,
            }
        for key in ("credited", *(key for key in inputs if key != "computer")):
            spans = self._detection_spans.get(key, ())
            active = self._detection_recording if key == "credited" else self._detection_inputs.get(key)
            sources[key] = [
                ["reachable" if state else "unreachable", begin.isoformat(), finish.isoformat(),
                 bool(state and active and finish == now)]
                for state, begin, finish in spans
            ]
        return {
            "inputs": inputs,
            "timeline": {
                "start": start.isoformat(), "end": end.isoformat(), "now": now.isoformat(),
                "sources": sources, "duration_seconds": math.floor(self._homeoffice_seconds),
            },
        }

    def detection_progress(self) -> dict[str, Any] | None:
        """Expose the current production counters and status without advancing them."""
        threshold = getattr(self, "threshold_seconds", None)
        if not threshold or "office_active" not in self.data:
            return None

        def area(seconds: float, active: bool, valid: bool) -> dict[str, Any]:
            return {
                "seconds": math.floor(seconds),
                "remaining": math.ceil(max(0, threshold - seconds)),
                "active": active,
                "valid": valid,
            }

        result = {
            "date": self._date,
            "threshold": threshold,
            "manual": bool(self.data.get("manual_override")),
        }
        if self.office_zone_entities:
            office = area(self._office_seconds, self._office_active, self._office_source_valid)
            office["present"] = self._location == "office"
            office["visited"] = len(self._office_site_ids)
            office["sites"] = {}
            for site in self._office_sites:
                site_id = site["id"]
                if site_id not in self._configured_sites and site_id not in self._office_site_ids:
                    continue
                zone = self.hass.states.get(site["entity_id"])
                present = site_id in self._active_office_site_ids
                seconds = self._office_site_seconds.get(site_id)
                office["sites"][site_id] = {
                    "seconds": math.floor(seconds) if seconds is not None
                    else None if site_id in self._office_site_ids else 0,
                    "present": present,
                    "visited": site_id in self._office_site_ids,
                    "valid": bool(self._person_status not in ("unknown", "unavailable")
                                  and zone and zone.state not in ("unknown", "unavailable")),
                }
            result["office"] = office
        if self.homeoffice_enabled:
            result["home"] = area(self._homeoffice_seconds, self._homeoffice_active, self._homeoffice_source_valid)
        return result

    def _snapshot(self) -> dict[str, Any]:
        """Return the current day classification and source diagnostics."""
        automatic_day_type = classify_day(
            self._office_seconds,
            self._homeoffice_seconds,
            self._office_active,
            self._homeoffice_active,
            self._office_source_valid,
            self._homeoffice_source_valid,
            threshold_seconds=self.threshold_seconds,
            homeoffice_enabled=self.homeoffice_enabled,
        )
        mixed_day = bool(
            self.homeoffice_enabled
            and self._office_seconds > 0
            and self._homeoffice_seconds > 0
            and automatic_day_type
            in {"office", "home_office", "office_and_home_office"}
        )
        if mixed_day:
            # On an exact time tie, classify as on-site attendance.
            automatic_day_type = (
                "office"
                if self._office_seconds >= self._homeoffice_seconds
                else "home_office"
            )
        saved_record = self._history.get(self._date, {})
        manual_override = saved_record.get("manual_override")
        if manual_override not in OVERRIDE_TYPES:
            manual_override = None
        seconds = round(self._office_seconds + self._homeoffice_seconds)
        day_type = manual_override or automatic_day_type
        manual_sites = saved_record.get("manual_office_site_ids")
        if manual_override in {"office", "office_and_home_office"} and isinstance(manual_sites, list):
            sites = manual_sites
        elif manual_override and manual_override not in {"office", "office_and_home_office"}:
            sites = []
        else:
            sites = sorted(self._office_site_ids)
        return {
            "date": self._date,
            "office_seconds": round(self._office_seconds),
            "homeoffice_seconds": round(self._homeoffice_seconds),
            "office_site_ids": self._office_sites_for_day(day_type, list(sites)),
            "seconds": seconds,
            "hours": round(seconds / 3600, 2),
            "office_active": self._office_active,
            "homeoffice_active": self._homeoffice_active,
            "location": self._location,
            "threshold_hours": self.threshold_hours,
            "threshold_minutes": self.threshold_minutes,
            "homeoffice_enabled": self.homeoffice_enabled,
            "work_calendar_entity": self.work_calendar_entity,
            "day_type": day_type,
            "automatic_day_type": automatic_day_type,
            "mixed_day": mixed_day,
            "manual_override": manual_override,
            "office_source_valid": self._office_source_valid,
            "homeoffice_source_valid": self._homeoffice_source_valid,
            "person_source_valid": self._person_source_valid,
            "device_source_valid": self._device_source_valid,
            "person_status": self._person_status,
            "device_status": self._device_status,
            "homeoffice_reason": self._homeoffice_reason,
        }
