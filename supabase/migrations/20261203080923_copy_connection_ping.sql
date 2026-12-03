alter table public.olfx_copy_agents add column ping_ms integer check (ping_ms between 0 and 60000), add column ping_at timestamptz;
