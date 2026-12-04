import {createAgentLookup} from '../supabase/functions/olfx-copy-control/agent-auth.mjs';
import {createProbeDiagnostics} from '../supabase/functions/olfx-copy-control/connection-timing.mjs';
import {validateLatency,validateClosedEvents} from '../supabase/functions/olfx-copy-local-v3/local-v3.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {webcrypto,createHash} from 'node:crypto';
import {JSDOM} from 'jsdom';
import {validateSettings} from '../supabase/functions/olfx-copy-control/config.mjs';
const owner='10000000-0000-0000-0000-000000000001',other='10000000-0000-0000-0000-000000000002',admin='10000000-0000-0000-0000-000000000003';
const agent='20000000-0000-0000-0000-000000000001',foreignAgent='20000000-0000-0000-0000-000000000002',groupId='40000000-0000-0000-0000-000000000001';
const master='30000000-0000-0000-0000-000000000001',receiver='30000000-0000-0000-0000-000000000002',foreign='30000000-0000-0000-0000-000000000003';
const token='olfx_'+ 'a'.repeat(50),foreignToken='olfx_'+ 'b'.repeat(50);
const old=JSON.parse(fs.readFileSync('copy-trading/config.example.json','utf8'));
const {login,server,terminal_path,...risk}=old.followers[0];
const cfg={version:2,master:{account_id:master},followers:[{...risk,id:'F_01',account_id:receiver,enabled:true}]};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(v3=false){
 let handler;const queries=[];
 const profiles=[{id:owner,role:'student',status:'active',copy_trade_enabled:true},{id:other,role:'student',status:'active',copy_trade_enabled:true},{id:admin,role:'admin',status:'active',copy_trade_enabled:false}];
 const row=(id,student_id=owner)=>({id,student_id,agent_id:agent,platform:'mt5',broker_server:'Broker-Demo',login_masked:'****'+id.slice(-4),status:'active',admin_deleted_at:null,encrypted_payload:{ciphertext:'ENCRYPTED-PRIVATE-PAYLOAD'}});
 const tables={profiles,olon_own_agents:[{id:agent,created_by:admin,status:'paired',token_hash:createHash('sha256').update(token).digest('hex')},{id:foreignAgent,created_by:admin,status:'paired',token_hash:createHash('sha256').update(foreignToken).digest('hex')}],olon_own_accounts:[row(master),row(receiver),row(foreign,other)],olfx_copy_groups:[],olfx_copy_runtime:[],olfx_copy_agents:[],olfx_copy_local_history:[]};
 const db={auth:{getUser:async jwt=>({data:{user:jwt==='owner'?{id:owner}:jwt==='other'?{id:other}:null}})},from(table){
  queries.push(table);
  let filters=[],cols,one=false,kind,values;
  const q={select(c){cols=c;return q;},eq(k,v){filters.push(r=>r[k]===v);return q;},neq(k,v){filters.push(r=>r[k]!==v);return q;},is(k,v){filters.push(r=>(r[k]??null)===v);return q;},in(k,vs){filters.push(r=>vs.includes(r[k]));return q;},order(){return q;},limit(){return q;},maybeSingle(){one=true;return q;},insert(v){kind='insert';values=v;return q;},update(v){kind='update';values=v;return q;},upsert(v){kind='upsert';values=v;return q;},then(resolve,reject){try{
   let rows=tables[table].filter(r=>filters.every(f=>f(r)));
   if(kind==='insert'){rows=[{id:groupId,revision:1,...values}];tables[table].push(...rows);}
   if(kind==='update')rows.forEach(r=>Object.assign(r,values));
   if(kind==='upsert'){for(const item of Array.isArray(values)?values:[values]){const keys=table==='olfx_copy_local_history'?['group_id','account_id','event_id']:[table==='olfx_copy_agents'?'agent_id':'group_id'];let prior=tables[table].find(r=>keys.every(k=>r[k]===item[k]));if(prior&&table!=='olfx_copy_local_history')Object.assign(prior,item);else if(!prior)tables[table].push(item);}rows=[];}
   const data=rows.map(r=>cols?.includes('principal:profiles!')?{id:r.id,created_by:r.created_by,principal:profiles.find(p=>p.id===r.created_by)||null}:cols?Object.fromEntries(cols.split(',').map(k=>[k,r[k]])):{...r});
   return Promise.resolve({data:one?data[0]||null:data,error:null}).then(resolve,reject);
  }catch(e){return Promise.reject(e).then(resolve,reject);}}};return q;
 }};
 const directory=v3?'supabase/functions/olfx-copy-local-v3/':'supabase/functions/olfx-copy-control/';
 const source=stripTypeScriptTypes(fs.readFileSync(directory+'managed.ts','utf8').replace(/^export /gm,'')+'\n'+fs.readFileSync(directory+'index.ts','utf8').replace(/^import .*;\n/gm,''));
 vm.runInNewContext(source,{console,URL,Request,Response,TextEncoder,Uint8Array,crypto:webcrypto,validateSettings,validateLatency,validateClosedEvents,createAgentLookup,createProbeDiagnostics,createClient:()=>db,Deno:{env:{get:k=>k==='SUPABASE_URL'?'https://test.invalid':k==='SUPABASE_SERVICE_ROLE_KEY'?'test-key':undefined},serve:fn=>handler=fn}});
 return {tables,queries,async request(action,body={},jwt='owner',agentToken=null){const response=await handler(new Request('https://fn.invalid',{method:'POST',headers:{...(jwt?{authorization:'Bearer '+jwt}:{}),...(agentToken?{'x-olfx-agent-token':agentToken}:{})},body:JSON.stringify({action,...body})}));return {status:response.status,data:await response.json()};}};
}

test('managed contract needs connected account IDs, strips paths/passwords and rejects duplicate accounts',()=>{
 const cleaned=validateSettings({...cfg,password:'SECRET',terminal_path:'C:\\unsafe\\terminal64.exe'});
 assert.equal(cleaned.version,2);assert.deepEqual(cleaned.master,{account_id:master});assert.equal(JSON.stringify(cleaned).includes('SECRET'),false);
 assert.throws(()=>validateSettings({...cfg,master:{account_id:'../../escape'}}));
 assert.throws(()=>validateSettings({...cfg,followers:[{...cfg.followers[0],account_id:master}]}));
 assert.throws(()=>validateSettings({...cfg,followers:[{...cfg.followers[0],max_lots:NaN}]}));
});
test('managed saves enforce ownership, one paired VPS and pause; browser reads never expose encrypted credentials',async()=>{
 const f=fixture();
 assert.equal((await f.request('save',{settings:{...cfg,master:{account_id:foreign}},mode:'paper',revision:null})).status,400);
 f.tables.olon_own_accounts[1].agent_id=foreignAgent;
 assert.equal((await f.request('save',{settings:cfg,mode:'paper',revision:null})).status,400);
 f.tables.olon_own_accounts[1].agent_id=agent;
 const saved=await f.request('save',{settings:cfg,mode:'paper',revision:null});assert.equal(saved.status,200);assert.equal(saved.data.group.paused,true);
 assert.equal(f.tables.olfx_copy_groups[0].agent_id,agent);
 const read=await f.request('read',{managed:true});assert.equal(read.status,200);assert.equal(read.data.accounts.length,2);
 assert.equal(JSON.stringify(read.data).includes('ENCRYPTED-PRIVATE'),false);
 const otherRead=await f.request('read',{managed:true},'other');assert.equal(otherRead.data.group,null);assert.equal(otherRead.data.accounts.length,1);
});
test('central service has an independent heartbeat before groups exist and requires an administrator pairing',async()=>{
 const f=fixture();
 assert.equal((await f.request('agent-presence',{worker_count:0},null,token)).status,200);
 const read=await f.request('read',{managed:true});assert.ok(read.data.service.last_seen_at);assert.equal(read.data.group,null);
 f.tables.profiles.find(p=>p.id===admin).role='student';
 assert.equal((await f.request('agent-roster',{},null,token)).status,403);
});
test('only the assigned service can retrieve a member group and its encrypted account payloads',async()=>{
 const f=fixture();await f.request('save',{settings:cfg,mode:'paper',revision:null});
 const roster=await f.request('agent-roster',{},null,token);assert.equal(roster.data.groups.length,1);assert.equal('settings' in roster.data.groups[0],false);
 assert.equal((await f.request('agent-group',{group_id:groupId},null,foreignToken)).status,403);
 const owned=await f.request('agent-group',{group_id:groupId},null,token);assert.equal(owned.status,200);assert.equal(owned.data.accounts.length,2);
 assert.equal(owned.data.accounts.some(a=>a.student_id===other),false);
 f.tables.profiles[0].copy_trade_enabled=false;
 assert.equal((await f.request('agent-group',{group_id:groupId},null,token)).status,403);
 assert.equal((await f.request('agent-roster',{},null,token)).data.groups.length,0);
});
test('resume needs both service presence and prepared group heartbeat; revocation stops the next permit',async()=>{
 const f=fixture();await f.request('save',{settings:cfg,mode:'paper',revision:null});
 assert.equal((await f.request('resume',{revision:1})).status,409);
 await f.request('agent-presence',{worker_count:1},null,token);
 const preparing=await f.request('resume',{revision:1});assert.equal(preparing.data.code,'COPY_PREPARING');
 assert.equal(f.tables.olfx_copy_groups[0].paused,true);assert.equal(f.tables.olfx_copy_groups[0].revision,1);
 await f.request('agent-managed-heartbeat',{group_id:groupId,revision:1,state:'paused',followers:{F_01:'paused'}},null,token);
 assert.equal((await f.request('resume',{revision:1})).status,200);
 assert.equal((await f.request('agent-permit',{group_id:groupId,revision:2},null,token)).status,200);
 f.tables.olon_own_accounts[1].status='revoked';
 assert.equal((await f.request('agent-permit',{group_id:groupId,revision:2},null,token)).status,409);
});
test('the managed portal selects connected accounts and saves no terminal paths or manual account fields',async()=>{
 const f=fixture();await f.request('save',{settings:cfg,mode:'paper',revision:null});await f.request('agent-presence',{worker_count:0},null,token);
 const result=(await f.request('read',{managed:true})).data;
 const html=fs.readFileSync('copy-trade.html','utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
 const dom=new JSDOM(html,{url:'https://portal.test',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window,d=w.document,calls=[];
 try{
  w.currentUser={id:owner};d.getElementById('copyTradePage').classList.remove('hidden');
  w.supabaseClient={functions:{invoke:async(name,{body})=>{calls.push(body);return {data:body.action==='save'?{group:{...result.group,settings:body.settings}}:result};}}};
  w.eval(fs.readFileSync('copy-trade.js','utf8'));await tick();
  assert.equal(d.querySelectorAll('[name=terminal_path],[name=login],[name=server]').length,0);
  assert.equal(d.querySelector('#ctMaster [name=account_id]').value,master);
  assert.match(d.getElementById('ctAgent').textContent,/Servicio de copia conectado/);
  d.getElementById('ctForm').dispatchEvent(new w.Event('submit',{cancelable:true}));await tick();
  const saved=calls.find(c=>c.action==='save');assert.equal(saved.settings.version,2);assert.equal(saved.settings.followers[0].account_id,receiver);
  assert.equal(JSON.stringify(saved).includes('terminal_path'),false);
 }finally{w.close();}
});
test('service connection activity appears even before any group is saved',async()=>{
 const html=fs.readFileSync('copy-trade.html','utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
 const dom=new JSDOM(html,{url:'https://portal.test',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window,d=w.document;
 try{
  w.currentUser={id:owner};d.getElementById('copyTradePage').classList.remove('hidden');
  w.supabaseClient={functions:{invoke:async()=>({data:{group:null,accounts:[],runtime:null,agentPaired:true,service:{last_seen_at:new Date().toISOString()}}})}};
  w.eval(fs.readFileSync('copy-trade.js','utf8'));await tick();
  assert.match(d.getElementById('ctAgent').textContent,/Servicio de copia conectado/);
  assert.match(d.getElementById('ctActivityList').textContent,/Servicio de copia conectado/);
  assert.equal(d.getElementById('ctCount').textContent,'0');
  assert.equal(d.querySelectorAll('[name=terminal_path]').length,0);
 }finally{w.close();}
});

test('connection ping validates reports and only the paired administrator may publish measurements',async()=>{
 const f=fixture();await f.request('agent-presence',{worker_count:0},null,token);
 for(const value of [-1,60001,1.5,'42',null])assert.equal((await f.request('agent-ping',{ping_ms:value},null,token)).status,400);
 assert.equal((await f.request('agent-ping',{ping_ms:42},null,token)).status,200);
 const read=(await f.request('read',{managed:true})).data;
 assert.equal(read.service.ping_ms,42);assert.ok(read.service.ping_at);
 const before=read.service.last_seen_at;
 await f.request('agent-ping',{},null,token);
 assert.equal(f.tables.olfx_copy_agents[0].last_seen_at,before);
 f.tables.profiles.find(p=>p.id===admin).role='student';
 assert.equal((await f.request('agent-ping',{ping_ms:42},null,token)).status,403);
});
test('connection colors use real fresh VPS reports and expire without retaining old milliseconds',async()=>{
 for(const [ms,age,label,quality] of [[0,0,'Excelente · 0 ms','excellent'],[99,0,'Excelente · 99 ms','excellent'],[100,0,'Buena · 100 ms','good'],[250,0,'Buena · 250 ms','good'],[251,0,'Mala · 251 ms','poor'],[42,20000,'Medición pendiente','offline'],[null,0,'Medición pendiente','offline']]){
  const html=fs.readFileSync('copy-trade.html','utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
  const dom=new JSDOM(html,{url:'https://portal.test',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window,d=w.document;
  try{
   w.currentUser={id:owner};d.getElementById('copyTradePage').classList.remove('hidden');
   w.supabaseClient={functions:{invoke:async()=>({data:{group:null,accounts:[],agentPaired:true,service:{last_seen_at:new Date().toISOString(),ping_ms:ms,ping_at:new Date(Date.now()-age).toISOString()}}})}};
   w.eval(fs.readFileSync('copy-trade.js','utf8'));await tick();
   const badge=d.getElementById('ctConnectionQuality');assert.equal(badge.textContent,label);assert.equal(badge.dataset.quality,quality);
   w.supabaseClient.functions.invoke=async()=>{throw Error('offline');};
   d.getElementById('ctRefresh').click();await tick();assert.equal(badge.textContent,'Sin conexión');assert.equal(badge.dataset.quality,'offline');
  }finally{w.close();}
 }
});


test('authenticated probes need one database round trip and still reject revoked agents or owners',async()=>{
 const f=fixture();
 assert.equal((await f.request('agent-ping',{},null,token)).status,200);
 assert.deepEqual(f.queries,['olon_own_agents']);
 const ownerRow=f.tables.profiles.find(p=>p.id===admin);
 ownerRow.status='inactive';assert.equal((await f.request('agent-ping',{},null,token)).status,403);
 ownerRow.status='active';ownerRow.role='student';assert.equal((await f.request('agent-ping',{},null,token)).status,403);
 ownerRow.role='admin';f.tables.olon_own_agents[0].status='revoked';assert.equal((await f.request('agent-ping',{},null,token)).status,401);
 f.tables.olon_own_agents[0].status='paired';f.tables.profiles.splice(f.tables.profiles.indexOf(ownerRow),1);
 assert.equal((await f.request('agent-ping',{},null,token)).status,403);
});

test('V3 temporary leases are bounded, pause-aware and reject revoked memberships, accounts and foreign pairings',async()=>{
 const f=fixture(true);await f.request('save',{settings:cfg,mode:'paper',revision:null});
 assert.equal((await f.request('agent-local-capabilities',{},null,token)).data.live_enabled,false);
 const paused=await f.request('agent-local-lease',{group_id:groupId},null,token);
 assert.equal(paused.status,200);assert.equal(paused.data.lease,null);
 f.tables.olfx_copy_groups[0].paused=false;
 const active=await f.request('agent-local-lease',{group_id:groupId},null,token);
 assert.deepEqual(active.data.lease,{revision:1,ttl_seconds:15});
 assert.equal((await f.request('agent-local-lease',{group_id:groupId},null,foreignToken)).status,403);
 f.tables.olon_own_accounts[1].status='revoked';
 assert.equal((await f.request('agent-local-lease',{group_id:groupId},null,token)).status,409);
 f.tables.olon_own_accounts[1].status='active';f.tables.profiles[0].copy_trade_enabled=false;
 assert.equal((await f.request('agent-local-lease',{group_id:groupId},null,token)).status,403);
 f.tables.profiles[0].copy_trade_enabled=true;f.tables.olfx_copy_groups[0].mode='live';
 assert.equal((await f.request('agent-local-lease',{group_id:groupId},null,token)).status,409);
});

test('V3 closed-history replays are idempotent and reject foreign accounts and raw credentials',async()=>{
 const f=fixture(true);await f.request('save',{settings:cfg,mode:'paper',revision:null});
 const event={event_id:'50000000-0000-0000-0000-000000000001',account_id:receiver,mode:'paper',occurred_at:Date.now()/1000,payload:{action:{kind:'open',symbol:'XAUUSD',magic:'72057594037927935',side:0,volume:.1,sl:2498,tp:2505,password:'NEVER-STORE'},metrics:{engine:2,copy:3,paper_execution:1},token:'NEVER-STORE'}};
 for(let i=0;i<2;i++)assert.equal((await f.request('agent-local-history',{group_id:groupId,events:[event]},null,token)).status,200);
 assert.equal(f.tables.olfx_copy_local_history.length,1);
 assert.equal(f.tables.olfx_copy_local_history[0].payload.action.magic,'72057594037927935');
 assert.equal(JSON.stringify(f.tables.olfx_copy_local_history).includes('NEVER-STORE'),false);
 assert.equal((await f.request('agent-local-history',{group_id:groupId,events:[{...event,account_id:foreign}]},null,token)).status,400);
 assert.equal((await f.request('agent-local-history',{group_id:groupId,events:[event]},null,foreignToken)).status,403);
 // Logging does not reactivate a revoked account or alter membership.
 f.tables.olon_own_accounts[1].status='revoked';f.tables.profiles[0].copy_trade_enabled=false;
 assert.equal((await f.request('agent-local-history',{group_id:groupId,events:[event]},null,token)).status,200);
 assert.equal(f.tables.olon_own_accounts[1].status,'revoked');assert.equal(f.tables.profiles[0].copy_trade_enabled,false);
});

test('V3 telemetry keeps high measurements intact, enforces group revision and cannot claim simulated broker latency',async()=>{
 const f=fixture(true);await f.request('save',{settings:cfg,mode:'paper',revision:null});
 const sample={last_ms:550,avg_ms:280,max_ms:550,jitter_ms:10,count:3,at:Date.now()/1000};
 const latency={mode:'paper',receivers:{F_01:{engine:sample}}};
 const body={group_id:groupId,revision:1,state:'paper',followers:{F_01:'ok'},latency};
 assert.equal((await f.request('agent-local-heartbeat',body,null,token)).status,200);
 const read=await f.request('read',{managed:true});assert.equal(read.data.runtime.latency.receivers.F_01.engine.max_ms,550);
 assert.equal(read.data.runtime.latency.receivers.F_01.broker,null);
 assert.equal((await f.request('agent-local-heartbeat',{...body,revision:2},null,token)).status,409);
 latency.receivers.F_01.broker=sample;
 assert.equal((await f.request('agent-local-heartbeat',body,null,token)).status,400);
});
