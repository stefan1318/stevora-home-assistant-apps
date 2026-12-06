"""Project STEVORA capabilities to the invoking Home Assistant user's permissions.

The server manifest is discovery data, never authorization for device actions.
"""
import json
import zlib

from homeassistant.auth.permissions.const import POLICY_CONTROL, POLICY_READ


def project_manifest_for_user(manifest: dict, user, *, panel=None) -> dict:
    """Return a fresh, permission-scoped manifest without mutating the source."""
    is_admin = bool(user.is_admin)
    allowed_rooms = None
    if panel is not None:
        allowed_rooms = set(panel["allowed_room_ids"]) if (
            panel["status"] == "approved" and user.is_active and not (is_admin or user.system_generated)
        ) else set()
        is_admin = False
    visible = {
        item["entity_id"]
        for item in manifest["entities"]
        if (is_admin or user.permissions.check_entity(item["entity_id"], POLICY_READ))
        and (is_admin or not item.get("user_ids") or user.id in item["user_ids"])
        and (allowed_rooms is None or (item["area_id"] in allowed_rooms
             and item["entity_id"].partition(".")[0] not in {"person", "device_tracker", "zone"}))
    }
    visible.difference_update(
        item["entity_id"] for item in manifest["entities"]
        if item.get("manual_parent") and item["manual_parent"] not in visible
    )
    controllable = sorted(
        entity_id
        for entity_id in visible
        if is_admin or user.permissions.check_entity(entity_id, POLICY_CONTROL)
    )

    entities = [
        item if is_admin else {key: value for key, value in item.items() if key != "user_ids"}
        for item in manifest["entities"] if item["entity_id"] in visible
    ]
    visible_areas = {item["area_id"] for item in entities}
    if panel is not None:
        # Keep explicitly assigned room tabs even if HA currently exposes no
        # entities in one of them. Never expand visible/controllable entities.
        visible_areas.update(allowed_rooms)
    rooms = [
        room
        for room in manifest["rooms"]
        if is_admin or room["id"] in visible_areas
    ]
    mappings = {
        room["id"]: sorted(
            entity_id for entity_id in manifest["mappings"].get(room["id"], [])
            if entity_id in visible
        )
        for room in rooms
    }
    domain_mappings = {
        domain: sorted(entity_id for entity_id in values if entity_id in visible)
        for domain, values in manifest["domain_mappings"].items()
    }
    capabilities = {
        **{domain: bool(values) for domain, values in domain_mappings.items()},
        "voice": bool(manifest["capabilities"].get("voice", False)) and (
            panel is None or bool(allowed_rooms and panel["voice"])
        ),
    }
    projected = {
        **manifest,
        "rooms": rooms,
        "mappings": mappings,
        "domain_mappings": domain_mappings,
        "entities": entities,
        "capabilities": capabilities,
        "controllable_entities": controllable,
    }
    if panel is not None:
        projected["account_role"] = "panels"
        projected["preferred_language"] = panel["language"]
    # Prevent clients from conflating different users' manifest revisions.
    scope = {
        "source_revision": manifest["revision"],
        "rooms": rooms,
        "mappings": mappings,
        "domain_mappings": domain_mappings,
        "controllable_entities": controllable,
    }
    if panel is not None:
        scope["panel_revision"] = panel["config_revision"]
    projected["revision"] = zlib.crc32(
        json.dumps(scope, sort_keys=True).encode("utf-8")
    )
    if not is_admin:
        # The audit contains other users' hidden/unassigned entity identifiers.
        projected.pop("discovery_diagnostics", None)
    return projected
