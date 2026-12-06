"""Persist per-user appearance preferences separately from person histories."""
import asyncio

CONTRAST_LEVELS = ("standard", "enhanced", "high")


class AppearancePreferences:
    """Serialize writes and expose a new mode only after it has been saved."""

    def __init__(self, store):
        self._store = store
        self._lock = asyncio.Lock()

    async def async_contrast(self, user_id, mode=None):
        async with self._lock:
            data = await self._store.async_load()
            values = data if isinstance(data, dict) else {}
            current = values.get(user_id)
            if current not in CONTRAST_LEVELS:
                current = "standard"
            if mode not in CONTRAST_LEVELS or mode == current:
                return current
            await self._store.async_save({**values, user_id: mode})
            return mode
