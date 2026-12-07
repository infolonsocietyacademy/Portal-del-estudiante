-- Isolated Rebates configuration. No trading accounts, orders or credentials are changed.
alter table public.olfx_challenge_connector
 add column from_date date, add column to_date date,
 add column auto_sync boolean not null default false,
 add column frequency_seconds integer not null default 300 check(frequency_seconds between 300 and 86400),
 add column source_timezone text check(source_timezone ~ '^[+-](0[0-9]|1[0-4]):[0-5][0-9]$'),
 add column timezone_evidence text not null default '',
 add column last_metrics jsonb not null default '{}',
 add column browser_contact timestamptz, add column axi_status text not null default 'unknown',
 add column sync_acknowledged_at timestamptz,
 add constraint challenge_sync_range check(from_date is null or to_date is null or to_date>=from_date),
 add constraint challenge_auto_permission check(not auto_sync or (mode='axi_authorized' and length(trim(authorization_reference))>=10)),
 add constraint challenge_timezone_evidence check(source_timezone is null or length(trim(timezone_evidence))>=10);

-- Private, service-only matcher keeps the HMAC key inside the database. It returns
-- exact identities, never credentials, masked-number guesses or the HMAC key.
create function olon_internal.olfx_rebate_identity_matches(p_rows jsonb)
returns table(user_id uuid,account_number text,platform text,own_account_id uuid)
language sql stable security definer set search_path='' as $$
 select distinct a.student_id,r->>'account_number',upper(a.platform),a.id
 from jsonb_array_elements(p_rows) r
 join public.olon_own_accounts a on upper(a.platform)=r->>'platform'
 join public.profiles p on p.id=a.student_id and p.role='student' and p.status='active'
 cross join olon_internal.mt_vault_identity_secret k
 where k.slot=1 and a.status='active' and a.last_sync_at is not null and a.vault_account_id is not null
 and lower(a.broker_server) ~ '^axi[- ]' and r->>'account_number' ~ '^[0-9]{4,20}$'
 and a.identity_fingerprint=encode(extensions.hmac(convert_to(lower(a.platform)||'|'||lower(trim(a.broker_server))||'|'||(r->>'account_number'),'UTF8'),k.secret,'sha256'),'hex')
$$;
revoke all on function olon_internal.olfx_rebate_identity_matches(jsonb) from public,anon,authenticated;
grant usage on schema olon_internal to service_role;
grant execute on function olon_internal.olfx_rebate_identity_matches(jsonb) to service_role;

create function public.olfx_challenge_reuse_accounts(p_rows jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
 if jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows)>20000 then raise exception 'Invalid rows'; end if;
 -- Link proven Connect identity, but IB verification remains a separate review.
 insert into public.olfx_challenge_accounts(user_id,account_number,platform,evidence)
 select m.user_id,m.account_number,m.platform,'Identidad exacta OLFX Connect: '||m.own_account_id||'. Pendiente de evidencia IB.'
 from olon_internal.olfx_rebate_identity_matches(p_rows) m
 where (select count(distinct x.user_id) from olon_internal.olfx_rebate_identity_matches(p_rows) x where x.account_number=m.account_number and x.platform=m.platform)=1
 on conflict(account_number,platform) do nothing;
 get diagnostics n=row_count;
 return jsonb_build_object('linked',n);
end $$;
revoke all on function public.olfx_challenge_reuse_accounts(jsonb) from public,anon,authenticated;
grant execute on function public.olfx_challenge_reuse_accounts(jsonb) to service_role;

create function public.olfx_challenge_import_students(p_hash text,p_name text,p_actor uuid,p_source text,p_timezone text,p_rows jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare selected jsonb; outcome jsonb; matched integer; received integer; pending integer;
begin
 if p_rows is null or jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows)>5000 then raise exception 'Invalid rows'; end if;
 perform pg_advisory_xact_lock(82410726);
 perform public.olfx_challenge_reuse_accounts(p_rows);
 received:=jsonb_array_length(p_rows);
 select count(*) into matched from jsonb_array_elements(p_rows) r where exists (
 select 1 from public.olfx_challenge_accounts a join public.profiles p on p.id=a.user_id
 where p.role='student' and p.status='active' and a.account_number=r->>'account_number' and a.platform=r->>'platform');
 select coalesce(jsonb_agg(r),'[]') into selected from jsonb_array_elements(p_rows) r where exists (
 select 1 from public.olfx_challenge_accounts a join public.profiles p on p.id=a.user_id
 where p.role='student' and p.status='active' and a.verified_at is not null and a.account_number=r->>'account_number' and a.platform=r->>'platform');
 pending:=matched-jsonb_array_length(selected);
 if jsonb_array_length(selected)>0 then
 outcome:=public.olfx_challenge_import(encode(extensions.digest(convert_to(p_hash||selected::text,'UTF8'),'sha256'),'hex'),p_name,p_actor,p_source,p_timezone,selected);
 if outcome ? 'already_imported' then outcome:=outcome||jsonb_build_object('inserted',0,'duplicates',jsonb_array_length(selected),'ignored',0); end if;
 else outcome:='{"inserted":0,"duplicates":0,"ignored":0}'::jsonb;
 end if;
 outcome:=outcome||jsonb_build_object('received',received,'accepted',jsonb_array_length(selected),'excluded',received-matched,'pending_accounts',pending);
 update public.olfx_challenge_connector set last_metrics=outcome where id=1;
 return outcome;
end $$;
revoke all on function public.olfx_challenge_import_students(text,text,uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.olfx_challenge_import_students(text,text,uuid,text,text,jsonb) to service_role;

create or replace function public.olfx_challenge_process_captures(p_timezone text,p_actor uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare c record; converted jsonb; outcome jsonb; processed integer:=0;
begin
 if p_timezone is null or p_timezone !~ '^[+-](0[0-9]|1[0-4]):[0-5][0-9]$' then raise exception 'Confirmed source timezone required'; end if;
 for c in select * from public.olfx_challenge_captures where imported_at is null order by created_at limit 20 for update skip locked loop
 select coalesce(jsonb_agg((r-'closed_at_raw')||jsonb_build_object('closed_at',(r->>'closed_at_raw')||p_timezone)),'[]') into converted from jsonb_array_elements(c.rows) r;
 -- Stable hash of eligible subset allows a later verified account to be added.
 outcome:=public.olfx_challenge_import_students(encode(extensions.digest(convert_to(c.file_hash||coalesce((select string_agg(a.id::text,',' order by a.id) from public.olfx_challenge_accounts a where a.verified_at is not null),''),'UTF8'),'sha256'),'hex'),'Axi · observed POST',p_actor,'browser_observed',p_timezone,converted);
 update public.olfx_challenge_captures set imported_at=case when (outcome->>'pending_accounts')::int=0 then now() end,source_timezone=p_timezone,result=outcome where file_hash=c.file_hash;
 processed:=processed+c.row_count;
 end loop;
 return jsonb_build_object('processed',processed);
end $$;
