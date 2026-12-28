create table public.olfx_mt_balance_snapshots (
 account_id uuid primary key references public.olon_own_accounts(id) on delete cascade,
 balance numeric not null check (abs(balance)<=1000000000000),
 equity numeric not null check (abs(equity)<=1000000000000),
 currency text not null check (currency ~ '^[A-Z]{3}$'),
 sampled_at timestamptz not null
);
alter table public.olfx_mt_balance_snapshots enable row level security;
revoke all on public.olfx_mt_balance_snapshots from public,anon,authenticated,service_role;
grant select on public.olfx_mt_balance_snapshots to service_role;
create function public.olfx_record_mt_balance(p_account uuid,p_agent uuid,p_lease uuid,p_login text,p_server text,p_balance numeric,p_equity numeric,p_currency text)
returns boolean language plpgsql security definer set search_path='' as $$
declare a public.olon_own_accounts%rowtype; v_key bytea; fp text; stamp timestamptz:=clock_timestamp();
begin
 if p_login is null or p_login !~ '^[0-9]{4,20}$' or p_server is null or p_currency is null or p_currency !~ '^[A-Z]{3}$'
 or p_balance is null or p_equity is null or abs(p_balance)>1000000000000 or abs(p_equity)>1000000000000 then return false; end if;
 select * into a from public.olon_own_accounts where id=p_account and agent_id=p_agent and platform='mt5' and status='waiting'
 and admin_deleted_at is null and sync_lease_id=p_lease and sync_lease_until>stamp for update;
 if not found or lower(trim(a.broker_server))<>lower(trim(p_server)) or a.identity_fingerprint is null then return false; end if;
 if not exists(select 1 from public.profiles where id=a.student_id and role='student' and status='active') or
 not exists(select 1 from public.olon_own_agents where id=p_agent and status='paired') then return false; end if;
 select secret into v_key from olon_internal.mt_vault_identity_secret where slot=1;
 if v_key is null then return false; end if;
 fp:=encode(extensions.hmac(convert_to('mt5|'||lower(trim(p_server))||'|'||trim(p_login),'UTF8'),v_key,'sha256'),'hex');
 if a.identity_fingerprint<>fp then return false; end if;
 insert into public.olfx_mt_balance_snapshots(account_id,balance,equity,currency,sampled_at)
 values(a.id,p_balance,p_equity,p_currency,stamp)
 on conflict(account_id) do update set balance=excluded.balance,equity=excluded.equity,currency=excluded.currency,sampled_at=excluded.sampled_at
 where olfx_mt_balance_snapshots.sampled_at<=excluded.sampled_at;
 return true;
end $$;
revoke all on function public.olfx_record_mt_balance(uuid,uuid,uuid,text,text,numeric,numeric,text) from public,anon,authenticated;
grant execute on function public.olfx_record_mt_balance(uuid,uuid,uuid,text,text,numeric,numeric,text) to service_role;