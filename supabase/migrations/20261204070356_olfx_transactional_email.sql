-- Additive rollout. Existing accounts, codes, terms and approval RPCs are untouched.
create table private.olfx_email_settings (
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false,
 pin_enabled boolean not null default false
);
insert into private.olfx_email_settings default values;
create table private.olfx_email_challenges (
 email text primary key, id uuid not null unique,
 pin_hash text not null, expires_at timestamptz not null, sent_at timestamptz not null,
 attempts integer not null default 0, verified boolean not null default false,
 proof_hash text, proof_expires_at timestamptz, consumed_at timestamptz
);
create table private.olfx_email_rate (
 ip_hash text not null, requested_at timestamptz not null default now()
);
create index on private.olfx_email_rate(ip_hash,requested_at);
create table private.olfx_email_outbox (
 id uuid primary key default gen_random_uuid(), event_key text not null unique,
 kind text not null check(kind in ('welcome','payment_license','expiry')),
 student_id uuid not null references public.profiles(id) on delete cascade,
 recipient text not null, full_name text not null, payload jsonb not null default '{}',
 status text not null default 'queued' check(status in ('queued','sending','sent','review','cancelled')),
 created_at timestamptz not null default now(), available_at timestamptz not null default now(),
 attempts integer not null default 0, first_attempt_at timestamptz, lease_until timestamptz,
 lease_token uuid, provider_id text, last_error text, sent_at timestamptz,
 license_issued_at timestamptz, license_id uuid references public.olon_licenses(id) on delete set null
);
create index on private.olfx_email_outbox(status,available_at);
create table private.olfx_email_budget (
 id uuid primary key, reserved_at timestamptz not null default now()
);
create index on private.olfx_email_budget(reserved_at);
alter table private.olfx_email_settings enable row level security;
alter table private.olfx_email_challenges enable row level security;
alter table private.olfx_email_rate enable row level security;
alter table private.olfx_email_outbox enable row level security;
alter table private.olfx_email_budget enable row level security;
revoke all on private.olfx_email_settings,private.olfx_email_challenges,private.olfx_email_rate,private.olfx_email_outbox,private.olfx_email_budget from public,anon,authenticated;
grant usage on schema private to service_role;
grant all on private.olfx_email_settings,private.olfx_email_challenges,private.olfx_email_rate,private.olfx_email_outbox,private.olfx_email_budget to service_role;

create function public.olfx_email_config() returns jsonb language sql security invoker set search_path='' as $$
 select jsonb_build_object('enabled',enabled,'pin_enabled',pin_enabled) from private.olfx_email_settings where singleton;
$$;
-- Reservation is serialized: concurrent callers cannot overspend the API budget.
-- SMTP Auth shares Resend's provider quota; Resend is the final quota authority.
create function public.olfx_email_reserve(p_id uuid) returns boolean language plpgsql security invoker set search_path='' as $$
begin
 perform pg_advisory_xact_lock(720604030);
 if exists(select 1 from private.olfx_email_budget where id=p_id) then return true; end if;
 if (select count(*) from private.olfx_email_budget where reserved_at>=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC')>=100
 or (select count(*) from private.olfx_email_budget where reserved_at>=date_trunc('month',now() at time zone 'UTC') at time zone 'UTC')>=3000 then return false; end if;
 insert into private.olfx_email_budget(id) values(p_id);
 return true;
end; $$;

create function public.olfx_pin_start(p_email text,p_id uuid,p_hash text,p_ip_hash text) returns jsonb language plpgsql security invoker set search_path='' as $$
declare last_send timestamptz;
begin
 if not exists(select 1 from private.olfx_email_settings where enabled and pin_enabled) then return jsonb_build_object('disabled',true); end if;
 perform pg_advisory_xact_lock(hashtextextended(p_email,720604));
 perform pg_advisory_xact_lock(hashtextextended(p_ip_hash,720605));
 select sent_at into last_send from private.olfx_email_challenges where email=p_email;
 if last_send>now()-interval '60 seconds' then return jsonb_build_object('retry_after',ceil(extract(epoch from last_send+interval '60 seconds'-now()))); end if;
 if (select count(*) from private.olfx_email_rate where ip_hash=p_ip_hash and requested_at>now()-interval '15 minutes')>=5 then return jsonb_build_object('retry_after',900); end if;
 if not public.olfx_email_reserve(p_id) then return jsonb_build_object('quota',true); end if;
 insert into private.olfx_email_rate(ip_hash) values(p_ip_hash);
 insert into private.olfx_email_challenges(email,id,pin_hash,expires_at,sent_at) values(p_email,p_id,p_hash,now()+interval '5 minutes',now())
 on conflict(email) do update set id=excluded.id,pin_hash=excluded.pin_hash,expires_at=excluded.expires_at,sent_at=excluded.sent_at,attempts=0,verified=false,proof_hash=null,proof_expires_at=null,consumed_at=null;
 return jsonb_build_object('ok',true,'expires_in',300,'retry_after',60);
end; $$;
create function public.olfx_pin_verify(p_email text,p_id uuid,p_hash text,p_proof_hash text) returns jsonb language plpgsql security invoker set search_path='' as $$
declare c private.olfx_email_challenges;
begin
 select * into c from private.olfx_email_challenges where email=p_email for update;
 if not found or c.id<>p_id or c.expires_at<=now() or c.attempts>=5 or c.verified then return jsonb_build_object('ok',false); end if;
 update private.olfx_email_challenges set attempts=attempts+1 where email=p_email;
 if c.pin_hash<>p_hash then return jsonb_build_object('ok',false); end if;
 update private.olfx_email_challenges set verified=true,proof_hash=p_proof_hash,proof_expires_at=now()+interval '10 minutes' where email=p_email;
 return jsonb_build_object('ok',true);
end; $$;
create function public.olfx_submit_verified_request(p_email text,p_name text,p_ip_hash text,p_proof_hash text) returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 perform 1 from private.olfx_email_challenges where email=p_email and verified and proof_hash=p_proof_hash and proof_expires_at>now() and consumed_at is null for update;
 if not found then return jsonb_build_object('ok',false,'error','Verifica tu correo con un código nuevo.'); end if;
 if exists(select 1 from public.profiles where lower(email)=p_email) or exists(select 1 from public.access_requests where email=p_email and status='pending') then
  update private.olfx_email_challenges set consumed_at=now() where email=p_email;
  return jsonb_build_object('ok',true);
 end if;
 insert into public.access_requests(full_name,email,ip_hash) values(p_name,p_email,p_ip_hash);
 update private.olfx_email_challenges set consumed_at=now() where email=p_email;
 return jsonb_build_object('ok',true);
end; $$;

-- Triggers never call external APIs, and never turn a mail failure into a failed approval.
create function private.olfx_queue_profile_email() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from private.olfx_email_settings where enabled) then return new; end if;
 if new.role='student' and new.status in ('active','approved') and (TG_OP='INSERT' or old.status not in ('active','approved')) then
  insert into private.olfx_email_outbox(event_key,kind,student_id,recipient,full_name)
  values('welcome:'||new.id,'welcome',new.id,new.email,new.full_name) on conflict(event_key) do nothing;
 end if;
 return new;
exception when others then raise warning 'OLFX email queue failed: %',SQLSTATE; return new;
end; $$;
create trigger olfx_email_profile after insert or update of status on public.profiles for each row execute function private.olfx_queue_profile_email();
create function private.olfx_queue_payment_email() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='confirmed' and old.status is distinct from new.status and exists(select 1 from private.olfx_email_settings where enabled) then
  insert into private.olfx_email_outbox(event_key,kind,student_id,recipient,full_name,payload)
  select 'receipt:'||new.id,'payment_license',p.id,p.email,p.full_name,jsonb_build_object('receipt_id',new.id)
  from public.profiles p where p.id=new.student_id and p.role='student'
  on conflict(event_key) do nothing;
 end if;
 return new;
exception when others then raise warning 'OLFX payment email queue failed: %',SQLSTATE; return new;
end; $$;
create trigger olfx_email_payment after update of status on public.olon_vip_receipts for each row execute function private.olfx_queue_payment_email();

create function public.olfx_email_reminders() returns integer language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
 if not exists(select 1 from private.olfx_email_settings where enabled) then return 0; end if;
 insert into private.olfx_email_outbox(event_key,kind,student_id,recipient,full_name,payload)
 select 'expiry:'||p.id||':'||d.due||':'||(d.due-(now() at time zone 'America/Puerto_Rico')::date),'expiry',p.id,p.email,p.full_name,jsonb_build_object('due',d.due,'days',d.due-(now() at time zone 'America/Puerto_Rico')::date)
 from public.profiles p left join public.olon_license_terms t on t.student_id=p.id
 cross join lateral (select coalesce((t.expires_at at time zone 'America/Puerto_Rico')::date,p.next_payment_date) as due) d
 where p.role='student' and p.status in ('active','approved') and d.due-(now() at time zone 'America/Puerto_Rico')::date in (3,1,0)
 on conflict(event_key) do nothing;
 get diagnostics n=row_count;
 delete from private.olfx_email_challenges where sent_at<now()-interval '1 day';
 delete from private.olfx_email_rate where requested_at<now()-interval '1 day';
 delete from private.olfx_email_budget where reserved_at<now()-interval '62 days';
 return n;
end; $$;
create function public.olfx_email_claim() returns jsonb language plpgsql security invoker set search_path='' as $$
declare j private.olfx_email_outbox;
begin
 if not exists(select 1 from private.olfx_email_settings where enabled) then return null; end if;
 update private.olfx_email_outbox set status='review',last_error='Idempotency window elapsed' where status in ('queued','sending') and first_attempt_at<now()-interval '23 hours';
 select * into j from private.olfx_email_outbox where (status='queued' and available_at<=now() or status='sending' and lease_until<now()) order by case kind when 'payment_license' then 0 when 'welcome' then 1 else 2 end,created_at for update skip locked limit 1;
 if not found then return null; end if;
 if not public.olfx_email_reserve(j.id) then return null; end if;
 update private.olfx_email_outbox set status='sending',attempts=attempts+1,first_attempt_at=coalesce(first_attempt_at,now()),lease_until=now()+interval '5 minutes',lease_token=gen_random_uuid() where id=j.id returning * into j;
 return to_jsonb(j);
end; $$;
create function public.olfx_email_finish(p_id uuid,p_lease uuid,p_provider_id text,p_error text,p_review boolean default false) returns boolean language plpgsql security invoker set search_path='' as $$
begin
 update private.olfx_email_outbox set status=case when p_provider_id is not null then 'sent' when p_review then 'review' else 'queued' end,
 provider_id=p_provider_id,last_error=left(p_error,120),sent_at=case when p_provider_id is not null then now() end,
 available_at=now()+interval '10 minutes',lease_until=null,lease_token=null
 where id=p_id and lease_token=p_lease and status='sending';
 return found;
end; $$;
-- A confirmed receipt is the authority. Browser-supplied amounts or payment flags never issue licenses.
create function public.olfx_issue_paid_license(p_job uuid,p_lease uuid,p_hash text,p_hint text,p_ciphertext text,p_nonce text,p_days integer) returns jsonb language plpgsql security invoker set search_path='' as $$
declare j private.olfx_email_outbox; r public.olon_vip_receipts; l public.olon_licenses; days integer;
begin
 select * into j from private.olfx_email_outbox where id=p_job and lease_token=p_lease and status='sending' for update;
 if not found or j.kind<>'payment_license' then raise exception 'Invalid payment job'; end if;
 if j.license_issued_at is not null and j.license_id is null then raise exception 'Issued license was removed'; end if;
 if j.license_id is not null then select * into l from public.olon_licenses where id=j.license_id; return to_jsonb(l); end if;
 select * into r from public.olon_vip_receipts where id=(j.payload->>'receipt_id')::uuid and student_id=j.student_id and status='confirmed' for update;
 if not found or r.reviewed_at is null then raise exception 'Payment is not confirmed'; end if;
 days=r.next_payment_date-(r.reviewed_at at time zone 'America/Puerto_Rico')::date;
 if days not between 1 and 365 or days is distinct from p_days then raise exception 'Payment duration requires review'; end if;
 insert into public.olon_licenses(code_hash,code_hint,duration_days,issued_to,code_ciphertext,code_nonce)
 values(p_hash,p_hint,days,j.student_id,p_ciphertext,p_nonce) returning * into l;
 insert into public.olon_license_audit(license_id,event_type,student_id) values(l.id,'generated',j.student_id);
 update private.olfx_email_outbox set license_id=l.id,license_issued_at=now() where id=j.id;
 return to_jsonb(l);
end; $$;

revoke all on function public.olfx_email_config(),public.olfx_email_reserve(uuid),public.olfx_pin_start(text,uuid,text,text),public.olfx_pin_verify(text,uuid,text,text),public.olfx_submit_verified_request(text,text,text,text),public.olfx_email_reminders(),public.olfx_email_claim(),public.olfx_email_finish(uuid,uuid,text,text,boolean),public.olfx_issue_paid_license(uuid,uuid,text,text,text,text,integer) from public,anon,authenticated;
grant execute on function public.olfx_email_config(),public.olfx_email_reserve(uuid),public.olfx_pin_start(text,uuid,text,text),public.olfx_pin_verify(text,uuid,text,text),public.olfx_submit_verified_request(text,text,text,text),public.olfx_email_reminders(),public.olfx_email_claim(),public.olfx_email_finish(uuid,uuid,text,text,boolean),public.olfx_issue_paid_license(uuid,uuid,text,text,text,text,integer) to service_role;
revoke all on function private.olfx_queue_profile_email(),private.olfx_queue_payment_email() from public,anon,authenticated;
create function public.olfx_paid_license_details(p_job uuid,p_lease uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare days integer;
begin
 select r.next_payment_date-(r.reviewed_at at time zone 'America/Puerto_Rico')::date into days
 from private.olfx_email_outbox j join public.olon_vip_receipts r on r.id=(j.payload->>'receipt_id')::uuid and r.student_id=j.student_id
 where j.id=p_job and j.lease_token=p_lease and j.status='sending' and j.kind='payment_license' and r.status='confirmed';
 if days is null or days not between 1 and 365 then raise exception 'Payment requires review'; end if;
 return jsonb_build_object('days',days);
end; $$;
create function public.olfx_email_reminder_current(p_job uuid,p_lease uuid) returns boolean language sql security invoker set search_path='' as $$
 select exists(select 1 from private.olfx_email_outbox j join public.profiles p on p.id=j.student_id left join public.olon_license_terms t on t.student_id=p.id
 where j.id=p_job and j.lease_token=p_lease and j.kind='expiry' and j.status='sending' and p.status in ('active','approved')
 and coalesce((t.expires_at at time zone 'America/Puerto_Rico')::date,p.next_payment_date)::text=j.payload->>'due'
 and (j.payload->>'due')::date-(now() at time zone 'America/Puerto_Rico')::date=(j.payload->>'days')::int);
$$;
revoke all on function public.olfx_paid_license_details(uuid,uuid),public.olfx_email_reminder_current(uuid,uuid) from public,anon,authenticated;
grant execute on function public.olfx_paid_license_details(uuid,uuid),public.olfx_email_reminder_current(uuid,uuid) to service_role;
-- pg_cron is already installed in this project. The secret is supplied only after setup.
create function private.olfx_dispatch_email_worker() returns void language plpgsql security definer set search_path='' as $$
declare token text;
begin
 if not exists(select 1 from private.olfx_email_settings where enabled) then return; end if;
 select decrypted_secret into token from vault.decrypted_secrets where name='olfx_email_worker_secret' limit 1;
 if token is null then return; end if;
 perform net.http_post(url:='https://xanhhfashgkyrvphprts.supabase.co/functions/v1/olfx-email-worker',headers:=jsonb_build_object('Authorization','Bearer '||token,'Content-Type','application/json'),body:='{}'::jsonb,timeout_milliseconds:=20000);
end; $$;
revoke all on function private.olfx_dispatch_email_worker() from public,anon,authenticated;
select cron.schedule('olfx-transactional-email','* * * * *','select private.olfx_dispatch_email_worker()');
create function public.olfx_email_recipient_current(p_job uuid,p_lease uuid) returns boolean language sql security invoker set search_path='' as $$
 select exists(select 1 from private.olfx_email_outbox j join public.profiles p on p.id=j.student_id
 where j.id=p_job and j.lease_token=p_lease and j.status='sending' and p.role='student' and p.status in ('active','approved') and lower(p.email)=lower(j.recipient));
$$;
revoke all on function public.olfx_email_recipient_current(uuid,uuid) from public,anon,authenticated;
grant execute on function public.olfx_email_recipient_current(uuid,uuid) to service_role;
