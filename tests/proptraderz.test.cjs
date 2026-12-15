const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM} = require('jsdom');
const fixture = `<style>#nqp_test .nqp-gex-card{display:none}#nqp_test .gex-visible{display:block}</style>
<div id="nqp_test"><div>Data is 2 hours old. Contact admin for update.</div><div class="nqp-hdr-sub">Last update: Nov 25</div>
<div class="nqp-tab-pane active" id="nqp_test_dir">Unwanted analysis</div>
<div class="nqp-tab-pane" id="nqp_test_gex"><h2>GEX Levels &amp; Expected Move</h2>
<button class="nqp-ds-pill active" data-dataset="production" onclick="window.bad=true">Production</button>
<button class="nqp-ds-pill" data-dataset="eod">EOD</button>
<button class="nqp-gex-pill active" data-gex-group="futures">Futures</button>
<button class="nqp-gex-pill" data-gex-group="commodities">Commodities</button>
<div class="nqp-ds-panel" id="nqp_test_ds_production"><div class="nqp-gex-card" data-gex-group="futures">NQ<button class="nqp-copy-btn" data-copy="GEX Flip: 100">Copy</button></div><div class="nqp-gex-card" data-gex-group="commodities">GC</div></div>
<div class="nqp-ds-panel" id="nqp_test_ds_eod" style="display:none"><div class="nqp-gex-card" data-gex-group="commodities">EOD GC</div></div>
<script>window.bad=true</script><img src="https://evil.invalid" onerror="window.bad=true"><a href="javascript:alert(1)">Unsafe link</a><div style="background:url(https://evil.invalid)">Unsafe style</div></div></div>`;
function setup(fetcher, configure = () => {}) {
  const section = fs.readFileSync('index.html', 'utf8').match(/<section id="propTraderzPage"[\s\S]*?<\/section>/)[0];
  const dom = new JSDOM('<main id="portal" class="hidden">' + section + '</main>', {runScripts:'outside-only'});
  const w = dom.window;
  w.AbortController = AbortController; w.olfxMarketAccess={allowed:()=>true};
  w.fetch = fetcher;
  configure(w);
  w.eval(fs.readFileSync('proptraderz.js', 'utf8'));
  const page = w.document.getElementById('propTraderzPage');
  return {dom, w, page, view:w.document.getElementById('ptzFrameHost').shadowRoot, enter() {
    w.document.getElementById('portal').classList.remove('hidden'); page.classList.remove('hidden');
    w.dispatchEvent(new w.CustomEvent('olon:pagechange',{detail:{id:page.id}}));
  }};
}
const tick = () => new Promise(resolve => setImmediate(resolve));
test('loads only GEX, keeps markets/datasets/copy and strips provider executable content', async () => {
  let calls=0, copied='';
  const s = setup(async()=>{calls++;return {ok:true,json:async()=>({content:{rendered:fixture}})};});
  try {
    Object.defineProperty(s.w.navigator, 'clipboard', {value:{writeText:async text=>{copied=text;}}});
    assert.equal(calls,0);
    s.enter(); await tick();
    assert.equal(calls,1);
    assert.match(s.view.textContent,/Data is 2 hours old/);
    assert.doesNotMatch(s.view.textContent,/Unwanted analysis/);
    assert.equal(s.view.querySelector('script,img,a,[onclick],[onerror]'),null);
    assert.equal(s.view.querySelector('[style*="evil"]'),null);
    assert.equal(s.view.querySelector('.nqp-gex-card.gex-visible').textContent,'NQ');
    assert.equal(s.view.querySelector('.nqp-copy-btn'),null,'no copy action without a valid market header');
    s.view.querySelector('[data-gex-group="commodities"]').click();
    assert.equal(s.view.querySelector('.nqp-gex-card.gex-visible').textContent,'GC');
    s.view.querySelector('[data-dataset="eod"]').click();
    assert.equal(s.view.querySelector('#nqp_test_ds_production').style.display,'none');
    assert.equal(s.view.querySelector('#nqp_test_ds_eod').style.display,'');
    s.enter(); await tick(); assert.equal(calls,1);
    s.w.document.getElementById('ptzReload').click(); await tick(); assert.equal(calls,2);
    s.w.document.getElementById('portal').classList.add('hidden'); await tick();
    assert.equal(s.view.childNodes.length,0);
  } finally {s.dom.window.close();}
});
test('leaving while loading cancels the request and prevents late data from appearing', async()=>{
  let resolve, signal;
  const s=setup((url,options)=>{signal=options.signal;return new Promise(done=>{resolve=done;});});
  try {
    s.enter();
    s.w.dispatchEvent(new s.w.CustomEvent('olon:pagechange',{detail:{id:'dashboard'}}));
    assert.equal(signal.aborted,true);
    resolve({ok:true,json:async()=>({content:{rendered:fixture}})});await tick();
    assert.equal(s.view.childNodes.length,0);
  } finally {s.dom.window.close();}
});
test('a changed or unavailable provider shows a retry message without loading the full analyzer', async()=>{
  const s=setup(async()=>({ok:true,json:async()=>({content:{rendered:'<h1>Provider unavailable</h1>'}})}));
  try {s.enter();await tick();assert.match(s.w.document.getElementById('ptzStatus').textContent,/Recargar/);assert.equal(s.view.childNodes.length,0);assert.equal(s.view.querySelector('iframe'),null);assert.equal(s.page.querySelector('#olfxChartsFrame').hasAttribute('src'),false);}
  finally {s.dom.window.close();}
});

test('Copy for TradingView is the only copy action and exports numeric CSV', async () => {
  const block = '── NQ KEY LEVELS | 2026-11-28 ──\nGEX Flip: 26,641 → Price BELOW flip = MM amplifying moves\nGEX Flip 0DTE: 26,122\nCall Resistance: 26,132, 26,232\nPut Support: 26,032, 25,531\nExpected Move Daily (±625)\nHigh: 26,659 ← upper bound for today\nLow: 25,409\nExpected Move Weekly (±1,396)\nHigh: 27,430\nLow: 24,638\nSource: PropTraderz.com | IBKR';
  const html = fixture.replace('data-copy="GEX Flip: 100"', 'data-copy="' + block + '"');
  const s = setup(async()=>({ok:true,json:async()=>({content:{rendered:html}})}));
  let copied='';
  try {
    Object.defineProperty(s.w.navigator,'clipboard',{value:{writeText:async text=>{copied=text;}}});
    s.enter(); await tick();
    assert.equal(s.view.querySelectorAll('.ptz-tv-btn').length,1);
    s.view.querySelector('.ptz-tv-btn').click(); await tick();
    assert.equal(copied, [
      'NQ,yellow,dashed,-2,GEX Flip,26641;',
      'NQ,yellow,dotted,-2,GEX Flip 0DTE,26122;',
      'NQ,red,solid,-2,Call Resistance,26132,26232;',
      'NQ,lime,solid,-2,Put Support,26032,25531;',
      'NQ,white,dashed,-2,EM Daily High,26659;',
      'NQ,white,dashed,-2,EM Daily Low,25409;',
      'NQ,orange,dashed,-2,EM Weekly High,27430;',
      'NQ,orange,dashed,-2,EM Weekly Low,24638;'
    ].join('\n'));
    assert.match(s.w.document.getElementById('ptzStatus').textContent,/Formato TradingView copiado/);
    assert.equal(s.view.querySelector('.nqp-copy-btn:not(.ptz-tv-btn)'),null,'Copy Levels is removed');
    s.w.document.getElementById('ptzReload').click();await tick();
    assert.equal(s.view.querySelectorAll('.ptz-tv-btn').length,1,'reload must not duplicate buttons');
  } finally {s.dom.window.close();}
});
test('TradingView clipboard failures show the permission error without claiming a successful copy', async () => {
  const html=fixture.replace('data-copy="GEX Flip: 100"','data-copy="── GC KEY LEVELS | 2026-11-28 ──\nGEX Flip: 3,663.71"');
  const s=setup(async()=>({ok:true,json:async()=>({content:{rendered:html}})}));
  try {
    Object.defineProperty(s.w.navigator,'clipboard',{value:{writeText:async()=>{throw new Error('Denied');}}});
    s.enter();await tick();s.view.querySelector('.ptz-tv-btn').click();await tick();
    assert.match(s.w.document.getElementById('ptzStatus').textContent,/no permitió copiar/);
  } finally {s.dom.window.close();}
});

test('OLFX desk keeps instrument selection across groups and datasets while preserving exports', async () => {
  const card = (ticker, group, value) => `<div class="nqp-gex-card" data-gex-group="${group}"><div class="nqp-gex-card-hdr"><div><div class="nqp-gex-card-title" style="color:magenta">${ticker}</div><div class="nqp-gex-card-price">${ticker} Futures • Price: ${value} • Prev Close: 100</div></div><div class="nqp-flip-badge">Below Flip — Bearish</div></div><div class="nqp-gex-body"><div class="nqp-gex-row"><span class="nqp-gex-lbl">GEX Flip</span><span class="nqp-gex-val">${value}</span></div><button class="nqp-copy-btn" data-copy="── ${ticker} KEY LEVELS | 2026-11-28 ──\nGEX Flip: ${value}">Copy Levels</button></div></div>`;
  const html = `<style>#nqp_desk .nqp-gex-card{color:magenta}</style><div id="nqp_desk"><div class="nqp-tab-pane" id="nqp_desk_gex"><div class="nqp-sec"><div class="nqp-sec-hdr">Provider heading</div><div class="nqp-dataset-bar"><button class="nqp-ds-pill active" data-dataset="production">Intraday</button><button class="nqp-ds-pill" data-dataset="eod">EOD</button></div><div class="nqp-gex-pills"><button class="nqp-gex-pill active" data-gex-group="futures">Futures</button><button class="nqp-gex-pill" data-gex-group="commodities">Commodities</button></div><div class="nqp-ds-panel" id="nqp_desk_ds_production">${card('NQ','futures',101)}${card('ES','futures',102)}${card('GC','commodities',103)}</div><div class="nqp-ds-panel" id="nqp_desk_ds_eod">${card('NQ','futures',201)}${card('ES','futures',202)}${card('GC','commodities',203)}</div></div></div></div>`;
  const s=setup(async()=>({ok:true,json:async()=>({content:{rendered:html}})}));
  let copied='';
  try {
    Object.defineProperty(s.w.navigator,'clipboard',{value:{writeText:async text=>{copied=text;}}});
    s.enter();await tick();
    const panel=()=>s.view.querySelector('.nqp-ds-panel:not([style*="none"])');
    const instrument=()=>panel().querySelector('.gex-visible .nqp-gex-card-title').textContent;
    const choose=symbol=>[...s.view.querySelectorAll('.olfxInstrumentButton')].find(b=>b.textContent===symbol).click();
    assert.equal(instrument(),'NQ');
    assert.equal(s.view.querySelector('style'),null,'remote provider CSS is not retained');
    assert.equal(s.view.querySelector('link').getAttribute('href'),'./olfx-market-data.css?v=20261130-radar-1');
    assert.equal(s.view.querySelector('.nqp-sec-hdr'),null);
    assert.equal(s.view.querySelector('[style*="magenta"]'),null);
    choose('ES');assert.equal(instrument(),'ES');
    assert.equal(s.view.querySelector('[data-gex-group="commodities"]').textContent,'Commodities');
    s.view.querySelector('[data-gex-group="commodities"]').click();assert.equal(instrument(),'GC');
    s.view.querySelector('[data-gex-group="futures"]').click();assert.equal(instrument(),'ES');
    s.view.querySelector('[data-dataset="eod"]').click();assert.equal(instrument(),'ES');
    panel().querySelector('.gex-visible .ptz-tv-btn').click();await tick();
    assert.equal(copied,'ES,yellow,dashed,-2,GEX Flip,202;');
    assert.equal(panel().querySelector('.gex-visible .olfxQuote').textContent,'202');
    const mobileSelect=s.view.querySelector('.olfxDatasetSelect');
    mobileSelect.value='production';mobileSelect.dispatchEvent(new s.w.Event('change'));
    assert.equal(instrument(),'ES');
    assert.equal(panel().querySelector('.gex-visible .olfxQuote').textContent,'102');
  } finally {s.dom.window.close();}
});

function updateFixture(value=100, dataset='production') {
  const card=(symbol, amount)=>`<div class="nqp-gex-card" data-gex-group="futures"><div class="nqp-gex-card-title">${symbol}</div><div class="nqp-gex-body"><div class="nqp-gex-row"><span class="nqp-gex-lbl">DEX D+</span><span class="nqp-gex-val">${amount+10}</span></div><button class="nqp-copy-btn" data-copy="── ${symbol} KEY LEVELS | 2026-11-30 ──\nGEX Flip: ${amount}">Copy</button></div></div>`;
  return `<div id="nqp_clock"><div class="nqp-tab-pane" id="nqp_clock_gex"><div class="nqp-dataset-bar"><button class="nqp-ds-pill active" data-dataset="${dataset}">Intraday • Nov 25, 2026, 3:09 PM ET</button></div><div class="nqp-gex-pills"><button class="nqp-gex-pill active" data-gex-group="futures">Futures</button></div><div class="nqp-ds-panel" id="nqp_clock_ds_${dataset}">${card('NQ',value)}${card('ES',value+1)}</div></div></div>`;
}
function fakeClock(w) {
  let now=Date.parse('2026-11-30T12:00:00Z'), id=0;
  const tasks=new Map(), RealDate=w.Date;
  w.Date=class extends RealDate {constructor(...args){super(...(args.length?args:[now]));} static now(){return now;}};
  w.setTimeout=(fn, delay)=>{tasks.set(++id,{fn,at:now+delay});return id;};
  w.clearTimeout=key=>tasks.delete(key);
  return async milliseconds=>{
    const end=now+milliseconds;
    while(true){const due=[...tasks].filter(([,task])=>task.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!due)break;now=due[1].at;tasks.delete(due[0]);due[1].fn();await tick();}
    now=end;await tick();
  };
}
test('update center uses source observation time, hides the price list and preserves dealer exports', async()=>{
  const s=setup(async()=>({ok:true,json:async()=>({content:{rendered:updateFixture()}})}));
  let copied='';
  try{
    Object.defineProperty(s.w.navigator,'clipboard',{value:{writeText:async text=>{copied=text;}}});
    s.enter();await tick();
    assert.equal(s.view.querySelector('.olfxLevelsHeading'),null);
    assert.equal(s.view.querySelector('.olfxLevelsPanel').hidden,true);
    assert.equal(s.view.querySelector('time').dateTime,'2026-11-25T20:09:00.000Z','observation time is converted from New York, never from the export date');
    assert.equal(s.view.querySelector('.olfxCheckTime').textContent,'05:00');
    s.view.querySelector('.ptz-tv-btn').click();await tick();
    assert.match(copied,/NQ,aqua,dashed,-2,DEX D\+,110;/);
    assert.match(s.view.querySelector('.olfxUpdateState').textContent,/Data copiada/);
  }finally{s.dom.window.close();}
});
test('automatic checks preserve selection, detect changed points, survive errors and pause when hidden', async()=>{
  let calls=0, value=100, fail=false, advance;
  const s=setup(async()=>{calls++;if(fail)throw new Error('offline');return {ok:true,json:async()=>({content:{rendered:updateFixture(value)}})};},w=>{advance=fakeClock(w);});
  try{
    s.enter();await tick();
    [...s.view.querySelectorAll('.olfxInstrumentButton')].find(button=>button.textContent==='ES').click();
    value=200;
    await advance(299000);assert.equal(calls,1);assert.equal(s.view.querySelector('.olfxCheckTime').textContent,'00:01');
    await advance(1000);assert.equal(calls,2);
    assert.equal(s.view.querySelector('.olfxInstrumentButton[aria-pressed="true"]').textContent,'ES');
    assert.equal(s.view.querySelector('.gex-visible .olfxUpdateState').dataset.state,'new');
    await advance(300000);assert.equal(calls,3);assert.equal(s.view.querySelector('.gex-visible .olfxUpdateState').dataset.state,'new','new data notice persists until copied');
    fail=true;await advance(300000);assert.equal(calls,4);
    assert.match(s.w.document.getElementById('ptzStatus').textContent,/Se conserva/);
    assert.equal(s.view.querySelector('.olfxInstrumentButton[aria-pressed="true"]').textContent,'ES');
    Object.defineProperty(s.w.document,'visibilityState',{configurable:true,value:'hidden'});
    s.w.document.dispatchEvent(new s.w.Event('visibilitychange'));await advance(600000);assert.equal(calls,4);
    fail=false;Object.defineProperty(s.w.document,'visibilityState',{configurable:true,value:'visible'});
    s.w.document.dispatchEvent(new s.w.Event('visibilitychange'));await tick();assert.equal(calls,5);
    s.w.dispatchEvent(new s.w.CustomEvent('olon:pagechange',{detail:{id:'dashboard'}}));
    await advance(600000);assert.equal(calls,5);
  }finally{s.dom.window.close();}
});
test('missing observation time is explicit and does not borrow the export date',async()=>{
  const html=updateFixture().replace('Nov 25, 2026, 3:09 PM ET','Unknown');
  const s=setup(async()=>({ok:true,json:async()=>({content:{rendered:html}})}));
  try{s.enter();await tick();assert.equal(s.view.querySelector('time'),null);assert.match(s.view.textContent,/Hora no disponible/);}
  finally{s.dom.window.close();}
});

function radarFixture(price = '26,034', block = null, rows = '') {
  const raw = block ?? '── NQ KEY LEVELS | 2026-11-30 ──\nGEX Flip: 26,000\nGEX Flip 0DTE: 26,030\nCall Resistance: 26,600, 26,200, 25,999\nCall Resistance 0DTE: 26,180\nPut Support: 25,850, 25,800, 26,050\nResistance (net GEX): 26,150\nSupport (net GEX): 25,900\nExpected Move Daily (±625)\nHigh: 26,659\nLow: 25,409';
  return updateFixture().replace(/<div class="nqp-gex-body">[\s\S]*?<\/button>/, `<div class="nqp-gex-card-price">NQ Futures • Price: ${price} • Prev Close: 26,000</div><div class="nqp-gex-body">${rows}<div class="nqp-gex-em"><div class="nqp-gex-em-box">Expected Move Daily ±625</div></div><button class="nqp-copy-btn" data-copy="${raw}">Copy</button>`);
}
test('radar finds the nearest levels on the correct side, keeps primary flip and removes Expected Move cards', async()=>{
  const s=setup(async()=>({ok:true,json:async()=>({content:{rendered:radarFixture()}})}));
  try {
    s.enter();await tick();
    const radar=s.view.querySelector('.olfxRadar');
    const row=kind=>radar.querySelector(`[data-kind="${kind}"]`);
    assert.match(row('resistance').textContent,/26,150.*A 116 pts/);
    assert.match(row('support').textContent,/25,900.*A 134 pts/);
    assert.match(row('pivot').textContent,/26,000.*Precio por encima/);
    assert.match(radar.querySelector('.olfxRadarRange').getAttribute('aria-label'),/26,034.*25,900.*26,150/);
    assert.equal(s.view.querySelector('.nqp-gex-em,.olfxMarketAside'),null);
    assert.equal(s.view.querySelector('.olfxRadarCenter').textContent.includes('Expected Move'),false);
    assert.equal(s.view.querySelector('.olfxRadarFlip').style.left,'40%');
  } finally{s.dom.window.close();}
});
test('missing reference, wrong-side levels and equal boundaries never create invented distances or a misleading range', async()=>{
  for (const [price, block, expected] of [
    ['—',null,/Precio no disponible/],
    ['26,034','── NQ KEY LEVELS ──\nGEX Flip: 27,000\nCall Resistance: 25,000\nPut Support: 27,000',/Sin nivel disponible/],
    ['26,034','── NQ KEY LEVELS ──\nGEX Flip: 26,034\nCall Resistance: 26,034\nPut Support: 26,034',/A 0 pts/]
  ]) {
    const s=setup(async()=>({ok:true,json:async()=>({content:{rendered:radarFixture(price,block)}})}));
    try{s.enter();await tick();const radar=s.view.querySelector('.olfxRadar');assert.match(radar.textContent,expected);assert.equal(radar.querySelector('.olfxRadarRange'),null);assert.doesNotMatch(radar.textContent,/NaN|Infinity/);}
    finally{s.dom.window.close();}
  }
});
test('radar handles decimal prices and DOM-only levels without confusing 0DTE with the primary flip', async()=>{
  const rows=[['GEX Flip 0DTE','1.0825'],['GEX Flip Point','1.08'],['Call Resistance','1.085'],['Put Support','1.079']].map(([label,value])=>`<div class="nqp-gex-row"><span class="nqp-gex-lbl">${label}<span class="nqp-tip">?</span></span><span class="nqp-gex-val">${value}</span></div>`).join('');
  const s=setup(async()=>({ok:true,json:async()=>({content:{rendered:radarFixture('1.082','── EURUSD KEY LEVELS ──',rows)}})}));
  try{s.enter();await tick();const radar=s.view.querySelector('.olfxRadar');assert.match(radar.querySelector('[data-kind="pivot"]').textContent,/1.08Precio por encima/);assert.match(radar.querySelector('[data-kind="resistance"]').textContent,/1.085.*A 0.003 pts/);}
  finally{s.dom.window.close();}
});

test('extractor recovers a moved WordPress page from public HTML with a nested GEX wrapper', async()=>{
  const urls=[];
  const nested=fixture.replace('<div class="nqp-tab-pane" id="nqp_test_gex">','<div class="provider-wrapper"><div class="nqp-tab-pane" id="nqp_test_gex">')+'</div>';
  const s=setup(async url=>{urls.push(url);return urls.length===1?{ok:false,status:404}:{ok:true,text:async()=>nested};});
  try{s.enter();await tick();
    assert.equal(urls.length,2);
    assert.match(urls[1],/market-direction-analyzer\/$/);
    assert.equal(s.view.querySelector('.nqp-gex-card.gex-visible').textContent,'NQ');
    assert.equal(s.view.querySelector('script,img,[onclick]'),null);
  }finally{s.dom.window.close();}
});
test('extractor honors explicit provider access denial without trying other routes', async()=>{
  let calls=0;
  const s=setup(async()=>{calls++;return {ok:false,status:403};});
  try{s.enter();await tick();
    assert.equal(calls,1);
    assert.match(s.w.document.getElementById('ptzStatus').textContent,/HTTP 403/);
    assert.match(s.w.document.getElementById('ptzStatus').textContent,/Importar HTML guardado/);
    assert.equal(s.view.childNodes.length,0);
  }finally{s.dom.window.close();}
});
