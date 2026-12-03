import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {JSDOM} from 'jsdom';
const member='10000000-0000-0000-0000-000000000001',other='10000000-0000-0000-0000-000000000002',admin='10000000-0000-0000-0000-000000000003';
const migration=fs.readFileSync('supabase/migrations/20261203064448_copy_trade_membership_permission.sql','utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('membership defaults, administrator-only grants, private reads and revocation pause are enforced by Postgres',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
   create schema auth;create schema private;
   create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
   create function private.is_olon_admin() returns boolean language sql as $$select auth.uid()='${admin}'::uuid$$;
   grant usage on schema auth,private to authenticated;
   grant execute on function auth.uid(),private.is_olon_admin() to authenticated;
   create table public.profiles(id uuid primary key,email text,status text,role text);
   create table public.olon_own_agents(id uuid primary key);
   alter table profiles enable row level security;
   grant select on profiles to authenticated;
   create policy profile_read on profiles for select to authenticated using(id=auth.uid() or private.is_olon_admin());
   create policy profile_admin_update on profiles for update to authenticated using(private.is_olon_admin() and role='student') with check(private.is_olon_admin() and role='student');
   insert into profiles values('${member}','nolotraderfx@gmail.com','active','student'),('${other}','other@example.com','active','student'),('${admin}','admin@example.com','active','admin');`);
  await db.exec(fs.readFileSync('supabase/migrations/20261119172041_olfx_copy_trade_private_pilot.sql','utf8'));
  await db.exec(migration);
  await db.exec(fs.readFileSync('supabase/migrations/20261203065605_managed_copy_vps_service.sql','utf8'));
  await db.query('insert into olon_own_agents(id) values($1)',[admin]);
  await db.query("insert into olfx_copy_agents(agent_id,version) values($1,'managed-1')",[admin]);
  assert.deepEqual((await db.query('select id,copy_trade_enabled from profiles order by id')).rows.map(r=>r.copy_trade_enabled),[true,false,false]);
  await db.query('insert into olfx_copy_groups(owner_id,settings,paused) values($1,$2,false)',[member,{}]);
  await db.exec(`set role authenticated;select set_config('request.jwt.claim.sub','${other}',false);`);
  assert.equal((await db.query('update profiles set copy_trade_enabled=true where id=$1 returning id',[other])).rows.length,0);
  assert.equal((await db.query('select * from olfx_copy_groups')).rows.length,0);
  assert.equal((await db.query('select * from olfx_copy_agents')).rows.length,0);
  await db.exec(`select set_config('request.jwt.claim.sub','${member}',false);`);
  assert.equal((await db.query('select * from olfx_copy_groups')).rows.length,1);
  assert.equal((await db.query('select * from olfx_copy_agents')).rows.length,1);
  await db.exec(`select set_config('request.jwt.claim.sub','${admin}',false);`);
  assert.equal((await db.query('update profiles set copy_trade_enabled=false where id=$1 returning id',[member])).rows.length,1);
  await db.exec(`select set_config('request.jwt.claim.sub','${member}',false);`);
  assert.equal((await db.query('select * from olfx_copy_groups')).rows.length,0);
  await db.exec('reset role');
  const group=(await db.query('select paused,revision from olfx_copy_groups')).rows[0];
  assert.equal(group.paused,true);assert.equal(Number(group.revision),2);
  await db.exec(`set role authenticated;select set_config('request.jwt.claim.sub','${admin}',false);`);
  await db.query('update profiles set copy_trade_enabled=true where id=$1',[member]);
  await db.exec(`select set_config('request.jwt.claim.sub','${member}',false);`);
  assert.equal((await db.query('select paused from olfx_copy_groups')).rows[0].paused,true);
 }finally{await db.close();}
});

test('inactive membership shows activation screen and a live server revocation immediately hides the engine',async()=>{
 const html=fs.readFileSync('copy-trade.html','utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
 for(const enabled of [false,true]){
  const dom=new JSDOM(html,{url:'https://portal.test/copy-trade.html',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window,d=w.document;
  try{
   w.supabase={createClient:()=>({auth:{getUser:async()=>({data:{user:{id:member,email:'member@example.com'}}}),onAuthStateChange:()=>{}},from(table){const result={data:table==='profiles'?{id:member,status:'active',full_name:'Member',copy_trade_enabled:enabled}:{enabled:false}};const q={select:()=>q,eq:()=>q,maybeSingle:async()=>result,single:async()=>result};return q;}})};
   w.eval(fs.readFileSync('copy-trade-session.js','utf8'));await tick();
   assert.equal(d.getElementById('copyTradePage').classList.contains('hidden'),!enabled);
   if(enabled)w.dispatchEvent(new w.Event('olfx-copy-access-revoked'));
   assert.equal(d.getElementById('copyTradePage').classList.contains('hidden'),true);
   assert.equal(d.getElementById('ctAuthTitle').textContent,'Activa tu membresía');
   assert.equal(d.getElementById('ctAuthGate').hidden,false);
   assert.equal(d.getElementById('ctAuthRetry').textContent,'Actualizar acceso');
  }finally{w.close();}
 }
});
