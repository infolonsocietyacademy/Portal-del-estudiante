const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const code=fs.readFileSync('supabase/functions/olfx-top-lots-portal/index.ts','utf8');
const OR='https://xanhhfashgkyrvphprts.supabase.co',VA='https://ucmfiqvppsemplfarqme.supabase.co';
const u='11111111-1111-4111-8111-111111111111';
const jwt=iss=>'Bearer abc.'+Buffer.from(JSON.stringify({iss})).toString('base64url')+'.xyz';
function harness({role='student',deny=false}={}){
 let handle;const calls=[];
 const ctx={Deno:{env:{get:()=> 'server-secret'},serve:fn=>handle=fn},Request,Response,AbortSignal,atob,
 async fetch(url,options){calls.push({url,options});
 if(url.includes('olfx_verify_top_lots_portal_session'))return Response.json(deny?{}:{id:u,email:'member@example.test',role},{status:deny?403:200});
 return Response.json({region:'Virginia',admin:role==='admin',periods:{all:{total:31.12}}});}};
 vm.runInNewContext(code,ctx);
 return {calls,run:(auth,body={})=>handle(new Request(VA+'/functions/v1/olfx-top-lots-portal',{method:'POST',headers:{Authorization:auth},body:JSON.stringify(body)}))};
}
test('existing authenticated admin and student session returns Virginia data only',async()=>{
 for(const role of ['admin','student']){
 const h=harness({role});const r=await h.run(jwt(OR+'/auth/v1'),{p_viewer:'forged',p_role:'admin'});assert.equal(r.status,200);assert.equal((await r.json()).admin,role==='admin');assert.equal(h.calls.length,2);
 assert.match(h.calls[0].url,/olfx_verify_top_lots_portal_session$/);assert.match(h.calls[1].url,/olfx_top_lots_verified_portal$/);assert.deepEqual(JSON.parse(h.calls[1].options.body),{p_viewer:u,p_email:'member@example.test',p_role:role});}
});
test('rejected or missing session never obtains service-role data',async()=>{
 const h=harness({deny:true});assert.equal((await h.run(jwt(OR+'/auth/v1'))).status,403);assert.equal(h.calls.length,1);
 const h2=harness();assert.equal((await h2.run('')).status,403);assert.equal((await h2.run(jwt('https://untrusted.example/auth/v1'))).status,403);assert.equal(h2.calls.length,0);
});
test('native Virginia primary login is verified directly with no additional session',async()=>{
 const h=harness();assert.equal((await h.run(jwt(VA+'/auth/v1'))).status,200);assert.equal(h.calls.length,1);assert.match(h.calls[0].url,/olfx_top_lots_bundle$/);assert.equal(h.calls[0].options.headers.Authorization,jwt(VA+'/auth/v1'));
});
