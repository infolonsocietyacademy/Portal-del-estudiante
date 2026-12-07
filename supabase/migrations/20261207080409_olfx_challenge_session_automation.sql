-- User requested automation through their existing Axi session, without a letter gate.
-- Preserve authentication, source-time evidence, account ownership checks and idempotency.
alter table public.olfx_challenge_connector drop constraint olfx_challenge_connector_check;
alter table public.olfx_challenge_connector drop constraint challenge_auto_permission;
alter table public.olfx_challenge_connector add constraint challenge_auto_permission check(not auto_sync or mode='axi_authorized');
-- axi_authorized is retained as a legacy protocol enum; it now denotes session automation.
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
 select count(*) filter(where exists(select 1 from public.olfx_challenge_accounts a join public.profiles p on p.id=a.user_id where p.role='student' and p.status='active' and a.account_number=item.value->>'account_number' and a.platform=item.value->>'platform')),
 count(*) filter(where exists(select 1 from public.olfx_challenge_accounts a join public.profiles p on p.id=a.user_id where p.role='student' and p.status='active' and a.verified_at is not null and a.account_number=item.value->>'account_number' and a.platform=item.value->>'platform'))
 into matched,verified from jsonb_array_elements(p_rows) item(value);
 update public.olfx_challenge_connector set last_metrics=jsonb_build_object('phase','awaiting_timezone','received',jsonb_array_length(p_rows),'accepted',0,'excluded',jsonb_array_length(p_rows)-matched,'duplicates',null,'pending_accounts',matched-verified,'pending_timezone',jsonb_array_length(p_rows)) where id=1;
 end if;
 update public.olfx_challenge_updates set revision=revision+1,updated_at=now() where id=1;
 return jsonb_build_object('received',jsonb_array_length(p_rows),'pending_timezone',jsonb_array_length(p_rows)>0);
end $$;
