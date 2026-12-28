const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const command=fs.readFileSync('olfx-command-center.js','utf8');
const html=fs.readFileSync('index.html','utf8');
const top=fs.readFileSync('olfx-top-lots.js','utf8');
const session=(id='student-1')=>({user:{id,email:'student@example.test'},access_token:'native-access',refresh_token:'native-refresh'});
const flush=async()=>{for(let i=0;i<40;i++)await Promise.resolve();};
function storage(){const m=new Map();return {getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};}
function nativeHarness({role='student',initial=null,origin='student-1'}={}){
 let va=initial,result={data:{region:'Virginia',periods:{all:{total:48.11,rows:[]}},admin:role==='admin'}},passwordCalls=0,adopts=0,rpcs=0,signouts=0,events=[],originId=origin;
 const client={auth:{
  async getSession(){return {data:{session:va}};},
  async setSession(tokens){assert.equal(tokens.access_token,'native-access');assert.equal(tokens.refresh_token,'native-refresh');adopts++;va=session();return {data:{session:va}};},
  async signInWithPassword(){passwordCalls++;va=session();return {data:{session:va}};},
  async signOut(){signouts++;va=null;},stopAutoRefresh(){}
 },rpc(name){assert.equal(name,'olfx_top_lots_bundle');rpcs++;return {async abortSignal(){return result;}};}};
 const tab=storage(),persistent=storage();if(initial){tab.setItem('olfx-va-realtime-session-v1','session');if(role==='admin')persistent.setItem('olfx-va-realtime-session-v1','session');}
 const context={currentUser:{id:'student-1',role,status:'active'},sessionStorage:tab,localStorage:persistent,
  allowed:()=>role==='admin',visible:()=>false,stopLive(){},setTimeout,clearTimeout,AbortController,
  async fetch(url,opts){assert.match(url,/ucmfiqvppsemplfarqme\.supabase\.co\/functions\/v1\/olfx-top-lots-portal$/);assert.equal(opts.headers.Authorization,'Bearer origin-access');assert.equal(opts.body,'{}');rpcs++;return {status:result.status||200,ok:!result.error,async json(){return result.data;}};},
  CustomEvent:class{constructor(type){this.type=type;}},
  window:{dispatchEvent:e=>events.push(e.type),supabase:{createClient(url){assert.equal(url,'https://ucmfiqvppsemplfarqme.supabase.co');return client;}}},
  supabaseClient:{auth:{async getSession(){return {data:{session:originId?{user:{id:originId},access_token:'origin-access'}:null}};}},rpc(){throw Error('Oregon fallback forbidden');}}};
 vm.createContext(context);
 vm.runInContext(command.slice(command.indexOf('const VA_RT_STORAGE='),command.indexOf('async function verifiedVirginiaRealtime(')),context);
 vm.runInContext(command.slice(command.indexOf('// TOP LOTS reads verified Virginia data'),command.indexOf('window.olfxVirginiaMt5=')),context);
 return {context,events,setResult:v=>result=v,setOrigin:v=>originId=v,get adopts(){return adopts;},get passwordCalls(){return passwordCalls;},get rpcs(){return rpcs;},get signouts(){return signouts;}};
}
test('confirmed email session is retained and password login cannot overwrite it',async()=>{
 const h=nativeHarness();
 assert.equal(await h.context.adoptVirginiaSession(session(),'student-1'),true);
 assert.equal(await h.context.signInVirginiaRealtime('student@example.test','legacy','student-1'),true);
 assert.equal(h.adopts,1);assert.equal(h.passwordCalls,0);assert.equal(h.signouts,0);
 assert.equal((await h.context.readTopLots()).periods.all.total,48.11);
 assert.ok(h.events.includes('olfx:virginia-session-ready'));
});
test('a different Virginia identity or unverified Oregon owner is rejected',async()=>{
 const h=nativeHarness();
 assert.equal(await h.context.adoptVirginiaSession(session('other'),'student-1'),false);
 h.setOrigin('other');
 assert.equal(await h.context.adoptVirginiaSession(session(),'student-1'),false);
 assert.equal(h.adopts,0);
});
test('normal portal session reads Virginia with no OTP or native-region login for either role',async()=>{
 for(const role of ['student','admin']){
  const h=nativeHarness({role,initial:null});
  assert.equal((await h.context.readTopLots()).region,'Virginia');
  assert.equal(h.rpcs,1);assert.equal(h.adopts,0);assert.equal(h.passwordCalls,0);
 }
});
test('missing or rejected portal session cannot read the ranking',async()=>{
 const h=nativeHarness({origin:null});
 await assert.rejects(h.context.readTopLots(),e=>e.code==='PORTAL_SESSION_REQUIRED');
 assert.equal(h.rpcs,0);
 h.setOrigin('student-1');
 h.setResult({error:{code:'42501'},status:403});
 await assert.rejects(h.context.readTopLots(),e=>e.code==='PORTAL_SESSION_REQUIRED');
 h.setResult({error:{message:'network unavailable'},status:503});
 await assert.rejects(h.context.readTopLots(),e=>e.code!=='PORTAL_SESSION_REQUIRED');
});
test('inactive account cannot reach ranking',async()=>{
 const h=nativeHarness({initial:session()});h.context.currentUser.status='inactive';
 await assert.rejects(h.context.readTopLots(),e=>e.code==='PORTAL_SESSION_REQUIRED');
 assert.equal(h.rpcs,0);
});
function migrationHarness({adopts=true,role='student'}={}){
 const els=new Map(),events={},email='student@example.test';let signouts=0,adoptions=0,receipts=0,sends=0;
 const user={id:'student-1',email},p={id:user.id,role,status:'active'};
 function el(id){if(!els.has(id))els.set(id,{hidden:false,disabled:false,value:'',style:{},events:{},addEventListener(n,f){this.events[n]=f;},focus(){},showModal(){this.open=true;},close(){this.open=false;}});return els.get(id);}
 const db={auth:{
  async signInWithOtp(options){assert.equal(options.email,email);assert.equal(options.options.shouldCreateUser,false);sends++;return {};},
  async verifyOtp(options){assert.equal(options.token,'12345678');return {data:{user,session:session()}};},
  async getUser(){return {data:{user}};},async signOut(){signouts++;}
 },from(table){if(table==='profiles')return {select(){return this;},eq(){return this;},async single(){return {data:p};}};
  assert.equal(table,'olfx_student_email_migration_receipts');
  return {async insert(){receipts++;return {};},select(){return this;},eq(){return this;},async single(){return {data:{user_id:user.id}};}};
 }};
 const context={currentUser:null,sessionStorage:storage(),localStorage:storage(),setInterval(){},console,
  document:{readyState:'loading',hidden:false,getElementById:el,addEventListener:(n,f)=>events[n]=f},
  window:{supabase:{createClient(){return db;}},addEventListener(){},olfxVirginiaRealtime:{async adoptSession(s,id){assert.equal(s.user.id,id);adoptions++;return adopts;}}},
  MutationObserver:class{observe(){}},supabaseClient:{auth:{async getUser(){return {data:{user}};}}}};
 vm.createContext(context);
 const start=html.indexOf('<script>/* OLFX student migration:')+8;
 vm.runInContext(html.slice(start,html.indexOf('</script>',start)),context);
 events.DOMContentLoaded();context.currentUser=p;
 return {context,el,get sends(){return sends;},get receipts(){return receipts;},get adoptions(){return adoptions;},get signouts(){return signouts;}};
}
test('student OTP recovery saves the native session without revoking its refresh token',async()=>{
 const h=migrationHarness(),recovery=h.context.window.olfxMigrationGate.reconnect();
 await flush();assert.equal(h.sends,1);
 h.el('olfxInlineCode').value='12345678';h.el('olfxInlineVerify').events.click();await flush();
 assert.equal(h.receipts,1);assert.equal(h.adoptions,1);assert.equal(h.signouts,0);
 h.el('olfxInlineContinue').events.click();assert.equal(await recovery,true);
});
test('admin can reconnect without creating a student migration receipt',async()=>{
 const h=migrationHarness({role:'admin'}),recovery=h.context.window.olfxMigrationGate.reconnect();
 await flush();h.el('olfxInlineCode').value='12345678';h.el('olfxInlineVerify').events.click();await flush();
 assert.equal(h.receipts,0);assert.equal(h.adoptions,1);assert.equal(h.signouts,0);
 h.el('olfxInlineContinue').events.click();assert.equal(await recovery,true);
});
test('failed handoff revokes only temporary session and allows recovery cancellation',async()=>{
 const h=migrationHarness({adopts:false}),recovery=h.context.window.olfxMigrationGate.reconnect();
 await flush();h.el('olfxInlineCode').value='12345678';h.el('olfxInlineVerify').events.click();await flush();
 assert.equal(h.signouts,1);assert.equal(h.el('olfxInlineContinue').hidden,true);
 h.el('olfxInlineCancel').events.click();assert.equal(await recovery,false);
});
test('TOP LOTS has no reconnection or OTP control and refreshes automatically',()=>{
 assert.doesNotMatch(top,/Reconectar Virginia|olfxMigrationGate\.reconnect/);
 assert.match(top,/addEventListener\("olfx:virginia-session-ready",\(\)=>void read\(true\)\)/);
 assert.match(top,/addEventListener\("online",\(\)=>void read\(true\)\)/);
 assert.match(html,/olfx-top-lots\.js\?v=20261227-portal-auth-v4/);
});
function tickerHarness(){
 const events={},timers=[],roots=new Map();
 class Node{
  constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.events={};this.hidden=false;this.textContent='';this.className='';this.classList={contains:()=>false,toggle(){},add(){}};}
  append(...nodes){this.children.push(...nodes);}
  after(node){node.previousElementSibling=this;roots.set(node.id,node);}
  replaceChildren(...nodes){this.children=nodes;}
  setAttribute(){}
  addEventListener(name,fn){this.events[name]=fn;}
  getClientRects(){return this.hidden?[]:[{}];}
  closest(){return null;}
  querySelector(s){return find(this,n=>n.className.split(' ').includes(s.slice(1)))||null;}
 }
 function find(n,predicate){if(predicate(n))return n;for(const c of n.children){const got=find(c,predicate);if(got)return got;}return null;}
 function allText(n){return [n.textContent,...n.children.map(allText)].join(' ');}
 roots.set('portal',new Node('main'));roots.set('olonLeaderboard',new Node('section'));
 let mode='session',calls=0;const periods=Object.fromEntries(['day','week','month','year','all'].map(k=>[k,{total:k==='all'?48.11:0,participants:k==='all'?4:0,rows:k==='all'?[{rank:1,name:'Verified trader',lots:48.11,self:false}]:[]}]));
 const context={currentUser:{id:'student-1',role:'student',status:'active'},isAdminUser:u=>u.role==='admin',Intl,Date,
  document:{hidden:false,head:new Node('head'),getElementById:id=>roots.get(id),createElement:tag=>new Node(tag),addEventListener:(n,f)=>events[n]=f},
  window:{addEventListener:(n,f)=>events[n]=f,olfxVirginiaMt5:{async readTopLots(){calls++;if(mode==='session'){const e=Error('Session');e.code='PORTAL_SESSION_REQUIRED';throw e;}return {region:'Virginia',admin:false,as_of:new Date().toISOString(),periods};}}},
  MutationObserver:class{observe(){}},setInterval:fn=>timers.push(fn)};
 vm.runInNewContext(top,context);
 return {context,events,timers,root:roots.get('olfxTopLotsStudent'),find,allText,setMode:v=>mode=v,get calls(){return calls;}};
}
test('ticker retries using the normal portal login, shows the real ranking and removes old owner data',async()=>{
 const h=tickerHarness();await flush();
 assert.equal(h.find(h.root,n=>n.textContent==='Reconectar Virginia'),null);
 assert.match(h.allText(h.root),/Sesión del portal no disponible/);
 h.setMode('ok');h.events['online']();await flush();
 h.find(h.root,n=>n.dataset.tlPeriod==='all').events.click();
 assert.match(h.allText(h.root),/Verified trader/);
 assert.match(h.allText(h.root),/48[.,]11/);
 assert.equal(h.calls,2);
 h.context.currentUser={id:'another',role:'student',status:'active'};h.setMode('session');h.timers[0]();await flush();
 assert.doesNotMatch(h.allText(h.root),/Verified trader/);
});
