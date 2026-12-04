const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {stripTypeScriptTypes}=require('node:module');
const crypto=require('node:crypto').webcrypto;
const shared=()=>import('../supabase/functions/_shared/email.mjs');
function edge(name,{env={},rpc=async()=>({enabled:true,pin_enabled:true}),sendEmail=async()=> 'sent'}={}){
 let handler;const source=stripTypeScriptTypes(fs.readFileSync('supabase/functions/'+name+'/index.ts','utf8').replace(/^import .*?;\n/,''));
 const context={Request,Response,TextEncoder,TextDecoder,Uint8Array,Uint32Array,crypto,AbortSignal,btoa,atob,console,Date,
 Deno:{env:{get:k=>({RESEND_API_KEY:'test-key',OLFX_EMAIL_PIN_SECRET:'test-secret',OLFX_EMAIL_WORKER_SECRET:'worker-secret',SUPABASE_SERVICE_ROLE_KEY:'service-secret',...env})[k]},serve:fn=>handler=fn},
 rpc,sendEmail,recipientEligible:async()=>true,digest:async v=>'digest:'+v,pinHash:async(e,i,p)=>'hmac:'+p,makePIN:()=> '012345',template:(k,d)=>({subject:k,...d})};
 vm.createContext(context);vm.runInContext(source.replace('export async function processJob','async function processJob'),context);
 return body=>handler(new Request('https://fn.invalid',{method:'POST',headers:{'content-type':'application/json',...(body.auth?{authorization:body.auth}:{})},body:JSON.stringify(body)}));
}
test('PIN readiness requires both rollout flags and backend secrets',async()=>{
 const disabled=edge('olfx-email-pin',{env:{RESEND_API_KEY:''}});
 assert.equal((await (await disabled({action:'status'})).json()).enabled,false);
 assert.equal((await disabled({action:'send',email:'trader@example.test'})).status,503);
});
test('PIN send enforces reservation before provider and returns no secret',async()=>{
 const calls=[];const handler=edge('olfx-email-pin',{rpc:async(n,a)=>{calls.push(n);return n==='olfx_email_config'?{enabled:true,pin_enabled:true}:{ok:true};},sendEmail:async(to,msg)=>{calls.push('provider');assert.equal(msg.pin,'012345');}});
 const response=await handler({action:'send',email:'Trader@example.test'}),data=await response.json();
 assert.equal(response.status,200);assert.equal(data.expires_in,300);assert.equal(data.resend_after,60);assert.ok(data.challenge_id);assert.equal(data.pin,undefined);
 assert.deepEqual(calls,['olfx_email_config','olfx_pin_start','provider']);
});
test('PIN quota rejection never calls provider',async()=>{
 let sent=false;const handler=edge('olfx-email-pin',{rpc:async n=>n==='olfx_email_config'?{enabled:true,pin_enabled:true}:{quota:true},sendEmail:async()=>{sent=true;}});
 assert.equal((await handler({action:'send',email:'trader@example.test'})).status,429);assert.equal(sent,false);
});
test('PIN verification returns proof only after server validation',async()=>{
 const bad=edge('olfx-email-pin',{rpc:async n=>n==='olfx_email_config'?{enabled:true,pin_enabled:true}:{ok:false}});
 assert.equal((await bad({action:'verify',email:'trader@example.test',challenge_id:crypto.randomUUID(),pin:'123456'})).status,400);
 const good=edge('olfx-email-pin',{rpc:async n=>n==='olfx_email_config'?{enabled:true,pin_enabled:true}:{ok:true}});
 const result=await (await good({action:'verify',email:'trader@example.test',challenge_id:crypto.randomUUID(),pin:'123456'})).json();assert.equal(result.proof.length,72);
});
test('worker rejects all calls without the dedicated secret before database access',async()=>{
 let called=false;const handler=edge('olfx-email-worker',{rpc:async()=>{called=true;}});
 assert.equal((await handler({})).status,401);assert.equal((await handler({auth:'Bearer wrong'})).status,401);assert.equal(called,false);
});
test('worker retries transient errors without leaking recipients or codes',async()=>{
 const calls=[];const handler=edge('olfx-email-worker',{rpc:async(n,a)=>{calls.push({n,a});return n==='olfx_email_recipient_current'?true:n==='olfx_email_claim'?{id:'job',lease_token:'lease',kind:'welcome',recipient:'private@example.test',full_name:'Trader',payload:{}}:null;},sendEmail:async()=>{throw Object.assign(Error('sensitive response'),{status:429,providerCode:'rate_limit_exceeded'});}});
 assert.equal((await handler({auth:'Bearer worker-secret'})).status,200);
 const finish=calls.find(c=>c.n==='olfx_email_finish');assert.equal(finish.a.p_review,false);assert.equal(finish.a.p_error,'rate_limit_exceeded');
});
test('templates escape names, contain logo, text version and correct PIN lifetime',async()=>{
 const {template,makePIN}=await shared();
 for(const kind of ['pin','welcome','payment_license','expiry','recovery']){
  const result=template(kind,{name:'<img src=x onerror=alert(1)>',pin:'000001',code:'OLFX-30D-AAAAA-BBBBB-CCCCC-DDDDD',days:30,due:'2027-01-01'});
  assert.ok(result.html.includes('OLON Society Academy'));
  assert.ok(!/institutional/i.test(result.html));assert.ok(result.html.includes('/assets/logo.png'));assert.ok(result.text.length>20);assert.ok(!result.html.includes('<img src=x'));
 }
 assert.match(template('pin',{pin:'000001'}).html,/5 minutos/);
 for(let i=0;i<100;i++)assert.match(makePIN(),/^\d{6}$/);
 assert.match(template('recovery').html,/href="{{ .ConfirmationURL }}"/);
});
