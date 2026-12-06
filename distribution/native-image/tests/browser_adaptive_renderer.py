"""Test the native adaptive renderer in Chromium without connecting to a home."""
import json
import os
from pathlib import Path
from shutil import which

from playwright.sync_api import expect, sync_playwright

WEB = Path("distribution/native-image/web")


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=which("google-chrome") or which("chromium"))
    memory_page = browser.new_page(locale="en-US")
    memory_page.route("http://stevora.test/", lambda route: route.fulfill(
        content_type="text/html", body="""<nav id="navigation"><button data-view="lighting"><span></span></button>
        <button data-view="scenes"><span></span></button><button data-view="assist"><span></span></button></nav>
        <span id="current-title"></span><button id="lang-toggle"></button><div id="notice"></div><main id="screen"></main>"""))
    memory_page.route("**/stevora-home-night.jpg", lambda route: route.fulfill(
        path=WEB / "stevora-home-night.jpg", content_type="image/jpeg"))
    memory_page.route("**/stevora-192.png", lambda route: route.fulfill(
        path=Path("custom_components/stevora_os/frontend/icons/stevora-192.png"), content_type="image/png"))
    memory_page.goto("http://stevora.test/")
    memory_page.add_script_tag(path=str(WEB / "adaptive.js"))
    for script in ("controls.js", "management.js"):
        memory_page.add_script_tag(path=str(WEB / script))
    memory_page.add_script_tag(content="""window.createStevoraSetup = () => ({});
""")
    app = (WEB / "app.js").read_text()
    startup = "nav();initAuth().catch(e=>showLogin(formatError(e)));"
    assert startup in app
    memory_page.add_script_tag(content=app.replace(startup, """
      window.visualPreview = async (view) => {
        document.querySelectorAll("dialog[open]").forEach(dialog=>dialog.close());
        controlTest.render();
        state.login=false;state.admin=true;state.connected=true;state.room="";state.filter="";
        state.system={"/core/info":{version:"2026.11.3",state:"running"},
          "/supervisor/info":{version:"2026.12.0",healthy:true}};
        state.adaptiveCatalog.capabilities.push({id:"sensor.preview_power",entity_id:"sensor.preview_power",
          names:{en:"Grid meter"},area_id:"office",classification:{category:"energy"},
          measurements:["state"],unit:"W",availability:"available",read_only:true,actions:[]});
        state.adaptiveStates.set("sensor.preview_power",{state:"850",attributes:{unit_of_measurement:"W"}});
        state.adaptiveCatalog.systems.push({category:"energy",labels:{en:"Energy"},capability_ids:["sensor.preview_power"]});
        if(view==="home"){
          state.currentUser={id:"visual-user"};
          state.stevoraManifest.installation_id="test-home";
          state.temperatureUnit="°C";
          const contact={id:"binary_sensor.preview_contact",entity_id:"binary_sensor.preview_contact",
            names:{en:"Entry contact"},area_id:"hall",classification:{category:"security"},
            measurements:["state"],availability:"available",read_only:true,actions:[]};
          state.adaptiveCatalog.capabilities.push(contact);
          state.adaptiveCatalog.systems.push({category:"security",labels:{en:"Security"},capability_ids:[contact.id]});
          state.adaptiveStates.set(contact.entity_id,{state:"off",attributes:{}});

          const thermostat={entity_id:"climate.preview",state:"heat",attributes:{
            friendly_name:"Hall thermostat",current_temperature:21.5,temperature:22}};
          state.entities.push(thermostat);
          state.adaptiveStates.set(thermostat.entity_id,thermostat);
          state.adaptiveCatalog.capabilities.push({id:thermostat.entity_id,entity_id:thermostat.entity_id,
            names:{en:"Hall thermostat"},area_id:"hall",classification:{category:"climate"},
            measurements:["current_temperature"],availability:"available",read_only:false,
            actions:[{id:"temperature",labels:{en:"Set temperature"},parameters:{
              temperature:{type:"number",min:16,max:30,step:0.5}}}]});
          state.adaptiveCatalog.systems.push({category:"climate",labels:{en:"Climate"},
            capability_ids:[thermostat.entity_id]});
        }
        if(view==="climate"){controlTest.climate();return;}
        if(view==="details"){
          await deviceDetails("sensor.room");
          return;
        }
        if(view==="wall-panels"){
          state.view="system";renderContent();
          state.ws={readyState:WebSocket.OPEN,send(raw){
            const request=JSON.parse(raw),pending=state.pending.get(request.id);
            clearTimeout(pending.timer);state.pending.delete(request.id);
            pending.resolve(request.type==="stevora/os/v2/manifest"?{installation_id:"test-home"}:{
              panels:[{panel_id:"office",name:"Office panel",account_name:"Panel account",status:"approved"}],
            });
          }};
          await management.run("wallPanels");
          return;
        }
        state.view=view==="energy"?"system:energy":view==="administration"?"system":view;
        nav();
        renderContent();
      };
      window.updatePreviewThermostat = () => {
        const sample = state.adaptiveStates.get("climate.preview");
        updateAdaptiveReading("climate.preview", {
          ...sample, attributes: {...sample.attributes, current_temperature: 22.5},
        });
      };
      window.networkTest = {
        open(){
          state.admin=true;state.connected=true;
          this.writes=[];
          state.ws={readyState:WebSocket.OPEN,send:raw=>{
            const {id,endpoint,data}=JSON.parse(raw);
            const pending=state.pending.get(id);
            clearTimeout(pending.timer);state.pending.delete(id);
            if(endpoint==="/network/info")pending.resolve({interfaces:[{interface:"eth0",type:"ethernet",
              ipv4:{method:"static",address:["192.168.10.2/24"],gateway:"192.168.10.1",nameservers:["192.168.10.1"]}}]});
            else if(endpoint==="/network/interface/eth0/update"){this.writes.push(data);pending.resolve({});}
            else pending.resolve({});
          }};
          return management.run("network");
        }
      };
      window.backupTest = {
        open() {
          state.login=false; state.admin=true; state.connected=true; state.view="backups";
          state.backups=[]; state.backupJob=null; state.backupError="";
          window.backupCalls=0;
          state.ws={readyState:WebSocket.OPEN,send(raw){
            const {id,endpoint}=JSON.parse(raw);
            const request=state.pending.get(id);
            clearTimeout(request.timer); state.pending.delete(id);
            if(endpoint==="/backups/new/full"){
              window.backupCalls++;
              window.completeBackup=()=>request.resolve({slug:"fixture"});
            }else if(endpoint==="/backups")request.resolve({backups:[
              {name:"Recovery fixture",slug:"fixture",date:"2026-11-29T12:00:00Z",type:"full",size_bytes:1048576,locations:[null,"Test share"]},
            ]});
            else request.reject(Error("Unexpected endpoint"));
          }};
          renderContent();
        }
      };
      window.updateTest = {
        open(info) {
          state.admin=true; state.connected=true; state.view="updates";
          state.updateInfo=info;state.updateFetchedAt=info?Date.now():null;
          document.querySelector("#screen").innerHTML=osUpload();
        }
      };
      window.controlTest = {
        mediaAndVacuum(){
          this.render();
          state.view="devices";state.room="";state.filter="";
          state.adaptiveCatalog.installation_id="test-home";
          for(const [id,name,device,category,actions] of [
            ["media_player.tv","TV","media_player.tv","media",[
              {id:"turn_on",labels:{en:"Turn on"},parameters:{}},
              {id:"volume",labels:{en:"Volume"},parameters:{volume_level:{type:"number",min:0,max:1}}},
              {id:"volume_mute",labels:{en:"Mute audio"},parameters:{is_volume_muted:{type:"boolean"}}},
            ]],
            ["vacuum.robot","Vacuum","device:robot","general",[
              {id:"start",labels:{en:"Start cleaning"},parameters:{},confirmation_required:true},
            ]],
            ["sensor.robot_battery","Robot battery","device:robot","general",[]],
            ["button.first","First press","button.first","general",[
              {id:"press",labels:{en:"Press"},parameters:{},confirmation_required:true},
            ]],
            ["climate.range","Heat-cool thermostat","climate.range","climate",[
              {id:"temperature_range",labels:{en:"Set temperature range"},parameters:{
                target_temp_low:{type:"number",min:7,max:35,step:0.5},
                target_temp_high:{type:"number",min:7,max:35,step:0.5}
              }},
            ]],
            ["alarm_control_panel.demo","Alarm","alarm_control_panel.demo","general",[
              {id:"alarm_arm_home",labels:{en:"Arm home"},
                parameters:{code:{type:"secret",digits_only:true}},confirmation_required:true},
            ]],
          ]){
            state.adaptiveCatalog.capabilities.push({id,entity_id:id,device_id:device,area_id:"office",
              names:{en:name},classification:{category},availability:"available",read_only:!actions.length,actions});
            const currentState=/^(vacuum|button)\./.test(id)?"unknown":"off";
            state.adaptiveStates.set(id,{entity_id:id,state:currentState,attributes:{volume_level:0.23}});
            if(currentState==="unknown")state.adaptiveCatalog.capabilities.at(-1).availability="unknown";
          }
          state.adaptiveCatalog.devices.push({id:"device:robot",name:"Cleaning robot"});
          state.ws.send=raw=>{
            const request=JSON.parse(raw);
            const pending=state.pending.get(request.id);
            clearTimeout(pending.timer);state.pending.delete(request.id);
            if(request.type==="stevora/os/v2/experience/action"){
              window.deviceCalls.push(request);
              pending.resolve({installation_id:request.installation_id,request_id:request.request_id,status:"accepted"});
            }else pending.reject(Error("Fixture has no follow-up snapshot"));
          };
          document.querySelector("#screen").innerHTML=renderAdaptive();
        },
        climate(){
          this.render();
          const catalog=state.adaptiveCatalog;
          catalog.systems.push({category:"climate",capability_ids:["switch.desk","fan.desk"]});
          catalog.climate=[
            {category:"climate",system_capability_ids:[],zones:[{area_id:"office",controller_id:"switch.desk",observation_ids:[]}]},
            {category:"climate",system_capability_ids:[],zones:[{area_id:"office",observation_ids:["fan.desk"]}]},
          ];
          state.filter="";state.room="";
          document.querySelector("#screen").innerHTML=renderClimateTopology(catalog,"climate");
        },
        render() {
          const items = [
            ["switch.desk","Desk light","office","lighting","mdi:led-strip","off"],
            ["light.hall","Hall light","hall","lighting","","on"],
            ["fan.desk","Desk fan","office","fans","","on"],
            ["sensor.room","Humidity","office","general","","42"],
            ["switch.hub","Power","office","lighting","","off"],
            ...Array.from({length:8},(_,i)=>["sensor.hub_"+i,"Reading "+i,"office","general","",String(i)]),
            ["sensor.hub_diagnostic","Hub diagnostic","office","general","","unavailable"],
          ];
          const caps = items.map(([id,name,area,category,icon,state])=>({
            id, entity_id:id, names:{en:name}, area_id:area, icon,
            classification:{category}, availability:state==="unavailable"?"unavailable":"available", measurements:["state"],
            device_id:id.includes(".hub")?"device:hub":id, diagnostic:id==="sensor.hub_diagnostic",
            read_only:id.startsWith("sensor."),
            actions:/^(switch|light|fan)\./.test(id)?
              [{id:"turn_on",labels:{en:"Turn on"},parameters:{}},
               {id:"turn_off",labels:{en:"Turn off"},parameters:{}}]:[],
          }));
          const states=items.map(([id,name,area,category,icon,state])=>({
            entity_id:id,state,attributes:{friendly_name:name},
          }));
          state.adaptiveStates=new Map(states.map(entity=>[entity.entity_id,entity]));
          state.adaptiveCatalog={devices:[{id:"device:hub",name:"Test Hub"}],rooms:[{id:"office",name:"Office"},{id:"hall",name:"Hall"}],capabilities:caps,
            systems:[{category:"lighting",labels:{en:"Lighting"},capability_ids:["switch.desk","light.hall","switch.hub"]},
              {category:"fans",labels:{en:"Fans"},capability_ids:["fan.desk"]}]};
          state.stevoraManifest={entities:[],controllable_entities:[]};
          state.adaptiveCatalog.installation_id="test-home";
          state.connected=true;
          window.deviceCalls=[];
          state.ws={readyState:WebSocket.OPEN,send(raw){
            const request=JSON.parse(raw);
            const pending=state.pending.get(request.id);
            clearTimeout(pending.timer);
            state.pending.delete(request.id);
            window.deviceCalls.push(request);
            if(request.type!=="stevora/os/v2/experience/action"){
              pending.reject(Error("Fixture has no follow-up snapshot"));
              return;
            }
            pending.resolve({installation_id:request.installation_id,request_id:request.request_id,status:"accepted"});
          }};
          state.view="lighting";
          nav();
          document.querySelector("#screen").innerHTML=renderAdaptive();
        },
        liveDemo({catalog,manifest,states},view){
          this.render();
          state.adaptiveCatalog=catalog;
          state.stevoraManifest=manifest;
          state.adaptiveStates=new Map(states.map(e=>[e.entity_id,e]));
          state.view=view;state.room="";state.filter="";
          document.querySelector("#screen").innerHTML=renderAdaptive();
        },
        filter(query) {
          state.filter=query;
          document.querySelector("#screen").innerHTML=renderAdaptive();
        },
        removeReading() {
          state.adaptiveCatalog.capabilities=state.adaptiveCatalog.capabilities.filter(item=>item.entity_id!=="sensor.hub_0");
          document.dispatchEvent(new Event("stevora-device-update"));
        },
      };
      window.memoryTest = {
        async load(admin, bridge, canControl = false) {
          state.connected = true; state.login = true;
          window.automationCalls = [];
          state.ws = {readyState:WebSocket.OPEN, send(raw) {
            const message = JSON.parse(raw);
            const {id,type,filename} = message;
            const request = state.pending.get(id);
            clearTimeout(request.timer); state.pending.delete(id);
            if(type === "stevora/os/v2/experience/action"){
              window.automationCalls.push(message);
              request.resolve({status:"accepted",installation_id:"test-home",request_id:message.request_id});
              return;
            }
            if(type === "stevora_memory/health" && !bridge) return request.reject(Error("Unknown command"));
            if(type === "stevora_memory/proposals"){
              const entry = (id,title) => ({id,title,status:"pending_review",revision:"revision-"+id});
              const page = message.before
                ? {proposals:[entry("first","Test proposal"),entry("second","Second proposal"),entry("third","Stale proposal")]}
                : {proposals:[entry("first","Test proposal")],next_cursor:"next"};
              request.resolve(page);
              return;
            }
            if(type === "stevora_memory/decide"){
              if(message.proposal_id==="third")return request.reject(Error("Revision changed"));
              request.resolve({status:"approved"});
              return;
            }
            const replies = {
              "auth/current_user": {is_admin:admin},
              "stevora_memory/health": {bridge:"ready",api_version:1,storage_available:true,
                files:["knowledge_base.md","memory_status.json"],proposal_pagination:true},
              "stevora_memory/read": {content:filename === "knowledge_base.md" ? "<img src=x> Notes" : "Sync OK"},
              "stevora_memory/search": {results:[{file:"knowledge_base.md",line:4,text:"Result for "+message.query}]},
              "stevora/os/v2/manifest": {schema_version:"2.0",installation_id:"test-home",entities:[],rooms:[]},
              "stevora/os/v2/experience": {schema_version:2,installation_id:"test-home",navigation:[],
                rooms:[],devices:[],systems:[],capabilities:[{id:"registry:schedule",entity_id:"automation.schedule",
                  area_id:"__stevora_unassigned__",actions:canControl ?
                    [{id:"disable",labels:{en:"Disable"}},{id:"trigger",labels:{en:"Run"}}]:[]}]},
              "get_states": [
                {entity_id:"automation.schedule",state:"on",attributes:{
                  friendly_name:"Scheduled automation",last_triggered:"2026-11-29T12:00:00Z"}},
                {entity_id:"automation.hidden",state:"off",attributes:{friendly_name:"Excluded automation"}},
              ],
            };
            request.resolve(replies[type] || {});
          }};
          await loadData();
          nav();
        },
        async view() { state.view="memory"; state.login=false; await loadAdmin("memory"); renderContent(); },
        automations() { document.querySelector("#screen").innerHTML=entityScreen("automations"); },
      };
    """))
    memory_page.evaluate("controlTest.mediaAndVacuum()")
    memory_page.locator('[data-detail="media_player.tv"]').click()
    appliance=memory_page.get_by_role("dialog")
    expect(appliance.get_by_role("switch",name="Turn on",exact=True)).to_be_visible()
    volume=appliance.get_by_label("Volume (%)", exact=True)
    expect(volume).to_have_value("23")
    volume.fill("41")
    appliance.get_by_role("button",name="Volume",exact=True).click()
    assert memory_page.evaluate("deviceCalls.at(-1).parameters") == {"volume_level":0.41}
    appliance.get_by_label("Mute audio", exact=True).check()
    appliance.get_by_role("button",name="Mute audio",exact=True).click()
    assert memory_page.evaluate("deviceCalls.at(-1).parameters") == {"is_volume_muted":True}
    appliance.get_by_role("button",name="Close",exact=True).click()
    memory_page.locator('[data-physical-device="device:robot"]').click()
    start=appliance.get_by_role("button",name="Start cleaning",exact=True)
    start.click()
    assert memory_page.evaluate("deviceCalls.length") == 2
    memory_page.once("dialog", lambda dialog: dialog.accept())
    start.click()
    assert memory_page.evaluate("deviceCalls.at(-1).action_id") == "start"
    appliance.get_by_role("button",name="Close",exact=True).click()
    memory_page.locator('[data-detail="button.first"]').click()
    memory_page.once("dialog", lambda dialog: dialog.accept())
    appliance.get_by_role("button", name="Press", exact=True).click()
    assert memory_page.evaluate("deviceCalls.at(-1).action_id") == "press"
    appliance.get_by_role("button", name="Close", exact=True).click()
    memory_page.locator('[data-detail="alarm_control_panel.demo"]').click()
    pin = appliance.get_by_label("Alarm code", exact=True)
    expect(pin).to_have_attribute("type", "password")
    pin.fill("0042")
    confirmations = []
    def accept_alarm(dialog):
        confirmations.append(dialog.message)
        dialog.accept()
    memory_page.once("dialog", accept_alarm)
    appliance.get_by_role("button", name="Arm home", exact=True).click()
    assert len(confirmations) == 1 and "0042" not in confirmations[0]
    assert memory_page.evaluate("deviceCalls.at(-1).parameters") == {"code":"0042"}
    expect(pin).to_have_value("")
    appliance.get_by_role("button", name="Close", exact=True).click()
    memory = memory_page.locator('[data-view="memory"]')
    memory_page.evaluate("memoryTest.load(true, false)")
    expect(memory).to_have_count(0)
    memory_page.evaluate("memoryTest.load(false, true)")
    expect(memory).to_have_count(0)
    memory_page.evaluate("memoryTest.automations()")
    expect(memory_page.get_by_text("Scheduled automation", exact=True)).to_be_visible()
    expect(memory_page.get_by_text("Excluded automation", exact=True)).to_have_count(0)
    expect(memory_page.get_by_role("button", name="Edit", exact=True)).to_have_count(0)
    expect(memory_page.get_by_role("button", name="Run", exact=True)).to_have_count(0)
    memory_page.evaluate("memoryTest.load(true, true)")
    expect(memory).to_have_text("▤ Memory")
    memory_page.evaluate("memoryTest.automations()")
    expect(memory_page.get_by_text("Scheduled automation", exact=True)).to_be_visible()
    expect(memory_page.get_by_role("button",name="Edit",exact=True)).to_be_visible()
    expect(memory_page.get_by_role("button",name="Run",exact=True)).to_have_count(0)
    memory_page.evaluate("memoryTest.load(false, true, true)")
    memory_page.evaluate("memoryTest.automations()")
    run_button = memory_page.get_by_role("button", name="Run", exact=True)
    expect(run_button).to_be_visible()
    expect(memory_page.get_by_role("button", name="Disable", exact=True)).to_be_visible()
    run_button.click()
    assert memory_page.evaluate("automationCalls.length") == 0
    memory_page.once("dialog", lambda dialog: dialog.accept())
    run_button.click()
    assert memory_page.evaluate("automationCalls.map(({capability_id,action_id,confirmed,installation_id,"
                                "request_id,schema_version}) => [capability_id,action_id,confirmed,installation_id,"
                                "request_id.length,schema_version])") == [["registry:schedule", "trigger", True, "test-home", 32, 2]]
    memory_page.evaluate("memoryTest.load(true, true)")
    memory_page.evaluate("memoryTest.view()")
    memory_page.get_by_text("Sync status", exact=True).click()
    expect(memory_page.get_by_text("Sync OK")).to_be_visible()
    expect(memory_page.get_by_text("Test proposal")).to_be_visible()
    expect(memory_page.locator("#screen img")).to_have_count(0)
    memory_page.get_by_role("searchbox", name="Word or phrase").fill("fixture")
    memory_page.get_by_role("button", name="Search", exact=True).click()
    expect(memory_page.get_by_text("Result for fixture")).to_be_visible()
    memory_page.get_by_role("button", name="Load more").click()
    expect(memory_page.get_by_text("Test proposal", exact=True)).to_have_count(1)
    expect(memory_page.get_by_text("Second proposal", exact=True)).to_be_visible()
    memory_page.once("dialog", lambda dialog: dialog.accept())
    memory_page.locator('[data-proposal-id="first"]').click()
    expect(memory_page.get_by_text("Test proposal", exact=True)).to_have_count(0)
    memory_page.get_by_role("button", name="Select loaded").click()
    memory_page.once("dialog", lambda dialog: dialog.accept())
    memory_page.get_by_role("button", name="Approve selected (2)").click()
    expect(memory_page.get_by_text("Approved: 1 · Failed: 1")).to_be_visible()
    expect(memory_page.get_by_text("Stale proposal: Revision changed")).to_be_visible()

    memory_page.evaluate("memoryTest.load(true, false)")
    expect(memory).to_have_count(0)
    memory_page.evaluate("controlTest.climate()")
    expect(memory_page.get_by_role("heading", name="Office", exact=True)).to_have_count(1)
    expect(memory_page.get_by_text("Desk light", exact=True)).to_be_visible()
    expect(memory_page.get_by_text("Desk fan", exact=True)).to_be_visible()
    memory_page.evaluate("controlTest.render()")
    expect(memory_page.get_by_role("heading",name="Office",exact=True)).to_be_visible()
    expect(memory_page.get_by_role("heading",name="Hall",exact=True)).to_be_visible()
    expect(memory_page.locator('[data-detail="switch.desk"]')).to_contain_text("🌈")
    expect(memory_page.locator('[data-view="system:fans"]')).to_have_text("🌀 Fans")
    expect(memory_page.locator("#screen select[name=category]")).to_have_count(0)
    memory_page.locator('[data-detail="switch.desk"]').click()
    desk = memory_page.get_by_role("dialog", name="Desk light")
    desk.get_by_role("switch", name="Turn on", exact=True).click()
    assert memory_page.evaluate("deviceCalls.filter(call => call.type.endsWith('/action')).at(-1).capability_id") == "switch.desk"
    desk.get_by_role("button", name="Close", exact=True).click()
    memory_page.locator('[data-detail="light.hall"]').click()
    expect(memory_page.get_by_role("dialog")).to_be_visible()
    expect(memory_page.get_by_role("heading",name="Hall light")).to_be_visible()
    memory_page.get_by_role("dialog").get_by_role("button", name="Close").click()
    memory_page.evaluate('controlTest.filter("Reading 7")')
    expect(memory_page.locator('[data-physical-device]')).to_have_count(1)
    memory_page.locator('[data-physical-device="device:hub"]').click()
    hub=memory_page.get_by_role("dialog",name="Test Hub")
    expect(hub.get_by_role("heading",name="Power",exact=True)).to_be_visible()
    expect(hub.get_by_role("heading",name="Reading 7",exact=True)).to_be_visible()
    expect(hub.locator(".physical-device-capability")).to_have_count(10)
    expect(hub.get_by_role("heading",name="Hub diagnostic")).to_be_hidden()
    hub.get_by_text("Diagnostics and configuration",exact=True).click()
    expect(hub.get_by_text("Unavailable",exact=True)).to_be_visible()
    hub.get_by_role("switch",name="Turn on",exact=True).click()
    assert memory_page.evaluate("deviceCalls.filter(call => call.type.endsWith('/action')).at(-1).capability_id") == "switch.hub"
    memory_page.evaluate("controlTest.removeReading()")
    expect(hub.get_by_role("heading",name="Reading 0",exact=True)).to_be_hidden()
    hub.get_by_role("button",name="Close").click()
    memory_page.evaluate("controlTest.mediaAndVacuum()")
    memory_page.locator('[data-detail="climate.range"]').click()
    expect(appliance.locator(".climate-console .climate-dial")).to_be_visible()
    expect(appliance.locator("dl")).to_have_count(0)
    gear = appliance.locator('.climate-console-toolbar summary[aria-label="Device settings"]')
    expect(gear).to_be_visible()
    gear.click()
    expect(appliance.get_by_role("button", name="Device profile")).to_be_visible()
    gear.click()
    appliance.get_by_label("Lower setpoint", exact=True).fill("20.5")
    appliance.get_by_label("Upper setpoint", exact=True).fill("24.5")
    appliance.get_by_role("button", name="Set temperature range", exact=True).click()
    assert memory_page.evaluate("deviceCalls.at(-1).parameters") == {
        "target_temp_low":20.5, "target_temp_high":24.5,
    }
    appliance.get_by_role("button", name="Close", exact=True).click()
    if demo_path := os.environ.get("STEVORA_DEMO_UI_FIXTURE"):
        demo = json.loads(Path(demo_path).read_text())
        rows = [row for row in demo["matrix"] if row["actions"]]
        for row in rows:
            memory_page.evaluate("data=>controlTest.liveDemo(data, 'devices')", demo)
            memory_page.locator('[data-detail="'+row["id"]+'"]').click()
            dialog = memory_page.get_by_role("dialog")
            expect(dialog).to_be_visible()
            expect(dialog.locator("form")).to_have_count(len(row["actions"]))
            dialog.locator(".sheet-close").click()
        memory_page.evaluate("data=>controlTest.liveDemo(data, 'climate')", demo)
        for row in (item for item in rows if item["category"] == "climate"):
            memory_page.locator('[data-detail="'+row["id"]+'"]').click()
            dialog = memory_page.get_by_role("dialog")
            expect(dialog.locator("form")).to_have_count(len(row["actions"]))
            dialog.locator(".sheet-close").click()
        print(f"Live catalog replay: {len(rows)} entities with controls")
    fixture = {
        "installed_version": "1.1.1", "channel": "LAB", "publisher_configured": True,
        "manual_upload_allowed": False, "status": "idle", "phase": "current",
        "last_check": "2026-11-28T12:34:00Z",
        "history": [{"release": "stevora-os-lab-v1.1.1", "result": "booted", "at": "2026-11-28T12:00:00Z"}],
    }
    downloading = dict(fixture, phase="downloading", downloaded_bytes=45, total_bytes=100, candidate="stevora-os-lab-v1.1.2")
    update_requested = False
    def update_route(route):
        global update_requested
        if route.request.method == "POST":
            update_requested = True
            return route.fulfill(status=202)
        return route.fulfill(status=200, json=downloading if update_requested else fixture)

    memory_page.route("**/stevora-update*", update_route)
    with memory_page.expect_request(lambda req: req.url.endswith("?action=check") and req.method == "POST"):
        memory_page.evaluate("info => updateTest.open(info)", fixture)
        expect(memory_page.get_by_text("Installed version", exact=True)).to_be_visible()
        expect(memory_page.get_by_text("LAB", exact=True)).to_be_visible()
        expect(memory_page.locator(".update-summary dd strong")).to_have_text("1.1.1")
        memory_page.get_by_role("button", name="Check now").click()
    expect(memory_page.get_by_role("progressbar")).to_have_attribute("value", "45")
    expect(memory_page.get_by_text("45%", exact=True)).to_be_visible()
    expect(memory_page.locator(".update-summary dd strong")).to_have_text("1.1.1")
    expect(memory_page.get_by_role("button", name="Check now")).to_be_disabled()
    memory_page.unroute("**/stevora-update*")
    memory_page.route("**/stevora-update*",lambda route:route.fulfill(status=503,body="Update service unavailable"))
    expect(memory_page.get_by_text("Data as of", exact=False)).to_contain_text("Update service unavailable")
    expect(memory_page.locator(".update-summary dd strong")).to_have_text("1.1.1")
    expect(memory_page.get_by_role("button",name="Retry loading")).to_be_visible()
    memory_page.evaluate("networkTest.open()")
    memory_page.get_by_role("button", name="Edit", exact=True).click()
    addresses = memory_page.get_by_label("CIDR addresses, comma separated")
    addresses.fill("192.168.10.3/33")
    memory_page.get_by_role("button", name="Save", exact=True).click()
    expect(memory_page.get_by_text("Check the IPv4 addresses, prefixes, gateway and DNS.")).to_be_visible()
    assert memory_page.evaluate("networkTest.writes.length") == 0
    addresses.fill("192.168.10.3/24")
    gateway = memory_page.get_by_label("Gateway", exact=True)
    dns = memory_page.get_by_label("DNS", exact=True)
    gateway.fill("192.168.10.999")
    memory_page.get_by_role("button", name="Save", exact=True).click()
    expect(memory_page.get_by_text("Check the IPv4 addresses, prefixes, gateway and DNS.")).to_be_visible()
    gateway.fill("192.168.10.1")
    dns.fill("192.168.10.1, ::1")
    memory_page.get_by_role("button", name="Save", exact=True).click()
    expect(memory_page.get_by_text("Check the IPv4 addresses, prefixes, gateway and DNS.")).to_be_visible()
    assert memory_page.evaluate("networkTest.writes.length") == 0
    dns.fill("192.168.10.1")
    memory_page.get_by_role("button", name="Save", exact=True).click()
    expect(memory_page.get_by_text("Addresses: 192.168.10.2/24 → 192.168.10.3/24")).to_be_visible()
    expect(memory_page.get_by_text("ha network update eth0 --ipv4-method auto")).to_be_visible()
    memory_page.get_by_role("button", name="Cancel", exact=True).click()
    assert memory_page.evaluate("networkTest.writes.length") == 0
    memory_page.get_by_role("button", name="Save", exact=True).click()
    memory_page.get_by_role("button", name="Apply IPv4").click()
    memory_page.wait_for_function("networkTest.writes.length === 1")
    assert memory_page.evaluate("networkTest.writes[0].ipv4") == {
        "method": "static", "address": ["192.168.10.3/24"],
        "gateway": "192.168.10.1", "nameservers": ["192.168.10.1"],
    }
    memory_page.locator("dialog[open]").evaluate_all("(dialogs) => dialogs.forEach(dialog => dialog.close())")
    memory_page.evaluate("backupTest.open()")
    create_backup = memory_page.get_by_role("button", name="Create full backup")
    expect(memory_page.get_by_role("button", name="Restore local backup")).to_be_visible()
    memory_page.once("dialog", lambda dialog: dialog.accept())
    create_backup.click()
    expect(create_backup).to_be_disabled()
    expect(memory_page.get_by_role("status")).to_contain_text("Creating backup")
    assert memory_page.evaluate("backupCalls") == 1
    memory_page.evaluate("completeBackup()")
    expect(memory_page.get_by_role("status")).to_contain_text("Backup created")
    expect(memory_page.get_by_text("Recovery fixture", exact=True)).to_be_visible()
    expect(memory_page.get_by_text("Full · 1 MiB · Local backup folder, Test share")).to_be_visible()
    expect(memory_page.get_by_role("button", name="Restore local backup")).to_be_visible()
    memory_page.evaluate("visualPreview('home')")
    expect(memory_page.get_by_role("heading", name="My home")).to_be_visible()
    thermostat = memory_page.locator(".home-thermostat")
    expect(thermostat).to_contain_text("21.5")
    expect(memory_page.locator(".home-security").get_by_role("button", name="Entry contact")).to_be_visible()
    expect(memory_page.locator(".home-security [data-quick-action]")).to_have_count(0)
    memory_page.evaluate("updatePreviewThermostat()")
    expect(thermostat).to_contain_text("22.5")
    memory_page.get_by_role("button", name="Raise temperature · Hall thermostat").click()
    assert memory_page.evaluate("deviceCalls.at(-1).parameters") == {"temperature": 22.5}
    desk_power = memory_page.get_by_role("switch", name="Turn on · Desk light")
    expect(desk_power).to_have_attribute("aria-checked", "false")
    desk_power.click()
    assert memory_page.evaluate("deviceCalls.at(-1).capability_id") == "switch.desk"
    assert memory_page.evaluate("deviceCalls.at(-1).action_id") == "turn_on"
    expect(memory_page.get_by_role("dialog")).to_have_count(0)
    fan_power = memory_page.get_by_role("switch", name="Turn off · Desk fan")
    expect(fan_power).to_have_attribute("aria-checked", "true")
    fan_power.click()
    assert memory_page.evaluate("deviceCalls.at(-1).action_id") == "turn_off"
    assert memory_page.evaluate("deviceCalls.at(-1).confirmed") is False
    memory_page.get_by_role("button", name="Reorder", exact=True).click()
    memory_page.get_by_role("button", name="Move down · Desk light").click()
    memory_page.get_by_role("button", name="Done", exact=True).click()
    expect(memory_page.locator(".home-inventory [data-detail]").first).to_have_attribute("data-detail", "light.hall")
    memory_page.evaluate("visualPreview('home')")
    expect(memory_page.locator(".home-inventory [data-detail]").first).to_have_attribute("data-detail", "light.hall")
    memory_page.locator(".home-inventory [data-detail]").first.click()
    expect(memory_page.get_by_role("dialog")).to_be_visible()
    expect(memory_page.get_by_text("Device settings", exact=True)).to_be_visible()
    memory_page.locator("dialog[open]").evaluate_all("(dialogs) => dialogs.forEach(dialog => dialog.close())")
    memory_page.evaluate("localStorage.clear()")
    if target := os.environ.get("STEVORA_VISUAL_OUTPUT"):
        output = Path(target)
        output.mkdir(parents=True, exist_ok=True)
        baseline_path = os.environ.get("STEVORA_VISUAL_BASELINE")
        baseline = Path(baseline_path).read_text() if baseline_path else None
        current = (WEB / "app.css").read_text()
        memory_page.emulate_media(reduced_motion="reduce")
        shell = (WEB / "index.html").read_text()
        memory_page.evaluate("""markup => {
          const parsed = new DOMParser().parseFromString(markup, "text/html");
          const root = parsed.querySelector(".app-shell");
          for (const id of ["current-title", "lang-toggle", "screen"]) {
            const fixture = document.getElementById(id);
            if (fixture && root.querySelector("#"+id)) root.querySelector("#"+id).replaceWith(fixture);
          }
          document.body.replaceChildren(root);

        }""", shell)
        screens = {
            "home": ".dashboard-overview", "rooms": ".room-grid",
            "details": "dialog[open]", "climate": ".device-room",
            "energy": "[data-energy-overview] meter", "system": ".system-card",
            "administration": ".management-grid", "wall-panels": "dialog[open]",
        }
        memory_page.evaluate("visualPreview('rooms')")
        search = memory_page.get_by_role("searchbox", name="Search rooms")
        search.fill("Office")
        expect(memory_page.get_by_role("button", name="Office", exact=False)).to_be_visible()
        expect(memory_page.get_by_role("button", name="Hall", exact=False)).to_have_count(0)
        expect(search).to_be_focused()
        search.fill("absent room")
        expect(memory_page.get_by_text("No rooms match this name.")).to_be_visible()
        for width, height in ((1440, 1000), (1180, 820), (820, 1180), (390, 844), (844, 390)):
            memory_page.set_viewport_size({"width": width, "height": height})
            for view, selector in screens.items():
                memory_page.evaluate("view => visualPreview(view)", view)
                before = None
                if baseline is not None:
                    style = memory_page.add_style_tag(content=baseline)
                    expect(memory_page.locator(selector).first).to_be_visible()
                    before = memory_page.screenshot(animations="disabled")
                    style.evaluate("(node) => node.remove()")
                style = memory_page.add_style_tag(content=current)
                expect(memory_page.locator(selector).first).to_be_visible()
                assert memory_page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (view, width, height)
                if view == "home" and width == 1440:
                    tiles = memory_page.locator(".home-inventory .device-tile")
                    first = tiles.nth(0).bounding_box()
                    second = tiles.nth(1).bounding_box()
                    assert first["y"] == second["y"] and first["x"] < second["x"], (first, second)
                after = memory_page.screenshot(
                    path=str(output / f"{view}-{width}x{height}-premium-2.png"), animations="disabled"
                )
                if before is not None:
                    assert before != after, (view, width, height)
                style.evaluate("(node) => node.remove()")
    browser.close()
