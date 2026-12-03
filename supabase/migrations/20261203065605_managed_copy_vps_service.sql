alter table public.olfx_copy_groups add column agent_id uuid references public.olon_own_agents(id);
create index olfx_copy_groups_agent on public.olfx_copy_groups(agent_id);
create table public.olfx_copy_agents (
 agent_id uuid primary key references public.olon_own_agents(id) on delete cascade,
 last_seen_at timestamptz not null default now(),
 version text not null check (length(version)<=40),
 worker_count integer not null default 0 check (worker_count between 0 and 50)
);
alter table public.olfx_copy_agents enable row level security;
revoke all on public.olfx_copy_agents from anon,authenticated;
grant select on public.olfx_copy_agents to authenticated;
grant all on public.olfx_copy_agents to service_role;
create policy copy_service_member on public.olfx_copy_agents for select to authenticated
 using (exists (select 1 from public.profiles p where p.id=(select auth.uid()) and p.status='active' and p.copy_trade_enabled=true));
