const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom');
const tick=()=>new Promise(r=>setImmediate(r));
async function setup(options={}){
 const dom=new JSDOM(fs.readFileSync('charts.html','utf8'),{url:'https://portal.example/charts.html',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window;
 const mock=fs.readFileSync('tests/charts-browser.py','utf8').match(/MOCK=r'''([\s\S]*?)'''/)[1];w.eval(mock);if(options.profile)Object.assign(w.fixtureProfile,options.profile);if(options.settings)w.fixtureSettings=options.settings;
 w.fixtureReads={};const from=w.fixtureClient.from;w.fixtureClient.from=table=>{w.fixtureReads[table]=(w.fixtureReads[table]||0)+1;return from(table);};
 w.matchMedia=()=>({matches:false});w.ResizeObserver=class{observe(){}};
 w.HTMLCanvasElement.prototype.getContext=()=>({setTransform(){},clearRect(){},scale(){},save(){},beginPath(){},rect(){},clip(){},fillRect(){},restore(){}});
 w.HTMLElement.prototype.scrollIntoView=()=>{};
 const owner={setData(){},update(){},applyOptions(){},createPriceLine:x=>x,removePriceLine(){},priceToCoordinate:()=>10};
 w.LightweightCharts={createChart:()=>({addCandlestickSeries:()=>owner,timeScale:()=>({subscribeVisibleLogicalRangeChange(){},fitContent(){}}),subscribeCrosshairMove(){},applyOptions(){},priceScale:()=>({width:()=>75,applyOptions(){}}),paneSize:()=>({height:500})})};
 w.eval(fs.readFileSync('charts/core.js','utf8'));w.eval(fs.readFileSync('charts/app.js','utf8'));for(let i=0;i<5;i++)await tick();
 return {dom,w,d:w.document,close:()=>dom.window.close()};
}
test('realtime replaces levels, toggles clear old lines and signout clears private data',async()=>{
 const q=await setup();try{
  assert.equal(q.d.getElementById('workspace').hidden,false);assert.equal(q.d.querySelectorAll('.level').length,2);
  q.w.handlers.olfx_market_snapshots({new:{...q.w.fixtureSnapshot,id:2,levels:[{label:'HVL',price:3705,color:'#9867d9'}]}});
  assert.equal(q.d.querySelectorAll('.level').length,1);assert.match(q.d.getElementById('levels').textContent,/HVL/);
  q.w.handlers.olfx_market_snapshots({new:{...q.w.fixtureSnapshot,id:1}});assert.equal(q.d.querySelectorAll('.level').length,1);
  q.w.authHandler('SIGNED_OUT',null);assert.equal(q.d.getElementById('workspace').hidden,true);assert.equal(q.d.querySelectorAll('.level').length,0);
 }finally{q.close();}
});
test('real-time labeling requires fresh tick and fullscreen always exposes a close control',async()=>{
 const q=await setup();try{
  assert.equal(q.d.getElementById('connection').dataset.state,'disconnected');
  q.w.fixtureSettings={id:true,ws_url:'wss://test.invalid',provider:'UI TEST FIXTURE',distribution_verified:true};q.w.handlers.olfx_chart_settings({});
  await new Promise(r=>setTimeout(r,50));
  assert.equal(q.d.getElementById('connection').dataset.state,'connected');
  q.w.fixtureSocket.emit({type:'bar',symbol:'XAUUSD',timeframe:'1m',bar:{time:1800000000,open:3710,high:3720,low:3700,close:3715},tick_time:Date.now()-900000});
  assert.equal(q.d.getElementById('connection').dataset.state,'disconnected');
  q.d.getElementById('fullscreen').click();assert.equal(q.d.getElementById('exitFullscreen').hidden,false);q.d.getElementById('exitFullscreen').click();assert.equal(q.d.getElementById('exitFullscreen').hidden,true);
 }finally{q.close();}
});
test('admin paste publishes full replacement for exact selected asset; disabled identity never gets workspace',async()=>{
 const q=await setup();try{
  q.d.getElementById('paste').value='GEX Flip: 3710.36\nHVL: 3700';q.d.getElementById('observed').value='2026-12-04T12:00';q.d.getElementById('source').value='UI TEST FIXTURE';q.d.getElementById('dataRights').checked=true;
  q.d.getElementById('dataForm').dispatchEvent(new q.w.Event('submit',{cancelable:true}));await tick();assert.match(q.d.getElementById('adminMessage').textContent,/guardada/);
  assert.equal(q.d.querySelectorAll('.level').length,2);
  q.w.authHandler('SIGNED_OUT',null);q.w.fixtureProfile={id:'fixture-admin',role:'student',status:'active',market_data_enabled:false};q.d.getElementById('retry').click();for(let i=0;i<5;i++)await tick();
  assert.equal(q.d.getElementById('workspace').hidden,true);
 }finally{q.close();}
});

test('initial subscription does not duplicate data loads and inactive heatmap frees its canvas',async()=>{
 const q=await setup();try{
  assert.equal(q.w.fixtureReads.olfx_chart_settings,1);
  assert.equal(q.w.fixtureReads.olfx_market_snapshots,1);
  await new Promise(r=>setTimeout(r,30));
  assert.equal(q.d.getElementById('heatmap').width,0);
  q.d.getElementById('fullscreen').click();
  q.d.dispatchEvent(new q.w.KeyboardEvent('keydown',{key:'Escape'}));
  assert.equal(q.d.getElementById('exitFullscreen').hidden,true);
 }finally{q.close();}
});


test('OLFX VPS feed follows the existing Market Data toggle for students and admins',async()=>{
 const settings={id:true,ws_url:'wss://precios.olonsocietyacademy.com',provider:'AXI FIXTURE',distribution_verified:false};
 for(const [profile,expected] of [[{role:'admin',status:'active'},true],[{role:'student',status:'active',market_data_enabled:true},true],[{role:'student',status:'active',market_data_enabled:false},false]]){
  const q=await setup({profile,settings});try{
   await new Promise(resolve=>setTimeout(resolve,40));
   assert.equal(!!q.w.fixtureSocket,expected);
   if(!expected)assert.equal(q.d.getElementById('workspace').hidden,true);
  }finally{q.close();}
 }
 const q=await setup({settings:{...settings,ws_url:'wss://other.example'}});try{await new Promise(resolve=>setTimeout(resolve,40));assert.equal(!!q.w.fixtureSocket,false);}finally{q.close();}
});
