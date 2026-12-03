const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {test} = require("node:test");
const source = fs.readFileSync(path.join(__dirname,"../web/adaptive.js"),"utf-8");
const ui = new Function(source+"\nreturn StevoraAdaptive;")();
const item = {
  id:"registry:1", entity_id:"sensor.meter", area_id:"office",
  names:{bg:"Електромер",en:"Power meter"}, measurements:["state"],
  actions:[], availability:"available", unit:"kWh",
};
const catalog = {
  schema_version:1,installation_id:"a",rooms:[],devices:[],capabilities:[item],
  systems:[
    {category:"energy", capability_ids:[item.id], labels:{en:"Energy",bg:"Енергия"}},
    {category:"security", capability_ids:[], labels:{en:"Security"}},
  ],
};

test("derives navigation and room/search results from server evidence", () => {
  assert.equal(ui.valid(catalog),true);
  assert.equal(ui.valid({...catalog,schema_version:2}),false);
  assert.deepEqual([...ui.categories(catalog).keys()],["energy"]);
  assert.deepEqual(ui.rows(catalog,"energy","office","ЕЛЕКТРО","bg"),[item]);
  assert.deepEqual(ui.rows(catalog,"energy","garage","","en"),[]);
});
test("retains offline tiles and leaves read-only entities without controls", () => {
  const offline = ui.render([{...item,availability:"unavailable"}],new Map(),"bg",String);
  assert.match(offline,/Електромер/);
  assert.match(offline,/Недостъпно/);
  assert.doesNotMatch(offline,/<form/);
  const online = ui.render([item],new Map([[item.entity_id,{state:"12"}]]),"en",String);
  assert.match(online,/12 kWh/);
  assert.doesNotMatch(online,/<form/);
});
test("renders accessible tiles with classification icons and custom icon priority", () => {
  const lighting = {...item,names:{en:"<script>"},icon:"mdi:led-strip",classification:{category:"lighting"}};
  const snapshots = new Map([[item.entity_id,{state:"on"}]]);
  const automatic=ui.render([lighting],snapshots,"en",String);
  assert.match(automatic,/☼/);
  assert.match(automatic,/data-detail="sensor.meter"/);
  assert.doesNotMatch(automatic,/<script>|<form|<details/);
  assert.match(ui.render([lighting],snapshots,"en",String,()=>"🌈"),/🌈/);
});

test("consumes the shared v1 catalog", () => {
  const fixture = require("../../../contracts/adaptive/v1/catalog.json");
  assert.equal(ui.valid(fixture, "fixture-home-a"), true);
  assert.equal(ui.valid(fixture, "fixture-home-b"), false);
  const [climate] = ui.rows(fixture, "climate", "workroom", "Климатик", "bg");
  assert.equal(climate.id, "registry:air");
  const [meter] = ui.rows(fixture, "energy", "workroom", "", "bg");
  assert.equal(meter.availability, "unavailable");
  assert.match(ui.render([meter],new Map(),"bg",String),/Електромер/);
});

test("uses supported server-authored v2 pages and ignores unknown templates", () => {
  const snapshot = {...catalog, schema_version: 2, navigation: [
    {template: "capability_grid", category: "metering", capability_ids: [item.id],
      labels: {bg: "Измервания", en: "Metering"}},
    {template: "future", category: "unknown", capability_ids: [item.id], labels: {en: "Unknown"}},
  ]};
  assert.equal(ui.valid(snapshot, "a"), true);
  assert.equal(ui.valid(snapshot, "other-home"), false);
  assert.deepEqual([...ui.categories(snapshot).keys()], ["metering"]);
  assert.deepEqual(ui.rows(snapshot, "metering", "", "", "en"), [item]);
  assert.deepEqual(ui.rows(snapshot, "energy", "", "", "en"), []);
});

test("normalizes measured power and energy without changing direction or inventing a value", () => {
  const meter = {...item, classification: {category: "energy"}, unit: "W"};
  assert.equal(ui.reading(meter, {state: "-750"}, "state", "en", String), "-0.75 kW");
  assert.equal(ui.reading({...meter, unit: "Wh"}, {state: "1250"}, "state", "bg", String), "1,25 kWh");
  assert.equal(ui.reading(meter, {state: "unavailable"}, "state", "en", String), "Unavailable");
  assert.equal(ui.reading({...meter, unit: "%"}, {state: "57"}, "state", "en", String), "57 %");
});

test("energy history uses recorded timestamps and omits unavailable readings", () => {
  const meter = {...item, unit: "Wh"};
  const rows = ui.energyHistory(meter, [
    {s: "1300", lu: 1800, a: {unit_of_measurement: "Wh"}},
    {s: "unavailable", lu: 1900, a: {unit_of_measurement: "Wh"}},
    {s: "0.9", lu: 1200, a: {unit_of_measurement: "kWh"}},
    {s: "800", lu: 1600},
  ], "en");
  assert.deepEqual(rows.map(row => row.formatted), ["1.3 kWh", "0.9 kWh"]);
  assert.deepEqual(rows.map(row => row.date.getTime()), [1800000, 1200000]);
});

test("advanced children appear in a physical device group without a standalone tile", () => {
  const parent = {...item, device_id: "device:fixture"};
  const child = {...parent, id: "registry:backlight", advanced_child: "backlight"};
  const snapshot = {...catalog, capabilities: [child, parent]};
  assert.deepEqual(ui.rows(snapshot, null, "", "", "en"), [parent]);
  const groups = ui.physicalGroups(snapshot, null, "", "", "en", () => "Fixture", row => !!row.advanced_child);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].featured.id, parent.id);
  assert.deepEqual(groups[0].members.map(row => row.id), [child.id, parent.id]);
});

test("consumes the shared v2 fixture with climate, energy and a scoped advanced child", () => {
  const snapshot = require("../../../contracts/adaptive/v2/experience.json");
  assert.equal(ui.valid(snapshot, "fixture-home-a"), true);
  assert.equal(ui.valid(snapshot, "fixture-home-b"), false);
  assert.deepEqual(ui.rows(snapshot, "energy", "", "", "en").map(item => item.id), ["registry:meter"]);
  assert.equal(snapshot.climate[0].zones[0].controller_id, "registry:air");
  assert.ok(!ui.rows(snapshot, null, "", "", "en").some(item => item.advanced_child));
});

test("new events replace or remove states during a reconnect snapshot", () => {
  const snapshot = [{entity_id:"light.hall",state:"off"}, {entity_id:"switch.removed",state:"on"}];
  const changes = new Map([
    ["light.hall", {entity_id:"light.hall",state:"on"}],
    ["switch.removed", null],
    ["sensor.new", {entity_id:"sensor.new",state:"45"}],
  ]);
  assert.deepEqual(ui.mergeStateSnapshot(snapshot, changes), [
    {entity_id:"light.hall",state:"on"}, {entity_id:"sensor.new",state:"45"},
  ]);
});

test("home and room counts distinguish physical devices, sensors and unavailable devices", () => {
  const make = (entity_id, device_id, values = {}) =>
    ({entity_id, device_id, area_id: "office", availability: "available", ...values});
  const rows = [
    make("switch.desk", "device:desk", {availability: "unavailable"}),
    make("sensor.desk_power", "device:desk"),
    make("sensor.independent", "device:probe", {availability: "unavailable"}),
    make("sensor.virtual", "entity:sensor.virtual"),
    make("switch.backlight", "device:desk", {advanced_child: "backlight"}),
    make("sensor.battery", "device:probe", {diagnostic: true}),
    make("person.resident", "device:person"),
  ];
  assert.deepEqual(ui.deviceSummary(rows, "office", row => row.diagnostic), {
    devices: 2, measurements: 3, unavailable: 1,
  });
  assert.deepEqual(ui.deviceSummary(rows, "other-room", () => false), {
    devices: 0, measurements: 0, unavailable: 0,
  });
});

test("uses a readable label for unavailable devices without a friendly name", () => {
  const unknown = {...item, entity_id:"light.hall_lamp", names:{en:"light.hall_lamp"}, availability:"unavailable"};
  const html = ui.render([unknown], new Map(), "en", value => value);
  assert.match(html, /hall lamp/);
  assert.doesNotMatch(html, />light\.hall_lamp</);
});
