-- No existing Market Data table existed on inspection. One immutable table is
-- both the history and source of current levels (latest id per symbol).
create table public.olfx_market_snapshots (
 id bigint generated always as identity primary key,
 symbol text not null check(symbol in ('XAUUSD','GC','MGC','NAS100','NQ','MNQ','US30','XAGUSD','EURUSD','USDJPY','BTCUSD')),
 source text not null check(length(trim(source)) between 1 and 160),
 observed_at timestamptz not null check(observed_at <= now()+interval '5 minutes'),
 created_at timestamptz not null default now(),
 created_by uuid not null default auth.uid() references auth.users(id),
 distribution_confirmed boolean not null check(distribution_confirmed),
 levels jsonb not null check(jsonb_typeof(levels)='array' and jsonb_array_length(levels) between 1 and 250),
 heatmap jsonb not null default '[]' check(jsonb_typeof(heatmap)='array' and jsonb_array_length(heatmap)<=1000)
);
create index olfx_market_snapshots_symbol_latest on public.olfx_market_snapshots(symbol,id desc);
comment on table public.olfx_market_snapshots is 'Immutable administrator-published Market Data; no prices, credentials, HTML or executable provider source.';
alter table public.olfx_market_snapshots enable row level security;
revoke all on public.olfx_market_snapshots from anon,authenticated;
grant select on public.olfx_market_snapshots to authenticated;
grant insert(symbol,source,observed_at,levels,heatmap,distribution_confirmed) on public.olfx_market_snapshots to authenticated;
grant usage on sequence public.olfx_market_snapshots_id_seq to authenticated;
create policy charts_levels_read on public.olfx_market_snapshots for select to authenticated using (
 (select private.is_olon_admin()) or exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.market_data_enabled and p.status in ('active','approved'))
);
create policy charts_levels_publish on public.olfx_market_snapshots for insert to authenticated with check ((select private.is_olon_admin()) and created_by=(select auth.uid()));
create table public.olfx_chart_settings (
 id boolean primary key default true check(id),
 ws_url text check(ws_url is null or (length(ws_url)<=500 and ws_url ~ '^wss://[A-Za-z0-9.-]+(:[0-9]+)?(/[A-Za-z0-9/_-]*)?$')),
 provider text not null default '' check(length(provider)<=160),
 rights_reference text not null default '' check(length(rights_reference)<=300),
 distribution_verified boolean not null default false,
 check(not distribution_verified or (ws_url is not null and length(trim(provider))>0 and length(trim(rights_reference))>0))
);
alter table public.olfx_chart_settings enable row level security;
revoke all on public.olfx_chart_settings from anon,authenticated;
grant select on public.olfx_chart_settings to authenticated;
grant update(ws_url,provider,rights_reference,distribution_verified) on public.olfx_chart_settings to authenticated;
create policy charts_feed_read on public.olfx_chart_settings for select to authenticated using ((select private.is_olon_admin()) or exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.market_data_enabled and p.status in ('active','approved')));
create policy charts_feed_admin on public.olfx_chart_settings for update to authenticated using ((select private.is_olon_admin())) with check ((select private.is_olon_admin()));
insert into public.olfx_chart_settings(id) values(true);
-- Trigger enforces typed, bounded payloads even when bypassing the UI.
create function private.validate_olfx_market_snapshot() returns trigger language plpgsql security invoker set search_path='' as $$
declare item jsonb;
begin
 if pg_column_size(new.levels)+pg_column_size(new.heatmap)>200000 then raise exception 'Payload too large'; end if;
 for item in select value from jsonb_array_elements(new.levels) loop
  if jsonb_typeof(item)<>'object' or not(item ?& array['label','price','color']) or jsonb_typeof(item->'label')<>'string' or length(item->>'label') not between 1 and 80 or jsonb_typeof(item->'price')<>'number' or (item->>'price')::numeric<=0 or (item->>'price')::numeric>1e15 or (item->>'color') !~ '^#[0-9A-Fa-f]{6}$' then raise exception 'Invalid level'; end if;
 end loop;
 for item in select value from jsonb_array_elements(new.heatmap) loop
  if jsonb_typeof(item)<>'object' or not(item ?& array['price','net_gex']) or jsonb_typeof(item->'price')<>'number' or (item->>'price')::numeric<=0 or jsonb_typeof(item->'net_gex')<>'number' then raise exception 'Invalid heatmap strike'; end if;
 end loop;
 return new;
end $$;
revoke all on function private.validate_olfx_market_snapshot() from public;
create trigger validate_market_snapshot before insert on public.olfx_market_snapshots for each row execute function private.validate_olfx_market_snapshot();
alter publication supabase_realtime add table public.olfx_market_snapshots, public.olfx_chart_settings;
