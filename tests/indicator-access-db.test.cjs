const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {PGlite}=require('@electric-sql/pglite');
const db=new PGlite();
const id=n=>'20000000-0000-0000-0000-'+String(n).padStart(12,'0');
const admin=id(1),student=id(2),other=id(3);
before(async()=>{
 await db.exec(`create role anon;create role authenticated;create role service_role;
 create schema auth;create schema private;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table profiles(id uuid primary key,role text,status text);
 insert into profiles values('${admin}','admin','active'),('${student}','student','active'),('${other}','student','active');
 create function private.is_olon_admin() returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and role='admin' and status='active')$$;
 grant usage on schema public,auth,private to authenticated,anon;
 grant select on profiles to authenticated;`);
 await db.exec(fs.readFileSync('supabase/indicator-access.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/indicator-access-calendar.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/indicator-access-resync.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/indicator-access-revocation.sql','utf8'));
});
after(()=>db.close());
async function as(user,fn){await db.exec('begin');try{await db.exec(`set local role authenticated;set local request.jwt.claim.sub='${user}';`);await fn();}finally{await db.exec('rollback');}}
async function seed(){return (await db.query('insert into olon_indicator_requests(user_id,tradingview_username) values($1,$2) returning id',[student,'Nolo_PR10'])).rows[0].id;}
test('students can submit and read their own request, never approve or set durations',async()=>{
 await as(student,async()=>{
   await db.query('insert into olon_indicator_requests(user_id,tradingview_username) values($1,$2)',[student,'Nolo_PR10']);
   assert.equal((await db.query('select * from olon_indicator_requests')).rows.length,1);
   assert.equal((await db.query("update olon_indicator_requests set status='approved',days=30 returning id")).rows.length,0);
 });
 await as(student,async()=>{await assert.rejects(db.query("insert into olon_indicator_requests(user_id,tradingview_username,days) values($1,'Nolo_PR10',30)",[student]),/permission denied/);});
 await as(student,async()=>{await assert.rejects(db.query("insert into olon_indicator_requests(user_id,tradingview_username) values($1,'Nolo_PR10')",[other]),/row-level security/);});
});
test('other students cannot read requests; one pending request is enforced',async()=>{
 const request=await seed();
 try {
  await as(other,async()=>assert.equal((await db.query('select * from olon_indicator_requests')).rows.length,0));
  await as(student,async()=>{await assert.rejects(db.query("insert into olon_indicator_requests(user_id,tradingview_username) values($1,'Nolo_PR10')",[student]),/unique/);});
 }finally{await db.query('delete from olon_indicator_requests where id=$1',[request]);}
});
test('approval waits for TradingView confirmation and activation uses server time and selected days',async()=>{
 const request=await seed();
 try{await as(admin,async()=>{
  let r=(await db.query("update olon_indicator_requests set status='approved',days=14 where id=$1 returning *",[request])).rows[0];
  assert.equal(r.expires_at,null);assert.equal(r.reviewed_by,admin);
  r=(await db.query("update olon_indicator_requests set status='active' where id=$1 returning *,extract(epoch from(expires_at-activated_at))/86400 as duration",[request])).rows[0];
  assert.equal(Number(r.duration),14);assert.ok(r.activated_at);
  assert.equal((await db.query("update olon_indicator_requests set status='revoked' where id=$1 returning status",[request])).rows[0].status,'revoked');
 });}finally{await db.query('delete from olon_indicator_requests where id=$1',[request]);}
});
test('admin cannot skip approval, use invalid days or supply activation dates',async()=>{
 const request=await seed();
 try{
  await as(admin,async()=>{await assert.rejects(db.query("update olon_indicator_requests set status='active',days=7 where id=$1",[request]),/solicitud cambió/);});
  await as(admin,async()=>{await assert.rejects(db.query("update olon_indicator_requests set status='approved',days=0 where id=$1",[request]),/check constraint/);});
  await as(admin,async()=>{await assert.rejects(db.query("update olon_indicator_requests set expires_at=now() where id=$1",[request]),/permission denied/);});
 }finally{await db.query('delete from olon_indicator_requests where id=$1',[request]);}
});

test('calendar approvals expire at the next midnight in Puerto Rico and activation preserves that exact expiry',async()=>{
 const request=await seed();
 try{await as(admin,async()=>{
  const selected=(await db.query("select ((now() at time zone 'America/Puerto_Rico')::date+14)::text as day")).rows[0].day;
  const approved=(await db.query("update olon_indicator_requests set status='approved',expires_on=$2::date where id=$1 returning *,expires_at at time zone 'America/Puerto_Rico' as local_end",[request,selected])).rows[0];
  assert.ok(approved.expires_at);assert.equal(approved.reviewed_by,admin);
  assert.equal((await db.query("select (expires_at at time zone 'America/Puerto_Rico')::date=expires_on+1 and (expires_at at time zone 'America/Puerto_Rico')::time='00:00:00'::time as correct from olon_indicator_requests where id=$1",[request])).rows[0].correct,true);
  const active=(await db.query("update olon_indicator_requests set status='active' where id=$1 returning *",[request])).rows[0];
  assert.deepEqual(active.expires_at,approved.expires_at);assert.ok(active.activated_at);
 });}finally{await db.query('delete from olon_indicator_requests where id=$1',[request]);}
});
test('the current day is allowed, past dates are rejected, and existing approvals can choose a fixed date',async()=>{
 const request=await seed();
 try{
  await as(admin,async()=>{await assert.rejects(db.query("update olon_indicator_requests set status='approved',expires_on=(now() at time zone 'America/Puerto_Rico')::date-1 where id=$1",[request]),/Selecciona una fecha/);});
  await as(admin,async()=>{
   await db.query("update olon_indicator_requests set status='approved',days=7 where id=$1",[request]);
   const r=(await db.query("update olon_indicator_requests set expires_on=(now() at time zone 'America/Puerto_Rico')::date where id=$1 returning expires_at>now() as still_valid",[request])).rows[0];
   assert.equal(r.still_valid,true);
  });
  await as(student,async()=>assert.equal((await db.query("update olon_indicator_requests set status='approved',expires_on=current_date+30 where id=$1 returning id",[request])).rows.length,0));
  await as(student,async()=>{await assert.rejects(db.query("insert into olon_indicator_requests(user_id,tradingview_username,expires_on) values($1,'Nolo_PR10',current_date+7)",[student]),/permission denied/);});
 }finally{await db.query('delete from olon_indicator_requests where id=$1',[request]);}
});
test('a delayed activation cannot revive a calendar approval that has already expired',async()=>{
 const request=(await db.query("insert into olon_indicator_requests(user_id,tradingview_username,status,days,expires_on,expires_at) values($1,'Nolo_PR10','approved',7,current_date-2,now()-interval '1 day') returning id",[student])).rows[0].id;
 try{await as(admin,async()=>{await assert.rejects(db.query("update olon_indicator_requests set status='active' where id=$1",[request]),/ya venció/);});}
 finally{await db.query('delete from olon_indicator_requests where id=$1',[request]);}
});

test('editing an active permission returns it to awaiting sync and preserves the selected date upon reconfirmation',async()=>{
 const request=await seed();
 try{await as(admin,async()=>{
  await db.query("update olon_indicator_requests set status='approved',expires_on=(now() at time zone 'America/Puerto_Rico')::date+7 where id=$1",[request]);
  await db.query("update olon_indicator_requests set status='active' where id=$1",[request]);
  const pending=(await db.query("update olon_indicator_requests set status='approved',expires_on=(now() at time zone 'America/Puerto_Rico')::date+14 where id=$1 returning *",[request])).rows[0];
  assert.equal(pending.status,'approved');
  const confirmed=(await db.query("update olon_indicator_requests set status='active' where id=$1 returning *",[request])).rows[0];
  assert.equal(confirmed.status,'active');assert.deepEqual(confirmed.expires_at,pending.expires_at);
  const retry=(await db.query("update olon_indicator_requests set status='approved' where id=$1 returning *",[request])).rows[0];
  assert.equal(retry.status,'approved');assert.deepEqual(retry.expires_at,confirmed.expires_at);
 });}finally{await db.query('delete from olon_indicator_requests where id=$1',[request]);}
});

test('verified revocation updates all exact-username grants, retains history and profiles, and is idempotent',async()=>{
 const ids=[];
 try{
  for(const name of ['Nolo_PR10','nolo_pr10','NoloXPR10'])ids.push((await db.query("insert into olon_indicator_requests(user_id,tradingview_username,status,days,reviewed_at) values($1,$2,'approved',7,'2026-12-01T00:00:00Z') returning id",[student,name])).rows[0].id);
  await as(admin,async()=>{
   const r=await db.query("select * from olon_finalize_indicator_revocation($1,'2026-12-01T00:00:00Z')",[ids[0]]);assert.equal(r.rows.length,2);
   const rows=(await db.query('select id,status from olon_indicator_requests')).rows;
   assert.equal(rows.find(r=>r.id===ids[0]).status,'revoked');assert.equal(rows.find(r=>r.id===ids[1]).status,'revoked');assert.equal(rows.find(r=>r.id===ids[2]).status,'approved');
   assert.equal((await db.query('select count(*) as count from profiles')).rows[0].count,3);
   assert.equal((await db.query("select * from olon_finalize_indicator_revocation($1,null)",[ids[0]])).rows.length,1);
  });
 }finally{await db.query('delete from olon_indicator_requests where id=any($1::uuid[])',[ids]);}
});
test('revocation rejects student sessions and stale review versions without changing access',async()=>{
 const request=(await db.query("insert into olon_indicator_requests(user_id,tradingview_username,status,days,reviewed_at) values($1,'Nolo_PR10','approved',7,'2026-12-01T00:00:00Z') returning id",[student])).rows[0].id;
 try{
  await as(student,async()=>assert.rejects(db.query('select * from olon_finalize_indicator_revocation($1,null)',[request]),/exclusivo/));
  await as(admin,async()=>assert.rejects(db.query('select * from olon_finalize_indicator_revocation($1,null)',[request]),/cambió durante/));
  assert.equal((await db.query('select status from olon_indicator_requests where id=$1',[request])).rows[0].status,'approved');
 }finally{await db.query('delete from olon_indicator_requests where id=$1',[request]);}
});
