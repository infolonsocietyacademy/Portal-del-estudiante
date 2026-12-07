create schema if not exists olfx_referral_private;
revoke all on schema olfx_referral_private from public, anon, authenticated;
create table public.olfx_referral_codes (
  student_id uuid primary key,
  code text not null unique check (code ~ '^[a-z][a-z0-9]{1,34}@olfx$'),
  created_at timestamptz not null default now()
);
alter table public.olfx_referral_codes enable row level security;
revoke all on public.olfx_referral_codes from public, anon, authenticated;
grant select on public.olfx_referral_codes to authenticated;
grant select, insert on public.olfx_referral_codes to service_role;
create policy olfx_referral_read_own on public.olfx_referral_codes for select to authenticated using ((select auth.uid()) = student_id);
alter table public.access_requests add column referral_code text, add column referrer_id uuid, add column referrer_name text;
alter table public.access_requests add constraint olfx_referral_consistent check (
 (referral_code is null and referrer_id is null and referrer_name is null) or
 (referral_code is not null and referrer_id is not null and referrer_name is not null));
create index olfx_referral_requests_idx on public.access_requests (referral_code, created_at desc) where referral_code is not null;
create function olfx_referral_private.assign_code(p_id uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare base text; candidate text; n integer := 1; suffix text;
begin
 if exists(select 1 from public.olfx_referral_codes where student_id=p_id) then return; end if;
 base := regexp_replace(lower(translate(split_part(regexp_replace(btrim(coalesce(p_name,'')), '[[:space:]]+', ' ', 'g'),' ',1),
 'ÁÀÄÂÃÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑÇáàäâãéèëêíìïîóòöôõúùüûñç','AAAAAEEEEIIIIOOOOOUUUUNCaaaaaeeeeiiiiooooouuuunc')), '[^a-z0-9]', '', 'g');
 base := regexp_replace(base,'^[0-9]+','');
 if length(base)<2 then base:='trader'; end if;
 loop
  suffix:=case when n=1 then '' else n::text end;
  candidate:=left(base,35-length(suffix))||suffix||'@olfx';
  insert into public.olfx_referral_codes(student_id,code) values(p_id,candidate) on conflict do nothing;
  if exists(select 1 from public.olfx_referral_codes where student_id=p_id) then return; end if;
  n:=n+1;
 end loop;
end $$;
revoke all on function olfx_referral_private.assign_code(uuid,text) from public,anon,authenticated;
create function olfx_referral_private.profile_code_trigger() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
 if new.role='student' then perform olfx_referral_private.assign_code(new.id,new.full_name); end if;
 return new;
end $$;
revoke all on function olfx_referral_private.profile_code_trigger() from public,anon,authenticated;
create trigger olfx_referral_profile_code after insert or update of role, status on public.profiles
for each row execute function olfx_referral_private.profile_code_trigger();
do $$ declare p record; begin
 for p in select id,full_name from public.profiles where role='student' order by created_at,id loop
  perform olfx_referral_private.assign_code(p.id,p.full_name);
 end loop;
end $$;
