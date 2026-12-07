alter table public.olfx_leadership_groups add column if not exists cover_data text check(cover_data is null or (length(cover_data)<=200000 and cover_data ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$'));
create or replace function public.olfx_leadership_member_progress(p_group uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
with recursive
 g as (select * from public.olfx_leadership_groups where id=p_group),
 students as (
 select p.id,p.full_name,(p.status='active' and coalesce(t.expires_at>now(),false)) active
 from public.profiles p left join public.olon_license_terms t on t.student_id=p.id where p.role='student'
 ),
 edges as (
 select distinct on (r.approved_student_id) r.referrer_id parent,r.approved_student_id child,r.processed_at joined
 from public.access_requests r join students s on s.id=r.approved_student_id join students a on a.id=r.referrer_id
 where r.status='processed' and r.referrer_id<>r.approved_student_id
 order by r.approved_student_id,r.processed_at,r.id
 ),
 tree as (
 select g.leader_id member,array[g.leader_id] path,g.starts_at joined,0 depth from g
 union all
 select e.child,t.path||e.child,greatest(t.joined,e.joined),t.depth+1 from tree t join edges e on e.parent=t.member where not e.child=any(t.path) and t.depth<100
 ),
 members as (select member,min(depth) depth,min(joined) joined from tree group by member),
 periods as (
 select i stage,(g.starts_at at time zone 'America/Puerto_Rico'+make_interval(months=>3*(i-1))) at time zone 'America/Puerto_Rico' starts,(g.starts_at at time zone 'America/Puerto_Rico'+make_interval(months=>3*i)) at time zone 'America/Puerto_Rico' ends
 from g cross join generate_series(1,3) i
 ),
 scores as (
 select s.id,s.full_name,m.depth,p.stage,coalesce(sum(r.amount),0) pct
 from members m join students s on s.id=m.member and s.active cross join periods p
 left join public.olfx_challenge_accounts a on a.user_id=s.id
 left join public.olfx_challenge_rebates r on r.account_number=a.account_number and r.platform=a.platform and r.settlement_status='Paid' and r.currency='USD' and r.closed_at>=greatest(p.starts,m.joined) and r.closed_at<least(p.ends,now())
 group by s.id,s.full_name,m.depth,p.stage
 ),
 grouped as (select id,full_name,depth,jsonb_object_agg(stage,pct) as percent from scores group by id,full_name,depth)
 select coalesce(jsonb_agg(jsonb_build_object('name',full_name,'depth',depth,'percent',percent) order by depth,full_name),'[]') from grouped;
$$;
revoke all on function public.olfx_leadership_member_progress(uuid) from public,anon,authenticated;
grant execute on function public.olfx_leadership_member_progress(uuid) to service_role;;
