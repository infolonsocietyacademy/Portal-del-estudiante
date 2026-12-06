const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM}=require('jsdom');
const core=require('../analytics-core.js');
function setup(){
 const dom=new JSDOM(fs.readFileSync('index.html','utf8'),{runScripts:'outside-only',pretendToBeVisual:true});
 const w=dom.window;w.olonAnalyticsCore=core;w.olonMtRecords={linked:()=>true};
 w.eval(fs.readFileSync('student-dashboard.js','utf8'));
 w.eval(fs.readFileSync('history-range.js','utf8'));
 w.document.dispatchEvent(new w.Event('DOMContentLoaded'));w.olonHistoryRange.mount();w.olonHistoryRange.resetForUser('student');
 return {dom,w,d:w.document};
}
test('date controls synchronize across summary, results and history and reject invalid/future dates',()=>{
 const {w,d}=setup();let renders=0;w.renderRecordViews=()=>renders++;
 const range=w.olonHistoryRange;
 assert.equal(d.querySelectorAll('.olHistoryRange').length,3);
 assert.equal(range.apply('2026-02-30'),false);assert.equal(range.apply('2999-01-01'),false);assert.equal(renders,0);
 assert.equal(range.apply('2026-01-01'),true);
 assert.equal(renders,1);assert.equal(range.bounds().end,range.today());
 for(const input of d.querySelectorAll('.olHistoryRange input'))assert.equal(input.value,'2026-01-01');
 assert.equal(range.includes({date:'2025-12-31'}),false);assert.equal(range.includes({date:'2026-01-01'}),true);
 assert.equal(range.includes({date:'2999-01-01'}),false);
 range.apply('');assert.equal(range.includes({date:'2025-12-31'}),true);
 range.resetForUser('other');assert.equal(range.bounds(),null);w.close();
});
test('date range updates analytics and history together without hiding older data or counting deposits as trades',()=>{
 const {w,d}=setup();
 const rows=[{id:'old',date:'2026-01-01',gain:50,entry_scope:'trade',kind:'trading'},
 {id:'fund',date:'2026-02-01',deposit:1000,kind:'deposit'},
 {id:'win',date:'2026-02-01',gain:100,entry_scope:'trade',kind:'trading'},
 {id:'loss',date:'2026-02-02',loss:50,entry_scope:'trade',kind:'trading'}];
 w.eval('var currentUser={id:"student"};');
 w.eval(fs.readFileSync('mt5-ledger.js','utf8'));
 Object.assign(w,{isTradingRecord:core.trading,netAmount:(g,l)=>(g||0)-(l||0),escapeHTML:s=>String(s||''),money:n=>'$'+(n||0),signedTradeMoney:n=>String(n),recordHistoryActions:()=>'',totals:records=>({net:records.reduce((n,r)=>n+core.net(r),0),deposit:records.reduce((n,r)=>n+(r.deposit||0),0),withdrawal:0})});
 w.eval(fs.readFileSync('trade-history.js','utf8'));w.eval(fs.readFileSync('trader-analytics.js','utf8'));
 w.olonHistoryRange.apply('2026-02-01');w.olonHistory.render(rows);w.olonAnalytics.render(rows,'student');
 assert.match(d.querySelector('#analyticsSample').textContent,/^2 operaciones/);
 assert.equal(d.querySelector('#analyticsWinrate').textContent,'50%');
 assert.equal(d.querySelector('#historyTotal').textContent,'3');assert.equal(d.querySelector('#historyDeposits').textContent,'$1000');
 w.olonHistoryRange.apply('');w.olonHistory.render(rows);w.olonAnalytics.render(rows,'student');
 assert.match(d.querySelector('#analyticsSample').textContent,/^3 operaciones/);assert.equal(d.querySelector('#historyTotal').textContent,'4');
 w.close();
});
test('history quick periods use Puerto Rico dates, synchronize views and clear selection on manual changes',()=>{
 const {w,d}=setup();const range=w.olonHistoryRange;let renders=0;w.renderRecordViews=()=>renders++;
 const click=period=>d.querySelector('[data-range-quick="'+period+'"]').click();
 click('today');assert.equal(range.bounds().start,range.today());
 click('week');const date=new Date(range.today()+'T12:00:00Z');date.setUTCDate(date.getUTCDate()-6);
 assert.equal(range.bounds().start,date.toISOString().slice(0,10));
 assert.equal(range.includes({date:date.toISOString().slice(0,10)}),true);
 date.setUTCDate(date.getUTCDate()-1);assert.equal(range.includes({date:date.toISOString().slice(0,10)}),false);
 click('month');assert.equal(range.bounds().start,range.today().slice(0,7)+'-01');
 for(const input of d.querySelectorAll('.olHistoryRange input'))assert.equal(input.value,range.bounds().start);
 assert.equal(d.querySelectorAll('[data-range-quick][aria-pressed=true]').length,1);assert.equal(renders,3);
 range.apply('2026-01-01');assert.equal(d.querySelectorAll('[data-range-quick][aria-pressed=true]').length,0);
 click('today');d.querySelector('#historial [data-range-all]').click();assert.equal(range.bounds().start,'');
 assert.equal(d.querySelectorAll('[data-range-quick][aria-pressed=true]').length,0);
 click('month');range.resetForUser('another-student');assert.equal(range.bounds(),null);
 assert.equal(d.querySelectorAll('[data-range-quick][aria-pressed=true]').length,0);w.close();
});
