"""Resolve and actively check the address of a configured work computer."""
from __future__ import annotations

import asyncio
from contextlib import suppress
from datetime import datetime
from ipaddress import ip_address
from itertools import count
import os
import re
from time import monotonic

from icmplib import ICMPLibError, SocketPermissionError, async_ping

from homeassistant.util import dt as dt_util

from .const import DOMAIN

PROBE_INTERVAL = 55
ATTRIBUTE_GRACE = 120
UNCONFIRMED_LIMIT = 3
POOL_KEY = f"{DOMAIN}_icmp"
_PROBE_ORDER = count(1)


def device_address(state) -> str | None:
    """Return a literal unicast address that can be used without DNS or a scope."""
    if state is None or state.state in {"unknown", "unavailable"}:
        return None
    for attribute in ("ip", "ip_address", "ipv6", "ipv6_address"):
        value = state.attributes.get(attribute)
        if not isinstance(value, str) or "%" in value:
            continue
        try:
            address = ip_address(value.strip())
        except ValueError:
            continue
        address = getattr(address, "ipv4_mapped", None) or address
        if not (address.is_unspecified or address.is_loopback or address.is_multicast
                or address.is_reserved or (address.version == 6 and address.is_link_local)):
            return str(address)
    return None


async def _async_process_probe(address: str) -> bool | None:
    """Use the host ping binary when ICMP sockets cannot be opened."""
    try:
        process = await asyncio.create_subprocess_exec(
            "ping", "-6" if ":" in address else "-4", "-n", "-q",
            "-c", "3", "-i", "0.25", "-W", "1", address,
            stdin=asyncio.subprocess.DEVNULL, stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.DEVNULL, env={**os.environ, "LC_ALL": "C"},
        )
    except (OSError, NotImplementedError):
        return None

    try:
        async with asyncio.timeout(5):
            output, _ = await process.communicate()
    except (TimeoutError, asyncio.CancelledError) as error:
        with suppress(ProcessLookupError):
            process.kill()
        await process.wait()
        if isinstance(error, asyncio.CancelledError):
            raise
        return None

    stats = re.search(rb"(\d+) packets? transmitted,\s*(\d+)(?: packets?)? received", output)
    if process.returncode not in {0, 1} or not stats or int(stats[1]) == 0:
        return None
    return int(stats[2]) > 0


async def _async_probe(address: str) -> bool | None:
    """Try ICMP sockets before using Home Assistant's process fallback pattern."""
    for privileged in (False, True):
        try:
            result = await async_ping(address, count=3, interval=0.25, timeout=1, privileged=privileged)
        except (SocketPermissionError, PermissionError):
            continue
        except (ICMPLibError, OSError):
            return None
        return result.is_alive if result.packets_sent else None
    return await _async_process_probe(address)


class ProbePool:
    """Share in-flight probes and short-lived results across configured people."""

    def __init__(self) -> None:
        self._tasks: dict[str, asyncio.Task] = {}
        self._results: dict[str, tuple[float, int, bool | None, datetime]] = {}

    async def async_check(self, address: str, *, not_before: int = 0) -> tuple[int, bool | None, datetime]:
        now = monotonic()
        for key, (checked, _, _, _) in list(self._results.items()):
            if now - checked >= PROBE_INTERVAL:
                del self._results[key]
        while True:
            cached = self._results.get(address)
            if cached and cached[1] >= not_before:
                return cached[1:]
            if address not in self._tasks:
                self._tasks[address] = asyncio.create_task(self._async_check(address))
            _, checked, result, completed = await asyncio.shield(self._tasks[address])
            if checked >= not_before:
                return checked, result, completed
            # A probe started before an address change must finish before its replacement.


    async def _async_check(self, address: str) -> tuple[float, int, bool | None, datetime]:
        try:
            started, order = monotonic(), next(_PROBE_ORDER)
            reachable = await _async_probe(address)
            result = started, order, reachable, dt_util.utcnow()
            self._results[address] = result
            return result
        finally:
            self._tasks.pop(address, None)


class ComputerReachability:
    """Keep active ICMP authoritative once an address has been supplied."""

    def __init__(self, hass, entity_id: str, force_entity: bool) -> None:
        self._hass = hass
        self.entity_id = entity_id
        self.force_entity = force_entity
        self.active = False
        self.address: str | None = None
        self._last_address: str | None = None
        self.result: bool | None = None
        self.last_success: datetime | None = None
        self.last_check: datetime | None = None
        self.address_reported = False
        self.verified_address: str | None = None
        self._observed_at: float | None = None
        self._checked_at: int | None = None
        self._failed_checks = 0
        self._address_revision = 0
        self._not_before = 0
        self.issue: str | None = None

    def restore(self, saved: dict) -> None:
        """Remember the selected detection path, and recheck before counting."""
        if not self.force_entity and saved.get("icmp_source") == self.entity_id:
            self.active = True
            self.verified_address = saved.get("icmp_verified_address")
            self._not_before = next(_PROBE_ORDER)

    def storage(self) -> dict:
        if not self.active:
            return {}
        return {"icmp_source": self.entity_id, "icmp_verified_address": self.verified_address}

    def observe_address(self, state) -> str | None:
        """Invalidate the previous address immediately, including during an await."""
        address = device_address(state)
        if self.force_entity or not address:
            return None
        now = monotonic()
        if address != self._last_address:
            if self._observed_at is not None:
                self._not_before = next(_PROBE_ORDER)
                if address != self.verified_address:
                    self.verified_address = None
            self._last_address = address
            self.result = None
            self.last_success = self.last_check = None
            self.issue = None
            self._checked_at = None
            self._failed_checks = 0
            self._address_revision += 1
        self.address = address
        self._observed_at = now
        self.active = True
        return address

    @property
    def address_identity(self) -> tuple[str | None, int]:
        """Identify the last reported address, including changes back to it."""
        return self._last_address, self._address_revision

    def _observe_current_address(self) -> str | None:
        address = self.observe_address(self._hass.states.get(self.entity_id))
        self.address_reported = address is not None
        return address

    async def async_refresh(self) -> None:
        if self.force_entity:
            return
        pool = None
        for _ in range(2):
            address = self._observe_current_address()
            if not address:
                if self.active and (self._observed_at is None or monotonic() - self._observed_at >= ATTRIBUTE_GRACE):
                    self.address = None
                    self._not_before = next(_PROBE_ORDER)
                    self._checked_at = None
                    self.result = None
                    self.issue = "address_missing"
                return
            if pool is None:
                pool = self._hass.data.get(POOL_KEY)
                if pool is None:
                    pool = self._hass.data[POOL_KEY] = ProbePool()
            revision = self._address_revision
            checked, result, completed = await pool.async_check(address, not_before=self._not_before)
            self._observe_current_address()
            if revision != self._address_revision:
                continue
            if self._checked_at != checked:
                self._checked_at = checked
                self.last_check = completed
                self.result = result
                if result is True:
                    self.verified_address = address
                    self.last_success = completed
                    self._failed_checks = 0
                elif result is False:
                    self._failed_checks += 1
            if result is None:
                self.issue = "probe_unavailable"
            elif self.verified_address != address and self._failed_checks >= UNCONFIRMED_LIMIT:
                self.issue = "unconfirmed"
            else:
                self.issue = None
            return

        # A second address change during the retry invalidates both results.
        self.result = None
        self.issue = "address_changed"
