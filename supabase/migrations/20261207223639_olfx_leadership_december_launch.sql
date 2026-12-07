create table public.olfx_leadership_launch_calendar(id integer primary key check(id=1),from_date date not null,to_date date not null,check(from_date>='2026-01-01' and to_date<='2026-12-31' and from_date<=to_date));
insert into public.olfx_leadership_launch_calendar values(1,'2026-12-07','2026-12-31');
alter table public.olfx_leadership_launch_calendar enable row level security;
revoke all on public.olfx_leadership_launch_calendar from public,anon,authenticated;
grant select,update on public.olfx_leadership_launch_calendar to service_role;
create or replace function public.olfx_leadership_set_launch_calendar(p_actor uuid,p_from date,p_to date)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.profiles where id=p_actor and role='admin' and status='active') then raise exception 'Admin required'; end if;
 update public.olfx_leadership_launch_calendar set from_date=p_from,to_date=p_to where id=1;
end $$;
revoke all on function public.olfx_leadership_set_launch_calendar(uuid,date,date) from public,anon,authenticated;
grant execute on function public.olfx_leadership_set_launch_calendar(uuid,date,date) to service_role;
create or replace function public.olfx_leadership_windows()
returns table(gid uuid,stage integer,starts timestamptz,ends timestamptz)
language sql stable security invoker set search_path='' as $$
 select g.id,0,c.from_date::timestamp at time zone 'America/Puerto_Rico',(c.to_date+1)::timestamp at time zone 'America/Puerto_Rico'
 from public.olfx_leadership_groups g cross join public.olfx_leadership_launch_calendar c
 union all
 select g.id,i,
 coalesce(p.from_date,(date '2027-01-01'+make_interval(months=>3*(i-1)))::date)::timestamp at time zone 'America/Puerto_Rico',
 coalesce(p.to_date+1,(date '2027-01-01'+make_interval(months=>3*i))::date)::timestamp at time zone 'America/Puerto_Rico'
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
  if f is null or t is null or t<f or (previous_end is not null and f<=previous_end) or f<'2027-01-01' or t>'2100-01-01' then raise exception 'Invalid or overlapping periods'; end if;
  if i=1 then first_start:=f; end if;
  previous_end:=t;
  insert into public.olfx_leadership_periods(group_id,stage,from_date,to_date) values(p_group,i,f,t) on conflict(group_id,stage) do update set from_date=excluded.from_date,to_date=excluded.to_date;
 end loop;

end $$;
revoke all on function public.olfx_leadership_set_calendar(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.olfx_leadership_set_calendar(uuid,uuid,jsonb) to service_role;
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
 select s.*,a0.amount as launch_volume,a0.starts as launch_start,a0.ends as launch_end,a1.amount as rising_volume,a2.amount as elite_volume,a3.amount as master_volume,
 a1.starts as rising_start,a2.starts as elite_start,a3.starts as master_start,a1.ends as rising_end,a2.ends as elite_end,a3.ends as master_end,
 (s.leader_active and s.direct_active>=3 and a1.amount>=500 and now()>=a1.ends) as rising_ready
 from stats s join amounts a0 on a0.gid=s.id and a0.stage=0 join amounts a1 on a1.gid=s.id and a1.stage=1 join amounts a2 on a2.gid=s.id and a2.stage=2 join amounts a3 on a3.gid=s.id and a3.stage=3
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
 'launch_calendar',(select jsonb_build_object('from',from_date,'to',to_date) from public.olfx_leadership_launch_calendar where id=1),'last_sync',(select max(greatest(imported_at,updated_at)) from public.olon_rebate_reports),'as_of',now());
$$;
revoke all on function public.olfx_leadership_snapshot() from public,anon,authenticated;
grant execute on function public.olfx_leadership_snapshot() to service_role;;

;
