"""Browser acceptance for native onboarding with simulated Core REST and WebSocket responses."""
from pathlib import Path
from shutil import which
import json
import os
from urllib.parse import urlencode
from playwright.sync_api import sync_playwright, expect
root=Path('distribution/native-image/web')
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=which("google-chrome") or which("chromium"),args=['--no-sandbox'])
 ctx=browser.new_context(locale='en-US')
 page=ctx.new_page()
 done=set()
 events=[]
 blocked=[]
 logins=[]
 transport={}
 writes=[]
 apps={'fail':False,'installed':[{'name':'Terminal','slug':'test_terminal','state':'started','ingress':True}]}
 entry={'entry_id':'test-id','domain':'test_entry','title':'Example','supports_reconfigure':True,
        'supports_unload':True,'supports_options':True,'supported_subentry_types':{'service':{}}}
 device={"entity_id":"light.test","name":"Desk lamp","area_id":"desk","available_controls":["brightness","toggle"],"controls":["brightness"]}
 failed=[True]
 def route(r):
  req=r.request; path=req.url.split('stevora.test')[1].split('?')[0]
  def reply(x,status=200): r.fulfill(status=status,json=x)
  if path=='/api/onboarding':
   if failed and failed.pop(): return reply({},503)
   return reply([dict(step=k,done=k in done) for k in ('user','core_config','analytics','integration')])
  if path.startswith('/api/onboarding/'):
   key=path.split('/')[-1]
   if key=='users':
    assert 'user' not in done and req.post_data_json['name']=='Owner'
    done.add('user');return reply({'auth_code':'test-code'})
   assert req.headers.get('authorization')=='Bearer mock-access'
   done.add(key);return reply({})
  if path.startswith(('/frontend_latest/','/frontend_es5/','/config/','/profile/','/auth/authorize')):
   blocked.append(path)
   return reply({},404)
  if path=='/api/config/automation/config/test-automation':
   assert req.method=='POST' and req.headers.get('authorization')=='Bearer mock-access'
   writes.append(req.post_data_json)
   return reply({'result':'ok'})
  if path=='/api/config/config_entries/entry/test-id/reload':
   assert req.method=='POST'
   return reply({'require_restart':True})
  if path.startswith(('/api/config/config_entries/subentries/flow','/api/config/config_entries/options/flow')):
   if path.endswith('/flow'):
    expected=['test-id','service'] if '/subentries/' in path else 'test-id'
    assert req.post_data_json=={'handler':expected}
    return reply({'type':'form','flow_id':'extra-step','data_schema':[{'name':'alias','required':True}]})
   writes.append(req.post_data_json)
   return reply({'type':'create_entry'})
  if path.startswith('/api/config/config_entries/flow'):
   if req.method=='POST' and path.endswith('/flow'):
    assert req.post_data_json=={'handler':'test_entry','entry_id':'test-id'}
    return reply({'type':'form','flow_id':'test-flow','data_schema':[{'name':'host','required':True}]})
   if req.method=='GET' and path.endswith('/reauth'):
    return reply({'type':'form','flow_id':'reauth','data_schema':[{'name':'pin','required':True}]})
   if req.method=='POST':
    writes.append(req.post_data_json)
    return reply({'type':'create_entry'})
  if path=='/api/backup/upload':
   assert req.headers.get('authorization')=='Bearer mock-access'
   assert 'agent_id=hassio.local' in req.url and b'name="file"' in req.post_data_buffer
   return reply({'backup_id':'12345678'})
  if path=='/api/backup/download/abc12345':
   assert 'authSig=fixture' in req.url
   return r.fulfill(body='test archive',headers={'Content-Disposition':'attachment; filename="fixture.tar"'})
  if path=='/auth/login_flow':
   return reply({'type':'form','flow_id':'login','data_schema':[{'name':'username'},{'name':'password'}]})
  if path=='/auth/login_flow/login':
   values=req.post_data_json
   logins.append(values)
   assert values['client_id']=='http://stevora.test/'
   if 'password' in values:
    return reply({'type':'form','flow_id':'login','data_schema':[{'name':'code'}]})
   if values['code']!='001234':
    return reply({'type':'form','flow_id':'login','data_schema':[{'name':'code'}],'errors':{'base':'invalid_code'}})
   return reply({'type':'create_entry','result':'test-sign-in'})
  if path=='/auth/token': return reply(dict(access_token='mock-access',refresh_token='mock-refresh',expires_in=1800))
  if path=='/auth/providers':return reply([])
  if path.startswith('/api/hassio_ingress/'):
   assert 'ingress_session=mock-session' in req.headers.get('cookie','') or 'ingress_session=mock-session' in req.all_headers().get('cookie','')
   return r.fulfill(content_type='text/html',body='<h1>Test app</h1>')
  f=root/(path.lstrip('/') or 'index.html')
  if f.is_file():return r.fulfill(path=str(f.resolve()))
  reply({},404)
 page.route('http://stevora.test/**',route)
 def ws(sock):
  transport['socket']=sock
  sock.send(json.dumps({'type':'auth_required'}))
  def msg(raw):
   m=json.loads(raw); typ=m['type']
   if typ=='auth':return sock.send(json.dumps({'type':'auth_ok','ha_version':'test'}))
   events.append(m)
   vals={'auth/current_user':{'id':'owner','name':'Owner','is_admin':True},'get_config':dict(location_name='Home',latitude=42,longitude=25,time_zone='Europe/Sofia'),'stevora/os/v2/manifest':dict(schema_version='2.0',installation_id='test',entities=[],rooms=[]),'conversation/agent/list':{'agents':[]}}
   if typ=='stevora/os/v1/manifest/subscribe': transport['subscription']=m['id']
   vals['stevora/os/v2/manifest']={'schema_version':'2.0','installation_id':'test','entities':[device],'rooms':[{'id':'desk','name':'Desk'}],'controllable_entities':['light.test']}
   vals['stevora/os/v1/people']=[dict(entity_id='person.test',state='home',attributes=dict(friendly_name='Test resident',latitude=42.2,longitude=24.4,gps_accuracy=9),last_updated='2026-11-23T12:00:00Z')]
   vals['get_states']=[{'entity_id':'light.test','state':'on','attributes':{'brightness':128}},
                       {'entity_id':'automation.test','state':'on','attributes':{'friendly_name':'Evening routine'}}]
   vals['stevora/os/v2/manifest']['entities'] += [{'entity_id':'automation.test','name':'Evening routine','area_id':'desk'}]
   vals['automation/config']={'config':{'id':'test-automation','alias':'Evening routine',
                                        'triggers':[{'trigger':'time','at':'19:30:00'}],
                                        'actions':[{'delay':'00:00:15'}],'mode':'queued'}}
   if typ=='config_entries/update':
    entry['title']=m['title']
   if typ=='config_entries/disable':
    entry['disabled_by']=m['disabled_by']
   vals['config/device_registry/list']=[
    {'id':'lamp','name':'Factory name','name_by_user':'Workbench lamp'},
    {'id':'panel','name':'Wall controls'},
    {'id':'service','name':'Cloud service','entry_type':'service'},
   ]
   vals['config/entity_registry/list']=[
    {'entity_id':'light.test','device_id':'lamp'}, {'entity_id':'sensor.watts','device_id':'lamp'},
    {'entity_id':'switch.wall','device_id':'panel'}, {'entity_id':'light.backlight','device_id':None},
    {'entity_id':'sensor.cloud','device_id':'service'},
   ]
   vals['stevora/admin/rooms/get']={'revision':9,'rooms':[],'visibility':{'sensor.watts':'exclude'},
    'device_profiles':{'light.backlight':{'backlight_parent':'switch.wall'}},'entities':[
     device, {'entity_id':'sensor.watts','name':'Power'},
     {'entity_id':'switch.wall','name':'Wall switch','physical_parent':True},
     {'entity_id':'light.backlight','name':'Backlight','backlight_candidate':True},
     {'entity_id':'sensor.cloud','name':'Cloud reading'},
    ]}
   vals['config_entries/get']=[entry]
   vals['config_entries/get_single']={'config_entry':entry}
   vals['config_entries/update']={'config_entry':entry,'require_restart':False}
   vals['config_entries/disable']={'require_restart':False}
   vals['config_entries/flow/progress']=[{'flow_id':'reauth','handler':'test_entry','context':{'source':'reauth'}}]
   vals['backup/config/info']={'config':{'schedule':{'recurrence':'never','days':[],'time':None},
                                       'create_backup':{'agent_ids':['hassio.local']}}}
   vals['auth/sign_path']={'path':m.get('path','')+'&authSig=fixture'}
   vals['auth/long_lived_access_token']='mock-scoped-token'
   vals['supervisor/ingress/info']={'ingress_url':'/api/hassio_ingress/mock/'}
   vals['supervisor/ingress/session']={'session':'mock-session'}
   if typ=='supervisor/api':
    endpoint=m['endpoint']
    if endpoint=='/addons' and apps['fail']:
     return sock.send(json.dumps(dict(id=m['id'],type='result',success=False,error={'message':'Supervisor unavailable'})))
    vals[typ]={
     '/addons':{'addons':apps['installed']},
     '/store':{'addons':[]},
     '/backups':{'backups':[{'name':'Lab archive','slug':'abc12345','type':'full'}]},
     '/backups/abc12345/restore/full':{'job_id':'test-restore'},
     '/addons/test_terminal/info':{'name':'Terminal','options':{'port':22}},
     '/addons/test_terminal/options/validate':{'valid':m.get('data')=={'port':2222}},
    }.get(endpoint,{})
   if typ=='auth/current_user':
    vals[typ]['mfa_modules']=[{'id':'totp','name':'Authenticator app','enabled':False}]
   if typ=='auth/setup_mfa':
    vals[typ]=({'type':'form','flow_id':'totp-test','description_placeholders':{'code':'TESTSETUPKEY'},
                'data_schema':[{'name':'code'}]} if 'mfa_module_id' in m else {'type':'create_entry'})
   if typ=='config/auth/create':
    vals[typ]={'user':{'id':'new-person','name':m['name']}}
   if typ=='conversation/agent/list':
    vals[typ]={'agents':[{'id':'homeassistant','name':'Home conversation'}]}
   if typ=='assist_pipeline/pipeline/list':
    vals[typ]={'pipelines':[]}
   if typ=='assist_pipeline/pipeline/create':
    vals[typ]={'id':'test-pipeline'}
   sock.send(json.dumps(dict(id=m['id'],type='result',success=True,result=vals.get(typ,[]))))
  sock.on_message(msg)
 page.route_web_socket('**/api/websocket',ws)
 page.goto('http://stevora.test/')
 expect(page.get_by_role('heading',name='Preparing STEVORA OS')).to_be_visible()
 page.get_by_label('Display name').fill('Owner',timeout=15000)
 page.get_by_label('Username').fill('owner')
 page.get_by_label('Password',exact=True).fill('test-only-one')
 page.get_by_label('Confirm password').fill('wrong')
 page.get_by_role('button',name='Create account').click()
 expect(page.get_by_role('alert')).to_contain_text('Passwords do not match')
 page.get_by_label('Confirm password').fill('test-only-one')
 page.get_by_role('button',name='Create account').click()
 expect(page.get_by_label('Home name')).to_be_visible()
 page.reload()
 page.get_by_label('Home name').fill('New home')
 expect(page.get_by_label('Latitude')).not_to_be_visible()
 page.get_by_label('Country (two-letter code)').fill('bg')
 page.get_by_label('Time zone').fill('Europe/Sofia')
 page.get_by_label('Units').select_option('metric')
 page.route('https://tile.openstreetmap.org/**',lambda route: route.abort())
 page.get_by_role('button',name='Choose on map (OpenStreetMap)').click()
 page.get_by_role('button',name='Zoom in').click()
 page.get_by_role('button',name='Choose in sector 2, 2').focus()
 page.keyboard.press('Enter')
 picked_latitude=float(page.get_by_label('Latitude').input_value())
 picked_longitude=float(page.get_by_label('Longitude').input_value())
 assert (picked_latitude,picked_longitude)!=(42,25)
 page.get_by_role('button',name='Save home').click()
 page.get_by_role('button',name='Continue').click()
 page.get_by_role('button',name='Enter home').click()
 expect(page.locator('body')).not_to_have_class('setup-mode')
 assert done=={'user','core_config','analytics','integration'},done
 assert any(m['type']=='config/core/update' and m['location_name']=='New home'
            and m['country']=='BG' and m['time_zone']=='Europe/Sofia' and m['unit_system']=='metric'
            and (m['latitude'],m['longitude'])==(picked_latitude,picked_longitude) for m in events)
 assert any(m['type']=='analytics/preferences' and m['preferences']=={'base':False} for m in events)
 assert 'test-only-one' not in page.evaluate('JSON.stringify(sessionStorage)')
 page.locator('[data-view="system"]').click()
 page.get_by_role('button',name='Home & region').click()
 home_settings=page.get_by_role('dialog')
 home_settings.get_by_role('button',name='Choose on map (OpenStreetMap)').click()
 home_settings.get_by_role('button',name='Choose in sector 3, 2').focus()
 page.keyboard.press('Enter')
 saved_latitude=float(home_settings.get_by_label('Latitude').input_value())
 saved_longitude=float(home_settings.get_by_label('Longitude').input_value())
 home_settings.get_by_role('button',name='Save',exact=True).click()
 expect(home_settings).to_have_count(0)
 assert any(m['type']=='config/core/update' and 'elevation' not in m
            and (m.get('latitude'),m.get('longitude'))==(saved_latitude,saved_longitude) for m in events)
 page.locator('[data-view="people"]').click()
 expect(page.get_by_text('Test resident',exact=True)).to_be_visible()
 page.route('https://tile.openstreetmap.org/**',lambda route: route.abort())
 page.get_by_role('button',name='Show map').click()
 expect(page.locator('svg.presence-map circle')).to_have_count(1)
 expect(page.get_by_text('± 9 m',exact=False)).to_be_visible()
 page.locator('[data-view="devices"]').click()
 expect(page.get_by_role('button',name='Details',exact=True)).to_have_count(0)
 page.get_by_role('button',name='Desk lamp',exact=True).click()
 dialog=page.get_by_role('dialog')
 expect(dialog.get_by_role('heading',name='Desk lamp')).to_be_visible()
 slider=dialog.get_by_role('slider')
 slider.press('End')
 expect(dialog.get_by_role('button',name='Toggle')).to_have_count(0)
 page.mouse.click(3, 3)
 expect(dialog).to_have_count(0)
 assert any(e.get('service_data')=={'brightness_pct':100} and e['target']=={'entity_id':'light.test'} for e in events)
 page.locator('[data-view="system"]').click()
 page.get_by_role('button',name='Device Manager',exact=True).click()
 dialog=page.get_by_role('dialog')
 device_picker=dialog.get_by_label('Physical device')
 expect(device_picker.locator('option')).to_have_text(['Wall controls','Workbench lamp'])
 device_picker.select_option('lamp')
 dialog.get_by_role('button',name='Open',exact=True).click()
 expect(dialog.get_by_label('Entity').locator('option')).to_have_text(['Desk lamp · light.test','Power · sensor.watts'])
 dialog.get_by_label('Entity').select_option('sensor.watts')
 dialog.get_by_role('button',name='Edit',exact=True).click()
 dialog.get_by_label('STEVORA name').fill('Measured power')
 dialog.get_by_role('button',name='Save',exact=True).click()
 expect(dialog).to_have_count(0)
 assert any(m['type']=='stevora/admin/devices/update' and m['expected_revision']==9
            and m['profiles']['sensor.watts']['name']=='Measured power' for m in events)
 page.get_by_role('button',name='Visibility',exact=True).click()
 dialog.get_by_role('button',name='Entities without a physical device').click()
 expect(dialog.get_by_label('Entity').locator('option')).to_have_text(['Cloud reading · sensor.cloud'])
 dialog.get_by_role('button',name='Close',exact=True).click()
 page.get_by_role('button',name='Visibility',exact=True).click()
 dialog.get_by_label('Physical device').select_option('panel')
 dialog.get_by_role('button',name='Open',exact=True).click()
 expect(dialog.get_by_label('Entity').locator('option')).to_have_text(['Wall switch · switch.wall','Backlight · light.backlight'])
 dialog.get_by_role('button',name='Close',exact=True).click()
 page.get_by_role('button',name='Visibility',exact=True).click()
 dialog.get_by_label('Physical device').select_option('lamp')
 dialog.get_by_role('button',name='Open',exact=True).click()
 dialog.get_by_label('Entity').select_option('sensor.watts')
 dialog.get_by_role('button',name='Edit',exact=True).click()
 expect(dialog.get_by_label('Manifest visibility')).to_have_value('exclude')
 dialog.get_by_label('Manifest visibility').select_option('include')
 dialog.get_by_role('button',name='Save',exact=True).click()
 expect(dialog).to_have_count(0)
 assert any(m['type']=='stevora/admin/rooms/update' and m['expected_revision']==9
            and m['entities']==[{'entity_id':'sensor.watts','visibility':'include'}] for m in events)
 page.locator('[data-view="devices"]').click()
 device['name']='Renamed from mobile'
 transport['socket'].send(json.dumps({'type':'event','id':transport['subscription'],'event':{'manifest_changed':True}}))
 expect(page.get_by_text('Renamed from mobile',exact=True)).to_be_visible()
 page.locator('[data-view="backups"]').click()
 page.get_by_role('button',name='Schedule').click()
 page.get_by_label('Frequency').select_option('custom_days')
 page.get_by_label('System local time').fill('03:15')
 page.get_by_label('Wednesday').check()
 if output:=os.environ.get('STEVORA_PLAN_A_VISUAL'):
  path=Path(output)
  path.mkdir(parents=True,exist_ok=True)
  page.screenshot(path=str(path/'backup-schedule.png'))
 page.get_by_role('button',name='Save',exact=True).click()
 expect(page.get_by_text('Backup schedule saved.')).to_be_visible()
 assert any(m.get('type')=='backup/config/update' and
            m.get('schedule')=={'recurrence':'custom_days','days':['wed'],'time':'03:15'} for m in events)
 with page.expect_download() as downloaded:
  page.get_by_role('button',name='Download',exact=True).click()
 assert downloaded.value.path().read_bytes()==b'test archive'
 page.get_by_role('button',name='Import backup').click()
 page.get_by_label('Backup (.tar)').set_input_files({'name':'test.tar','mimeType':'application/x-tar','buffer':b'fixture'})
 page.get_by_role('button',name='Import',exact=True).click()
 expect(page.get_by_text('Backup imported.')).to_be_visible()
 page.get_by_role('button',name='Restore local backup').click()
 page.get_by_label('Backup key (if required)').fill('test-backup-key')
 page.once('dialog',lambda dialog:dialog.dismiss())
 page.get_by_role('button',name='Restore',exact=True).click()
 assert not any(m.get('endpoint')=='/backups/abc12345/restore/full' for m in events)
 page.once('dialog',lambda dialog:dialog.accept())
 page.get_by_role('button',name='Restore',exact=True).click()
 expect(page.get_by_text('Restore was requested.',exact=False)).to_be_visible()
 assert any(m.get('endpoint')=='/backups/abc12345/restore/full' and
            m.get('data')=={'background':True,'location':None,'password':'test-backup-key'} for m in events)
 page.locator('[data-view="automations"]').click()
 page.get_by_role('button',name='Edit',exact=True).click()
 editor=page.get_by_role('dialog')
 config=editor.get_by_label('Advanced editor (JSON)')
 initial=json.loads(config.input_value())
 assert initial['mode']=='queued'
 initial['actions'].append({'action':'light.turn_on','target':{'entity_id':'light.test'}})
 config.fill(json.dumps(initial))
 if output:=os.environ.get('STEVORA_PLAN_A_VISUAL'):
  page.screenshot(path=str(Path(output)/'automation-editor.png'))
 editor.get_by_role('button',name='Save',exact=True).click()
 expect(editor).to_have_count(0)
 assert writes[-1]=={'alias':'Evening routine',**initial}
 page.locator('[data-view="integrations"]').click()
 page.get_by_role('button',name='Reconfigure').click()
 page.get_by_label('host').fill('example.test')
 page.get_by_role('button',name='Confirm',exact=True).click()
 page.get_by_role('button',name='test_entry · reauth').click()
 page.get_by_label('pin').fill('1234')
 page.get_by_role('button',name='Confirm',exact=True).click()
 expect(page.get_by_role('dialog')).to_have_count(0)
 assert writes[-2:]==[{'host':'example.test'},{'pin':'1234'}],writes
 page.get_by_role('button',name='Entry settings').click()
 page.get_by_label('Integration name').fill('Renamed integration')
 page.get_by_label('Disable polling').check()
 page.get_by_role('button',name='Save',exact=True).click()
 expect(page.get_by_text('Renamed integration',exact=True)).to_be_visible()
 assert any(m['type']=='config_entries/update' and m['pref_disable_polling'] for m in events)
 page.get_by_role('button',name='Reload',exact=True).click()
 expect(page.get_by_text('Takes effect after Core restart.')).to_be_visible()
 page.once('dialog',lambda dialog:dialog.accept())
 page.get_by_role('button',name='Disable',exact=True).click()
 page.get_by_role('button',name='Enable',exact=True).click()
 expect(page.get_by_role('button',name='Disable',exact=True)).to_be_visible()
 page.get_by_role('button',name='Configure',exact=True).click()
 page.get_by_label('alias').fill('Options value')
 page.get_by_role('button',name='Confirm',exact=True).click()
 expect(page.get_by_role('dialog')).to_have_count(0)
 page.get_by_role('button',name='Subentries').click()
 page.get_by_role('button',name='Add service').click()
 page.get_by_label('alias').fill('New service')
 page.get_by_role('button',name='Confirm',exact=True).click()
 expect(page.get_by_role('dialog')).to_have_count(0)
 assert writes[-2:]==[{'alias':'Options value'},{'alias':'New service'}],writes
 page.locator('[data-view="users"]').click()
 page.get_by_role('button',name='Two-factor authentication').click()
 page.get_by_role('button',name='Continue',exact=True).click()
 page.get_by_label('TESTSETUPKEY',exact=False).fill('001234')
 page.get_by_role('button',name='Save',exact=True).click()
 expect(page.get_by_role('dialog')).to_have_count(0)
 assert any(m.get('type')=='auth/setup_mfa' and m.get('user_input')=={'code':'001234'} for m in events)
 page.get_by_role('button',name='New account').click()
 page.get_by_label('Name',exact=True).fill('Test member')
 page.once('dialog',lambda dialog:dialog.accept())
 page.get_by_role('button',name='Create',exact=True).click()
 page.get_by_label('Username').fill('test-member')
 page.get_by_label('Password',exact=True).fill('test-member-password')
 page.get_by_role('button',name='Save',exact=True).click()
 expect(page.get_by_role('dialog')).to_have_count(0)
 assert any(m.get('type')=='config/auth_provider/homeassistant/create' and m.get('user_id')=='new-person' for m in events)
 page.locator('[data-view="assist"]').click()
 page.get_by_role('button',name='Voice pipelines').click()
 page.get_by_role('button',name='Edit',exact=True).click()
 page.get_by_label('Name',exact=True).fill('Test pipeline')
 page.get_by_role('button',name='Save',exact=True).click()
 expect(page.get_by_role('dialog')).to_have_count(0)
 assert any(m.get('type')=='assist_pipeline/pipeline/create' and m.get('name')=='Test pipeline' for m in events)
 page.locator('[data-view="users"]').click()
 page.get_by_role('button',name='Generate long-lived access token').click()
 page.get_by_label('Application name').fill('Device test')
 page.get_by_role('button',name='Generate',exact=True).click()
 expect(page.get_by_label('Access token')).to_have_value('mock-scoped-token')
 page.get_by_role('button',name='Done',exact=True).click()
 assert 'mock-scoped-token' not in page.evaluate('JSON.stringify(sessionStorage)+JSON.stringify(localStorage)')
 page.locator('[data-view="apps"]').click()
 page.locator('[data-addon-action="options"]').click()
 page.get_by_label('port',exact=True).fill('2222')
 page.get_by_role('button',name='Save',exact=True).click()
 expect(page.get_by_role('dialog')).to_have_count(0)
 assert any(m.get('endpoint')=='/addons/test_terminal/options' and m.get('data')=={'options':{'port':2222}} for m in events)
 apps_nav=page.locator('[data-view="apps"]')
 apps['fail']=True
 transport['socket'].close()
 expect(page.get_by_text('Supervisor could not load installed apps.',exact=False)).to_be_visible(timeout=15000)
 expect(page.get_by_text('Terminal',exact=True)).to_be_visible()
 expect(page.locator('[data-addon-action="open"]')).to_have_count(0)
 apps['fail']=False
 installed=apps['installed']
 apps['installed']=[]
 apps_nav.click()
 expect(page.get_by_text('Terminal',exact=True)).to_have_count(0)
 expect(page.get_by_text('Supervisor could not load installed apps.',exact=False)).to_have_count(0)
 apps['installed']=installed
 apps_nav.click()
 page.locator('[data-addon-action="open"]').click()
 expect(page.get_by_role('heading',name='Test app')).to_be_visible()
 page.evaluate('sessionStorage.clear()');page.goto('http://stevora.test/')
 expect(page.get_by_role('button',name='Sign in to STEVORA')).to_be_visible()
 # A completed Home Assistant onboarding responds 404, while modern
 # /auth/providers returns an object, not a top-level array. This must not
 # leave STEVORA indefinitely waiting for Core after a VM restart.
 def completed_route(route):
  path=route.request.url.split('stevora.test')[1].split('?')[0]
  if path=='/api/onboarding':
   return route.fulfill(status=404,json={'message':'Not Found'})
  if path=='/auth/providers':
   return route.fulfill(json={'providers':[{'name':'Home Assistant Local','type':'homeassistant'}],
                              'preselect_remember_me':False})
  return route.continue_()
 page.route('http://stevora.test/api/onboarding',completed_route)
 page.route('http://stevora.test/auth/providers',completed_route)
 page.reload()
 expect(page.get_by_role('button',name='Sign in to STEVORA')).to_be_visible(timeout=12000)
 page.get_by_role('button',name='Change language').click()
 expect(page.get_by_role('button',name='Вход в STEVORA')).to_be_visible()
 page.get_by_role('button',name='Change language').click()
 page.get_by_role('button',name='Sign in to STEVORA').click()
 if output:=os.environ.get('STEVORA_PLAN_A_VISUAL'):
  path=Path(output)
  path.mkdir(parents=True,exist_ok=True)
  page.screenshot(path=str(path/'native-login.png'))
 page.get_by_label('Username').fill('owner')
 page.get_by_label('Password',exact=True).fill('test-login-password')
 page.get_by_role('button',name='Sign in',exact=True).click()
 page.get_by_label('Verification code').fill('000000')
 page.get_by_role('button',name='Sign in',exact=True).click()
 expect(page.get_by_role('alert')).to_contain_text('Sign-in was not confirmed')
 page.get_by_label('Verification code').fill('001234')
 page.get_by_role('button',name='Sign in',exact=True).click()
 expect(page.locator('body')).not_to_have_class('setup-mode')
 assert [m.get('code') for m in logins]==[None,'000000','001234']
 assert not blocked,blocked
 assert 'test-login-password' not in page.evaluate('JSON.stringify(sessionStorage)+JSON.stringify(localStorage)')
 mobile=ctx.new_page()
 mobile_requests=[]
 ios_client='https://raw.githubusercontent.com/stefan1318/HA_iOS/e1081cb7f86006eb1d11b8bca336c7247e245b0b/STEVORA/oauth/ios-client.html'
 def mobile_route(r):
  path=r.request.url.split('stevora.test')[1].split('?')[0]
  if path=='/auth/authorize':
   return r.fulfill(path=str((root/'index.html').resolve()))
  if path=='/auth/login_flow' or path=='/auth/login_flow/mobile':
   values=r.request.post_data_json
   mobile_requests.append(values)
   fields=[{'name':'username'},{'name':'password'}]
   if 'password' in values:
    fields=[{'name':'multi_factor_auth_module','options':[['totp','Authenticator'],['notify','Notification']]}]
   if 'multi_factor_auth_module' in values:
    fields=[{'name':'code'}]
   if values.get('code')=='001234':
    return r.fulfill(json={'type':'create_entry','result':'test-mobile-code'})
   return r.fulfill(json={'type':'form','flow_id':'mobile','data_schema':fields if 'code' not in values else [{'name':'code'}],
                         'errors':{'base':'invalid_code'} if 'code' in values else {}})
  return route(r)
 mobile.route('http://stevora.test/**',mobile_route)
 mobile.goto('http://stevora.test/auth/authorize?'+urlencode({
  'response_type':'code','client_id':ios_client,'redirect_uri':'com.stevora://auth/callback',
  'code_challenge':'a'*43,'code_challenge_method':'S256','state':'client-state'}))
 mobile.get_by_label('Username').fill('owner')
 mobile.get_by_label('Password',exact=True).fill('test-mobile-password')
 mobile.get_by_role('button',name='Sign in',exact=True).click()
 mobile.get_by_label('Verification method').select_option('totp')
 mobile.get_by_role('button',name='Sign in',exact=True).click()
 mobile.get_by_label('Verification code').fill('000000')
 mobile.get_by_role('button',name='Sign in',exact=True).click()
 expect(mobile.get_by_role('alert')).to_contain_text('Sign-in was not confirmed')
 assert mobile_requests[0]['code_challenge']=='a'*43
 assert mobile_requests[0]['code_challenge_method']=='S256'
 assert mobile_requests[0]['redirect_uri']=='com.stevora://auth/callback'
 assert mobile_requests[2]['multi_factor_auth_module']=='totp'
 assert mobile_requests[3]['code']=='000000'
 assert not blocked,blocked
 print('PASS: Core unavailable, owner validation and creation, token exchange, authenticated resume, home configuration, privacy choice, manifest, home, Apps reconnect and ingress, native login BG/EN with MFA, local restore request, TOTP enrollment, account creation, pipeline creation, automation JSON round-trip, map selection and country, reconfigure and reauth, entry settings, reload, disable/enable, options and subentry setup, backup import/export/schedule and mobile PKCE/MFA requests')
 browser.close()
