-- Copy Trade is independent of Market Data and is disabled by default.
alter table public.profiles add column copy_trade_enabled boolean not null default false;
comment on column public.profiles.copy_trade_enabled is 'Individual Copy Trade permission; only active administrators may change it under profiles RLS.';
grant select (copy_trade_enabled), update (copy_trade_enabled) on public.profiles to authenticated;

-- Keep the explicitly authorized member enabled; everyone else starts disabled.
update public.profiles set copy_trade_enabled=true
 where lower(trim(email))='nolotraderfx@gmail.com' and status='active';

alter policy copy_group_owner on public.olfx_copy_groups
 using (owner_id=(select auth.uid()) and exists (
  select 1 from public.profiles p
  where p.id=(select auth.uid()) and p.status='active' and p.copy_trade_enabled=true
 ));
-- copy_runtime_owner already reads through olfx_copy_groups and inherits its gate.

-- Revocation also pauses the stored group, so reactivation never resumes it by itself.
create function private.olon_pause_revoked_copy_trade()
returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin
 if auth.uid() is not null and not private.is_olon_admin() then
  raise exception 'Administrator access required' using errcode='42501';
 end if;
 update public.olfx_copy_groups
 set paused=true, revision=revision+1, updated_at=now()
 where owner_id=new.id;
 return new;
end;
$$;
revoke all on function private.olon_pause_revoked_copy_trade() from public,anon,authenticated;
create trigger olon_copy_trade_revoked
 after update of copy_trade_enabled on public.profiles
 for each row when (old.copy_trade_enabled=true and new.copy_trade_enabled=false)
 execute function private.olon_pause_revoked_copy_trade();
