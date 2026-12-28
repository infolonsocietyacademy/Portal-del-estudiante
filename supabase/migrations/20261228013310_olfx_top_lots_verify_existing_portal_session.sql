create or replace function private.olfx_verify_top_lots_portal_session()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare viewer uuid:=auth.uid(); sid uuid; identity jsonb;
begin
 if viewer is null or auth.jwt()->>'iss' is distinct from 'https://xanhhfashgkyrvphprts.supabase.co/auth/v1' or auth.jwt()->>'role' is distinct from 'authenticated' then raise exception 'Not authorized' using errcode='42501'; end if;
 begin sid:=(auth.jwt()->>'session_id')::uuid; exception when invalid_text_representation then raise exception 'Not authorized' using errcode='42501'; end;
 if sid is null or exists(select 1 from private.olfx_session_guardian_quarantine q where q.user_id=viewer and q.session_id=sid) then raise exception 'Not authorized' using errcode='42501'; end if;
 select jsonb_build_object('id',a.id,'email',lower(btrim(a.email)),'role',p.role) into identity
 from auth.users a join auth.sessions s on s.user_id=a.id join public.profiles p on p.id=a.id
 where a.id=viewer and s.id=sid and (s.not_after is null or s.not_after>now()) and a.deleted_at is null and (a.banned_until is null or a.banned_until<=now()) and nullif(btrim(a.email),'') is not null
 and ((p.role='admin' and p.status='active') or (p.role='student' and p.status in ('active','approved') and (p.next_payment_date is null or p.next_payment_date>(now() at time zone 'America/Puerto_Rico')::date)));
 if identity is null then raise exception 'Not authorized' using errcode='42501'; end if;
 return identity;
end $$;
revoke all on function private.olfx_verify_top_lots_portal_session() from public,anon,authenticated,service_role;
grant execute on function private.olfx_verify_top_lots_portal_session() to authenticated;
create or replace function public.olfx_verify_top_lots_portal_session()
returns jsonb language sql stable security invoker set search_path='' as $$ select private.olfx_verify_top_lots_portal_session() $$;
revoke all on function public.olfx_verify_top_lots_portal_session() from public,anon,authenticated,service_role;
grant execute on function public.olfx_verify_top_lots_portal_session() to authenticated;