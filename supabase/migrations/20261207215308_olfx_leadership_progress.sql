alter table public.access_requests add column if not exists approved_student_id uuid;
update public.access_requests r set approved_student_id=p.id from public.profiles p where r.status='processed' and r.referrer_id is not null and r.approved_student_id is null and p.role='student' and lower(p.email)=lower(r.email) and (select count(*) from public.profiles q where lower(q.email)=lower(r.email))=1;
create table public.olfx_leadership_groups (
 id uuid primary key default gen_random_uuid(),
 leader_id uuid not null unique,
 name text not null check(char_length(trim(name)) between 3 and 80),
 starts_at timestamptz not null default now(),
 created_by uuid not null
);
create unique index olfx_leadership_group_name_unique on public.olfx_leadership_groups(lower(trim(name)));
alter table public.olfx_leadership_groups enable row level security;
revoke all on public.olfx_leadership_groups from public,anon,authenticated;
grant select,insert,update on public.olfx_leadership_groups to service_role;
create or replace function public.olfx_leadership_snapshot()
returns jsonb language sql stable security invoker set search_path='' as $$
with recursive
 students as (
  select p.id,p.full_name,p.status,c.code,(p.status='active' and coalesce(t.expires_at>now(),false)) as active
  from public.profiles p left join public.olon_license_terms t on t.student_id=p.id left join public.olfx_referral_codes c on c.student_id=p.id where p.role='student'
 ),
 edges as (
  select distinct on (r.approved_student_id) r.referrer_id as parent,r.approved_student_id as child,r.processed_at as joined
  from public.access_requests r join students s on s.id=r.approved_student_id join students a on a.id=r.referrer_id
  where r.status='processed' and r.referrer_id<>r.approved_student_id
  order by r.approved_student_id,r.processed_at,r.id
 ),
 tree as (
  select g.id as gid,g.leader_id as member,array[g.leader_id] as path,g.starts_at as joined,0 as depth from public.olfx_leadership_groups g
  union all
  select t.gid,e.child,t.path||e.child,greatest(t.joined,e.joined),t.depth+1 from tree t join edges e on e.parent=t.member where not e.child=any(t.path) and t.depth<100
 ),
 members as (select gid,member,min(depth) as depth,min(joined) as joined from tree group by gid,member),
 stats as (
  select g.id,g.leader_id,g.name,g.starts_at,s.full_name,s.code,coalesce(s.active,false) as leader_active,
   count(m.member) filter(where m.depth=1 and st.active) as direct_active,
   count(m.member) filter(where m.depth>0 and st.active) as network_active,
   coalesce(jsonb_agg(jsonb_build_object('id',st.id,'name',st.full_name,'active',st.active,'depth',m.depth) order by m.depth,st.full_name) filter(where m.depth>0 and st.id is not null),'[]') as members
  from public.olfx_leadership_groups g left join students s on s.id=g.leader_id left join members m on m.gid=g.id left join students st on st.id=m.member group by g.id,s.full_name,s.code,s.active
 ),
 periods as (
 select g.id as gid,i as stage,(g.starts_at at time zone 'America/Puerto_Rico'+make_interval(months=>3*(i-1))) at time zone 'America/Puerto_Rico' as starts,(g.starts_at at time zone 'America/Puerto_Rico'+make_interval(months=>3*i)) at time zone 'America/Puerto_Rico' as ends
 from public.olfx_leadership_groups g cross join generate_series(1,3) i
 ),
 amounts as (
 select p.gid,p.stage,p.starts,p.ends,coalesce(sum(r.amount),0) as amount
 from periods p left join members m on m.gid=p.gid left join students s on s.id=m.member and s.active
 left join public.olfx_challenge_accounts a on a.user_id=s.id
 left join public.olfx_challenge_rebates r on r.account_number=a.account_number and r.platform=a.platform and r.settlement_status='Paid' and r.currency='USD' and r.closed_at>=greatest(p.starts,m.joined) and r.closed_at<least(p.ends,now())
 group by p.gid,p.stage,p.starts,p.ends
 ),
 metrics as (
 select s.*,a1.amount as rising_volume,a2.amount as elite_volume,a3.amount as master_volume,
 a1.ends as rising_end,a2.ends as elite_end,a3.ends as master_end,
 (s.leader_active and s.direct_active>=3 and a1.amount>=500 and now()>=a1.ends) as rising_ready
 from stats s join amounts a1 on a1.gid=s.id and a1.stage=1 join amounts a2 on a2.gid=s.id and a2.stage=2 join amounts a3 on a3.gid=s.id and a3.stage=3
 ),
 elite as (
 select m.*, (select count(*) from edges e join metrics child on child.leader_id=e.child where e.parent=m.leader_id and child.rising_ready) as rising_leaders
 from metrics m
 ),
 elite_ready as (
 select e.*, (e.rising_ready and e.network_active>=8 and e.direct_active>=3 and e.rising_leaders>=1 and e.elite_volume>=1000 and now()>=e.elite_end) as elite_ready from elite e
 ),
 master as (
 select e.*, (select count(*) from edges edge join elite_ready child on child.leader_id=edge.child where edge.parent=e.leader_id and child.elite_ready) as elite_leaders from elite_ready e
 )
 select jsonb_build_object('groups',coalesce((select jsonb_agg(to_jsonb(m)||jsonb_build_object('master_ready',m.elite_ready and m.network_active>=21 and m.direct_active>=5 and m.elite_leaders>=2 and m.master_volume>=2000 and now()>=m.master_end) order by m.name) from master m),'[]'),
 'students',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',full_name,'active',active) order by full_name) from students),'[]'),
 'last_sync',(select last_success from public.olfx_challenge_connector where id=1),'as_of',now());
$$;
revoke all on function public.olfx_leadership_snapshot() from public,anon,authenticated;
grant execute on function public.olfx_leadership_snapshot() to service_role;;
