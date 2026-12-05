const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM}=require('jsdom');
const tick=()=>new Promise(r=>setImmediate(r));
function setup(initial=[],isAdmin=false,bridge=null){
 const dom=new JSDOM(fs.readFileSync('index.html','utf8'),{runScripts:'outside-only',url:'https://portal.example'}),w=dom.window;
 const $=id=>w.document.getElementById(id);
 $('portal').classList.remove('hidden');$(isAdmin?'admin':'olfxIndicatorsPage').classList.remove('hidden');
 w.currentUser={status:'active'};w.isAdminUser=()=>isAdmin;if(bridge)w.olfxTradingViewBridge=bridge;
 const catalog=[{script_id:'eREVvTkW',name:'OLFX MARKET ANALYZER',enabled:true,script_url:'https://www.tradingview.com/script/eREVvTkW-OLFX-MARKET-ANALYZER-V1-7/',description:'Market Data'}];
 let records=initial.map(r=>{if(!r.script_id)r.script_id='eREVvTkW';return r;}),authCallback,inserted,updated,revocations=0;
 w.supabaseClient={rpc:async(name,args)=>{assert.equal(name,'olon_finalize_indicator_revocation');const row=records.find(r=>r.id===args.p_request_id);assert.ok(row);revocations++;for(const r of records)if(r.tradingview_username.toLowerCase()===row.tradingview_username.toLowerCase())r.status='revoked';return {data:[row.id],error:null};},auth:{getSession:async()=>({data:{session:{access_token:'synthetic-token'}}}),getUser:async()=>({data:{user:{id:'student'}}}),onAuthStateChange:cb=>{authCallback=cb;}},from:table=>{
  let mode='read',patch,record;
  const result=()=>({data:mode==='update'?[{id:record.id}]:table==='olon_indicator_catalog'?catalog:records,error:null});
  const chain={select:()=>chain,eq:(key,value)=>{if(mode==='update'&&key==='id')record=records.find(r=>r.id===value);return chain;},order:()=>chain,limit:()=>chain,then:(resolve,reject)=>Promise.resolve().then(()=>{
   if(mode==='update'){Object.assign(record,patch);updated=patch;}
   return result();
  }).then(resolve,reject)};
  chain.insert=async row=>{inserted=row;records=[{...row,id:'request',status:'pending'}];return {error:null};};
  chain.update=value=>{mode='update';patch=value;return chain;};return chain;
 }};
 w.eval(fs.readFileSync('indicator-access.js','utf8'));
 return {w,$,dom,ready:new Promise(resolve=>w.addEventListener('pageshow',()=>setImmediate(resolve),{once:true})),inserted:()=>inserted,updated:()=>updated,revocations:()=>revocations,signout:()=>authCallback('SIGNED_OUT'),authEvent:(event,session)=>authCallback(event,session)};
}
test('member submits exact TradingView username and sees pending confirmation',async()=>{
 const s=setup();try{
  await s.ready;await tick();assert.equal(s.$('indicatorRequestForm').hidden,false);
  s.$('indicatorUsername').value='@Nolo_PR10';s.$('indicatorRequestForm').dispatchEvent(new s.w.Event('submit',{cancelable:true}));await tick();
  assert.deepEqual({...s.inserted()},{user_id:'student',tradingview_username:'Nolo_PR10',script_id:'eREVvTkW'});
  assert.match(s.$('indicatorRequestStatus').textContent,/pendiente/);assert.equal(s.$('indicatorRequestForm').hidden,true);
 }finally{s.dom.window.close();}
});
test('admin chooses a calendar date, approves, and must confirm the TradingView grant before activation',async()=>{
 const row={id:'request',user_id:'student',tradingview_username:'Nolo_PR10',status:'pending',profiles:{full_name:'Trader',email:'trader@example.com'}};
 const s=setup([row],true);try{
  await s.ready;await tick();const expiry=s.$('indicatorAdminList').querySelector('[data-expiry]');assert.equal(expiry.type,'date');const selected=expiry.value;
  s.$('indicatorAdminList').querySelector('[data-action="approved"]').click();await tick();
  assert.deepEqual({...s.updated()},{status:'approved',expires_on:selected});
  s.$('indicatorAdminFilter').value='approved';s.$('indicatorAdminFilter').dispatchEvent(new s.w.Event('change'));
  s.$('indicatorAdminList').querySelector('[data-action="active"]').click();await tick();
  assert.match(s.$('indicatorAdminFeedback').textContent,/Confirma primero/);assert.equal(s.updated().status,'approved');
  s.$('indicatorAdminList').querySelector('[data-confirm]').checked=true;
  s.$('indicatorAdminList').querySelector('[data-action="active"]').click();await tick();assert.equal(s.updated().status,'active');
 }finally{s.dom.window.close();}
});
test('expired access allows renewal and an active permission displays its expiry',async()=>{
 for(const [expiry,canRenew] of [['2020-01-01T00:00:00Z',true],['2099-01-01T00:00:00Z',false]]){
  const s=setup([{id:'request',status:'active',tradingview_username:'Nolo_PR10',days:7,expires_at:expiry}]);try{
   await s.ready;await tick();assert.equal(s.$('indicatorRequestForm').hidden,!canRenew);
   assert.match(s.$('indicatorRequestDetails').textContent,/Vence:/);
  }finally{s.dom.window.close();}
 }
});

test('an existing approval can save a date, and unsaved dates cannot activate',async()=>{
 const s=setup([{id:'request',user_id:'student',tradingview_username:'Nolo_PR10',status:'approved',days:14}],true);try{
  await s.ready;await tick();s.$('indicatorAdminFilter').value='approved';s.$('indicatorAdminFilter').dispatchEvent(new s.w.Event('change'));
  s.$('indicatorAdminList').querySelector('[data-confirm]').checked=true;
  s.$('indicatorAdminList').querySelector('[data-action="active"]').click();await tick();
  assert.equal(s.updated(),undefined);assert.match(s.$('indicatorAdminFeedback').textContent,/Guarda primero/);
  const selected=s.$('indicatorAdminList').querySelector('[data-expiry]').value;
  s.$('indicatorAdminList').querySelector('[data-action="expiry"]').click();await tick();
  assert.deepEqual({...s.updated()},{status:'approved',expires_on:selected});
 }finally{s.dom.window.close();}
});
test('past dates cannot approve; a saved date is shown to the student as the included final day',async()=>{
 const s=setup([{id:'request',user_id:'student',tradingview_username:'Nolo_PR10',status:'pending'}],true);try{
  await s.ready;await tick();s.$('indicatorAdminList').querySelector('[data-expiry]').value='2020-01-01';
  s.$('indicatorAdminList').querySelector('[data-action="approved"]').click();await tick();
  assert.equal(s.updated(),undefined);assert.match(s.$('indicatorAdminFeedback').textContent,/fecha de vencimiento válida/);
 }finally{s.dom.window.close();}
 const member=setup([{id:'request',status:'active',tradingview_username:'Nolo_PR10',expires_on:'2099-12-15',expires_at:'2099-12-16T04:00:00Z'}]);try{
  await s.ready;await member.ready;await tick();assert.match(member.$('indicatorRequestDetails').textContent,/15 de diciembre de 2099/);
  assert.match(member.$('indicatorRequestDetails').textContent,/11:59/);
 }finally{member.dom.window.close();}
});

test('one-click activation confirms the real username and date before marking the portal active',async()=>{
 const row={id:'request',user_id:'student',tradingview_username:'Nolo_PR10',status:'pending'};
 let called=0;
 const s=setup([row],true,{ping:async()=>({ok:true,version:'1.2.0'}),grant:async(id,token)=>{
  called++;assert.equal(row.status,'approved');assert.equal(token,'synthetic-token');
  return {verified:true,requestId:id,username:row.tradingview_username,expiresOn:row.expires_on};
 }});
 try{
  await s.ready;await tick();s.$('indicatorAdminList').querySelector('[data-action="grant"]').click();await tick();
  assert.equal(called,1);assert.equal(row.status,'active');assert.equal(s.updated().status,'active');
  assert.match(s.$('indicatorAdminFeedback').textContent,/Sincronizado y verificado/);
 }finally{s.dom.window.close();}
});
test('a missing extension never turns a portal approval into a claimed TradingView activation',async()=>{
 const row={id:'request',user_id:'student',tradingview_username:'Nolo_PR10',status:'pending'};
 const s=setup([row],true);try{
  await s.ready;await tick();s.$('indicatorAdminList').querySelector('[data-action="grant"]').click();await tick();
  assert.equal(row.status,'pending');assert.equal(s.updated(),undefined);assert.match(s.$('indicatorAdminFeedback').textContent,/Instala OLFX/);
 }finally{s.dom.window.close();}
});
test('a connection error or a mismatched username leaves the request approved, never active',async()=>{
 for(const fail of [true,false]){
  const row={id:'request',user_id:'student',tradingview_username:'Nolo_PR10',status:'pending'};
  const s=setup([row],true,{ping:async()=>({ok:true,version:'1.2.0'}),grant:async()=>{
   if(fail)throw new Error('TradingView requiere iniciar sesión.');
   return {verified:true,requestId:row.id,username:'WrongUser',expiresOn:row.expires_on};
  }});
  try{await s.ready;await tick();s.$('indicatorAdminList').querySelector('[data-action="grant"]').click();await tick();assert.equal(row.status,'approved');assert.notEqual(s.updated().status,'active');}
  finally{s.dom.window.close();}
 }
});

test('admin initially sees approved requests without an expiration instead of hiding them behind the pending filter',async()=>{
 const s=setup([{id:'request',tradingview_username:'DemoTraderr30',status:'approved',days:7,profiles:{full_name:'Demo González'}}],true);
 try{
  await s.ready;await tick();assert.equal(s.$('indicatorAdminFilter').value,'all');
  assert.match(s.$('indicatorAdminList').textContent,/Demo González/);
  assert.match(s.$('indicatorAdminCount').textContent,/1 por activar/);
  assert.ok(s.$('indicatorAdminList').querySelector('[data-action="grant"]'));
  s.$('indicatorAdminSearch').value='Demo trader30';s.$('indicatorAdminSearch').dispatchEvent(new s.w.Event('input'));
  assert.match(s.$('indicatorAdminList').textContent,/DemoTraderr30/);
  s.$('indicatorAdminSearch').value='demo gonzalez';s.$('indicatorAdminSearch').dispatchEvent(new s.w.Event('input'));
  assert.match(s.$('indicatorAdminList').textContent,/DemoTraderr30/);
 }finally{s.dom.window.close();}
});

test('empty filters explain that other requests exist and provide a one-click reset and approved shortcut',async()=>{
 const s=setup([{id:'request',tradingview_username:'DemoTraderr30',status:'approved',days:7}],true);
 try{
  await s.ready;await tick();
  s.$('indicatorAdminFilter').value='pending';s.$('indicatorAdminFilter').dispatchEvent(new s.w.Event('change'));
  assert.match(s.$('indicatorAdminList').textContent,/1 solicitud registrada/);
  s.$('indicatorAdminList').querySelector('[data-reset-indicator-filters]').click();
  assert.equal(s.$('indicatorAdminFilter').value,'all');assert.match(s.$('indicatorAdminList').textContent,/DemoTraderr30/);
  s.$('indicatorAdminSearch').value='no matches';s.$('indicatorShowApproved').click();await tick();
  assert.equal(s.$('indicatorAdminSearch').value,'');assert.equal(s.$('indicatorAdminFilter').value,'approved');
  assert.match(s.$('indicatorAdminList').textContent,/DemoTraderr30/);
 }finally{s.dom.window.close();}
});

test('active access uses the same sync button to update TradingView before reconfirming the new date',async()=>{
 const row={id:'request',user_id:'student',tradingview_username:'Nolo_PR10',status:'active',expires_on:'2099-01-01',expires_at:'2099-01-02T04:00:00Z'};
 let sentDate;
 const s=setup([row],true,{ping:async()=>({ok:true,version:'1.2.0'}),grant:async id=>{
  assert.equal(row.status,'approved');sentDate=row.expires_on;
  return {verified:true,requestId:id,username:row.tradingview_username,expiresOn:row.expires_on};
 }});
 try{
  await s.ready;await tick();const input=s.$('indicatorAdminList').querySelector('[data-expiry]');
  input.value=input.min;
  const button=s.$('indicatorAdminList').querySelector('[data-action="grant"]');
  assert.equal(button.textContent,'Guardar y sincronizar con TradingView');
  assert.equal(s.$('indicatorAdminList').querySelector('details').open,false);
  button.click();await tick();assert.equal(sentDate,input.min);assert.equal(row.status,'active');
 }finally{s.dom.window.close();}
});

test('a same-user auth refresh does not discard a verified TradingView completion',async()=>{
 const row={id:'request',tradingview_username:'Nolo_PR10',status:'pending'};
 let s;s=setup([row],true,{ping:async()=>({ok:true,version:'1.2.0'}),grant:async id=>{
  s.authEvent('TOKEN_REFRESHED',{user:{id:'student'}});
  s.authEvent('SIGNED_IN',{user:{id:'student'}});
  return {verified:true,requestId:id,username:row.tradingview_username,expiresOn:row.expires_on};
 }});
 try{await s.ready;await tick();s.$('indicatorAdminList').querySelector('[data-action="grant"]').click();await tick();assert.equal(row.status,'active');}
 finally{s.dom.window.close();}
});
test('the admin shows live verification progress and a verified active state after completion',async()=>{
 const row={id:'request',tradingview_username:'Nolo_PR10',status:'pending'};let complete,progress;
 const s=setup([row],true,{ping:async()=>({ok:true,version:'1.2.0'}),grant:(id,token,callback)=>new Promise(resolve=>{complete=()=>resolve({verified:true,requestId:id,username:row.tradingview_username,expiresOn:row.expires_on});progress=callback;})});
 try{
  await s.ready;await tick();s.$('indicatorAdminList').querySelector('[data-action="grant"]').click();await tick();
  assert.equal(row.status,'approved');assert.match(s.$('indicatorAdminList').querySelector('.indicatorBadge').textContent,/Sincronizando/);
  progress('verifying');assert.match(s.$('indicatorAdminList').textContent,/Verificando permiso guardado/);
  assert.equal(s.$('indicatorAdminList').querySelector('[data-action="grant"]').disabled,true);
  complete();await tick();assert.equal(row.status,'active');assert.match(s.$('indicatorAdminList').querySelector('.indicatorBadge').textContent,/Activo · verificado/);
 }finally{s.dom.window.close();}
});
test('a stored verified receipt recovers activation after the portal has been reloaded',async()=>{
 const row={id:'request',tradingview_username:'Nolo_PR10',status:'approved',expires_on:'2099-12-15',expires_at:'2099-12-16T04:00:00Z'};
 const s=setup([row],true,{ping:async()=>({ok:true,version:'1.2.0'}),recover:async id=>({verified:true,requestId:id,username:row.tradingview_username,expiresOn:row.expires_on})});
 try{await s.ready;await tick();assert.equal(row.status,'active');assert.ok(s.$('indicatorAdminList').querySelector('.isVerified'));}
 finally{s.dom.window.close();}
});
test('outdated connectors are identified before any grant is attempted',async()=>{
 const row={id:'request',tradingview_username:'Nolo_PR10',status:'pending'};let called=false;
 const s=setup([row],true,{ping:async()=>({ok:true,version:'1.0.0'}),grant:async()=>{called=true;}});
 try{
  await s.ready;await tick();assert.match(s.$('indicatorBridgeStatus').textContent,/Actualiza/);
  s.$('indicatorAdminList').querySelector('[data-action="grant"]').click();await tick();
  assert.equal(called,false);assert.equal(row.status,'pending');assert.match(s.$('indicatorAdminFeedback').textContent,/1.2/);
 }finally{s.dom.window.close();}
});

test('a verified active user can be found from the active shortcut after leaving the pending view',async()=>{
 const s=setup([{id:'request',tradingview_username:'Nolo_PR10',status:'active',expires_on:'2099-12-15',expires_at:'2099-12-16T04:00:00Z',activated_at:'2026-12-02T02:27:00Z'}],true);
 try{
  await s.ready;await tick();s.$('indicatorAdminFilter').value='approved';s.$('indicatorAdminFilter').dispatchEvent(new s.w.Event('change'));
  assert.equal(s.$('indicatorAdminList').querySelector('.indicatorAdminRow'),null);
  s.$('indicatorShowActive').click();await tick();assert.match(s.$('indicatorShowActive').textContent,/Activos \(1\)/);
  assert.match(s.$('indicatorAdminList').textContent,/Activo · verificado/);assert.match(s.$('indicatorAdminList').textContent,/Verificado:/);
 }finally{s.dom.window.close();}
});

test('removing indicator access requires explicit confirmation and a verified external removal before the portal changes',async()=>{
 const row={id:'request',status:'active',tradingview_username:'Nolo_PR10',expires_on:'2099-12-15',expires_at:'2099-12-16T04:00:00Z'};
 let resolveRemoval,calls=0;const bridge={ping:async()=>({version:'1.2.0'}),remove:async(id,token,progress)=>{calls++;assert.equal(row.status,'active');progress('removing');return new Promise(resolve=>resolveRemoval=resolve);}};
 const s=setup([row],true,bridge);try{
  await s.ready;await tick();s.$('indicatorAdminList').querySelector('[data-action="remove"]').click();
  assert.match(s.$('indicatorAdminList').textContent,/¿Eliminar el acceso/);assert.equal(calls,0);
  s.$('indicatorAdminList').querySelector('[data-action="remove-cancel"]').click();assert.equal(calls,0);
  s.$('indicatorAdminList').querySelector('[data-action="remove"]').click();s.$('indicatorAdminList').querySelector('[data-action="remove-confirm"]').click();await tick();
  assert.equal(calls,1);assert.equal(s.revocations(),0);assert.equal(row.status,'active');assert.match(s.$('indicatorAdminList').textContent,/Eliminando acceso en TradingView/);
  resolveRemoval({verified:true,removed:true,action:'revoke',requestId:row.id,username:row.tradingview_username});await tick();await tick();
  assert.equal(s.revocations(),1);assert.equal(row.status,'revoked');assert.match(s.$('indicatorAdminFeedback').textContent,/Acceso eliminado y verificado/);
 }finally{s.dom.window.close();}
});
test('failed, mismatched or incomplete removal never revokes the portal access',async()=>{
 for(const proof of [new Error('TradingView requiere iniciar sesión'),{verified:true,removed:false},{verified:true,removed:true,action:'revoke',requestId:'request',username:'SomeoneElse'}]){
  const row={id:'request',status:'active',tradingview_username:'Nolo_PR10'};
  const s=setup([row],true,{ping:async()=>({version:'1.2.0'}),remove:async()=>{if(proof instanceof Error)throw proof;return proof;}});try{
   await s.ready;await tick();s.$('indicatorAdminList').querySelector('[data-action="remove"]').click();s.$('indicatorAdminList').querySelector('[data-action="remove-confirm"]').click();await tick();
   assert.equal(row.status,'active');assert.equal(s.revocations(),0);
  }finally{s.dom.window.close();}
 }
});
test('a stored removal receipt reconciles an interrupted portal update',async()=>{
 const row={id:'request',status:'active',tradingview_username:'Nolo_PR10'};
 const s=setup([row],true,{ping:async()=>({version:'1.2.0'}),recover:async()=>({verified:false}),recoverRemoval:async id=>({verified:true,removed:true,action:'revoke',requestId:id,username:row.tradingview_username})});try{
  await s.ready;await tick();await tick();assert.equal(s.revocations(),1);assert.equal(row.status,'revoked');
 }finally{s.dom.window.close();}
});

test('signing out before removal finishes cannot update the portal',async()=>{
 const row={id:'request',status:'active',tradingview_username:'Nolo_PR10'};let finish;
 const s=setup([row],true,{ping:async()=>({version:'1.2.0'}),remove:async()=>new Promise(resolve=>finish=resolve)});try{
  await s.ready;await tick();s.$('indicatorAdminList').querySelector('[data-action="remove"]').click();s.$('indicatorAdminList').querySelector('[data-action="remove-confirm"]').click();await tick();
  s.signout();finish({verified:true,removed:true,action:'revoke',requestId:row.id,username:row.tradingview_username});await tick();assert.equal(s.revocations(),0);assert.equal(row.status,'active');
 }finally{s.dom.window.close();}
});
test('major connector upgrades can manage additional catalog scripts',async()=>{
 const row={id:'request',script_id:'ABCDEFGH',user_id:'student',tradingview_username:'Nolo_PR10',status:'pending'};
 let granted=0;
 const s=setup([row],true,{ping:async()=>({ok:true,version:'2.0.0'}),grant:async id=>{granted++;return {verified:true,requestId:id,username:row.tradingview_username,expiresOn:row.expires_on};}});
 try{await s.ready;await tick();s.$('indicatorAdminList').querySelector('[data-action="grant"]').click();await tick();assert.equal(granted,1);assert.equal(row.status,'active');}
 finally{s.dom.window.close();}
});
