const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {stripTypeScriptTypes}=require('node:module');
const source=stripTypeScriptTypes(fs.readFileSync('supabase/functions/registration-gateway/index.ts','utf8').replace(/^import "jsr:[^"]*";\s*/,''));
function fixture({enabled=true,admin=false,valid=true}={}){
 let handler;const calls=[];
 const response=data=>Response.json(data);
 vm.runInNewContext(source,{console,Request,Response,TextEncoder,Uint8Array,crypto:require('node:crypto').webcrypto,
 Deno:{env:{get:k=>({SUPABASE_URL:'https://db.invalid',SUPABASE_SERVICE_ROLE_KEY:'service',SUPABASE_ANON_KEY:'anon'})[k]},serve:fn=>handler=fn},
 fetch:async(url,opts={})=>{
  const body=opts.body?JSON.parse(opts.body):null;calls.push({url,body,method:opts.method});
  if(url.endsWith('/rpc/olfx_email_config'))return response({enabled,pin_enabled:enabled});
  if(url.endsWith('/auth/v1/user'))return response({id:'10000000-0000-0000-0000-000000000001'});
  if(url.includes('/profiles?id='))return response([{role:admin?'admin':'student',status:'active'}]);
  if(url.endsWith('/rpc/olfx_submit_verified_request'))return response({ok:valid});
  return response([]);
 }});
 return {calls,request:(proof='',auth=false)=>handler(new Request('https://fn.invalid',{method:'POST',headers:{'content-type':'application/json',...(auth?{authorization:'Bearer session'}:{})},body:JSON.stringify({action:'apply',name:'Test Trader',email:'trader@example.test',email_proof:proof})}))};
}
test('enabled registration requires server-verified proof; forged flags cannot bypass it',async()=>{
 const f=fixture();assert.equal((await f.request()).status,400);assert.equal(f.calls.some(c=>c.method==='POST'&&c.url.endsWith('/access_requests')),false);
 const forged=fixture({valid:false});assert.equal((await forged.request('x'.repeat(72))).status,400);
 const valid=fixture();assert.equal((await valid.request('x'.repeat(72))).status,200);
 const call=valid.calls.find(c=>c.url.endsWith('/rpc/olfx_submit_verified_request'));assert.match(call.body.p_proof_hash,/^[a-f0-9]{64}$/);assert.equal(call.body.p_email,'trader@example.test');
});
test('disabled rollout keeps legacy requests and authenticated admin onboarding working',async()=>{
 for(const config of [{enabled:false},{enabled:true,admin:true}]){
  const f=fixture(config);assert.equal((await f.request('',config.admin)).status,200);assert.ok(f.calls.find(c=>c.url.endsWith('/access_requests')&&c.method==='POST'));
 }
 const student=fixture({admin:false});assert.equal((await student.request('',true)).status,400);
});
