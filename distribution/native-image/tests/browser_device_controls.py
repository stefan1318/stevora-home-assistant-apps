"""Exercise the native thermostat and profile icon editor at phone width."""
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright, expect

web = Path("distribution/native-image/web")
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=which("google-chrome") or which("chromium"))
    page = browser.new_page(viewport={"width": 375, "height": 740})
    page.set_content("<main></main>")
    page.add_style_tag(path=str(web / "app.css"))
    for script in ("controls.js", "management.js"):
        page.add_script_tag(path=str(web / script))
    page.evaluate("""() => {
      const state={state:'off', attributes:{temperature:30.5,min_temp:16,max_temp:88,target_temp_step:0.5,
        hvac_modes:['heat','cool','off'],fan_modes:['low','high']}};
      openStevoraDevice({id:'climate.test',entity:()=>state,
        profile:()=>({controls:['hvac_mode','temperature','fan_mode']}),canControl:()=>true,
        temperatureUnit:"°C",tr:(bg,en)=>en,name:'AC · Living room',call:async({service,service_data})=>{
          if(service==='set_temperature')state.attributes.temperature=service_data.temperature;
          if(service==='set_hvac_mode')state.state=service_data.hvac_mode;
          document.dispatchEvent(new Event('stevora-device-update'));
        }});
    }""")
    page.get_by_role("button", name="Increase temperature", exact=True).click()
    expect(page.locator(".setpoint strong")).to_have_text("31°C")
    expect(page.get_by_role("button", name="Increase temperature", exact=True)).to_be_disabled()
    page.get_by_role("button", name="Cooling", exact=True).click()
    expect(page.get_by_role("button", name="Cooling", pressed=True)).to_be_visible()
    expect(page.get_by_role("combobox", name="Fan speed")).to_be_visible()
    expect(page.locator(".climate-dial")).to_be_visible()
    page.get_by_role("button", name="Close").click()
    page.evaluate("""async () => {
      const entity={entity_id:'climate.test',name:'AC',available_controls:[]};
      const manager=createStevoraManagement({tr:(bg,en)=>en,currentLanguage:()=>"en",refresh:async()=>{},
        call:async msg=>{
          if(msg.type==='stevora/admin/rooms/get')
            return {revision:1,rooms:[],entities:[entity],device_profiles:{}};
          if(msg.type==='config/entity_registry/list')
            return [{entity_id:'climate.test',device_id:'ac'}];
          if(msg.type==='config/device_registry/list')
            return [{id:'ac',name:'Living room AC'}];
          if(msg.type==='stevora/admin/devices/update'){
            window.saved=msg.profiles['climate.test'].icon;
            return;
          }
          throw new Error('Unexpected request: '+msg.type);
        }});
      await manager.run('devices');
    }""")
    expect(page.get_by_label("Physical device").locator("option")).to_have_text(["Living room AC"])
    page.get_by_role("button", name="Open", exact=True).click()
    expect(page.get_by_label("Entity").locator("option")).to_have_text(["AC · climate.test"])
    page.get_by_role("button", name="Edit", exact=True).click()
    page.get_by_role("radio", name="Air conditioner").check()
    page.get_by_role("button", name="Save").click()
    expect(page.get_by_role("dialog")).to_have_count(0)
    assert page.evaluate("saved") == "mdi:air-conditioner"
    browser.close()
