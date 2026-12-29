const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {stripTypeScriptTypes}=require('node:module');
const {JSDOM}=require('jsdom');
const ui=fs.readFileSync('admin-mt5-accounts.js','utf8');
const html=fs.readFileSync('index.html','utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
const edge=stripTypeScriptTypes(fs.readFileSync('supabase/functions/olon-own-connect/index.ts','utf8').replace(/^import .*;\n/gm,''));
const actor='10000000-0000-0000-0000-000000000001',student='10000000-0000-0000-0000-000000000002',id='20000000-0000-0000-0000-000000000001';
const account={id,student_id:student,provider_account_id:'provider',vault_account_id:'vault-a',platform:'mt5',login_masked:'••••4812',broker_server:'Axi-US51-Live',status:'active',is_primary:true,last_sync_at:'2026-11-18T19:00:00Z',last_error:null};
function fixture(role='admin'){
 let handler;const calls=[],tables={profiles:[{id:actor,role,status:'active'},{id:student,full_name:'María Rivera',email:'maria@example.test'}],olon_own_agents:[{id:'reader-agent',status:'paired',created_by:actor,token_hash:require('node:crypto').createHash('sha256').update('olfx_'+ 'a'.repeat(50)).digest('hex')}],olon_own_accounts:[{...account,agent_id:'reader-agent',encrypted_payload:'SECRET'}],olon_mt_deals:[{id:1,student_id:student,vault_account_id:'vault-a',deal_id:'11',profit:20},{id:2,student_id:student,vault_account_id:'vault-b',deal_id:'22',profit:999}]};
 const db={async rpc(name,args){
  calls.push({rpc:name,args});
  if(name==='olon_own_connect_account'){
   const identity=args.p_server.trim().toLowerCase()+'|'+args.p_login;
   if(tables.olon_own_accounts.some(a=>a.status!=='revoked'&&(a.identity_fingerprint===identity||(!a.identity_fingerprint&&a.broker_server.toLowerCase()===args.p_server.toLowerCase()&&a.login_masked.endsWith(args.p_login.slice(-4))))))return {data:null,error:{code:'23505'}};
   const added={id:'20000000-0000-0000-0000-000000000099',student_id:args.p_student_id,agent_id:args.p_agent_id,platform:'mt5',broker_server:args.p_server,login_masked:'••••'+args.p_login.slice(-4),encrypted_payload:args.p_payload,status:'waiting',is_primary:!tables.olon_own_accounts.some(a=>a.student_id===args.p_student_id&&a.status!=='revoked'),identity_fingerprint:identity};
   tables.olon_own_accounts.push(added);return {data:added.id,error:null};
  }
  if(['olon_own_remove_account','olon_own_delete_account'].includes(name)){
   const a=tables.olon_own_accounts.find(a=>a.id===args.p_account_id&&a.student_id===args.p_student_id);
   if(!a)return {data:false,error:null};
   if(name==='olon_own_delete_account')a.admin_deleted_at=new Date().toISOString();
   a.status='revoked';a.is_primary=false;a.encrypted_payload={revoked:true};return {data:true,error:null};
  }
  throw Error('Unexpected RPC '+name);
 },auth:{getUser:async()=>({data:{user:{id:actor}}})},from(table){
  const q={table,columns:'*',filters:[],range:null,update:null};calls.push(q);
  const b={select(columns,opts){q.columns=columns;q.opts=opts;return b;},eq(k,v){q.filters.push([k,v,true]);return b;},neq(k,v){q.filters.push([k,v,false]);return b;},is(k,v){q.filters.push([k,v,'is']);return b;},in(k,v){q.filters.push([k,v,'in']);return b;},order(){return b;},limit(){return b;},range(a,z){q.range=[a,z];return b;},update(value){q.update=value;return b;},insert(value){q.insert=value;return b;},single(){q.single=true;return b;},maybeSingle(){q.single=true;return b;},then(resolve,reject){try{
   if(q.insert){tables[table]??=[];const added={...q.insert,id:'20000000-0000-0000-0000-000000000099'};tables[table].push(added);q.filters.push(['id',added.id,true]);}
   let data=(tables[table]||[]).filter(r=>q.filters.every(([k,v,kind])=>kind==='in'?v.includes(r[k]):kind==='is'?(r[k]??null)===v:kind?r[k]===v:r[k]!==v));const count=data.length;
   if(q.update)data.forEach(r=>Object.assign(r,q.update));if(q.range)data=data.slice(q.range[0],q.range[1]+1);
   data=data.map(r=>Object.fromEntries(q.columns.split(',').map(k=>[k,r[k]])));
   return Promise.resolve({data:q.single?data[0]||null:data,error:null,count}).then(resolve,reject);
  }catch(e){return Promise.reject(e).then(resolve,reject);}}};return b;
 }};
 const context={console,Request,Response,TextEncoder,Uint8Array,URL,crypto:require('node:crypto').webcrypto,createClient:()=>db,createRemoteJWKSet:()=>({}),jwtVerify:async()=>({payload:{role:'authenticated',sub:actor}}),Deno:{env:{get:k=>({SUPABASE_URL:'https://db.invalid',SUPABASE_SERVICE_ROLE_KEY:'secret-test',SUPABASE_ANON_KEY:'anon-test'})[k]},serve:fn=>handler=fn}};
 vm.runInNewContext(edge,context);
 return {calls,tables,request:(action,extra={},auth=true,headers={})=>handler(new Request('https://fn.invalid',{method:'POST',headers:{'Content-Type':'application/json',...(auth?{Authorization:'Bearer signed-token'}:{}),...headers},body:JSON.stringify({action,...extra})}))};
}
test('admin directory joins owners and never selects credentials',async()=>{
 const q=fixture();const r=await q.request('admin-accounts');assert.equal(r.status,200);const data=await r.json();
 assert.equal(data.accounts[0].student.full_name,'María Rivera');assert.equal(data.accounts[0].student.email,'maria@example.test');assert.equal(data.total,1);
 assert.equal(JSON.stringify(data).includes('SECRET'),false);assert.equal(q.calls.some(c=>c.columns.includes('encrypted_payload')),false);
});
test('anonymous and students cannot list, retry, or read administrative history',async()=>{
 for(const action of ['admin-accounts','admin-retry-sync','admin-account-history','admin-delete-account']){
  const q=fixture('student');assert.equal((await q.request(action,{accountId:id})).status,403);assert.equal(q.calls.some(c=>c.table!=='profiles'),false);
  const anon=fixture();assert.equal((await anon.request(action,{accountId:id},false)).status,401);assert.equal(anon.calls.length,0);
 }
});
test('administrative history stays scoped to the selected owner and vault',async()=>{
 const q=fixture();const r=await q.request('admin-account-history',{accountId:id});const data=await r.json();
 assert.equal(r.status,200);assert.deepEqual(data.deals.map(d=>d.deal_id),['11']);assert.equal(data.total,1);
 const other=fixture('student');assert.equal((await other.request('recent-deals',{accountId:id})).status,403);
});
test('retry queues only the selected account; revoked and waiting accounts are protected',async()=>{
 const q=fixture();assert.equal((await q.request('admin-retry-sync',{accountId:id})).status,200);assert.equal(q.tables.olon_own_accounts[0].status,'waiting');
 const waiting=fixture();waiting.tables.olon_own_accounts[0].status='waiting';assert.equal((await (await waiting.request('admin-retry-sync',{accountId:id})).json()).alreadyWaiting,true);assert.equal(waiting.calls.some(c=>c.update),false);
 const revoked=fixture();revoked.tables.olon_own_accounts[0].status='revoked';assert.equal((await revoked.request('admin-retry-sync',{accountId:id})).status,409);assert.equal(revoked.calls.some(c=>c.update),false);
});
const tick=()=>new Promise(r=>setImmediate(r));
test('directory supports multiple accounts, search, details, account history, retry and student navigation',async()=>{
 const dom=new JSDOM(html,{url:'https://portal.test',runScripts:'outside-only'}),w=dom.window,d=w.document,calls=[];
 try{
  w.currentUser={id:actor,role:'admin',status:'active'};w.isAdminUser=u=>u.role==='admin';let opened;
  w.olonAdmin={render(){}};w.olonAdminSections={open:id=>opened=id};
  const a={...account,student:{full_name:'María Rivera',email:'maria@example.test'}};
  const b={...a,id:'other',login_masked:'••••8164',is_primary:false,status:'error',last_error:'Acceso rechazado'};
  w.supabaseClient={functions:{invoke:async(name,{body})=>{calls.push(body);return {data:body.action==='admin-accounts'?{accounts:[a,b],total:2,pageSize:500}:body.action==='admin-account-history'?{deals:[{deal_id:'11',profit:20,commission:-2,volume:.6}],total:1,page:0,pageSize:50}:{ok:true}};}}};
  w.eval(ui);await w.olonAdminMt5.activate();
  assert.equal(d.getElementById('amtStudents').textContent,'1');assert.equal(d.getElementById('amtAccounts').textContent,'2');assert.equal(d.querySelectorAll('#amtRows tr').length,1);assert.equal(d.querySelector('[data-expand-student]').getAttribute('aria-expanded'),'false');
  d.querySelector('[data-expand-student]').click();assert.equal(d.querySelectorAll('#amtRows tr').length,3);
  d.getElementById('amtSearch').value='8164';d.getElementById('amtSearch').dispatchEvent(new w.Event('input'));assert.equal(d.querySelectorAll('#amtRows tr').length,2);
  d.querySelector('#amtRows [data-account-id]').click();assert.equal(d.getElementById('amtDetail').hidden,false);assert.match(d.getElementById('amtDetails').textContent,/María Rivera/);assert.match(d.getElementById('amtError').textContent,/rechazado/);
  d.getElementById('amtHistory').click();await tick();assert.equal(calls.at(-1).accountId,'other');assert.match(d.getElementById('amtHistoryRows').textContent,/18.00/);
  d.getElementById('amtRetry').click();await tick();assert.equal(calls.at(-1).action,'admin-retry-sync');assert.equal(calls.at(-1).accountId,'other');assert.equal(d.getElementById('amtRetry').disabled,true);
  d.getElementById('amtStudent').click();assert.equal(opened,'adminStudentsBlock');assert.equal(d.getElementById('adminSearch').value,'maria@example.test');
  w.currentUser={id:student,role:'student',status:'active'};d.getElementById('portal').classList.add('hidden');await tick();assert.equal(d.getElementById('amtRows').children.length,0);assert.equal(d.getElementById('amtDetail').hidden,true);
 }finally{w.close();}
});

test('retired reader cannot consume, finish or poison jobs after full-history upgrade',async()=>{
 const headers={'x-olfx-agent-token':'olfx_'+ 'a'.repeat(50),'user-agent':'python-httpx/0.28.1'};
 for(const action of ['agent-queue','agent-push','agent-error']){
  const q=fixture();const reply=await q.request(action,{accountId:id},false,headers),data=await reply.json();
  assert.equal(reply.status,action==='agent-push'?409:200);
  if(action==='agent-queue')assert.deepEqual(data.accounts,[]);
  if(action==='agent-error')assert.equal(data.ignored,true);
  assert.equal(q.calls.some(c=>c.table==='olon_own_accounts'),false);
 }
 const q=fixture();q.tables.olon_own_accounts[0].status='waiting';
 const reply=await q.request('agent-queue',{},false,{...headers,'user-agent':'OLFXConnect/20261119-history-v2'});
 assert.equal(reply.status,200);assert.equal((await reply.json()).accounts.length,1);
 const unauthorized=fixture();assert.equal((await unauthorized.request('agent-queue',{},false,{'user-agent':'OLFXConnect/20261119-history-v2'})).status,401);
});

test('new student accounts are queued automatically and keep ownership and encrypted access',async()=>{
 const q=fixture('student');
 const encryptedPayload={wrappedKey:'A'.repeat(100),iv:'A'.repeat(16),ciphertext:'A'.repeat(40)};
 const reply=await q.request('connect',{platform:'mt5',brokerServer:'Axi-US51-Live',login:'12344611',encryptedPayload});
 assert.equal(reply.status,200);const data=await reply.json();assert.equal(data.queued,true);
 const saved=q.tables.olon_own_accounts.find(a=>a.id===data.accountId);
 assert.equal(saved.status,'waiting');assert.equal(saved.student_id,actor);assert.equal(saved.is_primary,true);assert.deepEqual(saved.encrypted_payload,encryptedPayload);
 const headers={'x-olfx-agent-token':'olfx_'+ 'a'.repeat(50),'user-agent':'OLFXConnect/20261119-history-v2'};
 const queued=await q.request('agent-queue',{},false,headers);
 assert.equal(queued.status,200);assert.deepEqual((await queued.json()).accounts.map(a=>a.id),[data.accountId]);
 const anon=fixture();assert.equal((await anon.request('connect',{platform:'mt5'},false)).status,401);assert.equal(anon.calls.some(c=>c.insert),false);
});
test('correcting an unverified account queues its first import while verified accounts keep manual refresh',async()=>{
 for(const lastSync of [null,'2026-11-18T19:00:00Z']){
  const q=fixture('student');q.tables.olon_own_accounts[0].student_id=actor;q.tables.olon_own_accounts[0].last_sync_at=lastSync;
  const reply=await q.request('update-credentials',{accountId:id,brokerServer:'Axi-US51-Live',login:'12344812',encryptedPayload:{wrappedKey:'A'.repeat(100),iv:'A'.repeat(16),ciphertext:'A'.repeat(40)}});
  assert.equal(reply.status,200);assert.equal((await reply.json()).queued,!lastSync);assert.equal(q.tables.olon_own_accounts[0].status,lastSync?'active':'waiting');
 }
});

const crypt={wrappedKey:'A'.repeat(100),iv:'A'.repeat(16),ciphertext:'A'.repeat(40)};
test('admin deletion revokes credentials, preserves history and allows a fresh registration',async()=>{
 const q=fixture();const originalHistory=JSON.stringify(q.tables.olon_mt_deals);
 assert.equal((await q.request('admin-delete-account',{accountId:id})).status,200);
 assert.equal(q.tables.olon_own_accounts[0].status,'revoked');assert.equal(q.tables.olon_own_accounts[0].is_primary,false);
 assert.deepEqual(q.tables.olon_own_accounts[0].encrypted_payload,{revoked:true});assert.equal(JSON.stringify(q.tables.olon_mt_deals),originalHistory);
 const reply=await q.request('connect',{platform:'mt5',brokerServer:'Axi-US51-Live',login:'12344812',encryptedPayload:crypt});
 assert.equal(reply.status,200);assert.equal(q.tables.olon_own_accounts.at(-1).status,'waiting');
});
test('duplicates are rejected across students and exact identities allow equal last four digits',async()=>{
 const q=fixture('student');q.tables.olon_own_accounts[0].identity_fingerprint='axi-us51-live|12344812';
 let reply=await q.request('connect',{platform:'mt5',brokerServer:'Axi-US51-Live',login:'12344812',encryptedPayload:crypt});assert.equal(reply.status,409);
 reply=await q.request('connect',{platform:'mt5',brokerServer:'Axi-US51-Live',login:'99994812',encryptedPayload:crypt});assert.equal(reply.status,200);
});
test('students cannot delete another owner account or reach admin deletion',async()=>{
 const q=fixture('student');assert.equal((await q.request('disconnect',{accountId:id})).status,404);assert.equal(q.tables.olon_own_accounts[0].status,'active');
 assert.equal((await q.request('admin-delete-account',{accountId:id})).status,403);
});
test('admin deletion requires confirmation and targets the selected account',async()=>{
 const dom=new JSDOM(html,{url:'https://portal.test',runScripts:'outside-only'}),w=dom.window,d=w.document,calls=[];
 try{
  w.currentUser={id:actor,role:'admin',status:'active'};w.isAdminUser=u=>u.role==='admin';
  const a={...account,student:{full_name:'María Rivera',email:'maria@example.test'}};
  w.supabaseClient={functions:{invoke:async(name,{body})=>{calls.push(body);if(body.action==='admin-delete-account')a.admin_deleted_at='now';return {data:body.action==='admin-accounts'?{accounts:a.admin_deleted_at?[]:[a],total:a.admin_deleted_at?0:1}:{ok:true}};}}};
  w.eval(ui);await w.olonAdminMt5.activate();d.querySelector('#amtRows button').click();
  w.confirm=()=>false;d.getElementById('amtDelete').click();await tick();assert.equal(calls.some(c=>c.action==='admin-delete-account'),false);
  w.confirm=()=>true;d.getElementById('amtDelete').click();await tick();
  assert.equal(calls.find(c=>c.action==='admin-delete-account').accountId,id);assert.match(d.getElementById('amtFeedback').textContent,/puede conectarla nuevamente/);
 }finally{w.close();}
});

test('administrator can delete and hide links in every status including revoked',async()=>{
 for(const status of ['active','waiting','registered','error','revoked']){
  const q=fixture();q.tables.olon_own_accounts[0].status=status;
  const r=await q.request('admin-delete-account',{accountId:id});assert.equal(r.status,200,status);
  assert.ok(q.tables.olon_own_accounts[0].admin_deleted_at,status);
  assert.equal(q.tables.olon_own_accounts[0].status,'revoked');
  const listed=await (await q.request('admin-accounts')).json();assert.equal(listed.total,0);assert.deepEqual(listed.accounts,[]);
 }
});
test('delete buttons stay enabled for every status including disconnected accounts',async()=>{
 const dom=new JSDOM(html,{url:'https://portal.test',runScripts:'outside-only'}),w=dom.window,d=w.document;
 try{
  w.currentUser={id:actor,role:'admin',status:'active'};w.isAdminUser=u=>u.role==='admin';
  const accounts=['active','waiting','registered','error','revoked'].map((status,i)=>({...account,id:id.slice(0,-1)+i,status,student:{full_name:'Student '+i}}));
  w.supabaseClient={functions:{invoke:async()=>({data:{accounts,total:5}})}};
  w.eval(ui);await w.olonAdminMt5.activate();
  d.querySelector('[data-expand-student]').click();
  assert.equal(d.querySelectorAll('[data-delete-account-id]').length,5);
  for(const button of d.querySelectorAll('[data-delete-account-id]'))assert.equal(button.disabled,false);
  for(const button of d.querySelectorAll('#amtRows [data-account-id]')){button.click();assert.equal(d.getElementById('amtDelete').disabled,false);}
 }finally{w.close();}
});

test('student sync submits only that owner’s eligible accounts and preserves unrelated students',async()=>{
 const dom=new JSDOM(html,{url:'https://portal.test',runScripts:'outside-only'}),w=dom.window,d=w.document,calls=[];
 try{
  w.currentUser={id:actor,role:'admin',status:'active'};w.isAdminUser=u=>u.role==='admin';
  const a={...account,student:{full_name:'Same Name',email:'a@example.test'}};
  const b={...a,id:'second',status:'error'};const c={...a,id:'different',student_id:'different-owner'};
  const list=[a,b,c];
  w.supabaseClient={functions:{invoke:async(name,{body})=>{calls.push(body);return {data:body.action==='admin-accounts'?{accounts:list,total:list.length}:{ok:true}};}}};
  w.eval(ui);await w.olonAdminMt5.activate();assert.equal(d.querySelectorAll('#amtRows tr').length,2);
  d.querySelector('[data-sync-student]').click();await tick();await tick();
  assert.deepEqual(calls.filter(x=>x.action==='admin-retry-sync').map(x=>x.accountId).sort(),[id,'second'].sort());
  assert.match(d.getElementById('amtFeedback').textContent,/2 de 2 solicitudes/);
 }finally{w.close();}
});
