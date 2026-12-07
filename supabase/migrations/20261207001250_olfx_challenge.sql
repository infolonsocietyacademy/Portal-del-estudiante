-- OLFX Challenge: isolated from trading, charts and accounting imports.
create table public.olfx_challenges (
 id uuid primary key default gen_random_uuid(), name text not null check(length(name) between 1 and 120),
 starts_at timestamptz not null, ends_at timestamptz not null, check(ends_at>starts_at),
 active boolean not null default false, approval_reference text not null default '',
 prize_mode text not null default 'highest' check(prize_mode in ('highest','cumulative')),
 tiers jsonb not null default '[{"percent":250,"prize":85},{"percent":500,"prize":150},{"percent":1000,"prize":300}]',
 cover_url text not null default '', gold text not null default '#d6b66d' check(gold ~ '^#[0-9a-fA-F]{6}$'),
 emerald text not null default '#20b88a' check(emerald ~ '^#[0-9a-fA-F]{6}$'), rules text not null default '',
 created_at timestamptz not null default now(), check(not active or length(trim(approval_reference))>=10)
);
create table public.olfx_challenge_accounts (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id),
 account_number text not null check(account_number ~ '^[0-9]{1,40}$'), platform text not null check(platform in ('MT4','MT5','AXI')),
 verified_at timestamptz, verified_by uuid references public.profiles(id), evidence text,
 created_at timestamptz not null default now(), unique(account_number,platform),
 check(verified_at is null or (verified_by is not null and length(trim(evidence))>=10))
);
create table public.olfx_challenge_participants (
 challenge_id uuid not null references public.olfx_challenges(id), user_id uuid not null references public.profiles(id),
 alias text not null check(length(trim(alias)) between 2 and 40), ranking_consent boolean not null default false,
 excluded boolean not null default false, exclusion_reason text not null default '', joined_at timestamptz not null default now(),
 primary key(challenge_id,user_id)
);
create table public.olfx_challenge_imports (
 id uuid primary key default gen_random_uuid(), file_hash text not null unique check(file_hash ~ '^[a-f0-9]{64}$'),
 file_name text not null, actor uuid references public.profiles(id), source text not null check(source in ('excel','axi_authorized')),
 source_timezone text not null, inserted integer not null default 0, duplicates integer not null default 0, ignored integer not null default 0,
 created_at timestamptz not null default now()
);
create table public.olfx_challenge_rebates (
 id bigint generated always as identity primary key, account_number text not null check(account_number ~ '^[0-9]{1,40}$'),
 order_id text not null check(order_id ~ '^[0-9]{1,40}$'), platform text not null check(platform in ('MT4','MT5','AXI')),
 symbol text not null check(length(symbol) between 1 and 40), volume numeric(30,12) not null check(volume>=0),
 closed_at timestamptz not null, settlement_status text not null check(settlement_status='Paid'),
 amount numeric(30,12) not null check(amount>=0), currency text not null check(currency='USD'),
 import_id uuid not null references public.olfx_challenge_imports(id),
 unique(account_number,platform,order_id,symbol,closed_at)
);
create index olfx_challenge_rebates_close_idx on public.olfx_challenge_rebates(closed_at,account_number,platform);
create index olfx_challenge_accounts_user_idx on public.olfx_challenge_accounts(user_id);
create table public.olfx_challenge_payments (
 challenge_id uuid not null, user_id uuid not null, amount numeric(20,2) not null check(amount>0),
 status text not null check(status in ('approved','paid')), paid_amount numeric(20,2) not null default 0, approved_by uuid not null references public.profiles(id),
 approved_at timestamptz not null default now(), paid_at timestamptz, payment_reference text,
 primary key(challenge_id,user_id), foreign key(challenge_id,user_id) references public.olfx_challenge_participants(challenge_id,user_id),
 check(status<>'paid' or (paid_at is not null and length(trim(payment_reference))>=5))
);
create table public.olfx_challenge_connector (
 id integer primary key check(id=1), mode text not null default 'excel' check(mode in ('excel','axi_authorized')),
 authorization_reference text not null default '', last_contact timestamptz, last_success timestamptz,
 status text not null default 'awaiting_authorization', last_error text, sync_requested_at timestamptz,
 check(mode='excel' or length(trim(authorization_reference))>=10)
);
insert into public.olfx_challenge_connector(id) values(1);
-- Nonsensitive invalidation signal for authenticated Realtime subscribers.
create table public.olfx_challenge_updates(id integer primary key check(id=1), revision bigint not null default 0, updated_at timestamptz not null default now());
insert into public.olfx_challenge_updates(id) values(1);
create function public.olfx_challenge_import(p_hash text,p_name text,p_actor uuid,p_source text,p_timezone text,p_rows jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r jsonb; v_id uuid; v_new int:=0; v_dup int:=0; v_ignored int:=0; v_count int; old public.olfx_challenge_rebates%rowtype;
begin
 if p_timezone is null or length(trim(p_timezone))<3 then raise exception 'Zona del reporte requerida'; end if;
 if jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows)<1 or jsonb_array_length(p_rows)>5000 then raise exception 'Importación de 1 a 5000 filas requerida'; end if;
 perform pg_advisory_xact_lock(82410726);
 if exists(select 1 from public.olfx_challenge_imports where file_hash=p_hash) then return jsonb_build_object('already_imported',true); end if;
 insert into public.olfx_challenge_imports(file_hash,file_name,actor,source,source_timezone) values(p_hash,p_name,p_actor,p_source,p_timezone) returning id into v_id;
 for r in select value from jsonb_array_elements(p_rows) loop
  if lower(trim(coalesce(r->>'settlement_status',''))) <> 'paid' then v_ignored:=v_ignored+1; continue; end if;
  if (r->>'closed_at') !~ '(Z|[+-][0-9]{2}:[0-9]{2})$' or r->>'closed_at' is null then raise exception 'Fecha de cierre requiere zona horaria'; end if;
  insert into public.olfx_challenge_rebates(account_number,order_id,platform,symbol,volume,closed_at,settlement_status,amount,currency,import_id)
  values(r->>'account_number',r->>'order_id',upper(r->>'platform'),r->>'symbol',(r->>'volume')::numeric,(r->>'closed_at')::timestamptz,'Paid',(r->>'amount')::numeric,r->>'currency',v_id)
  on conflict(account_number,platform,order_id,symbol,closed_at) do nothing;
  get diagnostics v_count=row_count;
  if v_count=0 then
   select * into strict old from public.olfx_challenge_rebates where account_number=r->>'account_number' and platform=upper(r->>'platform') and order_id=r->>'order_id' and symbol=r->>'symbol' and closed_at=(r->>'closed_at')::timestamptz;
   if old.amount<>(r->>'amount')::numeric or old.volume<>(r->>'volume')::numeric or old.currency<>r->>'currency' then raise exception 'Conflicto en orden %. No se guardó el archivo; requiere conciliación.',r->>'order_id'; end if;
   v_dup:=v_dup+1;
  else v_new:=v_new+1; end if;
 end loop;
 update public.olfx_challenge_imports set inserted=v_new,duplicates=v_dup,ignored=v_ignored where id=v_id;
 update public.olfx_challenge_connector set last_success=now(),last_error=null,status=case when mode='excel' then 'excel_imported' else 'synchronized' end where id=1;
 update public.olfx_challenge_updates set revision=revision+1,updated_at=now() where id=1;
 return jsonb_build_object('inserted',v_new,'duplicates',v_dup,'ignored',v_ignored);
end $$;
create function public.olfx_challenge_scores(p_challenge uuid)
returns table(user_id uuid,alias text,ranking_consent boolean,percent numeric,daily numeric,prize numeric,chart jsonb)
language sql stable security invoker set search_path='' as $$
 with daily as (
 select a.user_id,(r.closed_at at time zone 'America/Puerto_Rico')::date as trade_day,sum(r.amount) pct
 from public.olfx_challenge_rebates r join public.olfx_challenge_accounts a using(account_number,platform)
 join public.olfx_challenges c on c.id=p_challenge
 where a.verified_at is not null and r.closed_at>=c.starts_at and r.closed_at<c.ends_at
 group by a.user_id,trade_day
 ), totals as (
 select p.user_id,p.alias,p.ranking_consent,coalesce(sum(d.pct),0) pct,
 coalesce(sum(d.pct) filter(where d.trade_day=(now() at time zone 'America/Puerto_Rico')::date),0) today,
 coalesce(jsonb_agg(jsonb_build_object('day',d.trade_day,'percent',d.pct) order by d.trade_day) filter(where d.trade_day is not null),'[]') chart
 from public.olfx_challenge_participants p left join daily d on d.user_id=p.user_id
 where p.challenge_id=p_challenge and not p.excluded group by p.user_id,p.alias,p.ranking_consent
 ) select t.user_id,t.alias,t.ranking_consent,t.pct,t.today,
 coalesce((select case when c.prize_mode='cumulative' then sum((j->>'prize')::numeric) else max((j->>'prize')::numeric) end
 from public.olfx_challenges c cross join lateral jsonb_array_elements(c.tiers) j where c.id=p_challenge and (j->>'percent')::numeric<=t.pct group by c.prize_mode),0),t.chart from totals t;
$$;
create function public.olfx_challenge_payment(p_challenge uuid,p_user uuid,p_actor uuid,p_action text,p_reference text default '')
returns jsonb language plpgsql security invoker set search_path='' as $$
declare c public.olfx_challenges%rowtype; v_prize numeric; pay public.olfx_challenge_payments%rowtype;
begin
 perform pg_advisory_xact_lock(82410726);
 select * into strict c from public.olfx_challenges where id=p_challenge for update;
 if length(trim(c.approval_reference))<10 then raise exception 'Falta aprobación escrita de Axi'; end if;
 if now()<c.ends_at then raise exception 'Espera al cierre de la competencia'; end if;
 select prize into v_prize from public.olfx_challenge_scores(p_challenge) where user_id=p_user;
 if coalesce(v_prize,0)<=0 then raise exception 'Participante sin premio elegible'; end if;
 select * into pay from public.olfx_challenge_payments where challenge_id=p_challenge and user_id=p_user for update;
 if coalesce(pay.paid_amount,0)>=v_prize then return jsonb_build_object('already_paid',true); end if;
 if p_action='approve' then
 insert into public.olfx_challenge_payments(challenge_id,user_id,amount,status,approved_by) values(p_challenge,p_user,v_prize-coalesce(pay.paid_amount,0),'approved',p_actor)
 on conflict(challenge_id,user_id) do update set amount=excluded.amount,status='approved',approved_by=p_actor,approved_at=now();
 elsif p_action='paid' then
 if pay.status is distinct from 'approved' or pay.amount<>v_prize-coalesce(pay.paid_amount,0) then raise exception 'Aprueba el importe actualizado antes de registrar el pago'; end if;
 update public.olfx_challenge_payments set status='paid',paid_amount=paid_amount+amount,paid_at=now(),payment_reference=p_reference where challenge_id=p_challenge and user_id=p_user;
 else raise exception 'Acción inválida'; end if;
 return jsonb_build_object('ok',true,'amount',v_prize);
end $$;
create table public.olfx_challenge_audit(id bigint generated always as identity primary key, actor uuid references public.profiles(id), action text not null, details jsonb not null default '{}', created_at timestamptz not null default now());
create function public.olfx_challenge_guard() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if exists(select 1 from public.olfx_challenge_payments where challenge_id=old.id) and
 (new.starts_at<>old.starts_at or new.ends_at<>old.ends_at or new.tiers<>old.tiers or new.prize_mode<>old.prize_mode) then raise exception 'Fechas y metas bloqueadas por premios aprobados'; end if;
 return new;
end $$;
create trigger challenge_guard before update on public.olfx_challenges for each row execute function public.olfx_challenge_guard();
revoke all on function public.olfx_challenge_guard() from public,anon,authenticated;
create function public.olfx_challenge_ledger(p_challenge uuid)
returns table(account_number text,platform text,rebate numeric,trade_count bigint)
language sql stable security invoker set search_path='' as $$
 select r.account_number,r.platform,sum(r.amount),count(*) from public.olfx_challenge_rebates r join public.olfx_challenges c on c.id=p_challenge
 where r.closed_at>=c.starts_at and r.closed_at<c.ends_at group by r.account_number,r.platform order by sum(r.amount) desc;
$$;
revoke all on function public.olfx_challenge_ledger(uuid) from public,anon,authenticated;
grant execute on function public.olfx_challenge_ledger(uuid) to service_role;
-- Only the server can call financial functions; all use invoker privileges.
revoke all on function public.olfx_challenge_import(text,text,uuid,text,text,jsonb), public.olfx_challenge_scores(uuid),public.olfx_challenge_payment(uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.olfx_challenge_import(text,text,uuid,text,text,jsonb), public.olfx_challenge_scores(uuid),public.olfx_challenge_payment(uuid,uuid,uuid,text,text) to service_role;
do $$ declare t text; begin
 foreach t in array array['olfx_challenges','olfx_challenge_accounts','olfx_challenge_participants','olfx_challenge_imports','olfx_challenge_rebates','olfx_challenge_payments','olfx_challenge_connector','olfx_challenge_updates','olfx_challenge_audit'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from anon,authenticated',t);
 execute format('grant all on public.%I to service_role',t);
 end loop;
end $$;
grant select on public.olfx_challenge_updates to authenticated;
create policy challenge_read on public.olfx_challenges for select to authenticated using(active or (select private.is_olon_admin()));
create policy challenge_updates_read on public.olfx_challenge_updates for select to authenticated using((select auth.uid()) is not null);
alter publication supabase_realtime add table public.olfx_challenge_updates;
-- Half-open windows; local end is midnight after the final date.
insert into public.olfx_challenges(name,starts_at,ends_at,rules) values
('OLFX Christmas Challenge · Semana 1','2026-12-07T00:00:00-04:00','2026-12-12T00:00:00-04:00','Solo Settled Rebates Paid, USD. $1 recibido = 1%. No es rentabilidad ni lotaje. Premios sujetos a verificación y aprobación de Axi.'),
('OLFX Christmas Challenge · Semana 2','2026-12-14T00:00:00-04:00','2026-12-19T00:00:00-04:00','Solo Settled Rebates Paid, USD. $1 recibido = 1%. No es rentabilidad ni lotaje. Premios sujetos a verificación y aprobación de Axi.'),
('OLFX Christmas Challenge · Semana 3','2026-12-21T00:00:00-04:00','2026-12-26T00:00:00-04:00','Solo Settled Rebates Paid, USD. $1 recibido = 1%. No es rentabilidad ni lotaje. Premios sujetos a verificación y aprobación de Axi.'),
('OLFX Christmas Challenge · Semana 4','2026-12-28T00:00:00-04:00','2027-01-01T00:00:00-04:00','Solo Settled Rebates Paid, USD. $1 recibido = 1%. No es rentabilidad ni lotaje. Premios sujetos a verificación y aprobación de Axi.');
