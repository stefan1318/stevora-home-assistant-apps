"""Look up a home-bound Wall Panel principal in the persisted OS configuration."""
from .const import DOMAIN


def panel_manager(hass):
    return hass.data.get(DOMAIN, {}).get("_admin_managers")


def panels_for_entry(hass, entry):
    manager = panel_manager(hass)
    return manager.data.get("wall_panels", {}).get(entry.entry_id, {}) if manager else {}


def panel_for_user(hass, entry, user, panel_id=None):
    """Match both the authenticated user and the physical panel when specified."""
    if entry is None or user is None:
        return None
    panels = panels_for_entry(hass, entry)
    if panel_id is not None:
        panel = panels.get(panel_id)
        return panel if panel is not None and panel["user_id"] == user.id else None
    # Without panel_id, callers must use this ONLY to detect membership, not authorize actions.
    return next((panel for panel in panels.values() if panel["user_id"] == user.id), None)


def is_panel_account(hass, entry, user):
    if entry is None or user is None or not getattr(user, "id", None):
        return False
    manager = panel_manager(hass)
    assigned = manager.data.get("panel_account_ids", {}).get(entry.entry_id, []) if manager else []
    return user.id in assigned or panel_for_user(hass, entry, user) is not None


def unbound_panel_scope():
    """Fail closed for account-only requests that have no independently approved panel."""
    return {"status": "pending", "allowed_room_ids": [], "language": "en",
            "voice": False, "config_revision": 0}
