-- An active permission can enter approved again while its new date is synchronized.
-- It becomes active only after the browser companion verifies the saved TradingView permission.
create or replace function private.olon_indicator_review() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
  today_pr date := (now() at time zone 'America/Puerto_Rico')::date;
begin
  if auth.uid() is null or not (select private.is_olon_admin()) then
    raise exception 'Acceso exclusivo de administración' using errcode='42501';
  end if;
  if not ((old.status='pending' and new.status in ('approved','rejected'))
    or (old.status='approved' and new.status in ('active','rejected','revoked'))
    or (old.status='approved' and new.status='approved' and new.expires_on is distinct from old.expires_on)
    or (old.status='active' and new.status='approved' and new.expires_on is not null)
    or (old.status='active' and new.status='revoked')) then
    raise exception 'La solicitud cambió. Actualiza la lista.' using errcode='22023';
  end if;
  if old.status <> 'pending' and new.days is distinct from old.days then
    raise exception 'La duración se fija al aprobar.' using errcode='22023';
  end if;
  if new.expires_on is distinct from old.expires_on
    and not (new.status='approved' and old.status in ('pending','approved','active')) then
    raise exception 'La fecha se modifica antes de confirmar la activación.' using errcode='22023';
  end if;
  if new.status='approved' and new.expires_on is not null then
    if new.expires_on < today_pr or new.expires_on > today_pr + 3650 then
      raise exception 'Selecciona una fecha desde hoy y dentro de los próximos 10 años.' using errcode='22023';
    end if;
    new.days := greatest(1, new.expires_on - today_pr);
    new.expires_at := ((new.expires_on + 1)::timestamp at time zone 'America/Puerto_Rico');
  end if;
  new.reviewed_by := auth.uid();
  new.reviewed_at := now();
  if new.status='active' then
    new.activated_at := now();
    if new.expires_on is null then
      new.expires_at := now() + make_interval(days => new.days);
    elsif new.expires_at is null or new.expires_at <= now() then
      raise exception 'La fecha aprobada ya venció. Guarda una nueva fecha antes de activar.' using errcode='22023';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.olon_indicator_review() from public,anon,authenticated;

-- Called only after the companion has verified removal in TradingView.
-- Preserve the audit trail and revoke duplicate grants for this exact TV username.
create or replace function public.olon_finalize_indicator_revocation(p_request_id uuid,p_reviewed_at timestamptz)
returns setof uuid language plpgsql security invoker set search_path='' as $$
declare target public.olon_indicator_requests%rowtype;
begin
 if auth.uid() is null or not (select private.is_olon_admin()) then
  raise exception 'Acceso exclusivo de administración' using errcode='42501';
 end if;
 select * into target from public.olon_indicator_requests where id=p_request_id for update;
 if not found or target.status not in ('active','approved','revoked') then
  raise exception 'La solicitud cambió. Actualiza la lista.' using errcode='22023';
 end if;
 if target.status='revoked' then return next target.id;return;end if;
 if target.reviewed_at is distinct from p_reviewed_at then
  raise exception 'La solicitud cambió durante la eliminación. Revisa su estado.' using errcode='22023';
 end if;
 return query update public.olon_indicator_requests
 set status='revoked'
 where script_id=target.script_id and lower(tradingview_username)=lower(target.tradingview_username)
 and status in ('active','approved') returning id;
end;
$$;
revoke all on function public.olon_finalize_indicator_revocation(uuid,timestamptz) from public,anon;
grant execute on function public.olon_finalize_indicator_revocation(uuid,timestamptz) to authenticated;
