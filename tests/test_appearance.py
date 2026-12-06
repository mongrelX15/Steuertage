"""Tests for persisted, user-scoped contrast preferences."""
import asyncio
import runpy
from pathlib import Path

import pytest

AppearancePreferences = runpy.run_path(
    str(Path(__file__).parents[1] / "custom_components/steuertage/appearance.py")
)["AppearancePreferences"]


def test_contrast_defaults_restart_user_isolation_and_failed_save():
    class Store:
        data = {"existing": "invalid"}
        fail = False

        async def async_load(self):
            return self.data

        async def async_save(self, data):
            if self.fail:
                raise OSError("write failed")
            self.data = data

    async def check():
        store = Store()
        preferences = AppearancePreferences(store)
        assert await preferences.async_contrast("existing") == "standard"
        assert await preferences.async_contrast("new") == "standard"
        await asyncio.gather(preferences.async_contrast("existing", "high"),
                             preferences.async_contrast("new", "enhanced"))
        restarted = AppearancePreferences(store)
        assert await restarted.async_contrast("existing") == "high"
        assert await restarted.async_contrast("new") == "enhanced"
        store.fail = True
        with pytest.raises(OSError):
            await restarted.async_contrast("existing", "standard")
        assert await restarted.async_contrast("existing") == "high"

    asyncio.run(check())
