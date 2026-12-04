"""Prove native preference persistence and legacy isolation without HA Frontend."""
import importlib.util
from pathlib import Path
import sys
from types import ModuleType, SimpleNamespace
import unittest
from unittest.mock import patch


class NativeProfileTests(unittest.IsolatedAsyncioTestCase):
    async def test_native_override_only_reads_the_callers_legacy_preference(self):
        saved = {
            "frontend.user_data_person-a": {"stevora_profile": {"language": "bg"}, "other": "private"},
            "frontend.user_data_person-b": {"stevora_profile": {"language": "en"}},
        }

        class Store:
            def __init__(self, hass, version, key):
                self.key = key

            async def async_load(self):
                return saved.get(self.key)

            async def async_save(self, value):
                saved[self.key] = value

        core = ModuleType("homeassistant.components")
        core.websocket_api = SimpleNamespace(
            websocket_command=lambda schema: lambda func: func, async_response=lambda func: func
        )
        storage = ModuleType("homeassistant.helpers.storage")
        storage.Store = Store
        path = Path(__file__).resolve().parents[2] / "custom_components/stevora/native_profile.py"
        spec = importlib.util.spec_from_file_location("native_profile_fixture", path)
        profile = importlib.util.module_from_spec(spec)
        with patch.dict(sys.modules, {"homeassistant.components": core, storage.__name__: storage}):
            spec.loader.exec_module(profile)

        results = []
        first = SimpleNamespace(user=SimpleNamespace(id="person-a"), send_result=lambda *args: results.append(args))
        second = SimpleNamespace(user=SimpleNamespace(id="person-b"), send_result=lambda *args: results.append(args))
        await profile._get(None, first, {"id": 1})
        await profile._get(None, second, {"id": 2})
        await profile._set(None, second, {"id": 3, "language": "bg"})
        await profile._get(None, second, {"id": 4})
        await profile._get(None, first, {"id": 5})
        self.assertEqual(results, [
            (1, {"language": "bg"}), (2, {"language": "en"}), (3,),
            (4, {"language": "bg"}), (5, {"language": "bg"}),
        ])
        self.assertNotIn("stevora.native_profile_person-a", saved)
        self.assertEqual(saved["frontend.user_data_person-a"]["other"], "private")
        self.assertEqual(saved["frontend.user_data_person-b"], {"stevora_profile": {"language": "en"}})
