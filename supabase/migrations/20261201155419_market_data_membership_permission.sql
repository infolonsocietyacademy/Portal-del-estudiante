-- Keep the existing administrator-only profiles UPDATE policy and self/admin SELECT policies.
alter table public.profiles add column market_data_enabled boolean not null default false;
comment on column public.profiles.market_data_enabled is 'Individual Market Data permission; writable only by active administrators under profiles RLS.';
grant update (market_data_enabled) on public.profiles to authenticated;
-- Preserve the account previously allowed by the email-only visibility check.
update public.profiles set market_data_enabled=true where lower(email)='nolotraderfx@gmail.com' and status='active';
