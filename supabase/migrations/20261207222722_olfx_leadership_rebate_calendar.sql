create table public.olfx_leadership_rebate_links (
 platform text not null, customer_id text not null, student_id uuid not null,
 linked_by uuid not null, linked_at timestamptz not null default now(),
 primary key(platform,customer_id)
);
alter table public.olfx_leadership_rebate_links enable row level security;
revoke all on public.olfx_leadership_rebate_links from public,anon,authenticated;
grant select,insert,update,delete on public.olfx_leadership_rebate_links to service_role;
create table public.olfx_leadership_periods (
 group_id uuid not null references public.olfx_leadership_groups(id) on delete cascade,
 stage integer not null check(stage between 1 and 3), from_date date not null, to_date date not null,
 primary key(group_id,stage), check(to_date>=from_date)
);
alter table public.olfx_leadership_periods enable row level security;
revoke all on public.olfx_leadership_periods from public,anon,authenticated;
grant select,insert,update,delete on public.olfx_leadership_periods to service_role;
create or replace function public.olfx_leadership_windows()
returns table(gid uuid,stage integer,starts timestamptz,ends timestamptz)
language sql stable security invoker set search_path='' as $$
 select g.id,i,
 coalesce(p.from_date,(date(g.starts_at at time zone 'America/Puerto_Rico')+make_interval(months=>3*(i-1)))::date)::timestamp at time zone 'America/Puerto_Rico',
 coalesce(p.to_date+1,(date(g.starts_at at time zone 'America/Puerto_Rico')+make_interval(months=>3*i))::date)::timestamp at time zone 'America/Puerto_Rico'
 from public.olfx_leadership_groups g cross join generate_series(1,3) i left join public.olfx_leadership_periods p on p.group_id=g.id and p.stage=i
$$;
revoke all on function public.olfx_leadership_windows() from public,anon,authenticated;
grant execute on function public.olfx_leadership_windows() to service_role;
create or replace function public.olfx_leadership_set_calendar(p_actor uuid,p_group uuid,p_periods jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare i integer; f date; t date; previous_end date; first_start date;
begin
 if not exists(select 1 from public.profiles where id=p_actor and role='admin' and status='active') then raise exception 'Admin required'; end if;
 if jsonb_typeof(p_periods)<>'array' or jsonb_array_length(p_periods)<>3 then raise exception 'Three periods required'; end if;
 perform 1 from public.olfx_leadership_groups where id=p_group for update;
 if not found then raise exception 'Group not found'; end if;
 for i in 1..3 loop
  f:=(p_periods->(i-1)->>'from')::date; t:=(p_periods->(i-1)->>'to')::date;
  if f is null or t is null or t<f or (previous_end is not null and f<=previous_end) or f<'2000-01-01' or t>'2100-01-01' then raise exception 'Invalid or overlapping periods'; end if;
  if i=1 then first_start:=f; end if;
  previous_end:=t;
  insert into public.olfx_leadership_periods(group_id,stage,from_date,to_date) values(p_group,i,f,t) on conflict(group_id,stage) do update set from_date=excluded.from_date,to_date=excluded.to_date;
 end loop;
 update public.olfx_leadership_groups set starts_at=first_start::timestamp at time zone 'America/Puerto_Rico' where id=p_group;
end $$;
revoke all on function public.olfx_leadership_set_calendar(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.olfx_leadership_set_calendar(uuid,uuid,jsonb) to service_role;
create or replace function public.olfx_leadership_link_customer(p_actor uuid,p_platform text,p_customer text,p_student uuid)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.profiles where id=p_actor and role='admin' and status='active') then raise exception 'Admin required'; end if;
 if p_student is null then delete from public.olfx_leadership_rebate_links where platform=p_platform and customer_id=p_customer; return; end if;
 if not exists(select 1 from public.profiles where id=p_student and role='student') or not exists(select 1 from public.olon_rebate_entries where platform=p_platform and customer_id=p_customer) then raise exception 'Invalid customer or student'; end if;
 insert into public.olfx_leadership_rebate_links(platform,customer_id,student_id,linked_by) values(p_platform,p_customer,p_student,p_actor)
 on conflict(platform,customer_id) do update set student_id=excluded.student_id,linked_by=excluded.linked_by,linked_at=now();
end $$;
revoke all on function public.olfx_leadership_link_customer(uuid,text,text,uuid) from public,anon,authenticated;
grant execute on function public.olfx_leadership_link_customer(uuid,text,text,uuid) to service_role;
create or replace function public.olfx_leadership_rebate_customers()
returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(c) order by c.customer_name,c.customer_id),'[]') from (
 select e.platform,e.customer_id,max(e.customer_name) customer_name,l.student_id
 from public.olon_rebate_entries e left join public.olfx_leadership_rebate_links l using(platform,customer_id)
 group by e.platform,e.customer_id,l.student_id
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
 periods as (select * from public.olfx_leadership_windows()),
 amounts as (
 select p.gid,p.stage,p.starts,p.ends,coalesce(sum(r.rebate),0) as amount
 from periods p left join members m on m.gid=p.gid left join students s on s.id=m.member and s.active
 left join public.olfx_leadership_rebate_links a on a.student_id=s.id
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
 periods as (select w.stage,w.starts,w.ends from public.olfx_leadership_windows() w where w.gid=p_group),
 scores as (
 select s.id,s.full_name,m.depth,p.stage,coalesce(sum(r.rebate),0) pct
 from members m join students s on s.id=m.member and s.active cross join periods p
 left join public.olfx_leadership_rebate_links a on a.student_id=s.id
 left join public.olon_rebate_entries r on r.customer_id=a.customer_id and r.platform=a.platform and r.currency='USD' and r.trade_date>=((greatest(p.starts,m.joined)) at time zone 'America/Puerto_Rico')::date and r.trade_date<(p.ends at time zone 'America/Puerto_Rico')::date and r.trade_date<=(now() at time zone 'America/Puerto_Rico')::date
 group by s.id,s.full_name,m.depth,p.stage
 ),
 grouped as (select id,full_name,depth,jsonb_object_agg(stage,pct) as percent from scores group by id,full_name,depth)
 select coalesce(jsonb_agg(jsonb_build_object('name',full_name,'depth',depth,'percent',percent) order by depth,full_name),'[]') from grouped;
$$;
revoke all on function public.olfx_leadership_member_progress(uuid) from public,anon,authenticated;
grant execute on function public.olfx_leadership_member_progress(uuid) to service_role;;
;
