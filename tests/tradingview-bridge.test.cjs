const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {JSDOM}=require('jsdom');
const {webcrypto}=require('node:crypto');
const requestId='30000000-0000-0000-0000-000000000001';
const actor='30000000-0000-0000-0000-000000000002';
const portal={url:'https://infolonsocietyacademy.github.io/Portal-del-estudiante/',tab:{id:1}};
const tv={url:'https://www.tradingview.com/script/eREVvTkW-OLFX-MARKET-ANALYZER-V1-7/',tab:{id:2}};
function background({role='admin',status='approved',expiresOn='2099-12-15'}={}){
 let listener,opened=0;const saved={};
 const context={URL,crypto:webcrypto,AbortSignal,Date,chrome:{runtime:{onMessage:{addListener:fn=>listener=fn}},storage:{session:{get:async id=>id?{[id]:saved[id]}:{...saved},set:async data=>Object.assign(saved,structuredClone(data)),remove:async id=>delete saved[id]}},tabs:{create:async()=>{opened++;return {id:2};}}},fetch:async url=>({ok:true,json:async()=>url.includes('/auth/')?{id:actor}:url.includes('/profiles?')?[{role,status:'active'}]:[{id:requestId,script_id:'eREVvTkW',status,tradingview_username:'Nolo_PR10',expires_on:expiresOn,expires_at:'2099-12-16T04:00:00Z'}]})};
 vm.runInNewContext(fs.readFileSync('tradingview-bridge/background.js','utf8'),context);
 return {call:(m,s=portal)=>new Promise(resolve=>listener(m,s,resolve)),opened:()=>opened,saved};
}
test('the extension refuses non-admin sessions, unapproved requests and foreign pages',async()=>{
 for(const fixture of [{role:'student'},{status:'pending'},{expiresOn:null}]){
  const s=background(fixture);const result=await s.call({type:'START',requestId,token:'synthetic-token'});
  assert.equal(result.ok,false);assert.equal(s.opened(),0);
 }
 const s=background();assert.equal((await s.call({type:'START',requestId,token:'synthetic-token'},{url:'https://other.example/',tab:{id:1}})).ok,false);
 assert.equal((await s.call({type:'PING'},{url:'https://infolonsocietyacademy.github.io/other-project/',tab:{id:1}})).ok,false);
});
test('the extension obtains the approved username and date from the server, never stores tokens and checks tab ownership',async()=>{
 const s=background();const start=await s.call({type:'START',requestId,token:'synthetic-token',username:'WrongUser'});
 assert.equal(start.ok,true);assert.equal(s.opened(),1);assert.equal(JSON.stringify(s.saved).includes('synthetic-token'),false);
 const job=await s.call({type:'JOB',id:start.id},tv);assert.equal(job.username,'Nolo_PR10');assert.equal(job.expiresOn,'2099-12-15');
 assert.equal((await s.call({type:'STATUS',id:start.id},{...portal,tab:{id:99}})).ok,false);
 assert.equal((await s.call({type:'COMPLETE',id:start.id,verified:true,username:'Nolo_PR10',expiresOn:'2099-12-15'},portal)).ok,false);
 assert.equal((await s.call({type:'COMPLETE',id:start.id,verified:true,username:'Nolo_PR10',expiresOn:'2099-12-15'},tv)).ok,true);
 const result=await s.call({type:'STATUS',id:start.id});assert.equal(result.verified,true);assert.equal(result.requestId,requestId);
});
test('a mismatched saved date is never reported as a successful grant',async()=>{
 const s=background();const {id}=await s.call({type:'START',requestId,token:'synthetic-token'});
 await s.call({type:'COMPLETE',id,verified:true,username:'Nolo_PR10',expiresOn:'2099-12-16'},tv);
 const result=await s.call({type:'STATUS',id});assert.equal(result.state,'error');assert.equal(result.verified,false);
});
function ui({existing=null,wrongSavedDate=false}={}){
 const dom=new JSDOM('<button>Manage access</button><main></main>',{runScripts:'outside-only',url:tv.url}),w=dom.window,d=w.document;
 w.HTMLElement.prototype.getClientRects=function(){return this.isConnected&&!this.closest('[hidden]')?[{}]:[];};
 let saved=existing,applied=0,view='Add new users',search='';
 const host=d.querySelector('main');
 function row(){
  if(search!=='Nolo_PR10')return '';
  return '<div data-username="Nolo_PR10">Nolo_PR10<div><span class="expiration-observed">'+(saved||'Add access')+'</span></div>'+(saved?'<span data-name="manage-access-dialog-item-remove-button" title="Remove access"></span>':'')+'</div>';
 }
 function manage(){host.innerHTML='<div role="dialog" data-name="manage-access-dialog"><button data-qa-id="close">Close menu</button><button role="tab">Access granted</button><button role="tab">Add new users</button><input role="searchbox" placeholder="Search users"><div class="results">'+row()+'</div></div>';host.querySelector('input').value=search;}
 function dateDialog(){host.innerHTML='<div role="dialog" data-name="set-date-dialog"><input placeholder="YYYY-MM-DD" value="'+(saved||'2026-12-01')+'" '+(!saved?'disabled aria-invalid="true"':'')+'><label><input type="checkbox" '+(!saved?'checked':'')+'>No expiration date</label><button name="cancel">Cancel</button><button data-qa-id="submit-button">Apply</button></div>';}
 d.addEventListener('input',e=>{
  if(e.target.matches('[role="searchbox"]')){search=e.target.value;host.querySelector('.results').innerHTML=row();}
  if(e.target.matches('[placeholder="YYYY-MM-DD"]'))e.target.setAttribute('aria-invalid',/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)?'false':'true');
 });
 d.addEventListener('click',e=>{
  const el=e.target;
  if(el.textContent==='Manage access')manage();
  else if(el.matches('[role="tab"]')){view=el.textContent;search='';manage();}
  else if(el.matches('[class*="expiration-"]'))dateDialog();
  else if(el.matches('input[type="checkbox"]'))host.querySelector('input[placeholder]').disabled=el.checked;
  else if(el.matches('button[name="cancel"]'))manage();
  else if(el.matches('button[data-qa-id="submit-button"]')){assert.equal(host.querySelector('input[type=checkbox]').checked,false);saved=wrongSavedDate?'2099-12-16':host.querySelector('input[placeholder]').value;applied++;manage();}
  else if(el.matches('button[data-qa-id="close"]'))host.replaceChildren();
 });
 w.chrome={runtime:{sendMessage:async()=>({ok:true})}};
 w.eval(fs.readFileSync('tradingview-bridge/tradingview.js','utf8'));
 return {dom,w,applied:()=>applied,saved:()=>saved};
}
test('the observed UI flow grants a dated permission and rereads the exact saved date',async()=>{
 const s=ui();try{
  const result=await s.w.olfxTvDom.run({id:requestId,username:'Nolo_PR10',expiresOn:'2099-12-15'});
  assert.equal(result.verified,true);assert.equal(s.applied(),1);assert.equal(s.saved(),'2099-12-15');
 }finally{s.dom.window.close();}
});
test('an already matching permission is verified without granting it twice',async()=>{
 const s=ui({existing:'2099-12-15'});try{
  assert.equal((await s.w.olfxTvDom.run({id:requestId,username:'Nolo_PR10',expiresOn:'2099-12-15'})).verified,true);
  assert.equal(s.applied(),0);
 }finally{s.dom.window.close();}
});
test('a saved expiration mismatch fails verification even after Apply succeeds',async()=>{
 const s=ui({wrongSavedDate:true});try{
  await assert.rejects(s.w.olfxTvDom.run({id:requestId,username:'Nolo_PR10',expiresOn:'2099-12-15'}),/no coincide/);
 }finally{s.dom.window.close();}
});
