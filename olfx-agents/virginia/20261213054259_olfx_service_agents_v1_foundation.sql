-- Virginia only: project ucmfiqvppsemplfarqme. Already applied; do not replay automatically.

create table private.olfx_service_agent_status (
  agent text primary key check(agent in ('data_engine','operations')),
  last_success_at timestamptz not null,
  duration_ms numeric not null check(duration_ms >= 0),
  metrics jsonb not null
);
alter table private.olfx_service_agent_status enable row level security;
revoke all on private.olfx_service_agent_status from public, anon, authenticated, service_role;

create function private.olfx_data_engine_tick()
returns jsonb language plpgsql security invoker set search_path to '' as $$
declare started timestamptz:=clock_timestamp(); r record; processed integer:=0; info jsonb;
begin
 if not pg_try_advisory_xact_lock(hashtextextended('olfx-service-data-engine',0)) then
  return jsonb_build_object('busy',true);
 end if;
 for r in
  select a.id,a.student_id,a.provider_account_id,a.vault_account_id,a.broker_server,
   coalesce(g.generation,0) as generation,b.pr_start,b.broker_start
  from public.olon_own_accounts a
  join public.profiles p on p.id=a.student_id and p.role='student' and p.status='active'
  left join private.olfx_history_generation g on g.student_id=a.student_id
  cross join lateral (
   select date_trunc('day',now() at time zone 'America/Puerto_Rico') at time zone 'America/Puerto_Rico' as pr_start,
    case when a.broker_server ~* '^Axi-' then
     (date_trunc('day',(now() at time zone 'America/New_York')+interval '7 hours')-interval '7 hours') at time zone 'America/New_York'
    else date_trunc('day',now() at time zone 'America/Puerto_Rico') at time zone 'America/Puerto_Rico' end as broker_start
  ) b
  where a.admin_deleted_at is null and a.status in ('active','waiting','error') and a.last_sync_at is not null
   and not exists (
    select 1 from private.olfx_command_daily_cache c
    where c.account_id=a.id and c.student_id=a.student_id
      and c.identity_key=jsonb_build_array(a.provider_account_id,a.vault_account_id,a.broker_server,'daily-v1')
      and c.generation=coalesce(g.generation,0)
      and c.pr_start=b.pr_start and c.broker_start=b.broker_start and c.expires_at>now()
   )
  order by a.id limit 10
 loop
  if clock_timestamp()-started>interval '2 seconds' then exit; end if;
  perform private.olfx_command_daily_cached(r.id,r.student_id,r.provider_account_id,r.vault_account_id,r.broker_server,r.generation,r.pr_start,r.broker_start);
  processed:=processed+1;
 end loop;
 info:=jsonb_build_object('cache_refresh_attempts',processed,'batch_limit',10,'region','Virginia');
 insert into private.olfx_service_agent_status(agent,last_success_at,duration_ms,metrics)
 values('data_engine',clock_timestamp(),round((extract(epoch from clock_timestamp()-started)*1000)::numeric,2),info)
 on conflict(agent) do update set last_success_at=excluded.last_success_at,duration_ms=excluded.duration_ms,metrics=excluded.metrics;
 return info;
end $$;
revoke all on function private.olfx_data_engine_tick() from public, anon, authenticated, service_role;

create function private.olfx_operations_tick()
returns jsonb language plpgsql security invoker set search_path to '' as $$
declare started timestamptz:=clock_timestamp(); info jsonb;
begin
 if not pg_try_advisory_xact_lock(hashtextextended('olfx-service-operations',0)) then
  return jsonb_build_object('busy',true);
 end if;
 select jsonb_build_object(
  'region','Virginia','mode','monitor_only',
  'paired_mt5_agents',(select count(*) from public.olon_own_agents where status='paired'),
  'fresh_mt5_heartbeats',(select count(*) from public.olon_own_agents where status='paired' and last_seen_at>now()-interval '40 seconds'),
  'waiting_accounts',(select count(*) from public.olon_own_accounts where admin_deleted_at is null and status='waiting'),
  'error_accounts',(select count(*) from public.olon_own_accounts where admin_deleted_at is null and status='error'),
  'licenses_schema_ready',to_regclass('public.olon_license_terms') is not null,
  'push_schema_ready',to_regclass('private.olon_push_devices') is not null,
  'data_engine_fresh',exists(select 1 from private.olfx_service_agent_status where agent='data_engine' and last_success_at>now()-interval '3 minutes')
 ) into info;
 insert into private.olfx_service_agent_status(agent,last_success_at,duration_ms,metrics)
 values('operations',clock_timestamp(),round((extract(epoch from clock_timestamp()-started)*1000)::numeric,2),info)
 on conflict(agent) do update set last_success_at=excluded.last_success_at,duration_ms=excluded.duration_ms,metrics=excluded.metrics;
 return info;
end $$;
revoke all on function private.olfx_operations_tick() from public, anon, authenticated, service_role;
