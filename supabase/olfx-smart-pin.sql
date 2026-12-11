-- OLFX Smart PIN. Review and test on a staging project before deploying.
-- This PIN is an app privacy lock, not a substitute for Supabase Auth.
begin;
create schema if not exists olfx_pin_private;
revoke all on schema olfx_pin_private from public, anon, authenticated;
grant usage on schema olfx_pin_private to authenticated;
create table if not exists olfx_pin_private.credentials (
  user_id uuid primary key references auth.users(id) on delete cascade,
  pin_hash text not null,
  failures integer not null default 0 check (failures >= 0),
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);
alter table olfx_pin_private.credentials enable row level security;
revoke all on olfx_pin_private.credentials from public, anon, authenticated;

create or replace function olfx_pin_private.perform_pin(p_action text, p_pin text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  claims jsonb := auth.jwt();
  c olfx_pin_private.credentials%rowtype;
  sid uuid;
  tries int;
  now_at timestamptz := clock_timestamp();
  deadline timestamptz;
begin
  if uid is null or coalesce(claims->>'session_id','') = '' then
    raise exception 'Authentication required' using errcode='42501';
  end if;
  sid := (claims->>'session_id')::uuid;
  if not exists(select 1 from auth.sessions s where s.id=sid and s.user_id=uid) then
    raise exception 'Invalid session' using errcode='42501';
  end if;
  if exists(select 1 from auth.mfa_factors f where f.user_id=uid and f.status='verified')
     and coalesce(claims->>'aal','') <> 'aal2' then
    raise exception 'Second factor required' using errcode='42501';
  end if;
  if p_action not in ('status','enroll','unlock','reset') or p_action is null then
    raise exception 'Invalid action';
  end if;
  -- Serialize even initial enrollment and prevent parallel attempts bypassing limits.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(uid::text, 24691));
  select * into c from olfx_pin_private.credentials where user_id=uid;
  if p_action='status' then
    return jsonb_build_object('configured',found,'locked_until',c.locked_until,'reauth_required',coalesce(c.failures,0)>=10);
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{6}$' then
    return jsonb_build_object('ok',false,'reason','invalid_format');
  end if;
  if p_action in ('enroll','reset') then
    if p_pin ~ '^([0-9])\1{5}$' or p_pin in ('123456','654321','012345','987654','123123','121212','112233') then
      return jsonb_build_object('ok',false,'reason','weak_pin');
    end if;
    if p_action='enroll' and c.user_id is not null then
      return jsonb_build_object('ok',false,'reason','already_configured');
    end if;
    if p_action='reset' then
      -- Recovery requires a freshly authenticated password session, not merely a refreshed JWT.
      if not exists(select 1 from auth.sessions s where s.id=sid and s.user_id=uid and s.created_at >= now_at - interval '2 minutes')
        or not exists(select 1 from jsonb_array_elements(coalesce(claims->'amr','[]'::jsonb)) a
          where a->>'method'='password' and (a->>'timestamp')::numeric between extract(epoch from now_at)-120 and extract(epoch from now_at)+5) then
        return jsonb_build_object('ok',false,'reason','reauth_required');
      end if;
      if c.user_id is null then return jsonb_build_object('ok',false,'reason','not_configured'); end if;
    end if;
    insert into olfx_pin_private.credentials(user_id,pin_hash,failures,locked_until,updated_at)
      values(uid,extensions.crypt(p_pin,extensions.gen_salt('bf',12)),0,null,now_at)
      on conflict(user_id) do update set pin_hash=excluded.pin_hash,failures=0,locked_until=null,updated_at=excluded.updated_at;
    return jsonb_build_object('ok',true);
  end if;
  if c.user_id is null then return jsonb_build_object('ok',false,'reason','not_configured'); end if;
  if c.failures>=10 then return jsonb_build_object('ok',false,'reason','reauth_required'); end if;
  if c.locked_until > now_at then return jsonb_build_object('ok',false,'reason','locked','locked_until',c.locked_until); end if;
  if extensions.crypt(p_pin,c.pin_hash)=c.pin_hash then
    update olfx_pin_private.credentials set failures=0,locked_until=null where user_id=uid;
    return jsonb_build_object('ok',true);
  end if;
  tries := c.failures+1;
  deadline := case when tries=5 then now_at+interval '5 minutes' else null end;
  update olfx_pin_private.credentials set failures=tries,locked_until=deadline where user_id=uid;
  return jsonb_build_object('ok',false,'reason',case when tries>=10 then 'reauth_required' when tries=5 then 'locked' else 'invalid_pin' end,'locked_until',deadline,'attempts',tries);
end;
$$;
revoke all on function olfx_pin_private.perform_pin(text,text) from public, anon, authenticated;
grant execute on function olfx_pin_private.perform_pin(text,text) to authenticated;
create or replace function public.olfx_smart_pin(p_action text,p_pin text default null)
returns jsonb language sql security invoker set search_path = '' as $$
  select olfx_pin_private.perform_pin(p_action,p_pin);
$$;
revoke all on function public.olfx_smart_pin(text,text) from public, anon, authenticated;
grant execute on function public.olfx_smart_pin(text,text) to authenticated;
commit;
