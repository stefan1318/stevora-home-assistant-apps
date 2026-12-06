const deviceIcons = [
  ["lightbulb","💡","Лампа","Light"],["led-strip","🌈","LED лента","LED strip"],
  ["air-conditioner","❄","Климатик","Air conditioner"],["fan","🌀","Вентилатор","Fan"],
  ["radiator","♨","Радиатор","Radiator"],["power-plug","🔌","Контакт","Outlet"],
  ["thermometer","🌡","Термометър","Thermometer"],["water-percent","💧","Влажност","Humidity"],
  ["lock","🔒","Ключалка","Lock"],["speaker","🔊","Тонколона","Speaker"],
  ["television","📺","Телевизор","Television"],["window-shutter","▤","Щора","Shutter"]
];
function profileGlyph(icon) {
  return deviceIcons.find(([id])=>"mdi:"+id===icon)?.[1];
}
"use strict";

// Core and Supervisor authorize every operation using the active user's connection.
function createStevoraManagement({call, supervisor, rest, tr, refresh, refreshBackups, setLanguage, currentLanguage, report=()=>{}, showResult=()=>{}, confirmNetwork}) {
  const l = tr;
  const pick = (key,label,options,value) => ({key,label,options,value});
  const field = (key,label,value="",type="text",extra={}) => ({key,label,value,type,...extra});
  const entries = (items,id="id") => items.map(x=>[x[id],x.name||x[id]]);
  const inherit = () => ["",l("Автоматично","Automatic")];
  const strings = list => list.map(x=>[x,x]);
  const dialogs = new Set();
  let hostOperation = false;
  function closeAll(){for(const d of dialogs) d.close();}
  function editor(title,fields,save,submitLabel=l("Запази","Save"),decorate) {
    const d=document.createElement("dialog"),form=document.createElement("form");
    const h=document.createElement("h2"),error=document.createElement("p");
    d.className="details-dialog flow-dialog";h.textContent=title;error.setAttribute("role","alert");
    const readers=[];
    for (const spec of fields) {
      if (spec.type==="icon") {
        const group=document.createElement("fieldset"),legend=document.createElement("legend");
        legend.textContent=spec.label;group.className="icon-picker";group.append(legend);
        const choices=[["","◌",l("Автоматично","Automatic")],
          ...deviceIcons.map(([id,glyph,bg,en])=>["mdi:"+id,glyph,l(bg,en)])];
        if(spec.value && !profileGlyph(spec.value))choices.push([spec.value,"◆",l("Текуща икона","Current icon")]);
        for(const [id,glyph,title] of choices){
          const label=document.createElement("label"),radio=document.createElement("input");
          radio.type="radio";radio.name=spec.key;radio.value=id;radio.checked=id===(spec.value||"");
          label.append(radio,document.createTextNode(glyph+" "+title));group.append(label);
        }
        form.append(group);readers.push(data=>{data[spec.key]=form.elements[spec.key].value;});continue;
      }
      const label=document.createElement("label");label.textContent=spec.label;
      const input=document.createElement(spec.options?"select":"input");
      if (spec.options) for (const [id,name] of spec.options) input.add(new Option(name,id));
      else input.type=spec.type||"text";
      for (const k of ["min","max","step","required","maxLength","autocomplete","pattern","accept"]) if (spec[k]!==undefined) input[k]=spec[k];
      if(input.type==="checkbox") input.checked=Boolean(spec.value);else input.value=spec.value??"";
      input.name=spec.key;label.append(input);form.append(label);
      readers.push(data=>{data[spec.key]=input.type==="file"?input.files[0]:input.type==="checkbox"?input.checked:input.type==="number"?input.valueAsNumber:input.value;});
    }
    decorate?.(form);
    const submit=document.createElement("button"),cancel=document.createElement("button");
    submit.textContent=submitLabel;cancel.textContent=l("Затвори","Close");cancel.type="button";cancel.onclick=()=>d.close();
    form.append(error,submit,cancel);d.append(h,form);dialogs.add(d);
    d.onclose=()=>{form.reset();d.remove();dialogs.delete(d);};
    form.onsubmit=async e=>{
      e.preventDefault();if(submit.disabled)return;submit.disabled=true;error.textContent="";
      try {
        const data={};readers.forEach(read=>read(data));const result=await save(data);
        if(result!==false&&d.open)d.close();
      } catch(err){error.textContent=err?.code==="conflict"?l("Друг клиент запази промени. Затвори и отвори редактора отново.","Another client saved changes. Reopen the editor to use that revision."):err?.message||String(err);}
      finally{submit.disabled=false;}
    };
    document.body.append(d);d.showModal();
  }
  async function rooms(){
    const s=await call({type:"stevora/admin/rooms/get"});
    const areas=await call({type:"config/area_registry/list"});
    editor(l("Управление на помещения","Rooms Manager"),[
      pick("id",l("Помещение","Room"),[["",l("Ново помещение","New room")],...entries(areas,"area_id")],"")
    ],({id})=>{
      if(!id) return editor(l("Ново помещение","New room"),[field("name",l("Име","Name"),"","text",{required:true})],
        async({name})=>{await call({type:"config/area_registry/create",name});await refresh();});
      const labels=s.translations.rooms[id]||{};
      editor(l("Имена на помещението","Room names"),[
        field("alias",l("Име в STEVORA","STEVORA name"),s.room_aliases[id],"text",{maxLength:80}),
        field("bg","Български",labels.bg,"text",{maxLength:80}),field("en","English",labels.en,"text",{maxLength:80}),
        field("order",l("Позиция","Position"),Math.max(1,s.rooms.findIndex(x=>x.id===id)+1),"number",{required:true,min:1,max:areas.length,step:1})
      ],async({alias,bg,en,order})=>{
        // One revision-checked write also covers ordering and translated names.
        const ordered=s.rooms.map(x=>x.id).filter(x=>x!==id&&areas.some(a=>a.area_id===x));
        ordered.splice(order-1,0,id);
        await call({type:"stevora/admin/rooms/aliases/update",expected_revision:s.revision,
          entity_aliases:s.entity_aliases,room_aliases:{...s.room_aliases,[id]:alias},room_order:ordered,
          room_labels:{[id]:{bg,en}}}); await refresh();
      });
    },l("Продължи","Continue"));
  }
  async function deviceEntities(title, edit, selectedId){
    if(selectedId){
      const config=await call({type:"stevora/admin/rooms/get"});
      const entity=config.entities.find(item=>item.entity_id===selectedId);
      if(!entity)throw Error(l("Устройството вече е недостъпно.","The device is no longer available."));
      return edit(config,entity);
    }
    const [config, registrations, devices]=await Promise.all([
      call({type:"stevora/admin/rooms/get"}),
      call({type:"config/entity_registry/list"}),
      call({type:"config/device_registry/list"})
    ]);
    const entityDevices=new Map(registrations.map(item=>[item.entity_id,item.device_id]));
    const groups=new Map(devices.filter(device=>device.entry_type!=="service").map(device=>[device.id,{
      name:device.name_by_user||device.name||device.model||device.id,entities:[]
    }]));
    const unassigned={name:l("Обекти без физическо устройство","Entities without a physical device"),entities:[]};
    for(const entity of config.entities){
      const parent=config.device_profiles[entity.entity_id]?.backlight_parent;
      const deviceId=entityDevices.get(parent)||entityDevices.get(entity.entity_id);
      (groups.get(deviceId)||unassigned).entities.push(entity);
    }
    const choices=[...groups].filter(([,group])=>group.entities.length)
      .sort(([,a],[,b])=>a.name.localeCompare(b.name,currentLanguage()))
      .map(([id,group])=>[id,group.name]);
    function chooseEntity(group){
      const members=group.entities.map(entity=>[
        entity.entity_id,entity.name+" · "+entity.entity_id
      ]);
      editor(group.name,[pick("entity",l("Обект","Entity"),members,members[0][0])],({entity})=>{
        edit(config,group.entities.find(item=>item.entity_id===entity));
      },l("Редактирай","Edit"));
    }
    if(!choices.length){
      if(unassigned.entities.length)chooseEntity(unassigned);
      else showResult(title,l("Няма обекти за настройване.","No entities to configure."));
      return;
    }
    editor(title,[pick("device",l("Физическо устройство","Physical device"),choices,choices[0][0])],
      ({device})=>chooseEntity(groups.get(device)),l("Отвори","Open"),form=>{
        if(!unassigned.entities.length)return;
        const button=document.createElement("button");
        button.type="button";button.textContent=unassigned.name;
        button.onclick=()=>{
          form.closest("dialog").close();
          chooseEntity(unassigned);
        };
        form.append(button);
      });
  }
  async function devices(selectedId){
    await deviceEntities(l("Управление на устройства","Device Manager"),(s,e)=>{
      const id=e.entity_id;
      const p=s.device_profiles[id]||{}, available=e.available_controls||[];
      if(e.backlight_candidate){
        const parents=s.entities.filter(item=>item.physical_parent)
          .map(item=>[item.entity_id,item.name+" · "+item.entity_id]);
        if(p.backlight_parent&&!parents.some(([key])=>key===p.backlight_parent))
          parents.push([p.backlight_parent,p.backlight_parent+" · "+l("недостъпно","unavailable")]);
        return editor(e.name,[
          pick("parent",l("Родителско физическо устройство","Parent physical device"),[inherit(),...parents],p.backlight_parent||"")
        ],async ({parent})=>{
          await call({type:"stevora/admin/devices/update",expected_revision:s.revision,
            profiles:{[id]:{...p,backlight_parent:parent||null}}});
          await refresh();
        });
      }
      editor(e.name,[
        field("name",l("Име в STEVORA","STEVORA name"),p.name,"text",{maxLength:80}),
        pick("area_id",l("Помещение","Room"),[inherit(),...entries(s.rooms.filter(x=>x.id!=="__stevora_unassigned__"))],p.area_id||""),
        field("icon",l("Икона","Icon"),p.icon,"icon"),
        pick("layout",l("Изглед","Layout"),strings(["compact","expanded","info"]),p.layout||"compact"),
        pick("display_category",l("Категория","Category"),strings(["auto","lighting","switches","climate","fans","covers","media","sensors","binary_sensors","locks","energy"]),p.display_category||"auto"),
        field("automatic",l("Автоматичен избор на контроли","Use all supported controls"),!Array.isArray(p.controls),"checkbox"),
        ...available.map(k=>field(k,k,(p.controls??available).includes(k),"checkbox"))
      ],async v=>{
        const profile={...p,icon:v.icon,name:v.name,area_id:v.area_id||null,layout:v.layout,display_category:v.display_category};
        if(v.automatic)delete profile.controls;else profile.controls=available.filter(k=>v[k]);
        await call({type:"stevora/admin/devices/update",expected_revision:s.revision,profiles:{[id]:profile}});await refresh();
      });
    },selectedId);
  }
  async function localizedDevices(){
    const config=await call({type:"stevora/admin/rooms/get"});
    const choices=config.entities.map(e=>[e.entity_id,e.name+" · "+e.entity_id]);
    editor(l("Имена на устройства BG/EN","Device names BG/EN"),[
      pick("id",l("Устройство","Device"),choices,choices[0]?.[0])
    ],({id})=>{
      if(!choices.some(([key])=>key===id))throw Error(l("Няма устройства","No devices"));
      const saved=config.translations?.entities?.[id]||{};
      editor(choices.find(([key])=>key===id)[1],[
        field("bg","Български",saved.bg,"text",{maxLength:80}),
        field("en","English",saved.en,"text",{maxLength:80})
      ],async({bg,en})=>{
        await call({type:"stevora/admin/translations/update",expected_revision:config.revision,
          rooms:{},entities:{[id]:{bg,en}}});
        await refresh();
      });
    },l("Редактирай","Edit"));
  }
  async function visibility(selectedId){
    await deviceEntities(l("Видимост на устройство","Device visibility"),(s,e)=>{
      const modes=[["default",l("Автоматично","Automatic")],["exclude",l("Изключи","Exclude")]];
      if(!e.disabled&&!e.hidden)modes.splice(1,0,["include",l("Включи","Include")]);
      const current=s.visibility[e.entity_id]||"default";
      if(!modes.some(([mode])=>mode===current)){
        modes.push([current,l("Запазена настройка (блокирана от HA)","Saved setting (blocked by HA)")]);
      }
      editor(e.name,[pick("mode",l("В манифеста","Manifest visibility"),modes,current)],async({mode})=>{
        if(mode===current)return;
        await call({type:"stevora/admin/rooms/update",expected_revision:s.revision,
          entities:[{entity_id:e.entity_id,visibility:mode}]});
        await refresh();
      });
    },selectedId);
  }
  async function registry(selectedId){
    if(!selectedId)return;
    const entity=await call({type:"config/entity_registry/get",entity_id:selectedId});
    const options=[
      ["hidden_by",l("Видимост в Home Assistant","Home Assistant visibility"),l("Покажи","Show"),l("Скрий","Hide")],
      ["disabled_by",l("Активност в Home Assistant","Home Assistant availability"),l("Активирай","Enable"),l("Деактивирай","Disable")],
    ].filter(([key])=>entity[key]===null||entity[key]==="user");
    if(!options.length){
      showResult(selectedId,l("Настройките се управляват от интеграцията.","The integration manages these settings."));
      return;
    }
    editor(entity.name||selectedId,options.map(([key,label,yes,no])=>
      pick(key,label,[["active",yes],["inactive",no]],entity[key]===null?"active":"inactive")),async values=>{
      const changes=Object.fromEntries(options.flatMap(([key])=>{
        const next=values[key]==="active"?null:"user";
        return next===entity[key]?[]:[[key,next]];
      }));
      if(!Object.keys(changes).length)return;
      const current=await call({type:"config/entity_registry/get",entity_id:selectedId});
      if(Object.keys(changes).some(key=>current[key]!==entity[key]))
        throw Error(l("Записът е променен. Отворете настройките отново.","The entry changed. Reopen device settings."));
      const result=await call({type:"config/entity_registry/update",entity_id:selectedId,...changes});
      await refresh();
      if(result?.require_restart)
        showResult(selectedId,l("Нужно е рестартиране на Home Assistant.","Home Assistant needs a restart."));
    });
  }
  async function assist(){
    const s=await call({type:"stevora/admin/assistants/get"});
    const options=[inherit(),...entries(s.pipelines)];
    editor("STEVORA Assist",[
      pick("default",l("Асистент за дома","Home assistant"),options,s.settings.default_pipeline||""),
      ...s.users.map(u=>pick(u.id,u.name,options,s.settings.user_pipelines[u.id]||""))
    ],async v=>{
      const user_pipelines=Object.fromEntries(s.users.filter(u=>v[u.id]).map(u=>[u.id,v[u.id]]));
      await call({type:"stevora/admin/assistants/update",expected_revision:s.revision,default_pipeline:v.default||null,user_pipelines});await refresh();
    });
  }
  async function wallPanels(){
    const manifest=await call({type:"stevora/os/v2/manifest",supported_schema_versions:[2]});
    if(!manifest?.installation_id)throw Error(l("Няма активна инсталация.","No active installation."));
    const request={schema_version:2,installation_id:manifest.installation_id};
    const s=await call({type:"stevora/os/v2/panel/list",...request});
    const states={pending:l("Чака одобрение","Awaiting approval"),approved:l("Одобрен","Approved"),revoked:l("Достъпът е отнет","Revoked")};
    const title=l("Стенни панели","Wall Panel Manager");
    const accountOption="__panel_accounts__";
    const choices=[[accountOption,l("Управление на Panels акаунти","Manage Panels accounts")],
      ...s.panels.map(panel=>[panel.panel_id,[panel.name,panel.account_name,states[panel.status]].filter(Boolean).join(" · ")])];
    editor(title,[pick("panel",l("Панел или акаунт","Panel or account"),choices,choices[0][0])],({panel})=>{
      if(panel===accountOption){
        const users=(s.accounts||[]).filter(user=>user.active);
        if(!users.length)throw Error(l("Няма активни неадминистративни акаунти.","No active non-admin accounts."));
        editor(l("Общ акаунт за панелите","Shared Panels account"),[
          pick("user_id",l("Home Assistant акаунт","Home Assistant account"),
            users.map(user=>[user.id,user.name+((s.panel_account_ids||[]).includes(user.id)?" · Panels":"")]),users[0].id),
          pick("mode",l("Роля","Role"),
            [["panels",l("Panels — без Mobile App / Presence","Panels — no Mobile App / Presence")],
             ["user",l("Обикновен потребител","Regular user")]],"panels")
        ],async v=>{
          await call({type:"stevora/os/v2/panel/accounts/assign",...request,
            expected_revision:s.config_revision,user_id:v.user_id,enabled:v.mode==="panels"});
          await refresh();
        });
        return;
      }
      const selected=s.panels.find(item=>item.panel_id===panel);
      if(!selected)return;
      const rooms=entries(s.rooms);
      const flagOptions=[["approved",l("Одобри или промени","Approve or update")],["revoked",l("Отнеми достъпа","Revoke access")],
        ["reset",l("Разреши повторна регистрация","Allow re-enrollment")]];
      const seen=selected.last_seen?new Date(selected.last_seen).toLocaleString(currentLanguage()):l("Няма вход","Never connected");
      const accessible=new Set(selected.account_visible_room_ids||[]);
      editor([selected.name,states[selected.status],seen].join(" · "),[
        pick("status",l("Действие","Action"),flagOptions,selected.status==="revoked"?"revoked":"approved"),
        pick("room_id",l("Основно помещение","Assigned room"),[["",l("Избери помещение","Choose a room")],...rooms],selected.room_id||""),
        field("all_rooms",l("Централен панел — всички стаи","Central panel — all rooms"),
          rooms.length>0&&rooms.every(([id])=>selected.allowed_room_ids.includes(id)),"checkbox"),
        ...rooms.map(([id,name])=>field("room:"+id,l("Разреши ","Allow ")+name+
          (accessible.has(id)?"":l(" · Няма достъпни HA устройства"," · No HA devices visible")),selected.allowed_room_ids.includes(id),"checkbox")),
        pick("language",l("Език","Language"),[["bg","Български"],["en","English"]],selected.language),
        pick("orientation",l("Ориентация","Orientation"),[
          ["auto",l("Автоматична","Automatic")],["portrait",l("Портретна","Portrait")],["landscape",l("Пейзажна","Landscape")]
        ],selected.orientation),
        field("kiosk",l("Киоск","Kiosk"),selected.kiosk,"checkbox"),
        field("proximity",l("Сензор за близост","Proximity sensor"),selected.proximity,"checkbox"),
        field("voice",l("Гласов сателит","Voice satellite"),selected.voice,"checkbox"),
        pick("pipeline_id",l("Гласов асистент","Assist pipeline"),[["",l("Избери асистент","Choose a pipeline")],...entries(s.pipelines)],selected.pipeline_id||"")
      ],async v=>{
        const update={panel_id:panel,expected_revision:selected.config_revision,status:v.status};
        if(v.status==="approved"){
          if(!selected.account_active)throw Error(l("Акаунтът на панела е неактивен.","The panel account is inactive."));
          if(!v.room_id)throw Error(l("Избери основно помещение.","Choose an assigned room."));
          Object.assign(update,{room_id:v.room_id,allowed_room_ids:rooms.filter(([id])=>v["room:"+id]).map(([id])=>id),
            language:v.language,orientation:v.orientation,kiosk:v.kiosk,proximity:v.proximity,voice:v.voice,
            pipeline_id:v.pipeline_id||null});
        }else {
          const message=v.status==="reset"?l("Разреши повторна регистрация за ","Allow re-enrollment for "):
            l("Отнемане на достъпа до ","Revoke access for ");
          if(!confirm(message+selected.name+"?"))return false;
        }
        await call({type:"stevora/os/v2/panel/configure",...request,...update});
        await refresh();
      },l("Запази","Save"),form=>{
        const master=form.elements["all_rooms"];
        const boxes=rooms.map(([id])=>form.elements["room:"+id]).filter(Boolean);
        if(master){
          master.addEventListener("change",()=>boxes.forEach(box=>{box.checked=master.checked;}));
          for(const box of boxes)box.addEventListener("change",()=>{
            master.checked=boxes.length>0&&boxes.every(item=>item.checked);
          });
        }
        const note=document.createElement("p");note.className="muted";
        note.textContent=l(
          "Можеш да избереш няколко стаи или всички за централен панел. Устройствата остават ограничени от правата на HA акаунта; стаи без достъпни устройства ще се виждат празни.",
          "Choose multiple rooms or all rooms for a central panel. Devices remain limited by the HA account permissions; rooms with no accessible devices appear empty."
        );
        form.append(note);
      });
    },l("Отвори","Open"));
  }
  async function integrationSettings(entryId) {
    const {config_entry:entry}=await call({type:"config_entries/get_single",entry_id:entryId});
    editor(entry.title,[
      field("title",l("Име на интеграцията","Integration name"),entry.title,"text",{required:true}),
      field("pref_disable_new_entities",l("Изключвай новите обекти","Disable new entities"),entry.pref_disable_new_entities,"checkbox"),
      field("pref_disable_polling",l("Изключи периодичното опресняване","Disable polling"),entry.pref_disable_polling,"checkbox")
    ],async values=>{
      const result=await call({type:"config_entries/update",entry_id:entryId,...values,title:values.title.trim()});
      if(result.require_restart)report(l("В сила след рестарт на Core.","Takes effect after Core restart."));
      await refresh();
    });
  }
  async function general(){
    const c=await call({type:"get_config"});
    const specs=[
      field("location_name",l("Име на дома","Home name"),c.location_name),
      field("latitude",l("Ширина","Latitude"),c.latitude,"number",{min:-90,max:90,step:"any"}),
      field("longitude",l("Дължина","Longitude"),c.longitude,"number",{min:-180,max:180,step:"any"}),
      field("elevation",l("Надморска височина","Elevation"),c.elevation,"number",{step:"any"}),
      field("time_zone",l("Часова зона","Time zone"),c.time_zone),
      pick("unit_system",l("Мерни единици","Units"),strings(["metric","us_customary"]),c.unit_system?.length==="km"?"metric":"us_customary"),
      field("currency",l("Валута","Currency"),c.currency),field("country",l("Държава (код)","Country code"),c.country),
      field("internal_url",l("Вътрешен адрес","Internal URL"),c.internal_url,"url"),field("external_url",l("Външен адрес","External URL"),c.external_url,"url")
    ];
    editor(l("Настройки на дома","Home settings"),specs,async v=>{
      const changed={};
      for(const spec of specs){
        const value=v[spec.key];
        if(spec.type==="number"&&!Number.isFinite(value))continue;
        if(String(spec.value??"")!==String(value))changed[spec.key]=value===""?null:value;
      }
      if(Object.keys(changed).length)await call({type:"config/core/update",...changed});await refresh();
    },undefined,form=>addHomeLocationMap(form,form.elements.latitude,form.elements.longitude,l));
  }
  async function network(){
    const {interfaces}=await supervisor("/network/info");
    editor(l("Мрежови интерфейси","Network interfaces"),[pick("id",l("Интерфейс","Interface"),interfaces.map(i=>[i.interface,i.interface+" · "+i.type]),interfaces[0]?.interface)],({id})=>{
      const info=interfaces.find(i=>i.interface===id);if(!info)throw Error("Unknown interface");
      const ip=info.ipv4||{};
      editor(id,[pick("method","IPv4",strings(["auto","static","disabled"]),ip.method||"auto"),
        field("address",l("Адреси с префикс, разделени със запетая","CIDR addresses, comma separated"),(ip.address||[]).join(", ")),
        field("gateway",l("Шлюз","Gateway"),ip.gateway),
        field("dns","DNS",(ip.nameservers||[]).join(", "))],async v=>{
          const list=x=>x.split(",").map(s=>s.trim()).filter(Boolean);
          const ipv4={method:v.method};
          if(v.method==="static"){
            const isAddress=value=>{const parts=value.split(".");return parts.length===4&&
              parts.every(part=>/^(0|[1-9]\d{0,2})$/.test(part)&&Number(part)<=255);};
            const isCIDR=value=>{const [address,prefix,...extra]=value.split("/");return !extra.length&&
              isAddress(address)&&/^\d{1,2}$/.test(prefix)&&Number(prefix)<=32;};
            ipv4.address=list(v.address);ipv4.gateway=v.gateway.trim()||null;ipv4.nameservers=list(v.dns);
            if(!ipv4.address.length||!ipv4.address.every(isCIDR)||(ipv4.gateway&&!isAddress(ipv4.gateway))||
              !ipv4.nameservers.every(isAddress))throw Error(l("Провери IPv4 адресите, префиксите, шлюза и DNS.",
                "Check the IPv4 addresses, prefixes, gateway and DNS."));
          }
          if(!await confirmNetwork({id, before:ip, after:ipv4}))return false;
          await supervisor("/network/interface/"+encodeURIComponent(id)+"/update","POST",{ipv4});await refresh();
        });
    },l("Редактирай","Edit"));
  }
  async function profile(){
    const user=await call({type:"auth/current_user"});
    editor(user.name||l("Моят профил","My profile"),[pick("language",l("Език на STEVORA","STEVORA language"),[["bg","Български"],["en","English"]],currentLanguage())],async v=>{
      await call({type:"stevora/os/v1/profile/set",language:v.language});
      setLanguage(v.language);await refresh();
    });
  }
  function password(){
    editor(l("Смяна на паролата","Change password"),[
      field("current_password",l("Текуща парола","Current password"),"","password",{required:true,autocomplete:"current-password"}),
      field("new_password",l("Нова парола","New password"),"","password",{required:true,autocomplete:"new-password"})],
      v=>call({type:"config/auth_provider/homeassistant/change_password",...v}));
  }
  function issueToken(){
    editor(l("Нов дълготраен токен","Create long-lived access token"),[
      field("client_name",l("Име на приложението","Application name"),"","text",{required:true,maxLength:100}),
      field("lifespan",l("Валидност в дни","Lifetime in days"),365,"number",{min:1,max:3650,required:true,step:1})],async v=>{
        const token=await call({type:"auth/long_lived_access_token",...v});
        if(typeof token!=="string"||!token)throw Error("Invalid token response");
        const d=document.createElement("dialog"),h=document.createElement("h2"),value=document.createElement("textarea"),close=document.createElement("button");
        d.className="details-dialog";h.textContent=l("Копирай токена сега","Copy your token now");
        value.readOnly=true;value.value=token;value.setAttribute("aria-label","Access token");value.spellcheck=false;
        close.textContent=l("Готово","Done");close.onclick=()=>d.close();
        d.append(h,value,close);dialogs.add(d);d.onclose=()=>{value.value="";dialogs.delete(d);d.remove();};
        document.body.append(d);d.showModal();value.select();
      },l("Генерирай","Generate"));
  }
  async function revokeToken(){
    const response=await call({type:"auth/refresh_tokens"});
    const tokens=(Array.isArray(response)?response:response.tokens||[]).filter(x=>x.type==="long_lived_access_token");
    if(!tokens.length)throw Error(l("Няма създадени токени","No long-lived tokens"));
    editor(l("Отмяна на токен","Revoke token"),[pick("id",l("Токен","Token"),tokens.map(x=>[x.id,x.client_name]),tokens[0].id)],async({id})=>{
      if(confirm(l("Отмени достъпа с този токен?","Revoke access with this token?")))await call({type:"auth/delete_refresh_token",refresh_token_id:id});
    },l("Отмени достъпа","Revoke access"));
  }
  const backupAgent="hassio.local";
  async function importBackup(){
    editor(l("Внеси локален архив","Import local backup"),[
      field("file",l("Архив (.tar)","Backup (.tar)"),"","file",{required:true,accept:".tar"})
    ],async ({file})=>{
      const data=new FormData();
      data.append("file",file);
      const result=await rest("/api/backup/upload?agent_id="+backupAgent,"POST",data);
      if(!result?.backup_id)throw Error(l("Вносът не е потвърден.","Import was not confirmed."));
      report(l("Архивът е внесен.","Backup imported."));
      await refreshBackups();
    },l("Внеси","Import"));
  }
  async function exportBackup(id){
    if(!/^[a-f0-9]{8}$/.test(id))throw Error("Invalid backup ID");
    const path="/api/backup/download/"+id+"?agent_id="+backupAgent;
    const signed=await call({type:"auth/sign_path",path,expires:30});
    const url=new URL(signed.path,location.origin);
    if(url.origin!==location.origin||url.pathname!==path.split("?")[0])throw Error("Invalid download URL");
    const link=document.createElement("a");
    link.href=url.href;
    link.referrerPolicy="no-referrer";
    document.body.append(link);
    link.click();
    link.remove();
  }
  async function backupSchedule(){
    const {config}=await call({type:"backup/config/info"});
    const {schedule}=config;
    const days=[
      ["mon",l("Понеделник","Monday")],["tue",l("Вторник","Tuesday")],["wed",l("Сряда","Wednesday")],
      ["thu",l("Четвъртък","Thursday")],["fri",l("Петък","Friday")],["sat",l("Събота","Saturday")],
      ["sun",l("Неделя","Sunday")]
    ];
    editor(l("График на архивите","Backup schedule"),[
      pick("recurrence",l("Честота","Frequency"),[
        ["never",l("Изключен","Disabled")],["daily",l("Всеки ден","Daily")],
        ["custom_days",l("Избрани дни","Selected days")]
      ],schedule.recurrence),
      field("time",l("Час на системата","System local time"),schedule.time?.slice(0,5),"time"),
      ...days.map(([day,name])=>field(day,name,schedule.days?.includes(day),"checkbox"))
    ],async values=>{
      const selected=days.filter(([day])=>values[day]).map(([day])=>day);
      if(values.recurrence==="custom_days"&&!selected.length)
        throw Error(l("Избери поне един ден.","Select at least one day."));
      const next={recurrence:values.recurrence,days:selected,time:values.time||null};
      const current=(await call({type:"backup/config/info"})).config;
      if(JSON.stringify(current.schedule)!==JSON.stringify(schedule))
        throw Object.assign(Error(),{code:"conflict"});
      await call({type:"backup/config/update",schedule:next,
        ...(!current.create_backup?.agent_ids?.length&&next.recurrence!=="never"?
          {create_backup:{agent_ids:[backupAgent]}}:{})});
      report(l("Графикът е записан.","Backup schedule saved."));
    });
  }
  async function restore(){
    const {backups}=await supervisor("/backups");
    const full=(backups||[]).filter(item=>{
      const locations=item.locations||[item.location??null];
      return item.type==="full" && /^[a-f0-9]{8}$/.test(item.slug) &&
        locations.some(location=>location===null||location===".local");
    });
    const title=l("Възстановяване от архив","Restore local backup");
    if(!full.length){
      showResult(title,l("Няма налични пълни архиви.","No full backups are available."));
      return;
    }
    editor(title,[
      pick("slug",l("Архив","Backup"),full.map(item=>[item.slug,[item.name,item.date,item.slug].filter(Boolean).join(" · ")]),full[0].slug),
      field("password",l("Ключ за архив (ако е необходим)","Backup key (if required)"),"","password",{autocomplete:"off"})
    ],async ({slug,password})=>{
      const selected=full.find(item=>item.slug===slug);
      if(!selected)return false;
      if(!confirm(l("Възстановяването ще замени текущите данни. Потвърди архив: ",
        "Restore will replace current data. Confirm backup: ")+(selected.name||slug)+" · "+slug))return false;
      const result=await supervisor("/backups/"+slug+"/restore/full","POST",{
        background:true,location:null,...(password?{password}:{})
      });
      if(!result?.job_id){
        report(l("Статусът на възстановяването е неизвестен. Провери системния журнал.",
          "Restore status is unknown. Check the system log."),true);
        return;
      }
      report(l("Възстановяването е заявено. Връзката може да прекъсне.",
        "Restore was requested. The connection may drop.")+" · "+result.job_id);
    },l("Възстанови","Restore"));
  }
  async function mfa(){
    const user=await call({type:"auth/current_user"});
    const modules=(user.mfa_modules||[]).filter(module=>module.id==="totp"||module.enabled);
    const title=l("Двуфакторна защита","Two-factor authentication");
    if(!modules.length){
      showResult(title,l("Няма налични методи за потвърждение.","No verification methods are available."));
      return;
    }
    editor(title,[pick("id",l("Метод","Method"),entries(modules),modules[0].id)],async ({id})=>{
      const module=modules.find(item=>item.id===id);
      if(!module)return false;
      if(module.enabled){
        if(!confirm(l("Изключи ","Disable ")+module.name+"?"))return false;
        await call({type:"auth/depose_mfa",mfa_module_id:id});
        await refresh();
        return;
      }
      const step=await call({type:"auth/setup_mfa",mfa_module_id:id});
      const key=step.description_placeholders?.code;
      if(step.type!=="form"||!step.flow_id||!key||step.data_schema?.length!==1||step.data_schema[0].name!=="code")
        throw Error(l("Методът за настройка не се поддържа.","This setup method is unsupported."));
      editor(title,[field("code",l("Добави този ключ в приложението си за кодове, после въведи текущия код. ",
        "Add this key to your authenticator app, then enter its current code. ")+key,"","text",
        {required:true,autocomplete:"one-time-code",pattern:"[0-9]{6}"})],async ({code})=>{
        const result=await call({type:"auth/setup_mfa",flow_id:step.flow_id,user_input:{code}});
        if(result.type!=="create_entry")throw Error(l("Кодът не е потвърден.","The code was not accepted."));
        await refresh();
      });
    },l("Продължи","Continue"));
  }
  async function pipelines(){
    const [config,conversation,states]=await Promise.all([
      call({type:"assist_pipeline/pipeline/list"}),call({type:"conversation/agent/list"}),call({type:"get_states"})
    ]);
    const title=l("Гласови асистенти","Voice pipelines");
    const none=["",l("Без доставчик","No provider")];
    const engines=(domain,current)=>{
      const installed=states.filter(item=>item.entity_id.startsWith(domain+"."))
        .map(item=>[item.entity_id,item.attributes?.friendly_name||item.entity_id]);
      if(current&&!installed.some(([id])=>id===current))installed.push([current,current]);
      return [none,...installed];
    };
    const choices=[["",l("Нов асистент","New pipeline")],...entries(config.pipelines)];
    editor(title,[pick("id",l("Асистент","Pipeline"),choices,config.preferred_pipeline||"")],({id})=>{
      const item=config.pipelines.find(pipeline=>pipeline.id===id)||{};
      const agents=entries(conversation.agents||[]);
      if(item.conversation_engine&&!agents.some(([key])=>key===item.conversation_engine))
        agents.push([item.conversation_engine,item.conversation_engine]);
      if(!agents.length)throw Error(l("Няма разговорни доставчици.","No conversation providers are available."));
      const current=item.language||currentLanguage();
      const specs=[
        field("name",l("Име","Name"),item.name,"text",{required:true}),
        field("language",l("Език на асистента","Pipeline language"),current,"text",{required:true}),
        pick("conversation_engine",l("Разговорен доставчик","Conversation provider"),agents,item.conversation_engine||agents[0][0]),
        field("conversation_language",l("Език на разговора","Conversation language"),item.conversation_language||current,"text",{required:true}),
        pick("stt_engine",l("Разпознаване на реч","Speech-to-text provider"),engines("stt",item.stt_engine),item.stt_engine||""),
        field("stt_language",l("Език за разпознаване","Speech recognition language"),item.stt_language),
        pick("tts_engine",l("Синтез на реч","Text-to-speech provider"),engines("tts",item.tts_engine),item.tts_engine||""),
        field("tts_language",l("Език за синтез","Speech synthesis language"),item.tts_language),
        field("tts_voice",l("Глас","Voice"),item.tts_voice),
        field("preferred",l("Предпочитан асистент","Preferred pipeline"),id===config.preferred_pipeline,"checkbox")
      ];
      editor(item.name||title,specs,async ({preferred,...values})=>{
        for(const key of ["stt_engine","tts_engine"])values[key] ||= null;
        values.stt_language=values.stt_engine?values.stt_language.trim():null;
        values.tts_language=values.tts_engine?values.tts_language.trim():null;
        values.tts_voice=values.tts_engine?values.tts_voice.trim()||null:null;
        if((values.stt_engine&&!values.stt_language)||(values.tts_engine&&!values.tts_language))
          throw Error(l("Въведи език за избрания доставчик.","Enter a language for the selected provider."));
        const wake_word_entity=item.wake_word_entity??item.wake_word_engine??null;
        const engineKey="wake_word_engine" in item?"wake_word_engine":"wake_word_entity";
        const operation=id?"update":"create";
        const result=await call({type:"assist_pipeline/pipeline/"+operation,...(id?{pipeline_id:id}:{}),...values,
          [engineKey]:wake_word_entity,wake_word_id:item.wake_word_id??null,
          ...(typeof item.prefer_local_intents==="boolean"?{prefer_local_intents:item.prefer_local_intents}:{})});
        if(preferred && (id||result?.id)){
          try{await call({type:"assist_pipeline/pipeline/set_preferred",pipeline_id:id||result.id});}
          catch {report(l("Асистентът е запазен. Предпочитаният асистент не е променен.",
            "Pipeline saved. The preferred pipeline was not changed."),true);}
        }
        await refresh();
      });
    },l("Редактирай","Edit"));
  }
  const roles=strings(["system-users","system-admin","system-read-only"]);
  function newAccount(){
    editor(l("Нов акаунт","New account"),[
      field("name",l("Име","Name"),"","text",{required:true,maxLength:80}),
      pick("group",l("Роля","Role"),roles,"system-users"),
      field("local_only",l("Само локален вход","Local sign-in only"),false,"checkbox")
    ],async ({name,group,local_only})=>{
      const displayName=name.trim();
      if(!displayName)throw Error(l("Въведи име.","Enter a name."));
      if(!confirm(l("Създай акаунт ","Create account ")+displayName+" · "+group+"?"))return false;
      const {user}=await call({type:"config/auth/create",name:displayName,group_ids:[group],local_only});
      if(!user?.id)throw Error(l("Статусът е неизвестен. Провери списъка с акаунти.","Status is unknown. Check the accounts list."));
      attachCredentials(user);
    },l("Създай","Create"));
  }
  function attachCredentials(user){
    editor(l("Настрой локален вход за ","Set up local sign-in for ")+user.name,[
      field("username",l("Потребителско име","Username"),"","text",{required:true,autocomplete:"off"}),
      field("password",l("Парола","Password"),"","password",{required:true,autocomplete:"new-password"})
    ],async ({username,password})=>{
      await call({type:"config/auth_provider/homeassistant/create",user_id:user.id,username:username.trim(),password});
      await refresh();
    });
  }
  async function accounts(){
    const [listed,viewer]=await Promise.all([call({type:"config/auth/list"}),call({type:"auth/current_user"})]);
    const users=listed.filter(u=>!u.system_generated);
    editor(l("Потребители","Users"),[
      pick("id",l("Акаунт","Account"),entries(users),users[0]?.id),
      pick("operation",l("Действие","Action"),[
        ["edit",l("Редактирай","Edit")],["credentials",l("Настрой локален вход","Set up local sign-in")],
        ["delete",l("Изтрий","Delete")]
      ],"edit")
    ],async ({id,operation})=>{
      const u=users.find(x=>x.id===id);if(!u)throw Error(l("Неизвестен акаунт.","Unknown account."));
      if(operation==="credentials"){
        if(u.is_owner)throw Error(l("Собственикът управлява паролата от профила си.","The owner manages their password from their profile."));
        attachCredentials(u);
        return;
      }
      if(operation==="delete"){
        if(u.is_owner||u.id===viewer.id)throw Error(l("Този акаунт е защитен.","This account is protected."));
        if(!confirm(l("Изтриване на акаунт и достъп: ","Delete account and access: ")+u.name+"?"))return false;
        await call({type:"config/auth/delete",user_id:u.id});
        await refresh();
        return;
      }
      const specs=[field("name",l("Име","Name"),u.name,"text",{required:true})];
      if(!u.is_owner)specs.push(field("is_active",l("Активен","Active"),u.is_active,"checkbox"),field("local_only",l("Само локален вход","Local sign-in only"),u.local_only,"checkbox"),
        pick("group",l("Роля","Role"),roles,u.group_ids[0]));
      editor(u.name,specs,async v=>{
        const changed={};
        for(const s of specs)if(v[s.key]!==s.value){if(s.key==="group")changed.group_ids=[v.group];else changed[s.key]=v[s.key];}
        if(Object.keys(changed).length&&confirm(l("Запази промените по акаунта?","Save account changes?")))await call({type:"config/auth/update",user_id:id,...changed});await refresh();
      });
    },l("Продължи","Continue"));
  }
  async function host(action){
    const operations={
      reboot:["/host/reboot","Рестарт на хоста","Restart the host"],
      shutdown:["/host/shutdown","Изключване на хоста","Shut down the host"],
      coreRestart:["/core/restart","Рестарт на Home Assistant Core","Restart Home Assistant Core"],
      coreUpdate:["/core/update","Обновяване на Home Assistant Core","Update Home Assistant Core"],
      supervisorUpdate:["/supervisor/update","Обновяване на Supervisor","Update Supervisor"]
    };
    const operation=operations[action];
    if(!operation||hostOperation)return;
    const [endpoint,bg,en]=operation;
    if(!confirm(l(bg,en)+"? "+l("Връзката може временно да прекъсне.","The connection may drop.")))return;
    hostOperation=true;
    report(l("Изпращане: ","Requesting: ")+l(bg,en));
    try{
      await supervisor(endpoint,"POST",{});
      report(l("Заявката е приета. ","Request accepted. ")+
        (action==="shutdown"?l("Включи хоста отново, за да се свържеш.","Power the host on again to reconnect."):
          l("Панелът ще се свърже отново при прекъсване.","The panel will reconnect if the connection drops.")));
    }finally{hostOperation=false;}
  }
  const actions={rooms,devices,localizedDevices,visibility,registry,assist,wallPanels,general,network,profile,password,issueToken,revokeToken,accounts,newAccount,restore,importBackup,backupSchedule,mfa,pipelines,
    check:async()=>{
      const s=await rest("/api/config/core/check_config","POST");
      showResult(l("Проверка на конфигурацията","Configuration check"),
        [s.result,s.errors,s.warnings].filter(Boolean).map(value=>typeof value==="string"?value:JSON.stringify(value,null,2)).join("\n"));
    }};
  return {closeAll,exportBackup,integrationSettings,run:(action,selectedId)=>actions[action]?actions[action](selectedId):host(action)};
}
