-- Indicator requests are separate from Market Data membership.
create table public.olon_indicator_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  tradingview_username text not null check (tradingview_username ~ '^[A-Za-z0-9_\-]{3,30}$'),
  script_id text not null default 'eREVvTkW' check (script_id = 'eREVvTkW'),
  status text not null default 'pending' check (status in ('pending','approved','active','rejected','revoked')),
  days integer check (days between 1 and 3650),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(id),
  activated_at timestamptz,
  expires_at timestamptz,
  check (status not in ('approved','active') or days is not null),
  check (status <> 'active' or (activated_at is not null and expires_at > activated_at))
);
create unique index olon_indicator_one_pending on public.olon_indicator_requests(user_id,script_id) where status='pending';
create index olon_indicator_requests_created on public.olon_indicator_requests(created_at desc);
create index olon_indicator_requests_reviewer on public.olon_indicator_requests(reviewed_by);
alter table public.olon_indicator_requests enable row level security;
revoke all on public.olon_indicator_requests from anon,authenticated;
grant select on public.olon_indicator_requests to authenticated;
grant insert(user_id,tradingview_username) on public.olon_indicator_requests to authenticated;
grant update(status,days) on public.olon_indicator_requests to authenticated;
grant all on public.olon_indicator_requests to service_role;
create policy indicator_read_self_admin on public.olon_indicator_requests for select to authenticated
  using (user_id=(select auth.uid()) or (select private.is_olon_admin()));
create policy indicator_submit_self on public.olon_indicator_requests for insert to authenticated
  with check (user_id=(select auth.uid()) and status='pending' and days is null and exists (
    select 1 from public.profiles where id=(select auth.uid()) and status='active'
  ));
create policy indicator_review_admin on public.olon_indicator_requests for update to authenticated
  using ((select private.is_olon_admin())) with check ((select private.is_olon_admin()));

create function private.olon_indicator_review() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if auth.uid() is null or not (select private.is_olon_admin()) then
    raise exception 'Acceso exclusivo de administración' using errcode='42501';
  end if;
  if not ((old.status='pending' and new.status in ('approved','rejected'))
    or (old.status='approved' and new.status in ('active','rejected'))
    or (old.status='active' and new.status='revoked')) then
    raise exception 'La solicitud cambió. Actualiza la lista.' using errcode='22023';
  end if;
  if old.status <> 'pending' and new.days is distinct from old.days then
    raise exception 'Los días se fijan al aprobar.' using errcode='22023';
  end if;
  new.reviewed_by := auth.uid();
  new.reviewed_at := now();
  if new.status='active' then
    new.activated_at := now();
    new.expires_at := now() + make_interval(days => new.days);
  end if;
  return new;
end;
$$;
revoke all on function private.olon_indicator_review() from public,anon,authenticated;
create trigger olon_indicator_review before update on public.olon_indicator_requests
for each row execute function private.olon_indicator_review();
