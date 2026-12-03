"""Authenticated, installation-scoped Wall Panel enrollment and configuration."""
from __future__ import annotations

from datetime import datetime, timezone
import logging
import re
from time import monotonic

import voluptuous as vol
from homeassistant.auth.permissions.const import POLICY_READ
from homeassistant.components import websocket_api
from homeassistant.core import callback

from .admin_managers import require_admin
from .assistant_manager import available_pipelines
from .const import DOMAIN
from .discovery import UNASSIGNED_ROOM, build_manifest
from .permissions import project_manifest_for_user
from .panel_registry import panel_for_user, panel_manager, panels_for_entry

_LOGGER = logging.getLogger(__name__)
API = "stevora/os/v2/panel"
VERSION = 2
PANEL_ID = vol.All(str, vol.Match(re.compile(r"[0-9a-f]{32}\Z")))
IDENTIFIER = vol.All(str, vol.Length(min=1, max=128))


def _entry(hass, connection, msg):
    if msg["schema_version"] != VERSION:
        connection.send_error(msg["id"], "unsupported_version", "Unsupported panel schema version")
        return None
    entry = next((item for item in hass.config_entries.async_entries(DOMAIN)
                  if item.entry_id == msg["installation_id"]), None)
    if entry is None:
        connection.send_error(msg["id"], "installation_mismatch", "The installation has changed")
        return None
    return entry


def _eligible(user):
    return user is not None and user.is_active and not (user.is_admin or user.system_generated)


def _public(panel):
    return {key: value for key, value in panel.items() if key != "user_id"}


def _session(hass, entry, panel):
    result = _public(panel)
    pipelines = {item["id"] for item in available_pipelines(hass)}
    if panel["status"] != "approved" or panel["pipeline_id"] not in pipelines:
        result.update(voice=False, pipeline_id=None)
    if panel["status"] != "approved":
        result.update(room_id=None, allowed_room_ids=[], kiosk=False, proximity=False)
    return {"schema_version": VERSION, "installation_id": entry.entry_id,
            "account_role": "panels", **result}


def _seen(hass, entry, panel_id):
    visits = hass.data[DOMAIN].setdefault("_panel_last_seen", {})
    visits[(entry.entry_id, panel_id)] = datetime.now(timezone.utc).isoformat()


async def _save(manager, entry, panel, *, previous_id=None):
    installations = dict(manager.data.get("wall_panels", {}))
    panels = dict(installations.get(entry.entry_id, {}))
    if previous_id is not None:
        panels.pop(previous_id, None)
    panels[panel["panel_id"]] = panel
    installations[entry.entry_id] = panels
    await manager.save_state({**manager.data, "revision": manager.data["revision"] + 1,
                              "wall_panels": installations})


@websocket_api.websocket_command({
    "type": API + "/enroll",
    vol.Required("schema_version"): int,
    vol.Required("installation_id"): IDENTIFIER,
    vol.Required("panel_id"): PANEL_ID,
    vol.Required("name"): vol.All(str, vol.Strip, vol.Length(min=1, max=80)),
})
@websocket_api.async_response
async def enroll(hass, connection, msg):
    entry = _entry(hass, connection, msg)
    if entry is None:
        return
    if not _eligible(connection.user):
        connection.send_error(msg["id"], "unauthorized", "An active non-administrator Panels account is required")
        return
    manager = panel_manager(hass)
    async with manager.lock:
        panels = panels_for_entry(hass, entry)
        panel = panel_for_user(hass, entry, connection.user)
        previous_id = None
        config_revision = 1
        if panel is not None and panel["panel_id"] != msg["panel_id"]:
            if not panel.get("rebind_pending"):
                connection.send_error(msg["id"], "account_assigned", "This account already has an assigned panel")
                return
            previous_id = panel["panel_id"]
            config_revision = panel["config_revision"] + 1
            panel = None
        if panel is None:
            if (previous_id is None and len(panels) >= 100) or msg["panel_id"] in panels:
                connection.send_error(msg["id"], "enrollment_unavailable", "This panel could not be enrolled")
                return
            panel = {
                "panel_id": msg["panel_id"], "user_id": connection.user.id, "name": msg["name"],
                "status": "pending", "config_revision": config_revision, "room_id": None, "allowed_room_ids": [],
                "language": "en", "orientation": "auto", "kiosk": False, "voice": False,
                "proximity": False, "pipeline_id": None,
            }
            await _save(manager, entry, panel, previous_id=previous_id)
            if previous_id is not None:
                hass.data[DOMAIN].get("_panel_last_seen", {}).pop((entry.entry_id, previous_id), None)
            _LOGGER.info("Wall panel enrollment requested: installation=%s panel=%s user=%s",
                         entry.entry_id, panel["panel_id"], connection.user.id)
    _seen(hass, entry, panel["panel_id"])
    connection.send_result(msg["id"], _session(hass, entry, panel))


@websocket_api.websocket_command({
    "type": API + "/session",
    vol.Required("schema_version"): int,
    vol.Required("installation_id"): IDENTIFIER,
    vol.Required("panel_id"): PANEL_ID,
})
@websocket_api.async_response
async def session(hass, connection, msg):
    entry = _entry(hass, connection, msg)
    if entry is None:
        return
    panel = panel_for_user(hass, entry, connection.user)
    if not _eligible(connection.user) or panel is None or panel["panel_id"] != msg["panel_id"]:
        connection.send_error(msg["id"], "unauthorized", "Panel enrollment is required")
        return
    _seen(hass, entry, panel["panel_id"])
    connection.send_result(msg["id"], _session(hass, entry, panel))


def _approved_panel(hass, entry, user, panel_id):
    panel = panels_for_entry(hass, entry).get(panel_id)
    if panel is not None and panel["user_id"] == user.id and panel["status"] == "approved" and _eligible(user):
        return panel
    return None


@websocket_api.websocket_command({
    "type": API + "/voice/claim",
    vol.Required("schema_version"): int,
    vol.Required("installation_id"): IDENTIFIER,
    vol.Required("panel_id"): PANEL_ID,
    vol.Required("pipeline_id"): IDENTIFIER,
})
@callback
def claim_voice(hass, connection, msg):
    """Allow one wake-triggered Assist launch per installation within a short window."""
    entry = _entry(hass, connection, msg)
    if entry is None:
        return
    panel = _approved_panel(hass, entry, connection.user, msg["panel_id"])
    config = _session(hass, entry, panel) if panel is not None else None
    if not config or not config["voice"] or config["pipeline_id"] != msg["pipeline_id"]:
        connection.send_error(msg["id"], "voice_not_authorized", "Panel voice configuration has changed")
        return
    leases = hass.data[DOMAIN].setdefault("_panel_voice_leases", {})
    now = monotonic()
    for installation in [key for key, expiry in leases.items() if expiry <= now]:
        del leases[installation]
    granted = entry.entry_id not in leases
    if granted:
        leases[entry.entry_id] = now + 8.0
    connection.send_result(msg["id"], {
        "installation_id": entry.entry_id, "panel_id": panel["panel_id"],
        "pipeline_id": config["pipeline_id"], "granted": granted,
    })


def _visible_ids(hass, entry, user, panel):
    manifest = project_manifest_for_user(
        build_manifest(hass, entry, adaptive=True, advanced_children=True), user, panel=panel,
    )
    return {item["entity_id"] for item in manifest["entities"]}


def _state_data(state):
    if state is None:
        return None
    return {
        "entity_id": state.entity_id, "state": state.state,
        "attributes": dict(state.attributes), "last_changed": state.last_changed.isoformat(),
        "last_updated": state.last_updated.isoformat(),
    }


@websocket_api.websocket_command({
    "type": API + "/states",
    vol.Required("schema_version"): int,
    vol.Required("installation_id"): IDENTIFIER,
    vol.Required("panel_id"): PANEL_ID,
})
@callback
def states(hass, connection, msg):
    entry = _entry(hass, connection, msg)
    if entry is None:
        return
    panel = _approved_panel(hass, entry, connection.user, msg["panel_id"])
    if panel is None:
        connection.send_error(msg["id"], "panel_session_required", "An approved panel session is required")
        return
    ids = _visible_ids(hass, entry, connection.user, panel)
    connection.send_result(msg["id"], [_state_data(state) for entity_id in sorted(ids)
                                       if (state := hass.states.get(entity_id)) is not None])


@websocket_api.websocket_command({
    "type": API + "/states/subscribe",
    vol.Required("schema_version"): int,
    vol.Required("installation_id"): IDENTIFIER,
    vol.Required("panel_id"): PANEL_ID,
})
@callback
def subscribe_states(hass, connection, msg):
    entry = _entry(hass, connection, msg)
    if entry is None:
        return
    user = connection.user
    panel_id = msg["panel_id"]
    panel = _approved_panel(hass, entry, user, panel_id)
    if panel is None:
        connection.send_error(msg["id"], "panel_session_required", "An approved panel session is required")
        return
    manager = panel_manager(hass)
    revision = manager.data["revision"]
    allowed = _visible_ids(hass, entry, user, panel)

    @callback
    def invalidate(_event):
        nonlocal allowed, revision
        current = _approved_panel(hass, entry, user, panel_id)
        allowed = _visible_ids(hass, entry, user, current) if current is not None else set()
        revision = manager.data["revision"]

    @callback
    def state_changed(event):
        entity_id = event.data["entity_id"]
        if (entity_id not in allowed or revision != manager.data["revision"]
                or entry not in hass.config_entries.async_entries(DOMAIN)
                or _approved_panel(hass, entry, user, panel_id) is None
                or not user.permissions.check_entity(entity_id, POLICY_READ)):
            return
        connection.send_event(msg["id"], {
            "event_type": "state_changed",
            "time_fired": event.time_fired.isoformat(),
            "data": {"entity_id": entity_id, "new_state": _state_data(event.data.get("new_state"))},
        })

    removers = [hass.bus.async_listen(event, invalidate) for event in (
        "stevora_manifest_changed", "entity_registry_updated", "device_registry_updated", "area_registry_updated",
    )]
    removers.append(hass.bus.async_listen("state_changed", state_changed))

    @callback
    def unsubscribe():
        for remove in removers:
            remove()

    connection.subscriptions[msg["id"]] = unsubscribe
    connection.send_result(msg["id"])


@websocket_api.websocket_command({
    "type": API + "/list",
    vol.Required("schema_version"): int,
    vol.Required("installation_id"): IDENTIFIER,
})
@websocket_api.async_response
async def list_panels(hass, connection, msg):
    if not require_admin(connection, msg):
        return
    entry = _entry(hass, connection, msg)
    if entry is None:
        return
    visits = hass.data[DOMAIN].get("_panel_last_seen", {})
    users = {user.id: user for user in await hass.auth.async_get_users()}
    panels = [{**_public(panel),
               "account_name": getattr(users.get(panel["user_id"]), "name", None),
               "account_active": _eligible(users.get(panel["user_id"])),
               "last_seen": visits.get((entry.entry_id, panel["panel_id"]))}
              for panel in panels_for_entry(hass, entry).values()]
    manifest = build_manifest(hass, entry, adaptive=True)
    rooms = [room for room in manifest["rooms"] if room["id"] != UNASSIGNED_ROOM]
    connection.send_result(msg["id"], {"panels": panels, "rooms": rooms,
                                       "pipelines": available_pipelines(hass)})


@websocket_api.websocket_command({
    "type": API + "/configure",
    vol.Required("schema_version"): int,
    vol.Required("installation_id"): IDENTIFIER,
    vol.Required("panel_id"): PANEL_ID,
    vol.Required("expected_revision"): int,
    vol.Required("status"): vol.In(("approved", "revoked", "reset")),
    vol.Optional("room_id"): IDENTIFIER,
    vol.Optional("allowed_room_ids", default=list): vol.All([IDENTIFIER], vol.Length(max=100)),
    vol.Optional("language"): vol.In(("bg", "en")),
    vol.Optional("orientation"): vol.In(("auto", "portrait", "landscape")),
    vol.Optional("kiosk"): bool,
    vol.Optional("voice"): bool,
    vol.Optional("proximity"): bool,
    vol.Optional("pipeline_id"): vol.Any(None, IDENTIFIER),
})
@websocket_api.async_response
async def configure(hass, connection, msg):
    if not require_admin(connection, msg):
        return
    entry = _entry(hass, connection, msg)
    if entry is None:
        return
    manager = panel_manager(hass)
    async with manager.lock:
        panel = panels_for_entry(hass, entry).get(msg["panel_id"])
        if panel is None or panel["config_revision"] != msg["expected_revision"]:
            connection.send_error(msg["id"], "conflict", "Panel configuration has changed")
            return
        if msg["status"] == "approved":
            user = await hass.auth.async_get_user(panel["user_id"])
            if not _eligible(user):
                connection.send_error(msg["id"], "invalid_account", "The Panels account must be active and non-administrative")
                return
            visible = project_manifest_for_user(build_manifest(hass, entry, adaptive=True), user)
            room_ids = {room["id"] for room in visible["rooms"]} - {UNASSIGNED_ROOM}
            allowed = set(msg.get("allowed_room_ids", []))
            room_id = msg.get("room_id")
            if not room_id or not {room_id, *allowed} <= room_ids:
                connection.send_error(msg["id"], "invalid_room", "Choose rooms visible to the Panels account")
                return
            pipeline_id = msg.get("pipeline_id")
            pipelines = {item["id"] for item in available_pipelines(hass)}
            if (pipeline_id is not None and pipeline_id not in pipelines) or (msg.get("voice", False) and not pipeline_id):
                connection.send_error(msg["id"], "invalid_pipeline", "Choose an available Assist pipeline")
                return
            panel = {**panel, "room_id": room_id, "allowed_room_ids": sorted(allowed | {room_id}),
                     "language": msg.get("language", "en"), "orientation": msg.get("orientation", "auto"),
                     "kiosk": msg.get("kiosk", False), "voice": msg.get("voice", False),
                     "proximity": msg.get("proximity", False), "pipeline_id": pipeline_id}
        reset = msg["status"] == "reset"
        panel = {**panel, "status": "revoked" if reset else msg["status"], "rebind_pending": reset,
                 "config_revision": panel["config_revision"] + 1}
        await _save(manager, entry, panel)
    _LOGGER.info("Wall panel configured: installation=%s panel=%s status=%s administrator=%s",
                 entry.entry_id, panel["panel_id"], panel["status"], connection.user.id)
    connection.send_result(msg["id"], _session(hass, entry, panel))


def register(hass):
    for command in (enroll, session, states, subscribe_states, claim_voice, list_panels, configure):
        websocket_api.async_register_command(hass, command)
