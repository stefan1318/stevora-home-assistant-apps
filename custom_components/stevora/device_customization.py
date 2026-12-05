"""Validated presentation-only device customization for portable STEVORA installations.

No profile grants Home Assistant service permissions or writes to HA registries.
Backlights use a separate nested capability contract.
"""
from __future__ import annotations

import re

ALLOWED_LAYOUTS = frozenset({"info", "compact", "expanded"})
ALLOWED_DISPLAY_CATEGORIES = frozenset({"auto", "lighting", "switches", "climate", "fans", "covers", "media", "sensors", "binary_sensors", "locks", "energy"})
ALLOWED_CONTROLS = {
    "light": frozenset({"toggle", "brightness", "color", "color_temp", "effect"}),
    "switch": frozenset({"toggle"}),
    "fan": frozenset({"toggle", "percentage", "preset_mode", "oscillate", "direction"}),
    "climate": frozenset({"temperature", "temperature_range", "hvac_mode", "fan_mode", "preset_mode",
                          "swing_mode", "turn_on", "turn_off"}),
    "cover": frozenset({"open", "close", "stop", "position", "tilt"}),
    "media_player": frozenset({
        "play_pause", "volume", "source", "turn_on", "turn_off", "volume_up", "volume_down",
        "previous_track", "next_track", "media_stop", "sound_mode", "volume_mute",
    }),
    "vacuum": frozenset({"start", "pause", "stop", "return_to_base", "locate", "clean_spot", "fan_speed"}),
    "alarm_control_panel": frozenset({
        "alarm_arm_home", "alarm_arm_away", "alarm_arm_night", "alarm_arm_vacation",
        "alarm_arm_custom_bypass", "alarm_disarm",
    }),
    "lock": frozenset({"lock", "unlock", "open"}),
    "valve": frozenset({"open", "close", "stop", "position"}),
    "water_heater": frozenset({"temperature", "operation_mode", "toggle", "away_mode"}),
    "humidifier": frozenset({"toggle", "humidity", "mode"}),
    "lawn_mower": frozenset({"start_mowing", "pause", "dock", "stop"}),
    "siren": frozenset({"turn_on", "turn_off"}),
    "remote": frozenset({"toggle"}),
    "timer": frozenset({"start", "pause", "cancel", "finish"}),
    "counter": frozenset({"increment", "decrement", "reset"}),
    "input_boolean": frozenset({"toggle"}),
    "button": frozenset({"press"}),
    "input_button": frozenset({"press"}),
    "scene": frozenset({"activate"}),
    "script": frozenset({"activate", "cancel"}),
    "input_number": frozenset({"set_value"}),
    "input_select": frozenset({"select_option"}),
    "automation": frozenset({"enable", "disable", "trigger"}),
    "number": frozenset({"set_value"}),
    "select": frozenset({"select_option"}),
    "sensor": frozenset(),
    "binary_sensor": frozenset(),
}
# Keep backlights out of the standalone device controls.
FORBIDDEN_CONTROL_TERMS = ("backlight", "back light", "подсвет")


def is_backlight_entity(*names) -> bool:
    """Identify backlights by original names as well as entity IDs."""
    for name in names:
        normalized = re.sub(r"[\s_-]+", " ", str(name or "").casefold())
        if any(term in normalized for term in FORBIDDEN_CONTROL_TERMS):
            return True
    return False


def is_registered_backlight(entity):
    """Recognize a configuration child with a physical registry association."""
    return (
        getattr(entity, "entity_category", None) == "config"
        and bool(getattr(entity, "device_id", None))
        and entity.entity_id.partition(".")[0] in {"light", "switch"}
        and is_backlight_entity(entity.entity_id, entity.original_name)
    )


def is_backlight_candidate(entity):
    return (
        entity.entity_id.partition(".")[0] in {"light", "switch"}
        and is_backlight_entity(entity.entity_id, entity.name, entity.original_name)
    )


def is_physical_parent(entity):
    return (
        bool(getattr(entity, "device_id", None))
        and getattr(entity, "entity_category", None) is None
        and not entity.hidden_by and not entity.disabled_by
        and not is_backlight_entity(entity.entity_id, entity.name, entity.original_name)
    )


def permitted_controls(entity_id, supported_features=0, attributes=None, source_name=None):
    """Conservative domain-level options; HA enforces capabilities at action time.

    Features and attributes can further narrow controls in the client; never
    treat this list as authorization to execute a service.
    """
    if is_backlight_entity(entity_id, source_name):
        return []
    domain = entity_id.split(".", 1)[0]
    return sorted(ALLOWED_CONTROLS.get(domain, frozenset()))


def validate_profile(entity_id, profile, valid_areas):
    if not isinstance(profile, dict):
        return "Profile must be an object"
    if set(profile) - {"name", "icon", "layout", "controls", "area_id", "user_ids", "display_category", "backlight_parent"}:
        return "Unsupported profile field"
    parent = profile.get("backlight_parent")
    if parent is not None and (not isinstance(parent, str) or not re.fullmatch(r"[a-z0-9_]+\.[a-z0-9_]+", parent)):
        return "Invalid parent entity"
    name = profile.get("name", "")
    icon = profile.get("icon", "")
    layout = profile.get("layout", "compact")
    controls = profile.get("controls", [])
    area = profile.get("area_id")
    users = profile.get("user_ids", [])
    if not isinstance(name, str) or len(name.strip()) > 80:
        return "Invalid name"
    if not isinstance(icon, str) or len(icon) > 64 or (icon and not icon.startswith("mdi:")):
        return "Icon must be an mdi: identifier"
    if layout not in ALLOWED_LAYOUTS:
        return "Invalid layout"
    category = profile.get("display_category", "auto")
    if not isinstance(category, str) or category not in ALLOWED_DISPLAY_CATEGORIES:
        return "Invalid display category"
    if not isinstance(controls, list) or len(controls) != len(set(map(str, controls))):
        return "Invalid controls"
    if any(not isinstance(item, str) or item not in permitted_controls(entity_id) for item in controls):
        return "Unsupported or forbidden control"
    if area is not None and area not in valid_areas:
        return "Unknown room"
    if not isinstance(users, list) or any(not isinstance(item, str) for item in users) or len(users) != len(set(users)):
        return "Invalid users"
    return None


def normalize_profile(profile):
    result = {
        "name": profile.get("name", "").strip(),
        "icon": profile.get("icon", "").strip(),
        "layout": profile.get("layout", "compact"),
        "display_category": profile.get("display_category", "auto"),
        "area_id": profile.get("area_id"),
        "user_ids": list(profile.get("user_ids", [])),
    }
    if profile.get("backlight_parent"):
        result["backlight_parent"] = profile["backlight_parent"]
    # Absent controls uses defaults; an explicit [] remains information-only.
    if "controls" in profile:
        result["controls"] = list(profile["controls"])
    return result
