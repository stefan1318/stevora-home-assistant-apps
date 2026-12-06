"use strict";
const StevoraAdaptive = (() => {
  const API = "stevora/os/v1/capabilities";
  const esc = value => String(value ?? "").replace(/[&<>"']/g, key =>
    ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[key]);
  const labels = {
    turn_on:["Turn on","Включи"], turn_off:["Turn off","Изключи"],
    open_cover:["Open","Отвори"], close_cover:["Close","Затвори"], stop_cover:["Stop","Спри"],
    position:["Position","Позиция"], brightness:["Brightness","Яркост"], effect:["Effect","Ефект"],
    temperature:["Setpoint","Зададена температура"], hvac_mode:["Mode","Режим"],
    fan_mode:["Fan mode","Режим на вентилатора"], swing_mode:["Swing mode","Посока на въздуха"],
    preset_mode:["Preset","Предварителна настройка"], percentage:["Speed","Скорост"],
    volume:["Volume","Сила на звука"], source:["Source","Източник"],
    current_temperature:["Temperature","Температура"], current_humidity:["Humidity","Влажност"],
    target_temp_high:["Upper setpoint","Горна граница"], target_temp_low:["Lower setpoint","Долна граница"],
    hvac_action:["Activity","Активност"], current_position:["Position","Позиция"],
    current_tilt_position:["Tilt","Наклон"], color_temp_kelvin:["Color temperature","Цветна температура"],
    volume_level:["Volume","Сила на звука"],
    battery_level:["Battery","Батерия"], fan_speed:["Suction mode","Мощност на засмукване"],
    humidity:["Humidity","Влажност"], mode:["Mode","Режим"],
    operation_mode:["Operation mode","Режим на работа"], away_mode:["Away mode","Режим отсъствие"],
    installed_version:["Installed version","Инсталирана версия"], latest_version:["Latest version","Последна версия"],
    in_progress:["Progress","Напредък"], message:["Event","Събитие"],
    start_time:["Start time","Начален час"], end_time:["End time","Краен час"],
    pressure:["Pressure","Налягане"], wind_speed:["Wind speed","Скорост на вятъра"],
    visibility:["Visibility","Видимост"], particulate_matter_2_5:["PM2.5","ФПЧ 2.5"],
    particulate_matter_10:["PM10","ФПЧ 10"], air_quality_index:["Air quality index","Индекс за качество на въздуха"],
    duration:["Duration","Продължителност"], finishes_at:["Ends at","Приключва в"], remaining:["Remaining","Оставащо време"],
    next_rising:["Next sunrise","Следващ изгрев"], next_setting:["Next sunset","Следващ залез"],
    elevation:["Elevation","Височина"], azimuth:["Azimuth","Азимут"],
    unavailable:["Unavailable","Недостъпно"], unknown:["Unknown","Неизвестно"],
    missing:["No connection","Няма връзка"],
  };
  const label = (key, locale) => labels[key]?.[locale === "bg" ? 1 : 0] ?? key;
  const name = (item, locale) => {
    const localized = item.names?.[locale];
    return localized && localized !== item.entity_id
      ? localized
      : item.entity_id.split(".").at(-1).replaceAll("_", " ");
  };

  function valid(catalog, installationId) {
    const version = catalog?.schema_version;
    return (version === 1 || (version === 2 && Array.isArray(catalog.navigation))) &&
      typeof catalog.installation_id === "string"
      && catalog.installation_id.length > 0
      && (installationId == null || catalog.installation_id === installationId)
      && ["rooms","devices","systems","capabilities"].every(key => Array.isArray(catalog[key]));
  }

  function categoryPages(catalog) {
    if (catalog?.schema_version === 2) {
      return catalog.navigation.filter(page => page?.template === "capability_grid" &&
        typeof page.category === "string" && Array.isArray(page.capability_ids));
    }
    return catalog?.systems ?? [];
  }

  function categories(catalog) {
    const result = new Map();
    for (const system of categoryPages(catalog)) {
      if (system.category !== "general" && system.capability_ids.length) result.set(system.category, system.labels);
    }
    return result;
  }

  function rows(catalog, category, area, query, locale) {
    const selected = category ? new Set(categoryPages(catalog).filter(system => system.category === category)
      .flatMap(system => system.capability_ids)) : null;
    const needle = query.trim().toLocaleLowerCase(locale);
    return catalog.capabilities.filter(item => !item.advanced_child && (!selected || selected.has(item.id))
      && (!area || item.area_id === area)
      && (!needle || name(item,locale).toLocaleLowerCase(locale).includes(needle)));
  }

  function physicalGroups(catalog,category,area,query,locale,deviceName,isTechnical){
    const members=new Map(), matches=rows(catalog,category,area,"",locale);
    for(const item of catalog.capabilities){
      if(!item.device_id)continue;
      if(!members.has(item.device_id))members.set(item.device_id,[]);
      members.get(item.device_id).push(item);
    }
    const byDevice=new Map();
    const needle=query.trim().toLocaleLowerCase(locale);
    for(const item of matches){
      const siblings=members.get(item.device_id)||[item];
      const grouped=siblings.length>1;
      const key=grouped?"group:"+item.device_id:"capability:"+item.id;
      const preferred=siblings.find(candidate=>!isTechnical(candidate)&&candidate.actions?.length)||
        siblings.find(candidate=>!isTechnical(candidate))||siblings[0];
      const title=grouped?deviceName(item.device_id)||name(preferred,locale):name(item,locale);
      if(needle&&![title,...siblings.map(candidate=>name(candidate,locale))].some(
        value=>value.toLocaleLowerCase(locale).includes(needle)))continue;
      if(!byDevice.has(key))byDevice.set(key,{grouped,deviceId:item.device_id,title,featured:item,
        area_id:item.area_id,members:siblings,technical:siblings.every(isTechnical)});
      else if(isTechnical(byDevice.get(key).featured)&&!isTechnical(item)){
        byDevice.get(key).featured=item;
        byDevice.get(key).area_id=item.area_id;
      }
    }
    return [...byDevice.values()];
  }

  function renderPhysical(groups,states,locale,stateLabel,customIcon,quick){
    return '<div class="cards">'+groups.map(group=>{
      if(!group.grouped)return quickTile(group.featured,tile(group.featured,states,locale,stateLabel,customIcon),quick);
      const item=group.featured,state=reading(item,states.get(item.entity_id),"state",locale,stateLabel);
      const glyph=customIcon(item.icon)||icon(item.classification?.category);
      const detail='<button type="button" class="device-card adaptive-device" data-physical-device="'+
        esc(group.deviceId)+'" data-capability-card="'+esc(item.id)+'" data-live-state="'+liveState(states.get(item.entity_id))+'"><span class="tile-icon" aria-hidden="true">'+
        esc(glyph)+'</span><span><strong>'+esc(group.title)+'</strong><small data-observation="state">'+esc(state)+
        '</small><small>'+group.members.length+' '+(locale==="bg"?"функции и показания":"functions and readings")+
        '</small></span></button>';
      return quickTile(item,detail,quick);
    }).join("")+'</div>';
  }

  const energyUnits = {W: [0.001, "kW"], kW: [1, "kW"], Wh: [0.001, "kWh"], kWh: [1, "kWh"]};
  function energyReading(item, snapshot, locale) {
    const unit = snapshot.attributes?.unit_of_measurement ?? item.unit;
    const raw = snapshot.state;
    const value = typeof raw === "number" || (typeof raw === "string" && raw.trim()) ? Number(raw) : NaN;
    if (!Object.hasOwn(energyUnits, unit) || !Number.isFinite(value)) return null;
    const [factor, label] = energyUnits[unit];
    const normalized = value * factor;
    return {
      value: normalized, unit: label,
      formatted: new Intl.NumberFormat(locale, {maximumFractionDigits: 6}).format(normalized) + " " + label,
    };
  }

  function energyHistory(item, rows, locale) {
    if (!Array.isArray(rows) || !Object.hasOwn(energyUnits, item.unit)) return [];
    return rows.flatMap(row => {
      const value = row?.s ?? row?.state;
      const timestamp = row?.lu ?? row?.last_updated;
      const attributes = row?.a ?? row?.attributes;
      if (timestamp == null || !attributes?.unit_of_measurement) return [];
      const date = new Date(typeof timestamp === "number" ? timestamp * 1000 : timestamp);
      const measurement = energyReading(item, {state: value, attributes}, locale);
      return measurement?.unit === energyUnits[item.unit][1] && Number.isFinite(date.getTime())
        ? [{date, ...measurement}] : [];
    }).sort((left, right) => right.date - left.date).slice(0, 20);
  }

  function reading(item, snapshot, key, locale, stateLabel) {
    if (!snapshot || ["unavailable","unknown"].includes(snapshot.state)) {
      return label(snapshot?.state || (item.availability === "available" ? "missing" : item.availability), locale);
    }
    if (key === "state") {
      const normalized = item.classification?.category === "energy" ? energyReading(item, snapshot, locale) : null;
      return normalized?.formatted ?? (stateLabel(snapshot.state) + (item.unit ? " " + item.unit : ""));
    }
    const value = snapshot.attributes?.[key];
    return ["number","string","boolean"].includes(typeof value) ? String(value) : "—";
  }

  const icons = {
    general:"▣", climate:"❄", lighting:"☼", fans:"🌀", covers:"▤",
    media:"♫", energy:"⚡", water:"💧", security:"🛡", heat_pump:"♨",
    irrigation:"🚿", switches:"◉", sensors:"◈", binary_sensors:"◐", locks:"🔒",
  };
  const icon = category => icons[category] || icons.general;

  function liveState(snapshot) {
    const value = snapshot?.state;
    if (!value || ["unavailable", "unknown"].includes(value)) return "unavailable";
    if (["on", "open", "playing", "cleaning", "charging"].includes(value) ||
        ["heating", "cooling", "fan", "drying"].includes(snapshot.attributes?.hvac_action)) return "active";
    return "idle";
  }

  function tile(item,states,locale,stateLabel,customIcon){
    const state = reading(item,states.get(item.entity_id),"state",locale,stateLabel);
    const glyph = customIcon(item.icon) || icon(item.classification?.category);
    return '<button type="button" class="device-card adaptive-device" data-detail="'
      +esc(item.entity_id)+'" data-capability-card="'+esc(item.id)+'" data-live-state="'+liveState(states.get(item.entity_id))+'"><span class="tile-icon" aria-hidden="true">'
      +esc(glyph)+'</span><span><strong>'+esc(name(item,locale))
      +'</strong><small data-observation="state">'+esc(state)+'</small></span></button>';
  }

  function quickTile(item,detail,quick) {
    if(!quick)return detail;
    return '<div class="device-tile">'+detail+'<div class="device-quick" data-quick-capability="'+
      esc(item.id)+'">'+quick(item)+'</div></div>';
  }

  function render(items, states, locale, stateLabel, customIcon=()=>null, quick) {
    return '<div class="cards">'+items.map(item=>quickTile(item,tile(item,states,locale,stateLabel,customIcon),quick))
      .join("")+'</div>';
  }

  function deviceSummary(capabilities, area, isTechnical) {
    const devices = new Map();
    let measurements = 0;
    for (const item of capabilities) {
      if (item.advanced_child || isTechnical(item) || (area && item.area_id !== area)) continue;
      const domain = item.entity_id.split(".")[0];
      if (["automation","scene","script","person","device_tracker","zone"].includes(domain)) continue;
      const measurement = domain === "sensor" || domain === "binary_sensor";
      if (measurement) measurements++;
      if (measurement && !item.device_id?.startsWith("device:")) continue;
      const key = item.device_id || item.id || item.entity_id;
      devices.set(key, Boolean(devices.get(key)) || item.availability === "available");
    }
    return {
      devices: devices.size,
      measurements,
      unavailable: [...devices.values()].filter(available => !available).length,
    };
  }

  function mergeStateSnapshot(snapshot, changes) {
    const rows = new Map((Array.isArray(snapshot) ? snapshot : []).map(item => [item.entity_id, item]));
    for (const [id, value] of changes) {
      if (value) rows.set(id, value);
      else rows.delete(id);
    }
    return [...rows.values()];
  }

  return {API, deviceSummary, mergeStateSnapshot, valid, categories, rows, reading, liveState, energyReading, energyHistory, render, physicalGroups, renderPhysical,quickTile, icon, label};
})();
