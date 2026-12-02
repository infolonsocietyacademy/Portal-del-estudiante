const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM}=require('jsdom');
const tick=()=>new Promise(r=>setImmediate(r));
function setup(initial=[],isAdmin=false){
 const dom=new JSDOM(fs.readFileSync('index.html','utf8'),{runScripts:'outside-only',url:'https://portal.example'}),w=dom.window;
 const $=id=>w.document.getElementById(id);
 $('portal').classList.remove('hidden');$(isAdmin?'admin':'propTraderzPage').classList.remove('hidden');
 w.currentUser={status:'active'};w.isAdminUser=()=>isAdmin;
 let records=initial,authCallback,inserted,updated;
 w.supabaseClient={auth:{getUser:async()=>({data:{user:{id:'student'}}}),onAuthStateChange:cb=>{authCallback=cb;}},from:()=>{
  let mode='read',patch,record;
  const result=()=>({data:mode==='update'?[{id:record.id}]:records,error:null});
  const chain={select:()=>chain,eq:(key,value)=>{if(mode==='update'&&key==='id')record=records.find(r=>r.id===value);return chain;},order:()=>chain,limit:()=>chain,then:(resolve,reject)=>Promise.resolve().then(()=>{
   if(mode==='update'){Object.assign(record,patch);updated=patch;}
   return result();
  }).then(resolve,reject)};
  chain.insert=async row=>{inserted=row;records=[{...row,id:'request',status:'pending'}];return {error:null};};
  chain.update=value=>{mode='update';patch=value;return chain;};return chain;
 }};
 w.eval(fs.readFileSync('indicator-access.js','utf8'));
 return {w,$,dom,inserted:()=>inserted,updated:()=>updated,signout:()=>authCallback('SIGNED_OUT')};
}
test('member submits exact TradingView username and sees pending confirmation',async()=>{
 const s=setup();try{
  await tick();assert.equal(s.$('indicatorRequestForm').hidden,false);
  s.$('indicatorUsername').value='@Nolo_PR10';s.$('indicatorRequestForm').dispatchEvent(new s.w.Event('submit',{cancelable:true}));await tick();
  assert.deepEqual({...s.inserted()},{user_id:'student',tradingview_username:'Nolo_PR10'});
  assert.match(s.$('indicatorRequestStatus').textContent,/pendiente/);assert.equal(s.$('indicatorRequestForm').hidden,true);
 }finally{s.dom.window.close();}
});
test('admin chooses days, approves, and must confirm the TradingView grant before activation',async()=>{
 const row={id:'request',user_id:'student',tradingview_username:'Nolo_PR10',status:'pending',profiles:{full_name:'Trader',email:'trader@example.com'}};
 const s=setup([row],true);try{
  await tick();s.$('indicatorAdminList').querySelector('[data-days]').value=14;
  s.$('indicatorAdminList').querySelector('[data-action="approved"]').click();await tick();
  assert.deepEqual({...s.updated()},{status:'approved',days:14});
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
   await tick();assert.equal(s.$('indicatorRequestForm').hidden,!canRenew);
   assert.match(s.$('indicatorRequestDetails').textContent,/Vence:/);
  }finally{s.dom.window.close();}
 }
});
