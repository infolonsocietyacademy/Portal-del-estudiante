const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM}=require('jsdom');
const tick=()=>new Promise(r=>setImmediate(r));
function setup(identity,permission={market_data_enabled:false,status:"active"}){
 const section=fs.readFileSync('index.html','utf8').match(/<section id="propTraderzPage"[\s\S]*?<\/section>/)[0];
 const dom=new JSDOM('<main id="portal">'+section+'</main>',{runScripts:'outside-only',url:'https://portal.example'}),w=dom.window;
 w.document.getElementById('propTraderzPage').classList.remove('hidden');
 let callback,calls=0,reply=identity,profile=permission,profileError=null;
 w.supabaseClient={from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:profile,error:profileError})})})}),auth:{getUser:async()=>({data:{user:reply},error:null}),onAuthStateChange:fn=>{callback=fn;}}};
 w.AbortController=AbortController;w.fetch=async()=>{calls++;return {ok:true,json:async()=>({})};};
 w.localStorage.setItem('olon_current_user',JSON.stringify({email:'nolotraderfx@gmail.com',role:'admin'}));
 w.eval(fs.readFileSync('olfx-market-access.js','utf8'));
 w.eval(fs.readFileSync('proptraderz.js','utf8'));
 return {w,dom,calls:()=>calls,setUser:user=>{reply=user;profile={market_data_enabled:false,status:"active"};callback('SIGNED_IN');},authEvent:(event,session)=>callback(event,session),setProfile:(value,error=null)=>{profile=value;profileError=error;}};
}
test('disabled users and anonymous visitors see the membership message and make no data request even with a forged saved profile',async()=>{
 for(const user of [null,{id:'other',email:'other@example.com'},{id:'other',email:'nolotraderfx@gmail.com.evil'}]){
  const s=setup(user);try{await tick();assert.equal(s.w.olfxMarketAccess.allowed(),false);assert.equal(s.w.document.getElementById('olfxMarketContent').hidden,true);assert.equal(s.w.document.getElementById('olfxMarketSoon').hidden,false);assert.equal(s.calls(),0);}finally{s.dom.window.close();}
 }
});
test('an enabled member can load the section; switching accounts revokes access and clears rendered data',async()=>{
 const s=setup({id:'member',email:'member@example.com'},{market_data_enabled:true,status:'active'});try{
  await tick();assert.equal(s.w.olfxMarketAccess.allowed(),true);assert.equal(s.w.document.getElementById('olfxMarketContent').hidden,false);assert.ok(s.calls()>0);
  const before=s.calls();s.setUser({id:'other',email:'other@example.com'});assert.equal(s.w.document.getElementById('olfxMarketContent').hidden,true);await tick();
  assert.equal(s.w.olfxMarketAccess.allowed(),false);assert.equal(s.calls(),before);assert.equal(s.w.document.getElementById('ptzFrameHost').shadowRoot.childNodes.length,0);
 }finally{s.dom.window.close();}
});
test('a stale identity verification cannot restore owner access after signout',async()=>{
 const s=setup(null);try{
  await tick();let resolve;s.w.supabaseClient.auth.getUser=()=>new Promise(r=>{resolve=r;});
  s.w.dispatchEvent(new s.w.CustomEvent('olon:pagechange',{detail:{id:'propTraderzPage'}}));
  s.w.document.getElementById('portal').classList.add('hidden');await tick();
  resolve({data:{user:{id:'owner',email:'nolotraderfx@gmail.com'}}});await tick();assert.equal(s.w.olfxMarketAccess.allowed(),false);assert.equal(s.calls(),0);
 }finally{s.dom.window.close();}
});

test('permissions fail closed on missing profile, suspension and database errors',async()=>{
 for(const profile of [null,{market_data_enabled:true,status:'suspended'},{market_data_enabled:false,status:'active'}]){
  const s=setup({id:'member'},profile);try{await tick();assert.equal(s.w.olfxMarketAccess.allowed(),false);assert.equal(s.calls(),0);}finally{s.dom.window.close();}
 }
 const s=setup({id:'member'},{market_data_enabled:true,status:'active'});try{
  await tick();s.setProfile(null,{message:'offline'});s.w.dispatchEvent(new s.w.Event('focus'));await tick();assert.equal(s.w.olfxMarketAccess.allowed(),false);
 }finally{s.dom.window.close();}
});
test('revoking an open member session clears data and reactivation works without signing out',async()=>{
 const s=setup({id:'member'},{market_data_enabled:true,status:'active'});try{
  await tick();assert.equal(s.w.olfxMarketAccess.allowed(),true);
  s.setProfile({market_data_enabled:false,status:'active'});s.w.dispatchEvent(new s.w.Event('focus'));await tick();
  assert.equal(s.w.olfxMarketAccess.allowed(),false);assert.equal(s.w.document.getElementById('ptzFrameHost').shadowRoot.childNodes.length,0);
  s.setProfile({market_data_enabled:true,status:'active'});s.w.dispatchEvent(new s.w.Event('focus'));await tick();assert.equal(s.w.olfxMarketAccess.allowed(),true);
 }finally{s.dom.window.close();}
});
test('membership screen contains no membership link or action button',async()=>{
 const s=setup(null);try{await tick();const screen=s.w.document.getElementById('olfxMarketSoon');assert.match(screen.textContent,/Activa tu membresía/);assert.equal(screen.querySelector('a,button'),null);}finally{s.dom.window.close();}
});
test('menu class changes and same-user token refresh keep the authorized chart mounted',async()=>{
 const s=setup({id:'member'},{market_data_enabled:true,status:'active'});try{
  await tick();s.w.eval(fs.readFileSync('charts/portal.js','utf8'));
  s.w.dispatchEvent(new s.w.CustomEvent('olfx:market-view',{detail:{view:'charts'}}));
  const frame=s.w.document.getElementById('olfxChartsFrame');let srcChanges=0;
  new s.w.MutationObserver(records=>{srcChanges+=records.filter(r=>r.attributeName==='src').length;}).observe(frame,{attributes:true,attributeFilter:['src']});
  s.w.document.getElementById('portal').classList.add('portalMenuOpen');await tick();
  s.w.document.getElementById('portal').classList.remove('portalMenuOpen');await tick();
  s.authEvent('TOKEN_REFRESHED',{user:{id:'member'}});await tick();
  assert.equal(s.w.olfxMarketAccess.allowed(),true);assert.equal(srcChanges,0);
  assert.equal(frame.getAttribute('src'),'./charts.html?embedded=1');
 }finally{s.dom.window.close();}
});
test('concurrent focus rechecks share one request and keep fail-closed revocation',async()=>{
 const s=setup({id:'member'},{market_data_enabled:true,status:'active'});try{
  await tick();let resolve,calls=0;
  s.w.supabaseClient.auth.getUser=()=>{calls++;return new Promise(r=>{resolve=r;});};
  s.w.dispatchEvent(new s.w.Event('focus'));s.w.dispatchEvent(new s.w.Event('focus'));
  assert.equal(calls,1);assert.equal(s.w.olfxMarketAccess.allowed(),true);
  s.setProfile({market_data_enabled:false,status:'active'});
  resolve({data:{user:{id:'member'}}});await tick();assert.equal(s.w.olfxMarketAccess.allowed(),false);
 }finally{s.dom.window.close();}
});
