const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('student-dashboard.js','utf8');
const start=source.indexOf('function consolidateVerifiedAccounts(');
const end=source.indexOf('function mt5Overview(',start);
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


test('Trader Card displays the verified subtotal and individual balances as accounts sync',()=>{
 const from=source.indexOf('mt5Overview(profile=>')+'mt5Overview('.length;
 const to=source.indexOf('\n    });',from);
 const balanceMetric={card:{dataset:{}},value:{},name:{}};
 const render=vm.runInNewContext('('+source.slice(from,to)+'\n})',{balanceMetric,money:v=>v==null?'—':Number(v).toFixed(2)});
 const first=account('a',{login_masked:'••••1111',balance:125});
 const second=account('b',{login_masked:'••••2222',balance:75});
 render(consolidate([first,{...second,last_sync_at:null}]));
 assert.equal(balanceMetric.value.textContent,'125.00');
 assert.equal(balanceMetric.name.textContent,'Balance parcial MT5');
 assert.match(balanceMetric.card.dataset.accountBalances,/••••2222 · Saldo pendiente/);
 render(consolidate([first,second,second]));
 assert.equal(balanceMetric.name.textContent,'Balance total MT5');
 assert.equal(balanceMetric.value.textContent,'200.00');
 assert.match(balanceMetric.card.dataset.accountBalances,/••••2222 · 75.00 USD/);
 render(consolidate([first,{...second,currency:'EUR'}]));
 assert.equal(balanceMetric.value.textContent,'—');
 render(null);
 assert.equal(balanceMetric.card.dataset.accountBalances,'');
});

test('independent verified balance is included while history is still pending',()=>{
 const first=account('a',{balance:250.39});
 const second=account('b',{last_sync_at:null,backfill_done:false,status:'error',balance:null,balance_snapshot:{balance:150,equity:155,currency:'USD',sampled_at:'2026-12-28T02:55:00Z'}});
 const out=consolidate([first,second,second]);
 assert.equal(out.balanceRecords.size,2);
 assert.equal(out.balanceTotals.balance,400.39);
 assert.equal(out.verified.length,1);
 assert.equal(out.totals.trades,4);
 assert.equal(out.totals.net,50);
 assert.equal(consolidate([first,{...second,status:'revoked'}]).balanceTotals.balance,250.39);
});
