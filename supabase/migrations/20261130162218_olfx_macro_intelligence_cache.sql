-- Shared public economic observations. Provider credentials never enter the database.
create table public.olfx_macro_cache (
  id text primary key check (id = 'main'),
  payload jsonb,
  refresh_after timestamptz not null default '1970-01-01T00:00:00Z',
  locked_until timestamptz not null default '1970-01-01T00:00:00Z'
);
alter table public.olfx_macro_cache enable row level security;
revoke all on public.olfx_macro_cache from public, anon, authenticated;
grant select, insert, update on public.olfx_macro_cache to service_role;
create policy olfx_macro_server_only on public.olfx_macro_cache for all to service_role using (true) with check (true);
insert into public.olfx_macro_cache(id) values ('main');
comment on table public.olfx_macro_cache is 'Server-only cache and refresh lease for public BLS/FRED economic data. No account data or API keys.';
