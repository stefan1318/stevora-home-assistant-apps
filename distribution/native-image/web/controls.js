function consumerState(value,tr) {
  const labels={on:["Включено","On"],off:["Изключено","Off"],home:["Вкъщи","Home"],not_home:["Навън","Away"],unavailable:["Недостъпно","Unavailable"],unknown:["Няма данни","Unknown"],cool:["Охлаждане","Cooling"],heat:["Отопление","Heating"],auto:["Авто","Auto"],heat_cool:["Отопление / охлаждане","Heat / cool"],dry:["Изсушаване","Dry"],fan_only:["Вентилация","Fan only"],standby:["Готовност","Standby"]};
  return labels[value]?tr(...labels[value]):String(value??"").replaceAll("_"," ");
}
function dismissOnBackdrop(dialog) {
  const outside=e=>{const b=dialog.getBoundingClientRect();return e.target===dialog&&(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom);};
  let started=false;
  dialog.addEventListener("pointerdown",e=>{started=outside(e);});
  dialog.addEventListener("click",e=>{if(started&&outside(e))dialog.close();started=false;});
}
"use strict";

function climateRange(attrs, temperatureUnit) {
  const min=attrs.min_temp, max=attrs.max_temp;
  const step=Number.isFinite(attrs.target_temp_step) && attrs.target_temp_step>0 ? attrs.target_temp_step : 1;
  if(!Number.isFinite(min) || !Number.isFinite(max) || max<=min)return null;
  // Some cooling integrations expose a Celsius minimum and an unconverted Fahrenheit maximum.
  const mixed=temperatureUnit==="°C" && attrs.hvac_modes?.includes("cool")
    && min>=5 && min<=25 && max>=60 && max<=100
    && Number.isFinite(attrs.temperature) && attrs.temperature>=min && attrs.temperature<=40;
  const upper=mixed ? min+Math.floor(((max-32)*5/9-min)/step)*step : max;
  return upper>min ? {min,max:upper,step} : null;
}
function climatePanel({entity, allowed, apply, tr, error, temperatureUnit, schema}) {
  const panel=document.createElement("section");
  panel.className="climate-panel climate-console";
  const toolbar=document.createElement("div"),layout=document.createElement("div");
  toolbar.className="climate-console-toolbar";
  layout.className="climate-console-layout";
  panel.append(toolbar,layout);
  let pending=false;
  async function send(key,service,data){
    if(pending||!allowed(key))return;
    pending=true;error.textContent="";render();
    try{await apply(key,service,data);}
    catch(e){error.textContent=e.message;}
    finally{pending=false;render();}
  }
  function render(){
    const current=entity();
    if(!current)return;
    const attrs=current.attributes||{},value=attrs.temperature,unit=temperatureUnit||"°";
    const selectable=!["unknown","unavailable"].includes(current.state);
    const focus=panel.contains(document.activeElement)&&document.activeElement.dataset.control;
    layout.replaceChildren();
    function node(parent,tag,text,className){
      const element=document.createElement(tag);
      if(text!=null)element.textContent=text;
      if(className)element.className=className;
      parent.append(element);return element;
    }
    const controls=node(layout,"div",null,"climate-console-controls");
    const dialPanel=node(layout,"div",null,"climate-console-dial");
    const modeIcons={cool:"❄",fan_only:"✣",dry:"◈",auto:"⟳",heat:"♨",heat_cool:"↔",off:"⏻"};
    const modeOptions=schema?schema("hvac_mode")?.options:attrs.hvac_modes;
    if(allowed("hvac_mode")&&modeOptions?.length){
      node(controls,"p",tr("Режим на работа","Operating mode"));
      const modes=node(controls,"div",null,"hvac-modes");
      for(const mode of modeOptions){
        const button=node(modes,"button",null,"climate-mode");
        node(button,"span",modeIcons[mode]||"◉","climate-mode-icon").setAttribute("aria-hidden","true");
        node(button,"span",consumerState(mode,tr));
        button.dataset.control="mode:"+mode;
        button.setAttribute("aria-pressed",String(current.state===mode));
        button.disabled=pending||!selectable;
        button.onclick=()=>{if(current.state!==mode)void send("hvac_mode","set_hvac_mode",{hvac_mode:mode});};
      }
    }
    const options=node(controls,"div",null,"climate-console-options");
    for(const [key,list,label] of [
      ["fan_mode","fan_modes",tr("Вентилатор","Fan speed")],
      ["swing_mode","swing_modes",tr("Жалузи","Air direction")],
      ["preset_mode","preset_modes",tr("Профил","Preset")],
    ]){
      const values=schema?schema(key)?.options:attrs[list];
      if(!allowed(key)||!values?.length)continue;
      const field=node(options,"label",label);
      const select=node(field,"select");
      select.dataset.control=key;select.disabled=pending||!selectable;
      if(!values.includes(attrs[key])){const placeholder=new Option("—","",true,true);placeholder.disabled=true;select.add(placeholder);}
      for(const option of values)select.add(new Option(consumerState(option,tr),option));
      if(values.includes(attrs[key]))select.value=attrs[key];
      select.onchange=()=>send(key,"set_"+key,{[key]:select.value});
    }
    if(!controls.querySelector("button, select"))controls.hidden=true;
    const dial=node(dialPanel,"div",null,"climate-dial");
    const issued=schema?.("temperature");
    const fallback=climateRange(attrs,temperatureUnit);
    const step=Number.isFinite(issued?.step)&&issued.step>0?issued.step:
      Number.isFinite(attrs.target_temp_step)&&attrs.target_temp_step>0?attrs.target_temp_step:1;
    const range=schema?issued&&{min:issued.min,max:Math.min(issued.max,fallback?.max??issued.max),step}:fallback;
    const bounded=range&&[range.min,range.max,range.step].every(Number.isFinite)&&range.max>range.min&&range.step>0;
    if(bounded&&Number.isFinite(value)){
      dial.style.setProperty("--climate-progress",Math.max(0,Math.min(1,(value-range.min)/(range.max-range.min)))*270+"deg");
      dial.classList.add("has-range");
    }
    const reading=node(dial,"div",null,"climate-dial-reading");
    node(reading,"span",tr("В стаята","Room temperature"));
    node(reading,"strong",Number.isFinite(attrs.current_temperature)?attrs.current_temperature+unit:"—");
    if(Number.isFinite(attrs.current_humidity))node(reading,"span",tr("Влажност ","Humidity ")+attrs.current_humidity+"%");
    const row=node(dialPanel,"div",null,"setpoint");
    if(Number.isFinite(value)){
      const adjust=(symbol,delta,label)=>{
        const button=node(row,"button",symbol);
        button.dataset.control="temperature:"+delta;
        button.setAttribute("aria-label",label);
        const next=bounded?Number((value+delta*range.step).toPrecision(12)):null;
        button.disabled=pending||!selectable||!allowed("temperature")||next===null||next<range.min||next>range.max;
        button.onclick=()=>send("temperature","set_temperature",{temperature:next});
      };
      if(allowed("temperature")&&bounded)adjust("−",-1,tr("Намали температурата","Decrease temperature"));
      const target=node(row,"div",null,"climate-setpoint-label");
      node(target,"span",tr("Зададена температура","Target temperature"));
      node(target,"strong",value+unit);
      if(allowed("temperature")&&bounded)adjust("+",1,tr("Повиши температурата","Increase temperature"));
    }else if(Number.isFinite(attrs.target_temp_low)&&Number.isFinite(attrs.target_temp_high)){
      node(row,"span",tr("Зададен диапазон","Target range")+" "+attrs.target_temp_low+"–"+attrs.target_temp_high+unit);
    }
    if(focus) Array.from(panel.querySelectorAll("button, select")).find(input=>input.dataset.control===focus)?.focus();
  }
  return {panel,render,toolbar};
}
function stevoraCapabilityPanel({id, entity, profile, canControl, call, tr, temperatureUnit, observations}) {
  const current = entity();
  if (!current || !profile()) throw new Error(tr("Устройството вече не е достъпно", "Device no longer available"));
  const domain = id.split(".")[0];
  const content = document.createElement("div");
  content.className = "device-capability-controls";
  const status = document.createElement("p");
  const fields = document.createElement("section");
  const error = document.createElement("p");
  error.setAttribute("role", "alert");
  function allowed(key) {
    const p = profile();
    return canControl() && (p?.controls ?? p?.available_controls ?? []).includes(key);
  }
  async function apply(key, command, data) {
    if (!allowed(key)) throw new Error(tr("Действието вече не е разрешено", "Control no longer available"));
    await call({type:"call_service", domain, service:command, target:{entity_id:id}, service_data:data});
  }
  const attrs = current.attributes || {};
  const number = (min,max,value,step=1) => ({type:"number",min,max,value,step});
  const choice = (options,value) => ({options:options || [],value});
  const controls = {
    brightness: [tr("Яркост (%)","Brightness (%)"),"turn_on","brightness_pct",number(0,100,Math.round((attrs.brightness||0)*100/255))],
    color: [tr("Цвят","Color"),"turn_on","rgb_color",{type:"color", value:"#"+(attrs.rgb_color||[255,255,255]).map(n=>Number(n).toString(16).padStart(2,"0")).join("")}],
    color_temp: [tr("Цветна температура (K)","Color temperature (K)"),"turn_on","color_temp_kelvin",number(attrs.min_color_temp_kelvin||2000,attrs.max_color_temp_kelvin||6500,attrs.color_temp_kelvin)],
    effect: [tr("Ефект","Effect"),"turn_on","effect",choice(attrs.effect_list,attrs.effect)],
    percentage: [tr("Скорост (%)","Speed (%)"),"set_percentage","percentage",number(0,100,attrs.percentage)],
    preset_mode: [tr("Профил","Preset"),"set_preset_mode","preset_mode",choice(attrs.preset_modes,attrs.preset_mode)],
    oscillate: [tr("Осцилация","Oscillation"),"oscillate","oscillating",choice(["on","off"],attrs.oscillating?"on":"off")],
    direction: [tr("Посока","Direction"),"set_direction","direction",choice(["forward","reverse"],attrs.direction)],
    hvac_mode: [tr("Режим","Mode"),"set_hvac_mode","hvac_mode",choice(attrs.hvac_modes,current.state)],
    fan_mode: [tr("Вентилатор","Fan mode"),"set_fan_mode","fan_mode",choice(attrs.fan_modes,attrs.fan_mode)],
    swing_mode: [tr("Жалузи","Swing"),"set_swing_mode","swing_mode",choice(attrs.swing_modes,attrs.swing_mode)],
    open: [tr("Отвори","Open"),"open_cover"], close:[tr("Затвори щората","Close cover"),"close_cover"], stop:[tr("Стоп","Stop"),"stop_cover"],
    position: [tr("Позиция (%)","Position (%)"),"set_cover_position","position",number(0,100,attrs.current_position)],
    tilt: [tr("Наклон (%)","Tilt (%)"),"set_cover_tilt_position","tilt_position",number(0,100,attrs.current_tilt_position)],
    play_pause: [tr("Пускане / пауза","Play / pause"),"media_play_pause"],
    volume: [tr("Сила на звука (%)","Volume (%)"),"volume_set","volume_level",number(0,100,Math.round((attrs.volume_level||0)*100))],
    source: [tr("Източник","Source"),"select_source","source",choice(attrs.source_list,attrs.source)]
  };
  for (const [key,[label,service,field,spec]] of Object.entries(controls)) {
    if (!allowed(key) || (spec?.options && !spec.options.length)) continue;
    if (domain==="climate" && ["hvac_mode","fan_mode","swing_mode","preset_mode"].includes(key)) continue;
    const form = document.createElement("form");
    form.dataset.control=key;
    let input;
    if (field) {
      const caption = document.createElement("label");
      caption.textContent = label;
      input = document.createElement(spec.options?"select":"input");
      if (spec.options) {
        for (const v of spec.options) input.add(new Option(consumerState(v,tr),v));
      } else {
        input.type = spec.type;
        for (const prop of ["min","max","step"]) if (spec[prop]!=null) input[prop]=spec[prop];
      }
      if(spec.type==="number" && key!=="temperature" && spec.min!=null && spec.max!=null){
        input.type="range";
        const output=document.createElement("output");
        input.addEventListener("input",()=>{output.textContent=input.value;});
        output.textContent=String(spec.value??Math.round((spec.min+spec.max)/2));
        caption.append(output);
      }
      input.required=true;
      if(spec.value!=null) input.value=spec.value;
      caption.append(input); form.append(caption);
    }
    const button = document.createElement("button");
    button.textContent = field?tr("Задай","Apply"):label;
    if(field){input.addEventListener("change",()=>form.requestSubmit());}else form.append(button);
    fields.append(form);
    form.onsubmit = async event => {
      event.preventDefault(); if(button.disabled)return;button.disabled=true;if(input)input.disabled=true; error.textContent="";
      try {
        let value=input?.value;
        if (spec?.type==="number") value=input.valueAsNumber;
        if (key==="volume") value/=100;
        if (key==="color") value=value.slice(1).match(/../g).map(v=>parseInt(v,16));
        if (key==="oscillate") value=value==="on";
        await apply(key,service,field?{[field]:value}:{});
      } catch(e) { error.textContent=e.message||String(e); }
      finally {button.disabled=!allowed(key);if(input)input.disabled=button.disabled;}
    };
  }
  const power=document.createElement("button");
  power.className="power-switch";
  power.setAttribute("role","switch");
  const powerLabel=document.createElement("span"),powerThumb=document.createElement("span");
  powerLabel.className="power-switch-label";powerThumb.className="power-switch-thumb";
  powerLabel.setAttribute("aria-hidden","true");powerThumb.setAttribute("aria-hidden","true");
  power.append(powerLabel,powerThumb);
  power.onclick=async()=>{
    if(power.disabled)return;
    power.disabled=true;
    error.textContent="";
    try{await apply("toggle",entity().state==="on"?"turn_off":"turn_on",{});}
    catch(e){error.textContent=e.message;}
    finally{refresh();}
  };
  const readings=document.createElement("dl");
  readings.className="adaptive-measurements";
  let climate;
  if(domain==="climate"){
    climate=climatePanel({entity,allowed,apply,tr,error,temperatureUnit});
    content.append(climate.panel);
    if(fields.childElementCount){
      const details=document.createElement("details"),summary=document.createElement("summary");
      summary.textContent=tr("Допълнителни контроли","Additional controls");
      details.append(summary,fields);climate.panel.append(details);
    }
  }else content.append(status,power,fields);
  if(!climate)content.append(readings);
  (climate?.panel||content).append(error);
  const refresh = () => {
    const next=entity();
    if (!next || !profile()) {content.hidden=true;return;}
    content.hidden=false;
    climate?.render();
    power.hidden=!allowed("toggle") || !["on","off"].includes(next.state);
    power.disabled=power.hidden;
    const on=next.state==="on";
    power.setAttribute("aria-checked",String(on));
    power.setAttribute("aria-label",on?tr("Изключи","Turn off"):tr("Включи","Turn on"));
    powerLabel.textContent=on?tr("ВКЛ","ON"):tr("ИЗКЛ","OFF");
    readings.replaceChildren();
    for(const key of observations || ["current_temperature"]){
      const value=next.attributes?.[key];
      if(key==="state" || key==="temperature" && climate || !["number","string","boolean"].includes(typeof value))continue;
      const row=document.createElement("div"), label=document.createElement("dt"), result=document.createElement("dd");
      label.textContent=typeof StevoraAdaptive!=="undefined" ? StevoraAdaptive.label(key,tr("bg","en")) :
        tr("Текуща температура","Current temperature");
      result.textContent=consumerState(value,tr)+(key==="current_temperature"?(temperatureUnit||"°"):"");
      row.append(label,result);readings.append(row);
    }
    for(const input of fields.querySelectorAll("input,select,button"))
      input.disabled=!allowed(input.closest("form").dataset.control);
    status.textContent=(climate?tr("Текущ режим: ","Current mode: "):"")+[consumerState(next.state,tr),next.attributes?.unit_of_measurement].filter(Boolean).join(" · ");
  };
  return {content,refresh,settingsSlot:climate?.toolbar};
}

function stevoraDeviceDialog(name,caption,tr){
  const dialog=document.createElement("dialog");
  dialog.className="details-dialog flow-dialog device-sheet";
  const label=document.createElement("small");
  label.textContent=caption;
  const heading=document.createElement("h2");
  heading.textContent=name;
  heading.id="stevora-device-title";
  dialog.setAttribute("aria-labelledby",heading.id);
  const close=document.createElement("button");
  close.onclick=()=>dialog.close();
  close.className="sheet-close";
  close.setAttribute("aria-label",tr("Затвори","Close"));
  close.textContent="×";
  dialog.append(label,heading,close);
  dismissOnBackdrop(dialog);
  return dialog;
}

function showStevoraDeviceDialog(dialog,refresh){
  document.addEventListener("stevora-device-update",refresh);
  dialog.onclose=()=>{document.removeEventListener("stevora-device-update",refresh);dialog.remove();};
  document.body.append(dialog);
  dialog.showModal();
  refresh();
}

function stevoraDeviceSettings(dialog, entityId, settings, tr, iconOnly=false) {
  const section=document.createElement("details");
  const heading=document.createElement("summary");
  const label=tr("Настройки на устройството","Device settings");
  heading.textContent=iconOnly?"⚙︎":label;
  if(iconOnly){
    section.className="climate-settings-menu";
    heading.setAttribute("aria-label",label);
    heading.title=label;
  }
  section.append(heading);
  for(const [action,label] of [["devices",tr("Профил","Device profile")],["visibility",tr("Видимост в STEVORA","STEVORA visibility")],
    ["registry",tr("Активност и видимост в HA","HA availability and visibility")]]){
    const button=document.createElement("button");
    button.type="button";
    button.textContent=label;
    button.onclick=()=>{
      dialog.close();
      settings(action,entityId);
    };
    section.append(button);
  }
  return section;
}

function openStevoraDevice(options){
  const {name,id,tr}=options, panel=options.panel?options.panel():stevoraCapabilityPanel(options);
  const dialog=stevoraDeviceDialog(name,id.startsWith("climate.")?tr("Климатизация","Climate"):tr("Устройство","Device"),tr);
  dialog.append(panel.content);
  if(options.settings)(panel.settingsSlot||dialog).append(stevoraDeviceSettings(dialog,id,options.settings,tr,Boolean(panel.settingsSlot)));
  showStevoraDeviceDialog(dialog,()=>{
    if(!(options.active?options.active():options.entity()&&options.profile()))dialog.close();else panel.refresh();
  });
}

function openStevoraPhysicalDevice({name,members,active,tr,settings}){
  const dialog=stevoraDeviceDialog(name,tr("Физическо устройство","Physical device"),tr);
  dialog.classList.add("physical-device-sheet");
  const technical=document.createElement("details");
  const summary=document.createElement("summary");
  summary.textContent=tr("Диагностика и конфигурация","Diagnostics and configuration");
  technical.append(summary);
  const mounted=members.map(member=>{
    const section=document.createElement("section");
    section.className="physical-device-capability";
    const title=document.createElement("h3");
    title.textContent=member.name;
    const panel=member.panel?member.panel():stevoraCapabilityPanel(member);
    section.append(title,panel.content);
    const id=member.entity()?.entity_id;
    if(settings&&id)(panel.settingsSlot||section).append(stevoraDeviceSettings(dialog,id,settings,tr,Boolean(panel.settingsSlot)));
    (member.technical?technical:dialog).append(section);
    return {section,member,panel};
  });
  if(technical.childElementCount>1)dialog.append(technical);
  showStevoraDeviceDialog(dialog,()=>{
    if(!active()){dialog.close();return;}
    for(const {section,member,panel} of mounted){
      section.hidden=!member.entity();
      if(!section.hidden)panel.refresh();
    }
    technical.hidden=!mounted.some(item=>item.member.technical&&!item.section.hidden);
  });
}
