-- Read-only Challenge oversight, independent of the portal-wide admin role or own Axi account.
create table public.olfx_challenge_observers (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 enabled boolean not null default true,
 created_at timestamptz not null default now()
);
alter table public.olfx_challenge_observers enable row level security;
revoke all on public.olfx_challenge_observers from anon,authenticated;
grant all on public.olfx_challenge_observers to service_role;
