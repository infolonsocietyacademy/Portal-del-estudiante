const test=require('node:test');
const assert=require('node:assert/strict');
const calendar=require('../trading-calendar-model.js');
const trade=(id,date,net)=>({id,date,kind:'trading',entry_scope:'trade',gain:Math.max(0,net),loss:Math.max(0,-net)});

test('calendar net and win rate exclude cash and BE, matching original account analytics',()=>{
  const rows=calendar.normalize([trade('a','2026-11-02',1.15),trade('b','2026-11-02',-0.35),trade('c','2026-11-03',0),{id:'dep',date:'2026-11-02',kind:'deposit',deposit:10000}]);
  const result=calendar.summarize(rows);
  assert.equal(result.netCents,80);assert.equal(result.count,3);assert.equal(result.winRate,50);
  assert.equal(result.breakeven,1);assert.equal(result.activeDays,2);assert.equal(result.positiveDays,1);
  assert.equal(calendar.cashTotals(rows).deposit,1000000);
});
test('duplicate ledger tickets and superseded daily summaries do not duplicate results',()=>{
  const a=trade('a','2026-11-02',25);
  const rows=calendar.normalize([a,a,{date:'2026-11-02',kind:'trading',entry_scope:'daily',gain:25},trade('b','2026-11-02',-5)]);
  assert.equal(calendar.summarize(rows).netCents,2000);assert.equal(calendar.summarize(rows).count,2);
});
test('capital-only and empty sessions never inflate operations, net or win rate',()=>{
  const rows=calendar.normalize([{id:'d',date:'2026-11-02',kind:'deposit',deposit:1000},{id:'w',date:'2026-11-02',kind:'withdrawal',withdrawal:300}]);
  const result=calendar.summarize(rows);
  assert.equal(result.netCents,0);assert.equal(result.count,0);assert.equal(result.activeDays,0);
  assert.deepEqual(calendar.summarize([]),result);
});
test('month boundary weeks contain adjacent dates but totals only use the visible month',()=>{
  const cells=calendar.monthCells(2026,10);
  assert.equal(cells.length,42);assert.equal(cells[0].date,'2026-10-26');
  assert.equal(cells[0].inMonth,false);assert.equal(cells[6].date,'2026-11-01');
  const rows=calendar.normalize([trade('oct','2026-10-31',300),trade('nov','2026-11-01',15),trade('dec','2026-12-01',900)]);
  assert.equal(calendar.summarize(calendar.rowsForMonth(rows,2026,10)).netCents,1500);
});
test('month navigation handles year rollover, leap years and invalid server dates',()=>{
  assert.deepEqual(calendar.shiftMonth(2026,11,1),{year:2027,month:0});
  assert.deepEqual(calendar.shiftMonth(2026,0,-1),{year:2025,month:11});
  assert.equal(calendar.monthCells(2024,1).filter(c=>c.inMonth).length,29);
  assert.equal(calendar.monthCells(2100,1).filter(c=>c.inMonth).length,28);
  assert.equal(calendar.normalize([trade('invalid','2026-02-30',10)]).length,0);
});
test('separate refresh inputs replace the selected account rather than merging histories',()=>{
  const first=calendar.normalize([trade('one','2026-11-02',70)]);
  const second=calendar.normalize([trade('two','2026-11-02',-12)]);
  assert.equal(calendar.summarize(first).netCents,7000);
  assert.equal(calendar.summarize(second).netCents,-1200);
  assert.equal(calendar.normalize(undefined).length,0);
});

test('calendar keeps identical ticket numbers across account scopes and uses each broker clock',()=>{
 const a={...trade('a','2026-11-02',25),source_account_scope:'vault-a',source_deal_id:'1'},b={...trade('b','2026-11-02',-5),source_account_scope:'vault-b',source_deal_id:'1'};
 const deals=[{account_scope:'vault-a',deal_id:'1',broker_server:'Axi-Live',broker_time:'2026-11-03 07:00:00'},{account_scope:'vault-b',deal_id:'1',broker_server:'Other-Live',broker_time:'2026-11-04 08:00:00'}];
 const rows=calendar.normalize(calendar.brokerRows([a,b,b],deals,'Axi-Live'));
 assert.equal(rows.length,2);assert.equal(rows[0].date,'2026-11-03');assert.equal(rows[1].date,'2026-11-02');assert.equal(calendar.summarize(rows).netCents,2000);
});
