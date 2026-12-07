-- Challenge eligibility is Portal membership, without an account-verification gate.
-- No accounts are marked verified and no external account is accepted by inference.
create or replace function olon_internal.olfx_rebate_identity_matches(p_rows jsonb)
returns table(user_id uuid,account_number text,platform text,own_account_id uuid)
language sql stable security definer set search_path='' as $$
 select distinct a.student_id,r->>'account_number',upper(a.platform),a.id
 from jsonb_array_elements(p_rows) r
 join public.olon_own_accounts a on upper(a.platform)=r->>'platform'
 join public.profiles p on p.id=a.student_id and p.role='student'
 cross join olon_internal.mt_vault_identity_secret k
 where k.slot=1 and a.status='active' and a.last_sync_at is not null and a.vault_account_id is not null
 and lower(a.broker_server) ~ '^axi[- ]' and r->>'account_number' ~ '^[0-9]{4,20}$'
 and a.identity_fingerprint=encode(extensions.hmac(convert_to(lower(a.platform)||'|'||lower(trim(a.broker_server))||'|'||(r->>'account_number'),'UTF8'),k.secret,'sha256'),'hex')
$$;

create or replace function public.olfx_challenge_import_students(p_hash text,p_name text,p_actor uuid,p_source text,p_timezone text,p_rows jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare selected jsonb; outcome jsonb; matched integer; received integer; pending integer;
begin
 if p_rows is null or jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows)>5000 then raise exception 'Invalid rows'; end if;
 perform pg_advisory_xact_lock(82410726);
 perform public.olfx_challenge_reuse_accounts(p_rows);
 received:=jsonb_array_length(p_rows);
 select count(*) into matched from jsonb_array_elements(p_rows) r where exists (
 select 1 from public.olfx_challenge_accounts a join public.profiles p on p.id=a.user_id
 where p.role='student' and a.account_number=r->>'account_number' and a.platform=r->>'platform');
 select coalesce(jsonb_agg(r),'[]') into selected from jsonb_array_elements(p_rows) r where exists (
 select 1 from public.olfx_challenge_accounts a join public.profiles p on p.id=a.user_id
 where p.role='student' and a.account_number=r->>'account_number' and a.platform=r->>'platform');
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

create or replace function public.olfx_challenge_process_captures(p_timezone text,p_actor uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare c record; converted jsonb; outcome jsonb; processed integer:=0;
begin
 if p_timezone is null or p_timezone !~ '^[+-](0[0-9]|1[0-4]):[0-5][0-9]$' then raise exception 'Confirmed source timezone required'; end if;
 for c in select * from public.olfx_challenge_captures where imported_at is null order by created_at limit 20 for update skip locked loop
 select coalesce(jsonb_agg((r-'closed_at_raw')||jsonb_build_object('closed_at',(r->>'closed_at_raw')||p_timezone)),'[]') into converted from jsonb_array_elements(c.rows) r;
 -- Import hashes are based on the selected Portal accounts and rows.
 outcome:=public.olfx_challenge_import_students(encode(extensions.digest(convert_to(c.file_hash||coalesce((select string_agg(a.id::text,',' order by a.id) from public.olfx_challenge_accounts a),''),'UTF8'),'sha256'),'hex'),'Axi · observed POST',p_actor,'browser_observed',p_timezone,converted);
 update public.olfx_challenge_captures set imported_at=case when (outcome->>'pending_accounts')::int=0 then now() end,source_timezone=p_timezone,result=outcome where file_hash=c.file_hash;
 processed:=processed+c.row_count;
 end loop;
 return jsonb_build_object('processed',processed);
end $$;

create or replace function public.olfx_challenge_scores(p_challenge uuid)
returns table(user_id uuid,alias text,ranking_consent boolean,percent numeric,daily numeric,prize numeric,chart jsonb)
language sql stable security invoker set search_path='' as $$
 with daily as (
 select a.user_id,(r.closed_at at time zone 'America/Puerto_Rico')::date as trade_day,sum(r.amount) pct
 from public.olfx_challenge_rebates r join public.olfx_challenge_accounts a using(account_number,platform)
 join public.profiles profile on profile.id=a.user_id and profile.role='student'
 join public.olfx_challenges c on c.id=p_challenge
 where r.closed_at>=c.starts_at and r.closed_at<c.ends_at
 group by a.user_id,trade_day
 ), totals as (
 select p.user_id,p.alias,p.ranking_consent,coalesce(sum(d.pct),0) pct,
 coalesce(sum(d.pct) filter(where d.trade_day=(now() at time zone 'America/Puerto_Rico')::date),0) today,
 coalesce(jsonb_agg(jsonb_build_object('day',d.trade_day,'percent',d.pct) order by d.trade_day) filter(where d.trade_day is not null),'[]') chart
 from public.olfx_challenge_participants p left join daily d on d.user_id=p.user_id
 where p.challenge_id=p_challenge and not p.excluded group by p.user_id,p.alias,p.ranking_consent
 ) select t.user_id,t.alias,t.ranking_consent,t.pct,t.today,
 coalesce((select case when c.prize_mode='cumulative' then sum((j->>'prize')::numeric) else max((j->>'prize')::numeric) end
 from public.olfx_challenges c cross join lateral jsonb_array_elements(c.tiers) j where c.id=p_challenge and (j->>'percent')::numeric<=t.pct group by c.prize_mode),0),t.chart from totals t;
$$;

create or replace function public.olfx_challenge_record_capture(p_hash text,p_actor uuid,p_rows jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r jsonb; matched integer; verified integer; begin
 if p_rows is null or jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows)>5000 then raise exception 'Invalid capture'; end if;
 for r in select value from jsonb_array_elements(p_rows) loop
 if jsonb_typeof(r)<>'object' or (select count(*) from jsonb_object_keys(r))<>9 or not (r ?& array['account_number','order_id','platform','symbol','volume','closed_at_raw','settlement_status','amount','currency']) then raise exception 'Unexpected fields'; end if;
 if coalesce(r->>'account_number','') !~ '^[0-9]{1,40}$' or coalesce(r->>'order_id','') !~ '^[0-9]{1,40}$' or coalesce(r->>'platform','') not in ('MT4','MT5','AXI') or coalesce(r->>'settlement_status','')<>'Paid' or coalesce(r->>'currency','')<>'USD' or length(coalesce(r->>'symbol','')) not between 1 and 40 or coalesce(r->>'closed_at_raw','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,3})?$' then raise exception 'Invalid capture row'; end if;
 if coalesce(r->>'amount','') !~ '^[0-9]{1,15}(\.[0-9]{1,12})?$' or coalesce(r->>'volume','') !~ '^[0-9]{1,15}(\.[0-9]{1,12})?$' then raise exception 'Invalid amount'; end if;
 perform (r->>'closed_at_raw')::timestamp;
 end loop;
 insert into public.olfx_challenge_captures(file_hash,actor,rows,imported_at,result)
 values(p_hash,p_actor,p_rows,case when jsonb_array_length(p_rows)=0 then now() end,case when jsonb_array_length(p_rows)=0 then '{"empty":true}'::jsonb end)
 on conflict(file_hash) do nothing;
 if exists(select 1 from public.olfx_challenge_connector where id=1 and source_timezone is null) then
 select count(*) filter(where exists(select 1 from public.olfx_challenge_accounts a join public.profiles p on p.id=a.user_id where p.role='student' and a.account_number=item.value->>'account_number' and a.platform=item.value->>'platform')),
 count(*) filter(where exists(select 1 from public.olfx_challenge_accounts a join public.profiles p on p.id=a.user_id where p.role='student' and a.account_number=item.value->>'account_number' and a.platform=item.value->>'platform'))
 into matched,verified from jsonb_array_elements(p_rows) item(value);
 update public.olfx_challenge_connector set last_metrics=jsonb_build_object('phase','awaiting_timezone','received',jsonb_array_length(p_rows),'accepted',0,'excluded',jsonb_array_length(p_rows)-matched,'duplicates',null,'pending_accounts',matched-verified,'pending_timezone',jsonb_array_length(p_rows)) where id=1;
 end if;
 update public.olfx_challenge_updates set revision=revision+1,updated_at=now() where id=1;
 return jsonb_build_object('received',jsonb_array_length(p_rows),'pending_timezone',jsonb_array_length(p_rows)>0);
end $$;
