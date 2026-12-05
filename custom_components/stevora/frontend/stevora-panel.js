/* STEVORA Home Panel — no external dependencies, local-first HA panel. */
class StevoraHomePanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._hass = null;
    this._manifest = null;
    this._adaptiveCatalog = null;
    this._detailEntity = null;
    this._panelModel = null;
    this._hub = null;
    this._hubError = "";
    this._hubLastUpdated = "";
    this._hubRefreshing = false;
    this._stateSignature = null;
    this._busy = false;
    this._error = "";
    this._mode = "auto";
    this._selectedRoom = "";
    this._language = "bg";
    this._languageOverride = null;
    this._admin = null;
    this._adminError = "";
    this._refreshQueued = false;
    this._view = "home";
    this._wall = false;
    this._renderedView = null;
    this._renderedInstallation = null;
    this._renderedUser = null;
    this._resetEditorValues = false;
    this._chatMessages = [];
    this._chatConversationId = null;
    this._chatBusy = false;
    this._chatError = "";
    this._profileFeedback = null;
    this._registryConnection = null;
    this._registryUnsubs = [];
    this._registryRefreshScheduled = false;
  }

  set hass(value) {
    const old = this._hass;
    this._hass = value;
    const sessionChanged = !!(old && value && (
      (old.connection && value.connection && old.connection !== value.connection) ||
      (old.user?.id && value.user?.id && old.user.id !== value.user.id)
    ));
    if (sessionChanged) {
      this.stopRegistrySubscriptions();
      // Never render a previous home's manifest against the new home's states.
      this._manifest = null;
      this._adaptiveCatalog = null;
      this._detailEntity = null;
      this._panelModel = null;
      this._hub = null;
      this._hubError = "";
      this._hubLastUpdated = "";
      this._hubRefreshing = false;
      this._chatMessages = [];
      this._chatConversationId = null;
      this._chatBusy = false;
      this._chatError = "";
      this._profileFeedback = null;
      this._admin = null;
      this._selectedRoom = "";
      this._stateSignature = null;
      this._mode = "native";
      if (this._busy) this._refreshQueued = true;
      else void this.refresh();
      this.render();
      return;
    }
    if (!old && value) {
      void this.refresh();
      return;
    }
    if (value && this.isConnected && this._mode === "stevora") {
      // Routine HA state ticks must never replace the entire DOM.
      // Genuine registry events and explicit actions update the structure.
      if (this._view !== "settings" && this._view !== "ai") this.patchLiveStates();
    }
  }

  connectedCallback() {
    this.render();
    if (this._mode === "stevora") void this.listenForRegistryChanges();
  }

  disconnectedCallback() { this.stopRegistrySubscriptions(); }

  stopRegistrySubscriptions() {
    for (const unsubscribe of this._registryUnsubs) {
      try { unsubscribe(); } catch (_) { /* HA connection may have closed */ }
    }
    this._registryUnsubs = [];
    this._registryConnection = null;
    this._registryRefreshScheduled = false;
  }

  async listenForRegistryChanges() {
    const connection = this._hass?.connection;
    if (!connection?.subscribeEvents || this._registryConnection === connection) return;
    this.stopRegistrySubscriptions();
    this._registryConnection = connection;
    for (const eventType of ["entity_registry_updated", "device_registry_updated",
                             "area_registry_updated"]) {
      try {
        const unsubscribe = await connection.subscribeEvents(() => {
          if (this._hass?.connection !== connection || !this.isConnected ||
              this._registryRefreshScheduled) return;
          this._registryRefreshScheduled = true;
          Promise.resolve().then(() => {
            this._registryRefreshScheduled = false;
            if (this._hass?.connection !== connection || !this.isConnected) return;
            if (this._busy) { this._refreshQueued = true; return; }
            void this.refresh({silent:true});
          });
        }, eventType);
        if (this._registryConnection !== connection) {
          if (typeof unsubscribe === "function") unsubscribe();
          return;
        }
        if (typeof unsubscribe === "function") this._registryUnsubs.push(unsubscribe);
      } catch (_) {
        // Refresh remains available if a server doesn't publish this event.
      }
    }
  }

  async refresh({silent=false}={}) {
    if (!this._hass || this._busy) return;
    this._busy = true;
    const previousRevision = this._manifest?.revision;
    const previousInstallation = this._manifest?.installation_id;
    let unchanged = false;
    const connection = this._hass.connection;
    const userId = this._hass.user?.id;
    const sessionChanged = () => (
      this._hass?.connection !== connection || this._hass?.user?.id !== userId
    );
    try {
      const locale = this._languageOverride || (this._hass?.language?.startsWith("bg") ? "bg" : "en");
      const manifest = await this._hass.callWS({ type: "stevora/manifest", language: locale });
      if (sessionChanged()) { this._refreshQueued = true; return; }
      const model = await this._hass.callWS({ type: "stevora/panel/generate", language: locale });
      if (sessionChanged()) { this._refreshQueued = true; return; }
      if (model?.installation_id !== manifest?.installation_id ||
          model?.revision !== manifest?.revision) {
        throw new Error("Panel manifest changed during refresh");
      }
      const candidate = await this._hass.callWS({
        type: "stevora/os/v1/capabilities", schema_version: 1, language: locale
      }).catch(() => null);
      if (sessionChanged()) { this._refreshQueued = true; return; }
      const catalog = candidate?.schema_version === 1 &&
        candidate.installation_id === manifest.installation_id &&
        Array.isArray(candidate.capabilities) ? candidate : null;
      unchanged = !!(silent && this._mode === "stevora" &&
        previousInstallation === manifest.installation_id &&
        previousRevision === manifest.revision &&
        this._adaptiveCatalog?.revision === catalog?.revision);
      this._adaptiveCatalog = catalog;
      this._manifest = manifest;
      this._panelModel = model;
      this._language = manifest.preferred_language === "en" ? "en" : "bg";
      this._error = "";
      this._mode = "stevora";
      void this.listenForRegistryChanges();
      try {
        const [rooms, assistants] = await Promise.all([
          this._hass.callWS({type:"stevora/admin/rooms/get"}),
          this._hass.callWS({type:"stevora/admin/assistants/get"})
        ]);
        if (sessionChanged()) { this._refreshQueued = true; return; }
        this._admin = {rooms, assistants};
        this._adminError = "";
      } catch (error) {
        this._admin = null;
        const message = String(error?.message || error);
        this._adminError = /unauthorized|administrator permission/i.test(message) ? "" : message;
      }
      // Home Hub is optional; failing to load it never re-enables old controls.
      // Always verify this request still belongs to the same HA session.
      this._hub = null;
      this._hubError = "";
      if (manifest.modules?.home_hub?.status === "active") {
        try {
          const [status, history, scenes] = await Promise.all([
            this._hass.callWS({type:"stevora/hub/status"}),
            this._hass.callWS({type:"stevora/hub/events",limit:50}),
            this._hass.callWS({type:"stevora/hub/scenes"}),
          ]);
          if (sessionChanged()) { this._refreshQueued = true; return; }
          if ([status, history, scenes].some(item => item.installation_id !== manifest.installation_id))
            throw new Error("Home Hub belongs to another installation");
          let settings = null;
          if (this._admin) {
            settings = await this._hass.callWS({type:"stevora/hub/config/get"});
            if (sessionChanged()) { this._refreshQueued = true; return; }
          }
          this._hub = {status, history, scenes, settings};
          this._hubLastUpdated = new Date().toLocaleTimeString(this._language === "bg" ? "bg-BG" : "en-GB");
        } catch (error) {
          this._hubError = String(error?.message || error);
          this._hubLastUpdated = "";
        }
      }
    } catch (error) {
      this._manifest = null;
      this._adaptiveCatalog = null;
      this._detailEntity = null;
      this._panelModel = null;
      this._hub = null;
      this._admin = null;
      this._mode = "native";
      this._error = String(error?.message || "");
    } finally {
      this._busy = false;
      const queued = this._refreshQueued;
      this._refreshQueued = false;
      if (unchanged && this._mode === "stevora") {
        if (this._view !== "settings" && this._view !== "ai") this.patchLiveStates();
      } else {
        this.render();
      }
      if (queued) void this.refresh({silent:true});
    }
  }

  t(bg, en) { return this._language === "bg" ? bg : en; }
  escape(value) {
    return String(value ?? "").replace(/[&<>"']/g, ch => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[ch]);
  }

  // Preserve expanded accordions, user form edits and scroll across explicit
  // refreshes; keep this state in RAM only and never restore across HA sessions.
  captureUiState() {
    const root = this.shadowRoot;
    const identity = this._manifest?.installation_id || null;
    const user = this._hass?.user?.id || null;
    if (this._renderedView !== this._view ||
        this._renderedInstallation !== identity ||
        this._renderedUser !== user) return null;
    const opened = [...root.querySelectorAll("details[data-editor-key][open]")]
      .map(x => x.getAttribute("data-editor-key"));
    const fields = [...root.querySelectorAll(".v7-manager input, .v7-manager select, .v7-manager textarea")]
      .map(x => ({value: x.value, checked: !!x.checked, tag: x.tagName, type: x.type}));
    const panels = [...root.querySelectorAll(".v7-manager .auditlist")]
      .map(x => x.scrollTop || 0);
    return {opened, fields, panels};
  }

  restoreUiState(saved) {
    if (!saved) return;
    const opened = new Set(saved.opened);
    this.shadowRoot.querySelectorAll("details[data-editor-key]").forEach(x => {
      if (opened.has(x.getAttribute("data-editor-key"))) x.open = true;
    });
    if (!this._resetEditorValues) {
      const controls = [...this.shadowRoot.querySelectorAll(".v7-manager input, .v7-manager select, .v7-manager textarea")];
      if (controls.length === saved.fields.length)
        controls.forEach((x, index) => {
          const old = saved.fields[index];
          if (old.tag !== x.tagName || old.type !== x.type) return;
          if (x.type === "checkbox" || x.type === "radio") x.checked = old.checked;
          else x.value = old.value;
        });
    }
    this.shadowRoot.querySelectorAll(".v7-manager .auditlist").forEach((x, index) => {
      x.scrollTop = saved.panels[index] || 0;
    });
  }


  temperatureUnit() {
    const unit = this._hass?.config?.unit_system?.temperature;
    return unit === "°F" ? "°F" : "°C";
  }

  safeIcon(icon, fallback = "mdi:devices") {
    return typeof icon === "string" && /^mdi:[a-z0-9-]{1,60}$/.test(icon) ? icon : fallback;
  }

  iconGallery() {
    return [
      ["mdi:home","Дом","Home"],["mdi:sofa","Диван","Sofa"],
      ["mdi:bed","Спалня","Bedroom"],["mdi:shower","Баня","Bathroom"],
      ["mdi:lightbulb","Лампа","Lamp"],["mdi:led-strip-variant","LED лента","LED strip"],
      ["mdi:ceiling-light","Таванна лампа","Ceiling light"],["mdi:floor-lamp","Лампион","Floor lamp"],
      ["mdi:fan","Вентилатор","Fan"],["mdi:air-conditioner","Климатик","Air conditioner"],
      ["mdi:thermostat","Термостат","Thermostat"],["mdi:thermometer","Температура","Temperature"],
      ["mdi:water-percent","Влажност","Humidity"],["mdi:water","Вода","Water"],
      ["mdi:power-socket-eu","Контакт","Socket"],["mdi:toggle-switch","Ключ","Switch"],
      ["mdi:television","Телевизор","TV"],["mdi:speaker","Колона","Speaker"],
      ["mdi:robot-vacuum","Робот","Robot"],["mdi:cat","Домашен любимец","Pet"],
      ["mdi:door","Врата","Door"],["mdi:window-shutter","Щора","Cover"],
      ["mdi:lock","Ключалка","Lock"],["mdi:shield-home","Сигурност","Security"],
      ["mdi:motion-sensor","Движение","Motion"],["mdi:camera","Камера","Camera"],
      ["mdi:wifi","Мрежа","Network"],["mdi:router-wireless","Рутер","Router"],
      ["mdi:printer","Принтер","Printer"],["mdi:flash","Енергия","Energy"],
      ["mdi:weather-sunny","Слънце","Sun"],["mdi:weather-night","Нощ","Night"],
    ];
  }

  domainControls(domain) {
    return ({
      light:["toggle","brightness","color","color_temp","effect"],
      switch:["toggle"], fan:["toggle","percentage","preset_mode","oscillate","direction"],
      climate:["temperature","hvac_mode","fan_mode","preset_mode","swing_mode"],
      cover:["open","close","stop","position","tilt"],
      media_player:["play_pause","volume","source"], lock:["lock","unlock"],
      sensor:[], binary_sensor:[],
    })[domain] || [];
  }

  controlLabel(key) {
    const known = {
      toggle:["Включване","Power"], brightness:["Яркост","Brightness"],
      color:["RGB цвят","RGB color"], color_temp:["Бяла светлина","White temperature"],
      effect:["Ефекти","Effects"], temperature:["Температура","Temperature"],
      hvac_mode:["Режим климатик","Climate mode"], fan_mode:["Скорост вентилатор","Fan speed"],
      preset_mode:["Готов режим","Preset"], swing_mode:["Посока въздух","Swing"],
      percentage:["Скорост","Speed"], oscillate:["Осцилация","Oscillation"],
      direction:["Посока","Direction"], open:["Отвори","Open"],
      close:["Затвори","Close"], stop:["Спри","Stop"],
      position:["Позиция","Position"], tilt:["Наклон","Tilt"],
      play_pause:["Пускане / пауза","Play / pause"],
      volume:["Сила на звука","Volume"], source:["Източник","Source"],
      lock:["Заключване","Lock"], unlock:["Отключване","Unlock"],
    };
    return known[key] ? this.t(known[key][0], known[key][1]) : key;
  }

  deviceEditors(config) {
    const entities = config?.entities || [];
    const profiles = config?.device_profiles || {};
    const labels = config?.translations?.entities || {};
    const rooms = config?.rooms || [];
    const categories = [
      ["auto",this.t("Автоматично","Automatic")],
      ["lighting",this.t("Осветление","Lighting")],
      ["switches",this.t("Превключватели","Switches")],
      ["climate",this.t("Климат","Climate")],
      ["fans",this.t("Вентилатори","Fans")],
      ["covers",this.t("Щори","Covers")],
      ["media",this.t("Мултимедия","Media")],
      ["sensors",this.t("Сензори","Sensors")],
      ["binary_sensors",this.t("Индикатори","Indicators")],
      ["locks",this.t("Ключалки","Locks")],
    ];
    const e = value => this.escape(value);
    const title = '<h3>' + this.t("Устройства и персонализация","Devices and personalization") + '</h3>' +
      '<p class="v7-editor-intro">' +
      this.t("Избери устройство, икона и управление без писане на код. Промените засягат само STEVORA.",
        "Choose devices, icons and controls without code. Changes affect STEVORA only.") +
      '</p><div class="v7-editor-search"><ha-icon icon="mdi:magnify"></ha-icon>' +
      '<input type="search" data-device-filter="1" aria-label="' +
      this.t("Търси устройство","Search devices") + '" placeholder="' +
      this.t("Търси по име или тип...","Search by name or type...") + '"/></div>';
    return title + '<div class="auditlist v7-editor-list">' + entities.map(entity => {
      const id = e(entity.entity_id);
      const profile = profiles[entity.entity_id] || {};
      const domain = entity.entity_id.split(".")[0];
      const choices = Array.isArray(entity.available_controls) ?
        entity.available_controls : this.domainControls(domain);
      const mode = !Array.isArray(profile.controls) ? "auto" :
        profile.controls.length ? "custom" : "info";
      const icon = this.safeIcon(profile.icon, this.safeIcon(entity.icon,
        ({light:"mdi:lightbulb",switch:"mdi:toggle-switch",fan:"mdi:fan",
          climate:"mdi:thermostat",cover:"mdi:window-shutter",
          media_player:"mdi:play-circle",sensor:"mdi:gauge",lock:"mdi:lock"})[domain] || "mdi:devices"));
      const option = (value, text, current) => '<option value="' + e(value) + '"' +
        (current === value ? " selected" : "") + '>' + e(text) + '</option>';
      const showLabel = this.t("Персонализирай устройството","Customize device");
      const translations = labels[entity.entity_id] || {};
      const verification = this._profileFeedback?.entity_id === entity.entity_id ?
        this._profileFeedback.result : null;
      const reason = verification?.reason || entity.reason || "unknown";
      const included = verification ? verification.included : entity.included;
      const place = verification?.area_id || entity.area_id;
      const reasonLabels = {
        unassigned: this.t("Няма стая. Избери помещение или разреши неприписаните устройства.","No room. Choose a room or enable unassigned devices."),
        outside_selected_rooms: this.t("Извън избраните помещения. Избери разрешено помещение.","Outside selected rooms. Choose an enabled room."),
        explicitly_excluded: this.t("Изключено е във Visibility. Смени на Default или Include.","Excluded by Visibility. Change to Default or Include."),
        hidden: this.t("Устройството е скрито в Home Assistant.","Device is hidden in Home Assistant."),
        disabled: this.t("Устройството е деактивирано в Home Assistant.","Device is disabled in Home Assistant."),
        unsupported_domain: this.t("Типът не се поддържа.","Entity domain is unsupported."),
        backlight: this.t("Подсветките са изключени от STEVORA.","Backlights are excluded from STEVORA."),
        not_discovered: this.t("Устройството не е открито в manifest.","Device not found in manifest."),
      };
      const showLighting = profile.display_category === "lighting";
      const success = verification ? verification.in_lighting :
        showLighting && included;
      const statusText = success ?
        this.t("Потвърдено в Осветление","Verified in Lighting") :
        (showLighting && included ?
          this.t("Включено в панела","Included in panel") :
          reasonLabels[reason] || (included ?
            this.t("Налично в STEVORA","Available in STEVORA") :
            this.t("Не е включено в панела","Not included in the panel")));
      const statusClass = (showLighting && !success) || !included ? "warning" : "ok";
      return '<details class="v7-device-editor" data-editor-key="device:' + id + '">' +
        '<summary><span class="v7-editor-device-icon"><ha-icon icon="' + e(icon) + '"></ha-icon></span>' +
        '<span class="v7-editor-title"><strong>' + e(entity.name) + '</strong><small>' +
        showLabel + '</small></span><span class="v7-editor-chevron">⌄</span></summary>' +
        '<div class="v7-editor-body">' +
        '<div class="v7-editor-field"><label>' + this.t("Име в STEVORA","Display name") + '</label>' +
        '<input data-profile-name="' + id + '" value="' + e(profile.name || "") + '" placeholder="' +
        e(entity.name) + '"/></div>' +
        '<div class="v7-editor-field"><label>' + this.t("Икона","Icon") + '</label>' +
        '<input type="hidden" data-profile-icon="' + id + '" value="' + e(profile.icon || "") + '"/>' +
        '<button type="button" class="v7-icon-trigger" data-icon-open="' + id + '">' +
        '<ha-icon icon="' + e(icon) + '"></ha-icon><span>' +
        this.t("Избери икона","Choose an icon") + '</span><span>⌄</span></button>' +
        '<div class="v7-icon-picker" data-icon-panel="' + id + '" hidden>' +
        '<input type="search" data-icon-search="' + id + '" placeholder="' +
        this.t("Търси лампа, вентилатор, климатик...","Find lamp, fan, climate...") + '"/>' +
        '<div class="v7-icon-grid" data-icon-grid="' + id + '"></div></div></div>' +
        '<div class="v7-editor-columns">' +
        '<div class="v7-editor-field"><label>' + this.t("Тип в STEVORA","STEVORA category") + '</label>' +
        '<select data-profile-display-category="' + id + '">' +
        categories.map(([key,label])=>option(key,label,profile.display_category||"auto")).join("") +
        '</select><small class="v7-muted">' +
        this.t("Категорията променя подредбата, но не функциите на устройството.",
          "Categories change placement, not actual HA device capabilities.") +
        '</small></div>' +
        '<div class="v7-editor-field"><label>' + this.t("Стил на картата","Card style") + '</label>' +
        '<select data-profile-layout="' + id + '">' +
        option("compact",this.t("Компактен","Compact"),profile.layout || "compact") +
        option("expanded",this.t("Разширен","Expanded"),profile.layout || "compact") +
        option("info",this.t("Само информация","Information only"),profile.layout || "compact") +
        '</select></div>' +
        '<div class="v7-editor-field"><label>' + this.t("Помещение","Room") + '</label>' +
        '<select data-profile-area="' + id + '">' +
        option("",this.t("Автоматично","Automatic"),profile.area_id || "") +
        rooms.filter(room => room.id !== "__stevora_unassigned__").map(room =>
          option(room.id,room.name,profile.area_id)).join("") +
        '</select></div></div>' +
        '<div class="v7-editor-field"><label>' + this.t("Контроли","Controls") + '</label>' +
        '<select data-profile-control-mode="' + id + '">' +
        option("auto",this.t("Автоматични според устройството","Automatic for device"),mode) +
        option("info",this.t("Без управление","View only"),mode) +
        option("custom",this.t("Избери ръчно","Choose controls"),mode) +
        '</select>' +
        '<div class="v7-editor-controls" data-control-grid="' + id + '"' +
        (mode !== "custom" ? " hidden" : "") + '>' +
        choices.map(key => '<label class="v7-toggle-pill"><input type="checkbox" value="' + key +
          '" data-control-for="' + id + '"' +
          ((profile.controls || []).includes(key) ? " checked" : "") +
          '/><span>' + e(this.controlLabel(key)) + '</span></label>').join("") +
        '</div></div>' +
        '<details class="v7-editor-advanced" data-editor-key="advanced:' + id + '">' +
        '<summary>' + this.t("Разширени настройки","Advanced options") + '</summary>' +
        '<div class="v7-editor-field"><label>' +
        this.t("Ограничи до HA потребители (ID)","Restrict to HA user IDs") + '</label>' +
        '<input data-profile-users="' + id + '" value="' +
        e((profile.user_ids || []).join(",")) + '"/></div>' +
        '<div class="v7-editor-field"><label>' + this.t("Име на български","Bulgarian name") + '</label>' +
        '<input data-translation-entity-bg="' + id + '" value="' + e(translations.bg || "") + '"/></div>' +
        '<div class="v7-editor-field"><label>' + this.t("Име на английски","English name") + '</label>' +
        '<input data-translation-entity-en="' + id + '" value="' + e(translations.en || "") + '"/></div>' +
        '<button type="button" class="v7-action subtle" data-translation-save-entity="' + id + '">' +
        this.t("Запази BG/EN","Save BG/EN") + '</button>' +
        '<small class="v7-editor-id">' + id + '</small></details>' +
        '<div class="v7-profile-status ' + statusClass + '" role="status">' +
        '<ha-icon icon="' + (statusClass === "ok" ? "mdi:check-circle-outline" : "mdi:alert-circle-outline") +
        '"></ha-icon><span>' + e(statusText) +
        (place ? ' · ' + e(rooms.find(r=>r.id === place)?.name || place) : '') +
        '</span></div>' +
        '<button type="button" class="v7-action v7-editor-save" data-profile-save="' + id + '">' +
        this.t("Запази устройството","Save device") + '</button></div></details>';
    }).join("") + '</div>';
  }


  async sendAssist(text) {
    const message = String(text || "").trim().slice(0, 1000);
    if (!message || this._chatBusy || this._mode !== "stevora" ||
        !this._manifest || !this._hass?.callWS) return;
    const connection = this._hass.connection;
    const userId = this._hass.user?.id;
    const installationId = this._manifest.installation_id;
    const stillHere = () => this._hass?.connection === connection &&
      this._hass?.user?.id === userId &&
      this._manifest?.installation_id === installationId &&
      this._mode === "stevora";
    this._chatBusy = true;
    this._chatError = "";
    this._chatMessages.push({role:"user",text:message});
    this._chatMessages = this._chatMessages.slice(-30);
    this.render();
    try {
      // Native HA conversation WebSocket uses the authenticated user's
      // context and configured Assist conversation agent. No STEVORA tokens.
      const request = {type:"conversation/process",text:message,
        language:this._language === "bg" ? "bg" : "en"};
      if (this._chatConversationId) request.conversation_id = this._chatConversationId;
      const answer = await this._hass.callWS(request);
      if (!stillHere()) return;
      const output = answer?.response?.speech?.plain?.speech;
      const failure = answer?.response?.response_type === "error";
      const responseText = typeof output === "string" && output.trim() ?
        output.trim() : failure
          ? this.t("Assist не успя да обработи заявката. Провери избрания разговорен агент.",
                   "Assist could not process the request. Check your conversation agent.")
          : this.t("Assist не върна текстов отговор.","Assist returned no text response.");
      if (typeof answer?.conversation_id === "string" && answer.conversation_id)
        this._chatConversationId = answer.conversation_id;
      this._chatMessages.push({role:"assistant",text:responseText});
      this._chatMessages = this._chatMessages.slice(-30);
    } catch(error) {
      if (!stillHere()) return;
      this._chatError = String(error?.message || error);
      this._chatMessages.push({role:"assistant",text:
        this.t("В момента няма достъпен Home Assistant разговорен агент. Активирай Assist/Conversation в тази HA инсталация.",
               "No Home Assistant conversation agent is available. Enable Assist/Conversation on this HA server.")});
    } finally {
      if (stillHere()) {
        this._chatBusy = false;
        this.render();
      }
    }
  }

  renderAssistChat() {
    const e = value => this.escape(value);
    const prompt = (bg,en) => '<button type="button" class="v7-chat-prompt" data-assist-prompt="' +
      e(this.t(bg,en)) + '">' + e(this.t(bg,en)) + '</button>';
    const conversation = this._chatMessages.length
      ? this._chatMessages.map(item => '<div class="v7-chat-message ' +
          (item.role === "user" ? "from-user" : "from-assist") + '">' +
          '<span class="v7-chat-speaker">' +
          (item.role === "user" ? this.t("Ти","You") : "Home Assistant Assist") +
          '</span><p>' + e(item.text) + '</p></div>').join("")
      : '<div class="v7-chat-welcome"><ha-icon icon="mdi:robot-happy-outline"></ha-icon>' +
        '<h3>' + this.t("Как мога да ти помогна?","How can I help?") + '</h3>' +
        '<p>' + this.t("Използвай вградения Home Assistant Assist — Hey Stevora не е необходим.",
          "Chat with built-in Home Assistant Assist. Hey Stevora is optional.") + '</p>' +
        '<div class="v7-chat-suggestions">' +
        prompt("Кои светлини са включени?","Which lights are on?") +
        prompt("Каква е температурата?","What is the temperature?") +
        '</div></div>';
    return '<section class="v7-card v7-chat">' +
      '<header class="v7-chat-head"><span class="v7-editor-device-icon"><ha-icon icon="mdi:robot-happy-outline"></ha-icon></span>' +
      '<div><strong>Home Assistant Assist</strong><small>' +
      this.t("Разговор с текущата инсталация","Chat with your current installation") +
      '</small></div><button type="button" class="v7-action subtle" id="v7-chat-clear">' +
      this.t("Нов разговор","New chat") + '</button></header>' +
      '<div class="v7-chat-feed" role="log" aria-live="polite">' + conversation +
      (this._chatBusy ? '<div class="v7-chat-typing">' +
        this.t("Assist отговаря…","Assist is responding…") + '</div>' : '') +
      '</div>' +
      (this._chatError ? '<p class="v7-chat-error" role="alert">' +
        e(this._chatError) + '</p>' : '') +
      '<form id="v7-chat-form" class="v7-chat-compose">' +
      '<label for="v7-chat-input">' +
      this.t("Напиши команда или въпрос","Write a command or question") + '</label>' +
      '<textarea id="v7-chat-input" rows="2" maxlength="1000" placeholder="' +
      this.t("Например: Включи осветлението в кухнята","For example: Turn on the kitchen lights") +
      '" ' + (this._chatBusy ? "disabled" : "") + '></textarea>' +
      '<button type="submit" class="v7-action" ' + (this._chatBusy ? "disabled" : "") +
      '><ha-icon icon="mdi:send"></ha-icon> ' +
      this.t("Изпрати","Send") + '</button></form>' +
      '<p class="v7-chat-privacy">' + this.t(
        "Използва HA разрешенията и избрания разговорен агент. Историята на този панел не се записва в браузъра.",
        "Uses HA permissions and your configured conversation agent. Panel chat history is not stored in your browser.") +
      '</p></section>';
  }


  nativeStateLabel(state, domain) {
    if (!state || ["unknown","unavailable"].includes(state.state))
      return this.t("Недостъпно","Unavailable");
    const raw = state.state;
    const localized = {
      on:["Включено","On"],off:["Изключено","Off"],
      open:["Отворено","Open"],closed:["Затворено","Closed"],
      opening:["Отваря се","Opening"],closing:["Затваря се","Closing"],
      locked:["Заключено","Locked"],unlocked:["Отключено","Unlocked"],
      heat:["Отопление","Heating"],cool:["Охлаждане","Cooling"],
      auto:["Автоматично","Auto"],idle:["В готовност","Idle"],
      playing:["Възпроизвежда","Playing"],paused:["Пауза","Paused"],
      home:["Вкъщи","Home"],away:["Извън дома","Away"],
    };
    const unit = String(state.attributes?.unit_of_measurement || "");
    if (domain === "sensor" && unit) return String(raw) + " " + unit;
    return localized[raw] ? this.t(...localized[raw]) : String(raw);
  }

  supportedControls(card) {
    // State capabilities are the source of truth, not visual category.
    const entity = this._hass?.states?.[card.entity_id];
    const attrs = entity?.attributes || {};
    const features = Number.isInteger(attrs.supported_features) ?
      attrs.supported_features : null;
    const flag = value => features !== null && Boolean(features & value);
    const list = key => Array.isArray(attrs[key]) && attrs[key].length > 0;
    const present = key => attrs[key] !== undefined && attrs[key] !== null;
    const domain = card.domain;
    const controls = [];
    if (domain === "switch") controls.push("toggle");
    if (domain === "light") {
      controls.push("toggle");
      const modes = attrs.supported_color_modes || [];
      if (modes.some(m => ["brightness","color_temp","hs","rgb","rgbw","rgbww","xy","white"].includes(m)) ||
          (!modes.length && present("brightness"))) controls.push("brightness");
      if (modes.some(m => ["hs","rgb","rgbw","rgbww","xy"].includes(m))) controls.push("color");
      if (modes.includes("color_temp") || present("min_color_temp_kelvin")) controls.push("color_temp");
      if (flag(4) && list("effect_list")) controls.push("effect");
    }
    if (domain === "fan") {
      controls.push("toggle");
      if (flag(1) || (features === null && present("percentage"))) controls.push("percentage");
      if (flag(2)) controls.push("oscillate");
      if (flag(4)) controls.push("direction");
      if (flag(8) && list("preset_modes")) controls.push("preset_mode");
    }
    if (domain === "climate") {
      if (list("hvac_modes")) controls.push("hvac_mode");
      if (flag(1) || (features === null && present("temperature"))) controls.push("temperature");
      if (flag(8) && list("fan_modes")) controls.push("fan_mode");
      if (flag(16) && list("preset_modes")) controls.push("preset_mode");
      if (flag(32) && list("swing_modes")) controls.push("swing_mode");
    }
    if (domain === "cover") {
      const allowedFlags = {open:1,close:2,position:4,stop:8,tilt:128};
      for (const [key,value] of Object.entries(allowedFlags))
        if (flag(value) || features === null && (card.controls || []).includes(key))
          controls.push(key);
    }
    if (domain === "media_player") {
      if (flag(1) || flag(16384) || features === null && (card.controls || []).includes("play_pause"))
        controls.push("play_pause");
      if (flag(4)) controls.push("volume");
      if (flag(2048) && list("source_list")) controls.push("source");
    }
    // Allow explicit state capability filtering when server publishes metadata;
    // older HA mocks with no feature declaration may use projected capability.
    const projected = Array.isArray(card.available_controls) ?
      card.available_controls : card.controls || [];
    return controls.filter(key => projected.includes(key));
  }

  climateTelemetry(card) {
    const state = this._hass?.states?.[card?.entity_id];
    const attrs = state?.attributes || {};
    const cards = (this._panelModel?.sections || []).flatMap(room =>
      (room.cards || []).map(item => ({...item,roomId:room.id})));
    const roomId = card?.roomId || cards.find(item => item.entity_id === card?.entity_id)?.roomId;
    const roomSensor = kind => cards.find(item =>
      item.roomId === roomId && item.domain === "sensor" &&
      this._hass?.states?.[item.entity_id]?.attributes?.device_class === kind &&
      !["unknown","unavailable"].includes(this._hass?.states?.[item.entity_id]?.state));
    const sensorTemp = roomSensor("temperature");
    const sample = sensorTemp && this._hass?.states?.[sensorTemp.entity_id];
    const sensorUnit = sample?.attributes?.unit_of_measurement;
    const sensorNumber = Number(sample?.state);
    const unit = this.temperatureUnit();
    const normalized = !sample || !Number.isFinite(sensorNumber) ? NaN :
      sensorUnit === unit || (unit === "°C" && sensorUnit === "C") ? sensorNumber :
      sensorUnit === "°F" && unit === "°C" ? (sensorNumber - 32) * 5 / 9 :
      sensorUnit === "°C" && unit === "°F" ? (sensorNumber * 9 / 5 + 32) : NaN;
    const fromDevice = attrs.current_temperature == null ? NaN : Number(attrs.current_temperature);
    const current = Number.isFinite(normalized) ? normalized : fromDevice;
    const humiditySensor = roomSensor("humidity");
    const humiditySample = humiditySensor && this._hass?.states?.[humiditySensor.entity_id];
    const humidityNumber = Number(humiditySample?.state);
    const fromDeviceHumidity = attrs.current_humidity == null ? NaN : Number(attrs.current_humidity);
    const humidity = Number.isFinite(humidityNumber) ? humidityNumber : fromDeviceHumidity;
    const target = attrs.temperature == null ? NaN : Number(attrs.temperature);
    return {state,attrs,current,target,humidity,unit};
  }

  adaptiveRoomName(room) {
    const entry = this._adaptiveCatalog?.rooms?.find(item => item.id === room.id);
    return entry?.translations?.[this._language] || entry?.name || room.name;
  }

  adaptiveCapability(id) {
    return this._adaptiveCatalog?.capabilities.find(item => item.entity_id === id);
  }

  adaptiveManagers() {
    const catalog = this._adaptiveCatalog;
    if (!catalog?.management) return "";
    const e = value => this.escape(value);
    const names = new Map(catalog.capabilities.map(item =>
      [item.id, item.names?.[this._language] || item.entity_id]));
    const categories = Object.entries(catalog.management.categories);
    return '<details class="audit" data-editor-key="capability-groups"><summary>' +
      this.t("Категории и групи", "Categories and groups") + '</summary>' +
      catalog.devices.map(device => {
        const saved = device.override || {};
        return '<form data-adaptive-group="' + e(device.id) + '"><strong>' +
          e(device.capability_ids.map(id => names.get(id)).filter(Boolean).join(", ")) +
          '</strong><label>' + this.t("Категория", "Category") +
          '<select name="category"><option value="">' + this.t("Автоматично", "Automatic") + '</option>' +
          categories.map(([id, labels]) => '<option value="' + e(id) + '"' +
            (saved.category === id ? ' selected' : '') + '>' + e(labels[this._language] || id) + '</option>').join("") +
          '</select></label><label>' + this.t("Група", "Group") +
          '<input name="group" maxlength="64" pattern="[a-z0-9][a-z0-9_\\-]{0,63}" value="' +
          e(saved.group || "") + '"></label><button>' + this.t("Запази", "Save") + '</button></form>';
      }).join("") + '</details>';
  }

  nativeDeviceDetails(card) {
    const item = this.adaptiveCapability(card.entity_id);
    const snapshot = this._hass?.states?.[card.entity_id];
    const e = value => this.escape(value);
    const measurements = (item?.measurements || []).filter(key => key !== "state")
      .map(key => [key, snapshot?.attributes?.[key]])
      .filter(([, value]) => ["number", "string", "boolean"].includes(typeof value));
    const actions = snapshot && snapshot.state !== "unavailable" ? (item?.actions || []) : [];
    const forms = actions.map(action => {
      const fields = Object.entries(action.parameters || {}).map(([key, field]) => {
        if (field.type === "enum") return '<label>' + e(key) + '<select required name="' + e(key) +
          '"><option value="">—</option>' + field.options.map(value =>
            '<option value="' + e(value) + '">' + e(value) + '</option>').join("") + '</select></label>';
        if (field.type === "secret") return '<label>' + e(this.t("Код на алармата", "Alarm code")) +
          '<input required type="password" autocomplete="off" name="' + e(key) + '"' +
          (field.digits_only ? ' inputmode="numeric" pattern="[0-9]+"' : '') + '></label>';
        if (!["number", "integer"].includes(field.type)) return null;
        return '<label>' + e(key) + '<input required type="number" name="' + e(key) + '" min="' +
          e(field.min) + '" max="' + e(field.max) + '" step="' +
          e(field.type === "integer" ? 1 : "any") + '"></label>';
      });
      if (fields.includes(null)) return "";
      return '<form data-adaptive-action="' + e(action.id) + '" data-entity="' + e(card.entity_id) +
        '">' + fields.join("") + '<button>' + e(action.labels?.[this._language] || action.id) + '</button></form>';
    });
    return '<section class="v7-card" data-adaptive-detail="' + e(card.entity_id) + '"><strong>' +
      e(this.adaptiveName(card)) + '</strong> · <span data-adaptive-state>' +
      e(this.nativeStateLabel(snapshot, card.domain)) + '</span>' +
      '<dl>' + measurements.map(([key, value]) => '<dt>' + e(key) +
        '</dt><dd data-adaptive-reading="' + e(key) + '">' + e(value) + '</dd>').join("") +
      '</dl>' + forms.join("") + '</section>';
  }

  adaptiveName(card) {
    const capability = this.adaptiveCapability(card.entity_id);
    return capability?.names?.[this._language] || card.name;
  }

  renderClimateCenter(card, summaryOnly = false) {
    if (!card) return '<section class="v7-card v7-climate">' +
      this.t("Няма климатично устройство","No climate device") + '</section>';
    const info = this.climateTelemetry(card);
    const {state,attrs,current,target,humidity,unit} = info;
    const e = value => this.escape(value);
    const id = e(card.entity_id);
    const online = state && !["unavailable","unknown"].includes(state.state);
    const controls = online && card.layout !== "info" &&
      this._manifest?.controllable_entities?.includes(card.entity_id) ?
      this.supportedControls(card).filter(x => (card.controls || []).includes(x)) : [];
    const can = key => controls.includes(key);
    const tempLabel = Number.isFinite(current) ? current.toFixed(1) : "—";
    const targetLabel = Number.isFinite(target) ? target.toFixed(0) : "—";
    const humidityLabel = Number.isFinite(humidity) ? humidity.toFixed(0) + "%" : "—";
    const mode = this.nativeStateLabel(state,"climate");
    const selection = (control,attr,serviceLabel) => {
      const values = attrs[attr];
      if (summaryOnly || !can(control) || !Array.isArray(values) || !values.length) return "";
      const currentValue = control === "hvac_mode" ? state?.state :
        attrs[control] || "";
      return '<label class="v7-climate-picker"><span>' + this.t(...serviceLabel) +
        '</span><select data-climate-select="' + control + '" data-id="' + id + '">' +
        values.map(value => '<option value="' + e(value) + '"' +
          (value === currentValue ? " selected" : "") + '>' +
          e(String(value).replaceAll("_"," ")) + '</option>').join("") +
        '</select></label>';
    };
    const meter = Number.isFinite(target) ? Math.max(0,Math.min(100,
      (target - (Number(attrs.min_temp) || 16)) /
      Math.max(1,(Number(attrs.max_temp) || 30) - (Number(attrs.min_temp) || 16)) * 100
    )) : 0;
    return '<section class="v7-card v7-climate-center' +
      (summaryOnly ? ' is-summary' : '') + '" data-live-climate="' + id + '">' +
      '<div class="v7-climate-top"><span class="v7-climate-device-icon">' +
      '<ha-icon icon="mdi:air-conditioner"></ha-icon></span><div class="v7-climate-title">' +
      '<strong>' + e(this.adaptiveName(card)) + '</strong><small>' + e(mode) + '</small></div>' +
      '<span class="v7-climate-status">' +
      (online ? this.t("На линия","Online") : this.t("Недостъпно","Unavailable")) +
      '</span></div>' +
      '<div class="v7-climate-dashboard">' +
      '<div class="v7-climate-ring" style="--climate-fill:' + meter + '%">' +
      '<div class="v7-climate-ring-inner"><span class="v7-climate-caption">' +
      this.t("В стаята","Room temp") + '</span><div class="v7-climate-large">' +
      e(tempLabel) + '<small>' + unit + '</small></div></div></div>' +
      '<div class="v7-climate-reading">' +
      '<div class="v7-climate-reading-item"><span>' + this.t("Зададена","Target") +
      '</span><strong>' + e(targetLabel) + unit + '</strong></div>' +
      '<div class="v7-climate-reading-item"><span>' + this.t("Влажност","Humidity") +
      '</span><strong>' + e(humidityLabel) + '</strong></div>' +
      '<div class="v7-climate-reading-item"><span>' + this.t("Режим","Mode") +
      '</span><strong>' + e(mode) + '</strong></div></div></div>' +
      (summaryOnly ?
        '<button type="button" class="v7-action subtle" data-view="climate">' +
        this.t("Отвори Climate Center","Open Climate Center") + '</button>' :
        '<div class="v7-climate-controls">' +
          (can("temperature") && Number.isFinite(target) ?
          '<div class="v7-climate-adjust"><span>' + this.t("Зададена температура","Target temperature") +
          '</span><div class="v7-climate-adjust-buttons">' +
          '<button class="v7-action" type="button" data-action="temperature-down" data-id="' + id +
          '" aria-label="' + this.t("Намали с 1 градус","Decrease by one degree") +
          '"><ha-icon icon="mdi:minus"></ha-icon></button>' +
          '<strong>' + e(targetLabel) + unit + '</strong>' +
          '<button class="v7-action" type="button" data-action="temperature-up" data-id="' + id +
          '" aria-label="' + this.t("Увеличи с 1 градус","Increase by one degree") +
          '"><ha-icon icon="mdi:plus"></ha-icon></button></div></div>' : '') +
          '<div class="v7-climate-modes">' +
          selection("hvac_mode","hvac_modes",["Работен режим","Operating mode"]) +
          selection("fan_mode","fan_modes",["Скорост на въздуха","Fan mode"]) +
          selection("preset_mode","preset_modes",["Режим","Preset"]) +
          selection("swing_mode","swing_modes",["Посока на струята","Swing mode"]) +
          '</div>' +
          ((card.layout !== "info" && controls.length) ?
            '<button type="button" class="v7-action subtle" data-action="details" data-id="' + id +
            '">' + this.t("Още настройки","More options") + '</button>' : '') +
          '</div>') + '</section>';
  }

  renderAdvancedControls(card, allowed, attrs) {
    // Lists and ranges come exclusively from the authenticated HA state.
    const id = this.escape(card.entity_id);
    const allow = key => allowed.includes(key);
    const e = value => this.escape(value);
    const inputs = [];
    const select = (control,values,active,bg,en) => {
      if (!allow(control) || !Array.isArray(values) || !values.length) return;
      inputs.push('<label class="v7-native-field"><span>' + this.t(bg,en) +
        '</span><select data-native-select="' + control + '" data-id="' + id + '">' +
        values.map(value => '<option value="' + e(value) + '"' +
          (String(value) === String(active) ? " selected" : "") + '>' +
          e(String(value).replaceAll("_"," ")) + '</option>').join("") +
        '</select></label>');
    };
    const range = (control,min,max,value,step,bg,en) => {
      if (!allow(control) || !Number.isFinite(value) || !Number.isFinite(min) ||
          !Number.isFinite(max) || max <= min) return;
      inputs.push('<label class="v7-native-field"><span>' + this.t(bg,en) +
        ' <strong>' + e(Math.round(value)) + '</strong></span>' +
        '<input type="range" min="' + e(min) + '" max="' + e(max) +
        '" step="' + e(step) + '" value="' + e(Math.min(max,Math.max(min,value))) +
        '" data-native-range="' + control + '" data-id="' + id + '"/></label>');
    };
    if (card.domain === "light") {
      range("color_temp",
        Number(attrs.min_color_temp_kelvin || 2000),
        Number(attrs.max_color_temp_kelvin || 6500),
        Number(attrs.color_temp_kelvin || NaN),100,
        "Топлина на светлината (K)","White temperature (K)");
      select("effect",attrs.effect_list,attrs.effect,"Ефекти","Effects");
    }
    if (card.domain === "fan") {
      select("preset_mode",attrs.preset_modes,attrs.preset_mode,"Режим","Preset");
      if (allow("oscillate")) inputs.push('<label class="v7-native-check"><input type="checkbox" ' +
        (attrs.oscillating ? "checked" : "") + ' data-native-check="oscillate" data-id="' + id +
        '"/> ' + this.t("Осцилация","Oscillation") + '</label>');
      select("direction",["forward","reverse"],attrs.direction,"Посока","Direction");
    }
    if (card.domain === "climate") {
      select("hvac_mode",attrs.hvac_modes,this._hass?.states?.[card.entity_id]?.state,
        "Работен режим","Operating mode");
      select("fan_mode",attrs.fan_modes,attrs.fan_mode,"Вентилатор","Fan mode");
      select("preset_mode",attrs.preset_modes,attrs.preset_mode,"Режим","Preset");
      select("swing_mode",attrs.swing_modes,attrs.swing_mode,"Посока","Swing");
    }
    if (card.domain === "cover") {
      range("position",0,100,Number(attrs.current_position),1,"Позиция (%)","Position (%)");
      range("tilt",0,100,Number(attrs.current_tilt_position),1,"Наклон (%)","Tilt (%)");
    }
    if (card.domain === "media_player") {
      range("volume",0,100,Number(attrs.volume_level)*100,5,"Сила на звука (%)","Volume (%)");
      select("source",attrs.source_list,attrs.source,"Източник","Source");
    }
    return inputs.length ? '<div class="v7-native-advanced">' + inputs.join("") + '</div>' : "";
  }

  renderNativeCard(card, controllable, expandedControls = false) {
    const state = this._hass?.states?.[card.entity_id];
    if (!state) return "";
    const domain = card.domain;
    const e = value => this.escape(value);
    const icon = this.safeIcon(card.icon, ({
      light:"mdi:lightbulb",switch:"mdi:toggle-switch",fan:"mdi:fan",
      climate:"mdi:thermostat",cover:"mdi:window-shutter",media_player:"mdi:play-circle",
      sensor:"mdi:gauge",binary_sensor:"mdi:checkbox-marked-circle-outline",
      lock:"mdi:lock"})[domain] || "mdi:devices");
    const offline = ["unavailable","unknown"].includes(state.state);
    const allowed = !offline && controllable.has(card.entity_id) && card.layout !== "info"
      ? this.supportedControls(card).filter(k => (card.controls || []).includes(k)) : [];
    const has = key => allowed.includes(key);
    const id = e(card.entity_id);
    const smallButton = (action, iconName, caption) =>
      '<button type="button" class="v7-device-action" data-action="' + action +
      '" data-id="' + id + '" aria-label="' + e(caption) + '">' +
      '<ha-icon icon="mdi:' + iconName + '"></ha-icon><span>' + e(caption) + '</span></button>';
    const actions = [];
    if (has("toggle") && ["light","switch","fan"].includes(domain))
      actions.push(smallButton("toggle",state.state === "on" ? "power" : "power-standby",
        state.state === "on" ? this.t("Изключи","Turn off") : this.t("Включи","Turn on")));
    if (has("temperature") && domain === "climate") {
      actions.push(smallButton("temperature-down","minus","−1" + this.temperatureUnit()));
      actions.push(smallButton("temperature-up","plus","+1" + this.temperatureUnit()));
    }
    if (domain === "cover") for (const [key,mdi,bg,en] of [
      ["open","arrow-up-bold","Отвори","Open"],
      ["stop","stop","Спри","Stop"],
      ["close","arrow-down-bold","Затвори","Close"],
    ]) if (has(key)) actions.push(smallButton(key,mdi,this.t(bg,en)));
    if (domain === "media_player" && has("play_pause"))
      actions.push(smallButton("play_pause",state.state === "playing" ? "pause" : "play",
        state.state === "playing" ? this.t("Пауза","Pause") : this.t("Пусни","Play")));
    // Locks have sensitive native controls; open HA More Info rather than
    // creating an easy-to-tap unlock action.
    const details = smallButton("details","tune-variant",
      this.t("Подробности","More details"));
    const attrs = state.attributes || {};
    const number = key => attrs[key] === null || attrs[key] === undefined ?
      null : Number.isFinite(Number(attrs[key])) ? Number(attrs[key]) : null;
    let center = '<div class="v7-device-state">' + e(this.nativeStateLabel(state,domain)) + '</div>';
    if (domain === "climate") {
      const now = number("current_temperature");
      const target = number("temperature");
      center = '<div class="v7-device-thermo"><div class="v7-device-temp">' +
        (now === null ? "—" : e(now.toFixed(1))) +
        '<small>' + this.temperatureUnit() + '</small></div><div class="v7-device-target">' +
        this.t("Цел","Target") + ' · ' +
        (target === null ? "—" : e(target.toFixed(0)) + this.temperatureUnit()) +
        '</div></div>';
    } else if (domain === "light" && Array.isArray(attrs.rgb_color) &&
      attrs.rgb_color.length === 3 && attrs.rgb_color.every(v => Number.isInteger(v) && v >= 0 && v <= 255)) {
      const hex = "#" + attrs.rgb_color.map(v => v.toString(16).padStart(2,"0")).join("");
      center = '<div class="v7-device-light-state"><span class="v7-color-dot" style="background:' +
        hex + '"></span><strong>' + e(this.nativeStateLabel(state,domain)) + '</strong></div>';
    } else if (domain === "binary_sensor") {
      center = '<div class="v7-device-state v7-device-binary"><span class="v7-state-dot ' +
        (state.state === "on" ? "on" : "") + '"></span>' +
        e(this.nativeStateLabel(state,domain)) + '</div>';
    }
    const sliders = [];
    const full = card.layout === "expanded" || (expandedControls && card.layout !== "info");
    if (domain === "light" && full) {
      const bright = number("brightness");
      if (has("brightness") && bright !== null) {
        const pct = Math.round(bright * 100 / 255);
        sliders.push('<div class="v7-device-slider"><label>' +
          this.t("Яркост","Brightness") + ' <strong>' + pct + '%</strong></label>' +
          '<input type="range" class="v7-slider" min="1" max="100" value="' + pct +
          '" data-lightbrightness="' + id + '"/></div>');
      }
      const modes = attrs.supported_color_modes || [];
      if (has("color") && Array.isArray(modes) &&
          modes.some(x => ["rgb","rgbw","rgbww","hs","xy"].includes(x))) {
        const valid = Array.isArray(attrs.rgb_color) && attrs.rgb_color.length === 3 &&
          attrs.rgb_color.every(x => Number.isInteger(x) && x >= 0 && x <= 255);
        const hex = valid ? "#" + attrs.rgb_color.map(x => x.toString(16).padStart(2,"0")).join("") : "#8fc4ff";
        sliders.push('<div class="v7-device-slider v7-device-color"><label>' +
          this.t("Цвят","Color") + '</label><input type="color" value="' + hex +
          '" data-lightcolor="' + id + '" aria-label="' + this.t("Избери цвят","Choose color") +
          '"/></div>');
      }
    }
    if (domain === "fan" && full && has("percentage") && number("percentage") !== null) {
      sliders.push('<div class="v7-device-slider"><label>' +
        this.t("Скорост на вентилатора","Fan speed") +
        '</label><input type="range" min="0" max="100" step="5" value="' +
        Math.round(number("percentage")) + '" data-fanpercentage="' + id +
        '" aria-label="' + this.t("Скорост","Speed") + '"/></div>');
    }
    const status = offline ? this.t("Офлайн","Offline") :
      state.state === "on" || state.state === "playing"
        ? this.t("Активно","Active") : this.t("На линия","Available");
    // A forced info-only profile must not open a native device dialog that
    // might contain HA controls. Sensor detail dialogs remain informational.
    const allowDetails = ["sensor","binary_sensor"].includes(domain) ||
      (card.layout !== "info" && allowed.length > 0);
    const allActions = allowDetails ? actions.concat(details) : actions;
    return '<article class="v7-card v7-device v7-device-' + e(domain) +
      (offline ? ' is-offline' : '') + (card.layout === "info" ? ' is-info' :
        card.layout === "expanded" ? ' is-expanded' : ' is-compact') +
      '" data-live-card="' + id + '">' +
      '<div class="v7-device-head"><span class="v7-device-glyph"><ha-icon icon="' +
      e(icon) + '"></ha-icon></span><span class="v7-device-heading"><strong>' +
      e(this.adaptiveName(card)) + '</strong><small>' +
      (card.display_category === "lighting" ? this.t("Осветление","Lighting") : e(this.t(
        ({light:"Осветление",climate:"Климат",fan:"Вентилатор",cover:"Щори",
          switch:"Превключвател",media_player:"Медия",lock:"Сигурност",
          sensor:"Сензор",binary_sensor:"Състояние"})[domain] || "Устройство",
        ({light:"Lighting",climate:"Climate",fan:"Fan",cover:"Cover",
          switch:"Switch",media_player:"Media",lock:"Security",
          sensor:"Sensor",binary_sensor:"Status"})[domain] || "Device"
      ))) + '</small></span><span class="v7-device-chip">' + status + '</span></div>' +
      center + (sliders.length ? '<div class="v7-device-sliders">' + sliders.join("") + '</div>' : '') +
      (full ? this.renderAdvancedControls(card,allowed,attrs) : '') +
      '<div class="v7-device-actions">' + allActions.join("") + '</div></article>';
  }

  patchLiveStates() {
    if (!this.shadowRoot?.querySelectorAll || !this._panelModel) return;
    const states = this._hass?.states || {};
    const cards = new Map((this._panelModel.sections || []).flatMap(section =>
      (section.cards || []).map(card => [card.entity_id,card])));
    const isOnline = state => state && !["unknown","unavailable"].includes(state.state);
    const text = (node,value) => { if (node && node.textContent !== String(value)) node.textContent = String(value); };
    const one = (node,selector) => node?.querySelector?.(selector);
    const firstText = (node,value) => {
      if (!node) return;
      const first = node.firstChild;
      if (first && first.nodeType === 3) first.nodeValue = String(value);
    };
    this.shadowRoot.querySelectorAll("[data-adaptive-detail]").forEach(node => {
      const id = node.getAttribute("data-adaptive-detail");
      const state = states[id];
      const card = cards.get(id);
      if (!card) return;
      text(one(node, "[data-adaptive-state]"), this.nativeStateLabel(state, card.domain));
      node.querySelectorAll("[data-adaptive-reading]").forEach(reading => {
        const value = state?.attributes?.[reading.getAttribute("data-adaptive-reading")];
        text(reading, isOnline(state) && ["number", "string", "boolean"].includes(typeof value) ? value : "—");
      });
      node.querySelectorAll("button").forEach(button => { button.disabled = !isOnline(state); });
    });
    this.shadowRoot.querySelectorAll("[data-live-card]").forEach(node => {
      const entityId = node.getAttribute("data-live-card");
      const card = cards.get(entityId);
      const state = states[entityId];
      if (!card || !state) return;
      const live = isOnline(state);
      node.classList?.toggle("is-offline", !live);
      text(one(node,".v7-device-chip"),live ? (
        state.state === "on" || state.state === "playing" ?
        this.t("Активно","Active") : this.t("На линия","Available")
      ) : this.t("Офлайн","Offline"));
      text(one(node,".v7-device-state"),this.nativeStateLabel(state,card.domain));
      text(one(node,".v7-device-light-state strong"),this.nativeStateLabel(state,card.domain));
      const rgb = state.attributes?.rgb_color;
      if (Array.isArray(rgb) && rgb.length === 3 &&
          rgb.every(x => Number.isInteger(x) && x >= 0 && x <= 255)) {
        const dot = one(node,".v7-device-light-state .v7-color-dot");
        if (dot) dot.style.background = "#" + rgb.map(x => x.toString(16).padStart(2,"0")).join("");
      }
      if (card.domain === "climate") {
        const now = state.attributes?.current_temperature;
        const target = state.attributes?.temperature;
        firstText(one(node,".v7-device-temp"),
          now == null || !Number.isFinite(Number(now)) ? "—" : Number(now).toFixed(1));
        text(one(node,".v7-device-target"),this.t("Цел","Target") + " · " +
          (target == null || !Number.isFinite(Number(target)) ? "—" :
            Number(target).toFixed(0) + this.temperatureUnit()));
      }
      const canWrite = live && this._manifest?.controllable_entities?.includes(entityId);
      node.querySelectorAll?.("button[data-action],input[data-native-range],select[data-native-select],input[data-native-check],input[data-lightbrightness],input[data-lightcolor],input[data-fanpercentage]")
        .forEach(control => {
          if (!control.dataset?.action || control.dataset.action !== "details")
            control.disabled = !canWrite;
        });
      const toggle = one(node,'button[data-action="toggle"] span');
      if (toggle) text(toggle,state.state === "on" ?
        this.t("Изключи","Turn off") : this.t("Включи","Turn on"));
      // Never pull a focused slider/selector out from under the user.
      const active = this.shadowRoot.activeElement;
      const bright = one(node,"[data-lightbrightness]");
      if (bright && bright !== active) {
        const value = Number(state.attributes?.brightness);
        if (Number.isFinite(value)) bright.value = String(Math.round(value / 255 * 100));
      }
      const fan = one(node,"[data-fanpercentage]");
      if (fan && fan !== active && Number.isFinite(Number(state.attributes?.percentage)))
        fan.value = String(state.attributes.percentage);
      node.querySelectorAll?.("[data-native-select]").forEach(select => {
        if (select === active) return;
        const key = select.dataset.nativeSelect;
        const next = key === "hvac_mode" ? state.state : state.attributes?.[key];
        if (next !== undefined && next !== null) select.value = String(next);
      });
      node.querySelectorAll?.("[data-native-check]").forEach(input => {
        if (input !== active && input.dataset.nativeCheck === "oscillate")
          input.checked = Boolean(state.attributes?.oscillating);
      });
    });
    this.shadowRoot.querySelectorAll("[data-live-climate]").forEach(node => {
      const id = node.getAttribute("data-live-climate");
      const card = cards.get(id);
      if (!card) return;
      const {state,current,target,humidity} = this.climateTelemetry(card);
      firstText(one(node,".v7-climate-large"),Number.isFinite(current) ? current.toFixed(1) : "—");
      const readings = node.querySelectorAll?.(".v7-climate-reading-item strong") || [];
      text(readings[0],Number.isFinite(target) ? target.toFixed(0)+this.temperatureUnit() : "—");
      text(readings[1],Number.isFinite(humidity) ? humidity.toFixed(0)+"%" : "—");
      text(readings[2],this.nativeStateLabel(state,"climate"));
      text(one(node,".v7-climate-title small"),this.nativeStateLabel(state,"climate"));
      text(one(node,".v7-climate-adjust-buttons strong"),
        Number.isFinite(target) ? target.toFixed(0)+this.temperatureUnit() : "—");
      node.querySelectorAll?.("[data-climate-select]").forEach(select => {
        if (select === this.shadowRoot.activeElement) return;
        const key = select.dataset.climateSelect;
        const next = key === "hvac_mode" ? state?.state : state?.attributes?.[key];
        if (next !== undefined && next !== null) select.value = String(next);
      });
      const live = isOnline(state);
      text(one(node,".v7-climate-status"),live ? this.t("На линия","Online") :
        this.t("Недостъпно","Unavailable"));
      node.querySelectorAll?.("button[data-action],select[data-climate-select]").forEach(control =>
        {control.disabled = !live;});
    });
    this.shadowRoot.querySelectorAll("[data-live-light]").forEach(node => {
      const id = node.getAttribute("data-live-light");
      const state = states[id];
      if (!state) return;
      const dot = one(node,".v7-state-dot");
      const on = state.state === "on";
      dot?.classList?.toggle("on",on);
      const rgb = state.attributes?.rgb_color;
      if (dot && Array.isArray(rgb) && rgb.length === 3 &&
          rgb.every(x => Number.isInteger(x) && x >= 0 && x <= 255) && on)
        dot.style.background = "#" + rgb.map(x => x.toString(16).padStart(2,"0")).join("");
      const summary = one(node,".v7-muted");
      text(summary,this.nativeStateLabel(state,"light"));
      const toggle = one(node,'button[data-action="toggle"]');
      if (toggle) {
        toggle.disabled = !isOnline(state);
        text(toggle,on ? this.t("Изключи","Off") : this.t("Включи","On"));
      }
    });
    const tiles = this.shadowRoot.querySelectorAll(".v7-stats > .v7-card");
    const permitted = [...cards.values()];
    const lit = permitted.filter(x => x.display_category === "lighting" ||
      x.domain === "light" && !x.display_category).filter(card =>
        states[card.entity_id]?.state === "on").length;
    const offline = permitted.filter(card =>
      ["unavailable","unknown"].includes(states[card.entity_id]?.state)).length;
    text(one(tiles[2],".v7-stat-val"),lit);
    text(one(tiles[3],".v7-stat-val"),offline);
    this.shadowRoot.querySelectorAll("[data-live-light-count]").forEach(node => {
      text(node,lit + " / " + permitted.filter(card =>
        card.display_category === "lighting").length + " ON");
    });
  }

  inventory() {
    const states = Object.values(this._hass?.states || {});
    const allowed = new Set((this._panelModel?.sections || []).flatMap(s => s.cards.map(x => x.entity_id)));
    if (this._mode !== "stevora" || !this._manifest) return [];
    return states.filter(x => {
      const domain = x.entity_id.split(".")[0];
      if (!["climate", "light", "switch", "cover", "sensor", "binary_sensor", "fan", "media_player", "lock"].includes(domain)) return false;
      if (!allowed.has(x.entity_id)) return false;
      // Backlights are intentionally never controlled by STEVORA.
      if (/back[ _-]?light|подсвет/i.test(x.entity_id) || /back[ _-]?light|подсвет/i.test(x.attributes?.friendly_name || "")) return false;
      // Room selection is a view filter, never a global inventory filter.
      // Summary, climate, lighting and system pages must represent the whole home.
      return true;
    });
  }

  render() {
    if (!this.shadowRoot) return;
    const uiSnapshot = this.captureUiState();
    const items = this.inventory();
    const rooms = (this._panelModel?.sections || []).map(room => ({id: room.id, name: this.adaptiveRoomName(room)}));
    const controllable = new Set(this._manifest?.controllable_entities || []);
    const audit = this._manifest?.discovery_diagnostics || null;
    const reasons = audit?.counts || {};
    const admin = this._admin;
    const adminPanel = admin ? `<details class="audit" data-editor-key="manager"><summary>${this.t("STEVORA администраторски мениджъри", "STEVORA administrator managers")}</summary>
      <h3>${this.t("Основен асистент", "Default assistant")}</h3>
      <select id="admin-assistant"><option value="">${this.t("Без избор", "No selection")}</option>${(admin.assistants.pipelines || []).map(p => `<option value="${this.escape(p.id)}" ${admin.assistants.settings?.default_pipeline === p.id ? "selected" : ""}>${this.escape(p.name)}</option>`).join("")}</select>
      <button id="save-assistant">${this.t("Запази", "Save")}</button>
      <h3>${this.t("Двуезични имена BG/EN", "Bilingual BG/EN names")}</h3>
      <div class="auditlist">${admin.rooms.rooms.map(room => `<div><strong>${this.escape(room.name)}</strong><input data-translation-room-bg="${this.escape(room.id)}" placeholder="Български" value="${this.escape(admin.rooms.translations?.rooms?.[room.id]?.bg || "")}"/><input data-translation-room-en="${this.escape(room.id)}" placeholder="English" value="${this.escape(admin.rooms.translations?.rooms?.[room.id]?.en || "")}"/><button data-translation-save-room="${this.escape(room.id)}">Save BG/EN</button></div>`).join("")}</div>
      ${this.deviceEditors(admin.rooms)}
      ${this.adaptiveManagers()}
      <h3>${this.t("Видимост на устройствата", "Device visibility")}</h3>
      <div class="auditlist" style="max-height:330px">${(admin.rooms.entities || []).map(e => `<div style="padding:6px 0"><span>${this.escape(e.name)} — ${this.escape(e.entity_id)} · ${this.escape(e.reason || (e.included ? "included" : "unknown"))} ${e.area_id ? "· " + this.escape(e.area_id) : ""}</span>
        <select data-visibility="${this.escape(e.entity_id)}" ${e.disabled || e.hidden ? "disabled" : ""}>
        ${["default","include","exclude"].map(v => `<option value="${v}" ${(admin.rooms.visibility?.[e.entity_id] || "default") === v ? "selected" : ""}>${this.escape(v)}</option>`).join("")}</select></div>`).join("")}</div>
      <p class="muted">${this.t("Include показва активни неназначени устройства във виртуална стая. За постоянна стая използвайте Device customization. Деактивираните и скритите устройства остават изключени.", "Include displays active unassigned entities in a virtual room. For a permanent room use Device customization. Disabled and hidden entities remain excluded.")}</p>
      </details>` : "";
    const auditText = audit
      ? `<details class="audit"><summary>${this.t("Диагностика на откриването", "Discovery diagnostics")}</summary>
          <p>${this.t("Разпознати", "Included")}: ${Number(reasons.included || 0)} ·
          ${this.t("Без стая", "Unassigned")}: ${Number(reasons.unassigned || 0)} ·
          ${this.t("Неподдържан тип", "Unsupported domain")}: ${Number(reasons.unsupported_domain || 0)} ·
          ${this.t("Скрити", "Hidden")}: ${Number(reasons.hidden || 0)} ·
          ${this.t("Изключени", "Disabled")}: ${Number(reasons.disabled || 0)} ·
          ${this.t("Извън избраните стаи", "Outside chosen rooms")}: ${Number(reasons.outside_selected_rooms || 0)}</p>
          <div class="auditlist">${(audit.excluded_sample || []).slice(0, 50).map(x =>
              `<div>${this.escape(x.entity_id)} — ${this.escape(x.reason)}</div>`
            ).join("")}</div>
        </details>`
      : "";
    if (this._selectedRoom && !rooms.some(x => x.id === this._selectedRoom)) this._selectedRoom = "";

    // v7.1.1 premium shell: every tile is generated from the permission-scoped
    // model and active HA state. Historical Dunav entity IDs are never used.
    const visible = new Map(items.map(x => [x.entity_id, x]));
    const sections = (this._panelModel?.sections || []).map(room => ({
      ...room, name: this.adaptiveRoomName(room), cards: room.cards.filter(card => visible.has(card.entity_id))
    }));
    const allCards = sections.flatMap(room => room.cards.map(card => ({
      ...card, roomId: room.id, roomName: room.name
    })));
    const byDomain = domain => allCards.filter(card => card.domain === domain);
    // Presentation category may differ from the native HA entity domain.
    // A switch explicitly classified as a lamp appears under Lighting but
    // its services and capabilities remain those of a switch.
    const byCategory = category => allCards.filter(card =>
      (card.display_category || ({
        light:"lighting",switch:"switches",climate:"climate",fan:"fans",
        cover:"covers",media_player:"media",sensor:"sensors",
        binary_sensor:"binary_sensors",lock:"locks",
      })[card.domain]) === category);
    const lightCards = byCategory("lighting");
    const climates = byDomain("climate");
    const statusCards = allCards.filter(card => ["sensor","binary_sensor"].includes(card.domain));
    const lightOn = lightCards.filter(card => this._hass?.states?.[card.entity_id]?.state === "on").length;
    const offline = allCards.filter(card =>
      ["unavailable","unknown"].includes(this._hass?.states?.[card.entity_id]?.state)
    ).length;
    const isAdmin = !!admin;
    const nav = [
      ["home", "Начало", "Home", "mdi:view-dashboard-outline"],
      ["rooms", "Помещения", "Rooms", "mdi:floor-plan"],
      ["climate", "Климат", "Climate", "mdi:thermostat"],
      ["lighting", "Осветление", "Lighting", "mdi:lightbulb-group-outline"],
      ["devices", "Устройства", "Devices", "mdi:devices"],
      ["scenes", "Сцени", "Scenes", "mdi:play-box-multiple-outline"],
      ["insights", "Статистика", "Insights", "mdi:chart-line"],
      ["ai", "AI център", "AI center", "mdi:robot-happy-outline"],
      ["system", "Система", "System", "mdi:monitor-dashboard"],
      ["hub", "Home Hub", "Home Hub", "mdi:server"],
      ["memory", "Памет", "Memory", "mdi:brain"],
      ["settings", "Настройки", "Settings", "mdi:cog-outline"],
    ];
    if (!nav.some(n => n[0] === this._view)) this._view = "home";
    const page = nav.find(n => n[0] === this._view);
    const can = (card, key) => {
      const state = this._hass?.states?.[card.entity_id];
      return !!state && !["unknown", "unavailable"].includes(state.state) &&
        controllable.has(card.entity_id) && (card.controls || []).includes(key);
    };
    const ent = card => this._hass?.states?.[card.entity_id];
    const online = card => !!ent(card) && !["unavailable","unknown"].includes(ent(card).state);
    const friendlyState = card => {
      const state = ent(card);
      if (!state || state.state === "unavailable" || state.state === "unknown") return "—";
      const unit = state.attributes?.unit_of_measurement || "";
      return this.escape(state.state + (unit ? " " + unit : ""));
    };
    const metric = (label, value, foot) => `<div class="v7-card"><div class="v7-stat-label">${this.escape(label)}</div><div class="v7-stat-val">${this.escape(value)}</div><div class="v7-stat-foot">${this.escape(foot)}</div></div>`;
    const sectionTitle = (name, sub = "") => `<div class="v7-section-head"><h2>${this.escape(name)}</h2><span>${this.escape(sub)}</span></div>`;
    const oneCard = card => this.renderNativeCard(card, controllable);
    const cardGrid = (cards, emptyLabel) => cards.length
      ? `<div class="v7-grid">${cards.map(oneCard).join("")}</div>`
      : `<div class="v7-empty">${this.escape(emptyLabel)}</div>`;
    const roomCards = () => `<div class="v7-room-grid">${sections.map(room =>
      `<button class="v7-room ${this._selectedRoom === room.id ? "active" : ""}" data-room="${this.escape(room.id)}" data-room-go="${this.escape(room.id)}">
        <span class="v7-room-icon">⌂</span><span class="v7-room-name">${this.escape(room.name)}</span>
        <span class="v7-room-count">${room.cards.length} ${this.t("устройства", "entities")}</span>
      </button>`
    ).join("")}</div>`;
    const climateWidget = (card, summaryOnly = false) => this.renderClimateCenter(card, summaryOnly);
    // On Home, RGB fixtures are informational (state + current color);
    // full sliders and color control remain inside Lighting/Rooms.
    const quickLights = () => '<section class="v7-card">' +
      '<div class="v7-card-title"><ha-icon icon="mdi:lightbulb-group-outline"></ha-icon> ' +
      this.t("Осветление","Lighting") + '</div>' +
      (lightCards.length ? lightCards.slice(0,6).map(card => {
        const st = ent(card);
        const attrs = st?.attributes || {};
        const modes = attrs.supported_color_modes || [];
        const rgb = Array.isArray(modes) && modes.some(x =>
          ["rgb","rgbw","rgbww","hs","xy"].includes(x));
        const components = attrs.rgb_color;
        const hasColor = rgb && Array.isArray(components) && components.length === 3 &&
          components.every(x => Number.isInteger(x) && x >= 0 && x <= 255);
        const color = hasColor ? "#" + components.map(x => x.toString(16).padStart(2,"0")).join("") : "";
        const on = st?.state === "on";
        return '<div class="v7-light-tile" data-live-light="' + this.escape(card.entity_id) + '"><div class="v7-light-name-wrap">' +
          '<span class="v7-state-dot ' + (on ? "on" : "") + '"' +
          (color && on ? ' style="background:' + color + '"' : "") + '></span>' +
          '<span class="v7-light-name">' + this.escape(this.adaptiveName(card)) + '</span></div>' +
          (can(card,"toggle") && !rgb ?
            '<button class="v7-action subtle" data-action="toggle" data-id="' +
              this.escape(card.entity_id) + '">' +
              (on ? this.t("Изключи","Off") : this.t("Включи","On")) + '</button>' :
            '<span class="v7-muted">' + this.escape(this.nativeStateLabel(st,"light")) + '</span>') +
          '</div>';
      }).join("") : '<div class="v7-empty">' +
        this.t("Няма открити светлини","No discovered lights") + '</div>') +
      '<div class="v7-actions"><button class="v7-action subtle" data-view="lighting">' +
      this.t("Осветление и RGB","Lighting & RGB") + '</button></div></section>';
    const lightingWidget = card => this.renderNativeCard(card, controllable);
    const runSections = roomsToDisplay => roomsToDisplay.map(room =>
      `${sectionTitle(room.name, room.cards.length + " " + this.t("устройства","entities"))}${cardGrid(room.cards,this.t("Няма устройства в стаята","No entities in room"))}`
    ).join("");
    const navButton = n => `<button type="button" data-view="${n[0]}" class="v7-navbtn ${this._view === n[0] ? "active" : ""}" ${this._view === n[0] ? 'aria-current="page"' : ""}><span class="v7-ico"><ha-icon icon="${this.escape(n[3])}"></ha-icon></span><span class="v7-nav-text">${this.t(n[1],n[2])}</span></button>`;
    const statusText = this._mode === "stevora"
      ? this.t("Синхронизацията с Home Assistant е активна", "Home Assistant synchronization active")
      : this.t("Manifest не е достъпен — управлението е изключено", "Manifest unavailable — controls disabled");
    const stats = `<div class="v7-stats">
      ${metric(this.t("Помещения","Rooms"),String(rooms.length),this.t("Автоматично открити","Auto-discovered"))}
      ${metric(this.t("Устройства","Entities"),String(allCards.length),this.t("Видими за акаунта","Visible to this account"))}
      ${metric(this.t("Включени светлини","Lights on"),String(lightOn),lightCards.length+" "+this.t("общо","total"))}
      ${metric(this.t("Недостъпни","Unavailable"),String(offline),this.t("Текущо състояние","Current state"))}
    </div>`;

    const hubStatus = this._hub?.status;
    const hubActive = hubStatus?.status === "active";
    const hubMetrics = hubStatus?.metrics || {};
    const hubHistory = this._hub?.history?.events || [];
    const hubAlerts = this._hub?.history?.notifications || [];
    const hubScenes = this._hub?.scenes?.items || [];
    const hubConfig = this._hub?.settings;
    const hubEventList = hubHistory.length
      ? '<div class="v7-hub-events">' + hubHistory.slice(-30).reverse().map(event =>
          '<div class="v7-mini-pair"><span class="v7-muted">' + this.escape(event.kind) +
          '</span><strong>' + this.escape(event.entity_id) +
          '</strong><span class="v7-muted">' + this.escape(event.at) + '</span></div>').join("") + '</div>'
      : '<div class="v7-empty">' + this.t("Няма регистрирани събития","No events recorded") + '</div>';
    const hubAlertList = hubAlerts.length
      ? '<div class="v7-hub-events">' + hubAlerts.slice(-6).reverse().map(event =>
          '<div class="v7-mini-pair"><span class="v7-muted">' + this.escape(event.kind) +
          '</span><strong>' + this.escape(event.entity_id) + '</strong></div>').join("") + '</div>'
      : '<p class="v7-muted">' + this.t("Няма локални предупреждения","No local alerts") + '</p>';
    const hubCard = '<section class="v7-card"><div class="v7-card-title">◇ STEVORA HOME HUB</div>' +
      '<div class="v7-mini-pair"><span>Status</span><strong>' +
      this.escape(hubStatus?.status || this._manifest?.modules?.home_hub?.status || "unavailable") + '</strong></div>' +
      '<div class="v7-mini-pair"><span>Version</span><strong>' + this.escape(hubStatus?.hub_version || "—") + '</strong></div>' +
      '<div class="v7-mini-pair"><span>Entities</span><strong>' + this.escape(hubMetrics.visible_entities ?? "—") + '</strong></div>' +
      '<div class="v7-mini-pair"><span>Unavailable</span><strong>' + this.escape(hubMetrics.unavailable_entities ?? "—") + '</strong></div>' +
      '<div class="v7-mini-pair"><span>Alerts</span><strong>' + this.escape(hubMetrics.notifications ?? "—") + '</strong></div>' +
      '<div class="v7-mini-pair"><span>' + this.t("Обновено","Last updated") +
      '</span><strong>' + this.escape(this._hubLastUpdated || "—") + '</strong></div>' +
      '<div class="v7-actions">' +
      (this._view === "hub"
        ? '<button type="button" class="v7-action subtle" data-hub-refresh="1" ' +
          (this._hubRefreshing ? 'disabled' : '') + '>' +
          (this._hubRefreshing
            ? this.t("Обновяване…","Refreshing…")
            : this.t("Обнови данните","Refresh Hub data")) + '</button>'
        : '<button type="button" class="v7-action subtle" data-view="hub">' +
          this.t("Отвори Home Hub","Open Home Hub") + '</button>') +
      '</div>' +
      (this._hubError ? '<div class="v7-banner">' + this.escape(this._hubError) + '</div>' : '') + '</section>';
    const hubOptions = isAdmin && hubConfig
      ? '<section class="v7-card"><div class="v7-card-title">⚙ Home Hub settings</div>' +
        [["hub-track","track_events","Track events"],["hub-notify","notifications_enabled","Local alerts"],
         ["hub-unavailable","notify_unavailable","Unavailable alerts"],["hub-recovered","notify_recovered","Recovered alerts"]]
          .map(([id,key,label]) => '<label class="v7-hub-option"><input type="checkbox" id="' + id + '" ' +
            (hubConfig[key] ? "checked" : "") + '/> ' + label + '</label>').join("") +
        '<div class="v7-actions"><button data-hub-save="1" class="v7-action">' +
        this.t("Запази","Save") + '</button></div></section>'
      : '';
    const hubSceneList = hubScenes.filter(item => item.domain === "scene").map(item =>
        '<div class="v7-mini-pair"><span>' + this.escape(item.name) + '</span>' +
        (item.action_allowed && !["unavailable","unknown"].includes(item.state)
          ? '<button class="v7-action subtle" data-hub-scene="' + this.escape(item.entity_id) + '">' +
            this.t("Активирай","Activate") + '</button>' : '') + '</div>').join("");
    const hubAutomationList = hubScenes.filter(item => item.domain !== "scene").map(item =>
        '<div class="v7-mini-pair"><span>' + this.escape(item.name) +
        '</span><strong>' + this.escape(item.state) + '</strong></div>').join("");
    let content = "";
    if (this._view === "home") {
      content = `<section class="v7-hero">
        <div><span class="v7-chip">STEVORA · HOME PANEL 7.1.1</span><h2>${this.t("Твоят интелигентен дом","Your intelligent home")}</h2>
          <p>${this.escape(statusText)}</p><div class="v7-actions"><button class="v7-action" data-view="rooms">${this.t("Към помещенията","Explore rooms")}</button>
          <button class="v7-action subtle" data-view="system">${this.t("Състояние на системата","System status")}</button></div></div>
        <div class="v7-hero-right"><div class="v7-hero-small">${this.t("Активни устройства","Available devices")}</div><div class="v7-hero-big">${Math.max(0,allCards.length-offline)} / ${allCards.length}</div>
          <div class="v7-hero-small">${this.t("Свързани с този дом","Connected to this home")}</div></div>
      </section>${stats}
      ${sectionTitle(this.t("Контролен център","Command center"),this.t("Реални Home Assistant устройства","Real Home Assistant entities"))}
      <div class="v7-two">${climateWidget(climates[0],true)}${quickLights()}</div>
      ${sectionTitle(this.t("Помещения","Rooms"))}${roomCards()}
      ${sectionTitle(this.t("Информация от сензорите","Sensor insights"))}${cardGrid(statusCards.slice(0,4),this.t("Няма налични сензори","No sensors"))}`;
    } else if (this._view === "rooms") {
      content = `${sectionTitle(this.t("Твоите помещения","Your rooms"))}${roomCards()}
        ${sectionTitle(this._selectedRoom ? this.t("Избрана стая","Selected room") : this.t("Всички помещения","All rooms"))}
        ${runSections(sections.filter(r=>!this._selectedRoom||r.id===this._selectedRoom))}`;
    } else if (this._view === "climate") {
      content = `${sectionTitle(this.t("Климатичен център","Climate center"),climates.length+" "+this.t("системи","systems"))}
        ${climates.length ? `<div class="v7-grid">${climates.map(climateWidget).join("")}</div>` : `<div class="v7-empty">${this.t("Няма открити климатични устройства","No climate entities discovered")}</div>`}`;
    } else if (this._view === "lighting") {
      content = `${sectionTitle(this.t("Осветление и RGB","Lighting and RGB"))}<div data-live-light-count class="v7-light-count">${lightOn+" / "+lightCards.length+" ON"}</div>
        ${lightCards.length ? `<div class="v7-grid">${lightCards.map(lightingWidget).join("")}</div>` : `<div class="v7-empty">${this.t("Няма светлини","No lights")}</div>`}`;
    } else if (this._view === "devices") {
      content = `${sectionTitle(this.t("Всички устройства","All devices"),allCards.length+" "+this.t("устройства","entities"))}
        ${cardGrid(allCards,this.t("Няма открити устройства","No entities discovered"))}`;
    } else if (this._view === "scenes") {
      content = sectionTitle(this.t("Сцени и автоматизации","Scenes and automations")) +
        '<div class="v7-two"><section class="v7-card"><div class="v7-card-title">▷ ' +
        this.t("Сцени","Scenes") + '</div>' +
        (hubActive ? (hubSceneList || '<p class="v7-muted">' +
          this.t("Няма достъпни сцени","No accessible scenes") + '</p>') :
          '<div class="v7-banner">' + this.t("Home Hub не е активен","Home Hub not active") + '</div>') +
        '</section><section class="v7-card"><div class="v7-card-title">⚙ ' +
        this.t("Автоматизации и скриптове","Automations and scripts") + '</div>' +
        (hubAutomationList || '<p class="v7-muted">' +
          this.t("Няма достъпни автоматизации","No accessible automations") + '</p>') +
        '<p class="v7-muted">' +
        this.t("Промените се правят през Home Assistant с оригиналните права.","Use Home Assistant to edit with original permissions.") +
        '</p>' +
        (isAdmin ? '<a class="v7-action" href="/config/automation/dashboard">' +
          this.t("Отвори редактора","Open editor") + '</a>' : '') +
        '</section></div>';
    } else if (this._view === "insights") {
      content = `${sectionTitle(this.t("Информация и статистика","Insights and statistics"),this.t("Данни в реално време","Live data"))}
        ${stats}${sectionTitle(this.t("Сензорни показатели","Sensor readings"))}
        ${cardGrid(statusCards, this.t("Няма видими сензори","No visible sensors"))}
        ${hubActive ? sectionTitle(this.t("Последни събития","Recent events")) + hubEventList : ""}
        <div class="v7-banner ok">${this.t("Историческите графики изискват отделно Recorder разрешение; тук не се показват измислени измервания.","Historical charts require verified Recorder access; no synthetic measurements are shown.")}</div>`;
    } else if (this._view === "hub") {
      content = sectionTitle(this.t("STEVORA Home Hub","STEVORA Home Hub"),"1.0.0 beta") +
        '<div class="v7-two">' + hubCard +
        '<section class="v7-card"><div class="v7-card-title">⚠ ' +
        this.t("Локални известия","Local alerts") + '</div>' + hubAlertList + '</section></div>' +
        sectionTitle(this.t("Журнал на събитията","Recent event history")) +
        (hubActive ? hubEventList : '<div class="v7-banner">' +
          this.t("Home Hub е изключен или недостъпен","Home Hub is disabled or unavailable") + '</div>') +
        hubOptions + '<div class="v7-banner ok">' +
        this.t("Данните и известията са локални. Push известия и автоматично управление не се инсталират.",
          "Data and alerts are local. No push notifications or automatic device actions are installed.") + '</div>';
    } else if (this._view === "memory") {
      const module = this._manifest?.modules?.memory_sync;
      content = `${sectionTitle(this.t("STEVORA Memory Manager","STEVORA Memory Manager"))}
        <section class="v7-card"><div class="v7-card-title">◇ MEMORY SYNC</div>
        <div class="v7-banner">${this.escape(module?.status || "not_included")}</div>
        <p class="v7-muted">${this.t("Паметта е отделен продукт; интеграцията показва статус, без да има достъп до чужди разговори или токени.","Memory is a separate product. This panel shows its status without accessing private conversations or tokens.")}</p>
        </section>`;
    } else if (this._view === "ai") {
      const module = this._manifest?.modules?.hey_stevora;
      const pipeline = admin?.assistants?.pipelines?.find(p =>
        p.id === admin?.assistants?.settings?.default_pipeline)?.name;
      content = sectionTitle(this.t("Асистент и разговори","Assistant & conversations"),
        this.t("Директна връзка с Home Assistant","Powered by Home Assistant")) +
        '<div class="v7-chat-layout">' + this.renderAssistChat() +
        '<aside class="v7-chat-side"><section class="v7-card">' +
        '<div class="v7-card-title"><ha-icon icon="mdi:microphone"></ha-icon> ' +
        this.t("Гласов асистент","Voice assistant") + '</div>' +
        '<h3>Home Assistant Assist</h3><p class="v7-muted">' +
        this.t("Текстовият чат работи с разговорния агент в Home Assistant, независимо от Hey Stevora.",
               "Text chat uses the HA conversation agent independently of Hey Stevora.") +
        '</p><div class="v7-mini-pair"><span>' +
        this.t("Гласов профил","Voice pipeline") + '</span><strong>' +
        this.escape(pipeline || this.t("По подразбиране","Default")) +
        '</strong></div></section><section class="v7-card">' +
        '<div class="v7-card-title">✦ HEY STEVORA</div><p class="v7-muted">' +
        (module?.bundled ? this.t("Инсталиран модул","Installed module") :
          this.t("Допълнителен гласов модул. Не е необходим за чат.",
                 "Optional voice module. Not required for chat.")) +
        '</p></section></aside></div>';
    } else if (this._view === "system") {
      const modules = Object.entries(this._manifest?.modules || {});
      content = `${sectionTitle(this.t("Здраве на системата","System health"))}${stats}
        <div class="v7-two"><section class="v7-card"><div class="v7-card-title">▥ STEVORA CORE</div>
          <div class="v7-mini-pair"><span>Manifest</span><strong>${this.escape(this._manifest?.schema_version || "—")}</strong></div>
          <div class="v7-mini-pair"><span>Panel</span><strong>7.1.1</strong></div>
          <div class="v7-mini-pair"><span>Revision</span><strong>${this.escape(this._manifest?.revision ?? "—")}</strong></div>
          <div class="v7-mini-pair"><span>Installation</span><strong>${this.escape(this._manifest?.installation_id || "—")}</strong></div>
        </section><section class="v7-card"><div class="v7-card-title">▦ ${this.t("Модули","Modules")}</div>
          ${modules.length ? modules.map(([key,val]) => `<div class="v7-mini-pair"><span>${this.escape(key.replaceAll("_"," "))}</span><strong>${this.escape(val.status||"unknown")}</strong></div>`).join("") : `<p class="v7-muted">${this.t("Няма данни за модулите","No module data")}</p>`}
        </section></div><div class="v7-two">${hubCard}<section class="v7-card"><div class="v7-card-title">⚠ ${this.t("Системни известия","System alerts")}</div>${hubAlertList}</section></div>${isAdmin ? auditText : ""}`;
    } else {
      content = `${sectionTitle(this.t("Настройки и мениджъри","Settings and managers"))}
        <div class="v7-filter">
          <button data-view="scenes">${this.t("Сцени","Scenes")}</button>
          <button data-view="insights">${this.t("Статистика","Insights")}</button>
          <button data-view="memory">${this.t("Памет","Memory")}</button>
           <button data-view="hub">HOME HUB</button>
          <button data-view="ai">AI Center</button>
        </div>
        <section class="v7-card"><div class="v7-card-title">⚙ ${this.t("Предпочитания","Preferences")}</div>
          <div class="v7-mini-pair"><span>${this.t("Режим за стенен панел","Wall panel mode")}</span>
            <button class="v7-action" data-wall-toggle="1">${this._wall ? this.t("Изключи","Disable") : this.t("Включи","Enable")}</button></div>
          <div class="v7-mini-pair"><span>${this.t("Език","Language")}</span><span>BG / EN</span></div>
          <div class="v7-mini-pair"><span>${this.t("Заредена версия","Loaded version")}</span><strong>7.1.1</strong></div>
        </section><div class="v7-manager">${isAdmin ? adminPanel : `<div class="v7-banner">${this.t("Мениджърите са достъпни само за администратори","Managers are available to administrators only")}</div>`}</div>`;
    }
    const bottomNav = nav.filter(n=>["home","rooms","climate","lighting","settings"].includes(n[0]));
    this.shadowRoot.innerHTML = `
      <style>@import url("/stevora_static/stevora-premium.css?v=711-beta5");</style>
      <div class="v7-shell ${this._wall ? "v7-wall" : ""}">
        <aside class="v7-side"><div class="v7-brand"><div class="v7-brand-mark"><svg viewBox="0 0 32 32" width="30" height="30" fill="none" aria-hidden="true"><path d="M24 7H12c-4 0-6 2.5-6 5s2 4 6 4h7c5 0 7 2 7 5s-2.5 5-6.5 5H7" stroke="white" stroke-width="4" stroke-linecap="round"/><path d="M23 7h4 M5 26h4" stroke="white" stroke-width="3" stroke-linecap="round"/></svg></div>
          <div class="v7-brand-copy"><div class="v7-wordmark">STEVORA</div><div class="v7-brand-sub">HOME SYSTEM</div></div></div>
          <div class="v7-eyebrow">NAVIGATION</div>
          <nav class="v7-nav">${nav.map(navButton).join("")}</nav>
          <div class="v7-side-foot"><span class="v7-live-dot ${this._mode==="stevora"?"":"off"}"></span>${this.escape(statusText)}<p>STEVORA · v7.1.1</p></div>
        </aside>
        <main class="v7-main"><div class="v7-content">
          <header class="v7-header"><div><div class="v7-eyebrow" style="margin:0">STEVORA ECOSYSTEM</div>
            <h1 class="v7-head-title">${this.t(page[1],page[2])}</h1><div class="v7-subtitle">${this.escape(statusText)}</div></div>
            <div class="v7-tools"><span class="v7-chip">${this._mode==="stevora" ? "● LIVE" : "● OFFLINE"}</span>
              <select id="language" aria-label="Language"><option value="bg" ${this._language==="bg"?"selected":""}>BG</option><option value="en" ${this._language==="en"?"selected":""}>EN</option></select>
              <select id="room" aria-label="Room"><option value="">${this.t("Всички помещения","All rooms")}</option>${rooms.map(r=>`<option value="${this.escape(r.id)}" ${this._selectedRoom===r.id?"selected":""}>${this.escape(r.name)}</option>`).join("")}</select>
              <button id="refresh">${this.t("Обнови","Refresh")}</button></div>
          </header>
          ${this._mode === "stevora" ? "" : `<div class="v7-banner">${this.t("Manifest не е зареден — управлението е блокирано","Manifest not loaded — device controls are disabled")}</div>`}
          ${this._error ? `<div class="v7-banner">${this.escape(this._error)}</div>` : ""}
          ${this._adminError ? `<div class="v7-banner">${this.escape(this._adminError)}</div>` : ""}
          ${this._detailEntity ? (() => {
            const card = allCards.find(item => item.entity_id === this._detailEntity);
            return card ? this.nativeDeviceDetails(card) : "";
          })() : ""}
          ${content}
          <footer class="v7-footer"><span>STEVORA HOME PANEL · 7.1.1</span><span>${this.t("Работи с текущия Home Assistant","Powered by this Home Assistant")}</span></footer>
        </div></main>
        <nav class="v7-bottom" aria-label="STEVORA navigation">${bottomNav.map(n=>`<button data-view="${n[0]}" class="${this._view === n[0] ? "active" : ""}"><ha-icon icon="${this.escape(n[3])}"></ha-icon><span>${this.t(n[1],n[2])}</span></button>`).join("")}</nav>
      </div>`;
    this.restoreUiState(uiSnapshot);
    this._renderedView = this._view;
    this._renderedInstallation = this._manifest?.installation_id || null;
    this._renderedUser = this._hass?.user?.id || null;
    this._resetEditorValues = false;
    this.shadowRoot.getElementById("refresh").onclick = () => this.refresh();

    const chatForm = this.shadowRoot.getElementById("v7-chat-form");
    if (chatForm) chatForm.onsubmit = event => {
      event?.preventDefault?.();
      const input = this.shadowRoot.getElementById("v7-chat-input");
      const message = input?.value || "";
      if (input) input.value = "";
      void this.sendAssist(message);
    };
    const clearChat = this.shadowRoot.getElementById("v7-chat-clear");
    if (clearChat) clearChat.onclick = () => {
      this._chatConversationId = null;
      this._chatMessages = [];
      this._chatError = "";
      if (!this._chatBusy) this.render();
    };
    this.shadowRoot.querySelectorAll("[data-assist-prompt]").forEach(button =>
      button.onclick = () => { void this.sendAssist(button.dataset.assistPrompt); }
    );
    this.shadowRoot.querySelectorAll("[data-adaptive-group]").forEach(form => form.onsubmit = async event => {
      event.preventDefault();
      const management = this._adaptiveCatalog?.management;
      if (!this._admin || !management) return;
      const request = {type:"stevora/os/v1/capabilities/override",
        device_id:form.dataset.adaptiveGroup, expected_revision:management.configuration_revision};
      for (const key of ["category", "group"]) {
        const value = form.elements.namedItem(key).value.trim();
        if (value) request[key] = value;
      }
      try {
        await this._hass.callWS(request);
        this._resetEditorValues = true;
        await this.refresh();
      } catch(error) { this._adminError = String(error?.message || error); this.render(); }
    });
    this.shadowRoot.querySelectorAll("[data-adaptive-action]").forEach(form => form.onsubmit = async event => {
      event.preventDefault();
      const item = this.adaptiveCapability(form.dataset.entity);
      const action = item?.actions.find(candidate => candidate.id === form.dataset.adaptiveAction);
      const state = this._hass?.states?.[form.dataset.entity];
      if (this._mode !== "stevora" || !action || !state || state.state === "unavailable") return;
      const confirmed = !!action.confirmation_required;
      if (confirmed && !globalThis.confirm(this.t("Изпълнение на действието?", "Run this action?"))) return;
      const parameters = Object.fromEntries(Object.entries(action.parameters || {}).map(([key, field]) => {
        const input = form.elements.namedItem(key);
        const value = input.value;
        if (field.type === "secret") input.value = "";
        return [key, ["enum", "secret"].includes(field.type) ? value : Number(value)];
      }));
      try {
        await this._hass.callWS({type:"stevora/os/v1/capabilities/action",
          capability_id:item.id, action_id:action.id, parameters, confirmed});
      } catch(error) { this._error = String(error?.message || error); this.render(); }
    });
    const assistantSave = this.shadowRoot.getElementById("save-assistant");
    if (assistantSave) assistantSave.onclick = async () => {
      try {
        await this._hass.callWS({type:"stevora/admin/assistants/update",
          expected_revision:this._admin.assistants.revision,
          default_pipeline:this.shadowRoot.getElementById("admin-assistant").value || null,
          user_pipelines:this._admin.assistants.settings?.user_pipelines || {}});
        await this.refresh();
      } catch(error) { this._adminError = String(error?.message || error); this.render(); }
    };
    for (const kind of ["room", "entity"]) {
      this.shadowRoot.querySelectorAll("[data-translation-save-" + kind + "]").forEach(button => button.onclick = async () => {
        const id = button.dataset[kind === "room" ? "translationSaveRoom" : "translationSaveEntity"];
        const read = locale => this.shadowRoot.querySelector('[data-translation-' + kind + '-' + locale + '="' + CSS.escape(id) + '"]')?.value || "";
        try {
          await this._hass.callWS({type:"stevora/admin/translations/update",
            expected_revision:this._admin.rooms.revision,
            rooms:kind === "room" ? {[id]:{bg:read("bg"),en:read("en")}} : {},
            entities:kind === "entity" ? {[id]:{bg:read("bg"),en:read("en")}} : {}});
          this._resetEditorValues = true;
          await this.refresh();
        } catch(error) {this._adminError=String(error?.message || error);this.render();}
      });
    }

    this.shadowRoot.querySelectorAll("[data-device-filter]").forEach(search => {
      search.oninput = () => {
        const needle = search.value.trim().toLocaleLowerCase();
        this.shadowRoot.querySelectorAll("details.v7-device-editor").forEach(detail => {
          const label = detail.querySelector(".v7-editor-title")?.textContent || "";
          const key = detail.getAttribute("data-editor-key") || "";
          detail.hidden = !(label + " " + key).toLocaleLowerCase().includes(needle);
        });
      };
      search.oninput();
    });
    // Searchable local gallery: user picks actual MDI icons visually, no code.
    this.shadowRoot.querySelectorAll("[data-icon-open]").forEach(button => button.onclick = () => {
      const id = button.dataset.iconOpen;
      const root = this.shadowRoot;
      const panel = root.querySelector('[data-icon-panel="' + CSS.escape(id) + '"]');
      if (!panel) return;
      panel.hidden = !panel.hidden;
      if (panel.hidden) return;
      const grid = panel.querySelector("[data-icon-grid]");
      const field = root.querySelector('[data-profile-icon="' + CSS.escape(id) + '"]');
      if (!grid || !field) return;
      if (!grid.dataset.ready) {
        grid.innerHTML = this.iconGallery().map(([icon,bg,en]) =>
          '<button type="button" class="v7-icon-option" data-icon-option="' + this.escape(icon) +
          '" data-icon-label="' + this.escape(bg + ' ' + en + ' ' + icon) +
          '" aria-label="' + this.escape(this.t(bg,en)) + '"' +
          (field.value === icon ? ' aria-pressed="true"' : ' aria-pressed="false"') + '>' +
          '<ha-icon icon="' + this.escape(icon) + '"></ha-icon>' +
          '<span>' + this.escape(this.t(bg,en)) + '</span></button>'
        ).join("");
        grid.dataset.ready = "true";
        grid.querySelectorAll("[data-icon-option]").forEach(iconButton => {
          iconButton.onclick = () => {
            field.value = iconButton.dataset.iconOption;
            const preview = button.querySelector("ha-icon");
            if (preview) preview.setAttribute("icon", field.value);
            grid.querySelectorAll("[data-icon-option]").forEach(other =>
              other.setAttribute("aria-pressed", String(other === iconButton)));
            panel.hidden = true;
          };
        });
      }
    });
    this.shadowRoot.querySelectorAll("[data-icon-search]").forEach(input => {
      input.oninput = () => {
        const panel = this.shadowRoot.querySelector('[data-icon-panel="' +
          CSS.escape(input.dataset.iconSearch) + '"]');
        const needle = input.value.trim().toLocaleLowerCase();
        panel?.querySelectorAll("[data-icon-option]").forEach(item => {
          item.hidden = !String(item.dataset.iconLabel || "").toLocaleLowerCase().includes(needle);
        });
      };
    });
    this.shadowRoot.querySelectorAll("[data-profile-control-mode]").forEach(select => {
      const grid = this.shadowRoot.querySelector('[data-control-grid="' +
        CSS.escape(select.dataset.profileControlMode) + '"]');
      select.onchange = () => { if (grid) grid.hidden = select.value !== "custom"; };
      select.onchange();
    });
    this.shadowRoot.querySelectorAll("[data-profile-save]").forEach(button => button.onclick = async () => {
      const id = button.dataset.profileSave;
      const field = key => this.shadowRoot.querySelector('[data-profile-' + key + '="' + CSS.escape(id) + '"]')?.value || "";
      const profile = {
        name:field("name"), icon:field("icon"), layout:field("layout") || "compact",
        display_category:field("display-category") || "auto",
        area_id:field("area") || null,
        user_ids:field("users").split(",").map(x=>x.trim()).filter(Boolean),
      };
      const mode = field("control-mode") || "auto";
      // Auto uses domain defaults; view-only is an explicit empty control set.
      if (mode === "info") profile.controls = [];
      if (mode === "custom") {
        profile.controls = [...this.shadowRoot.querySelectorAll(
          '[data-control-for="' + CSS.escape(id) + '"]:checked'
        )].map(x => x.value).filter(x => {
          const source = (this._admin?.rooms?.entities || []).find(item => item.entity_id === id);
          const allowed = Array.isArray(source?.available_controls) ?
            source.available_controls : this.domainControls(id.split(".")[0]);
          return allowed.includes(x);
        });
      }
      try {
        const saved = await this._hass.callWS({type:"stevora/admin/devices/update",
          expected_revision:this._admin.rooms.revision,profiles:{[id]:profile}});
        this._profileFeedback = {entity_id:id, result:saved?.devices?.[id] || null};
        this._resetEditorValues = true;
        await this.refresh();
      } catch(error) { this._adminError = String(error?.message || error); this.render(); }
    });
    this.shadowRoot.querySelectorAll("[data-visibility]").forEach(select => select.onchange = async () => {
      try {
        await this._hass.callWS({type:"stevora/admin/rooms/update",
          expected_revision:this._admin.rooms.revision,
          entities:[{entity_id:select.dataset.visibility, visibility:select.value}]});
        this._resetEditorValues = true;
        await this.refresh();
      } catch(error) { this._adminError = String(error?.message || error); this.render(); }
    });
    this.shadowRoot.getElementById("language").onchange = e => { this._languageOverride = e.target.value; this._language = e.target.value; this.refresh(); };
    this.shadowRoot.getElementById("room").onchange = e => { this._selectedRoom = e.target.value; this._view = "rooms"; this.render(); };
    this.shadowRoot.querySelectorAll("[data-view]").forEach(button => button.onclick = () => {
      const view = button.dataset.view;
      if (["home","rooms","climate","lighting","devices","scenes","insights","ai","system","hub","memory","settings"].includes(view)) {
        this._view = view;
        this.render();
      }
    });
    this.shadowRoot.querySelectorAll("[data-room-go]").forEach(button => button.onclick = () => {
      const room = button.dataset.roomGo;
      if ((this._panelModel?.sections || []).some(section => section.id === room)) {
        this._selectedRoom = room;
        this._view = "rooms";
        this.render();
      }
    });
    this.shadowRoot.querySelectorAll("[data-wall-toggle]").forEach(button => button.onclick = () => {
      this._wall = !this._wall;
      this.render();
    });
    this.shadowRoot.querySelectorAll("[data-hub-refresh]").forEach(button => button.onclick = async () => {
      if (this._busy || this._hubRefreshing) return;
      this._hubRefreshing = true;
      this.render();
      try {
        await this.refresh();
      } finally {
        this._hubRefreshing = false;
        this.render();
      }
    });
    const hubSave = this.shadowRoot.querySelector("[data-hub-save]");
    if (hubSave) hubSave.onclick = async () => {
      if (!this._admin || !this._hub?.settings) return;
      const checkbox = id => !!this.shadowRoot.getElementById(id)?.checked;
      const settings = this._hub.settings;
      try {
        await this._hass.callWS({
          type:"stevora/hub/config/update",
          expected_revision:settings.revision,
          track_events:checkbox("hub-track"),
          notifications_enabled:checkbox("hub-notify"),
          notify_unavailable:checkbox("hub-unavailable"),
          notify_recovered:checkbox("hub-recovered"),
        });
        await this.refresh();
      } catch(error) {
        this._hubError = String(error?.message || error);
        this.render();
      }
    };
    // Hub exposes no privileged device-control proxy. Scene activations
    // are exclusively sent through the native HA service API and permissions.
    this.shadowRoot.querySelectorAll("[data-hub-scene]").forEach(button => button.onclick = async () => {
      const entity = button.dataset.hubScene;
      const scene = this._hub?.scenes?.items?.find(x => x.entity_id === entity);
      if (!scene || scene.domain !== "scene" || !scene.action_allowed ||
          !this._hass?.states?.[entity] ||
          ["unavailable","unknown"].includes(this._hass.states[entity].state)) return;
      try {
        await this._hass.callService("scene", "turn_on", {entity_id:entity});
        this._error = "";
      } catch(error) {
        this._error = String(error?.message || error);
        this.render();
      }
    });
    const controlAllowed = (entityId, control) => {
      const state = this._hass?.states?.[entityId];
      if (this._mode !== "stevora" || !state ||
          ["unavailable","unknown"].includes(state.state) ||
          !this._manifest?.controllable_entities?.includes(entityId)) return false;
      const card = (this._panelModel?.sections || []).flatMap(section => section.cards || [])
        .find(item => item.entity_id === entityId);
      if (!card || card.layout === "info" ||
          !(card.controls || []).includes(control) ||
          !this.supportedControls(card).includes(control)) return false;
      const manifestEntry = this._manifest.entities?.find(x => x.entity_id === entityId);
      const sourceNames = [entityId, state.attributes?.friendly_name, card.name,
        manifestEntry?.name, manifestEntry?.original_name, manifestEntry?.source_name];
      return !sourceNames.some(value => /back[ _-]?light|подсвет/i.test(String(value || "")));
    };
    this.shadowRoot.querySelectorAll("[data-fanpercentage]").forEach(slider => slider.onchange = async () => {
      const id = slider.dataset.fanpercentage;
      const percent = Number(slider.value);
      if (!controlAllowed(id, "percentage") || id.split(".")[0] !== "fan" ||
          !Number.isFinite(percent) || percent < 0 || percent > 100) return;
      try {
        await this._hass.callService("fan","set_percentage",{entity_id:id,percentage:percent});
        this._error = "";
      } catch(error) {
        this._error = String(error?.message || error);
        this.render();
      }
    });
    const nativeControl = (id,key,domain) => {
      const card = (this._panelModel?.sections || []).flatMap(section => section.cards || [])
        .find(item => item.entity_id === id);
      return !!card && card.domain === domain && card.layout === "expanded" &&
        controlAllowed(id,key);
    };
    const nativeSelectServices = {
      "climate:hvac_mode":["climate","set_hvac_mode","hvac_mode","hvac_modes"],
      "climate:fan_mode":["climate","set_fan_mode","fan_mode","fan_modes"],
      "climate:preset_mode":["climate","set_preset_mode","preset_mode","preset_modes"],
      "climate:swing_mode":["climate","set_swing_mode","swing_mode","swing_modes"],
      "fan:preset_mode":["fan","set_preset_mode","preset_mode","preset_modes"],
      "fan:direction":["fan","set_direction","direction",null],
      "light:effect":["light","turn_on","effect","effect_list"],
      "media_player:source":["media_player","select_source","source","source_list"],
    };
    const applySelect = async (entity,key,value,requireExpanded) => {
      const domain = entity.split(".")[0];
      const mapping = nativeSelectServices[domain+":"+key];
      const allowed = requireExpanded ? nativeControl(entity,key,domain) :
        controlAllowed(entity,key) && domain === "climate";
      if (!mapping || !allowed) return;
      const [serviceDomain,service,field,validAttribute] = mapping;
      const attrs = this._hass?.states?.[entity]?.attributes || {};
      if (validAttribute && (!Array.isArray(attrs[validAttribute]) ||
            !attrs[validAttribute].includes(value))) return;
      if (key === "direction" && !["forward","reverse"].includes(value)) return;
      try {
        await this._hass.callService(serviceDomain,service,{entity_id:entity,[field]:value});
        this._error = "";
      } catch(error) { this._error=String(error?.message || error); this.render(); }
    };
    this.shadowRoot.querySelectorAll("[data-climate-select]").forEach(select =>
      select.onchange = () => { void applySelect(
        select.dataset.id,select.dataset.climateSelect,select.value,false
      ); }
    );
    this.shadowRoot.querySelectorAll("[data-native-select]").forEach(select =>
      select.onchange = () => { void applySelect(
        select.dataset.id,select.dataset.nativeSelect,select.value,true
      ); }
    );
    this.shadowRoot.querySelectorAll("[data-native-range]").forEach(input => input.onchange = async () => {
      const id = input.dataset.id;
      const key = input.dataset.nativeRange;
      const domain = id?.split(".")[0];
      if (!nativeControl(id,key,domain)) return;
      const attrs = this._hass?.states?.[id]?.attributes || {};
      const raw = Number(input.value);
      const ranges = {
        "light:color_temp": [
          "light","turn_on","color_temp_kelvin",
          Number(attrs.min_color_temp_kelvin || 2000),
          Number(attrs.max_color_temp_kelvin || 6500)
        ],
        "cover:position":["cover","set_cover_position","position",0,100],
        "cover:tilt":["cover","set_cover_tilt_position","tilt_position",0,100],
        "media_player:volume":["media_player","volume_set","volume_level",0,100],
      };
      const map = ranges[domain+":"+key];
      if (!map || !Number.isFinite(raw) || raw < map[3] || raw > map[4]) return;
      const [serviceDomain,service,field] = map;
      const value = key === "volume" ? raw / 100 : raw;
      try {
        await this._hass.callService(serviceDomain,service,{entity_id:id,[field]:value});
        this._error = "";
      } catch(error) { this._error=String(error?.message || error); this.render(); }
    });
    this.shadowRoot.querySelectorAll("[data-native-check]").forEach(input => input.onchange = async () => {
      const id = input.dataset.id;
      if (input.dataset.nativeCheck !== "oscillate" ||
          !nativeControl(id,"oscillate","fan")) return;
      try {
        await this._hass.callService("fan","oscillate",{entity_id:id,oscillating:!!input.checked});
        this._error = "";
      } catch(error) { this._error=String(error?.message || error); this.render(); }
    });
    const canModifyLight = (id, control) =>
      id.split(".")[0] === "light" && controlAllowed(id, control);
    this.shadowRoot.querySelectorAll("[data-lightbrightness]").forEach(input => input.onchange = async () => {
      const id = input.dataset.lightbrightness;
      const percent = Number(input.value);
      if (!canModifyLight(id, "brightness") || !Number.isInteger(percent) || percent < 1 || percent > 100) return;
      try {
        await this._hass.callService("light", "turn_on", {entity_id:id, brightness_pct:percent});
        this._error = "";
      } catch (error) { this._error = String(error?.message || error); this.render(); }
    });
    this.shadowRoot.querySelectorAll("[data-lightcolor]").forEach(input => input.onchange = async () => {
      const id = input.dataset.lightcolor;
      const hex = String(input.value || "");
      if (!canModifyLight(id, "color") || !/^#[0-9a-f]{6}$/i.test(hex)) return;
      const rgb = [1,3,5].map(i => parseInt(hex.slice(i,i+2), 16));
      try {
        await this._hass.callService("light", "turn_on", {entity_id:id, rgb_color:rgb});
        this._error = "";
      } catch (error) { this._error = String(error?.message || error); this.render(); }
    });
    this.shadowRoot.querySelectorAll("[data-action]").forEach(button => button.onclick = async () => {
      const entity = button.dataset.id;
      const action = button.dataset.action;
      const state = this._hass?.states?.[entity];
      if (!state || this._mode !== "stevora") return;
      const card = (this._panelModel?.sections || []).flatMap(s => s.cards || [])
        .find(item => item.entity_id === entity);
      if (!card) return;
      const domain = card.domain;
      if (action === "details") {
        if (card.layout === "info" &&
            !["sensor","binary_sensor"].includes(domain)) return;
        this._detailEntity = this._detailEntity === entity ? null : entity;
        this.render();
        return;
      }
      const key = action.startsWith("temperature-") ? "temperature" : action;
      const domains = {
        toggle:["light","switch","fan"], temperature:["climate"],
        open:["cover"],close:["cover"],stop:["cover"],play_pause:["media_player"],
      };
      if (!domains[key]?.includes(domain) || !controlAllowed(entity,key)) return;
      try {
        if (key === "toggle") {
          await this._hass.callService(domain,"toggle",{entity_id:entity});
        } else if (key === "temperature") {
          const attrs = state.attributes || {};
          const target = attrs.temperature == null ? NaN : Number(attrs.temperature);
          if (!Number.isFinite(target)) return;
          const next = target + (action === "temperature-up" ? 1 : -1);
          const low = attrs.min_temp == null ? -Infinity : Number(attrs.min_temp);
          const high = attrs.max_temp == null ? Infinity : Number(attrs.max_temp);
          if (Number.isNaN(low) || Number.isNaN(high) ||
              next < low || next > high) return;
          await this._hass.callService("climate","set_temperature",{
            entity_id:entity,temperature:next,
          });
        } else if (domain === "cover") {
          await this._hass.callService("cover",{
            open:"open_cover",close:"close_cover",stop:"stop_cover",
          }[key],{entity_id:entity});
        } else if (key === "play_pause" && domain === "media_player") {
          await this._hass.callService("media_player","media_play_pause",{
            entity_id:entity,
          });
        }
        this._error = "";
      } catch(error) {
        this._error = String(error?.message || error);
        this.render();
      }
    });
  }
}
if (!customElements.get("stevora-home-panel")) customElements.define("stevora-home-panel", StevoraHomePanel);
