-- Additive only. No membership, connected account, pairing, or group changes.
alter table public.olfx_copy_runtime add column if not exists latency jsonb;
create table public.olfx_copy_local_history (
  group_id uuid not null,
  account_id uuid not null,
  event_id uuid not null,
  owner_id uuid not null references public.profiles(id),
  agent_id uuid not null references public.olon_own_agents(id),
  mode text not null check (mode in ('paper','demo')),
  payload jsonb not null check (jsonb_typeof(payload)='object'),
  occurred_at timestamptz not null,
  received_at timestamptz not null default now(),
  primary key (group_id,account_id,event_id)
);
create index olfx_copy_local_history_owner_time on public.olfx_copy_local_history(owner_id,occurred_at desc);
alter table public.olfx_copy_local_history enable row level security;
revoke all on public.olfx_copy_local_history from anon,authenticated;
grant select on public.olfx_copy_local_history to authenticated;
grant all on public.olfx_copy_local_history to service_role;
create policy copy_local_history_owner_read on public.olfx_copy_local_history
  for select to authenticated using (owner_id=(select auth.uid()));
comment on table public.olfx_copy_local_history is 'V3 closed-copy audit only; idempotent replay; no broker credentials.';
