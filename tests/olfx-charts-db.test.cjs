const {test,before,after}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const {PGlite}=require('@electric-sql/pglite');
const db=new PGlite(),admin='20000000-0000-0000-0000-000000000001',member='20000000-0000-0000-0000-000000000002',blocked='20000000-0000-0000-0000-000000000003';
before(async()=>{await db.exec(`create role anon;create role authenticated;create schema auth;create schema private;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create table auth.users(id uuid primary key);insert into auth.users values('${admin}'),('${member}'),('${blocked}');
create table profiles(id uuid,role text,status text,market_data_enabled boolean);insert into profiles values('${admin}','admin','active',false),('${member}','student','active',true),('${blocked}','student','active',false);
create function private.is_olon_admin() returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and role='admin' and status='active')$$;
grant usage on schema auth,private,public to authenticated,anon;grant select on profiles to authenticated;`);
await db.exec(fs.readFileSync('supabase/migrations/20261205034443_olfx_charts_market_data.sql','utf8').replace(/alter publication[^;]+;/g,''));});
after(()=>db.close());
async function as(id,fn){await db.exec('begin');try{await db.exec(`set local role authenticated;set local request.jwt.claim.sub='${id}';`);return await fn();}finally{await db.exec('rollback');}}
const insert=()=>db.query(`insert into olfx_market_snapshots(symbol,source,observed_at,distribution_confirmed,levels) values('GC','test',now(),true,'[{"label":"GEX Flip","price":3710,"color":"#123abc"}]') returning *`);
test('only active admin publishes; timestamps and identity are server-owned; updates immutable',async()=>{
 await as(admin,async()=>{const r=(await insert()).rows[0];assert.equal(r.created_by,admin);assert.ok(r.created_at);await assert.rejects(db.query('update olfx_market_snapshots set source=\'changed\''),/permission denied/);});
 for(const id of [member,blocked])await as(id,async()=>assert.rejects(insert(),/row-level security/));
 await as(admin,async()=>assert.rejects(db.query(`insert into olfx_market_snapshots(symbol,source,observed_at,distribution_confirmed,levels,created_by) values('GC','test',now(),true,'[]','${member}')`),/permission denied/));
});
test('revoked students cannot read snapshots or feed settings; members can read but never configure',async()=>{
 await as(blocked,async()=>assert.equal((await db.query('select * from olfx_chart_settings')).rows.length,0));
 await as(member,async()=>{assert.equal((await db.query('select * from olfx_chart_settings')).rows.length,1);assert.equal((await db.query("update olfx_chart_settings set provider='fake' returning *")).rows.length,0);});
 await db.exec("set role anon");try{await assert.rejects(db.query('select * from olfx_market_snapshots'),/permission denied/);}finally{await db.exec('reset role');}
});
test('database rejects malformed payload and unverifiable WSS configurations',async()=>{
 await as(admin,async()=>assert.rejects(db.query(`insert into olfx_market_snapshots(symbol,source,observed_at,distribution_confirmed,levels) values('GC','test',now(),true,'[{"label":"Flip","price":-1,"color":"red"}]')`),/Invalid level/));
 await as(admin,async()=>assert.rejects(db.query("update olfx_chart_settings set ws_url='ws://unsafe'"),/check constraint/));
 await as(admin,async()=>assert.rejects(db.query("update olfx_chart_settings set distribution_verified=true"),/check constraint/));
});
