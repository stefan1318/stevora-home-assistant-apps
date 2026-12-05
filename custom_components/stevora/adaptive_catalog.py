"""Normalize permission-scoped Home Assistant evidence for all STEVORA clients."""
from __future__ import annotations

from collections import defaultdict
from hashlib import sha256
import json
import math

from .device_capabilities import DOMAIN_CATEGORIES as NATIVE_DOMAIN_CATEGORIES
from .device_customization import is_backlight_entity
from .localization import localize_name

VERSION = 1
LABELS = {
    "climate": ("Climate", "Климатизация"), "energy": ("Energy", "Енергия"),
    "water": ("Water", "Вода"), "security": ("Security", "Сигурност"),
    "lighting": ("Lighting", "Осветление"), "fans": ("Fans", "Вентилатори"),
    "covers": ("Covers", "Щори"), "media": ("Media", "Мултимедия"),
    "heat_pump": ("Heat pumps", "Термопомпи"), "irrigation": ("Irrigation", "Напояване"),
    "general": ("Devices", "Устройства"),
    "switches": ("Switches", "Ключове"), "sensors": ("Sensors", "Сензори"),
    "binary_sensors": ("Binary sensors", "Двоични сензори"), "locks": ("Locks", "Ключалки"),
}
ACTION_LABELS = {
    "temperature_range": ("Set temperature range", "Задай температурен диапазон"),
    "alarm_disarm": ("Disarm", "Дезактивирай алармата"),
    "alarm_arm_home": ("Arm home", "Активирай режим У дома"),
    "alarm_arm_away": ("Arm away", "Активирай режим Отсъствие"),
    "alarm_arm_night": ("Arm night", "Активирай нощен режим"),
    "alarm_arm_vacation": ("Arm vacation", "Активирай режим Ваканция"),
    "alarm_arm_custom_bypass": ("Arm custom bypass", "Активирай персонален режим"),
    "start_timer": ("Start timer", "Стартирай таймера"),
    "pause_timer": ("Pause timer", "Паузирай таймера"),
    "cancel": ("Cancel timer", "Отмени таймера"),
    "finish": ("Finish timer", "Завърши таймера"),
    "increment": ("Increment", "Увеличи"), "decrement": ("Decrement", "Намали"),
    "reset": ("Reset counter", "Нулирай брояча"),
    "volume_mute": ("Mute audio", "Заглушаване"),
    "open_valve": ("Open valve", "Отвори клапана"),
    "close_valve": ("Close valve", "Затвори клапана"),
    "stop_valve": ("Stop valve", "Спри клапана"),
    "operation_mode": ("Operation mode", "Режим на работа"),
    "away_mode": ("Away mode", "Режим отсъствие"),
    "humidity": ("Humidity setpoint", "Зададена влажност"),
    "mode": ("Mode", "Режим"),
    "start_mowing": ("Start mowing", "Стартирай косене"),
    "dock": ("Dock", "Върни в станцията"),
    "pause_mowing": ("Pause mowing", "Паузирай косенето"),
    "stop_mowing": ("Stop mowing", "Спри косенето"),
    "lock": ("Lock", "Заключи"), "unlock": ("Unlock", "Отключи"), "open": ("Open latch", "Отвори резето"),
    "press": ("Press", "Натисни"),
    "tilt": ("Tilt position", "Позиция на наклона"),
    "oscillate": ("Oscillation", "Осцилация"), "direction": ("Direction", "Посока"),
    "volume_up": ("Volume up", "Увеличи звука"), "volume_down": ("Volume down", "Намали звука"),
    "media_previous_track": ("Previous track", "Предишна песен"),
    "media_next_track": ("Next track", "Следваща песен"),
    "media_stop": ("Stop playback", "Спри възпроизвеждането"),
    "sound_mode": ("Sound mode", "Режим на звука"),
    "start": ("Start cleaning", "Стартирай почистване"), "pause": ("Pause cleaning", "Паузирай почистването"),
    "stop": ("Stop cleaning", "Спри почистването"), "return_to_base": ("Return to dock", "Върни в станцията"),
    "locate": ("Locate vacuum", "Намери прахосмукачката"), "clean_spot": ("Spot clean", "Почисти участъка"),
    "fan_speed": ("Suction mode", "Мощност на засмукване"),
    "turn_on": ("Turn on", "Включи"), "turn_off": ("Turn off", "Изключи"),
    "open_cover": ("Open", "Отвори"), "close_cover": ("Close", "Затвори"),
    "stop_cover": ("Stop", "Спри"), "media_play_pause": ("Play or pause", "Пусни или паузирай"),
    "hvac_mode": ("Mode", "Режим"), "fan_mode": ("Fan mode", "Режим на вентилатора"),
    "swing_mode": ("Swing mode", "Посока на въздуха"),
    "preset_mode": ("Preset", "Предварителна настройка"), "effect": ("Effect", "Ефект"),
    "source": ("Source", "Източник"), "brightness": ("Brightness", "Яркост"),
    "percentage": ("Speed", "Скорост"), "position": ("Position", "Позиция"),
    "volume": ("Volume", "Сила на звука"), "temperature": ("Setpoint", "Зададена температура"),
    "enable": ("Enable", "Включи"), "disable": ("Disable", "Изключи"),
    "color": ("Color", "Цвят"), "color_temp": ("Color temperature", "Цветна температура"),
    "trigger": ("Run", "Изпълни"),
    "set_value": ("Set value", "Задай стойност"), "select_option": ("Apply mode", "Приложи режим"),
}
DOMAIN_CATEGORIES = {
    "climate": "climate", "water_heater": "climate", "light": "lighting",
    "fan": "fans", "cover": "covers", "media_player": "media", "valve": "water",
    "alarm_control_panel": "security", "camera": "security", "lock": "security",
    "siren": "security",
}
CLASS_CATEGORIES = {
    "sensor": {
        "energy": "energy", "energy_storage": "energy", "power": "energy",
        "water": "water",
    },
    "binary_sensor": {
        "moisture": "water", "door": "security", "garage_door": "security",
        "window": "security", "motion": "security", "smoke": "security",
        "gas": "security", "carbon_monoxide": "security", "tamper": "security",
    },
}
NO_PARAMETER = {
    "light": {"toggle": ("turn_on", "turn_off")},
    "switch": {"toggle": ("turn_on", "turn_off")},
    "fan": {"toggle": ("turn_on", "turn_off")},
    "climate": {"turn_on": ("turn_on",), "turn_off": ("turn_off",)},
    "media_player": {
        "play_pause": ("media_play_pause",), "turn_on": ("turn_on",), "turn_off": ("turn_off",),
        "volume_up": ("volume_up",), "volume_down": ("volume_down",),
        "previous_track": ("media_previous_track",), "next_track": ("media_next_track",),
        "media_stop": ("media_stop",),
    },
    "valve": {"open": ("open_valve",), "close": ("close_valve",), "stop": ("stop_valve",)},
    "lawn_mower": {"start_mowing": ("start_mowing",), "dock": ("dock",)},
    "siren": {"turn_on": ("turn_on",), "turn_off": ("turn_off",)},
    "alarm_control_panel": {action: (action,) for action in (
        "alarm_disarm", "alarm_arm_home", "alarm_arm_away", "alarm_arm_night",
        "alarm_arm_vacation", "alarm_arm_custom_bypass",
    )},
    "lock": {"lock": ("lock",), "unlock": ("unlock",), "open": ("open",)},
    **{domain: {"toggle": ("turn_on", "turn_off")}
       for domain in ("remote", "input_boolean", "humidifier", "water_heater")},
    **{domain: {"press": ("press",)} for domain in ("button", "input_button")},
    "timer": {action: (action,) for action in ("cancel", "finish")},
    "counter": {action: (action,) for action in ("increment", "decrement", "reset")},
    "scene": {"activate": ("turn_on",)},
    "script": {"activate": ("turn_on",), "cancel": ("turn_off",)},
    "vacuum": {action: (action,) for action in ("start", "pause", "stop", "return_to_base", "locate", "clean_spot")},
    "cover": {"open": ("open_cover",), "close": ("close_cover",), "stop": ("stop_cover",)},
}
OPTIONS = {
    "climate": {"hvac_mode": ("set_hvac_mode", "hvac_modes"),
                "fan_mode": ("set_fan_mode", "fan_modes"),
                "swing_mode": ("set_swing_mode", "swing_modes"),
                "preset_mode": ("set_preset_mode", "preset_modes")},
    "fan": {"preset_mode": ("set_preset_mode", "preset_modes")},
    "light": {"effect": ("turn_on", "effect_list")},
    "media_player": {"source": ("select_source", "source_list"),
                     "sound_mode": ("select_sound_mode", "sound_mode_list")},
    "vacuum": {"fan_speed": ("set_fan_speed", "fan_speed_list")},
    "water_heater": {"operation_mode": ("set_operation_mode", "operation_list")},
    "humidifier": {"mode": ("set_mode", "available_modes")},
}
NUMERIC = {
    "light": {"brightness": ("turn_on", "brightness_pct", 100)},
    "fan": {"percentage": ("set_percentage", "percentage", 100)},
    "cover": {"position": ("set_cover_position", "position", 100),
              "tilt": ("set_cover_tilt_position", "tilt_position", 100)},
    "valve": {"position": ("set_valve_position", "position", 100)},
    "media_player": {"volume": ("volume_set", "volume_level", 1)},
}
MEASUREMENTS = {
    "climate": ("current_temperature", "current_humidity", "temperature",
                "target_temp_high", "target_temp_low", "hvac_action"),
    "water_heater": ("current_temperature", "temperature", "operation_mode", "away_mode"),
    "update": ("installed_version", "latest_version", "in_progress"),
    "calendar": ("message", "start_time", "end_time"),
    "person": ("source",),
    "cover": ("current_position", "current_tilt_position"),
    "fan": ("percentage",), "light": ("brightness", "color_temp_kelvin"),
    "media_player": ("volume_level",),
    "vacuum": ("fan_speed", "battery_level"),
    "valve": ("current_position",),
    "humidifier": ("current_humidity", "humidity", "mode"),
    "lawn_mower": ("battery_level",),
    "weather": ("temperature", "humidity", "pressure", "wind_speed", "visibility"),
    "air_quality": ("particulate_matter_2_5", "particulate_matter_10", "air_quality_index"),
    "timer": ("duration", "finishes_at", "remaining"),
    "sun": ("next_rising", "next_setting", "elevation", "azimuth"),
}
METADATA_ATTRIBUTES = frozenset({
    "device_class", "state_class", "unit_of_measurement", "supported_features",
    "supported_color_modes", "min_temp", "max_temp", "target_temp_step",
    "min_color_temp_kelvin", "max_color_temp_kelvin", "min", "max", "step", "options", "min_humidity", "max_humidity", "code_format", "code_arm_required",
    *(attribute for controls in OPTIONS.values() for _, attribute in controls.values()),
})


def number(value):
    return type(value) is int or (type(value) is float and math.isfinite(value))


def availability(state):
    if state is None:
        return "missing"
    return state.state if state.state in {"unknown", "unavailable"} else "available"


def metadata_signature(state):
    """Ignore ordinary telemetry ticks, which arrive through the scoped HA stream."""
    attrs = state.attributes if state is not None else {}
    domain = state.entity_id.partition(".")[0] if state is not None else ""
    return (availability(state), state.state if domain == "vacuum" else None,
            is_backlight_entity(attrs.get("friendly_name")),
            tuple((key, attrs.get(key)) for key in sorted(METADATA_ATTRIBUTES)),
            tuple(key for key in MEASUREMENTS.get(domain, ()) if attrs.get(key) is not None))


def action_specs(domain, controls, attrs, has_service):
    actions = []

    def add(action_id, service, parameters=None):
        if has_service(domain, service):
            actions.append({
                "id": action_id, "service": f"{domain}.{service}",
                "parameters": parameters or {},
                "labels": dict(zip(("en", "bg"), ACTION_LABELS[action_id])),
                "confirmation_required": domain in {
                    "switch", "cover", "climate", "automation", "vacuum", "valve",
                    "water_heater", "lawn_mower", "siren", "lock", "alarm_control_panel", "button",
                    "input_button", "scene", "script", "number", "select",
                },
            })

    if domain == "automation":
        for operation, service in (("enable", "turn_on"), ("disable", "turn_off"), ("trigger", "trigger")):
            if operation in controls:
                add(operation, service)
    for control, services in NO_PARAMETER.get(domain, {}).items():
        if control in controls:
            for service in services:
                parameters = None
                if domain == "alarm_control_panel" and (
                    attrs.get("code_format") or attrs.get("code_arm_required")
                ):
                    if service == "alarm_disarm" or attrs.get("code_arm_required", True):
                        parameters = {"code": {"type": "secret", "digits_only": attrs.get("code_format") == "number"}}
                add(service, service, parameters)
    for control, (service, attribute) in OPTIONS.get(domain, {}).items():
        choices = attrs.get(attribute)
        if control in controls and isinstance(choices, (tuple, list)):
            choices = list(dict.fromkeys(value for value in choices if isinstance(value, str)))
            if choices:
                add(control, service, {control: {"type": "enum", "options": choices}})
    for control, (service, field, upper) in NUMERIC.get(domain, {}).items():
        if control in controls:
            add(control, service, {field: {"type": "number" if upper == 1 else "integer",
                                           "min": 0, "max": upper}})
    for control, service, parameter in {
        "media_player": (("volume_mute", "volume_mute", "is_volume_muted"),),
        "water_heater": (("away_mode", "set_away_mode", "away_mode"),),
        "fan": (("oscillate", "oscillate", "oscillating"),),
    }.get(domain, ()):
        if control in controls:
            add(control, service, {parameter: {"type": "boolean"}})
    if domain == "fan" and "direction" in controls:
        add("direction", "set_direction", {"direction": {"type": "enum", "options": ["forward", "reverse"]}})
    if domain == "timer":
        for control in ("start", "pause"):
            if control in controls:
                add(f"{control}_timer", control)
    if domain == "lawn_mower":
        for control in ("pause", "stop"):
            if control in controls:
                add(f"{control}_mowing", control)
    if domain == "humidifier" and "humidity" in controls:
        lower, upper = attrs.get("min_humidity"), attrs.get("max_humidity")
        if type(lower) is int and type(upper) is int and 0 <= lower <= upper <= 100:
            add("humidity", "set_humidity", {"humidity": {"type": "integer", "min": lower, "max": upper}})
    if domain == "light":
        if "color" in controls:
            add("color", "turn_on", {"rgb_color": {"type": "rgb"}})
        if "color_temp" in controls:
            low, high = (attrs.get(key) for key in ("min_color_temp_kelvin", "max_color_temp_kelvin"))
            if type(low) is int and type(high) is int and 0 < low <= high:
                add("color_temp", "turn_on", {"color_temp_kelvin": {"type": "integer", "min": low, "max": high}})
    if domain in {"number", "input_number"} and "set_value" in controls:
        lower, upper, step = (attrs.get(key) for key in ("min", "max", "step"))
        if all(number(value) for value in (lower, upper, step)) and lower < upper and step > 0:
            add("set_value", "set_value", {"value": {
                "type": "number", "min": lower, "max": upper, "step": step, "enforce_step": True,
            }})
    if domain in {"select", "input_select"} and "select_option" in controls:
        values = attrs.get("options")
        if isinstance(values, (tuple, list)):
            options = list(dict.fromkeys(value for value in values if isinstance(value, str) and value))
            if options:
                add("select_option", "select_option", {"option": {"type": "enum", "options": options}})
    if domain in {"climate", "water_heater"} and {"temperature", "temperature_range"}.intersection(controls):
        lower, upper = attrs.get("min_temp"), attrs.get("max_temp")
        if number(lower) and number(upper) and lower <= upper:
            parameter = {"type": "number", "min": lower, "max": upper}
            step = attrs.get("target_temp_step")
            if number(step) and step > 0:
                parameter["step"] = step
            if "temperature" in controls:
                add("temperature", "set_temperature", {"temperature": parameter})
            if "temperature_range" in controls:
                add("temperature_range", "set_temperature",
                    {"target_temp_low": parameter, "target_temp_high": parameter})
    return actions


def valid_parameters(parameters, schema):
    if parameters.keys() != schema.keys():
        return False
    for key, field in schema.items():
        value = parameters[key]
        if field["type"] == "enum":
            if not isinstance(value, str) or value not in field["options"]:
                return False
        elif field["type"] == "boolean":
            if type(value) is not bool:
                return False
        elif field["type"] == "secret":
            if not isinstance(value, str) or not value.strip() or len(value) > 1024:
                return False
            if field.get("digits_only") and not (value.isascii() and value.isdecimal()):
                return False
        elif field["type"] == "rgb":
            if not isinstance(value, list) or len(value) != 3 or any(
                type(channel) is not int or not 0 <= channel <= 255 for channel in value
            ):
                return False
        elif (not number(value) or not field["min"] <= value <= field["max"]
              or (field["type"] == "integer" and type(value) is not int)):
            return False
        elif field.get("enforce_step"):
            steps = (value - field["min"]) / field["step"]
            if not math.isfinite(steps) or not math.isclose(steps, round(steps), abs_tol=1e-8, rel_tol=0):
                return False
    if {"target_temp_low", "target_temp_high"} <= schema.keys():
        return parameters["target_temp_low"] <= parameters["target_temp_high"]
    return True


def live_controls(domain, state, controls):
    """Match HA Vacuum More Info state gates without treating unknown as offline."""
    if domain != "vacuum":
        status = availability(state)
        return controls if status == "available" or (
            status == "unknown" and domain in {"button", "input_button"}
        ) else ()
    if state is None or state.state == "unavailable":
        return ()
    disabled = {
        "cleaning": {"start"},
        "on": {"start"},
        "docked": {"pause", "stop"},
        "off": {"pause", "stop"},
        "idle": {"pause", "stop"},
        "returning": {"pause", "return_to_base"},
    }.get(state.state, {"pause"})
    return [control for control in controls if control not in disabled]


def group_availability(members):
    statuses = {member["availability"] for member in members}
    if len(statuses) == 1:
        return next(iter(statuses))
    return "degraded" if "available" in statuses else "unavailable"


def build_catalog(scoped, states, has_service, overrides, language, *, configuration_revision=None):
    """Derive every device, system and action from the caller's visible entities."""
    controllable = set(scoped["controllable_entities"])
    capabilities, grouped = [], defaultdict(list)
    primary_devices = {(item["device_id"], item["area_id"]) for item in scoped["entities"]
                       if item["device_id"] and item["entity_category"] is None
                       and not item.get("advanced_child")}
    primary_entities = {item["entity_id"] for item in scoped["entities"]
                        if item["device_id"] and item["entity_category"] is None
                        and not item.get("advanced_child")}
    for item in scoped["entities"]:
        advanced = item.get("advanced_child")
        if advanced and ((item["device_id"], item["area_id"]) not in primary_devices
                         or (item.get("manual_parent") and item["manual_parent"] not in primary_entities)):
            continue
        entity_id, domain = item["entity_id"], item["domain"]
        state = states(entity_id)
        attrs = state.attributes if state is not None else {}
        stable_id = "registry:" + item["registry_id"] if item["registry_id"] else "entity:" + entity_id
        device_id = "device:" + item["device_id"] if item["device_id"] else stable_id
        device_class = item["device_class"] or attrs.get("device_class")
        category = CLASS_CATEGORIES.get(domain, {}).get(device_class)
        if category:
            source = "ha_device_class"
        else:
            category = DOMAIN_CATEGORIES.get(domain) or NATIVE_DOMAIN_CATEGORIES.get(domain)
            source = "ha_domain" if category else "fallback"
        manual = item["profile_category"]
        if manual not in LABELS:
            manual = overrides.get(device_id, {}).get("category")
        if manual in LABELS:
            category, source = manual, "admin"
        controls = item["controls"] if item["controls"] is not None else item["available_controls"]
        actions = []
        energy = category == "energy"
        explicit_energy = energy and source == "admin" and item["controls"] is not None
        if energy and not explicit_energy:
            controls = []
        controls = live_controls(domain, state, controls)
        if (entity_id in controllable and controls
                and (item["entity_category"] is None or advanced or
                     (explicit_energy and item["entity_category"] == "config"))
                and item["layout"] != "info"):
            actions = action_specs(domain, controls, attrs, has_service)
            if advanced or energy:
                for action in actions:
                    action["confirmation_required"] = True
        capability = {
            "id": stable_id, "entity_id": entity_id, "device_id": device_id,
            "area_id": item["area_id"], "semantic_type": domain,
            **({"advanced_child": advanced} if advanced else {}),
            "device_class": device_class, "state_class": attrs.get("state_class"),
            "unit": attrs.get("unit_of_measurement"),
            "diagnostic": item["entity_category"] == "diagnostic",
            "configuration": item["entity_category"] == "config",
            "availability": availability(state), "read_only": not actions,
            "measurements": ["state", *[key for key in MEASUREMENTS.get(domain, ()) if attrs.get(key) is not None]],
            "names": {locale: localize_name(item["source_name"], locale, item["translations"])
                      for locale in ("bg", "en")},
            "icon": item["icon"], "layout": item["layout"], "actions": actions,
            "classification": {"category": category or "general", "source": source,
                               "confidence": "confirmed" if source == "admin" else
                               "high" if category else "unknown"},
        }
        capabilities.append(capability)
        grouped[device_id].append(capability)

    device_names = {
        "device:" + row["device_id"]: row["device_name"]
        for row in scoped["entities"] if row.get("device_id") and row.get("device_name")
    }
    devices, systems = [], defaultdict(list)
    for device_id, members in sorted(grouped.items()):
        devices.append({
            "id": device_id,
            **({"name": device_names[device_id]} if device_id in device_names else {}),
            "area_ids": sorted({item["area_id"] for item in members}),
            "capability_ids": [item["id"] for item in members],
            "availability": group_availability([item for item in members if not item.get("advanced_child")]),
            **({"override": overrides.get(device_id, {})} if configuration_revision is not None else {}),
        })
        group = overrides.get(device_id, {}).get("group")
        for item in members:
            if item.get("advanced_child"):
                continue
            grouping_key = f"group:{group}" if group else device_id
            systems[(item["classification"]["category"], grouping_key)].append(item)

    payload = {
        "schema_version": VERSION, "installation_id": scoped["installation_id"],
        "language": language, "rooms": scoped["rooms"], "devices": devices,
        "capabilities": capabilities,
        "systems": [{
            "id": f"{category}:{group}", "category": category,
            "labels": dict(zip(("en", "bg"), LABELS[category])),
            "device_ids": sorted({item["device_id"] for item in members}),
            "area_ids": sorted({item["area_id"] for item in members}),
            "capability_ids": [item["id"] for item in members],
            "availability": group_availability(members),
        } for (category, group), members in sorted(systems.items())],
    }
    if configuration_revision is not None:
        payload["management"] = {
            "configuration_revision": configuration_revision,
            "categories": {key: dict(zip(("en", "bg"), labels)) for key, labels in LABELS.items()},
        }
    payload["revision"] = sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()
    return payload
