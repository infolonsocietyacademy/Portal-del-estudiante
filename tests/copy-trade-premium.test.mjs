import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {JSDOM} from 'jsdom';

const html=fs.readFileSync('copy-trade.html','utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
const config=JSON.parse(fs.readFileSync('copy-trading/config.example.json','utf8'));
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function panel(paused=true){
 const dom=new JSDOM(html,{url:'https://portal.test/copy-trade.html',runScripts:'outside-only',pretendToBeVisual:true});
 const w=dom.window,d=w.document,calls=[];
 const settings=structuredClone(config);
 settings.followers.push({...settings.followers[0],id:'FOLLOWER_02',login:7654321,server:'Demo-Two',terminal_path:'C:\\MT5_TWO\\terminal64.exe'});
 w.currentUser={id:'owner'};
 d.getElementById('copyTradePage').classList.remove('hidden');
 w.supabaseClient={functions:{invoke:async(name,{body})=>{calls.push(body);return {data:{group:{id:'group',revision:1,paused,mode:'paper',settings:body.settings||settings},agentPaired:true}};}}};
 w.eval(fs.readFileSync('copy-trade.js','utf8'));
 return {dom,w,d,calls};
}

test('standalone editor preserves unsaved receiver changes when switching accounts and saves the existing API contract',async()=>{
 const {w,d,calls}=panel();
 try{
  await tick();
  assert.equal(d.querySelectorAll('#ctStatusRows tr').length,2);
  const boxes=[...d.querySelectorAll('.ctFollower')];
  d.getElementById('ctFollowerTab').click();
  const lotMode=boxes[0].querySelector('[name=lot_mode]');
  lotMode.value='multiplier';lotMode.dispatchEvent(new w.Event('change',{bubbles:true}));
  const lot=boxes[0].querySelector('[name=lot_multiplier]');lot.value='0.25';lot.dispatchEvent(new w.Event('input',{bubbles:true}));
  const picker=d.getElementById('ctSelectedFollower');picker.value='FOLLOWER_02';picker.dispatchEvent(new w.Event('change',{bubbles:true}));
  assert.equal(boxes[0].hidden,true);assert.equal(boxes[1].hidden,false);
  d.getElementById('ctMasterTab').click();
  d.getElementById('ctFollowerTab').click();
  assert.equal(lot.value,'0.25');
  d.getElementById('ctForm').dispatchEvent(new w.Event('submit',{cancelable:true}));await tick();
  const saved=calls.find(call=>call.action==='save');assert.equal(saved.settings.followers[0].lot_multiplier,0.25);
  assert.equal('lot_mode' in saved.settings.followers[0],false);
  assert.match(d.getElementById('ctActivityList').textContent,/Configuración guardada/);
 }finally{w.close();}
});

test('running groups disable editing, new receivers and receiver status changes',async()=>{
 const {w,d}=panel(false);
 try{
  await tick();assert.equal(d.getElementById('ctEditor').disabled,true);
  assert.equal(d.getElementById('ctQuickAdd').disabled,true);
  assert.ok([...d.querySelectorAll('[data-ct-toggle]')].every(button=>button.disabled));
  assert.match(d.getElementById('ctSaveHint').textContent,/Pausa/);
 }finally{w.close();}
});

test('validation reveals and focuses the first invalid account when several hidden editors are incomplete',async()=>{
 const {w,d}=panel();
 try{
  await tick();d.getElementById('ctFollowerTab').click();
  const master=d.querySelector('#ctMaster [name=login]');master.value='';
  d.querySelector('#ctFollowers [name=server]').value='';
  assert.equal(d.getElementById('ctForm').reportValidity(),false);await tick();
  assert.equal(d.getElementById('ctMasterPanel').hidden,false);
  assert.equal(d.activeElement,master);
  assert.match(d.getElementById('ctFeedback').textContent,/Número de cuenta/);
 }finally{w.close();}
});

test('signout clears account fields, row data, receiver picker and connection activity',async()=>{
 const {w,d}=panel();
 try{
  await tick();assert.equal(d.getElementById('ctSelectedFollower').options.length,2);
  w.currentUser=null;d.getElementById('copyTradePage').classList.add('hidden');
  w.dispatchEvent(new w.Event('olfx-copy-auth'));await tick();
  for(const id of ['ctMaster','ctFollowers','ctStatusRows','ctSelectedFollower'])assert.equal(d.getElementById(id).children.length,0);
  assert.doesNotMatch(d.getElementById('ctActivityList').textContent,/Cuenta|Demo-Two|Configuración guardada/);
 }finally{w.close();}
});

test('session bootstrap verifies Auth and profile instead of trusting a cached portal user',async()=>{
 const dom=new JSDOM(html,{url:'https://portal.test/copy-trade.html',runScripts:'outside-only',pretendToBeVisual:true});
 const w=dom.window,d=w.document;
 try{
  w.localStorage.setItem('olon_current_user',JSON.stringify({id:'forged',status:'active'}));
  let getUserCalls=0,profileCalls=0;
  w.supabase={createClient:()=>({auth:{getUser:async()=>{getUserCalls++;return {data:{user:null},error:{message:'No session'}};},onAuthStateChange:()=>{}},from:()=>{profileCalls++;throw Error('must not query profiles');}})};
  w.eval(fs.readFileSync('copy-trade-session.js','utf8'));await tick();
  assert.equal(getUserCalls,1);assert.equal(profileCalls,0);
  assert.equal(d.getElementById('copyTradePage').classList.contains('hidden'),true);
  assert.match(d.getElementById('ctAuthMessage').textContent,/Inicia sesión/);
 }finally{w.close();}
});

test('verified active session opens the independent page and revoked profiles remain gated',async()=>{
 for(const active of [true,false]){
  const dom=new JSDOM(html,{url:'https://portal.test/copy-trade.html',runScripts:'outside-only',pretendToBeVisual:true});
  const w=dom.window,d=w.document;
  try{
   const db={auth:{getUser:async()=>({data:{user:{id:'verified',email:'trader@example.com'}}}),onAuthStateChange:()=>{}},from(table){const result={data:table==='profiles'?{id:'verified',status:active?'active':'blocked',full_name:'Trader Demo',copy_trade_enabled:true}:{enabled:false}};const q={select:()=>q,eq:()=>q,maybeSingle:async()=>result,single:async()=>result};return q;}};
   w.supabase={createClient:()=>db};w.eval(fs.readFileSync('copy-trade-session.js','utf8'));await tick();
   assert.equal(d.getElementById('copyTradePage').classList.contains('hidden'),!active);
   assert.equal(d.getElementById('ctAuthGate').hidden,active);
   assert.equal(d.getElementById('ctUserName').textContent,active?'Trader':'Mi cuenta');
  }finally{w.close();}
 }
});
