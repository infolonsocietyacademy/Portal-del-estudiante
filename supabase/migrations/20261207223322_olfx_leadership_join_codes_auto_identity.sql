create table public.olfx_leadership_memberships (
 student_id uuid primary key, group_id uuid not null references public.olfx_leadership_groups(id) on delete restrict,
 sponsor_id uuid not null, joined_at timestamptz not null default now(), check(student_id<>sponsor_id)
);
alter table public.olfx_leadership_memberships enable row level security;
revoke all on public.olfx_leadership_memberships from public,anon,authenticated;
grant select,insert on public.olfx_leadership_memberships to service_role;
create or replace view public.olfx_leadership_edges with (security_invoker=true) as
 select distinct on (child) parent,child,joined from (
 select r.referrer_id parent,r.approved_student_id child,r.processed_at joined,0 priority,r.id tie
 from public.access_requests r where r.status='processed' and r.approved_student_id is not null and r.referrer_id is not null and r.referrer_id<>r.approved_student_id
 union all select sponsor_id,student_id,joined_at,1,group_id from public.olfx_leadership_memberships
 ) e order by child,priority,joined,tie;
revoke all on public.olfx_leadership_edges from public,anon,authenticated;
grant select on public.olfx_leadership_edges to service_role;
create or replace function public.olfx_leadership_join(p_student uuid,p_code text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare g record; existing uuid; begin
 perform pg_advisory_xact_lock(82419013);
 if not exists(select 1 from public.profiles p join public.olon_license_terms t on t.student_id=p.id where p.id=p_student and p.role='student' and p.status='active' and t.expires_at>now()) then return jsonb_build_object('error','Necesitas una licencia vigente.'); end if;
 select x.id,x.leader_id,x.name into g from public.olfx_leadership_groups x join public.olfx_referral_codes c on c.student_id=x.leader_id join public.profiles p on p.id=x.leader_id join public.olon_license_terms t on t.student_id=p.id where c.code=lower(trim(p_code)) and p.role='student' and p.status='active' and t.expires_at>now();
 if not found then return jsonb_build_object('error','Código de grupo no disponible.'); end if;
 if g.leader_id=p_student then return jsonb_build_object('error','No puedes usar tu propio código.'); end if;
 select parent into existing from public.olfx_leadership_edges where child=p_student;
 if existing is not null then
  if existing=g.leader_id then return jsonb_build_object('ok',true,'group',g.name); end if;
  return jsonb_build_object('error','Ya perteneces a otro líder. Contacta a administración.');
 end if;
 if exists(with recursive descendants as (select p_student as id union select e.child from public.olfx_leadership_edges e join descendants d on e.parent=d.id) select 1 from descendants where id=g.leader_id) then return jsonb_build_object('error','No se permite una jerarquía circular.'); end if;
 insert into public.olfx_leadership_memberships(student_id,group_id,sponsor_id) values(p_student,g.id,g.leader_id);
 return jsonb_build_object('ok',true,'group',g.name);
end $$;
revoke all on function public.olfx_leadership_join(uuid,text) from public,anon,authenticated;
grant execute on function public.olfx_leadership_join(uuid,text) to service_role;
create or replace view public.olfx_leadership_effective_links with (security_invoker=true) as
 with candidates as (select distinct platform,customer_id from public.olon_rebate_entries where platform in ('MT4','MT5') and customer_id ~ '^[0-9]{4,20}$'),
 matched as (
 select m.platform,m.account_number as customer_id,min(m.user_id::text)::uuid as student_id
 from olon_internal.olfx_rebate_identity_matches((select coalesce(jsonb_agg(jsonb_build_object('platform',platform,'account_number',customer_id)),'[]') from candidates)) m
 group by m.platform,m.account_number having count(distinct m.user_id)=1
 )
 select l.platform,l.customer_id,l.student_id,'manual'::text as source from public.olfx_leadership_rebate_links l
 union all select m.platform,m.customer_id,m.student_id,'auto' from matched m where not exists(select 1 from public.olfx_leadership_rebate_links l where l.platform=m.platform and l.customer_id=m.customer_id);
revoke all on public.olfx_leadership_effective_links from public,anon,authenticated;
grant select on public.olfx_leadership_effective_links to service_role;
create or replace function public.olfx_leadership_my_membership(p_student uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('group_id',g.id,'name',g.name,'leader',p.full_name,'linked',exists(select 1 from public.olfx_leadership_effective_links l where l.student_id=p_student))
 from public.olfx_leadership_edges e join public.olfx_leadership_groups g on g.leader_id=e.parent join public.profiles p on p.id=g.leader_id where e.child=p_student
$$;
revoke all on function public.olfx_leadership_my_membership(uuid) from public,anon,authenticated;
grant execute on function public.olfx_leadership_my_membership(uuid) to service_role;
create or replace function public.olfx_leadership_rebate_customers()
returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(c) order by c.customer_name,c.customer_id),'[]') from (
 select e.platform,e.customer_id,max(e.customer_name) customer_name,l.student_id,l.source
 from public.olon_rebate_entries e left join public.olfx_leadership_effective_links l using(platform,customer_id)
 group by e.platform,e.customer_id,l.student_id,l.source
 ) c;
$$;
revoke all on function public.olfx_leadership_rebate_customers() from public,anon,authenticated;
grant execute on function public.olfx_leadership_rebate_customers() to service_role;
create or replace function public.olfx_leadership_snapshot()
returns jsonb language sql stable security invoker set search_path='' as $$
with recursive
 students as (
  select p.id,p.full_name,p.status,c.code,(p.status='active' and coalesce(t.expires_at>now(),false)) as active
  from public.profiles p left join public.olon_license_terms t on t.student_id=p.id left join public.olfx_referral_codes c on c.student_id=p.id where p.role='student'
 ),
 edges as (select e.parent,e.child,e.joined from public.olfx_leadership_edges e join students s on s.id=e.child join students a on a.id=e.parent),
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
 periods as (select * from public.olfx_leadership_windows()),
 amounts as (
 select p.gid,p.stage,p.starts,p.ends,coalesce(sum(r.rebate),0) as amount
 from periods p left join members m on m.gid=p.gid left join students s on s.id=m.member and s.active
 left join public.olfx_leadership_effective_links a on a.student_id=s.id
 left join public.olon_rebate_entries r on r.customer_id=a.customer_id and r.platform=a.platform and r.currency='USD' and r.trade_date>=((greatest(p.starts,m.joined)) at time zone 'America/Puerto_Rico')::date and r.trade_date<(p.ends at time zone 'America/Puerto_Rico')::date and r.trade_date<=(now() at time zone 'America/Puerto_Rico')::date
 group by p.gid,p.stage,p.starts,p.ends
 ),
 metrics as (
 select s.*,a1.amount as rising_volume,a2.amount as elite_volume,a3.amount as master_volume,
 a1.starts as rising_start,a2.starts as elite_start,a3.starts as master_start,a1.ends as rising_end,a2.ends as elite_end,a3.ends as master_end,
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
 'last_sync',(select max(greatest(imported_at,updated_at)) from public.olon_rebate_reports),'as_of',now());
$$;
revoke all on function public.olfx_leadership_snapshot() from public,anon,authenticated;
grant execute on function public.olfx_leadership_snapshot() to service_role;;

create or replace function public.olfx_leadership_member_progress(p_group uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
with recursive
 g as (select * from public.olfx_leadership_groups where id=p_group),
 students as (
 select p.id,p.full_name,(p.status='active' and coalesce(t.expires_at>now(),false)) active
 from public.profiles p left join public.olon_license_terms t on t.student_id=p.id where p.role='student'
 ),
 edges as (select e.parent,e.child,e.joined from public.olfx_leadership_edges e join students s on s.id=e.child join students a on a.id=e.parent),
 tree as (
 select g.leader_id member,array[g.leader_id] path,g.starts_at joined,0 depth from g
 union all
 select e.child,t.path||e.child,greatest(t.joined,e.joined),t.depth+1 from tree t join edges e on e.parent=t.member where not e.child=any(t.path) and t.depth<100
 ),
 members as (select member,min(depth) depth,min(joined) joined from tree group by member),
 periods as (select w.stage,w.starts,w.ends from public.olfx_leadership_windows() w where w.gid=p_group),
 scores as (
 select s.id,s.full_name,m.depth,p.stage,coalesce(sum(r.rebate),0) pct
 from members m join students s on s.id=m.member and s.active cross join periods p
 left join public.olfx_leadership_effective_links a on a.student_id=s.id
 left join public.olon_rebate_entries r on r.customer_id=a.customer_id and r.platform=a.platform and r.currency='USD' and r.trade_date>=((greatest(p.starts,m.joined)) at time zone 'America/Puerto_Rico')::date and r.trade_date<(p.ends at time zone 'America/Puerto_Rico')::date and r.trade_date<=(now() at time zone 'America/Puerto_Rico')::date
 group by s.id,s.full_name,m.depth,p.stage
 ),
 grouped as (select id,full_name,depth,jsonb_object_agg(stage,pct) as percent,exists(select 1 from public.olfx_leadership_effective_links l where l.student_id=scores.id) as linked from scores group by id,full_name,depth)
 select coalesce(jsonb_agg(jsonb_build_object('name',full_name,'depth',depth,'percent',percent,'linked',linked) order by depth,full_name),'[]') from grouped;
$$;
revoke all on function public.olfx_leadership_member_progress(uuid) from public,anon,authenticated;
grant execute on function public.olfx_leadership_member_progress(uuid) to service_role;;
;
;
