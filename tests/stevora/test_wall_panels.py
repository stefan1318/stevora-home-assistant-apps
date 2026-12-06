"""Contract exercises for enrollment, revision control and permission scope."""
import asyncio
from datetime import datetime, timezone
import importlib
import inspect
from pathlib import Path
import sys
import types
import unittest
from unittest.mock import patch

from test_permissions import _load_permissions, _Permissions


def module(name, **attributes):
    result = types.ModuleType(name)
    result.__dict__.update(attributes)
    return result


async def value(item):
    return item


class WallPanelTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        package = module("stevora_panel_test")
        package.__path__ = [str(Path(__file__).resolve().parents[2] / "custom_components/stevora")]
        api = module("homeassistant.components.websocket_api",
                     websocket_command=lambda schema: lambda fn: fn, async_response=lambda fn: fn)
        namespace = package.__name__
        projection = _load_permissions()
        def require_admin(connection, msg):
            if connection.user.is_admin:
                return True
            connection.send_error(msg["id"], "unauthorized", "Administrator permission required")
            return False

        self.manifest = {
            "revision": 1,
            "rooms": [{"id": "living"}, {"id": "studio"}],
            "entities": [
                {"entity_id": "light.living", "area_id": "living"},
                {"entity_id": "light.studio", "area_id": "studio"},
            ],
            "mappings": {"living": ["light.living"], "studio": ["light.studio"]},
            "domain_mappings": {"lighting": ["light.living", "light.studio"]},
            "capabilities": {"voice": True},
        }
        stubs = {
            namespace: package,
            "homeassistant": module("homeassistant"),
            "homeassistant.core": module("homeassistant.core", callback=lambda fn: fn, Context=types.SimpleNamespace),
            "homeassistant.exceptions": module("homeassistant.exceptions", HomeAssistantError=RuntimeError),
            "homeassistant.auth.permissions.const": module("homeassistant.auth.permissions.const", POLICY_READ="read"),
            "homeassistant.components": module("homeassistant.components", websocket_api=api),
            api.__name__: api,
            namespace + ".admin_managers": module(namespace + ".admin_managers", require_admin=require_admin),
            namespace + ".assistant_manager": module(namespace + ".assistant_manager",
                                                    available_pipelines=lambda hass: hass.pipelines),
            namespace + ".permissions": module(namespace + ".permissions", project_manifest_for_user=projection),
            namespace + ".discovery": module(namespace + ".discovery",
                                             build_manifest=lambda _hass, _entry, **kwargs: self.manifest,
                                             UNASSIGNED_ROOM="__stevora_unassigned__"),
        }
        with patch.dict(sys.modules, stubs):
            self.api = importlib.import_module(namespace + ".wall_panels")
            self.actions = importlib.import_module(namespace + ".adaptive_api")
        self.projection = projection
        self.stream = []
        self.subscriptions = {}
        self.panel_id = "1" * 32
        self.entry = types.SimpleNamespace(entry_id="home-a")
        self.user = self.user_for("panel-user")
        self.other = self.user_for("other-user")
        self.admin = self.user_for("admin", admin=True)
        self.manager = types.SimpleNamespace(lock=asyncio.Lock(), data={"revision": 1})
        async def save(state):
            self.manager.data = state
        self.manager.save_state = save
        self.listeners = {}
        def listen(event, callback):
            callbacks = self.listeners.setdefault(event, [])
            callbacks.append(callback)
            return lambda: callbacks.remove(callback)
        self.stamp = datetime.now(timezone.utc)
        self.states = {
            entity_id: types.SimpleNamespace(entity_id=entity_id, state="on", attributes={},
                                             last_changed=self.stamp, last_updated=self.stamp)
            for entity_id in ("light.living", "light.studio")
        }
        self.hass = types.SimpleNamespace(
            bus=types.SimpleNamespace(async_listen=listen, async_fire=lambda *_args: None),
            states=self.states,
            data={"stevora": {"_admin_managers": self.manager}},
            config_entries=types.SimpleNamespace(async_entries=lambda _: [self.entry]),
            auth=types.SimpleNamespace(
                async_get_users=lambda: value([self.user, self.other, self.admin]),
                async_get_user=lambda user_id: value({
                    item.id: item for item in (self.user, self.other, self.admin)
                }.get(user_id)),
            ),
            pipelines=[{"id": "voice", "name": "Voice"}],
        )

    def user_for(self, identifier, *, admin=False):
        permissions = _Permissions({"light.living", "light.studio"}, {"light.living"})
        return types.SimpleNamespace(id=identifier, name=identifier, is_active=True,
                                     is_admin=admin, system_generated=False, permissions=permissions)

    async def command(self, handler, user, **kwargs):
        reply = []
        connection = types.SimpleNamespace(
            user=user,
            send_error=lambda _mid, code, _msg: reply.append(("error", code)),
            send_result=lambda _mid, result=None: reply.append(("ok", result)),
            send_event=lambda _mid, result: self.stream.append(result),
            subscriptions=self.subscriptions,
        )
        message = {"id": 7, "schema_version": 2, "installation_id": "home-a", "panel_id": self.panel_id, **kwargs}
        result = handler(self.hass, connection, message)
        if inspect.isawaitable(result):
            await result
        self.assertEqual(len(reply), 1)
        return reply[0]

    async def test_admin_approval_scopes_rooms_and_revocation_withdraws_existing_access(self):
        status, pending = await self.command(self.api.enroll, self.user, name="Kitchen display")
        self.assertEqual(status, "ok")
        self.assertEqual(pending["status"], "pending")
        self.assertFalse(pending["voice"])
        self.assertNotIn("user_id", pending)
        association = lambda: self.api.panel_for_user(self.hass, self.entry, self.user)
        self.assertEqual(self.projection(self.manifest, self.user, panel=association())["entities"], [])
        self.assertEqual(await self.command(self.api.configure, self.user, expected_revision=1,
                                            status="approved", room_id="living"), ("error", "unauthorized"))
        self.assertEqual(await self.command(self.api.configure, self.admin, expected_revision=1,
                                            status="approved", room_id="foreign"), ("error", "invalid_room"))
        status, approved = await self.command(self.api.configure, self.admin, expected_revision=1,
                                              status="approved", room_id="living", allowed_room_ids=[],
                                              language="bg", pipeline_id="voice", voice=True)
        self.assertEqual(status, "ok")
        self.assertEqual(approved["config_revision"], 2)
        self.assertTrue(approved["voice"])
        scoped = self.projection(self.manifest, self.user, panel=association())
        self.assertEqual(scoped["account_role"], "panels")
        self.assertEqual(scoped["preferred_language"], "bg")
        self.assertEqual(scoped["rooms"], [{"id": "living"}])
        self.assertEqual(scoped["controllable_entities"], ["light.living"])
        self.hass.pipelines = []
        self.assertFalse((await self.command(self.api.session, self.user))[1]["voice"])
        self.assertEqual(await self.command(self.api.configure, self.admin, expected_revision=1,
                                            status="revoked"), ("error", "conflict"))
        status, revoked = await self.command(self.api.configure, self.admin, expected_revision=2,
                                             status="revoked")
        self.assertEqual(status, "ok")
        self.assertEqual(revoked["status"], "revoked")
        self.assertIsNone(revoked["room_id"])
        self.assertEqual(self.projection(self.manifest, self.user, panel=association())["controllable_entities"], [])
        self.assertEqual((await self.command(self.api.enroll, self.user, name="Retry"))[1]["status"], "revoked")
        _, reset = await self.command(self.api.configure, self.admin, expected_revision=3, status="reset")
        self.assertTrue(reset["rebind_pending"])
        _, replacement = await self.command(self.api.enroll, self.user, panel_id="2" * 32, name="Replacement")
        self.assertEqual(replacement["status"], "pending")
        self.assertEqual((await self.command(self.api.session, self.user))[1]["status"], "revoked")
        self.assertEqual(self.projection(self.manifest, self.user, panel=association())["entities"], [])

    async def test_central_panel_can_be_assigned_multiple_rooms_without_privilege_escalation(self):
        await self.command(self.api.enroll, self.user, name="Central control")
        result, approved = await self.command(
            self.api.configure, self.admin, expected_revision=1,
            status="approved", room_id="living", allowed_room_ids=["studio", "living"],
        )
        self.assertEqual(result, "ok")
        self.assertEqual(approved["allowed_room_ids"], ["living", "studio"])
        panel = self.api.panel_for_user(self.hass, self.entry, self.user, self.panel_id)
        projection = self.projection(self.manifest, self.user, panel=panel)
        self.assertEqual({room["id"] for room in projection["rooms"]}, {"living", "studio"})
        self.assertEqual({e["entity_id"] for e in projection["entities"]},
                         {"light.living", "light.studio"})
        # The account cannot control light.studio even though the panel has
        # explicitly been assigned the studio room.
        self.assertEqual(projection["controllable_entities"], ["light.living"])

    async def test_room_assignment_preserves_empty_room_without_granting_ha_access(self):
        self.user.permissions = _Permissions({"light.living"}, {"light.living"})
        await self.command(self.api.enroll, self.user, name="Central control")
        status, approved = await self.command(
            self.api.configure, self.admin, expected_revision=1,
            status="approved", room_id="living", allowed_room_ids=["studio"],
        )
        self.assertEqual(status, "ok")
        self.assertEqual(approved["allowed_room_ids"], ["living", "studio"])
        panel = self.api.panel_for_user(self.hass, self.entry, self.user, self.panel_id)
        projection = self.projection(self.manifest, self.user, panel=panel)
        self.assertEqual({room["id"] for room in projection["rooms"]}, {"living", "studio"})
        self.assertEqual([entity["entity_id"] for entity in projection["entities"]], ["light.living"])
        self.assertEqual(projection["mappings"]["studio"], [])
        self.assertEqual(projection["controllable_entities"], ["light.living"])
        listed, result = await self.command(self.api.list_panels, self.admin)
        self.assertEqual(listed, "ok")
        self.assertEqual(result["panels"][0]["account_visible_room_ids"], ["living"])
        self.assertEqual(await self.command(
            self.api.configure, self.admin, expected_revision=2,
            status="approved", room_id="foreign", allowed_room_ids=["studio"],
        ), ("error", "invalid_room"))

    async def test_action_receipt_requires_scope_confirmation_and_a_single_service_call(self):
        await self.command(self.api.enroll, self.user, name="Panel")
        await self.command(self.api.configure, self.admin, expected_revision=1,
                           status="approved", room_id="living")
        entered, release = asyncio.Event(), asyncio.Event()
        calls = []

        async def service(domain, operation, data, *, blocking, context):
            calls.append((domain, operation, data, blocking, context.user_id))
            entered.set()
            await release.wait()

        self.hass.services = types.SimpleNamespace(async_call=service)
        capability = {"id": "registry:lamp", "entity_id": "light.living", "actions": [{
            "id": "turn_on", "service": "light.turn_on", "parameters": {}, "confirmation_required": True,
        }]}
        arguments = {
            "capability_id": capability["id"], "action_id": "turn_on",
            "parameters": {}, "confirmed": True, "request_id": "8" * 32,
        }
        execute = self.actions.experience_execute
        with patch.object(self.actions, "_catalog", return_value={"capabilities": [capability]}):
            self.assertEqual(await self.command(execute, self.user, **{**arguments, "installation_id": "other"}),
                             ("error", "installation_mismatch"))
            self.assertEqual(await self.command(execute, self.user, **{**arguments, "panel_id": "9" * 32}),
                             ("error", "panel_session_required"))
            self.assertEqual(await self.command(execute, self.user, **{**arguments, "confirmed": False}),
                             ("error", "confirmation_required"))
            accepted = asyncio.create_task(self.command(execute, self.user, **arguments))
            await asyncio.wait_for(entered.wait(), 1)
            self.assertEqual(await self.command(execute, self.user, **arguments), ("error", "duplicate_request"))
            release.set()
            result, receipt = await accepted
        self.assertEqual(result, "ok")
        self.assertEqual(receipt, {"request_id": "8" * 32, "installation_id": "home-a", "status": "accepted"})
        self.assertEqual(calls, [("light", "turn_on", {"entity_id": "light.living"}, True, self.user.id)])

    async def test_voice_claim_rejects_competing_wakeups_and_rechecks_assignment(self):
        second = "2" * 32
        await self.command(self.api.enroll, self.user, name="Panel one")
        await self.command(self.api.enroll, self.other, panel_id=second, name="Panel two")
        await self.command(self.api.configure, self.admin, expected_revision=1,
                           status="approved", room_id="living", pipeline_id="voice", voice=True)
        await self.command(self.api.configure, self.admin, panel_id=second, expected_revision=1,
                           status="approved", room_id="living", pipeline_id="voice", voice=True)
        self.assertEqual(await self.command(self.api.claim_voice, self.other, pipeline_id="voice"),
                         ("error", "voice_not_authorized"))
        with patch.object(self.api, "monotonic", return_value=100):
            self.assertTrue((await self.command(self.api.claim_voice, self.user, pipeline_id="voice"))[1]["granted"])
            self.assertFalse((await self.command(self.api.claim_voice, self.other, panel_id=second,
                                                 pipeline_id="voice"))[1]["granted"])
        with patch.object(self.api, "monotonic", return_value=109):
            self.assertTrue((await self.command(self.api.claim_voice, self.other, panel_id=second,
                                                pipeline_id="voice"))[1]["granted"])
        self.hass.pipelines = []
        self.assertEqual(await self.command(self.api.claim_voice, self.user, pipeline_id="voice"),
                         ("error", "voice_not_authorized"))

    async def test_state_snapshot_and_stream_are_room_and_panel_scoped(self):
        await self.command(self.api.enroll, self.user, name="Panel")
        self.assertEqual(await self.command(self.api.states, self.user), ("error", "panel_session_required"))
        await self.command(self.api.configure, self.admin, expected_revision=1, status="approved", room_id="living")
        _, snapshot = await self.command(self.api.states, self.user)
        self.assertEqual([state["entity_id"] for state in snapshot], ["light.living"])
        self.assertEqual(await self.command(self.api.states, self.other), ("error", "panel_session_required"))
        self.assertEqual(await self.command(self.api.subscribe_states, self.user), ("ok", None))
        def publish(entity_id):
            self.listeners["state_changed"][0](types.SimpleNamespace(
                time_fired=self.stamp, data={"entity_id": entity_id, "new_state": self.states[entity_id]},
            ))
        publish("light.studio")
        publish("light.living")
        self.assertEqual([event["data"]["entity_id"] for event in self.stream], ["light.living"])
        await self.command(self.api.configure, self.admin, expected_revision=2, status="revoked")
        publish("light.living")
        self.assertEqual(len(self.stream), 1)
        self.subscriptions[7]()
        self.assertFalse(any(self.listeners.values()))

    async def test_unknown_installations_foreign_principals_and_admin_enrollment_are_denied(self):
        self.assertEqual(await self.command(self.api.enroll, self.user, installation_id="foreign", name="Panel"),
                         ("error", "installation_mismatch"))
        self.assertEqual(await self.command(self.api.enroll, self.admin, name="Panel"), ("error", "unauthorized"))
        self.assertEqual(await self.command(self.api.enroll, self.user, schema_version=3, name="Panel"),
                         ("error", "unsupported_version"))
        await self.command(self.api.enroll, self.user, name="Panel")
        self.assertEqual(await self.command(self.api.session, self.other), ("error", "unauthorized"))
        self.assertEqual(await self.command(self.api.enroll, self.other, name="Other panel"),
                         ("error", "unauthorized"))
        status, second_panel = await self.command(self.api.enroll, self.user,
                                                   panel_id="2" * 32, name="New panel")
        self.assertEqual(status, "ok")
        self.assertEqual(second_panel["status"], "pending")
        self.assertNotEqual(second_panel["panel_id"], self.panel_id)
        self.assertEqual(await self.command(self.api.list_panels, self.other), ("error", "unauthorized"))
        status, result = await self.command(self.api.list_panels, self.admin)
        self.assertEqual(status, "ok")
        self.assertEqual(result["panels"][0]["account_name"], self.user.name)
        self.assertIsNotNone(result["panels"][0]["last_seen"])

    async def test_shared_account_two_independent_physical_panels_and_role_gate(self):
        first = "1" * 32
        second = "2" * 32
        # The account is assigned before any mobile_app registration.
        status, normal = await self.command(self.api.identity, self.user)
        self.assertEqual(status, "ok")
        self.assertTrue(normal["mobile_app_registration_allowed"])
        status, assigned = await self.command(self.api.assign_account, self.admin,
                                              expected_revision=1, user_id=self.user.id, enabled=True)
        self.assertEqual(status, "ok")
        status, identity = await self.command(self.api.identity, self.user)
        self.assertEqual(status, "ok")
        self.assertEqual(identity["account_role"], "panels")
        self.assertFalse(identity["mobile_app_registration_allowed"])
        self.assertFalse(identity["presence_allowed"])
        await self.command(self.api.enroll, self.user, panel_id=first, name="Living")
        await self.command(self.api.enroll, self.user, panel_id=second, name="Studio")
        self.assertEqual(len(self.api.panels_for_entry(self.hass, self.entry)), 2)
        self.assertEqual(await self.command(self.api.session, self.other, panel_id=first), ("error", "unauthorized"))
        await self.command(self.api.configure, self.admin, panel_id=first,
                           expected_revision=1, status="approved", room_id="living")
        await self.command(self.api.configure, self.admin, panel_id=second,
                           expected_revision=1, status="approved", room_id="studio")
        a = self.api.panel_for_user(self.hass, self.entry, self.user, first)
        b = self.api.panel_for_user(self.hass, self.entry, self.user, second)
        self.assertEqual(self.projection(self.manifest, self.user, panel=a)["rooms"], [{"id": "living"}])
        self.assertEqual(self.projection(self.manifest, self.user, panel=b)["rooms"], [{"id": "studio"}])
        self.assertEqual((await self.command(self.api.states, self.user, panel_id=first))[1][0]["entity_id"],
                         "light.living")
        self.assertEqual((await self.command(self.api.states, self.user, panel_id=second))[1][0]["entity_id"],
                         "light.studio")
        await self.command(self.api.configure, self.admin, panel_id=first,
                           expected_revision=2, status="revoked")
        self.assertEqual(await self.command(self.api.states, self.user, panel_id=first),
                         ("error", "panel_session_required"))
        self.assertEqual((await self.command(self.api.session, self.user, panel_id=second))[1]["status"], "approved")
