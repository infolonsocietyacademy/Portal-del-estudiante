"""UI integration fixtures only; no test prices or tokens ship to product runtime."""
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
MOCK=r'''
window.fixtureProfile={id:'fixture-admin',role:'admin',status:'active',market_data_enabled:false};
window.fixtureSettings={id:true,ws_url:null,provider:'',distribution_verified:false};
window.fixtureSnapshot={id:1,symbol:'XAUUSD',source:'UI TEST FIXTURE',created_at:new Date().toISOString(),observed_at:new Date().toISOString(),levels:[{label:'GEX Flip',price:3710,color:'#b77900'},{label:'Call Resistance',price:3720,color:'#df4565'}],heatmap:[]};
window.handlers={};window.authHandler=null;window.fixtureRows=[];
const builder=(table)=>{
 const state={payload:null,action:'select',filters:{}};
 const out={select(){return out;},eq(k,v){state.filters[k]=v;return out;},order(){return out;},limit(){return out;},insert(v){state.payload=v;state.action='insert';return out;},update(v){state.payload=v;state.action='update';return out;},maybeSingle(){return Promise.resolve(value(true));},single(){return Promise.resolve(value(true));},then(a,b){return Promise.resolve(value(false)).then(a,b);}};
 function value(single){if(table==='profiles')return {data:window.fixtureProfile,error:null};if(table==='olon_portal_maintenance')return {data:{enabled:false},error:null};if(table==='olfx_chart_settings'){if(state.action==='update')Object.assign(window.fixtureSettings,state.payload);return {data:window.fixtureSettings,error:null};}if(state.action==='insert'){window.fixtureSnapshot={...state.payload,id:3,created_at:new Date().toISOString()};return {data:window.fixtureSnapshot,error:null};}return {data:single?window.fixtureSnapshot:[window.fixtureSnapshot],error:null};}
 return out;
};
window.fixtureClient={from:builder,channel:()=>{const c={on(type,filter,fn){window.handlers[filter.table]=fn;return c;},subscribe(fn){queueMicrotask(()=>fn('SUBSCRIBED'));return c;}};return c;},removeChannel:async()=>{},auth:{getUser:async()=>({data:{user:{id:'fixture-admin',email:'erickinventus@gmail.com'}}}),getSession:async()=>({data:{session:{access_token:'TEST_FIXTURE'}}}),onAuthStateChange(fn){window.authHandler=fn;}}};
window.supabase={createClient:()=>window.fixtureClient};
class FixtureSocket{static CONNECTING=0;static OPEN=1;static CLOSED=3;constructor(){this.readyState=0;window.fixtureSocket=this;setTimeout(()=>{this.readyState=1;this.onopen?.();},10);}send(raw){const m=JSON.parse(raw);if(m.type==='auth'){this.emit({type:'ready',provider:'UI TEST FIXTURE',broker_symbol:m.symbol,price_basis:'bid'});this.emit({type:'history',symbol:m.symbol,timeframe:m.timeframe,bars:[{time:1800000000,open:3710,high:3720,low:3700,close:3715}]});this.emit({type:'bar',symbol:m.symbol,timeframe:m.timeframe,bar:{time:1800000000,open:3710,high:3720,low:3700,close:3715},tick_time:Date.now()});}if(m.type==='ping')this.emit({type:'pong',id:m.id});}emit(m){this.onmessage?.({data:JSON.stringify(m)});}close(){this.readyState=3;this.onclose?.({code:1000});}}window.WebSocket=FixtureSocket;
'''
with sync_playwright() as p:
 browser=p.chromium.launch(headless=True,executable_path="/usr/bin/chromium",args=["--no-sandbox"])
 page=browser.new_page(viewport={'width':1440,'height':1000});errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.route('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0',lambda route:route.fulfill(status=200,content_type='application/javascript',body=MOCK))
 page.route('http://127.0.0.1:8766/charts.html',lambda route:route.fulfill(status=200,content_type='text/html',body=(ROOT/'charts.html').read_text().replace("if(window.top===window.self)","if(false)")))
 page.goto('http://127.0.0.1:8766/charts.html');page.wait_for_selector('#workspace:visible')
 assert page.locator('.level').count()==2
 assert page.locator('#connection').get_attribute('data-state')=='disconnected'
 # Incoming INSERT replaces, never merges, old lines.
 page.evaluate("handlers.olfx_market_snapshots({new:{...fixtureSnapshot,id:2,levels:[{label:'HVL',price:3705,color:'#9867d9'}]}})")
 assert page.locator('.level').count()==1 and 'HVL' in page.locator('#levels').inner_text()
 page.evaluate("fixtureSettings={id:true,ws_url:'wss://test.invalid',provider:'UI TEST FIXTURE',distribution_verified:true};handlers.olfx_chart_settings({new:fixtureSettings})")
 page.wait_for_function("document.getElementById('connection').dataset.state==='connected'")
 assert page.locator('#emptyChart').is_hidden()
 page.locator('[data-tf="4H"]').click();page.wait_for_function("document.getElementById('connection').dataset.state==='connected'")
 # Stale upstream quote must never remain labeled live.
 page.evaluate("fixtureSocket.emit({type:'bar',symbol:'XAUUSD',timeframe:'4H',bar:{time:1800000000,open:3710,high:3720,low:3700,close:3715},tick_time:Date.now()-900000})")
 assert page.locator('#connection').get_attribute('data-state')=='disconnected'
 page.locator('#paste').fill('GEX Flip: 3710.36\nHVL: 3700');page.locator('#source').fill('UI TEST FIXTURE')
 page.locator('#observed').fill('2026-12-04T12:00');page.locator('#dataRights').check();page.locator('#adminAsset').select_option('XAUUSD');page.locator('#publish').click()
 page.wait_for_function("document.getElementById('adminMessage').textContent.includes('guardada')")
 assert page.locator('.level').count()==2
 for size in [(390,844),(768,1024),(1440,1000)]:
  page.set_viewport_size({'width':size[0],'height':size[1]});page.wait_for_timeout(80)
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),size
  page.locator('#fullscreen').click();assert page.locator('#exitFullscreen').is_visible();page.locator('#exitFullscreen').click()
 page.locator('#theme').click();assert page.locator('body').get_attribute('class')=='dark'
 page.screenshot(path='/tmp/olfx-charts-desktop.png',full_page=True)
 page.set_viewport_size({'width':390,'height':844});page.screenshot(path='/tmp/olfx-charts-mobile.png',full_page=True)
 page.evaluate("authHandler('SIGNED_OUT',null)");assert page.locator('#workspace').is_hidden();assert page.locator('#gate').is_visible();assert page.locator('.level').count()==0
 assert not errors,errors
 browser.close()
 print('PASS: real chart rendering; Realtime replacement; timeframe; stale feed; publishing; access revocation; desktop/iPad/mobile overflow; fullscreen; theme')
