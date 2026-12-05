import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {JSDOM} from 'jsdom';

test('V3 audit schema enforces ownership, blocks client writes and deduplicates lost acknowledgements',async()=>{
 const db=new PGlite(),owner='10000000-0000-0000-0000-000000000001',other='10000000-0000-0000-0000-000000000002',agent='20000000-0000-0000-0000-000000000001';
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;create table public.profiles(id uuid primary key,status text);create table public.olon_own_agents(id uuid primary key);insert into profiles values('${owner}','active'),('${other}','active');insert into olon_own_agents values('${agent}');`);
  await db.exec(fs.readFileSync('supabase/migrations/20261119172041_olfx_copy_trade_private_pilot.sql','utf8'));
  await db.exec(fs.readFileSync('supabase/migrations/20261204005911_local_copy_v3.sql','utf8'));
  const insert=`insert into olfx_copy_local_history(group_id,account_id,event_id,owner_id,agent_id,mode,payload,occurred_at) values('40000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','${owner}','${agent}','demo','{}',now()) on conflict(group_id,account_id,event_id) do nothing`;
  await db.exec(insert);await db.exec(insert);
  assert.equal((await db.query('select * from olfx_copy_local_history')).rows.length,1);
  await db.exec(`set role authenticated;select set_config('request.jwt.claim.sub','${other}',false)`);
  assert.equal((await db.query('select * from olfx_copy_local_history')).rows.length,0);
  await db.exec(`select set_config('request.jwt.claim.sub','${owner}',false)`);
  assert.equal((await db.query('select * from olfx_copy_local_history')).rows.length,1);
  await assert.rejects(db.exec(insert),/permission denied/);
  await assert.rejects(db.exec('delete from olfx_copy_local_history'),/permission denied/);
 }finally{await db.close();}
});

test('V3 latency monitor preserves high samples, missing metrics and receiver isolation in current layout',()=>{
 const html=fs.readFileSync('copy-trade.html','utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
 const dom=new JSDOM(html,{url:'https://portal.test',runScripts:'outside-only'}),w=dom.window,d=w.document;
 try{
  const before=d.getElementById('ctAccounts');w.eval(fs.readFileSync('copy-latency.js','utf8'));
  const sample={last_ms:550.25,avg_ms:250.1,max_ms:900.15,jitter_ms:67,count:5,at:Date.now()/1000};
  const detail={group:{settings:{followers:[{id:'FIRST'},{id:'SECOND'}]}},result:{runtime:{last_seen_at:new Date().toISOString(),latency:{mode:'paper',receivers:{FIRST:{engine:sample},SECOND:{engine:{...sample,last_ms:12}}}}}}};
  d.dispatchEvent(new w.CustomEvent('olfx-copy-runtime',{detail}));
  assert.equal(d.getElementById('ctAccounts'),before);
  assert.match(d.getElementById('ctLatencyRows').textContent,/550.25 ms.*250.10 ms.*900.15 ms/s);
  const broker=[...d.querySelectorAll('#ctLatencyRows tr')].find(row=>row.textContent.includes('Broker Execution'));
  assert.equal(broker.children[1].textContent,'—');
  const select=d.getElementById('ctLatencyReceiver');select.value='SECOND';select.dispatchEvent(new w.Event('change'));
  assert.match(d.getElementById('ctLatencyRows').textContent,/12.00 ms/);
  detail.result.runtime.last_seen_at='2020-01-01';d.dispatchEvent(new w.CustomEvent('olfx-copy-runtime',{detail}));
  assert.match(d.getElementById('ctLatencyStatus').textContent,/histórico/);
  assert.equal(d.querySelector('#ctLatencyRows tr[data-latency-stale=true]')!==null,true);
 }finally{w.close();}
});

test('copy summary distinguishes simulation from demo, keeps real outliers and clears a changed revision',()=>{
 const html=fs.readFileSync('copy-trade.html','utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
 const dom=new JSDOM(html,{url:'https://portal.test',runScripts:'outside-only'}),w=dom.window,d=w.document;
 try{
  w.eval(fs.readFileSync('copy-latency.js','utf8'));
  const sample={last_ms:1445.5,avg_ms:126.25,max_ms:2000,jitter_ms:10,count:4,at:Date.now()/1000};
  const detail={group:{id:'GROUP',revision:1,settings:{followers:[{id:'A'},{id:'B'}]}},result:{runtime:{revision:1,last_seen_at:new Date().toISOString(),latency:{mode:'paper',receivers:{A:{copy:sample}}}}}};
  const emit=()=>d.dispatchEvent(new w.CustomEvent('olfx-copy-runtime',{detail}));emit();
  assert.match(d.getElementById('ctCopyLatencyMode').textContent,/SIMULACIÓN LOCAL/);
  assert.equal(d.getElementById('ctCopyLatencyLast').textContent,'1445.50 ms');
  assert.equal(d.getElementById('ctCopyLatencyAverage').textContent,'126.25 ms');
  assert.equal(d.getElementById('ctCopyLatencyMax').textContent,'2000.00 ms');
  const select=d.getElementById('ctLatencyReceiver');select.value='B';select.dispatchEvent(new w.Event('change'));
  assert.equal(d.getElementById('ctCopyLatencyLast').textContent,'—');
  assert.match(d.getElementById('ctCopyLatencySample').textContent,/Sin intentos/);
  select.value='A';select.dispatchEvent(new w.Event('change'));
  detail.result.runtime.latency.mode='demo';detail.result.runtime.last_seen_at='2020-01-01';emit();
  assert.match(d.getElementById('ctCopyLatencyMode').textContent,/MT5 DEMO/);
  assert.match(d.getElementById('ctCopyLatencySample').textContent,/histórico/);
  const legacy={group:detail.group,result:{runtime:{revision:1,last_seen_at:new Date().toISOString()}}};
  d.dispatchEvent(new w.CustomEvent('olfx-copy-runtime',{detail:legacy}));
  assert.match(d.getElementById('ctCopyLatencySample').textContent,/histórico/);
  detail.group.revision=2;emit();
  assert.equal(d.getElementById('ctCopyLatencyLast').textContent,'—');
 }finally{w.close();}
});
