-- Choose the final included calendar day in Puerto Rico.
-- Keep the original duration path for older, already-open clients and approvals.
alter table public.olon_indicator_requests add column expires_on date;
comment on column public.olon_indicator_requests.expires_on is 'Last included access day in America/Puerto_Rico; exact expiry is the following local midnight.';
grant update(expires_on) on public.olon_indicator_requests to authenticated;

create or replace function private.olon_indicator_review() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
  today_pr date := (now() at time zone 'America/Puerto_Rico')::date;
begin
  if auth.uid() is null or not (select private.is_olon_admin()) then
    raise exception 'Acceso exclusivo de administración' using errcode='42501';
  end if;
  if not ((old.status='pending' and new.status in ('approved','rejected'))
    or (old.status='approved' and new.status in ('active','rejected'))
    or (old.status='approved' and new.status='approved' and new.expires_on is distinct from old.expires_on)
    or (old.status='active' and new.status='revoked')) then
    raise exception 'La solicitud cambió. Actualiza la lista.' using errcode='22023';
  end if;
  if old.status <> 'pending' and new.days is distinct from old.days then
    raise exception 'La duración se fija al aprobar.' using errcode='22023';
  end if;
  if new.expires_on is distinct from old.expires_on
    and not (new.status='approved' and old.status in ('pending','approved')) then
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
