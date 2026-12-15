-- Isolated native Lockdown enrollment; no broker access or remote locking.
create table public.olfx_lockdown_devices (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete cascade,
 pair_hash text unique,
 pair_expires_at timestamptz not null,
 device_hash text unique,
 platform text check (platform in ('ios','android')),
 claimed_at timestamptz,
 last_seen_at timestamptz,
 permission_granted boolean not null default false,
 active_until timestamptz,
 revoked_at timestamptz,
 created_at timestamptz not null default now(),
 check (pair_hash is null or pair_hash ~ '^[a-f0-9]{64}$'),
 check (device_hash is null or device_hash ~ '^[a-f0-9]{64}$')
);
create index olfx_lockdown_devices_owner_created_idx on public.olfx_lockdown_devices(owner_id,created_at desc);
alter table public.olfx_lockdown_devices enable row level security;
revoke all on public.olfx_lockdown_devices from public, anon, authenticated;
grant select,insert,update,delete on public.olfx_lockdown_devices to service_role;
comment on table public.olfx_lockdown_devices is 'Service-only device enrollment. Credentials are SHA-256 digests; no app inventory, positions or broker credentials.';
