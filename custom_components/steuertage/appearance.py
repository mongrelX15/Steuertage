"""Persist per-user appearance preferences separately from person histories."""
import asyncio

CONTRAST_LEVELS = ("standard", "enhanced", "high")
BERTA_PERSONALITIES = ("factual", "cheeky", "wry", "off")


class AppearancePreferences:
    """Serialize writes and return preferences for the authenticated user."""

    def __init__(self, store):
        self._store = store
        self._lock = asyncio.Lock()

    async def async_contrast(self, user_id, mode=None):
        """Read or update contrast with the existing calling convention."""
        return (await self.async_preferences(user_id, contrast=mode))["contrast"]

    async def async_preferences(self, user_id, *, contrast=None, berta=None):
        async with self._lock:
            data = await self._store.async_load()
            values = data if isinstance(data, dict) else {}
            saved = values.get(user_id)
            # Older versions stored the contrast as a string.
            record = saved if isinstance(saved, dict) else {"contrast": saved}
            current = {
                "contrast": record.get("contrast") if record.get("contrast") in CONTRAST_LEVELS else "standard",
                "berta": record.get("berta") if record.get("berta") in BERTA_PERSONALITIES else "cheeky",
            }
            updated = current.copy()
            if contrast in CONTRAST_LEVELS:
                updated["contrast"] = contrast
            if berta in BERTA_PERSONALITIES:
                updated["berta"] = berta
            if updated != current:
                await self._store.async_save({**values, user_id: {**record, **updated}})
            return updated
