-- Read-only admin dashboard invalidation; no trade payloads in Realtime.
CREATE TABLE public.olfx_command_revision (
 id smallint PRIMARY KEY CHECK (id=1),
 revision bigint NOT NULL DEFAULT 0,
 changed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.olfx_command_revision ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.olfx_command_revision FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.olfx_command_revision TO authenticated;
CREATE POLICY olfx_command_revision_admin_read ON public.olfx_command_revision FOR SELECT TO authenticated
 USING ((select auth.uid()) IS NOT NULL AND (select private.is_olon_admin()));
INSERT INTO public.olfx_command_revision(id) VALUES(1);
CREATE FUNCTION private.olfx_command_invalidate() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 -- Best effort signal: skip if another writer holds the signal lock; timed fallback covers it.
 IF pg_catalog.pg_try_advisory_xact_lock(18461, 7126) THEN
  UPDATE public.olfx_command_revision SET revision=revision+1,changed_at=clock_timestamp() WHERE id=1;
 END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION private.olfx_command_invalidate() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER olfx_command_sync_revision AFTER INSERT OR UPDATE OR DELETE ON public.olon_mt_sync_state FOR EACH STATEMENT EXECUTE FUNCTION private.olfx_command_invalidate();
CREATE TRIGGER olfx_command_account_revision AFTER INSERT OR UPDATE OR DELETE ON public.olon_own_accounts FOR EACH STATEMENT EXECUTE FUNCTION private.olfx_command_invalidate();
ALTER PUBLICATION supabase_realtime ADD TABLE public.olfx_command_revision;
-- Time only the existing protected snapshot, not the network or VPS.
CREATE OR REPLACE FUNCTION public.olfx_command_snapshot() RETURNS jsonb
 LANGUAGE plpgsql VOLATILE SET search_path='' AS $$
DECLARE started timestamptz := clock_timestamp(); result jsonb;
BEGIN
 result := private.olfx_command_snapshot();
 RETURN result || jsonb_build_object('database_ms',round((extract(epoch FROM clock_timestamp()-started)*1000)::numeric,2));
END $$;
