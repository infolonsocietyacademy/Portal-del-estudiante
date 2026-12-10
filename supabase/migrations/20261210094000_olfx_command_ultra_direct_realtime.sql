-- Ultra Turbo: sanitized, admin-only realtime deltas. Never publish source tables or credentials.
CREATE TABLE public.olfx_command_live (
 kind text NOT NULL CHECK(kind IN ('account','agent')),
 entity_id uuid NOT NULL,
 payload jsonb NOT NULL,
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(kind,entity_id)
);
ALTER TABLE public.olfx_command_live ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.olfx_command_live FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.olfx_command_live TO authenticated;
CREATE POLICY olfx_command_live_admin_read ON public.olfx_command_live FOR SELECT TO authenticated USING ((select auth.uid()) IS NOT NULL AND (select private.is_olon_admin()));
CREATE FUNCTION private.olfx_live_put(p_kind text,p_id uuid,p_payload jsonb) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_id IS NULL OR NOT pg_try_advisory_xact_lock(hashtextextended('olfx-live:'||p_kind||p_id::text,0)) THEN RETURN; END IF;
 INSERT INTO public.olfx_command_live AS l(kind,entity_id,payload) VALUES(p_kind,p_id,p_payload)
 ON CONFLICT(kind,entity_id) DO UPDATE SET payload=excluded.payload,changed_at=clock_timestamp()
 WHERE l.payload IS DISTINCT FROM excluded.payload;
END $$;
REVOKE ALL ON FUNCTION private.olfx_live_put(text,uuid,jsonb) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION private.olfx_live_account(p_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v jsonb;
BEGIN
 SELECT jsonb_build_object('id',a.id,'student_id',a.student_id,'broker',a.broker_server,'agent_id',a.agent_id,'vault_id',a.vault_account_id,'status',a.status,'has_error',a.last_error IS NOT NULL AND a.last_error<>'','last_sync_at',a.last_sync_at,'last_success_at',s.last_success_at,'last_attempt_at',s.last_attempt_at,'balance',s.balance,'equity',s.equity,'currency',s.currency,'backfill_done',s.backfill_done,'synced_deals',s.synced_deals,'source_version',coalesce(s.source_version,1),'history_generation',coalesce(g.generation,0)::text) INTO v
 FROM public.olon_own_accounts a LEFT JOIN public.olon_mt_sync_state s ON s.provider_account_id=a.provider_account_id AND s.student_id=a.student_id LEFT JOIN private.olfx_history_generation g ON g.student_id=a.student_id WHERE a.id=p_id AND a.admin_deleted_at IS NULL AND a.status<>'revoked';
 PERFORM private.olfx_live_put('account',p_id,coalesce(v,jsonb_build_object('id',p_id,'removed',true)));
END $$;
REVOKE ALL ON FUNCTION private.olfx_live_account(uuid) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION private.olfx_live_source_trigger() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a_id uuid; provider uuid; student uuid; agent uuid;
BEGIN
 IF TG_TABLE_NAME='olon_own_accounts' THEN
  IF TG_OP='DELETE' THEN PERFORM private.olfx_live_account(OLD.id); ELSE PERFORM private.olfx_live_account(NEW.id); END IF;
 ELSIF TG_TABLE_NAME='olon_mt_sync_state' THEN
  IF TG_OP='DELETE' THEN provider:=OLD.provider_account_id;student:=OLD.student_id; ELSE provider:=NEW.provider_account_id;student:=NEW.student_id; END IF;
  FOR a_id IN SELECT a.id FROM public.olon_own_accounts a WHERE a.provider_account_id=provider AND a.student_id=student LOOP PERFORM private.olfx_live_account(a_id); END LOOP;
 ELSIF TG_TABLE_NAME='olon_own_agents' THEN
  IF TG_OP='DELETE' THEN PERFORM private.olfx_live_put('agent',OLD.id,jsonb_build_object('id',OLD.id,'removed',true));
  ELSE PERFORM private.olfx_live_put('agent',NEW.id,CASE WHEN NEW.status='paired' THEN jsonb_build_object('id',NEW.id,'status',NEW.status,'last_seen_at',NEW.last_seen_at) ELSE jsonb_build_object('id',NEW.id,'removed',true) END); END IF;
 END IF;
 RETURN NULL;
EXCEPTION WHEN OTHERS THEN
 -- Monitoring must never abort a source write. HTTP reconciliation recovers missed signals.
 RAISE WARNING 'OLFX live projection skipped (%)',SQLSTATE;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION private.olfx_live_source_trigger() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER olfx_ultra_account AFTER INSERT OR UPDATE OR DELETE ON public.olon_own_accounts FOR EACH ROW EXECUTE FUNCTION private.olfx_live_source_trigger();
CREATE TRIGGER olfx_ultra_sync AFTER INSERT OR UPDATE OR DELETE ON public.olon_mt_sync_state FOR EACH ROW EXECUTE FUNCTION private.olfx_live_source_trigger();
CREATE TRIGGER olfx_ultra_agent AFTER INSERT OR UPDATE OR DELETE ON public.olon_own_agents FOR EACH ROW EXECUTE FUNCTION private.olfx_live_source_trigger();
ALTER PUBLICATION supabase_realtime ADD TABLE public.olfx_command_live;
DO $$ DECLARE a record; BEGIN
 FOR a IN SELECT id FROM public.olon_own_accounts WHERE admin_deleted_at IS NULL AND status<>'revoked' LOOP PERFORM private.olfx_live_account(a.id); END LOOP;
 FOR a IN SELECT id,status,last_seen_at FROM public.olon_own_agents WHERE status='paired' LOOP PERFORM private.olfx_live_put('agent',a.id,jsonb_build_object('id',a.id,'status',a.status,'last_seen_at',a.last_seen_at)); END LOOP;
END $$;
-- Extend protected snapshot with matching history-generation identifiers. Keep existing RPC backward compatible.
CREATE FUNCTION private.olfx_command_ultra_snapshot() RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
DECLARE started timestamptz:=clock_timestamp(); result jsonb; enriched jsonb;
BEGIN
 result:=private.olfx_command_snapshot();
 SELECT coalesce(jsonb_agg(x.value||jsonb_build_object('history_generation',coalesce(g.generation,0)::text,'source_version',coalesce(s.source_version,1)) ORDER BY x.ordinality),'[]'::jsonb) INTO enriched
 FROM jsonb_array_elements(result->'accounts') WITH ORDINALITY AS x(value,ordinality)
 LEFT JOIN public.olon_own_accounts a ON a.id=(x.value->>'id')::uuid
 LEFT JOIN public.olon_mt_sync_state s ON s.provider_account_id=a.provider_account_id AND s.student_id=a.student_id
 LEFT JOIN private.olfx_history_generation g ON g.student_id=a.student_id;
 RETURN jsonb_set(result,'{accounts}',enriched)||jsonb_build_object('database_ms',round((extract(epoch FROM clock_timestamp()-started)*1000)::numeric,2));
END $$;
REVOKE ALL ON FUNCTION private.olfx_command_ultra_snapshot() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.olfx_command_ultra_snapshot() TO authenticated;
CREATE FUNCTION public.olfx_command_ultra_snapshot() RETURNS jsonb LANGUAGE sql VOLATILE SET search_path='' AS $$ SELECT private.olfx_command_ultra_snapshot() $$;
REVOKE ALL ON FUNCTION public.olfx_command_ultra_snapshot() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.olfx_command_ultra_snapshot() TO authenticated;
