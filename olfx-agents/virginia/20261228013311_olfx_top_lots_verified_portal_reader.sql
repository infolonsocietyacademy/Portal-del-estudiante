create or replace function private.olfx_top_lots_verified_portal(p_viewer uuid,p_email text,p_role text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare viewer uuid:=p_viewer; is_admin boolean; payload jsonb;
begin
 -- Only the trusted Virginia Edge Function may call this routine after verification of the existing portal session.
 if viewer is null or p_role not in ('student','admin') or p_email is null then raise exception 'Not authorized' using errcode='42501'; end if;
 select p.role='admin' into is_admin from public.profiles p join auth.users a on a.id=p.id
 where p.id=viewer and p.role=p_role and lower(btrim(a.email))=lower(btrim(p_email)) and lower(btrim(p.email))=lower(btrim(p_email))
 and a.deleted_at is null and (a.banned_until is null or a.banned_until<=now())
 and ((p.role='admin' and p.status='active') or (p.role='student' and p.status in ('active','approved') and (p.next_payment_date is null or p.next_payment_date>(now() at time zone 'America/Puerto_Rico')::date)));
 if is_admin is null then raise exception 'Not authorized' using errcode='42501'; end if;
 with scores as materialized (select * from private.olfx_top_lots_scores()), expanded as (
 select s.student_id,v.period,v.lots from scores s cross join lateral (values ('day',s.day_lots),('week',s.week_lots),('month',s.month_lots),('year',s.year_lots),('all',s.all_lots)) v(period,lots)
 ), ranked as (
 select e.*,dense_rank() over(partition by period order by lots desc) as place,row_number() over(partition by period order by lots desc,student_id) as slot
 from expanded e where lots>0
 ), summaries as (
 select q.period,coalesce((select sum(e.lots) from expanded e where e.period=q.period),0) total,
 (select count(*) from ranked r where r.period=q.period) participants,
 (select r.place from ranked r where r.period=q.period and r.student_id=viewer) my_rank,
 (select e.lots from expanded e where e.period=q.period and e.student_id=viewer) my_lots,
 coalesce((select jsonb_agg(jsonb_build_object('rank',r.place,'name',case when is_admin or r.student_id=viewer or (not exists(select 1 from public.olon_ranking_name_preferences np where np.student_id=r.student_id and np.show_name=false) and exists(select 1 from olfx_trading.command_replica cr cross join lateral jsonb_array_elements(cr.accounts) av where cr.singleton and cr.source_at between now()-interval '60 seconds' and now()+interval '5 seconds' and av->>'student_id'=r.student_id::text and av->'ranking_show_name'='true'::jsonb) and not exists(select 1 from olfx_trading.command_replica cr cross join lateral jsonb_array_elements(cr.accounts) av where cr.singleton and av->>'student_id'=r.student_id::text and av->'ranking_show_name' is distinct from 'true'::jsonb)) then coalesce(nullif(btrim(p.full_name),''),'Trader OLON') else 'Trader OLON #'||r.slot::text end,'lots',r.lots,'self',r.student_id=viewer) order by r.slot) from ranked r join public.profiles p on p.id=r.student_id where r.period=q.period and (is_admin or r.slot<=3)),'[]'::jsonb) rows
 from (values ('day'),('week'),('month'),('year'),('all')) q(period)
 )
 select jsonb_object_agg(period,jsonb_build_object('total',total,'participants',participants,'my_rank',my_rank,'my_lots',my_lots,'rows',rows)) into payload from summaries;
 return jsonb_build_object('region','Virginia','as_of',now(),'periods',payload,'admin',is_admin);
end $$;
revoke all on function private.olfx_top_lots_verified_portal(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function private.olfx_top_lots_verified_portal(uuid,text,text) to service_role;
create or replace function public.olfx_top_lots_verified_portal(p_viewer uuid,p_email text,p_role text)
returns jsonb language sql stable security invoker set search_path='' as $$ select private.olfx_top_lots_verified_portal(p_viewer,p_email,p_role) $$;
revoke all on function public.olfx_top_lots_verified_portal(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.olfx_top_lots_verified_portal(uuid,text,text) to service_role;