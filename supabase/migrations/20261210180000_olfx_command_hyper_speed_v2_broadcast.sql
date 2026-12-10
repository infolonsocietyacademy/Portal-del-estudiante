-- Hyper Speed V2: private broadcast of the already-sanitized monitoring projection.
CREATE POLICY olfx_command_broadcast_read ON realtime.messages FOR SELECT TO authenticated
 USING ((select realtime.topic())='olfx-command-admin-v2' AND extension='broadcast' AND (select auth.uid()) IS NOT NULL AND (select private.is_olon_admin()));
CREATE POLICY olfx_command_broadcast_read_guard ON realtime.messages AS RESTRICTIVE FOR SELECT TO authenticated, anon
 USING (coalesce((select realtime.topic()),'')<>'olfx-command-admin-v2' OR ((select auth.uid()) IS NOT NULL AND (select private.is_olon_admin()) AND extension='broadcast'));
CREATE POLICY olfx_command_broadcast_no_client_write ON realtime.messages AS RESTRICTIVE FOR INSERT TO authenticated, anon
 WITH CHECK (coalesce((select realtime.topic()),'')<>'olfx-command-admin-v2' AND coalesce(topic,'')<>'olfx-command-admin-v2');
CREATE FUNCTION private.olfx_command_broadcast() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM realtime.send(jsonb_build_object('kind',NEW.kind,'entity_id',NEW.entity_id,'payload',NEW.payload,'changed_at',NEW.changed_at), 'delta','olfx-command-admin-v2',true);
 RETURN NULL;
EXCEPTION WHEN OTHERS THEN
 RAISE WARNING 'OLFX broadcast skipped (%)',SQLSTATE;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION private.olfx_command_broadcast() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER olfx_command_broadcast_delta AFTER INSERT OR UPDATE ON public.olfx_command_live FOR EACH ROW EXECUTE FUNCTION private.olfx_command_broadcast();
CREATE OR REPLACE FUNCTION public.olfx_command_ultra_snapshot() RETURNS jsonb LANGUAGE sql VOLATILE SET search_path='' AS $$
 SELECT private.olfx_command_ultra_snapshot() || jsonb_build_object('server_finished_at',clock_timestamp())
$$;