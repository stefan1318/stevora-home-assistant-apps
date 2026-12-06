/* STEVORA OS native root UI — real HA Core auth and permission-scoped system APIs.
 * This is a developer preview: no fake availability, no Supervisor token, no
 * controls for backlight entities and no silent high-impact system actions.
 */
"use strict";
(() => {
  const q = (s) => document.querySelector(s);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const langDefault = navigator.language?.startsWith("bg") ? "bg" : "en";
  const LS = {
    bg: {
      home:"Начало",rooms:"Помещения",devices:"Устройства",lighting:"Осветление",climate:"Климат",
      scenes:"Сцени",automations:"Автоматизации",integrations:"Интеграции",apps:"Приложения",
      system:"Система",backups:"Архиви",users:"Потребители",assist:"STEVORA Assist",
      login:"Вход в STEVORA OS",loginDesc:"Влез с акаунта за този дом.",
      loginButton:"Вход в STEVORA",noData:"Няма достъпни данни",unknown:"Недостъпно",reload:"Обнови",
      roomAll:"Всички помещения",total:"Общо",online:"Достъпни",unavailable:"Недостъпни",
      awaiting:"Очаква се Home Assistant Core да стартира",connecting:"Свързване към системата",
      connected:"Свързан",notAdmin:"Функцията изисква HA администраторски достъп.",
      noModules:"Няма инсталирани модули",installed:"Инсталирани",available:"Налични",
      error:"Грешка",tryAgain:"Опитай отново",turnOn:"Включи",turnOff:"Изключи",
      current:"Текуща",target:"Зададена",activate:"Активирай",trigger:"Изпълни",
      managed:"Управлява се от Home Assistant Core / Supervisor",start:"Старт",stop:"Стоп",
      restart:"Рестарт",update:"Обнови",install:"Инсталирай",remove:"Премахни",
      details:"Детайли",logs:"Логове",save:"Запази",confirm:"Потвърждение",
      backupCreate:"Създай пълен архив",backupRestore:"Възстанови",
      updateCaution:"Инсталирай подписани пакети за STEVORA от „Обновявания“.",
      systemReadOnly:"Системните данни са реални. Промените в мрежа, диск, OS и потребителски роли са заключени в тази версия.",
      noAudio:"Гласовото управление е достъпно само при реално конфигуриран pipeline. Тук Assist предлага текстов чат.",
      send:"Изпрати",prompt:"Команда или въпрос",automationNote:"Показват се действителните автоматизации. Изпълнението и редактирането зависят от HA права.",
      integrationsNote:"Реални HA config entries. Добавянето използва поддържания HA config-flow API.",
      badOptions:"Промяна на опции: невалиден JSON.",noPermission:"Нямаш необходимите права за това действие.",
      authError:"Неуспешна автентикация. Проверете връзката към Core.",
      dangerous:"Операцията може да промени или изтрие системни данни. Потвърди изрично.",
      noActions:"Няма разрешени действия",notSupported:"Тази операция не е внедрена или проверена.",
      stillStarting:"Home Assistant Core още стартира",search:"Търси…",
    },
    en: {
      home:"Home",rooms:"Rooms",devices:"Devices",lighting:"Lighting",climate:"Climate",
      scenes:"Scenes",automations:"Automations",integrations:"Integrations",apps:"Apps",
      system:"System",backups:"Backups",users:"Users",assist:"STEVORA Assist",
      login:"Sign in to STEVORA OS",loginDesc:"Use your account for this home.",
      loginButton:"Sign in to STEVORA",noData:"No accessible data",unknown:"Unavailable",reload:"Refresh",
      roomAll:"All rooms",total:"Total",online:"Available",unavailable:"Unavailable",
      awaiting:"Waiting for Home Assistant Core",connecting:"Connecting to the system",
      connected:"Connected",notAdmin:"Home Assistant admin rights required.",
      noModules:"No modules installed",installed:"Installed",available:"Available",
      error:"Error",tryAgain:"Retry",turnOn:"Turn on",turnOff:"Turn off",
      current:"Current",target:"Target",activate:"Activate",trigger:"Trigger",
      managed:"Managed by Home Assistant Core / Supervisor",start:"Start",stop:"Stop",
      restart:"Restart",update:"Update",install:"Install",remove:"Remove",
      details:"Details",logs:"Logs",save:"Save",confirm:"Confirm",
      backupCreate:"Create full backup",backupRestore:"Restore",
      updateCaution:"Install signed STEVORA packages in Update Center.",
      systemReadOnly:"These are real system values. Network, disk, OS and role changes remain locked in this preview.",
      noAudio:"Voice functions require a configured backend voice pipeline. This Assist panel supports text chat.",
      send:"Send",prompt:"Command or question",automationNote:"Real automations are listed. Execution and editing are subject to HA permissions.",
      integrationsNote:"Real HA config entries. Adding integrations uses the supported HA config-flow API.",
      badOptions:"Options must be valid JSON.",noPermission:"You do not have sufficient permissions.",
      authError:"Authentication failed. Check the connection to Core.",
      dangerous:"This operation can change or delete system data. Confirm explicitly.",
      noActions:"No permitted actions",notSupported:"This action has not been implemented or validated.",
      stillStarting:"Home Assistant Core is still booting",search:"Search…",
    }
  };
  let locale = ["bg","en"].includes(sessionStorage.getItem("stevora.lang")) ? sessionStorage.getItem("stevora.lang") : langDefault;
  const t = k => LS[locale][k] || k;
  const state = {
    view:"home",login:false,token:null,refresh:null,expires:0,
    ws:null,connected:false,authorized:false,admin:false,id:1,pending:new Map(),
    entities:[],areas:[],registry:[],deviceRegistry:[],configEntries:[],apps:[],
    store:[],appErrors:{},backups:[],system:{},userList:[],messages:[],installations:{},
    room:"",filter:"",busy:false,error:"",lastError:"",selectedApp:"",stevoraManifest:null,
    temperatureUnit:null,deviceCommands:new Set(),adaptiveCatalog:null,adaptiveStates:new Map(),adaptiveSubscription:null,
    memoryHealth:null,memoryData:null,readableAutomations:[],updateError:"",updateFetchedAt:null,backupError:"",backupJob:null,
  };
  const backlight = e => /back[ _-]?light|подсвет/i.test([e.entity_id,e.name,e.attributes?.friendly_name,e.original_name].join(" "));
  const isAllowed = e => !!e && !backlight(e) &&
    !["unavailable","unknown"].includes(e.state) &&
    !!state.stevoraManifest?.entities?.some(item=>item.entity_id===e.entity_id);
  const controllable = e => isAllowed(e) &&
    (state.stevoraManifest?.controllable_entities||[]).includes(e.entity_id);
  const validId = (id) => /^[a-z0-9_]+\.[a-z0-9_]+$/.test(id||"");
  const slug = s => /^[a-z0-9_]+$/.test(s||"");
  const count = () => state.entities.filter(e=>isAllowed(e)).length;
  const authKey="stevora.os.auth.v1";
  const safeJSON = (str)=>{try{return JSON.parse(str)}catch{return null}};
  const sleep = ms => new Promise(done=>setTimeout(done,ms));

  function notice(message,bad=false) {
    const el=q("#notice");el.hidden=!message;
    el.className=bad?"error":"success";el.textContent=String(message||"");
  }
  function formatError(error){return (error?.message || error?.code || String(error)).slice(0,300)}
  const uniqueID = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b=>b.toString(16).padStart(2,"0")).join("");
  let retryTimer, syncTimer, syncSerial=0, appsSerial=0, connectDelay=1000, stateSnapshot=null;
  function resetSession() {
    clearTimeout(retryTimer);clearTimeout(syncTimer);syncTimer=null;syncSerial++;stateSnapshot=null;state.voice?.end();
    management.closeAll(); for(const d of document.querySelectorAll("dialog[open]"))d.close();
    document.cookie="ingress_session=;Path=/api/hassio_ingress/;Max-Age=0;SameSite=Strict"+(location.protocol==="https:"?";Secure":"");
    try {sessionStorage.removeItem(authKey);sessionStorage.removeItem("stevora.oauth.state")}catch{}
    state.token=null;state.refresh=null;state.expires=0;state.connected=false;
    if(state.ws){try{state.ws.close()}catch{}}
    state.ws=null;
    for(const pending of state.pending.values())pending.reject(new Error("Session ended"));
    state.pending.clear();
    state.people=[];state.presenceError=false;mapVisible=false;state.agent=null;state.entities=[];state.areas=[];state.registry=[];state.deviceRegistry=[];state.stevoraManifest=null;
    state.readableAutomations=[];state.updateInfo=null;state.updateError="";state.updateFetchedAt=null;state.backupError="";state.backupJob=null;state.configEntries=[];state.integrationFlows=[];state.apps=[];state.store=[];state.appErrors={};state.backups=[];state.system={};
    state.adaptiveCatalog=null;state.adaptiveStates.clear();state.adaptiveSubscription=null;
    state.memoryHealth=null;state.memoryData=null;
    if(state.view==="memory")state.view="home";
    hubActivity=null;state.currentUser=null;state.pipeline=null;state.messages=[];state.userList=[];state.admin=false;state.authorized=false;
  }
  function saveAuth(record) {
    const expiry=Date.now()+Math.max(30,Number(record.expires_in||1800)-40)*1000;
    state.token=record.access_token;state.refresh=record.refresh_token||state.refresh;
    state.expires=expiry;
    sessionStorage.setItem(authKey,JSON.stringify({access:state.token,refresh:state.refresh,expiry}));
  }
  async function exchange(data) {
    const form=new URLSearchParams(data);
    const response=await fetch("/auth/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:form.toString(),cache:"no-store"});
    if(!response.ok)throw new Error("OAuth token exchange failed ("+response.status+")");
    const body=await response.json();
    if(!body.access_token)throw new Error("Missing OAuth access token");
    saveAuth(body);
  }
  async function initAuth() {
    const params=new URLSearchParams(location.search);
    if(params.has("code")) {
      const stateParam=sessionStorage.getItem("stevora.oauth.state");
      if(!stateParam || params.get("state")!==stateParam)throw new Error("Invalid OAuth state");
      await exchange({grant_type:"authorization_code",code:params.get("code"),client_id:location.origin+"/"});
      sessionStorage.removeItem("stevora.oauth.state");
      history.replaceState({},"",location.pathname);
    } else if(params.has("error")){
      history.replaceState({},"",location.pathname);
      throw new Error("OAuth denied: "+params.get("error"));
    } else {
      const auth=safeJSON(sessionStorage.getItem(authKey)||"");
      if(auth && typeof auth==="object"){
        state.token=auth.access;state.refresh=auth.refresh;state.expires=auth.expiry;
      }
    }
    if(state.refresh && (!state.token || Date.now()>state.expires)){
      await exchange({grant_type:"refresh_token",refresh_token:state.refresh,client_id:location.origin+"/"});
    }
    if(!state.token)showLogin();
    else await connect();
  }
  let loginMessage = "";
  const setup = createStevoraSetup({
    screen:q("#screen"), language:()=>locale, call,
    authenticated:()=>state.connected && Boolean(state.token),
    post:(step,data)=>coreREST("/api/onboarding/"+step,"POST",data),
    authorize:async code=>{
      await exchange({grant_type:"authorization_code",code,client_id:location.origin+"/"});
      // The established session resumes at Core's first unfinished step.
      await connect();
    },
    enter:async ()=>{
      if (state.connected) {
        document.body.classList.remove("setup-mode");
        state.login=false;
        await loadData();
        return;
      }
      q("#screen").innerHTML='<section class="setup-card"><img alt="STEVORA" src="/stevora-login.png" width="64" height="64"><h1>'+esc(t("login"))+'</h1><p>'+esc(t("loginDesc"))+'</p><button class="primary" id="begin-auth">'+esc(t("loginButton"))+'</button></section>';
      if(loginMessage)notice(loginMessage,true);
      q("#connection-label").textContent=t("login");
    }
  });
  function showLogin(message=""){
    resetSession();state.login=true;loginMessage=message;
    nav();
    q("#connection-label").textContent=t("awaiting");
    void setup.run();
  }
  async function refreshIfNeeded(){
    if(!state.refresh)return;
    if(Date.now() > state.expires-60000)await exchange({grant_type:"refresh_token",refresh_token:state.refresh,client_id:location.origin+"/"});
  }
  async function connect() {
    await refreshIfNeeded();
    if(!state.token)return showLogin();
    const proto=location.protocol==="https:"?"wss:":"ws:";
    const ws=new WebSocket(proto+"//"+location.host+"/api/websocket");
    state.ws=ws;state.connected=false;state.authorized=false;
    ws.addEventListener("message",async event=>{
      if(ws!==state.ws)return;
      let msg=safeJSON(event.data);
      if(!msg)return;
      if(msg.type==="auth_required"){ws.send(JSON.stringify({type:"auth",access_token:state.token}));return}
      if(msg.type==="auth_invalid"){showLogin(t("authError"));return}
      if(msg.type==="auth_ok"){
        loginMessage="";notice("");connectDelay=1000;
        state.connected=true;state.login=false;
        q("#conn-indicator").textContent="ONLINE";
        q("#conn-indicator").className="status online";
        q("#connection-label").textContent=tr("Свързано с дома","Connected to home");
        await Promise.all([
          tryCall({type:"subscribe_events",event_type:"state_changed"},null),
          tryCall({type:"stevora/os/v1/manifest/subscribe"},null),
          subscribeAdaptive(ws),
        ]);
        const saved=await tryCall({type:"stevora/os/v1/profile/get"},null);
        if(ws!==state.ws)return;
        if(["en","bg"].includes(saved?.language))locale=saved.language;
        await setup.run();
        return;
      }
      if(msg.type==="result"){
        const task=state.pending.get(msg.id);
        if(task){clearTimeout(task.timer);state.pending.delete(msg.id);msg.success?task.resolve(msg.result):task.reject(msg.error||new Error("HA WS command failed"))}
        return;
      }
      if(msg.type==="event" && (msg.event?.manifest_changed ||
          (msg.id===state.adaptiveSubscription && msg.event?.revision))){
        scheduleSync();return;
      }
      if(msg.type==="event" && state.voice?.id===msg.id){state.voice.event(msg.event);return;}
      if(msg.type==="event" && msg.event?.event_type==="state_changed"){
        const e=msg.event.data?.new_state;
        const entityId=msg.event.data?.entity_id;
        if(entityId&&stateSnapshot?.socket===ws)stateSnapshot.changes.set(entityId,e);
        updateAdaptiveReading(entityId,e);
        if(entityId?.startsWith("automation.")){
          state.readableAutomations=state.readableAutomations.filter(item=>item.entity_id!==entityId);
          if(e)state.readableAutomations.push(e);
          if(state.view==="automations")renderContent();
        }
        if(state.view==="people" && /^(person|device_tracker)\./.test(msg.event.data?.entity_id||""))refreshPeople();
        if(!e && msg.event.data?.entity_id){
          state.entities=state.entities.filter(item=>item.entity_id!==msg.event.data.entity_id);
          document.dispatchEvent(new Event("stevora-device-update"));
        }
        if(e?.entity_id && state.stevoraManifest?.entities?.some(item=>item.entity_id===e.entity_id)){
          const i=state.entities.findIndex(v=>v.entity_id===e.entity_id);
          if(i>=0)state.entities[i]=e;else state.entities.push(e);
          document.dispatchEvent(new Event("stevora-device-update"));
          if(!adaptiveView() && ["home","rooms","devices","lighting","climate","scenes","automations"].includes(state.view))renderContent();
        }else if(e&&state.adaptiveStates.has(entityId)){
          document.dispatchEvent(new Event("stevora-device-update"));
        }
      }
    });
    ws.addEventListener("close",()=>{if(ws!==state.ws)return;state.connected=false;state.voice?.end();
      state.memoryHealth=null;state.memoryData=null;
      if(state.view==="memory"){state.view="home";renderContent();}
      else q('#navigation [data-view="memory"]')?.remove();
      document.dispatchEvent(new Event("stevora-device-update"));
      q("#conn-indicator").textContent="OFFLINE";q("#conn-indicator").className="status";rejectPending();if(document.body.classList.contains("setup-mode"))notice(t("stillStarting")+" · "+t("reload"),true);if(state.view==="apps")renderContent();scheduleReconnect(ws);});
  }
  function scheduleReconnect(ws){
    if(!state.token||state.ws!==ws)return;
    clearTimeout(retryTimer);
    retryTimer=setTimeout(()=>{if(state.ws===ws&&state.token)connect().catch(e=>{notice(formatError(e),true);scheduleReconnect(state.ws);});},connectDelay);
    connectDelay=Math.min(connectDelay*2,30000);
  }
  async function subscribeAdaptive(ws) {
    const id=state.id;
    const result=await tryCall({type:"stevora/os/v2/experience/subscribe",supported_schema_versions:[2],language:locale},null);
    if(ws===state.ws)state.adaptiveSubscription=result?.revision ? id : null;
  }
  function scheduleSync(){
    if(!state.connected||state.login||document.body.classList.contains("setup-mode")||syncTimer)return;
    syncTimer=setTimeout(()=>{syncTimer=null;void loadData();},150);
  }
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)scheduleSync();});
  function deviceProfile(id){
    return state.stevoraManifest?.entities?.find(x=>x.entity_id===id);
  }
  function latestEntity(id){
    return state.entities.find(x=>x.entity_id===id);
  }
  async function deviceDetails(id){
    const item=state.adaptiveCatalog?.capabilities.find(row=>row.entity_id===id);
    if(item){openPhysicalDevice(item.device_id);return;}
    const profile=deviceProfile(id);
    const entity=()=>latestEntity(id);
    const allowed=()=>Boolean(deviceProfile(id) && state.connected && deviceProfile(id)?.layout!=="info" && controllable(entity()));
    const current=entity();
    if(!current)return;
    const area=entityArea(current);
    const name=[info(current),area && areaName(area)].filter(Boolean).join(" · ");
    openStevoraDevice({id,entity,profile:()=>deviceProfile(id)||{},canControl:allowed,call,tr,name,
      temperatureUnit:state.temperatureUnit});
  }
  function physicalDeviceName(id){
    const device=state.deviceRegistry.find(row=>"device:"+row.id===id);
    return device?.name_by_user||device?.name||
      state.adaptiveCatalog?.devices?.find(row=>row.id===id)?.name||"";
  }
  function openPhysicalDevice(id){
    const socket=state.ws;
    const lookup=()=>state.adaptiveCatalog?.capabilities.filter(row=>row.device_id===id)||[];
    const rows=lookup();
    if(!state.connected||!rows.length)return;
    const preferred=rows.find(row=>!isTechnicalCapability(row)&&row.actions?.length)||
      rows.find(row=>!isTechnicalCapability(row))||rows[0];
    const members=rows.map(row=>{
      const target=row.entity_id;
      const current=()=>lookup().find(candidate=>candidate.entity_id===target);
      const entity=()=>{
        const active=current();
        return active?(state.adaptiveStates.get(target)||
          {entity_id:target,state:active.availability==="available"?"unknown":active.availability,
            attributes:{unit_of_measurement:active.unit}}):null;
      };
      return {
        name:[row.names?.[locale]||info(entity()),
          row.area_id&&row.area_id!==preferred.area_id?areaName(row.area_id):""].filter(Boolean).join(" · "),
        entity, technical:row.advanced_child!=="backlight"&&isTechnicalCapability(row),
        panel:()=>experienceControlPanel(current,entity,socket),
      };
    });
    const name=physicalDeviceName(id)||preferred.names?.[locale]||preferred.entity_id;
    const active=()=>state.connected&&state.ws===socket&&lookup().length>0;
    const settings=state.admin?async(action,entityId)=>{
      if(!active()||!state.admin||!lookup().some(row=>row.entity_id===entityId))return;
      try{await management.run(action,entityId);}catch(error){notice(formatError(error),true);}
    }:null;
    if(members.length===1 && !members[0].technical){
      openStevoraDevice({name,id:preferred.entity_id,tr,panel:members[0].panel,active,settings});
    }else{
      openStevoraPhysicalDevice({name,members,tr,active,settings});
    }
  }
  function experienceControlPanel(current,entity,socket){
    const content=document.createElement("div"),status=document.createElement("p"),form=document.createElement("div");
    const error=document.createElement("p"),readings=document.createElement("dl");
    error.setAttribute("role","status");
    const isClimate=current()?.entity_id?.startsWith("climate.");
    function climateAction(key){
      const action=state.connected&&state.ws===socket&&!current()?.read_only&&current()?.actions?.find(candidate=>candidate.id===key);
      if(!action||Object.keys(action.parameters||{}).length!==1)return null;
      const spec=action.parameters[key];
      if(key==="temperature")return spec?.type==="number"&&[spec.min,spec.max].every(Number.isFinite)&&spec.max>spec.min&&
        Number.isFinite(entity()?.attributes?.temperature)?action:null;
      return ["hvac_mode","fan_mode","swing_mode","preset_mode"].includes(key)&&spec?.type==="enum"&&spec.options?.length?action:null;
    }
    const climate=isClimate?climatePanel({entity,tr,error,temperatureUnit:state.temperatureUnit,
      allowed:key=>Boolean(climateAction(key)),schema:key=>climateAction(key)?.parameters[key],
      apply:async (key,_service,values)=>{
        const active=current(),operation=climateAction(key),id=active?.entity_id;
        if(!operation||state.deviceCommands.has(id))return;
        if(operation.confirmation_required&&!confirm([operation.labels?.[locale]||key,...Object.values(values)].join(" · ")+"?"))return;
        state.deviceCommands.add(id);
        try{if(!await submitExperienceAction(active,operation,values,operation.confirmation_required))throw new Error(tr("Командата е отказана","Command rejected"));
          await loadData();
        }finally{state.deviceCommands.delete(id);}
      },
    }):null;
    if(climate){
      content.append(climate.panel);
      climate.panel.append(form,error);
    }else content.append(status,readings,form,error);
    let renderedActions=null;
    function refresh(){
      const item=current(),snapshot=entity();
      content.hidden=!item||!snapshot;
      if(content.hidden)return;
      climate?.render();
      if(!climate){
        status.textContent=StevoraAdaptive.reading(item,snapshot,"state",locale,value=>consumerState(value,tr));
        readings.replaceChildren();
        for(const key of item.measurements||[]){
          if(key==="state")continue;
          const value=snapshot.attributes?.[key];
          if(!["number","string","boolean"].includes(typeof value))continue;
          const label=document.createElement("dt"),reading=document.createElement("dd");
          label.textContent=StevoraAdaptive.label(key,locale);
          reading.textContent=key==="volume_level"&&typeof value==="number"?Math.round(value*100)+"%":
            StevoraAdaptive.reading(item,snapshot,key,locale,raw=>consumerState(raw,tr));
          readings.append(label,reading);
        }
      }
      const actions=state.connected&&state.ws===socket&&!item.read_only?item.actions:[];
      const on=powerState(item.entity_id,snapshot);
      const power=on===null?null:actions?.find(action=>action.id===(on?"turn_off":"turn_on")&&
        !Object.keys(action.parameters||{}).length);
      const signature=JSON.stringify([actions||[],power?on:null,climate?Boolean(climateAction("temperature")):null]);
      if(renderedActions===signature)return;
      renderedActions=signature;
      form.replaceChildren();
      for(const action of actions||[]){
        if(climate&&climateAction(action.id))continue;
        if(power&&action!==power&&["turn_on","turn_off","toggle"].includes(action.id)&&
          !Object.keys(action.parameters||{}).length)continue;
        const fields=Object.entries(action.parameters||{});
        if(fields.some(([,spec])=>!["enum","number","integer","rgb","boolean","secret"].includes(spec.type)))continue;
        const row=document.createElement("form"),button=document.createElement("button");
        button.textContent=action.labels?.[locale]||action.id;
        const inputs=fields.map(([key,spec])=>{
          const label=document.createElement("label");
          label.textContent=fields.length===1?button.textContent:StevoraAdaptive.label(key,locale);
          const input=document.createElement(spec.type==="enum"?"select":"input");
          const attrs=snapshot.attributes||{};
          if(spec.type==="enum"){
            for(const value of spec.options||[])input.add(new Option(consumerState(value,tr),value));
            const initial=key==="hvac_mode"||item.semantic_type==="select"||item.semantic_type==="input_select"
              ?snapshot.state:attrs[key];
            if(spec.options.includes(initial))input.value=initial;
          }else if(spec.type==="boolean"){
            input.type="checkbox";
            input.checked=snapshot.attributes?.[key]===true;
          }else if(spec.type==="secret"){
            label.textContent=tr("Код на алармата","Alarm code");
            input.type="password";
            input.autocomplete="off";
            if(spec.digits_only){input.inputMode="numeric";input.pattern="[0-9]+";}
          }else if(spec.type==="rgb"){
            input.type="color";
            const rgb=snapshot.attributes?.rgb_color;
            if(Array.isArray(rgb)&&rgb.length===3)input.value="#"+rgb.map(value=>value.toString(16).padStart(2,"0")).join("");
          }else{
            input.type="number";
            const scale=key==="volume_level"?100:1;
            if(scale===100)label.textContent+=" (%)";
            input.min=String(spec.min*scale);input.max=String(spec.max*scale);
            input.step=String(scale===100?1:spec.step||"any");
            const reading=key==="brightness_pct"&&Number.isFinite(attrs.brightness)?Math.round(attrs.brightness*100/255)
              :key==="position"?attrs.current_position:key==="tilt_position"?attrs.current_tilt_position:attrs[key];
            if(Number.isFinite(reading) && reading>=spec.min && reading<=spec.max)
              input.value=String(scale===100?Math.round(reading*scale):reading);
          }
          input.required=spec.type!=="boolean";label.append(input);row.append(label);
          return {key,spec,input};
        });
        if(action===power){
          button.className="power-switch";
          button.setAttribute("role","switch");
          button.setAttribute("aria-checked",String(on));
          button.setAttribute("aria-label",button.textContent);
          button.innerHTML=powerSwitchMarkup(on);
        }
        row.append(button);form.append(row);
        row.addEventListener("submit",async event=>{
          event.preventDefault();
          const active=current(),operation=active?.actions?.find(candidate=>candidate.id===action.id);
          if(!state.connected||state.ws!==socket||active?.read_only||!operation||
            state.deviceCommands.has(active.entity_id))return;
          const values=inputs.map(({key,spec,input})=>{
            if(["enum","secret"].includes(spec.type))return input.value;
            if(spec.type==="boolean")return input.checked;
            if(spec.type==="rgb")return [1,3,5].map(offset=>parseInt(input.value.slice(offset,offset+2),16));
            return input.valueAsNumber/(key==="volume_level"?100:1);
          });
          const label=active.names?.[locale]||active.entity_id;
          const preview=inputs.flatMap(({spec,input},index)=>spec.type==="secret"?[]:
            [spec.type==="boolean"?values[index]:input.value]);
          if(operation.confirmation_required&&!confirm([operation.labels?.[locale]||operation.id,label,...preview].join(" · ")+"?"))return;
          const parameters=Object.fromEntries(inputs.map(({key,spec,input},index)=>{
            if(spec.type==="secret")input.value="";
            return [key,values[index]];
          }));
          const id=active.entity_id;
          state.deviceCommands.add(id);button.disabled=true;
          error.textContent=tr("Изчакване на Hub…","Waiting for Hub…");
          try{
            if(await submitExperienceAction(active,operation,parameters)){
              error.textContent=tr("Hub прие командата. Изчаква се актуално състояние.","Hub accepted the command. Waiting for fresh state.");
              await loadData();
            }
          }catch(err){error.textContent=formatError(err);}
          finally{state.deviceCommands.delete(id);button.disabled=false;}
        });
      }
    }
    refresh();
    return {content,refresh,settingsSlot:climate?.toolbar};
  }
  function managementButton(key,bg,en){
    return '<button data-management="'+key+'">'+esc(tr(bg,en))+'</button>';
  }
  function rejectPending() {
    for(const task of state.pending.values()){clearTimeout(task.timer);task.reject(new Error("Connection closed"))}
    state.pending.clear();
  }
  function call(payload,timeout=20000) {
    if(state.ws?.readyState!==WebSocket.OPEN || !state.connected)return Promise.reject(new Error("Core WebSocket disconnected"));
    const id=state.id++;
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{state.pending.delete(id);reject(new Error("HA WS timeout"))},timeout);
      state.pending.set(id,{resolve,reject,timer});
      state.ws.send(JSON.stringify({id,...payload}));
    });
  }
  async function tryCall(payload,def) {try{return await call(payload)}catch{return def}}
  async function coreREST(path,method="GET",body=null){
    const multipart=body instanceof FormData;
    if(!state.token || !path.startsWith("/api/"))throw new Error("Core auth required");
    const response=await fetch(path,{
      method,headers:{
        "Authorization":"Bearer "+state.token,
        ...(path.startsWith("/api/config/config_entries/")?{"HA-Frontend-Base":location.origin}:{}),
        ...(body!==null&&!multipart?{"Content-Type":"application/json"}:{})
      },
      body:multipart?body:body!==null?JSON.stringify(body):undefined,
      cache:"no-store",
    });
    if(!response.ok)throw new Error("Core "+method+" "+path+" failed ("+response.status+")");
    const kind=response.headers.get("content-type")||"";
    return kind.includes("json")?response.json():response.text();
  }
  async function supervisor(endpoint,method="GET",data) {
    if(!state.admin)throw new Error(t("notAdmin"));
    if(!/^\/[a-z0-9_./-]+$/.test(endpoint)||endpoint.includes(".."))throw new Error("Invalid endpoint");
    const response=await call({type:"supervisor/api",endpoint,method:method.toLowerCase(),...(data?{data}:{})},120000);
    if(response?.result==="error")throw new Error(response.message||"Supervisor error");
    return response?.result==="ok"?response.data:response;
  }
  async function loadData() {
    const socket=state.ws,request=++syncSerial;
    const pendingSnapshot={socket,changes:new Map()};
    try {
      // Get_states is projected by Core to the current user's permissions.
      const [entities,areas,registry,devices,adaptive,coreConfig]=await Promise.all([
        call({type:"get_states"}).then(snapshot=>{
          if(socket===state.ws&&request===syncSerial)stateSnapshot=pendingSnapshot;
          return snapshot;
        }),
        tryCall({type:"config/area_registry/list"},[]),
        tryCall({type:"config/entity_registry/list"},[]),
        tryCall({type:"config/device_registry/list"},[]),
        tryCall({type:"stevora/os/v2/experience",supported_schema_versions:[2],language:locale},null),
        tryCall({type:"get_config"},null),
      ]);
      const people=await tryCall({type:"stevora/os/v1/people"},[]);
      const assistants=await tryCall({type:"conversation/agent/list"}, {agents:[]});
      const agents=assistants.agents || [];
      const preferred=await tryCall({type:"stevora/assistants/resolve"}, {});
      const pipelines=await tryCall({type:"assist_pipeline/pipeline/list"}, {});
      const pipeline=pipelines.pipelines?.find(item=>item.id===(preferred.pipeline_id || pipelines.preferred_pipeline));
      const agent=agents.find(agent=>agent.id===pipeline?.conversation_engine)?.id ||
        (!preferred.pipeline_id && agents.find(agent=>agent.id==="conversation.home_assistant")?.id) || null;
      const manifest=await tryCall({type:"stevora/os/v2/manifest",supported_schema_versions:[2],language:locale},null);
      if(socket!==state.ws||request!==syncSerial)return;
      const currentEntities=StevoraAdaptive.mergeStateSnapshot(entities,pendingSnapshot.changes);
      if(stateSnapshot===pendingSnapshot)stateSnapshot=null;
      state.agent=agent||pipeline?.conversation_engine;state.pipeline=pipeline;state.people=Array.isArray(people)?people:[];
      state.stevoraManifest=manifest?.schema_version==="2.0" && manifest.installation_id &&
        Array.isArray(manifest.entities)?manifest:null;
      state.temperatureUnit=coreConfig?.unit_system?.temperature;
      state.adaptiveCatalog=state.stevoraManifest && adaptive?.schema_version===2 &&
        StevoraAdaptive.valid(adaptive,state.stevoraManifest.installation_id)?adaptive:null;
      const ids=new Set((state.adaptiveCatalog?.capabilities||[]).map(item=>item.entity_id));
      state.adaptiveStates=new Map(currentEntities
        .filter(entity=>ids.has(entity.entity_id)).map(entity=>[entity.entity_id,entity]));
      const activeCategory=state.view.startsWith("system:")?state.view.slice(7):
        ["lighting","climate"].includes(state.view) && state.adaptiveCatalog ? state.view : null;
      if(activeCategory && !StevoraAdaptive.categories(state.adaptiveCatalog).has(activeCategory))state.view="devices";
      const readable=new Set((state.stevoraManifest?.entities||[]).map(e=>e.entity_id));
      state.entities=currentEntities
        .filter(e=>readable.has(e.entity_id)&&!backlight(e));
      state.readableAutomations=currentEntities
        .filter(entity=>entity.entity_id.startsWith("automation."));
      state.areas=Array.isArray(areas)?areas:[];
      state.registry=Array.isArray(registry)?registry:[];
      state.deviceRegistry=Array.isArray(devices)?devices:[];
      state.connected=true;
      // HA enforces admin server-side on this command. Never infer from a UI role.
      const user=await tryCall({type:"auth/current_user"},null);
      if(socket!==state.ws||request!==syncSerial)return;
      state.admin=user?.is_admin===true;state.currentUser=user;
      const memoryHealth=state.admin ? await tryCall({type:"stevora_memory/health"},null) : null;
      if(socket!==state.ws||request!==syncSerial)return;
      state.memoryHealth=memoryHealth?.bridge==="ready"&&memoryHealth.api_version===1?memoryHealth:null;
      if(!state.memoryHealth){
        state.memoryData=null;
        if(state.view==="memory")state.view="home";
      }
      const locationView=requestedView();
      if(location.hash.startsWith("#view=")&&viewAvailable(locationView))state.view=locationView;
      if(state.admin)await loadAdmin(state.view);
      await recoverHubActivity(state.stevoraManifest?.installation_id,user?.id,socket,request);
      if(socket!==state.ws||request!==syncSerial)return;
      renderContent();
      document.dispatchEvent(new Event("stevora-device-update"));
    } catch(err){if(socket===state.ws&&request===syncSerial){notice(formatError(err),true);renderContent()}}
    finally{if(stateSnapshot===pendingSnapshot)stateSnapshot=null;}
  }
  async function loadAdmin(view) {
    if(!state.admin)return;
    if(view==="memory"&&state.memoryHealth)await loadMemory();
    if(view==="integrations"){
      state.configEntries=await tryCall({type:"config_entries/get"},[]);
      state.integrationFlows=await tryCall({type:"config_entries/flow/progress"},[]);
      state.handlers=await coreREST("/api/config/config_entries/flow_handlers?type=integration").catch(()=>[]);
    }
    if(view==="apps"){
      const socket=state.ws, request=++appsSerial;
      await Promise.all([["apps","/addons"],["store","/store"]].map(async ([key,endpoint])=>{
        try {
          const result=await supervisor(endpoint);
          if(!Array.isArray(result?.addons))throw new Error("Invalid add-on list");
          if(socket!==state.ws||request!==appsSerial||!state.admin)return;
          state[key]=result.addons;
          state.appErrors[key]=false;
        } catch {
          if(socket!==state.ws||request!==appsSerial||!state.admin)return;
          state.appErrors[key]=true;
        }
        if(state.view==="apps")renderContent();
      }));
    }
    if(view==="updates")await readUpdateStatus();
    if(view==="system" || view==="updates"){
      const names=["/supervisor/info","/os/info","/host/info","/core/info","/network/info","/jobs/info"];
      const results=await Promise.all(names.map(n=>supervisor(n).catch(e=>({error:formatError(e)}))));
      state.system=Object.fromEntries(names.map((n,i)=>[n,results[i]]));
    }
    if(view==="backups"){
      state.backupError="";
      try{state.backups=(await supervisor("/backups")).backups||[];}
      catch(error){state.backupError=formatError(error);}
    }
    if(view==="users")state.userList=await tryCall({type:"config/auth/list"},[]);
  }
  function nativeRooms(){
    return state.adaptiveCatalog?.rooms||state.stevoraManifest?.rooms||state.areas;
  }
  const roomId=room=>room.area_id||room.id;
  const localizedRoom=room=>room.translations?.[locale]||room.name;
  const areaName=id=>nativeRooms().find(room=>roomId(room)===id)?.translations?.[locale] ||
    nativeRooms().find(room=>roomId(room)===id)?.name ||
    state.areas.find(a=>a.area_id===id)?.name||id||t("roomAll");
  function entityArea(e){
    const r=state.registry.find(x=>x.entity_id===e.entity_id);
    let areaId=deviceProfile(e.entity_id)?.area_id||r?.area_id;
    if(!areaId && r?.device_id)areaId=state.deviceRegistry.find(d=>d.id===r.device_id)?.area_id;
    return areaId||"";
  }
  function visibleEntities(domain){
    return state.entities.filter(e=>(!domain||domain==="all"||e.entity_id.startsWith(domain+"."))&&isAllowed(e)&&(!state.room||entityArea(e)===state.room));
  }
  function memoryQueue(before){
    return call({type:"stevora_memory/proposals",limit:30,
      ...(state.memoryHealth.proposal_pagination?{pending_only:true,...(before?{before}:{})}:{})});
  }

  async function loadMemory(){
    const socket=state.ws, health=state.memoryHealth;
    const read=filename=>tryCall({type:"stevora_memory/read",filename},null);
    const [knowledge,sync,queue]=await Promise.all([
      read("knowledge_base.md"),read("memory_status.json"),
      state.memoryData?null:memoryQueue().catch(()=>null),
    ]);
    if(socket!==state.ws||health!==state.memoryHealth||!state.admin||!state.connected)return;
    if(state.memoryData){
      state.memoryData.knowledge=knowledge;
      state.memoryData.sync=sync;
      return;
    }
    state.memoryData={knowledge,sync,queue,selected:new Set(),query:"",results:null,busy:false,message:"",failed:[]};
  }

  function memoryReviewActive(data){
    return state.admin && state.connected && state.memoryData===data;
  }

  async function memoryAction(action,id){
    const data=state.memoryData;
    if(!data||!memoryReviewActive(data)||data.busy)return;
    const queue=data.queue?.proposals||[];
    const pending=queue.filter(item=>item.status==="pending_review"&&item.revision);
    if(action==="select"){
      const all=pending.every(item=>data.selected.has(item.id));
      for(const item of pending)all?data.selected.delete(item.id):data.selected.add(item.id);
      renderContent();
      return;
    }
    const approvals=action==="approve"?pending.filter(item=>id?item.id===id:data.selected.has(item.id)):[];
    if(action==="approve"&&(!approvals.length||!confirm(tr(
      "Одобряване на "+approvals.length+" предложения и запис в паметта?",
      "Approve "+approvals.length+" selected proposals and save them to memory?"
    ))))return;
    data.busy=true;
    renderContent();
    try{
      if(action==="refresh"){
        data.queue=await memoryQueue();
        data.selected.clear();
      }
      if(action==="more"){
        const page=await memoryQueue(data.queue.next_cursor);
        const known=new Set(queue.map(item=>item.id));
        data.queue={...page,proposals:queue.concat(page.proposals.filter(item=>!known.has(item.id)))};
      }
      if(action==="approve"){
        let approved=0;
        data.failed=[];
        for(const item of approvals){
          if(!memoryReviewActive(data))break;
          try {
            const result=await call({type:"stevora_memory/decide",proposal_id:item.id,
              revision:item.revision,action:"approve"});
            if(result?.status!=="approved")throw new Error(tr("Непотвърден резултат","Approval was not confirmed"));
            data.selected.delete(item.id);
            data.queue.proposals=data.queue.proposals.filter(candidate=>candidate.id!==item.id);
            approved++;
          } catch(error){
            data.failed.push((item.title||item.id)+": "+formatError(error));
          }
        }
        data.message=tr("Одобрени: ","Approved: ")+approved+" · "+tr("Неуспешни: ","Failed: ")+data.failed.length;
        if(data.query&&memoryReviewActive(data))await updateMemorySearch(data);
      }
    } catch(error){
      data.message=formatError(error);
    } finally{
      data.busy=false;
      if(memoryReviewActive(data)&&state.view==="memory")renderContent();
    }
  }

  async function updateMemorySearch(data){
    try{
      const response=await call({type:"stevora_memory/search",query:data.query});
      data.results=response.results;
      data.searchError="";
    } catch(error){
      data.results=null;
      data.searchError=formatError(error);
    }
  }

  async function searchMemory(form){
    const data=state.memoryData;
    if(!data||!memoryReviewActive(data)||data.busy)return;
    const query=form.elements.query.value.trim();
    if(!query)return;
    data.query=query;
    data.busy=true;
    renderContent();
    try{await updateMemorySearch(data)}
    finally{
      data.busy=false;
      if(memoryReviewActive(data)&&state.view==="memory"){
        renderContent();
        q('[data-form="memory-search"] input')?.focus();
      }
    }
  }

  function memoryView(){
    if(!state.admin||!state.memoryHealth)return "";
    const title=hdr(tr("Памет и синхронизация","Memory & Sync"));
    if(!state.memoryHealth.storage_available)return title+
      empty(tr("Хранилището за памет е недостъпно.","Memory storage is unavailable."));
    const data=state.memoryData;
    if(!data)return title+empty(t("connecting"));
    const disabled=data.busy?" disabled":"";
    const proposals=(data.queue?.proposals||[]).filter(item=>item.status==="pending_review");
    const selectable=proposals.filter(item=>item.revision);
    const all=selectable.length>0&&selectable.every(item=>data.selected.has(item.id));
    const search='<section class="panel"><h2>'+esc(tr("Търсене в паметта","Search memory"))+'</h2>'+
      '<form class="memory-actions" data-form="memory-search" role="search"><label>'+esc(tr("Дума или фраза","Word or phrase"))+
      ' <input name="query" type="search" required maxlength="200" value="'+esc(data.query)+'"></label><button'+disabled+'>'+
      esc(tr("Търси","Search"))+'</button></form><div aria-live="polite">'+
      (data.searchError?empty(data.searchError):Array.isArray(data.results)?
        (data.results.length?'<ol>'+data.results.map(hit=>'<li><small>'+esc(hit.file)+' · '+esc(hit.line)+
          '</small><p>'+esc(hit.text)+'</p></li>').join("")+'</ol>':
          empty(tr("Няма съвпадения в паметта.","No matches in memory."))):"")+'</div></section>';
    const actions='<div class="memory-actions"><button data-memory-action="select"'+
      (!selectable.length?" disabled":disabled)+'>'+esc(all?tr("Изчисти избора","Clear selection"):tr("Избери заредените","Select loaded"))+
      '</button><button data-memory-action="approve"'+(!data.selected.size?" disabled":disabled)+'>'+
      esc(tr("Одобри избраните","Approve selected"))+' ('+data.selected.size+')</button>'+
      '<button data-memory-action="refresh"'+disabled+'>'+esc(tr("Обнови","Refresh"))+'</button></div>';
    const list=proposals.map(item=>'<article class="device-card memory-proposal"><details data-memory-proposal="'+esc(item.id)+
      '"><summary>'+esc(item.title||item.id)+'</summary><small>'+esc(item.category||"")+
      (item.source?" · "+esc(item.source):"")+'</small><p>'+esc(item.details||"")+'</p></details>'+
      (item.revision?'<div class="memory-actions"><label><input type="checkbox" data-memory-select="'+esc(item.id)+'"'+
        (data.selected.has(item.id)?" checked":"")+disabled+'> '+esc(tr("Избери","Select"))+
        '</label><button data-memory-action="approve" data-proposal-id="'+esc(item.id)+'"'+disabled+'>'+
        esc(tr("Одобри","Approve"))+'</button></div>':"")+'</article>').join("");
    const record=(label,value)=>value?'<details class="panel"><summary>'+esc(label)+
      '</summary><pre class="memory-content">'+esc(value.content)+'</pre>'+
      (value.truncated?'<p>'+esc(tr("Показана е част от файла.","This file is shown in part."))+'</p>':"")+'</details>':"";
    return title+search+'<section class="panel"><h2>'+esc(tr("Предложения за преглед","Proposals for review"))+'</h2>'+
      actions+'<div role="status">'+esc(data.busy?tr("Обработка…","Working…"):data.message)+'</div>'+
      (data.failed.length?'<ul>'+data.failed.map(error=>'<li>'+esc(error)+'</li>').join("")+'</ul>':"")+
      (list||empty(data.queue?tr("Няма предложения за преглед.","No proposals to review."):
        tr("Предложенията са недостъпни.","Proposals unavailable.")))+
      (data.queue?.next_cursor?'<button data-memory-action="more"'+disabled+'>'+
        esc(tr("Зареди още","Load more"))+'</button>':"")+'</section>'+
      record(tr("База знания","Knowledge base"),data.knowledge)+record(tr("Състояние на синхронизацията","Sync status"),data.sync);
  }

  function nav(){
    const map={updates:locale==="bg"?"Обновявания":"Update Center",people:locale==="bg"?"Хора и присъствие":"People & Presence",home:t("home"),rooms:t("rooms"),devices:t("devices"),lighting:t("lighting"),climate:t("climate"),scenes:t("scenes"),automations:t("automations"),integrations:t("integrations"),apps:t("apps"),system:t("system"),backups:t("backups"),users:t("users"),assist:t("assist")};
    const navigation=q("#navigation");
    navigation.querySelector('[data-view="memory"]')?.remove();
    if(state.admin&&state.connected&&state.memoryHealth){
      map.memory=tr("Памет","Memory");
      const button=document.createElement("button");
      button.dataset.view="memory";
      button.append("▤ ",document.createElement("span"));
      navigation.insertBefore(button,navigation.querySelector('[data-view="assist"]'));
    }
    const categories=StevoraAdaptive.categories(state.adaptiveCatalog);
    navigation.querySelectorAll("[data-adaptive-navigation]").forEach(btn=>btn.remove());
    for(const [category,labels] of categories){
      if(category==="climate" || category==="lighting")continue;
      const view="system:"+category;
      map[view]=labels[locale]||category;
      const button=document.createElement("button");
      button.dataset.view=view;button.dataset.adaptiveNavigation="";
      button.append(StevoraAdaptive.icon(category)+" ",document.createElement("span"));
      navigation.insertBefore(button,navigation.querySelector('[data-view="scenes"]'));
    }
    navigation.querySelectorAll("[data-view]").forEach(btn=>{
      const view=btn.getAttribute("data-view");
      btn.classList.toggle("selected",view===state.view);
      if(view===state.view)btn.setAttribute("aria-current","page");else btn.removeAttribute("aria-current");
      btn.setAttribute("aria-label",map[view]||view);
      if(view==="lighting"||view==="climate")btn.hidden=state.adaptiveCatalog
        ? !categories.has(view)
        : !state.stevoraManifest?.domain_mappings?.[view]?.length;
      const label=btn.querySelector("span");if(label)label.textContent=map[view]||view;
    });
    q("#current-title").textContent="STEVORA · "+map[state.view];
    q("#lang-toggle").textContent=locale.toUpperCase();
    q("#refresh")?.setAttribute("aria-label",t("reload"));
  }
  function stat(title,value){return '<article class="metric"><small>'+esc(title)+'</small><strong>'+esc(value)+'</strong></article>'}
  function hdr(title,subtitle=""){return '<div class="section-head"><h1>'+esc(title)+'</h1><small>'+esc(subtitle)+'</small></div>'}
  function empty(message=t("noData")){return '<p class="empty">'+esc(message)+'</p>'}
  function toolbar(type, rooms=state.stevoraManifest?.rooms||state.areas){
    const options=[["",t("roomAll")],...rooms.map(room=>[roomId(room),localizedRoom(room)])];
    return '<div class="filters"><select data-room aria-label="'+esc(tr("Помещение","Room"))+'">'+options.map(([id,name])=>'<option value="'+esc(id)+'" '+(state.room===id?"selected":"")+'>'+esc(name)+'</option>').join("")+'</select><input data-search type="search" aria-label="'+esc(tr("Търсене","Search"))+'" placeholder="'+esc(t("search"))+'" value="'+esc(state.filter)+'"></div>'
  }
  function matches(name){return !state.filter || String(name).toLocaleLowerCase().includes(state.filter.toLocaleLowerCase())}
  function info(e){
    const id=e.entity_id,reg=state.registry.find(x=>x.entity_id===id);
    return [deviceProfile(id)?.name,reg?.name,e.attributes?.friendly_name].find(n=>n && n!==id)||id.split(".").pop().replaceAll("_"," ");
  }
  function card(e){
    const id=e.entity_id,domain=id.split(".")[0],name=info(e);
    if(!matches(name+" "+id))return "";
    const action=(s,label,disabled=false)=>'<button data-entity="'+esc(id)+'" data-service="'+s+'" '+(disabled?"disabled":"")+'>'+esc(label)+'</button>';
    let buttons="";
    if(domain==="scene" && controllable(e))buttons+=action("turn_on",t("activate"));
    if(domain==="automation" && state.connected){
      const capability=state.adaptiveCatalog?.capabilities.find(item=>item.entity_id===id);
      for(const operation of capability?.actions??[]){
        if(operation.id!=="trigger" && operation.id!==(e.state==="on"?"disable":"enable"))continue;
        buttons+='<button type="button" data-automation-action="'+esc(operation.id)+'" data-automation-entity="'+
          esc(id)+'" '+(state.deviceCommands.has(id)?"disabled":"")+'>'+esc(operation.labels?.[locale]||operation.id)+'</button>';
      }
    }
    if(domain==="automation" && state.admin)
      buttons+='<button data-automation-edit="'+esc(id)+'">'+esc(tr("Редактирай","Edit"))+'</button>';
    const stateLabel=domain==="automation"&&["on","off"].includes(e.state)
      ? (e.state==="on"?tr("Активна","Enabled"):tr("Изключена","Disabled")):consumerState(e.state,tr);
    const lastTriggered=domain==="automation"&&e.attributes?.last_triggered
      ? '<small>'+esc(tr("Последно изпълнение: ","Last triggered: ")+updateDate(e.attributes.last_triggered))+'</small>':"";
    const current=domain==="climate"&&e.attributes?.current_temperature!=null?e.attributes.current_temperature+"° · ":"";
    const detailsAllowed=domain!=="automation"||Boolean(deviceProfile(id));
    const label=detailsAllowed?'<button class="device-open" data-open-detail="'+esc(id)+'">'+esc(name)+'</button>':
      '<strong>'+esc(name)+'</strong>';
    return '<article class="device-card"'+(detailsAllowed?' data-detail="'+esc(id)+'"':"")+'><div class="entity-head"><span class="tile-icon">'+(profileGlyph(deviceProfile(id)?.icon)||(deviceProfile(id)?.display_category && StevoraAdaptive.icon(deviceProfile(id).display_category))||{light:"☼",climate:"◈",fan:"✺",switch:"◉",scene:"✦",automation:"◇"}[domain]||"▣")+'</span><div>'+label+'</div></div><div class="state-value">'+esc(current+stateLabel)+'</div>'+lastTriggered+'<div class="actions">'+buttons+'</div></article>';
  }
  function roomDeviceCounts(area){
    if(state.adaptiveCatalog)
      return StevoraAdaptive.deviceSummary(state.adaptiveCatalog.capabilities,area,isTechnicalCapability);
    const rows=state.entities.filter(isAllowed);
    const ids=new Set();
    let measurements=0;
    for(const row of rows){
      if(isTechnicalCapability(row)||(area&&(row.area_id||entityArea(row))!==area))continue;
      const registry=state.registry.find(entry=>entry.entity_id===row.entity_id);
      const device=row.device_id||registry?.device_id;
      const domain=row.entity_id.split(".")[0];
      if(["automation","scene","person","zone"].includes(domain))continue;
      if(["sensor","binary_sensor"].includes(domain)){measurements++;continue;}
      ids.add(device||row.entity_id);
    }
    return {devices:ids.size,measurements};
  }
  function roomTiles(rooms){
    return rooms.map(room=>{
      const id=roomId(room),counts=roomDeviceCounts(id);
      const label=counts.devices+" "+(counts.devices===1?tr("устройство","device"):tr("устройства","devices"));
      const sensors=counts.measurements? " · "+counts.measurements+" "+tr("показания","readings"):"";
      return '<button class="room-tile" data-select-room="'+esc(id)+'"><strong>'+
        esc(localizedRoom(room))+'</strong><small>'+esc(label+sensors)+'</small></button>';
    }).join("")||empty();
  }
  let hubActivity=null;
  async function recoverHubActivity(installation,user,socket,request){
    if(!installation||!user){
      hubActivity=null;
      return;
    }
    const same=hubActivity?.installation===installation&&hubActivity.user===user;
    let cursor=same?hubActivity.cursor:null,records=same?hubActivity.records:[];
    for(let page=0;page<7;page++){
      const reply=await tryCall({type:"stevora/os/v2/hub/events",schema_version:2,installation_id:installation,
        ...(cursor?{cursor}:{}),limit:40},null);
      if(socket!==state.ws||request!==syncSerial)return;
      if(reply?.schema_version!==2||reply.installation_id!==installation||!reply.cursor||!Array.isArray(reply.events)){
        hubActivity=null;
        return;
      }
      const next=reply.cursor;
      if(typeof next.epoch!=="string"||typeof next.scope!=="string"||!Number.isSafeInteger(next.seq)||next.seq<0){
        hubActivity=null;
        return;
      }
      if(cursor){
        const sameScope=next.epoch===cursor.epoch&&next.scope===cursor.scope;
        const repeated=sameScope&&next.seq===cursor.seq;
        if((reply.reset_required&&repeated)||(!reply.reset_required&&(!sameScope||next.seq<cursor.seq))||
            (reply.has_more&&repeated)){
          hubActivity=null;
          return;
        }
      }
      if(reply.reset_required)records=[];
      const events=reply.snapshot
        ? reply.events.filter(event=>Object.hasOwn(reply.snapshot,event.entity_id))
        : reply.events;
      records=records.concat(events).slice(-20);
      cursor=reply.cursor;
      if(!reply.has_more)break;
    }
    hubActivity={installation,user,cursor,records};
  }
  let orderingHome=null;
  function homeOrderKey(){
    const installation=state.stevoraManifest?.installation_id,user=state.currentUser?.id;
    return installation&&user?"stevora.home-order.v2:"+JSON.stringify([installation,user]):null;
  }
  function homeTileOrder(key){
    if(!key)return new Map();
    try{
      const order=JSON.parse(localStorage.getItem(key)||"[]");
      return new Map(Array.isArray(order)?order.map((id,index)=>[id,index]):[]);
    }catch{ return new Map(); }
  }
  function homeDeviceGroups(catalog){
    if(!catalog)return [];
    const rank=homeTileOrder(homeOrderKey());
    return StevoraAdaptive.physicalGroups(catalog,null,"","",locale,physicalDeviceName,isTechnicalCapability)
      .filter(group=>!group.technical&&!["sensor","binary_sensor","climate","person","zone","automation","scene"]
        .includes(group.featured.entity_id.split(".")[0]))
      .sort((a,b)=>(rank.get(a.featured.id)??Infinity)-(rank.get(b.featured.id)??Infinity));
  }
  function home(){
    const catalog=state.adaptiveCatalog;
    const counts=roomDeviceCounts();
    const rooms=nativeRooms();
    const label=value=>consumerState(value,tr);
    const key=homeOrderKey(),editing=Boolean(key&&orderingHome===key);
    const groups=homeDeviceGroups(catalog);
    const featured=editing?groups:groups.slice(0,6);
    const renderTileActions=editing?item=>{
      const index=groups.findIndex(group=>group.featured.id===item.id);
      return [[-1,tr("Нагоре","Move up")],[1,tr("Надолу","Move down")]].map(([offset,name])=>
        '<button type="button" data-move-tile="'+offset+'" '+((index+offset<0||index+offset>=groups.length)?"disabled":"")+
        ' aria-label="'+esc(name+" · "+(item.names?.[locale]||item.entity_id))+'">'+esc(name)+'</button>').join("");
    }:renderQuickActions;
    const devices=featured.length
      ? StevoraAdaptive.renderPhysical(featured,state.adaptiveStates,locale,label,profileGlyph,renderTileActions):empty();
    const climateItems=catalog?StevoraAdaptive.rows(catalog,"climate","","",locale)
      .filter(item=>!isTechnicalCapability(item)&&item.entity_id.startsWith("climate.")).slice(0,3):[];
    const climate=climateItems.length
      ? climateItems.map(item=>{
        const snapshot=state.adaptiveStates.get(item.entity_id);
        const reading=key=>esc(StevoraAdaptive.reading(item,snapshot,key,locale,label));
        const detail='<button class="home-thermostat" data-detail="'+esc(item.entity_id)+'" data-capability-card="'+
          esc(item.id)+'"><span>'+esc(item.names?.[locale]||item.entity_id)+'</span><span class="home-temperature">'+
          '<strong><span data-observation="current_temperature">'+reading("current_temperature")+'</span>'+
          esc(state.temperatureUnit||"")+'</strong>'+
          '<small>'+esc(tr("Текуща температура","Current temperature"))+'</small></span>'+
          '<small data-observation="state">'+reading("state")+'</small></button>';
        return StevoraAdaptive.quickTile(item,detail,renderQuickActions);
      }).join("")
      : state.entities.filter(e=>e.entity_id.startsWith("climate.")&&isAllowed(e)).slice(0,3).map(card).join("")||empty();
    const energy=StevoraAdaptive.categories(catalog).has("energy")
      ? '<section class="home-module home-energy"><header><h2>'+esc(tr("Енергия","Energy"))+
        '</h2><button data-view="system:energy">'+esc(tr("История","History"))+'</button></header>'+
        '<div data-energy-overview>'+ (energyOverview(catalog,true)||empty())+'</div></section>':"";
    const securityItems=catalog?StevoraAdaptive.rows(catalog,"security","","",locale)
      .filter(item=>!isTechnicalCapability(item)).slice(0,4):[];
    const security=securityItems.length?'<section class="home-module home-security"><header><h2>'+
      esc(tr("Сигурност","Security"))+'</h2><button data-view="system:security">'+
      esc(tr("Всички","View all"))+'</button></header>'+
      StevoraAdaptive.render(securityItems,state.adaptiveStates,locale,label,profileGlyph)+'</section>':"";
    const summary=catalog?[[t("rooms"),rooms.length],[t("devices"),counts.devices],
      [tr("Показания","Readings"),counts.measurements],[tr("Недостъпни","Unavailable"),counts.unavailable]]
      :[[t("rooms"),rooms.length],[tr("Достъпни записи","Available entities"),count()]];
    const activity=hubActivity?.installation===state.stevoraManifest?.installation_id &&
      hubActivity?.user===state.currentUser?.id ? hubActivity?.records.slice(-5).reverse() : [];
    const recent=activity?.length?'<section class="panel"><h2>'+esc(tr("Последни събития","Recent activity"))+
      '</h2><ol>'+activity.map(event=>{
        const item=deviceProfile(event.entity_id);
        const value=event.state?consumerState(event.state,tr):event.kind==="unavailable"?
          tr("Недостъпно","Unavailable"):event.kind==="recovered"?tr("Възстановено","Recovered"):tr("Промяна","Changed");
        return item?'<li>'+esc(item.name+" · "+value+" · "+updateDate(event.at))+'</li>':"";
      }).join("")+'</ol></section>':"";
    return '<div class="home-dashboard dashboard-overview"><div class="home-main">'+
      '<section class="home-hero"><h1>'+esc(tr("Моят дом","My home"))+'</h1><dl>'+
      summary.map(([name,value])=>'<div><dt>'+esc(name)+'</dt><dd>'+esc(value)+'</dd></div>').join("")+
      '</dl><button data-view="rooms">'+esc(t("rooms"))+' <span aria-hidden="true">→</span></button></section>'+
      '<section class="home-module home-inventory"><header><h2>'+esc(t("devices"))+'</h2>'+
      '<div>'+(key?'<button data-arrange-home>'+esc(editing?tr("Готово","Done"):tr("Подредба","Reorder"))+'</button>':"")+
      '<button data-view="devices">'+esc(tr("Всички устройства","All devices"))+'</button></div></header>'+devices+'</section>'+
      '<section class="home-module"><header><h2>'+esc(t("rooms"))+'</h2></header>'+
      '<div class="room-grid">'+roomTiles(rooms)+'</div></section></div>'+
      '<aside class="home-rail" aria-label="'+esc(tr("Състояние на дома","Home status"))+'">'+
      '<section class="home-module home-climate"><header><h2>'+esc(t("climate"))+'</h2></header>'+climate+
      '</section>'+energy+security+recent+'</aside></div>';
  }
  function entityScreen(view){
    const domain={lighting:"light",climate:"climate",scenes:"scene",automations:"automation"}[view]||"all";
    const mapped=state.stevoraManifest?.domain_mappings?.[view];
    const scoped=visibleEntities(mapped?"all":domain).filter(e=>!mapped||mapped.includes(e.entity_id));
    const automationScope=state.adaptiveCatalog?.capabilities ?? state.stevoraManifest?.entities ?? [];
    const automationAreas=new Map(automationScope
      .filter(item=>item.entity_id.startsWith("automation."))
      .map(item=>[item.entity_id,item.area_id]));
    const rows=view==="automations"
      ? state.readableAutomations.filter(e=>automationAreas.has(e.entity_id) &&
          (!state.room||automationAreas.get(e.entity_id)===state.room)):scoped;
    const list=rows.filter(e=>matches(info(e)+" "+e.entity_id)).sort((a,b)=>info(a).localeCompare(info(b),locale));
    const unit=view==="automations"?tr("автоматизации","automations"):view==="scenes"?tr("сцени","scenes"):t("devices");
    const noResults=state.filter||state.room?tr("Няма резултати за тези филтри.","No results for these filters."):
      tr("Няма достъпни записи в този раздел.","No readable entries in this section.");
    return hdr(t(view),list.length+" "+unit)+
      (view==="automations"&&state.admin?
        '<div class="actions"><button data-automation-new="1">'+esc(tr("Нова автоматизация","New automation"))+'</button></div>':"")+
      toolbar(undefined,view==="automations"?nativeRooms():undefined)+(list.length?roomSections(list,view==="automations"?
        e=>automationAreas.get(e.entity_id):entityArea,items=>'<div class="cards">'+items.map(card).join("")+'</div>'):empty(noResults));
  }
  function roomsView(){
    const rooms=nativeRooms();
    const matching=rooms.filter(room=>matches(localizedRoom(room)));
    return hdr(t("rooms"))+
      '<div class="filters room-search"><input type="search" data-search aria-label="'+
        esc(tr("Търси помещение","Search rooms"))+'" placeholder="'+esc(t("search"))+
        '" value="'+esc(state.filter)+'"></div>'+
      (matching.length?'<div class="room-grid room-directory">'+roomTiles(matching)+'</div>':
        empty(state.filter?tr("Няма помещения с това име.","No rooms match this name."):t("noData")));
  }
  function integrationView(){
    if(!state.admin)return hdr(t("integrations"))+empty(t("notAdmin"));
    const entries=Array.isArray(state.configEntries)?state.configEntries:[];
    return hdr(t("integrations"),t("integrationsNote"))+'<div class="metrics">'+stat(t("installed"),entries.length)+'</div><div class="filters"><input data-search type="search" aria-label="'+esc(tr("Търсене","Search"))+'" placeholder="'+esc(t("search"))+'" value="'+esc(state.filter)+'"></div><div class="cards">'+
    (entries.filter(e=>matches(e.title+" "+e.domain)).map(e=>{
      const id=esc(e.entry_id);
      const lifecycle=(action,bg,en)=>'<button data-entry="'+id+'" data-entry-action="'+action+'">'+esc(tr(bg,en))+'</button>';
      return '<article class="device-card"><strong>'+esc(e.title||e.domain)+'</strong><small>'+
        esc(e.domain||"")+'</small><p>'+esc(e.state||"")+'</p><div class="actions">'+
        lifecycle("settings","Основни настройки","Entry settings")+
        (e.supports_reconfigure?'<button data-reconfigure="'+id+'">'+esc(tr("Преконфигурирай","Reconfigure"))+'</button>':'')+
        (e.supports_options?'<button data-options="'+id+'">'+esc(tr("Настройки","Configure"))+'</button>':'')+
        (e.num_subentries||Object.keys(e.supported_subentry_types||{}).length?
          lifecycle("subentries","Подзаписи","Subentries"):"")+
        (!e.disabled_by&&e.supports_unload?lifecycle("reload","Презареди","Reload"):"")+
        (e.disabled_by==="user"?lifecycle("enable","Включи","Enable"):
          !e.disabled_by?lifecycle("disable","Изключи","Disable"):"")+
        lifecycle("remove","Премахни","Remove")+'</div></article>';
    }).join("")||empty())+'</div>'+
    (state.integrationFlows?.length?'<section class="panel"><h2>'+esc(tr("Изчакващи настройки","Pending setup"))+'</h2>'+
      state.integrationFlows.map(flow=>'<button data-resume-flow="'+esc(flow.flow_id)+'">'+
        esc([flow.handler,flow.context?.source,flow.context?.title_placeholders?.name].filter(Boolean).join(" · "))+'</button>').join("")+'</section>':"")+
    '<section class="panel"><h2>'+esc(t("install"))+' '+esc(t("integrations"))+'</h2><form data-form="add-integration"><input name="domain" list="integration-domains" required pattern="[a-z0-9_]+" maxlength="64" placeholder="Tuya, MQTT…"><datalist id="integration-domains">'+(state.handlers||[]).map(id=>'<option value="'+esc(id)+'"></option>').join("")+'</datalist><button type="submit">'+esc(t("install"))+'</button></form><div id="flow-output"></div></section>';
  }
  function appsView(){
    if(!state.admin)return hdr(t("apps"))+empty(t("notAdmin"));
    const installed=Array.isArray(state.apps)?state.apps:[];
    const catalog=Array.isArray(state.store)?state.store:[];
    const installedIds=new Set(installed.map(a=>a.slug));
    const appCard=(a,stored=false)=>{
      const id=a.slug;
      if(!slug(id)||!matches(a.name+" "+id))return "";
      const current=installedIds.has(id);
      let buttons=stored&&!current?
        '<button data-addon="'+esc(id)+'" data-addon-action="install">'+esc(t("install"))+'</button>':
        '<button data-addon="'+esc(id)+'" data-addon-action="'+(a.state==="started"?"stop":"start")+'">'+esc(a.state==="started"?t("stop"):t("start"))+'</button>'+
        '<button data-addon="'+esc(id)+'" data-addon-action="restart">'+esc(t("restart"))+'</button>'+
        '<button data-addon="'+esc(id)+'" data-addon-action="logs">'+esc(t("logs"))+'</button>'+
        '<button data-addon="'+esc(id)+'" data-addon-action="options">'+esc(t("details"))+'</button>'+
        '<button data-addon="'+esc(id)+'" data-addon-action="uninstall" class="danger">'+esc(t("remove"))+'</button>';
      if(current && a.state==="started" && a.ingress!==false)buttons+='<button data-addon="'+esc(id)+'" data-addon-action="open">'+esc(tr("Отвори","Open"))+'</button>';
      if(current && a.update_available)buttons+='<button data-addon="'+esc(id)+'" data-addon-action="update">'+esc(t("update"))+'</button>';
      if(!state.connected || state.appErrors.apps || (stored && state.appErrors.store))buttons="";
      return '<article class="device-card"><strong>'+esc(a.name||id)+'</strong><small>'+esc(id)+'</small><p>'+esc(a.description||"")+'</p><small>'+esc((a.state||"not installed")+" · "+(a.version||""))+'</small><div class="actions">'+buttons+'</div></article>';
    };
    const appError=key=>state.appErrors[key]?'<p role="status">'+esc(key==="apps"?
      tr("Supervisor не върна инсталираните приложения.","Supervisor could not load installed apps."):
      tr("Каталогът на приложенията е временно недостъпен.","The app catalog is temporarily unavailable."))+'</p>':"";
    return hdr(t("apps"),t("managed"))+appError("apps")+appError("store")+
      (state.appErrors.apps||state.appErrors.store?'<button data-apps-retry>'+esc(t("tryAgain"))+'</button>':"")+
      (state.appErrors.apps?"":stat(t("installed"),installed.length))+
      '<section class="panel"><h2>'+esc(t("installed"))+'</h2><div class="filters"><input data-search type="search" aria-label="'+esc(tr("Търсене","Search"))+'" placeholder="'+esc(t("search"))+'" value="'+esc(state.filter)+'"></div><div class="cards">'+(installed.map(a=>appCard(a)).join("")||(state.appErrors.apps?"":empty()))+'</div></section>'+
      '<section class="panel"><h2>'+esc(t("available"))+'</h2><div class="cards">'+(catalog.filter(a=>!installedIds.has(a.slug)).map(a=>appCard(a,true)).join("")||(state.appErrors.store?"":empty()))+'</div></section>';
  }
  async function updateRequest(file,release,check=false){
    const query=check?"?action=check":release?"?release="+encodeURIComponent(release):"";
    const response=await fetch("/stevora-update"+query,{method:file||release||check?"POST":"GET",
      headers:{Authorization:"Bearer "+state.token,...(file||release?{"X-Stevora-Update-Approval":"install"}:{}),...(file?{"Content-Type":"application/octet-stream"}:{})},
      body:file||undefined,cache:"no-store"});
    if(!response.ok)throw new Error((await response.text()).slice(0,160));return response;
  }
  const updateLabels={
    idle:["Готовност","Idle"], checking:["Проверява за обновявания","Checking for updates"],
    current:["Няма по-нова версия в този канал","No newer version on this channel"],
    downloading:["Изтегляне","Downloading"], verifying:["Проверка на пакета","Verifying bundle"],
    ready:["Наличен е проверен пакет","Verified update ready"], error:["Проблем при проверка или изтегляне","Check or download failed"],
    installing:["Инсталиране в неактивния дял","Installing to the inactive slot"],
    reboot_required:["Изисква се рестарт за активиране","Restart required to activate"],
    failed:["Инсталирането не бе успешно","Installation failed"],
    publisher_missing:["Необходим е доверен сертификат на издателя.","A trusted publisher certificate is required."],
    feed_unavailable:["Каналът за обновяване е недостъпен.","The release feed is unavailable."],
    feed_invalid:["Каналът върна невалиден отговор.","The release feed returned an invalid response."],
    insufficient_space:["Няма достатъчно свободно място за изтегляне.","Insufficient free space for the download."],
    download_interrupted:["Изтеглянето е прекъснато. Можеш да провериш отново.","The download was interrupted. You can check again."],
    asset_unavailable:["Пакетът не може да се изтегли от канала.","The bundle is unavailable from the feed."],
    invalid_checksum:["Контролната сума на изтегления пакет не съвпада.","The downloaded bundle checksum does not match."],
    invalid_signature:["Подписът на пакета е невалиден.","The bundle signature is invalid."],
    wrong_target:["Пакетът е за друг хардуерен модел.","The bundle is for a different hardware target."],
    rauc_status_unavailable:["RAUC не потвърди съвместимостта на пакета.","RAUC could not confirm bundle compatibility."],
    cache_error:["Пакетът не можа да се запази.","Could not save the bundle."],
    journal_error:["Историята на обновяванията не можа да се запази.","Could not save the update journal."],
    booted:["Заредена версия","Booted version"], activated:["Активирано обновяване","Update activated"],
    previous_version_booted:["Заредена предишна версия","Booted a previous version"],
  };
  const updateLabel=key=>updateLabels[key]?tr(...updateLabels[key]):key;
  const updateVersion=tag=>(tag||"").replace(/^stevora-os-(lab-)?v/,"");
  function updateDate(value){
    if(!value)return tr("Все още няма","None yet");
    const date=new Date(value);
    return Number.isNaN(date.getTime())?t("unknown"):date.toLocaleString(locale);
  }
  async function readUpdateStatus(){
    const socket=state.ws;
    try{
      const data=await updateRequest().then(response=>response.json());
      if(socket===state.ws){state.updateInfo=data;state.updateError="";state.updateFetchedAt=Date.now();}
    } catch(error){
      if(socket===state.ws)state.updateError=formatError(error);
    }
  }
  function osStatus(info){
    const busy=["checking","downloading","verifying"].includes(info?.phase);
    const install=info?.status && info.status!=="idle";
    const status=info?updateLabel(install?info.status:info.phase||"idle"):state.updateError?
      tr("Състоянието е недостъпно","Update status unavailable"):tr("Зареждане на състоянието…","Loading update status…");
    const diagnostic=info?.diagnostic || (info && !info.publisher_configured?"publisher_missing":"");
    const percentage=info?.total_bytes>0?Math.min(100,Math.floor(info.downloaded_bytes*100/info.total_bytes)):null;
    const history=Array.isArray(info?.history)?info.history.slice().reverse():[];
    return '<div class="update-summary"><dl>'+
      '<div><dt>'+esc(tr("Инсталирана версия","Installed version"))+'</dt><dd><strong>'+esc(info?.installed_version||t("unknown"))+'</strong></dd></div>'+
      '<div><dt>'+esc(tr("Канал","Channel"))+'</dt><dd>'+esc(info?.channel||t("unknown"))+'</dd></div>'+
      (info?.target?'<div><dt>'+esc(tr("Платформа","Target"))+'</dt><dd>'+esc(info.target)+'</dd></div>':"")+
      '<div><dt>'+esc(tr("Последна успешна проверка","Last successful check"))+'</dt><dd>'+esc(updateDate(info?.last_check))+'</dd></div>'+
      '</dl><button type="button" data-update-check '+(!info?.channel||busy||state.updateError?'disabled':'')+'>'+esc(tr("Провери сега","Check now"))+'</button></div>'+
      (state.updateError?'<p role="status">'+esc((info&&state.updateFetchedAt?tr("Данни към ","Data as of ")+updateDate(state.updateFetchedAt)+" · ":"")+
        state.updateError)+'</p><button data-update-retry>'+esc(tr("Повтори зареждането","Retry loading"))+'</button>':"")+
      '<p role="status">'+esc(status+(info?.candidate?" · "+updateVersion(info.candidate):""))+'</p>'+
      (percentage!==null?'<div class="update-progress"><progress max="100" value="'+percentage+'" aria-label="'+esc(tr("Изтегляне","Download"))+'"></progress><span>'+percentage+'%</span></div>':'')+
      (diagnostic?'<p class="update-diagnostic">'+esc(updateLabel(diagnostic))+'</p>':'')+
      '<h3>'+esc(tr("История на инсталираните версии","Installed version history"))+'</h3>'+
      (history.length?'<ol class="update-history">'+history.map(row=>'<li><strong>'+esc(updateVersion(row.release))+'</strong><span>'+esc(updateLabel(row.result))+'</span><time>'+esc(updateDate(row.at))+'</time></li>').join("")+'</ol>':
        '<p>'+esc(tr("Все още няма записани зареждания.","No recorded boots yet."))+'</p>');
  }
  function osInstallActions(info){
    const installing=Boolean(state.updateError)||["installing","reboot_required"].includes(info?.status);
    return (info?.downloaded_release?'<form data-form="os-release"><button '+(installing?'disabled':'')+'>'+esc(tr("Инсталирай ","Install ")+updateVersion(info.downloaded_release))+'</button></form>':'')+
      (info?.manual_upload_allowed!==false?'<form class="update-upload" data-form="os-update"><input type="file" name="bundle" accept=".raucb" required><button '+(!info?.publisher_configured||installing?'disabled':'')+'>'+esc(tr("Инсталирай подписан пакет","Install signed bundle"))+'</button></form>':'');
  }
  function osUpload(){
    return '<section class="panel"><h2>STEVORA OS Update</h2><div data-os-status>'+osStatus(state.updateInfo)+'</div><div data-os-actions>'+osInstallActions(state.updateInfo)+'</div></section>';
  }
  let refreshingUpdate=false, installingUpdate=false;
  async function refreshUpdateCenter(){
    if(refreshingUpdate||state.view!=="updates"||!state.admin||!state.connected)return;
    refreshingUpdate=true;
    const token=state.token,old=state.updateInfo,oldError=state.updateError;
    try{
      await readUpdateStatus();
      if(state.token!==token||state.view!=="updates")return;
      const status=q("[data-os-status]"),actions=q("[data-os-actions]");
      const changed=oldError!==state.updateError||JSON.stringify(old)!==JSON.stringify(state.updateInfo);
      if(status&&changed)status.innerHTML=osStatus(state.updateInfo);
      if(actions&&changed&&!installingUpdate&&!actions.querySelector("input")?.files.length){
        actions.innerHTML=osInstallActions(state.updateInfo);
      }else if(actions&&state.updateError){
        for(const button of actions.querySelectorAll("button"))button.disabled=true;
      }else if(actions&&oldError&&!state.updateError){
        for(const button of actions.querySelectorAll("button"))button.disabled=
          !state.updateInfo?.publisher_configured||["installing","reboot_required"].includes(state.updateInfo?.status);
      }
    }finally{refreshingUpdate=false;}
  }
  setInterval(refreshUpdateCenter,1500);
  function systemView(){
    if(!state.admin)return hdr(t("system"))+empty(t("notAdmin"));
    const cards=Object.entries(state.system).map(([k,data])=>
      '<article class="system-card"><h2>'+esc(k.replace("/","").replace("/"," · "))+'</h2>'+
      (data?.error?'<p role="status">'+esc(data.error)+'</p>':"")+'<dl>'+
      Object.entries(data||{}).filter(([key,val])=>["version","version_latest","update_available","state","healthy","supported","operating_system","hostname","arch","disk_total","disk_used","memory_total","memory_usage","boot","channel","supervisor","status"].includes(key)).map(([key,val])=>'<div><dt>'+esc(key)+'</dt><dd>'+esc(typeof val==="object"?JSON.stringify(val):val)+'</dd></div>').join("")+'</dl></article>').join("");
    return hdr(t("system"))+'<div class="system-view"><section class="panel"><h2>'+esc(tr("Обединено управление","Unified Administration"))+'</h2>'+nativeDeviceManagement()+'</section><section class="panel"><div class="actions">'+
       managementButton("general","Дом и регион","Home & region")+managementButton("network","Мрежа","Network")+
       managementButton("wallPanels","Стенни панели","Wall Panel Manager")+
       managementButton("check","Провери конфигурацията","Check configuration")+managementButton("coreRestart","Рестартирай Core","Restart Core")+
       managementButton("coreUpdate","Обнови Core","Update Core")+managementButton("supervisorUpdate","Обнови Supervisor","Update Supervisor")+
       managementButton("reboot","Рестарт на хоста","Reboot host")+managementButton("shutdown","Изключи хоста","Shut down host")+'</div></section>'+
       '<div class="alert">'+esc(t("updateCaution"))+'</div><div class="system-grid">'+(cards||empty())+'</div></div>';
  }
  function backupMetadata(record){
    const labels=new Intl.NumberFormat(locale,{maximumFractionDigits:2});
    const bytes=record.size_bytes;
    const size=Number.isFinite(bytes)&&bytes>=0?labels.format(bytes/1048576)+" MiB":
      Number.isFinite(record.size)&&record.size>=0?labels.format(record.size)+" MB":null;
    const locations=Array.isArray(record.locations)?record.locations:
      Object.hasOwn(record,"location")?[record.location]:[];
    const destinations=[...new Set(locations.filter(location=>location===null||typeof location==="string")
      .map(location=>location===null||location===".local"?tr("Локален архив","Local backup folder"):location))];
    const type=record.type==="full"?tr("Пълен","Full"):record.type==="partial"?tr("Частичен","Partial"):null;
    return [type,size,destinations.join(", ")].filter(Boolean).join(" · ");
  }
  function backupView(){
    if(!state.admin)return hdr(t("backups"))+empty(t("notAdmin"));
    const records=(Array.isArray(state.backups)?state.backups:[]).slice()
      .sort((left,right)=>(Date.parse(right.date)||0)-(Date.parse(left.date)||0));
    const last=records.find(item=>Number.isFinite(Date.parse(item.date)));
    const job=state.backupJob;
    const jobLabel=job?.status==="running"?tr("Създаване на архив…","Creating backup…"):
      job?.status==="created"?tr("Архивът е създаден. Провери възстановяването отделно.","Backup created. Verify restoration separately."):
      job?.status==="submitted"?tr("Заявката е приета. Провери списъка с архиви.","Request accepted. Check the backup list."):
      job?.status==="failed"?tr("Създаването на архив не успя.","Backup creation failed."):"";
    return hdr(t("backups"),t("managed"))+
    '<div class="actions">'+managementButton("restore","Възстанови от локален архив","Restore local backup")+
    managementButton("importBackup","Внеси архив","Import backup")+
    managementButton("backupSchedule","График","Schedule")+'</div>'+
    '<p role="status">'+esc(jobLabel)+'</p>'+
    (last?'<p>'+esc(tr("Последен видим архив: ","Latest listed backup: ")+updateDate(last.date))+'</p>':"")+
    (state.backupError?'<p role="alert">'+esc(state.backupError)+'</p><button data-backup-retry>'+esc(t("tryAgain"))+'</button>':"")+
    '<section class="panel"><div class="section-head"><h2>'+esc(t("backups"))+'</h2><button type="button" data-safe-action="backup-full" '+(!state.connected||job?.status==="running"?'disabled':'')+'>'+esc(t("backupCreate"))+'</button></div>'+
    '<div class="cards">'+(records.map(a=>'<article class="device-card"><strong>'+esc(a.name||a.slug)+'</strong><small>'+esc(updateDate(a.date))+'</small><p>'+esc(backupMetadata(a))+'</p><small>'+esc(a.slug||"")+'</small>'+
      (/^[a-f0-9]{8}$/.test(a.slug)&&(a.locations||[a.location??null]).some(x=>x===null||x===".local")?
        '<button data-export-backup="'+esc(a.slug)+'">'+esc(tr("Изтегли","Download"))+'</button>':"")+'</article>' ).join("")||empty())+'</div></section>';
  }
  function usersView(){
    const actions=managementButton("profile","Моят профил","My profile")+managementButton("password","Смяна на парола","Change password")+
      managementButton("issueToken","Генерирай дълготраен токен","Generate long-lived access token")+managementButton("revokeToken","Отмени токен","Revoke token")+
      managementButton("mfa","Двуфакторна защита","Two-factor authentication");
    const profile=hdr(t("users"),state.currentUser?.name||"")+'<section class="panel"><div class="actions">'+actions+'</div></section>';
    if(!state.admin)return profile;
    const u=Array.isArray(state.userList)?state.userList:state.userList?.users||[];
    const people=u.filter(user=>!user.system_generated), internal=u.filter(user=>user.system_generated);
    const renderUser=x=>'<article class="device-card"><strong>'+esc(x.name||"")+'</strong><p>'+
      esc(x.is_owner?tr("Собственик","Owner"):x.group_ids?.includes("system-admin")?tr("Администратор","Administrator"):
        x.group_ids?.includes("system-read-only")?tr("Само четене","Read only"):tr("Потребител","User"))+'</p></article>';
    return profile+'<div class="actions">'+managementButton("accounts","Управление на акаунти","Manage accounts")+
      managementButton("newAccount","Нов акаунт","New account")+'</div>'+
    '<div class="cards">'+(people.map(renderUser).join("")||empty())+'</div>'+
    (internal.length?'<details class="panel"><summary>'+esc(tr("Системни акаунти","System accounts"))+
      '</summary><div class="cards">'+internal.map(renderUser).join("")+'</div></details>':"");
  }
  function assistView(){
    const top=hdr("STEVORA Assist")+(state.admin?'<div class="actions">'+managementButton("assist","Настройки на асистентите","Assist Manager")+managementButton("pipelines","Гласови асистенти","Voice pipelines")+'</div>':"");
    const pipeline=state.pipeline;
    const available=state.agent?[
      pipeline?.name,
      pipeline?.language?.toUpperCase(),
      tr("Текст","Text"),
      pipeline?.stt_engine?tr("Разпознаване на реч","Speech recognition"):null,
      pipeline?.tts_engine?tr("Гласов отговор","Spoken response"):null,
    ].filter(Boolean):[];
    if(!state.agent)return top+empty(tr("Няма достъпен разговорен агент.","No available conversation agent."));
    return top+'<p class="assist-capabilities">'+esc(available.join(" · "))+'</p>'+voiceButton()+
    '<section class="panel"><div id="chat-messages" class="chat">'+(state.messages.map(m=>'<p class="'+(m.role==="user"?"mine":"theirs")+'">'+esc(m.text)+'</p>').join(""))+'</div>'+
    '<form data-form="assist"><input name="message" maxlength="500" required autocomplete="off" placeholder="'+esc(t("prompt"))+'"><button type="submit">'+esc(t("send"))+'</button></form></section>';
  }
  let presenceTimer=0, presenceSerial=0;
  function refreshPeople(){
    const socket=state.ws, serial=++presenceSerial;
    clearTimeout(presenceTimer);
    presenceTimer=setTimeout(async()=>{
      const people=await tryCall({type:"stevora/os/v1/people"},null);
      if(socket!==state.ws||serial!==presenceSerial||state.view!=="people")return;
      const failed=!Array.isArray(people);
      const changed=Boolean(state.presenceError)!==failed||(!failed&&JSON.stringify(state.people||[])!==JSON.stringify(people));
      state.presenceError=failed;
      if(!failed)state.people=people;
      if(changed)renderContent();
    },150);
  }
  let mapVisible=false, presenceZoomDelta=0, presencePanX=0, presencePanY=0;
  function presenceView(){
    const people=state.people||[];
    const points=people.filter(p=>Number.isFinite(p.attributes?.latitude)&&Math.abs(p.attributes.latitude)<=85.05&&Number.isFinite(p.attributes?.longitude)&&Math.abs(p.attributes.longitude)<=180);
    const name=p=>p.attributes?.friendly_name||p.entity_id.slice(7).replaceAll("_"," ");
    let html=hdr(tr("Хора и присъствие","People & Presence"),tr("Споделени позиции и актуални статуси","Shared locations and current statuses"));
    if(state.presenceError)return html+'<p role="status">'+esc(tr("Присъствието не може да се зареди.","Presence could not be loaded."))+
      '</p><button data-presence-retry>'+esc(t("tryAgain"))+'</button>';
    if(points.length && !mapVisible)html+='<div class="presence-intro"><p>'+esc(tr("Картата зарежда външни OpenStreetMap плочки само след твое действие.","Map tiles are requested from OpenStreetMap only after you choose to view the map."))+'</p><button class="primary" id="show-presence-map">'+esc(tr("Покажи карта","Show map"))+'</button></div>';
    if(points.length && mapVisible){
      const xs=points.map(p=>(p.attributes.longitude+180)/360),ys=points.map(p=>(1-Math.asinh(Math.tan(p.attributes.latitude*Math.PI/180))/Math.PI)/2);
      const sorted=[...xs].sort((a,b)=>a-b);let cut=sorted[0],gap=1-sorted.at(-1)+cut;
      for(let i=1;i<sorted.length;i++){const delta=sorted[i]-sorted[i-1];if(delta>gap){cut=sorted[i];gap=delta;}}
      xs.forEach((x,i)=>{if(x<cut)xs[i]+=1;});
      const span=Math.max((Math.max(...xs)-Math.min(...xs))/650,(Math.max(...ys)-Math.min(...ys))/290,1/(256*65536));
      const baseZoom=Math.max(1,Math.min(16,Math.floor(Math.log2(1/(256*span)))));
      const zoom=Math.max(1,Math.min(18,baseZoom+presenceZoomDelta)),count=2**zoom,scale=count*256;
      const left=(Math.min(...xs)+Math.max(...xs))*scale/2-400+presencePanX,top=(Math.min(...ys)+Math.max(...ys))*scale/2-190+presencePanY;
      html+='<div class="presence-map-shell"><div class="presence-map-toolbar"><span>'+esc(tr("Карта на присъствието","Presence map"))+'</span><div class="presence-map-actions"><button type="button" data-presence-map="out" aria-label="'+esc(tr("Намали мащаба","Zoom out"))+'">−</button><span class="presence-zoom">z'+zoom+'</span><button type="button" data-presence-map="in" aria-label="'+esc(tr("Увеличи мащаба","Zoom in"))+'">+</button><button type="button" data-presence-map="reset">'+esc(tr("Центрирай","Recenter"))+'</button><button type="button" data-presence-map="hide">'+esc(tr("Скрий","Hide"))+'</button></div></div>';
      html+='<svg class="presence-map" id="presence-map-canvas" viewBox="0 0 800 380" role="img" aria-label="'+esc(tr("Споделени позиции","Shared locations"))+'">';
      for(let x=Math.floor(left/256);x<=(left+800)/256;x++)for(let y=Math.max(0,Math.floor(top/256));y<count&&y<=(top+380)/256;y++){
        html+='<image x="'+(x*256-left)+'" y="'+(y*256-top)+'" width="256" height="256" referrerpolicy="origin" href="https://tile.openstreetmap.org/'+zoom+'/'+((x%count+count)%count)+'/'+y+'.png"/>';
      }
      const clusters=[];
      points.forEach((p,i)=>{
        const x=xs[i]*scale-left,y=ys[i]*scale-top;
        const target=clusters.find(c=>Math.hypot(c.x-x,c.y-y)<27);
        if(target){target.members.push(p);}else{clusters.push({x,y,members:[p]});}
      });
      clusters.forEach(c=>{
        const names=c.members.map(name),title=esc(names.join(", "));
        const multi=c.members.length>1;
        html+='<g class="presence-marker"><title>'+title+'</title><circle cx="'+c.x+'" cy="'+c.y+'" r="'+(multi?16:10)+'" class="'+(multi?'presence-cluster':'presence-dot')+'"/>';
        if(multi)html+='<text class="presence-count" x="'+c.x+'" y="'+(c.y+5)+'" text-anchor="middle">'+c.members.length+'</text>';
        else html+='<text class="presence-label" x="'+(c.x+17)+'" y="'+(c.y-11)+'">'+esc(names[0])+'</text>';
        html+='</g>';
      });
      html+='</svg><div class="presence-map-footer"><span>'+esc(tr("Плъзни картата за преместване · +/− за мащаб","Drag to move · +/− to zoom"))+'</span><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a></div></div>';
    }
    html+='<div class="presence-summary">'+esc(tr("Хора","People"))+': <strong>'+people.length+'</strong> · '+esc(tr("Със споделена позиция","Sharing location"))+': <strong>'+points.length+'</strong></div>';
    return html+'<div class="cards presence-people-cards">'+(people.map(p=>{
      const a=p.attributes||{},stamp=p.last_updated?new Date(p.last_updated).toLocaleString(locale):"";
      const label=name(p),initial=label.trim().slice(0,1).toUpperCase(),located=points.includes(p);
      return '<article class="device-card presence-person"><div class="presence-person-head"><span class="presence-avatar" aria-hidden="true">'+esc(initial)+'</span><div><strong>'+esc(label)+'</strong><span class="presence-state">'+esc(consumerState(p.state,tr))+'</span></div></div><small>'+esc(located?[stamp,Number.isFinite(a.gps_accuracy)?"± "+a.gps_accuracy+" m":""].filter(Boolean).join(" · "):tr("Няма споделена позиция","No shared location"))+'</small></article>';
    }).join("")||empty())+'</div>';
  }
  function adaptiveView(){
    if(!state.adaptiveCatalog)return false;
    if(state.view==="devices" || state.view.startsWith("system:"))return true;
    return ["climate","lighting"].includes(state.view);
  }
  function nativeDeviceManagement(){
    if(!state.admin)return "";
    return '<div class="actions management-grid">'+
      managementButton("devices","Управление на устройства","Device Manager")+
      managementButton("localizedDevices","Имена BG/EN","BG/EN names")+
      managementButton("rooms","Управление на помещения","Rooms Manager")+
      managementButton("visibility","Видимост","Visibility")+'</div>';
  }
  function roomSections(items, areaOf, render){
    if(!items.length)return empty();
    const grouped=new Map();
    for(const item of items){
      const area=areaOf(item)||"__stevora_unassigned__";
      if(!grouped.has(area))grouped.set(area,[]);
      grouped.get(area).push(item);
    }
    const order=new Set([...nativeRooms().map(roomId).filter(id=>id!=="__stevora_unassigned__"),
      ...[...grouped.keys()].filter(id=>id!=="__stevora_unassigned__"),"__stevora_unassigned__"]);
    return [...order].filter(id=>grouped.has(id)).map(id=>'<section class="device-room"><h2>'+
      esc(id==="__stevora_unassigned__"?tr("Без стая","Unassigned"):areaName(id))+
      '</h2>'+render(grouped.get(id))+'</section>').join("");
  }
  function isTechnicalCapability(row){
    return row.diagnostic||row.configuration||["diagnostic","config"].includes(
      state.registry.find(entry=>entry.entity_id===row.entity_id)?.entity_category);
  }
  function renderClimateTopology(catalog,category){
    const systems=catalog.climate?.filter(item=>item.category===category)||[];
    if(!systems.length)return null;
    const items=new Map(catalog.capabilities.map(item=>[item.id,item]));
    const matchingIds=new Set(StevoraAdaptive.rows(catalog,category,state.room,state.filter,locale).map(item=>item.id));
    const render=ids=>StevoraAdaptive.render(ids.map(id=>items.get(id)).filter(Boolean),
      state.adaptiveStates,locale,value=>consumerState(value,tr),profileGlyph,renderQuickActions);
    const rooms=new Map(), shared=new Set();
    for(const system of systems){
      for(const zone of system.zones){
        const ids=[zone.controller_id,...zone.observation_ids].filter(id=>matchingIds.has(id));
        if(!ids.length)continue;
        if(!rooms.has(zone.area_id))rooms.set(zone.area_id,new Set());
        ids.forEach(id=>rooms.get(zone.area_id).add(id));
      }
      system.system_capability_ids.filter(id=>matchingIds.has(id)).forEach(id=>shared.add(id));
    }
    const overview=shared.size?'<section class="panel"><h2>'+
      esc(tr("Обща система","Shared system"))+'</h2>'+render([...shared])+'</section>':"";
    return (overview+[...rooms].map(([area,ids])=>
      '<section class="device-room"><h2>'+esc(areaName(area))+'</h2>'+render([...ids])+'</section>'
    ).join(""))||empty();
  }
  function energyOverview(catalog,home=false){
    const meters=StevoraAdaptive.rows(catalog,"energy",home?"":state.room,home?"":state.filter,locale)
      .filter(item=>!isTechnicalCapability(item)&&["W","kW"].includes(item.unit))
      .flatMap(item=>{
        const live=state.adaptiveStates.get(item.entity_id);
        const reading=live&&StevoraAdaptive.energyReading(item,live,locale);
        return reading?.unit==="kW"?[{item,reading}]:[];
      });
    if(!meters.length)return "";
    const scale=Math.max(...meters.map(({reading})=>Math.abs(reading.value)))||1;
    return '<section class="panel"><h2>'+esc(tr("Мощност в реално време","Live power"))+'</h2>'+
      '<div class="energy-overview">'+meters.map(({item,reading})=>
        '<article class="metric"><small>'+esc(item.names?.[locale]||item.entity_id)+'</small><strong>'+
        esc(reading.formatted)+'</strong><meter aria-label="'+esc(item.names?.[locale]||item.entity_id)+
        '" min="'+(-scale)+'" max="'+scale+'" value="'+reading.value+'"></meter></article>'
      ).join("")+'</div></section>';
  }
  function energyHistoryControls(catalog){
    const meters=StevoraAdaptive.rows(catalog,"energy",state.room,state.filter,locale)
      .filter(item=>!isTechnicalCapability(item)&&["W","kW","Wh","kWh"].includes(item.unit));
    if(!meters.length)return "";
    return '<details class="panel"><summary>'+esc(tr("История за 24 часа","24-hour history"))+'</summary>'+
      '<div class="actions">'+meters.map(item=>'<button type="button" data-energy-history="'+esc(item.id)+'">'+
        esc(item.names?.[locale]||item.entity_id)+'</button>').join("")+'</div></details>';
  }
  function energyHistoryPlot(readings){
    if(readings.length<2)return null;
    const chart=document.createElement("canvas");
    chart.width=720;chart.height=180;
    chart.style.width="100%";chart.style.height="auto";
    chart.setAttribute("aria-hidden","true"); // The recorded values follow as text.
    const ctx=chart.getContext("2d");
    if(!ctx)return null;
    const chronological=readings.slice().reverse();
    const start=chronological[0].date,end=chronological.at(-1).date;
    const max=Math.max(...readings.map(item=>item.value));
    const min=Math.min(...readings.map(item=>item.value));
    const margin=10,dx=end-start||1,dy=max-min||1;
    ctx.strokeStyle="#76cefa";ctx.lineWidth=3;ctx.beginPath();
    chronological.forEach(({date,value},index)=>{
      const x=margin+(date-start)/dx*(chart.width-2*margin);
      const y=max===min?chart.height/2:chart.height-margin-(value-min)/dy*(chart.height-2*margin);
      if(index===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
    });
    ctx.stroke();
    return chart;
  }
  async function showEnergyHistory(id){
    const socket=state.ws,installation=state.adaptiveCatalog?.installation_id;
    const find=()=>state.adaptiveCatalog?.capabilities.find(item=>item.id===id &&
      item.classification?.category==="energy" && !isTechnicalCapability(item));
    const item=find();
    if(!state.connected||!item||!["W","kW","Wh","kWh"].includes(item.unit))return;
    const end=Date.now();
    const history=await call({type:"history/history_during_period",
      start_time:new Date(end-86400000).toISOString(),end_time:new Date(end).toISOString(),
      entity_ids:[item.entity_id],include_start_time_state:false});
    const current=find();
    if(state.ws!==socket||!state.connected||state.adaptiveCatalog?.installation_id!==installation||
       current?.entity_id!==item.entity_id||current.unit!==item.unit)return;
    const readings=StevoraAdaptive.energyHistory(item,history?.[item.entity_id],locale);
    const format=new Intl.DateTimeFormat(locale,{dateStyle:"short",timeStyle:"short"});
    showTextModal(item.names?.[locale]||item.entity_id,readings.length?
      readings.map(({date,formatted})=>format.format(date)+" · "+formatted).join("\n"):
      tr("Няма записани измервания за последните 24 часа.","No readings recorded in the last 24 hours."),
      energyHistoryPlot(readings));
  }
  function renderAdaptive(){
    const catalog=state.adaptiveCatalog;
    const category=state.view.startsWith("system:")?state.view.slice(7):state.view==="devices"?null:state.view;
    const title=StevoraAdaptive.categories(catalog).get(category)?.[locale]||t("devices");
    if(category==="climate"||category==="heat_pump"){
      const climate=renderClimateTopology(catalog,category);
      if(climate!==null)return hdr(title)+toolbar("devices",catalog.rooms)+climate;
    }
    const groups=StevoraAdaptive.physicalGroups(catalog,category,state.room,state.filter,locale,
      physicalDeviceName,isTechnicalCapability);
    const regular=groups.filter(group=>!group.technical);
    const technical=groups.filter(group=>group.technical);
    const render=group=>StevoraAdaptive.renderPhysical(group,state.adaptiveStates,locale,value=>consumerState(value,tr),profileGlyph,renderQuickActions);
    const details=technical.length?'<details class="panel" data-adaptive-diagnostics><summary>'+
      esc(tr("Диагностика и конфигурация","Diagnostics and configuration"))+' ('+technical.length+')</summary>'+
      roomSections(technical,item=>item.area_id,render)+'</details>':"";
    return hdr(title)+toolbar("devices",catalog.rooms)+
      (category==="energy"?'<div data-energy-overview>'+energyOverview(catalog)+'</div>':"")+
      (regular.length?roomSections(regular,item=>item.area_id,render):technical.length?"":empty())+details+
      (category==="energy"?energyHistoryControls(catalog):"");
  }
  function powerState(id,snapshot){
    const value=snapshot?.state,domain=id.split(".")[0];
    if(!value||["unavailable","unknown"].includes(value))return null;
    if(["light","switch","fan","input_boolean","humidifier"].includes(domain))
      return ["on","off"].includes(value)?value==="on":null;
    if(["climate","media_player"].includes(domain))return value!=="off";
    return null;
  }
  function powerSwitchMarkup(on){
    return '<span class="power-switch-label" aria-hidden="true">'+
      esc(on?tr("ВКЛ","ON"):tr("ИЗКЛ","OFF"))+'</span><span class="power-switch-thumb" aria-hidden="true"></span>';
  }
  function quickActions(item) {
    if(!state.connected||item.read_only||item.advanced_child||isTechnicalCapability(item))return [];
    const snapshot=state.adaptiveStates.get(item.entity_id);
    if(!snapshot||["unknown","unavailable"].includes(snapshot.state))return [];
    const domain=item.entity_id.split(".")[0];
    const power=snapshot.state==="off"?"turn_on":"turn_off";
    const primary={
      light:[power],switch:[power],fan:[power],
      media_player:snapshot.state==="off"?["turn_on"]:["media_play_pause","turn_off"],
      climate:[power],cover:snapshot.state==="opening"||snapshot.state==="closing"?["stop_cover"]:
        snapshot.state==="closed"?["open_cover"]:["close_cover"],
      vacuum:snapshot.state==="cleaning"?["pause","return_to_base"]:["start","return_to_base"],
    }[domain]||[];
    const options=primary.flatMap(id=>{
      const action=item.actions?.find(action=>action.id===id&&!action.confirmation_required&&!Object.keys(action.parameters||{}).length);
      return action?[{key:id,action,parameters:{},label:action.labels?.[locale]||id}]:[];
    });
    const target=item.actions?.find(action=>action.id==="temperature");
    const schema=target?.parameters?.temperature;
    const current=snapshot.attributes?.temperature;
    if(domain==="climate"&&!target?.confirmation_required&&schema?.type==="number"&&Object.keys(target.parameters).length===1&&
      [current,schema.min,schema.max,schema.step].every(Number.isFinite)&&schema.step>0){
      const adjusted=[["temperature-down",-1,"−",tr("Намали температурата","Lower temperature")],
        ["temperature-up",1,"+",tr("Повиши температурата","Raise temperature")]];
      for(const [key,direction,label,description] of adjusted){
        const temperature=Number((current+direction*schema.step).toPrecision(12));
        if(temperature>=schema.min&&temperature<=schema.max)
          options.push({key,action:target,parameters:{temperature},label,description});
      }
    }
    return options;
  }
  function renderQuickActions(item) {
    return quickActions(item).map(({key,label,description})=>{
      const name=item.names?.[locale]||item.entity_id;
      const on=powerState(item.entity_id,state.adaptiveStates.get(item.entity_id));
      const power=on!==null&&key===(on?"turn_off":"turn_on");
      return '<button type="button" data-quick-action="'+esc(key)+'" '+(power?
        'class="power-switch" role="switch" aria-checked="'+on+'" ':'')+'aria-label="'+
        esc((description||label)+" · "+name)+'" '+(state.deviceCommands.has(item.entity_id)?" disabled":"")+'>'+
        (power?powerSwitchMarkup(on):esc(label))+'</button>';
    }).join("");
  }
  function updateQuickActions(item) {
    for(const slot of q("#screen").querySelectorAll("[data-quick-capability]")){
      if(slot.dataset.quickCapability!==item.id)continue;
      const markup=renderQuickActions(item);
      if(slot.dataset.renderedActions===markup)continue;
      const focused=slot.contains(document.activeElement);
      slot.innerHTML=markup;
      slot.dataset.renderedActions=markup;
      if(focused)(slot.querySelector("button:not(:disabled)")||slot.previousElementSibling)?.focus();
    }
  }
  async function runQuickAction(button) {
    const id=button.closest("[data-quick-capability]")?.dataset.quickCapability;
    const item=state.adaptiveCatalog?.capabilities.find(candidate=>candidate.id===id);
    const selection=item&&quickActions(item).find(candidate=>candidate.key===button.dataset.quickAction);
    if(!selection||state.deviceCommands.has(item.entity_id))return;
    const {action,parameters}=selection;
    state.deviceCommands.add(item.entity_id);
    button.disabled=true;
    try{
      if(await submitExperienceAction(item,action,parameters,false))
        notice(tr("Командата е приета.","Command accepted."));
    }catch(error){notice(formatError(error),true);}
    finally{
      state.deviceCommands.delete(item.entity_id);
      button.disabled=false;
      updateQuickActions(item);
    }
  }
  function updateAdaptiveReading(id,snapshot){
    const item=state.adaptiveCatalog?.capabilities.find(row=>row.entity_id===id);
    if(!item)return;
    if(snapshot)state.adaptiveStates.set(id,snapshot);else state.adaptiveStates.delete(id);
    const home=state.view==="home";
    if(!home&&!adaptiveView())return;
    if(!home||!orderingHome||orderingHome!==homeOrderKey())updateQuickActions(item);
    const overview=q("[data-energy-overview]");
    if(overview&&item.classification?.category==="energy")overview.innerHTML=energyOverview(state.adaptiveCatalog,home)||(home?empty():"");
    for(const card of q("#screen").querySelectorAll("[data-capability-card]")){
      if(card.dataset.capabilityCard!==item.id)continue;
      card.dataset.liveState=StevoraAdaptive.liveState(snapshot);
      for(const node of card.querySelectorAll("[data-observation]")){
        node.textContent=StevoraAdaptive.reading(item,snapshot,node.dataset.observation,locale,value=>consumerState(value,tr));
      }
    }

  }
  function renderContent(){
    if(state.login || document.body.classList.contains("setup-mode"))return;
    nav();
    let result;
    if(adaptiveView())result=renderAdaptive();
    else switch(state.view){
      case "home":result=home();break;
      case "people":result=presenceView();break;
      case "rooms":result=roomsView();break;
      case "devices":case "lighting":case "climate":case "scenes":case "automations":result=entityScreen(state.view);break;
      case "integrations":result=integrationView();break;
      case "apps":result=appsView();break;
      case "updates":result=state.admin ? hdr(locale==="bg"?"Обновявания":"Update Center",tr("Версии на системата","System versions"))+osUpload()+
        '<div class="cards">'+["/os/info","/core/info","/supervisor/info"].map(path=>{
          const item=state.system[path]||{};
          const labels={"/os/info":tr("Базова OS","Underlying OS"),"/core/info":"Home Assistant Core","/supervisor/info":"Supervisor"};
          return stat(labels[path],item.version||t("unknown"));
        }).join("")+'</div>' : empty(t("notAdmin"));break;
      case "system":result=systemView();break;
      case "backups":result=backupView();break;
      case "users":result=usersView();break;
      case "assist":result=assistView();break;
      case "memory":result=memoryView();break;
      default:result=empty();
    }
    const expanded=new Set([...q("#screen").querySelectorAll("details[data-capability-card][open]")]
      .map(node=>node.dataset.capabilityCard));
    const diagnosticsOpen=q("[data-adaptive-diagnostics]")?.open;
    const openProposals=new Set([...q("#screen").querySelectorAll("details[data-memory-proposal][open]")]
      .map(node=>node.dataset.memoryProposal));
    q("#screen").innerHTML=result;
    if(diagnosticsOpen&&q("[data-adaptive-diagnostics]"))q("[data-adaptive-diagnostics]").open=true;
    for(const node of q("#screen").querySelectorAll("details[data-memory-proposal]")){
      node.open=openProposals.has(node.dataset.memoryProposal);
    }
    for(const node of q("#screen").querySelectorAll("details[data-capability-card]")){
      node.open=expanded.has(node.dataset.capabilityCard);
    }
    const showMap=q("#show-presence-map");if(showMap)showMap.onclick=()=>{mapVisible=true;renderContent();};
    q("#screen").querySelectorAll("[data-presence-map]").forEach(btn=>btn.onclick=()=>{
      const action=btn.dataset.presenceMap;
      if(action==="in")presenceZoomDelta=Math.min(12,presenceZoomDelta+1);
      if(action==="out")presenceZoomDelta=Math.max(-16,presenceZoomDelta-1);
      if(action==="reset"){presenceZoomDelta=0;presencePanX=0;presencePanY=0;}
      if(action==="hide")mapVisible=false;
      renderContent();
    });
    const mapCanvas=q("#presence-map-canvas");
    if(mapCanvas){
      let drag=null;
      mapCanvas.addEventListener("pointerdown",ev=>{
        if(ev.button!==0)return;
        drag={x:ev.clientX,y:ev.clientY};
        mapCanvas.setPointerCapture(ev.pointerId);
      });
      mapCanvas.addEventListener("pointerup",ev=>{
        if(!drag)return;
        const rect=mapCanvas.getBoundingClientRect();
        if(rect.width && rect.height){
          presencePanX-=(ev.clientX-drag.x)*800/rect.width;
          presencePanY-=(ev.clientY-drag.y)*380/rect.height;
        }
        drag=null;renderContent();
      });
      mapCanvas.addEventListener("pointercancel",()=>{drag=null;});
    }
  }
  const requestedView=()=>new URLSearchParams(location.hash.slice(1)).get("view")||"home";
  function viewAvailable(view){
    if(view==="memory")return Boolean(state.admin&&state.connected&&state.memoryHealth);
    const allowed=["updates","people","home","rooms","devices","lighting","climate","scenes","automations","integrations","apps","system","backups","users","assist"];
    return allowed.includes(view) || (view.startsWith("system:") &&
      StevoraAdaptive.categories(state.adaptiveCatalog).has(view.slice(7)));
  }
  function mobileMenu(open,restoreFocus=false){
    const sidebar=q("#sidebar"),menu=q("#menu-toggle");
    sidebar?.classList.toggle("mobile-open",open);
    menu?.setAttribute("aria-expanded",String(open));
    if(open)(sidebar?.querySelector("button[aria-current=page]:not([hidden])")||
      sidebar?.querySelector("button:not([hidden])"))?.focus();
    if(restoreFocus)menu?.focus();
  }
  function setView(view,{fromHistory=false}={}){
    if(!viewAvailable(view))return;
    if(!fromHistory&&requestedView()!==view)
      history.pushState({},"",view==="home"?location.pathname:"#view="+encodeURIComponent(view));
    if(state.view==="assist"&&view!=="assist")state.voice?.end();
    state.view=view;if(view==="people")refreshPeople();state.filter="";state.room="";
    const drawerOpen=q("#sidebar")?.classList.contains("mobile-open");
    mobileMenu(false);
    renderContent();
    if(drawerOpen)q("#screen")?.focus();
    if(["integrations","apps","system","updates","backups","users","memory"].includes(view)&&state.admin){
      notice(t("connecting"));
      loadAdmin(view).then(()=>{notice("");renderContent()}).catch(e=>notice(formatError(e),true));
    }
  }
  async function service(id,action){
    if(!validId(id))throw new Error("Invalid entity id");
    const e=state.entities.find(x=>x.entity_id===id);
    if(!controllable(e))throw new Error("Forbidden by STEVORA Manifest or unavailable entity");
    const domain=id.split(".")[0];
    if(action!=="turn_on"||domain!=="scene")throw new Error("Invalid activation");
    await call({type:"call_service",domain,service:action,target:{entity_id:id}});
    const entities=await call({type:"get_states"});state.entities=(entities||[]).filter(x=>deviceProfile(x.entity_id)&&!backlight(x));renderContent();
  }
  async function submitExperienceAction(capability,operation,parameters={},confirmed=true){
    const installation=state.adaptiveCatalog.installation_id,requestId=uniqueID(),socket=state.ws;
    const receipt=await call({type:"stevora/os/v2/experience/action",schema_version:2,
      installation_id:installation,request_id:requestId,capability_id:capability.id,action_id:operation.id,parameters,confirmed});
    if(state.ws!==socket)return false;
    if(receipt?.installation_id!==installation||receipt.request_id!==requestId||receipt.status!=="accepted")
      throw new Error(tr("Липсва потвърждение от Hub.","The Hub did not acknowledge the command."));
    return true;
  }
  async function automationAction(entityId,actionId){
    const capability=state.adaptiveCatalog?.capabilities.find(item=>item.entity_id===entityId);
    const operation=capability?.actions?.find(item=>item.id===actionId);
    const entity=state.readableAutomations.find(item=>item.entity_id===entityId);
    if(!state.connected||!entity||!operation||state.deviceCommands.has(entityId))return;
    if(!confirm((operation.labels?.[locale]||actionId)+" · "+info(entity)+"?"))return;
    state.deviceCommands.add(entityId);
    renderContent();
    try{
      if(await submitExperienceAction(capability,operation))await loadData();
    }finally{
      state.deviceCommands.delete(entityId);
      renderContent();
    }
  }
  async function addonAction(slugId,action){
    if(!state.admin||!slug(slugId))throw new Error(t("notAdmin"));
    const allowed=["install","start","stop","restart","update","uninstall","logs","options","open"];
    if(!allowed.includes(action))throw new Error("Unknown action");
    if(action==="open"){
      const data=await call({type:"supervisor/ingress/info",slug:slugId}).catch(error=>{
        if(error?.code!=="unknown_command")throw error;
        return supervisor("/addons/"+slugId+"/info");
      });
      if(!data.ingress_url)throw new Error(tr("Добавката няма уеб интерфейс през Ingress.","This app has no Ingress interface."));
      const url=new URL(data.ingress_url,location.origin);
      if(url.origin!==location.origin || !url.pathname.startsWith("/api/hassio_ingress/"))throw new Error("Invalid ingress URL");
      const result=await call({type:"supervisor/ingress/session",slug:slugId}).catch(error=>{
        if(error?.code!=="unknown_command")throw error;
        return supervisor("/ingress/session","POST",{});
      });
      if(typeof result.session!=="string" || !/^[a-zA-Z0-9_+.=/\-]+$/.test(result.session))throw new Error("Invalid ingress session");
      document.cookie="ingress_session="+result.session+";Path=/api/hassio_ingress/;SameSite=Strict"+(location.protocol==="https:"?";Secure":"");
      location.assign(url.href);return;
    }
    if(action==="logs"){
      const data=await coreREST("/api/hassio/addons/"+slugId+"/logs");
      showTextModal("Logs: "+slugId,String(data).slice(-15000));return;
    }
    if(action==="options"){
      const data=await supervisor("/addons/"+slugId+"/info");
      showOptionsModal(slugId,data);return;
    }
    const kind=action==="update"?"/store/addons/"+slugId+"/update":
       action==="install"?"/addons/"+slugId+"/install":
       "/addons/"+slugId+"/"+action;
    const destructive=action==="uninstall"||action==="update"||action==="stop";
    if(destructive){
      const typed=prompt(t("dangerous")+"\n"+slugId+"\nType: "+slugId);
      if(typed!==slugId)return;
    }else if(!confirm(t("confirm")+": "+action+" "+slugId+"?"))return;
    await supervisor(kind,"POST",action==="uninstall"?{remove_config:false}:{});
    await loadAdmin("apps");renderContent();
  }
  function showTextModal(title,text,figure=null){
    const dialog=document.createElement("dialog");
    dialog.className="details-dialog";
    const heading=document.createElement("h2");heading.textContent=title;
    const pre=document.createElement("pre");pre.textContent=text;
    const close=document.createElement("button");close.textContent=tr("Затвори","Close");close.addEventListener("click",()=>dialog.close());
    dialog.append(heading);
    if(figure)dialog.append(figure);
    dialog.append(pre,close);
    dialog.addEventListener("close",()=>dialog.remove());
    document.body.append(dialog);dialog.showModal();
  }
  function showOptionsModal(slugId,data) {
    const original=data.options||{};
    const dialog=document.createElement("dialog");dialog.className="details-dialog flow-dialog";
    const title=document.createElement("h2");title.textContent=(data.name||slugId)+" · "+t("details");
    const form=document.createElement("form");
    const readers=[];
    const schema=Array.isArray(data.schema)?data.schema:Object.entries(data.schema||{}).map(([name,type])=>({name,type}));
    const definitions=new Map(schema.map(field=>[field.name,field]));
    for(const name of new Set([...Object.keys(original),...definitions.keys()])){
      if(!name)continue;
      const value=original[name],spec=definitions.get(name)||{};
      const kind=String(spec.type||"");
      const bool=typeof value==="boolean"||kind==="boolean"||kind==="bool";
      const numeric=typeof value==="number"||["integer","float","int","port"].includes(kind);
      const structured=(value!=null&&typeof value==="object")||["list","schema","dict"].includes(kind);
      const label=document.createElement("label");label.textContent=name+(structured?" (JSON)":"");
      const field=document.createElement(structured?"textarea":"input");
      if(!structured)field.type=bool?"checkbox":numeric?"number":/password|secret|token|key/i.test(name+kind)?"password":"text";
      if(numeric)field.step="any";
      if(bool)field.checked=Boolean(value);
      else field.value=value==null?"":structured?JSON.stringify(value,null,2):String(value);
      let changed=false;field.oninput=()=>{changed=true;};
      readers.push(options=>{
        if(!changed)return;
        options[name]=bool?field.checked:numeric?field.valueAsNumber:structured?JSON.parse(field.value):field.value;
        if(numeric&&!Number.isFinite(options[name]))throw new Error(name);
      });
      label.append(field);form.append(label);
    }
    const error=document.createElement("p");error.setAttribute("role","alert");
    const save=document.createElement("button");save.textContent=t("save");
    const close=document.createElement("button");close.type="button";close.textContent=tr("Затвори","Close");close.onclick=()=>dialog.close();
    form.onsubmit=async event=>{
      event.preventDefault();save.disabled=true;
      try{
        const options={...original};readers.forEach(read=>read(options));
        const validation=await supervisor("/addons/"+slugId+"/options/validate","POST",options);
        if(validation?.valid===false)throw new Error(validation.message||"Invalid options");
        await supervisor("/addons/"+slugId+"/options","POST",{options});
        dialog.close();await loadAdmin("apps");renderContent();
      }catch(e){error.textContent=formatError(e);}finally{save.disabled=false;}
    };
    form.append(save,close);dialog.append(title,form,error);
    dialog.addEventListener("close",()=>dialog.remove());document.body.append(dialog);dialog.showModal();
  }
  async function addIntegration(form){
    if(!state.admin)throw new Error(t("notAdmin"));
    const domain=form.querySelector('input[name="domain"]')?.value.trim();
    if(!/^[a-z0-9_]+$/.test(domain||""))throw new Error("Invalid integration domain");
    await openFlow(domain);
  }
  const tr=(bg,en)=>locale==="bg"?bg:en;
  function confirmNetwork({id,before,after}){
    const originalSocket=state.ws;
    const dialog=document.createElement("dialog"),title=document.createElement("h2");
    const summary=document.createElement("pre"),recovery=document.createElement("p");
    const apply=document.createElement("button"),cancel=document.createElement("button");
    const value=(entry,key)=>Array.isArray(entry[key])?entry[key].join(", "):entry[key];
    title.textContent=tr("Потвърди промяната на IPv4","Confirm IPv4 change")+" · "+id;
    summary.textContent=[
      ["method",tr("Режим","Method")],["address",tr("Адреси","Addresses")],
      ["gateway",tr("Шлюз","Gateway")],["nameservers","DNS"],
    ].map(([key,label])=>label+": "+(value(before,key)||"—")+" → "+(value(after,key)||"—")).join("\n");
    recovery.textContent=tr(
      "Връзката може да прекъсне. Запази старите стойности и осигури локална конзола, преди да приложиш. В конзолата използвай ha network info. Възстанови старите настройки или върни DHCP, ако мрежата го поддържа, с командата по-долу.",
      "The connection may drop. Keep the prior values and ensure local console access before applying. Run ha network info at the console. Restore the prior settings or, if your network supports DHCP, use the command below.");
    const command=document.createElement("pre");
    if(/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(id))command.textContent="ha network update "+id+" --ipv4-method auto";
    apply.textContent=tr("Приложи IPv4","Apply IPv4");
    cancel.textContent=tr("Отказ","Cancel");
    let accepted=false;
    apply.onclick=()=>{accepted=true;dialog.close();};
    cancel.onclick=()=>dialog.close();
    dialog.className="details-dialog";
    dialog.append(title,summary,recovery,command,cancel,apply);
    return new Promise(resolve=>{
      dialog.addEventListener("close",()=>{
        dialog.remove();
        resolve(accepted&&state.admin&&state.connected&&state.ws===originalSocket);
      },{once:true});
      document.body.append(dialog);dialog.showModal();cancel.focus();
    });
  }
  const management=createStevoraManagement({call,supervisor,rest:coreREST,tr,refresh:loadData,currentLanguage:()=>locale,
    report:notice, showResult:showTextModal, confirmNetwork, refreshBackups:async()=>{await loadAdmin("backups");renderContent();},
    setLanguage:value=>{locale=value;sessionStorage.setItem("stevora.lang",value);}});
  async function openFlow(handler,{options=false,entryId,flowId,subentryId}={}){
    if(!state.admin)throw new Error(t("notAdmin"));
    const subentry=Array.isArray(handler);
    const base="/api/config/config_entries/"+(subentry?"subentries/flow":options?"options/flow":"flow");
    const initial=flowId?await coreREST(base+"/"+encodeURIComponent(flowId)):
      await coreREST(base,"POST",{handler,...(entryId?{entry_id:entryId}:{}),...(subentryId?{subentry_id:subentryId}:{})});
    await stevoraFlow({base,initial,title:subentry?handler[1]:options?t("details"):handler,request:coreREST,translate:tr,
      finished:async result=>{
        notice(result.type==="abort"?String(result.reason):t("save"),result.type==="abort");
        await loadAdmin("integrations");renderContent();
      }});
  }
  async function integrationSubentries(entry) {
    const types=entry.supported_subentry_types||{};
    const rows=await call({type:"config_entries/subentries/list",entry_id:entry.entry_id});
    const dialog=document.createElement("dialog");
    dialog.className="details-dialog";
    const title=document.createElement("h2");
    title.textContent=entry.title+" · "+tr("Подзаписи","Subentries");
    const error=document.createElement("p");
    error.setAttribute("role","alert");
    dialog.append(title);
    function button(container,label,run) {
      const element=document.createElement("button");
      element.type="button";element.textContent=label;
      element.onclick=async()=>{
        element.disabled=true;
        try{await run();}
        catch(e){
          if(dialog.open)error.textContent=formatError(e);
          else notice(formatError(e),true);
        }
        finally{element.disabled=false;}
      };
      container.append(element);
    }
    const start=async(type,subentryId)=>{
      await openFlow([entry.entry_id,type],{subentryId});
      dialog.close();
    };
    for(const type of Object.keys(types)){
      button(dialog,tr("Добави ","Add ")+type,()=>start(type));
    }
    for(const row of rows){
      const section=document.createElement("section"),label=document.createElement("h3");
      label.textContent=row.title;
      section.append(label);
      if(types[row.subentry_type]?.supports_reconfigure){
        button(section,tr("Преконфигурирай","Reconfigure"),()=>start(row.subentry_type,row.subentry_id));
      }
      button(section,tr("Премахни","Remove"),async()=>{
        if(!confirm(tr("Премахни ","Remove ")+row.title+"?"))return;
        await call({type:"config_entries/subentries/delete",entry_id:entry.entry_id,subentry_id:row.subentry_id});
        section.remove();
        await loadAdmin("integrations");renderContent();
      });
      dialog.append(section);
    }
    dialog.append(error);
    button(dialog,tr("Затвори","Close"),()=>dialog.close());
    dialog.addEventListener("close",()=>dialog.remove(),{once:true});
    document.body.append(dialog);dialog.showModal();
  }
  async function editAutomation(entityId){
    if(!state.admin)throw new Error(t("notAdmin"));
    let conf,uuid;
    if(entityId){
      if(!validId(entityId)||!entityId.startsWith("automation."))throw new Error("Bad automation");
      const response=await call({type:"automation/config",entity_id:entityId});
      conf=response.config??response;
      uuid=String(conf?.id||"");
      if(!/^[a-zA-Z0-9_-]{1,100}$/.test(uuid))throw new Error("Automation has no editable YAML id");
    }else{
      uuid=uniqueID().replaceAll("-","");
      conf={id:uuid,alias:"New STEVORA automation",description:"",
        triggers:[],conditions:[],actions:[],mode:"single"};
    }
    const dialog=document.createElement("dialog"); dialog.className="details-dialog flow-dialog";
    const form=document.createElement("form");
    const field=(caption,input)=>{const label=document.createElement("label");label.textContent=caption; label.append(input); form.append(label);return input;};
    const pick=(caption,options,initial)=>{
      const input=document.createElement("select");
      input.add(new Option(tr("Избери…","Choose…"),""));
      for(const [value,label] of options)input.add(new Option(label,value));
      input.required=true;input.value=initial||"";return field(caption,input);
    };
    const name=field(tr("Име","Name"),document.createElement("input"));name.required=true;name.value=entityId?conf.alias||"":"";
    const devices=state.entities.filter(e=>isAllowed(e)&&!backlight(e));
    const names=list=>list.map(e=>{const area=entityArea(e),room=(state.stevoraManifest?.rooms||state.areas).find(r=>(r.id||r.area_id)===area);return [e.entity_id,[info(e),room?.name].filter(Boolean).join(" · ")];}).sort((a,b)=>a[1].localeCompare(b[1]));
    let source,to,target,action;
    const triggers=conf.triggers??conf.trigger,actions=conf.actions??conf.action;
    const when=triggers?.[0],then=actions?.[0],command=then?.action??then?.service;
    const simple=Array.isArray(triggers)&&triggers.length===1&&Array.isArray(actions)&&actions.length===1&&
      Object.keys(when||{}).every(k=>["platform","trigger","entity_id","to"].includes(k))&&
      (when?.platform??when?.trigger)==="state"&&["on","off"].includes(when.to)&&typeof when.entity_id==="string"&&
      Object.keys(then||{}).every(k=>["action","service","target"].includes(k))&&Object.keys(then?.target||{}).length===1&&
      typeof then.target.entity_id==="string"&&[then.target.entity_id.split(".")[0]+".turn_on",then.target.entity_id.split(".")[0]+".turn_off"].includes(command);
    if(!entityId||simple){
      source=pick(tr("Когато устройството","When this device"),names(devices.filter(e=>["binary_sensor","switch","light","fan","input_boolean"].includes(e.entity_id.split(".")[0]))));
      to=pick(tr("Премине в състояние","Changes to"),[["on",tr("Включено","On")],["off",tr("Изключено","Off")]]);
      target=pick(tr("Управлявай устройство","Control device"),names(devices.filter(e=>allows(e,"toggle"))));
      action=pick(tr("Действие","Action"),[["turn_on",t("turnOn")],["turn_off",t("turnOff")]]);
      if(simple){source.value=when.entity_id;to.value=when.to;target.value=then.target.entity_id;action.value=command.split(".")[1];}
    }
    const structured=document.createElement("details");
    const summary=document.createElement("summary");
    summary.textContent=tr("Разширен редактор (JSON)","Advanced editor (JSON)");
    const configuration=document.createElement("textarea");
    configuration.rows=16;
    configuration.spellcheck=false;
    configuration.setAttribute("aria-label",summary.textContent);
    const {id: _id, alias: _alias, ...editable}=conf;
    configuration.value=JSON.stringify(editable,null,2);
    structured.append(summary,configuration);
    form.append(structured);
    structured.ontoggle=()=>{
      for(const field of [source,to,target,action].filter(Boolean)){
        field.disabled=structured.open;
        field.parentElement.hidden=structured.open;
      }
    };
    if(entityId&&!simple)structured.open=true;
    const save=document.createElement("button");save.textContent=t("save");form.append(save);
    const err=document.createElement("p");err.setAttribute("role","alert");form.append(err);
    form.onsubmit=async event=>{
      event.preventDefault();if(save.disabled)return;save.disabled=true;
      try{
        const edited=structured.open?JSON.parse(configuration.value):conf;
        if(!edited||Array.isArray(edited)||typeof edited!=="object")throw new Error("Expected an object");
        const cfg={...edited,alias:name.value.trim()};
        delete cfg.id;
        if(!cfg.alias)throw Error();
        if(entityId){const latest=await call({type:"automation/config",entity_id:entityId});if(JSON.stringify(latest.config??latest)!==JSON.stringify(conf))throw Error();}
        if(source&&!structured.open){
          delete cfg.trigger;delete cfg.action;
          if(!source.value||!allows(latestEntity(target.value),"toggle"))throw Error();
          cfg.triggers=[{trigger:"state",entity_id:source.value,to:to.value}];
          cfg.actions=[{action:target.value.split(".")[0]+"."+action.value,target:{entity_id:target.value}}];
        }
        await coreREST("/api/config/automation/config/"+encodeURIComponent(uuid),"POST",cfg);
        dialog.close();notice(tr("Автоматизацията е записана","Automation saved"));
      }catch{err.textContent=tr("Записът е неуспешен. Провери избора и връзката.","Could not save. Check your choices and connection.");}
      finally{save.disabled=false;}
    };
    const cancel=document.createElement("button");cancel.textContent=tr("Отказ","Cancel");cancel.onclick=()=>dialog.close();
    dialog.append(form,cancel);dismissOnBackdrop(dialog);dialog.onclose=()=>dialog.remove();document.body.append(dialog);dialog.showModal();
  }
  async function createBackup(){
    if(!state.admin)throw new Error(t("notAdmin"));
    if(!state.connected||state.backupJob?.status==="running")return;
    if(!confirm(t("confirm")+": "+t("backupCreate")+"?"))return;
    const job={status:"running"},socket=state.ws;
    state.backupJob=job;
    renderContent();
    try{
      const result=await supervisor("/backups/new/full","POST",{name:"STEVORA OS backup"});
      if(state.backupJob!==job)return;
      job.status=result?.slug?"created":"submitted";
      if(socket===state.ws)await loadAdmin("backups");
    }catch(error){
      if(state.backupJob===job)job.status="failed";
      throw error;
    }finally{
      if(state.backupJob===job&&state.view==="backups")renderContent();
    }
  }
  function voiceButton(){
    if(!state.pipeline?.stt_engine)return "";
    if(!navigator.mediaDevices?.getUserMedia)return '<p>'+esc(tr("За микрофон използвай мобилното приложение или HTTPS.","Use the mobile app or HTTPS for microphone access."))+'</p>';
    return '<button data-voice>'+esc(state.voice?tr("Спри записа","Stop recording"):tr("Говори със STEVORA","Speak to STEVORA"))+'</button>';
  }
  async function toggleVoice(){
    if(state.voice){state.voice.stop();return;}
    const ws=state.ws,pipeline=state.pipeline;
    if(!pipeline?.stt_engine||!state.connected)return;
    let stream,context,processor,source,handler,stopped=false,closed=false,timer;
    const stop=()=>{
      stopped=true;
      if(handler!=null&&ws.readyState===WebSocket.OPEN){ws.send(Uint8Array.of(handler));handler=null;}
      if(processor){processor.onaudioprocess=null;processor.disconnect();processor=null;}
      source?.disconnect();source=null;stream?.getTracks().forEach(track=>track.stop());
      if(context && context.state!=="closed")void context.close().catch(()=>{});context=null;
    };
    const end=()=>{closed=true;stop();clearTimeout(timer);if(state.voice===voice){state.voice=null;if(state.view==="assist")renderContent();}};
    const voice={id:null,end,stop,event(ev){
      if(!ev||closed)return;
      const v=ev.data||{};
      if(ev.type==="run-start"){
        handler=v.runner_data?.stt_binary_handler_id;
        if(stopped)stop();
      }
      if(ev.type==="stt-end"){stop();if(v.stt_output?.text)state.messages.push({role:"user",text:v.stt_output.text});}
      if(ev.type==="intent-end"){
        const answer=v.intent_output?.response?.speech?.plain?.speech;
        if(answer)state.messages.push({role:"assistant",text:answer});
      }
      if(ev.type==="tts-end"&&v.tts_output?.url){
        const url=new URL(v.tts_output.url,location.origin);
        if(url.origin===location.origin)new Audio(url.href).play().catch(()=>{});
      }
      if(ev.type==="error"){notice(v.message||v.code||t("error"),true);end();}
      if(ev.type==="run-end")end();
      if(state.view==="assist")renderContent();
    }};
    state.voice=voice;renderContent();
    try{
      stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1}});
      if(closed||stopped||ws!==state.ws||!state.connected){end();return;}
      context=new AudioContext();await context.resume();
      if(closed||stopped){end();return;}
      source=context.createMediaStreamSource(stream);
      processor=context.createScriptProcessor(2048,1,1);
      processor.onaudioprocess=e=>{
        if(handler==null||stopped||ws.readyState!==WebSocket.OPEN)return;
        const samples=e.inputBuffer.getChannelData(0),buf=new ArrayBuffer(1+samples.length*2),view=new DataView(buf);
        view.setUint8(0,handler);
        for(let i=0;i<samples.length;i++)view.setInt16(1+2*i,Math.max(-1,Math.min(1,samples[i]))*(samples[i]<0?32768:32767),true);
        ws.send(buf);
      };
      source.connect(processor);processor.connect(context.destination);
      timer=setTimeout(end,90000);voice.id=state.id;
      await call({type:"assist_pipeline/run",pipeline:pipeline.id,start_stage:"stt",end_stage:pipeline.tts_engine?"tts":"intent",
        input:{sample_rate:context.sampleRate},timeout:60});
    }catch(e){end();throw e;}
  }
  async function chat(message){
    const s=String(message||"").trim().slice(0,500);if(!s)return;
    state.messages.push({role:"user",text:s});
    renderContent();
    let answer;
    try{
      const response=await call({type:"conversation/process",agent_id:state.agent,text:s,language:locale});
      answer=response?.response?.speech?.plain?.speech||t("notSupported");
    }catch(e){answer=formatError(e)}
    state.messages.push({role:"assistant",text:answer});
    state.messages=state.messages.slice(-24);renderContent();
  }
  window.addEventListener("popstate",()=>{
    if(state.connected&&!state.login){
      const view=requestedView();
      setView(viewAvailable(view)?view:"home",{fromHistory:true});
    }
  });
  document.addEventListener("keydown",event=>{
    if(event.key==="Escape"&&q("#sidebar")?.classList.contains("mobile-open")){
      event.preventDefault();
      mobileMenu(false,true);
    }
  });
  document.addEventListener("click",async ev=>{
    const btn=ev.target.closest("button");
    const card=ev.target.closest("[data-detail]");
    if(card&&(!btn||btn===card||btn.hasAttribute("data-open-detail"))){try{await deviceDetails(card.dataset.detail);}catch(e){notice(formatError(e),true);}return;}
    if(!btn)return;
    if(btn.hasAttribute("data-arrange-home")){
      const key=homeOrderKey();
      orderingHome=key&&orderingHome!==key?key:null;
      renderContent();
      q("[data-arrange-home]")?.focus();
      return;
    }
    if(btn.dataset.moveTile){
      const key=homeOrderKey(),id=btn.closest("[data-quick-capability]")?.dataset.quickCapability;
      if(!key||orderingHome!==key)return;
      const order=homeDeviceGroups(state.adaptiveCatalog).map(group=>group.featured.id);
      const index=order.indexOf(id),next=index+Number(btn.dataset.moveTile);
      if(index<0||next<0||next>=order.length)return;
      [order[index],order[next]]=[order[next],order[index]];
      try{localStorage.setItem(key,JSON.stringify(order));}
      catch{notice(tr("Подредбата не може да се запази.","Tile order could not be saved."),true);return;}
      renderContent();
      const slot=[...document.querySelectorAll("[data-quick-capability]")].find(node=>node.dataset.quickCapability===id);
      (slot?.querySelector("button:not(:disabled)")||q("[data-arrange-home]"))?.focus();
      return;
    }
    if(btn.dataset.quickAction){await runQuickAction(btn);return;}
    if(btn.dataset.energyHistory){
      btn.disabled=true;
      try{await showEnergyHistory(btn.dataset.energyHistory);}
      catch(e){notice(tr("Историята не може да се зареди.","History could not be loaded."),true);}
      finally{btn.disabled=false;}
      return;
    }
    if(btn.dataset.physicalDevice){try{openPhysicalDevice(btn.dataset.physicalDevice);}catch(e){notice(formatError(e),true);}return;}
    if(btn.dataset.memoryAction){await memoryAction(btn.dataset.memoryAction,btn.dataset.proposalId);return;}
    if(btn.dataset.exportBackup){
      try{if(state.admin)await management.exportBackup(btn.dataset.exportBackup);}
      catch(e){notice(formatError(e),true);}
      return;
    }
    if(btn.dataset.management){try{await management.run(btn.dataset.management);}catch(e){notice(formatError(e),true);}return;}
    if(btn.hasAttribute("data-voice")){try{await toggleVoice();}catch(e){notice(formatError(e),true);}return;}
    if(btn.hasAttribute("data-update-retry")){await refreshUpdateCenter();return;}
    if(btn.hasAttribute("data-presence-retry")){refreshPeople();return;}
    if(btn.hasAttribute("data-apps-retry")){btn.disabled=true;try{await loadAdmin("apps");}finally{btn.disabled=false;}return;}
    if(btn.hasAttribute("data-backup-retry")){await loadAdmin("backups");renderContent();return;}
    if(btn.hasAttribute("data-update-check")){
      btn.disabled=true;
      try{await updateRequest(null,null,true);await refreshUpdateCenter();}
      catch(e){notice(formatError(e),true);btn.disabled=false;}
      return;
    }
    if(btn.id==="begin-auth"){setup.signIn();return}
    if(btn.id==="logout"){resetSession();showLogin();return}
    if(btn.id==="lang-toggle"){
      locale=locale==="bg"?"en":"bg";sessionStorage.setItem("stevora.lang",locale);
      if(document.body.classList.contains("setup-mode")){nav();await setup.run();}else if(state.connected)await loadData();else renderContent();return;
    }
    if(btn.id==="menu-toggle"){mobileMenu(!q("#sidebar")?.classList.contains("mobile-open"),q("#sidebar")?.classList.contains("mobile-open"));return}
    if(btn.id==="refresh"){if(state.connected)await loadData();return}
    const view=btn.getAttribute("data-view");
    if(view){setView(view);return}
    const area=btn.getAttribute("data-select-room");
    if(area){setView("devices");state.room=area;renderContent();return}
    const automationOperation=btn.dataset.automationAction;
    if(automationOperation){
      try{await automationAction(btn.dataset.automationEntity,automationOperation)}
      catch(e){notice(formatError(e),true)}
      return;
    }
    const entity=btn.getAttribute("data-entity");
    if(entity){
      btn.disabled=true;
      try{await service(entity,btn.getAttribute("data-service"))}
      catch(e){notice(formatError(e),true)}
      finally{btn.disabled=false}
      return;
    }
    const addon=btn.getAttribute("data-addon");
    if(addon){
      btn.disabled=true;
      try{await addonAction(addon,btn.getAttribute("data-addon-action"))}
      catch(e){notice(formatError(e),true)}
      finally{btn.disabled=false}
      return;
    }
    if(btn.hasAttribute("data-automation-new")){
      try{await editAutomation(null)}catch(e){notice(formatError(e),true)}
      return;
    }
    if(btn.hasAttribute("data-automation-edit")){
      try{await editAutomation(btn.getAttribute("data-automation-edit"))}
      catch(e){notice(formatError(e),true)}
      return;
    }
    if(btn.dataset.reconfigure||btn.dataset.resumeFlow){
      try{
        const entry=state.configEntries.find(item=>item.entry_id===btn.dataset.reconfigure);
        if(entry?.supports_reconfigure)await openFlow(entry.domain,{entryId:entry.entry_id});
        else if(btn.dataset.resumeFlow)await openFlow(tr("Настрой интеграция","Set up integration"),{flowId:btn.dataset.resumeFlow});
      }catch(e){notice(formatError(e),true)}
      return;
    }
    if(btn.dataset.options){try{await openFlow(btn.dataset.options,{options:true})}catch(e){notice(formatError(e),true)}return;}
    if(btn.dataset.entry){
      const entry=state.configEntries.find(item=>item.entry_id===btn.dataset.entry);
      if(!entry||!state.admin)return;
      const action=btn.dataset.entryAction;
      btn.disabled=true;
      try{
        if(action==="settings"){
          await management.integrationSettings(entry.entry_id);
          return;
        }
        if(action==="subentries"){
          await integrationSubentries(entry);
          return;
        }
        const path="/api/config/config_entries/entry/"+encodeURIComponent(entry.entry_id);
        let result;
        if(action==="reload")result=await coreREST(path+"/reload","POST");
        if(action==="disable"||action==="enable"){
          if(action==="disable"&&!confirm(tr("Изключи интеграцията ","Disable integration ")+entry.title+"?"))return;
          result=await call({type:"config_entries/disable",entry_id:entry.entry_id,
            disabled_by:action==="disable"?"user":null});
        }
        if(action==="remove"){
          if(!confirm(tr("Премахни интеграцията и нейната конфигурация: ",
            "Remove this integration and its configuration: ")+entry.title+"?"))return;
          result=await coreREST(path,"DELETE");
        }
        if(result?.require_restart)notice(tr("В сила след рестарт на Core.","Takes effect after Core restart."));
        await loadAdmin("integrations");renderContent();
      }catch(error){notice(formatError(error),true);}
      finally{btn.disabled=false;}
      return;
    }
    if(btn.getAttribute("data-safe-action")==="backup-full"){
      try{await createBackup()}catch(e){notice(formatError(e),true)}
    }
  });
  document.addEventListener("change",ev=>{
    const id=ev.target.dataset.memorySelect, data=state.memoryData;
    if(id&&data&&memoryReviewActive(data)&&!data.busy){
      if(ev.target.checked)data.selected.add(id);else data.selected.delete(id);
      const submit=q('[data-memory-action="approve"]:not([data-proposal-id])');
      submit.disabled=!data.selected.size;
      submit.textContent=tr("Одобри избраните","Approve selected")+" ("+data.selected.size+")";
      const select=q('[data-memory-action="select"]');
      select.textContent=data.queue.proposals.filter(item=>item.status==="pending_review"&&item.revision)
        .every(item=>data.selected.has(item.id))?tr("Изчисти избора","Clear selection"):tr("Избери заредените","Select loaded");
      return;
    }
    if(ev.target.matches("[data-room]")){
      state.room=ev.target.value;renderContent();
    }
  });
  document.addEventListener("input",ev=>{
    if(ev.target.matches("[data-search]")){
      const focus=ev.target;
      const pos=focus.selectionStart;
      state.filter=focus.value;renderContent();
      const next=q("[data-search]");if(next){next.focus();next.setSelectionRange(pos,pos)}
    }
  });
  document.addEventListener("submit",async ev=>{
    const form=ev.target.closest("form[data-form]");if(!form)return;
    ev.preventDefault();
    try{
      if(["os-update","os-release"].includes(form.dataset.form)){
        const release=form.dataset.form==="os-release" && state.updateInfo?.downloaded_release;
        const file=form.elements.bundle?.files[0];if(installingUpdate||state.updateError||!state.admin||(!file&&!release)||!confirm(tr("Инсталиране в неактивния системен дял?","Install to the inactive OS slot?")))return;
        const submit=form.querySelector("button");submit.disabled=true;installingUpdate=true;
        try{await updateRequest(file,release);await loadAdmin("updates");renderContent();notice(tr("Пакетът е инсталиран. Рестартирай за активиране.","Package installed. Restart to activate."));}finally{submit.disabled=false;installingUpdate=false;}
      }
      if(form.dataset.form==="memory-search")await searchMemory(form);
      if(form.dataset.form==="assist"){const message=form.querySelector('input[name="message"]').value;await chat(message)}
      if(form.dataset.form==="add-integration")await addIntegration(form);
    }catch(e){notice(formatError(e),true)}
  });
  window.addEventListener("unhandledrejection",event=>{notice(formatError(event.reason),true)});
  if(location.pathname==="/auth/authorize"){
    document.body.classList.add("setup-mode");
    const query=new URLSearchParams(location.search);
    const callback=query.get("redirect_uri");
    // The gateway serves this document only for these exact mobile callbacks.
    if(callback==="homeassistant://auth-callback"||callback==="com.stevora://auth/callback")
      setup.signIn(Object.fromEntries(query));
  }else{
    nav();initAuth().catch(e=>showLogin(formatError(e)));
  }
})();
