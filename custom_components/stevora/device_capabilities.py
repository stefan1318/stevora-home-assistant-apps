"""HA-native capability inference for STEVORA profile selectors and controls.

Display category is visual only. Always execute services using actual HA domain.
The supported feature values follow HA EntityFeature flags; an explicit
supported_features=0 means no optional feature, not a missing declaration.
"""
from __future__ import annotations

from collections.abc import Mapping
from .device_customization import ALLOWED_CONTROLS, is_backlight_entity

DISPLAY_CATEGORIES = frozenset({
    "auto", "lighting", "switches", "climate", "fans", "covers",
    "media", "sensors", "binary_sensors", "locks", "energy",
})
DOMAIN_CATEGORIES = {
    "light": "lighting", "switch": "switches", "climate": "climate",
    "fan": "fans", "cover": "covers", "media_player": "media",
    "sensor": "sensors", "binary_sensor": "binary_sensors", "lock": "locks",
}
COLOR_MODES = frozenset({"hs", "rgb", "rgbw", "rgbww", "xy"})
BRIGHT_MODES = frozenset({"brightness", "color_temp", "hs", "rgb", "rgbw", "rgbww", "xy", "white"})


def display_category(entity_id, preference="auto"):
    actual = entity_id.partition(".")[0]
    return (preference if preference in DISPLAY_CATEGORIES and preference != "auto"
            else DOMAIN_CATEGORIES.get(actual, "switches"))


def available_controls(entity_id, state=None, source_name=None):
    """Controls actually advertised by an HA state, never fabricated RGB/actions."""
    if is_backlight_entity(entity_id, source_name):
        return []
    return controls_for_domain(entity_id.partition(".")[0], state)


def controls_for_domain(domain, state):
    """Infer state-supported controls after the caller applies its entity policy."""
    if domain not in ALLOWED_CONTROLS:
        return []
    if domain in ("sensor", "binary_sensor"):
        return []
    attrs = getattr(state, "attributes", None)
    if not isinstance(attrs, Mapping):
        attrs = {}
    flags = attrs.get("supported_features")
    # None is distinct from 0; the latter is explicit no-feature support.
    features = flags if isinstance(flags, int) and not isinstance(flags, bool) else None
    has = lambda mask: features is not None and bool(features & mask)
    seq = lambda name: isinstance(attrs.get(name), (list, tuple)) and bool(attrs[name])
    present = lambda name: attrs.get(name) is not None
    controls = set()

    if domain in {"light", "switch", "remote", "input_boolean", "humidifier"}:
        controls.add("toggle")
    if domain in {"button", "input_button"}:
        controls.add("press")
    elif domain in {"scene", "script"}:
        controls.add("activate")
        if domain == "script":
            controls.add("cancel")
    elif domain == "timer":
        controls.update(("start", "pause", "cancel", "finish"))
    elif domain == "counter":
        controls.update(("increment", "decrement", "reset"))
    elif domain == "light":
        modes = set(attrs.get("supported_color_modes") or [])
        if modes & BRIGHT_MODES or (not modes and present("brightness")):
            controls.add("brightness")
        if modes & COLOR_MODES:
            controls.add("color")
        if "color_temp" in modes or present("min_color_temp_kelvin"):
            controls.add("color_temp")
        if has(4) and seq("effect_list"):
            controls.add("effect")
    elif domain == "fan":
        controls.add("toggle")
        if has(1) or (features is None and present("percentage")):
            controls.add("percentage")
        if has(8) and seq("preset_modes"):
            controls.add("preset_mode")
        if has(2):
            controls.add("oscillate")
        if has(4):
            controls.add("direction")
    elif domain == "climate":
        if seq("hvac_modes"):
            controls.add("hvac_mode")
        if has(1) or (features is None and present("temperature")):
            controls.add("temperature")
        if has(2):
            controls.add("temperature_range")
        if has(128):
            controls.add("turn_off")
        if has(256):
            controls.add("turn_on")
        if has(8) and seq("fan_modes"):
            controls.add("fan_mode")
        if has(16) and seq("preset_modes"):
            controls.add("preset_mode")
        if has(32) and seq("swing_modes"):
            controls.add("swing_mode")
    elif domain == "cover":
        for key, flag in (("open", 1), ("close", 2), ("stop", 8),
                          ("position", 4), ("tilt", 128)):
            if has(flag):
                controls.add(key)
    elif domain == "media_player":
        # Home Assistant MediaPlayerEntityFeature and VacuumEntityFeature.
        for key, flag in (("turn_on", 128), ("turn_off", 256), ("volume", 4), ("volume_mute", 8),
                          ("volume_up", 1024), ("volume_down", 1024),
                          ("previous_track", 16), ("next_track", 32), ("media_stop", 4096)):
            if has(flag):
                controls.add(key)
        if has(1) or has(16384):
            controls.add("play_pause")
        if has(2048) and seq("source_list"):
            controls.add("source")
        if has(65536) and seq("sound_mode_list"):
            controls.add("sound_mode")
    elif domain == "vacuum":
        for key, flag in (("start", 8192), ("pause", 4), ("stop", 8),
                          ("return_to_base", 16), ("locate", 512), ("clean_spot", 1024)):
            if has(flag):
                controls.add(key)
        if has(32) and seq("fan_speed_list"):
            controls.add("fan_speed")
    elif domain == "valve":
        for key, flag in (("open", 1), ("close", 2), ("position", 4), ("stop", 8)):
            if has(flag):
                controls.add(key)
    elif domain == "water_heater":
        if has(1):
            controls.add("temperature")
        if has(2) and seq("operation_list"):
            controls.add("operation_mode")
        if has(4):
            controls.add("away_mode")
        if has(8):
            controls.add("toggle")
    elif domain == "humidifier":
        if present("min_humidity") and present("max_humidity"):
            controls.add("humidity")
        if has(1) and seq("available_modes"):
            controls.add("mode")
    elif domain == "lawn_mower":
        for key, flag in (("start_mowing", 1), ("pause", 2), ("dock", 4), ("stop", 8)):
            if has(flag):
                controls.add(key)
    elif domain == "siren":
        if has(1):
            controls.add("turn_on")
        if has(2):
            controls.add("turn_off")
    elif domain in {"number", "input_number"} and all(present(key) for key in ("min", "max", "step")):
        controls.add("set_value")
    elif domain in {"select", "input_select"} and seq("options"):
        controls.add("select_option")
    elif domain == "automation":
        controls.update(("enable", "disable", "trigger"))
    elif domain == "alarm_control_panel" and state is not None:
        controls.add("alarm_disarm")
        for key, flag in (("alarm_arm_home", 1), ("alarm_arm_away", 2),
                          ("alarm_arm_night", 4), ("alarm_arm_custom_bypass", 16),
                          ("alarm_arm_vacation", 32)):
            if has(flag):
                controls.add(key)
    elif domain == "lock" and state is not None and not attrs.get("code_format"):
        controls.update(("lock", "unlock"))
        if has(1):
            controls.add("open")

    return sorted(controls & ALLOWED_CONTROLS[domain])
