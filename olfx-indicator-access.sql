-- OLFX Market Analyzer: manual TradingView access requests, independent of market_data_enabled.
create table public.olfx_indicator_requests (
 id uuid primary key default gen_random_uuid(),
 student_id uuid not null references public.profiles(id) on delete cascade,
 tradingview_username text not null check (char_length(tradingview_username) between 1 and 64 and tradingview_username ~ '^[A-Za-z0-9_.-]+$'),
 status text not null default 'pending' check (status in ('pending','approved','rejected')),
 duration_days integer check (duration_days in (7,14,30)),
 created_at timestamptz not null default now(),
 processed_at timestamptz,
 processed_by uuid,
 expires_at timestamptz,
 check ((status='pending' and processed_at is null and processed_by is null and duration_days is null and expires_at is null)
 or (status='rejected' and processed_at is not null and processed_by is not null and duration_days is null and expires_at is null)
 or (status='approved' and processed_at is not null and processed_by is not null and ((duration_days is null and expires_at is null) or (duration_days is not null and expires_at is not null))))
);
create unique index olfx_indicator_one_pending on public.olfx_indicator_requests(student_id) where status='pending';
create index olfx_indicator_requests_student_history on public.olfx_indicator_requests(student_id,created_at desc);
create index olfx_indicator_requests_status on public.olfx_indicator_requests(status,created_at desc);
alter table public.olfx_indicator_requests enable row level security;
revoke all on public.olfx_indicator_requests from public,anon,authenticated;
grant select on public.olfx_indicator_requests to authenticated;
grant insert(student_id,tradingview_username) on public.olfx_indicator_requests to authenticated;
grant update(status,duration_days) on public.olfx_indicator_requests to authenticated;
create policy olfx_indicator_read on public.olfx_indicator_requests for select to authenticated
using (student_id=(select auth.uid()) or (select private.is_olon_admin()));
create policy olfx_indicator_request on public.olfx_indicator_requests for insert to authenticated
with check (student_id=(select auth.uid()) and status='pending' and exists (
 select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='student' and p.status in ('active','approved')
));
create policy olfx_indicator_review on public.olfx_indicator_requests for update to authenticated
using ((select private.is_olon_admin()) and status='pending')
with check ((select private.is_olon_admin()) and status in ('approved','rejected'));
create function private.olfx_indicator_review_stamp() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if old.status <> 'pending' or new.status not in ('approved','rejected') or not private.is_olon_admin() then
  raise exception 'Solo administración puede resolver solicitudes pendientes';
 end if;
 new.processed_at := now();
 new.processed_by := auth.uid();
 if new.status='rejected' then new.duration_days:=null; end if;
 new.expires_at := case when new.status='approved' and new.duration_days is not null then new.processed_at + make_interval(days=>new.duration_days) else null end;
 return new;
end $$;
revoke all on function private.olfx_indicator_review_stamp() from public,anon,authenticated;
create trigger olfx_indicator_review_stamp before update on public.olfx_indicator_requests for each row execute function private.olfx_indicator_review_stamp();
