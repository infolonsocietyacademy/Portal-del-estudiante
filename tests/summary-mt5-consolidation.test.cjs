const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('student-dashboard.js','utf8');
const start=source.indexOf('function consolidateVerifiedAccounts(');
const end=source.indexOf('function mt5Overview()',start);
assert.ok(start>=0&&end>start);
const consolidate=vm.runInNewContext('('+source.slice(start,end).trim()+')');
const account=(id,extra={})=>({id,platform:'mt5',status:'active',is_primary:id==='a',last_sync_at:'2026-12-27T20:00:00Z',backfill_done:true,currency:'USD',balance:1000,equity:1050,wins:2,losses:1,closed_trades:4,net_profit:50,month_net:40,today_net:12,week_net:20,...extra});
test('two MT5 accounts combine real balances and use weighted win rate; duplicate snapshot counts once',()=>{
 const a=account('a'),b=account('b',{balance:2000,equity:2100,wins:1,losses:6,closed_trades:7,net_profit:250});
 const output=consolidate([a,b,{...b}]);
 assert.equal(output.accounts.length,2);assert.equal(output.primary.id,'a');
 assert.equal(output.verified.length,2);assert.equal(output.totals.balance,3000);
 assert.equal(output.totals.equity,3150);assert.equal(output.totals.net,300);
 assert.equal(output.totals.trades,11);assert.equal(output.totals.winrate,30);
 assert.equal(output.totals.today,24);
});
test('pending, revoked and non-MT5 accounts cannot inflate the totals',()=>{
 const output=consolidate([account('a'),account('b',{backfill_done:false}),account('c',{status:'revoked'}),account('d',{platform:'mt4'}),account('e',{last_sync_at:null})]);
 assert.equal(output.accounts.length,3);assert.equal(output.verified.length,1);assert.equal(output.totals.balance,1000);
});
test('repeated account snapshots use most recent synchronization and never masked login',()=>{
 const output=consolidate([account('a',{login_masked:'**01'}),account('b',{login_masked:'**01'}),account('a',{last_sync_at:'2026-12-27T21:00:00Z',balance:1100})]);
 assert.equal(output.accounts.length,2);assert.equal(output.totals.balance,2100);
});
test('never add different currencies or unknown monetary fields; trade count remains valid',()=>{
 let output=consolidate([account('a'),account('b',{currency:'EUR'})]);
 assert.equal(output.currency,null);assert.equal(output.totals.net,null);assert.equal(output.totals.trades,8);
 output=consolidate([account('a',{balance:null}),account('b')]);
 assert.equal(output.totals.balance,null);assert.equal(output.totals.net,100);
 output=consolidate([account('a',{wins:0,losses:0})]);
 assert.equal(output.totals.winrate,null);
});
test('multi-account summary cannot be replaced by primary-only selected period records',()=>{
 assert.match(source,/if\(!allowPeriodRecords\|\|multiAccount\|\|/);
 assert.match(source,/if\(multiAccount\)\{[\s\S]*?profile\.totals\.winrate[\s\S]*?return;/);
 assert.match(source,/layout\.append\(top,welcome,mtOverview\.block,kpiBlock/);
});
