alter table public.olfx_leadership_groups add column if not exists parent_group_id uuid references public.olfx_leadership_groups(id) on delete restrict;
create or replace function public.olfx_leadership_save_group(p_actor uuid,p_leader uuid,p_name text,p_parent uuid,p_group uuid default null)
returns uuid language plpgsql security invoker set search_path='' as $$
declare result uuid; begin
 perform pg_advisory_xact_lock(82419013);
 if not exists(select 1 from public.profiles where id=p_actor and role='admin' and status='active') then raise exception 'Admin required'; end if;
 if p_group is not null then
  if not exists(select 1 from public.olfx_leadership_groups where id=p_group) then raise exception 'Group not found'; end if;
  if p_parent=p_group or exists(with recursive children as (select id from public.olfx_leadership_groups where parent_group_id=p_group union select g.id from public.olfx_leadership_groups g join children c on g.parent_group_id=c.id) select 1 from children where id=p_parent) then raise exception 'Circular hierarchy'; end if;
  update public.olfx_leadership_groups set parent_group_id=p_parent where id=p_group returning id into result;
 else
  if not exists(select 1 from public.profiles where id=p_leader and role='student' and status='active') then raise exception 'Invalid leader'; end if;
  insert into public.olfx_leadership_groups(leader_id,name,created_by,parent_group_id) values(p_leader,trim(p_name),p_actor,p_parent) returning id into result;
 end if;
 return result;
end $$;
revoke all on function public.olfx_leadership_save_group(uuid,uuid,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.olfx_leadership_save_group(uuid,uuid,text,uuid,uuid) to service_role;
create or replace function olfx_referral_private.capture_approved_student() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.status='processed' and old.status='pending' and new.referrer_id is not null and new.approved_student_id is null then
  select p.id into new.approved_student_id from public.profiles p where p.role='student' and lower(p.email)=lower(new.email) and (select count(*) from public.profiles q where lower(q.email)=lower(new.email))=1;
 end if;
 return new;
end $$;
drop trigger if exists olfx_capture_approved_student on public.access_requests;
create trigger olfx_capture_approved_student before update of status on public.access_requests for each row execute function olfx_referral_private.capture_approved_student();;
