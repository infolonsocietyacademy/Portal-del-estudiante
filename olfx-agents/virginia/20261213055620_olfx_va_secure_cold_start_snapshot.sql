-- Virginia only. Applied migration; do not replay automatically.
CREATE FUNCTION private.olfx_command_startup_snapshot()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE u uuid:=auth.uid(); sid uuid; claims jsonb:=auth.jwt();
BEGIN
 IF u IS NULL OR claims->>'iss' IS DISTINCT FROM 'https://ucmfiqvppsemplfarqme.supabase.co/auth/v1' OR claims->>'role' IS DISTINCT FROM 'authenticated' OR NOT private.is_olon_admin() THEN
  RAISE EXCEPTION 'Invalid native session' USING ERRCODE='42501';
 END IF;
 BEGIN sid:=(claims->>'session_id')::uuid;
 EXCEPTION WHEN invalid_text_representation THEN RAISE EXCEPTION 'Invalid native session' USING ERRCODE='42501'; END;
 IF sid IS NULL OR NOT EXISTS (
  SELECT 1 FROM auth.sessions s JOIN auth.users a ON a.id=s.user_id
  WHERE s.id=sid AND s.user_id=u AND (s.not_after IS NULL OR s.not_after>now())
  AND a.deleted_at IS NULL AND (a.banned_until IS NULL OR a.banned_until<=now())
 ) THEN RAISE EXCEPTION 'Invalid native session' USING ERRCODE='42501'; END IF;
 RETURN private.olfx_command_delta_snapshot(NULL);
END $$;
REVOKE ALL ON FUNCTION private.olfx_command_startup_snapshot() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.olfx_command_startup_snapshot() TO authenticated;
CREATE FUNCTION public.olfx_command_startup_snapshot()
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path TO '' AS $$
 SELECT private.olfx_command_startup_snapshot()
$$;
REVOKE ALL ON FUNCTION public.olfx_command_startup_snapshot() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.olfx_command_startup_snapshot() TO authenticated;