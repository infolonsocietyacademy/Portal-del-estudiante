-- Passive observation of responses already requested in the user's browser.
-- This mode does not authorize or perform new requests to Axi.
alter table public.olfx_challenge_connector drop constraint olfx_challenge_connector_mode_check;
alter table public.olfx_challenge_connector add constraint olfx_challenge_connector_mode_check check(mode in ('excel','axi_authorized','browser_observed'));
alter table public.olfx_challenge_connector drop constraint olfx_challenge_connector_check;
alter table public.olfx_challenge_connector add constraint olfx_challenge_connector_check check(mode<>'axi_authorized' or length(trim(authorization_reference))>=10);
alter table public.olfx_challenge_imports drop constraint olfx_challenge_imports_source_check;
alter table public.olfx_challenge_imports add constraint olfx_challenge_imports_source_check check(source in ('excel','axi_authorized','browser_observed'));
create table public.olfx_challenge_captures (
 file_hash text primary key check(file_hash ~ '^[a-f0-9]{64}$'), actor uuid not null references public.profiles(id),
 rows jsonb not null check(jsonb_typeof(rows)='array' and jsonb_array_length(rows)<=5000),
 row_count integer generated always as (jsonb_array_length(rows)) stored,
 created_at timestamptz not null default now(), source_timezone text, imported_at timestamptz, result jsonb
);
alter table public.olfx_challenge_captures enable row level security;
revoke all on public.olfx_challenge_captures from anon,authenticated;
grant all on public.olfx_challenge_captures to service_role;
create function public.olfx_challenge_record_capture(p_hash text,p_actor uuid,p_rows jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r jsonb; begin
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
 update public.olfx_challenge_updates set revision=revision+1,updated_at=now() where id=1;
 return jsonb_build_object('received',jsonb_array_length(p_rows),'pending_timezone',jsonb_array_length(p_rows)>0);
end $$;
create function public.olfx_challenge_process_captures(p_timezone text,p_actor uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare c record; converted jsonb; outcome jsonb; processed integer:=0;
begin
 if p_timezone is null or p_timezone !~ '^[+-](0[0-9]|1[0-4]):[0-5][0-9]$' then raise exception 'Confirmed source timezone required'; end if;
 for c in select * from public.olfx_challenge_captures where imported_at is null order by created_at limit 20 for update skip locked loop
 select jsonb_agg((r-'closed_at_raw')||jsonb_build_object('closed_at',(r->>'closed_at_raw')||p_timezone)) into converted from jsonb_array_elements(c.rows) r;
 outcome:=public.olfx_challenge_import(c.file_hash,'Axi · observed POST',p_actor,'browser_observed',p_timezone,converted);
 update public.olfx_challenge_captures set imported_at=now(),source_timezone=p_timezone,result=outcome where file_hash=c.file_hash;
 processed:=processed+c.row_count;
 end loop;
 return jsonb_build_object('processed',processed);
end $$;
revoke all on function public.olfx_challenge_record_capture(text,uuid,jsonb),public.olfx_challenge_process_captures(text,uuid) from public,anon,authenticated;
grant execute on function public.olfx_challenge_record_capture(text,uuid,jsonb),public.olfx_challenge_process_captures(text,uuid) to service_role;
