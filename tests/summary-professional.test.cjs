const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {JSDOM}=require('jsdom');
const core=require('../analytics-core.js');
const source=fs.readFileSync('script.js','utf8');
const draw=source.slice(source.indexOf('function renderChart(){'),source.indexOf('\nasync function clearData()'));
function harness(records,linked=true){
  const dom=new JSDOM('<body class="atlas-dark"><strong id="olonGrowthBalance">$999</strong><div class="olGrowthPlot"><canvas id="balanceChart"></canvas></div><p id="olonGrowthCaption"></p></body>');
  const {window}=dom;let config;
  class Chart {constructor(ctx,options){config=options;}destroy(){}}
  window.Chart=Chart;window.olonMtRecords={linked:()=>linked};window.olonAnalyticsCore={...core,today:()=> '2026-11-29'};
  const sandbox={document:window.document,window,Chart,Intl,Date,cachedRecords:records,chart:null};
  vm.createContext(sandbox);vm.runInContext(draw,sandbox);
  return {window,render:()=>sandbox.renderChart(),config:()=>config};
}
test('chart period keeps capital accumulated before the selected range and sorts intraday records',()=>{
  const h=harness([
    {date:'2026-11-29',trade_time:'12:00',gain:25,entry_scope:'trade'},
    {date:'2026-10-01',deposit:1000},
    {date:'2026-11-29',trade_time:'09:00',loss:50,entry_scope:'trade'},
    {date:'2026-10-15',transfer_in:100}
  ]);
  h.window.olonGrowthPeriod='week';h.render();
  assert.deepEqual(Array.from(h.config().data.datasets[0].data),[1050,1075]);
  assert.equal(h.config().data.datasets[0].pointRadius,0);
  assert.equal(h.config().options.scales.x.ticks.maxRotation,0);
});
test('empty and disconnected charts show messages without a fabricated zero balance',()=>{
  const empty=harness([{date:'2026-01-01',deposit:1000}]);empty.window.olonGrowthPeriod='month';empty.render();
  assert.equal(empty.config(),undefined);assert.equal(empty.window.document.querySelector('canvas').hidden,true);
  assert.match(empty.window.document.querySelector('[role=status]').textContent,/No hay movimientos/);
  const off=harness([{date:'2026-11-29',deposit:1000}],false);off.render();
  assert.equal(off.window.document.querySelector('#olonGrowthBalance').textContent,'—');
  assert.match(off.window.document.querySelector('[role=status]').textContent,/Vincula tu cuenta/);
});
test('summary keeps original canvas and goal handlers while adding accessible controls',()=>{
  const dom=new JSDOM(fs.readFileSync('index.html','utf8'),{runScripts:'outside-only',pretendToBeVisual:true});
  const w=dom.window,d=w.document,canvas=d.querySelector('#balanceChart'),monthly=d.querySelector('#monthlyGoalInput'),yearly=d.querySelector('#yearlyGoalInput');
  const handlers=[monthly.getAttribute('onchange'),d.querySelector('.yearlySaveBtn').getAttribute('onclick')];
  w.olonMtRecords={linked:()=>true};w.renderChart=()=>{w.drawn=true};
  w.eval(fs.readFileSync('student-dashboard.js','utf8'));d.dispatchEvent(new w.Event('DOMContentLoaded'));
  assert.equal(d.querySelector('.olGrowthPlot canvas'),canvas);
  assert.equal(d.querySelector('.olGoalEditor #monthlyGoalInput'),monthly);
  assert.equal(d.querySelector('.olGoalEditor #yearlyGoalInput'),yearly);
  assert.deepEqual([monthly.getAttribute('onchange'),d.querySelector('.yearlySaveBtn').getAttribute('onclick')],handlers);
  const month=d.querySelector('[data-growth-period=month]');month.click();
  assert.equal(w.olonGrowthPeriod,'month');assert.equal(month.getAttribute('aria-pressed'),'true');assert.equal(w.drawn,true);
  assert.equal(d.querySelector('[data-growth-period=all]').getAttribute('aria-pressed'),'false');
  const ids=Array.from(d.querySelectorAll('[id]'),x=>x.id);assert.equal(new Set(ids).size,ids.length);
  w.close();
});
test('shared historical start keeps earlier capital and includes both date boundaries',()=>{
  const h=harness([{date:'2026-01-01',deposit:1000},{date:'2026-02-01',gain:100,entry_scope:'trade'},
    {date:'2026-11-29',loss:25,entry_scope:'trade'},{date:'2026-11-30',gain:900,entry_scope:'trade'}]);
  h.window.olonHistoryRange={bounds:()=>({start:'2026-02-01',end:'2026-11-29'})};
  h.render();assert.deepEqual(Array.from(h.config().data.datasets[0].data),[1100,1075]);
  assert.match(h.window.document.querySelector('#olonGrowthCaption').textContent,/2026-02-01 → 2026-11-29/);
});
