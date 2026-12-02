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
function background({role='admin',status='approved',expiresOn='2099-12-15',reviewedAt='2026-12-01T00:00:00Z'}={}){
 let listener,opened=0;const saved={};
 const context={URL,crypto:webcrypto,AbortSignal,Date,chrome:{runtime:{onMessage:{addListener:fn=>listener=fn}},storage:{session:{get:async id=>id?{[id]:saved[id]}:{...saved},set:async data=>Object.assign(saved,structuredClone(data)),remove:async id=>delete saved[id]}},tabs:{create:async()=>{opened++;return {id:2};}}},fetch:async url=>({ok:true,json:async()=>url.includes('/auth/')?{id:actor}:url.includes('/profiles?')?[{role,status:'active'}]:[{id:requestId,script_id:'eREVvTkW',status,tradingview_username:'Nolo_PR10',expires_on:expiresOn,expires_at:'2099-12-16T04:00:00Z',reviewed_at:reviewedAt}]})};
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
function ui({existing=null,wrongSavedDate=false,inlineExisting=true,blockedRemoval=false}={}){
 const dom=new JSDOM('<button>Manage access</button><main></main>',{runScripts:'outside-only',url:tv.url}),w=dom.window,d=w.document;
 w.HTMLElement.prototype.getClientRects=function(){return this.isConnected&&!this.closest('[hidden]')?[{}]:[];};
 let saved=existing,applied=0,view='Add new users',search='',dateOpened=0,calendarMonth=null;
 const host=d.querySelector('main');
 function row(){
  if(view==='Access granted'&&!saved)return '<p>No users here yet. Grant access in the Add new users tab.</p>';
  if(search!=='Nolo_PR10')return '';
  return '<div data-username="Nolo_PR10">Nolo_PR10<div><span class="expiration-observed">'+(saved?new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'short',day:'numeric',year:'numeric'}).format(new Date(saved+'T12:00:00Z')):'Add access')+'</span></div>'+(saved?'<span data-name="manage-access-dialog-item-remove-button" title="Remove access"></span>':'')+'</div>';
 }
 function manage(){host.innerHTML='<div role="dialog" data-name="manage-access-dialog"><button data-qa-id="close">Close menu</button><button role="tab">Access granted</button><button role="tab">Add new users</button><input role="searchbox" placeholder="Search users"><div class="results">'+row()+'</div></div>';host.querySelector('input').value=search;}
 function dateDialog(){dateOpened++;if(saved&&inlineExisting){calendarMonth=saved.slice(0,7);renderCalendar();return;}host.innerHTML='<div role="dialog" data-name="set-date-dialog"><input placeholder="YYYY-MM-DD" value="'+(saved||'2026-12-01')+'" '+(!saved?'disabled aria-invalid="true"':'')+'><label><input type="checkbox" '+(!saved?'checked':'')+'>No expiration date</label><button name="cancel">Cancel</button><button data-qa-id="submit-button">Apply</button></div>';}
 function renderCalendar(){
  host.querySelector('aside')?.remove();
  const start=new Date(calendarMonth+'-01T12:00:00Z');
  const monthName=offset=>{const day=new Date(start);day.setUTCMonth(day.getUTCMonth()+offset);return new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'long',year:'numeric'}).format(day);};
  const count=new Date(start.getUTCFullYear(),start.getUTCMonth()+1,0).getDate();
  let days='';for(let n=1;n<=count;n++){
   const iso=calendarMonth+'-'+String(n).padStart(2,'0');
   const label=new Intl.DateTimeFormat('en-GB',{timeZone:'UTC',weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(new Date(iso+'T12:00:00Z')).replace(',','');
   days+='<button role="cell" data-day="'+iso+'" aria-label="'+label+'" aria-selected="'+(saved===iso)+'">'+n+'</button>';
  }
  host.insertAdjacentHTML('beforeend','<aside><input role="switch" type="checkbox" aria-label="No expiration date"><button data-month="-1" aria-label="Previous month, '+monthName(-1)+'">Previous</button><button data-month="1" aria-label="Next month, '+monthName(1)+'">Next</button>'+days+'</aside>');
 }
 d.addEventListener('input',e=>{
  if(e.target.matches('[role="searchbox"]')){search=e.target.value;host.querySelector('.results').innerHTML=row();}
  if(e.target.matches('[placeholder="YYYY-MM-DD"]'))e.target.setAttribute('aria-invalid',/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)?'false':'true');
 });
 d.addEventListener('click',e=>{
  const el=e.target;
  if(el.textContent==='Manage access')manage();
  else if(el.matches('[role="tab"]')){view=el.textContent;search='';manage();}
  else if(el.matches('[data-name="manage-access-dialog-item-remove-button"]')){if(!blockedRemoval){saved=null;manage();}}
  else if(el.matches('[class*="expiration-"]'))dateDialog();
  else if(el.matches('[data-month]')){const date=new Date(calendarMonth+'-01T12:00:00Z');date.setUTCMonth(date.getUTCMonth()+Number(el.dataset.month));calendarMonth=date.toISOString().slice(0,7);renderCalendar();}
  else if(el.matches('[data-day]')){saved=wrongSavedDate?'2099-12-16':el.dataset.day;applied++;manage();}
  else if(el.matches('input[type="checkbox"]'))host.querySelector('input[placeholder]').disabled=el.checked;
  else if(el.matches('button[name="cancel"]'))manage();
  else if(el.matches('button[data-qa-id="submit-button"]')){assert.equal(host.querySelector('input[type=checkbox]').checked,false);saved=wrongSavedDate?'2099-12-16':host.querySelector('input[placeholder]').value;applied++;manage();}
  else if(el.matches('button[data-qa-id="close"]'))host.replaceChildren();
 });
 w.chrome={runtime:{sendMessage:async()=>({ok:true})}};
 w.eval(fs.readFileSync('tradingview-bridge/tradingview.js','utf8'));
 return {dom,w,applied:()=>applied,saved:()=>saved,dateOpened:()=>dateOpened};
}
test('the observed UI flow grants a dated permission and rereads the exact saved date',async()=>{
 const s=ui();try{
  const result=await s.w.olfxTvDom.run({id:requestId,username:'Nolo_PR10',expiresOn:'2099-12-15'});
  assert.equal(result.verified,true);assert.equal(s.applied(),1);assert.equal(s.saved(),'2099-12-15');assert.equal(s.dateOpened(),1);
 }finally{s.dom.window.close();}
});
test('an already matching permission is verified without granting it twice',async()=>{
 const s=ui({existing:'2099-12-15'});try{
  assert.equal((await s.w.olfxTvDom.run({id:requestId,username:'Nolo_PR10',expiresOn:'2099-12-15'})).verified,true);
  assert.equal(s.applied(),0);assert.equal(s.dateOpened(),0);
 }finally{s.dom.window.close();}
});
test('a saved expiration mismatch fails verification even after Apply succeeds',async()=>{
 const s=ui({wrongSavedDate:true});try{
  await assert.rejects(s.w.olfxTvDom.run({id:requestId,username:'Nolo_PR10',expiresOn:'2099-12-15'}),/no coincide/);
 }finally{s.dom.window.close();}
});

test('an existing grant can update its inline calendar across the year boundary and verify the saved row',async()=>{
 const s=ui({existing:'2099-12-15'});try{
  const result=await s.w.olfxTvDom.run({id:requestId,username:'Nolo_PR10',expiresOn:'2100-01-03'});
  assert.equal(result.verified,true);assert.equal(s.saved(),'2100-01-03');assert.equal(s.applied(),1);
 }finally{s.dom.window.close();}
});
test('verified receipts can be recovered after reload only for the matching approved request and date',async()=>{
 const s=background();const {id}=await s.call({type:'START',requestId,token:'synthetic-token'});
 await s.call({type:'PROGRESS',id,phase:'verifying'},tv);
 assert.equal((await s.call({type:'STATUS',id})).phase,'verifying');
 const before=await s.call({type:'RECEIPT',requestId,token:'synthetic-token'});assert.equal(before.verified,false);
 await s.call({type:'COMPLETE',id,verified:true,username:'Nolo_PR10',expiresOn:'2099-12-15'},tv);
 const receipt=await s.call({type:'RECEIPT',requestId,token:'synthetic-token'},{...portal,tab:{id:99}});
 assert.equal(receipt.verified,true);assert.equal(receipt.expiresOn,'2099-12-15');assert.ok(receipt.verifiedAt);
});

test('revocation accepts an active or expired grant but rejects pending requests and non-administrators',async()=>{
 for(const fixture of [{status:'active'},{status:'approved',expiresOn:null},{status:'revoked'}]){
  const s=background(fixture);const result=await s.call({type:'START',action:'revoke',requestId,token:'synthetic-token'});assert.equal(result.ok,true);
 }
 for(const fixture of [{status:'pending'},{role:'student',status:'active'}]){
  const s=background(fixture);assert.equal((await s.call({type:'START',action:'revoke',requestId,token:'synthetic-token'})).ok,false);assert.equal(s.opened(),0);
 }
});
test('a revoke job requires explicit removal proof and cannot be completed with a grant receipt',async()=>{
 for(const removed of [false,true]){
  const s=background({status:'active'});const {id}=await s.call({type:'START',action:'revoke',requestId,token:'synthetic-token'});
  assert.equal((await s.call({type:'JOB',id},tv)).action,'revoke');
  await s.call({type:'COMPLETE',id,action:'revoke',verified:true,removed,username:'Nolo_PR10',expiresOn:'2099-12-15'},tv);
  const result=await s.call({type:'STATUS',id});assert.equal(result.verified,removed);assert.equal(result.removed,removed);
  const receipt=await s.call({type:'RECEIPT',action:'revoke',requestId,token:'synthetic-token'});assert.equal(receipt.verified,removed);
 }
});
test('receipts cannot be reused after the request has been reviewed again',async()=>{
 const s=background();const {id}=await s.call({type:'START',requestId,token:'synthetic-token'});
 await s.call({type:'COMPLETE',id,verified:true,username:'Nolo_PR10',expiresOn:'2099-12-15'},tv);
 s.saved[id].reviewedAt='2020-01-01T00:00:00Z';
 assert.equal((await s.call({type:'RECEIPT',requestId,token:'synthetic-token'})).verified,false);
});
test('removal rereads Access granted and verifies absence, including already absent users',async()=>{
 for(const existing of ['2099-12-15',null]){
  const s=ui({existing});try{
   const result=await s.w.olfxTvDom.run({id:requestId,action:'revoke',username:'Nolo_PR10',expiresOn:existing});
   assert.equal(result.removed,true);assert.equal(result.verified,true);assert.equal(s.saved(),null);assert.equal(s.applied(),0);
  }finally{s.dom.window.close();}
 }
});
test('a blocked Remove access click is never reported as a completed revocation',async()=>{
 const s=ui({existing:'2099-12-15',blockedRemoval:true});try{
  // Accelerate only polling deadlines; the actual row remains present.
  const RealDate=s.w.Date;let time=RealDate.now();s.w.Date.now=()=>{time+=1000;return time;};
  await assert.rejects(s.w.olfxTvDom.run({id:requestId,action:'revoke',username:'Nolo_PR10',expiresOn:'2099-12-15'}),/no confirmó la eliminación/);
  assert.equal(s.saved(),'2099-12-15');
 }finally{s.dom.window.close();}
});

test('a grant completion cannot satisfy a revoke job',async()=>{
 const s=background({status:'active'});const {id}=await s.call({type:'START',action:'revoke',requestId,token:'synthetic-token'});
 await s.call({type:'COMPLETE',id,verified:true,username:'Nolo_PR10',expiresOn:'2099-12-15'},tv);
 assert.equal((await s.call({type:'STATUS',id})).verified,false);
});
