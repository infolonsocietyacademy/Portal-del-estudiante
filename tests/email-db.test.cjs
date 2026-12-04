const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {PGlite}=require('@electric-sql/pglite');
const db=new PGlite();
const migration=fs.readFileSync('supabase/migrations/20261204070356_olfx_transactional_email.sql','utf8');
const user='10000000-0000-0000-0000-000000000001',receipt='10000000-0000-0000-0000-000000000002';
const id=()=>crypto.randomUUID();
const q=async(sql,args=[])=> (await db.query(sql,args)).rows;
const rpc=async(name,args=[],placeholders=args.map((_,i)=>'$'+(i+1)).join(','))=>(await q('select public.'+name+'('+placeholders+') result',args))[0].result;
before(async()=>{
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema private;create schema cron;
 create function cron.schedule(text,text,text) returns bigint language sql as 'select 1::bigint';
 create table profiles(id uuid primary key,email text,full_name text,role text,status text,next_payment_date date);
 create table olon_vip_receipts(id uuid primary key,student_id uuid,status text,next_payment_date date,reviewed_at timestamptz);
 create table olon_licenses(id uuid primary key default gen_random_uuid(),code_hash text unique,code_hint text,duration_days int,status text default 'available',issued_to uuid,code_ciphertext text,code_nonce text);
 create table olon_license_terms(student_id uuid primary key,expires_at timestamptz,last_license_id uuid);
 create table olon_license_audit(license_id uuid,event_type text,student_id uuid);
 create table access_requests(id uuid primary key default gen_random_uuid(),email text,full_name text,ip_hash text,status text default 'pending');
 insert into profiles values('${user}','student@example.test','Trader','student','active',null);
 insert into olon_vip_receipts values('${receipt}','${user}','pending',(now() at time zone 'America/Puerto_Rico')::date+30,now());`);
 await db.exec(migration);
});
after(()=>db.close());
async function fixture(fn){await db.exec('begin');try{await fn();}finally{await db.exec('rollback');}}
async function enable(){await db.exec('update private.olfx_email_settings set enabled=true,pin_enabled=true');}
async function start(email='new@example.test',ip='ip'){const challenge=id();return {id:challenge,result:await rpc('olfx_pin_start',[email,challenge,'hash',ip])};}
test('rollout disabled leaves current accounts and approvals unchanged',()=>fixture(async()=>{
 await db.exec(`update profiles set status='pending';update profiles set status='active';update olon_vip_receipts set status='confirmed';`);
 assert.equal((await q('select count(*) n from private.olfx_email_outbox'))[0].n,0);
 assert.equal((await rpc('olfx_email_config')).enabled,false);
 assert.equal((await start()).result.disabled,true);
}));
test('PIN expiry, resend cooldown, one-use proof and atomic submission',()=>fixture(async()=>{
 await enable();const challenge=await start();assert.equal(challenge.result.expires_in,300);
 assert.equal((await start()).result.retry_after,60);
 assert.equal((await rpc('olfx_pin_verify',['new@example.test',challenge.id,'bad','proof'])).ok,false);
 assert.equal((await rpc('olfx_pin_verify',['new@example.test',challenge.id,'hash','proof'])).ok,true);
 assert.equal((await rpc('olfx_pin_verify',['new@example.test',challenge.id,'hash','other'])).ok,false);
 assert.equal((await rpc('olfx_submit_verified_request',['wrong@example.test','Name','ip','proof'])).ok,false);
 assert.equal((await rpc('olfx_submit_verified_request',['new@example.test','Name','ip','proof'])).ok,true);
 assert.equal((await rpc('olfx_submit_verified_request',['new@example.test','Name','ip','proof'])).ok,false);
 assert.equal((await q('select count(*) n from access_requests'))[0].n,1);
}));
test('PIN locks after five failed attempts and rejects expired codes',()=>fixture(async()=>{
 await enable();const challenge=await start();
 for(let n=0;n<5;n++)assert.equal((await rpc('olfx_pin_verify',['new@example.test',challenge.id,'bad','proof'])).ok,false);
 assert.equal((await rpc('olfx_pin_verify',['new@example.test',challenge.id,'hash','proof'])).ok,false);
 const other=await start('expired@example.test');await db.exec("update private.olfx_email_challenges set expires_at=now()-interval '1 second'");
 assert.equal((await rpc('olfx_pin_verify',['expired@example.test',other.id,'hash','proof'])).ok,false);
}));
test('reissue invalidates previous PIN and proof, IP flood is capped',()=>fixture(async()=>{
 await enable();const a=await start();await db.exec("update private.olfx_email_challenges set sent_at=now()-interval '61 seconds'");
 const b=await start();assert.equal(b.result.ok,true);assert.equal((await rpc('olfx_pin_verify',['new@example.test',a.id,'hash','proof'])).ok,false);
 for(let n=0;n<3;n++)await start('flood'+n+'@example.test');
 assert.equal((await start('blocked@example.test')).result.retry_after,900);
}));
test('API quota cannot exceed 100 daily reservations',()=>fixture(async()=>{
 await db.exec('insert into private.olfx_email_budget(id) select gen_random_uuid() from generate_series(1,100)');
 assert.equal(await rpc('olfx_email_reserve',[id()]),false);
}));
test('monthly quota remains enforced across multiple days',()=>fixture(async()=>{
 await db.exec("insert into private.olfx_email_budget(id,reserved_at) select gen_random_uuid(),date_trunc('month',now()) from generate_series(1,3000)");
 assert.equal(await rpc('olfx_email_reserve',[id()]),false);
}));
test('welcome and confirmed payments enqueue once; rejections do not issue',()=>fixture(async()=>{
 await enable();await db.exec("update profiles set status='pending';update profiles set status='active';update profiles set status='pending';update profiles set status='active';update olon_vip_receipts set status='rejected'");
 assert.equal((await q('select count(*) n from private.olfx_email_outbox'))[0].n,1);
 await db.exec("update olon_vip_receipts set status='confirmed';update olon_vip_receipts set status='confirmed'");
 assert.equal((await q('select count(*) n from private.olfx_email_outbox'))[0].n,2);
 assert.equal((await q('select count(*) n from olon_licenses'))[0].n,0);
}));
test('payment license issuance is atomic and idempotent, existing terms remain',()=>fixture(async()=>{
 await enable();await db.exec("update olon_vip_receipts set status='confirmed'");
 const job=await rpc('olfx_email_claim');assert.equal(job.kind,'payment_license');
 const args=[job.id,job.lease_token,'a'.repeat(64),'ABCDE','encrypted','nonce',30];
 const a=await rpc('olfx_issue_paid_license',args),b=await rpc('olfx_issue_paid_license',args);
 assert.equal(a.id,b.id);assert.equal(a.duration_days,30);assert.equal(a.status,'available');
 assert.equal((await q('select count(*) n from olon_licenses'))[0].n,1);
 assert.equal((await q('select count(*) n from olon_license_terms'))[0].n,0);
 assert.equal((await q('select count(*) n from olon_license_audit'))[0].n,1);
 assert.equal(await rpc('olfx_email_finish',[job.id,id(),'fake-id',null,false]),false);
 assert.equal(await rpc('olfx_email_finish',[job.id,job.lease_token,'resend-id',null,false]),true);
 assert.equal(await rpc('olfx_email_claim'),null);
}));
test('unconfirmed and mismatched payment jobs cannot create licenses',()=>fixture(async()=>{
 await enable();await db.exec("update olon_vip_receipts set status='confirmed'");const job=await rpc('olfx_email_claim');
 await db.exec("update olon_vip_receipts set status='rejected'");
 await assert.rejects(rpc('olfx_issue_paid_license',[job.id,job.lease_token,'a'.repeat(64),'ABCDE','x','y',30]));
}));
test('reminders deduplicate and renewal cancels outdated reminders',()=>fixture(async()=>{
 await enable();await db.exec("update profiles set next_payment_date=(now() at time zone 'America/Puerto_Rico')::date+3");
 assert.equal(await rpc('olfx_email_reminders'),1);assert.equal(await rpc('olfx_email_reminders'),0);
 const job=await rpc('olfx_email_claim');assert.equal(await rpc('olfx_email_reminder_current',[job.id,job.lease_token]),true);
 await db.exec("update profiles set next_payment_date=next_payment_date+30");
 assert.equal(await rpc('olfx_email_reminder_current',[job.id,job.lease_token]),false);
}));
test('crash recovery reuses job but cannot resend beyond provider idempotency window',()=>fixture(async()=>{
 await enable();await db.exec("update profiles set status='pending';update profiles set status='active'");const a=await rpc('olfx_email_claim');
 await db.exec("update private.olfx_email_outbox set lease_until=now()-interval '1 second'");
 const b=await rpc('olfx_email_claim');assert.equal(a.id,b.id);assert.notEqual(a.lease_token,b.lease_token);
 await db.exec("update private.olfx_email_outbox set first_attempt_at=now()-interval '24 hours',lease_until=now()-interval '1 second'");
 assert.equal(await rpc('olfx_email_claim'),null);
 assert.equal((await q('select status from private.olfx_email_outbox'))[0].status,'review');
}));
test('public roles cannot read private data or call email RPCs',()=>fixture(async()=>{
 const names=(await q("select p.oid::regprocedure::text signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'olfx_%'"));
 for(const role of ['anon','authenticated']){
  for(const fn of names)assert.equal((await q('select has_function_privilege($1,$2,\'execute\') allowed',[role,fn.signature]))[0].allowed,false,fn.signature);
  assert.equal((await q("select has_table_privilege($1,'private.olfx_email_challenges','select') allowed",[role]))[0].allowed,false);
 }
 const unprotected=await q("select relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='private' and c.relkind='r' and c.relname like 'olfx_email%' and not relrowsecurity");
 assert.equal(unprotected.length,0);
}));
