"""Contract scenarios for the adaptive engine using synthetic HA evidence."""
import importlib
import json
from pathlib import Path
import sys
from types import ModuleType, SimpleNamespace
import unittest
from unittest.mock import patch


def entity(entity_id, registry_id, device=None, controls=(), device_class=None, **overrides):
    return {
        "entity_id": entity_id, "domain": entity_id.partition(".")[0],
        "registry_id": registry_id, "device_id": device, "area_id": "room",
        "device_class": device_class, "entity_category": None, "profile_category": "auto",
        "controls": None, "available_controls": controls, "layout": "compact", "icon": "",
        "source_name": entity_id, "translations": {"bg": "Устройство", "en": "Device"},
        **overrides,
    }


def state(entity_id, value="on", **attrs):
    return SimpleNamespace(entity_id=entity_id, state=value, attributes=attrs)


class AdaptiveCatalogTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        pkg = ModuleType("stevora_adaptive_testpkg")
        pkg.__path__ = [str(Path(__file__).resolve().parents[2] / "custom_components/stevora")]
        with patch.dict(sys.modules, {pkg.__name__: pkg}):
            cls.catalog = importlib.import_module(pkg.__name__ + ".adaptive_catalog")
            cls.controls = importlib.import_module(pkg.__name__ + ".device_capabilities")
            cls.experience = importlib.import_module(pkg.__name__ + ".experience")
            cls.receipts = importlib.import_module(pkg.__name__ + ".action_receipts")

    def build(self, items, states=None, control=(), overrides=None, services=None, revision=None):
        lookup = (states or {}).get
        services = services if services is not None else lambda *_: True
        return self.catalog.build_catalog(
            {"installation_id": "test", "entities": items, "controllable_entities": control, "rooms": []},
            lookup, services, overrides or {}, "bg", configuration_revision=revision,
        )

    def test_tv_and_vacuum_controls_follow_features_services_and_permissions(self):
        tv = state("media_player.tv", "off", supported_features=128|256|4|1024|2048, source_list=["HDMI"])
        robot = state("vacuum.robot", "docked", supported_features=8192|4|8|16|32,
                      fan_speed_list=["Quiet", "Turbo"])
        controls = self.controls
        states = {tv.entity_id: tv, robot.entity_id: robot}
        rows = [entity(key, key, key, controls.available_controls(key, value))
                for key, value in states.items()]
        result = self.build(rows, states, control=states,
                            services=lambda domain, service: service != "volume_down")
        actions = {item["entity_id"]: {a["id"]: a for a in item["actions"]}
                   for item in result["capabilities"]}
        media = actions[tv.entity_id]
        self.assertEqual(set(media), {"turn_on", "turn_off", "volume", "volume_up", "source"})
        self.assertEqual(media["volume"]["service"], "media_player.volume_set")
        self.assertTrue(self.catalog.valid_parameters({"volume_level": 0.41}, media["volume"]["parameters"]))
        self.assertFalse(self.catalog.valid_parameters({"volume_level": 41}, media["volume"]["parameters"]))
        vacuum = actions[robot.entity_id]
        self.assertEqual(set(vacuum), {"start", "return_to_base", "fan_speed"})
        self.assertEqual(vacuum["start"]["service"], "vacuum.start")
        self.assertTrue(vacuum["start"]["confirmation_required"])
        self.assertFalse(self.catalog.valid_parameters({"fan_speed": "Invalid"}, vacuum["fan_speed"]["parameters"]))
        self.assertEqual(controls.available_controls("vacuum.basic",
                         state("vacuum.basic", supported_features=4096)), [])
        self.assertEqual(controls.available_controls("media_player.step",
                         state("media_player.step", supported_features=1024)), ["volume_down", "volume_up"])
        self.assertEqual(controls.available_controls("media_player.on",
                         state("media_player.on", supported_features=128)), ["turn_on"])
        self.assertTrue(all(not item["actions"] for item in self.build(rows, states)["capabilities"]))
        self.assertTrue(all(not item["actions"] for item in self.build(
            rows, {key: state(key, "unavailable") for key in states}, control=states)["capabilities"]))
        rows[0]["controls"] = ["source"]
        self.assertEqual([a["id"] for a in self.build(rows, states, control=states)["capabilities"][0]["actions"]],
                         ["source"])

    def test_vacuum_unknown_state_keeps_supported_commands(self):
        entity_id = "vacuum.robot"
        attributes = {"supported_features": 12344, "fan_speed_list": ["Quiet", "High"]}
        values = {
            "unknown": {"start", "stop", "return_to_base", "fan_speed"},
            "cleaning": {"stop", "return_to_base", "fan_speed"},
            "returning": {"start", "stop", "fan_speed"},
            "docked": {"start", "return_to_base", "fan_speed"},
            "unavailable": set(),
        }
        for state_name, actions in values.items():
            snapshot = state(entity_id, state_name, **attributes)
            item = entity(entity_id, "robot", controls=self.controls.available_controls(entity_id, snapshot))
            result, = self.build([item], {entity_id: snapshot}, control=[entity_id])["capabilities"]
            self.assertEqual({action["id"] for action in result["actions"]}, actions)
            if state_name == "unknown":
                self.assertEqual(result["availability"], "unknown")
                self.assertTrue(all(action["confirmation_required"] for action in result["actions"]))
                self.assertTrue(self.build([item], {entity_id: snapshot})["capabilities"][0]["read_only"])
        self.assertNotEqual(self.catalog.metadata_signature(state(entity_id, "docked", **attributes)),
                            self.catalog.metadata_signature(state(entity_id, "cleaning", **attributes)))

    def test_new_domains_expose_only_typed_and_supported_actions(self):
        matrix = {
            "valve.water": ({"supported_features": 5, "current_position": 30}, "open_valve", "valve.open_valve"),
            "water_heater.boiler": ({"supported_features": 5, "min_temp": 30, "max_temp": 70}, "away_mode", "water_heater.set_away_mode"),
            "humidifier.home": ({"supported_features": 1, "available_modes": ["normal"],
                                 "min_humidity": 25, "max_humidity": 80}, "humidity", "humidifier.set_humidity"),
            "lawn_mower.yard": ({"supported_features": 3}, "pause_mowing", "lawn_mower.pause"),
            "remote.tv": ({}, "turn_on", "remote.turn_on"),
            "lock.front": ({"supported_features": 1}, "open", "lock.open"),
            "siren.hall": ({"supported_features": 2}, "turn_off", "siren.turn_off"),
            "alarm_control_panel.house": ({"supported_features": 2}, "alarm_arm_away", "alarm_control_panel.alarm_arm_away"),
            "input_number.level": ({"min": 0, "max": 8, "step": 2}, "set_value", "input_number.set_value"),
            "number.level": ({"min": 0, "max": 8, "step": 2}, "set_value", "number.set_value"),
            "input_select.mode": ({"options": ["day"]}, "select_option", "input_select.select_option"),
            "button.test": ({}, "press", "button.press"),
            "timer.test": ({}, "start_timer", "timer.start"),
            "counter.test": ({}, "increment", "counter.increment"),
            "media_player.tv": ({"supported_features": 8}, "volume_mute", "media_player.volume_mute"),
        }
        for entity_id, (attributes, action_id, service) in matrix.items():
            with self.subTest(entity_id=entity_id):
                snapshot = state(entity_id, **attributes)
                item = entity(entity_id, "fixture", controls=self.controls.available_controls(entity_id, snapshot))
                capability, = self.build([item], {entity_id: snapshot}, control=[entity_id])["capabilities"]
                action = next(a for a in capability["actions"] if a["id"] == action_id)
                self.assertEqual(action["service"], service)
                blocked, = self.build([item], {entity_id: snapshot}, control=[entity_id],
                                      services=lambda *_: False)["capabilities"]
                self.assertEqual(blocked["actions"], [])
                if action_id in {"away_mode", "volume_mute"}:
                    key, = action["parameters"]
                    self.assertTrue(self.catalog.valid_parameters({key: False}, action["parameters"]))
                    self.assertFalse(self.catalog.valid_parameters({key: "false"}, action["parameters"]))
                if action_id == "set_value":
                    self.assertTrue(self.catalog.valid_parameters({"value": 4}, action["parameters"]))
                    self.assertFalse(self.catalog.valid_parameters({"value": 3}, action["parameters"]))
                    config = dict(item, entity_category="config")
                    blocked, = self.build([config], {entity_id: snapshot}, control=[entity_id])["capabilities"]
                    self.assertTrue(blocked["read_only"])
        self.assertEqual(self.controls.available_controls(
            "lock.front", state("lock.front", supported_features=255, code_format="number")), [])

    def test_first_press_uses_state_and_permissions_independently(self):
        for domain in ("button", "input_button"):
            entity_id = f"{domain}.test"
            snapshot = state(entity_id, "unknown")
            item = entity(entity_id, entity_id, controls=self.controls.available_controls(entity_id, snapshot))
            for status, allowed in (("unknown", True), ("unknown", False), ("unavailable", True)):
                snapshot.state = status
                result, = self.build([item], {entity_id: snapshot},
                                     control=[entity_id] if allowed else [])["capabilities"]
                self.assertEqual(result["availability"], status)
                self.assertEqual([action["id"] for action in result["actions"]],
                                 ["press"] if allowed and status == "unknown" else [])

    def test_alarm_code_follows_ha_metadata(self):
        entity_id = "alarm_control_panel.test"
        for code_format in ("number", "text", None):
            for arm_required in (True, False):
                with self.subTest(code_format=code_format, arm_required=arm_required):
                    snapshot = state(entity_id, "disarmed", code_format=code_format,
                                     code_arm_required=arm_required, supported_features=1)
                    item = entity(entity_id, entity_id, controls=self.controls.available_controls(entity_id, snapshot))
                    result, = self.build([item], {entity_id: snapshot}, control=[entity_id])["capabilities"]
                    actions = {action["id"]: action for action in result["actions"]}
                    self.assertEqual(set(actions), {"alarm_arm_home", "alarm_disarm"})
                    for key, required in (("alarm_arm_home", arm_required),
                                          ("alarm_disarm", bool(code_format) or arm_required)):
                        self.assertTrue(actions[key]["confirmation_required"])
                        schema = actions[key]["parameters"]
                        self.assertEqual(bool(schema), required)
                        self.assertEqual(self.catalog.valid_parameters({}, schema), not required)
                        if required:
                            self.assertTrue(self.catalog.valid_parameters({"code": "0012"}, schema))
                            self.assertEqual(self.catalog.valid_parameters({"code": "demo"}, schema),
                                             code_format != "number")
                            self.assertFalse(self.catalog.valid_parameters({"code": 12}, schema))
                            self.assertFalse(self.catalog.valid_parameters({"code": " "}, schema))

    def test_command_receipts_keep_pending_requests_and_scope_completed_ids(self):
        time = [0]
        ledger = self.receipts.ActionReceipts(capacity=2, retention=30, clock=lambda: time[0])
        request_a = ("home-a", "user-a", "unique")
        request_b = ("home-b", "user-a", "unique")
        self.assertIsNone(ledger.reserve(request_a))
        self.assertEqual(ledger.reserve(request_a), "duplicate_request")
        self.assertIsNone(ledger.reserve(request_b))
        time[0] = 100
        self.assertEqual(ledger.reserve(request_a), "duplicate_request")
        self.assertEqual(ledger.reserve(("home-a", "user-b", "unique")), "command_capacity")
        ledger.finish(request_a)
        time[0] = 130
        self.assertIsNone(ledger.reserve(request_a))
        self.assertEqual(ledger.reserve(request_b), "duplicate_request")

    def test_empty_home_and_unknown_domain(self):
        self.assertEqual(self.build([])["systems"], [])
        item = entity("unknown.future", "a")
        catalog = self.build([item])
        self.assertEqual(catalog["systems"][0]["category"], "general")
        self.assertEqual(catalog["capabilities"][0]["availability"], "missing")
        self.assertTrue(catalog["capabilities"][0]["read_only"])

    def test_classifies_known_domains_after_specific_registry_and_live_evidence(self):
        items = [
            entity("switch.light_relay", "relay", "device", ("toggle",)),
            entity("sensor.consumption", "meter", "device", device_class="power"),
            entity("binary_sensor.window", "window", "device"),
            entity("sensor.signal", "signal", "device"),
            entity("future.thing", "future", "device"),
        ]
        states = {
            "switch.light_relay": state("switch.light_relay"),
            "sensor.consumption": state("sensor.consumption", device_class="temperature"),
            "binary_sensor.window": state("binary_sensor.window", device_class="window"),
        }
        catalog = self.build(items, states, control=["switch.light_relay"])
        self.assertEqual(len(catalog["devices"]), 1)
        self.assertEqual(
            {item["entity_id"]: (item["classification"]["category"], item["classification"]["source"])
             for item in catalog["capabilities"]},
            {
                "switch.light_relay": ("switches", "ha_domain"),
                "sensor.consumption": ("energy", "ha_device_class"),
                "binary_sensor.window": ("security", "ha_device_class"),
                "sensor.signal": ("sensors", "ha_domain"),
                "future.thing": ("general", "fallback"),
            },
        )
        relay = catalog["capabilities"][0]
        self.assertEqual({action["service"] for action in relay["actions"]},
                         {"switch.turn_on", "switch.turn_off"})

    def test_offline_reconnect_and_renamed_entity_keep_stable_identity(self):
        original = entity("climate.old", "stable-id", "unit", ("temperature", "hvac_mode"))
        renamed = entity("climate.new", "stable-id", "unit", ("temperature", "hvac_mode"))
        offline = self.build([original], {"climate.old": state("climate.old", "unavailable")}, ["climate.old"])
        online = self.build([renamed], {"climate.new": state("climate.new", "heat",
                            min_temp=15, max_temp=26, hvac_modes=["heat"])}, ["climate.new"])
        first, second = offline["capabilities"][0], online["capabilities"][0]
        self.assertEqual(first["id"], second["id"])
        self.assertNotEqual(offline["revision"], online["revision"])
        self.assertEqual(first["actions"], [])
        self.assertEqual({action["id"] for action in second["actions"]}, {"temperature", "hvac_mode"})
        self.assertEqual(second["names"]["bg"], "Устройство")

    def test_admin_group_and_scope_do_not_leak_hidden_members(self):
        climate = entity("climate.unit", "a", "a")
        water = entity("water_heater.unit", "b", "b")
        overrides = {key: {"category": "heat_pump", "group": "shared"} for key in ["device:a", "device:b"]}
        full = self.build([climate, water], overrides=overrides)
        limited = self.build([climate], overrides=overrides)
        self.assertEqual(full["systems"][0]["device_ids"], ["device:a", "device:b"])
        self.assertEqual(limited["systems"][0]["device_ids"], ["device:a"])
        self.assertNotIn("water_heater.unit", json.dumps(limited))
        self.assertEqual(limited["capabilities"][0]["classification"]["source"], "admin")
        self.assertNotIn("management", limited)
        self.assertNotIn("override", limited["devices"][0])
        admin = self.build([climate], overrides=overrides, revision=2)
        self.assertEqual(admin["devices"][0]["override"], overrides["device:a"])
        self.assertEqual(admin["management"]["configuration_revision"], 2)

    def test_manual_backlight_requires_its_specific_visible_parent(self):
        parent = entity("switch.parent", "parent", "physical")
        other = entity("switch.other", "other", "physical")
        child = entity("light.backlight", "child", "physical", ("toggle",),
                       advanced_child="backlight", manual_parent="switch.parent")
        full = self.build([parent, other, child])
        self.assertEqual(len(full["devices"]), 1)
        self.assertIn("light.backlight", {item["entity_id"] for item in full["capabilities"]})
        limited = self.build([other, child])
        self.assertNotIn("light.backlight", {item["entity_id"] for item in limited["capabilities"]})

    def test_experience_schema_negotiates_supported_versions_without_downgrade(self):
        accepts = self.experience.accepts_schema
        self.assertTrue(accepts({"supported_schema_versions": [3, 2]}, 2))
        self.assertTrue(accepts({"schema_version": 2}, 2))
        self.assertFalse(accepts({"supported_schema_versions": [1, 3]}, 2))
        self.assertFalse(accepts({"schema_version": 1, "supported_schema_versions": [1, 2]}, 2))

    def test_manifest_v2_combines_only_projections_from_the_same_installation(self):
        item = entity("sensor.meter", "meter", "grid", device_class="power")
        catalog = self.build([item])
        projection = {"installation_id": "test", "revision": 42, "mappings": {"room": [item["entity_id"]]}}
        manifest = self.experience.build_manifest_v2(projection, catalog, "panels")
        self.assertEqual(manifest["schema_version"], "2.0")
        self.assertEqual(manifest["account_role"], "panels")
        self.assertEqual(manifest["revision"], 42)
        self.assertEqual(manifest["experience_revision"], self.experience.build_experience(catalog)["revision"])
        self.assertEqual(manifest["capability_catalog"][0]["id"], "registry:meter")
        with self.assertRaises(ValueError):
            self.experience.build_manifest_v2({**projection, "installation_id": "other"}, catalog, "panels")

    def test_experience_navigation_uses_only_scoped_members_and_merges_systems(self):
        meter = entity("sensor.meter", "meter", "grid", device_class="power")
        solar = entity("sensor.solar", "solar", "inverter", device_class="energy")
        private = entity("climate.private", "private", "private")
        build = self.experience.build_experience
        limited = build(self.build([meter, solar]))
        self.assertEqual(limited["schema_version"], 2)
        self.assertEqual(len(limited["navigation"]), 1)
        self.assertEqual(limited["navigation"][0]["category"], "energy")
        self.assertEqual(limited["navigation"][0]["labels"]["bg"], "Енергия")
        self.assertEqual(limited["navigation"][0]["capability_ids"], ["registry:meter", "registry:solar"])
        self.assertNotIn("private", json.dumps(limited))
        self.assertNotIn("management", limited)
        self.assertNotEqual(limited["revision"], build(self.build([meter, solar, private]))["revision"])
        self.assertEqual(build(self.build([]))["navigation"], [])

    def test_climate_topology_separates_shared_system_independent_zones_and_read_only_rooms(self):
        items = [entity("water_heater.shared", "shared", "shared", area_id="utility")]
        for index in range(3):
            room = f"room-{index}"
            items.append(entity(f"climate.zone_{index}", f"zone-{index}", f"controller-{index}", area_id=room))
            items.append(entity(f"sensor.temp_{index}", f"temp-{index}", f"probe-{index}",
                                device_class="temperature", area_id=room))
        items.append(entity("sensor.free", "free", "free", device_class="humidity", area_id="attic"))
        overrides = {f"device:{item['device_id']}": {"category": "heat_pump", "group": "shared"}
                     for item in items}
        result = self.experience.build_experience(self.build(items, overrides=overrides))
        (system,) = result["climate"]
        self.assertEqual(system["system_capability_ids"], ["registry:shared"])
        zones = {zone["area_id"]: zone for zone in system["zones"]}
        for index in range(3):
            self.assertEqual(zones[f"room-{index}"]["controller_id"], f"registry:zone-{index}")
            self.assertEqual(zones[f"room-{index}"]["observation_ids"], [f"registry:temp-{index}"])
        self.assertNotIn("controller_id", zones["attic"])
        self.assertEqual(zones["attic"]["observation_ids"], ["registry:free"])

        limited = self.experience.build_experience(self.build(items[:3], overrides=overrides))
        self.assertNotIn("registry:zone-1", json.dumps(limited))
        self.assertNotIn("registry:free", json.dumps(limited))

    def test_backlight_is_a_confirmed_child_of_a_readable_physical_device(self):
        relay = entity("switch.relay", "relay", "fixture", controls=("toggle",))
        light = entity("light.backlight", "child", "fixture", controls=("toggle",),
                       advanced_child="backlight", entity_category="config")
        states = {"light.backlight": state("light.backlight")}
        catalog = self.build([relay, light], states, ["light.backlight"])
        child = next(item for item in catalog["capabilities"] if item.get("advanced_child"))
        self.assertEqual(child["device_id"], "device:fixture")
        self.assertEqual({action["id"] for action in child["actions"]}, {"turn_on", "turn_off"})
        self.assertTrue(all(action["confirmation_required"] for action in child["actions"]))
        self.assertNotIn(child["id"], self.experience.build_experience(catalog)["navigation"][0]["capability_ids"])
        restricted = self.build([relay, light], states)
        self.assertEqual(restricted["capabilities"][1]["actions"], [])
        self.assertEqual(self.build([light], states, ["light.backlight"])["capabilities"], [])
        self.assertEqual(len(self.build([{**relay, "area_id": "different"}, light], states)["capabilities"]), 1)

    def test_hvac_range_and_power_follow_features(self):
        entity_id = "climate.range"
        snapshot = state(entity_id, "heat_cool", supported_features=2 | 128 | 256,
                         min_temp=7, max_temp=35, target_temp_step=0.5)
        row = entity(entity_id, "range", controls=self.controls.available_controls(entity_id, snapshot))
        result, = self.build([row], {entity_id: snapshot}, control=[entity_id])["capabilities"]
        actions = {action["id"]: action for action in result["actions"]}
        self.assertEqual(set(actions), {"turn_on", "turn_off", "temperature_range"})
        schema = actions["temperature_range"]["parameters"]
        self.assertEqual(actions["temperature_range"]["service"], "climate.set_temperature")
        self.assertTrue(self.catalog.valid_parameters({"target_temp_low": 20.5, "target_temp_high": 24.5}, schema))
        self.assertFalse(self.catalog.valid_parameters({"target_temp_low": 25, "target_temp_high": 24.5}, schema))
        self.assertFalse(self.catalog.valid_parameters({"target_temp_low": 4, "target_temp_high": 24.5}, schema))
        denied, = self.build([row], {entity_id: snapshot})["capabilities"]
        self.assertEqual(denied["actions"], [])

    def test_ordinary_lights_offer_advertised_colors(self):
        entity_id = "light.room"
        snapshot = state(entity_id, supported_color_modes=["color_temp", "hs"],
                         min_color_temp_kelvin=2200, max_color_temp_kelvin=5000)
        row = entity(entity_id, "light", controls=self.controls.available_controls(entity_id, snapshot))
        result, = self.build([row], {entity_id: snapshot}, control=[entity_id])["capabilities"]
        self.assertEqual({action["id"] for action in result["actions"]},
                         {"turn_on", "turn_off", "brightness", "color", "color_temp"})

    def test_backlight_color_temperature_and_rgb_stay_scoped(self):
        relay = entity("switch.relay", "parent", "fixture")
        light = entity("light.backlight", "child", "fixture",
                       controls=("toggle", "brightness", "color", "color_temp", "effect"),
                       advanced_child="backlight", entity_category="config")
        states = {"light.backlight": state("light.backlight", min_color_temp_kelvin=2200,
                                            max_color_temp_kelvin=5000, effect_list=["night"])}
        catalog = self.build([relay, light], states, ["light.backlight"])
        child = next(item for item in catalog["capabilities"] if item.get("advanced_child"))
        actions = {action["id"]: action for action in child["actions"]}
        self.assertEqual(set(actions), {"turn_on", "turn_off", "brightness", "color", "color_temp", "effect"})
        self.assertTrue(all(action["confirmation_required"] for action in actions.values()))
        rgb = actions["color"]["parameters"]
        self.assertTrue(self.catalog.valid_parameters({"rgb_color": [255, 0, 128]}, rgb))
        self.assertFalse(self.catalog.valid_parameters({"rgb_color": [256, 0, 0]}, rgb))
        self.assertFalse(self.catalog.valid_parameters({"rgb_color": [True, 0, 0]}, rgb))
        kelvin = actions["color_temp"]["parameters"]
        self.assertFalse(self.catalog.valid_parameters({"color_temp_kelvin": 5001}, kelvin))
        scoped = self.build([relay, light], states)
        self.assertFalse(next(item for item in scoped["capabilities"] if item.get("advanced_child"))["actions"])

    def test_backlight_without_entity_category_still_requires_a_primary_device(self):
        climate = entity("climate.heat_pump", "climate", "fixture")
        light = entity("light.backlight", "child", "fixture", controls=("toggle",),
                       advanced_child="backlight")
        second = entity("switch.backlight", "indicator", "fixture", controls=("toggle",),
                        advanced_child="backlight")
        states = {light["entity_id"]: state(light["entity_id"], "unavailable")}

        for children in ([light], [light, second]):
            with self.subTest(children=len(children)):
                catalog = self.build(children, states, [light["entity_id"]])
                self.assertEqual(catalog["devices"], [])
                self.assertEqual(catalog["capabilities"], [])

        catalog = self.build([climate, light], states, [light["entity_id"]])
        self.assertEqual(len(catalog["devices"]), 1)
        self.assertEqual(catalog["devices"][0]["capability_ids"],
                         ["registry:climate", "registry:child"])
        child = catalog["capabilities"][1]
        self.assertEqual(child["availability"], "unavailable")
        self.assertEqual(child["actions"], [])

    def test_device_manager_category_takes_precedence_without_changing_service_domain(self):
        lamp = entity("switch.lamp", "lamp", "relay", ("toggle",),
                      profile_category="lighting", icon="mdi:led-strip")
        catalog = self.build([lamp], {"switch.lamp": state("switch.lamp", "off")},
                             ["switch.lamp"], overrides={"device:relay": {"category": "energy"}})
        self.assertEqual([system["category"] for system in catalog["systems"]], ["lighting"])
        capability = catalog["capabilities"][0]
        self.assertEqual(capability["icon"], "mdi:led-strip")
        self.assertEqual(capability["semantic_type"], "switch")
        self.assertEqual(capability["actions"][0]["service"], "switch.turn_on")

    def test_evidence_and_authorization_each_required_for_actions(self):
        item = entity("switch.relay", "sw", controls=("toggle",))
        states = {"switch.relay": state("switch.relay")}
        self.assertTrue(self.build([item], states)["capabilities"][0]["read_only"])
        permitted = self.build([item], states, ["switch.relay"],
                               services=lambda _domain, service: service == "turn_on")
        self.assertEqual([action["id"] for action in permitted["capabilities"][0]["actions"]], ["turn_on"])
        action = permitted["capabilities"][0]["actions"][0]
        self.assertTrue(action["confirmation_required"])
        self.assertEqual(action["labels"], {"en": "Turn on", "bg": "Включи"})

    def test_automation_actions_require_control_permission_and_registered_services(self):
        item = entity("automation.schedule", "schedule", controls=("enable", "disable", "trigger"))
        states = {"automation.schedule": state("automation.schedule")}
        self.assertEqual(self.build([item], states)["capabilities"][0]["actions"], [])
        authorized = self.build([item], states, ["automation.schedule"],
                                services=lambda domain, service: domain == "automation" and service != "turn_off")
        actions = authorized["capabilities"][0]["actions"]
        self.assertEqual([(action["id"], action["service"]) for action in actions], [
            ("enable", "automation.turn_on"), ("trigger", "automation.trigger"),
        ])
        self.assertTrue(all(action["confirmation_required"] for action in actions))

    def test_energy_settings_require_explicit_controls_and_validate_exact_parameters(self):
        domain = "number.grid_limit"
        setting = entity(domain, "limit", "inverter", ("set_value",),
                         entity_category="config", profile_category="energy")
        states = {domain: state(domain, "1.5", min=0.5, max=2.0, step=0.25)}
        self.assertEqual(self.build([setting], states, [domain])["capabilities"][0]["actions"], [])
        setting["controls"] = ["set_value"]
        self.assertEqual(self.build([setting], states)["capabilities"][0]["actions"], [])
        (action,) = self.build([setting], states, [domain])["capabilities"][0]["actions"]
        self.assertTrue(action["confirmation_required"])
        self.assertEqual(action["service"], "number.set_value")
        for value in (0.5, 1.75, 2):
            self.assertTrue(self.catalog.valid_parameters({"value": value}, action["parameters"]))
        for value in (0.4, 1.6, 2.25, "1.75"):
            self.assertFalse(self.catalog.valid_parameters({"value": value}, action["parameters"]))

    def test_safe_metadata_and_typed_classification(self):
        camera = entity("camera.private", "cam")
        energy = entity("sensor.meter", "meter", device_class="energy")
        result = self.build([camera, energy], {
            "camera.private": state("camera.private", access_token="DO-NOT-EXPOSE"),
            "sensor.meter": state("sensor.meter", "12", unit_of_measurement="kWh"),
        })
        self.assertEqual({item["category"] for item in result["systems"]}, {"energy", "security"})
        self.assertNotIn("DO-NOT-EXPOSE", json.dumps(result))

    def test_telemetry_ticks_do_not_invalidate_catalog_and_payload_is_restricted(self):
        before = state("climate.ac", "heat", current_temperature=20, hvac_modes=["heat"])
        after = state("climate.ac", "heat", current_temperature=21, hvac_modes=["heat"])
        self.assertEqual(self.catalog.metadata_signature(before), self.catalog.metadata_signature(after))
        self.assertNotEqual(self.catalog.metadata_signature(after),
                            self.catalog.metadata_signature(state("climate.ac", "unavailable")))
        schema = {"temperature": {"type": "number", "min": 15, "max": 25}}
        self.assertTrue(self.catalog.valid_parameters({"temperature": 22}, schema))
        for invalid in (float("nan"), float("inf"), True, "22", 14, 10**500):
            self.assertFalse(self.catalog.valid_parameters({"temperature": invalid}, schema))
        self.assertFalse(self.catalog.valid_parameters({"temperature": 22, "entity_id": "foreign"}, schema))
