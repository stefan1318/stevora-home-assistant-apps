"""Look up a home-bound Wall Panel principal in the persisted OS configuration."""
from .const import DOMAIN


def panel_manager(hass):
    return hass.data.get(DOMAIN, {}).get("_admin_managers")


def panels_for_entry(hass, entry):
    manager = panel_manager(hass)
    return manager.data.get("wall_panels", {}).get(entry.entry_id, {}) if manager else {}


def panel_for_user(hass, entry, user):
    """Use only the account association stored in this installation."""
    if entry is None:
        return None
    return next((panel for panel in panels_for_entry(hass, entry).values()
                 if panel["user_id"] == user.id), None)
