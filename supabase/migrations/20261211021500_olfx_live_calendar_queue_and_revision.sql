CREATE OR REPLACE FUNCTION public.olfx_enqueue_live_calendar(p_agent uuid)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $function$
DECLARE t timestamptz:=clock_timestamp(); ny timestamp:=t AT TIME ZONE 'America/New_York'; dow integer:=extract(isodow from ny); n integer;
BEGIN
 -- Broad trading-week window with a final reconciliation grace period.
 -- This is a scheduling gate, not an instrument-specific quote/session feed.
 IF dow=6 OR (dow=7 AND ny::time<time '17:00') OR (dow=5 AND ny::time>=time '17:30') THEN RETURN 0; END IF;
 IF NOT pg_try_advisory_xact_lock(hashtextextended('olfx-live-queue:'||p_agent::text,0)) THEN RETURN 0; END IF;
 IF EXISTS(SELECT 1 FROM public.olon_own_accounts a WHERE a.agent_id=p_agent AND a.status='waiting' AND a.admin_deleted_at IS NULL) THEN RETURN 0; END IF;
 WITH due AS (
 SELECT a.id FROM public.olon_own_accounts a
 JOIN public.profiles p ON p.id=a.student_id AND p.role='student' AND p.status='active'
 JOIN public.olon_mt_sync_state s ON s.student_id=a.student_id AND s.provider_account_id=a.provider_account_id AND s.backfill_done IS TRUE AND coalesce(s.source_version,1)<2
 WHERE a.agent_id=p_agent AND a.platform='mt5' AND a.status='active' AND a.admin_deleted_at IS NULL AND a.last_sync_at IS NOT NULL
 AND (a.sync_lease_id IS NULL OR a.sync_lease_until<t)
 AND (a.last_error IS NULL OR a.last_error='' OR a.updated_at<t-interval '30 minutes')
 AND a.last_sync_at<t-CASE WHEN coalesce(a.monitor_sample->>'open_positions','0') ~ '^[0-9]+$' AND coalesce(a.monitor_sample->>'open_positions','0')<>'0' THEN interval '10 seconds' ELSE interval '30 seconds' END
 ORDER BY a.last_sync_at,a.id LIMIT 3 FOR UPDATE OF a SKIP LOCKED
 )
 UPDATE public.olon_own_accounts a SET status='waiting',updated_at=t FROM due WHERE a.id=due.id AND a.status='active';
 GET DIAGNOSTICS n=ROW_COUNT; RETURN n;
END $function$;
REVOKE ALL ON FUNCTION public.olfx_enqueue_live_calendar(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.olfx_enqueue_live_calendar(uuid) TO service_role;

CREATE OR REPLACE FUNCTION private.olfx_live_calendar_revision()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $function$
 SELECT CASE WHEN auth.uid() IS NOT NULL AND EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=auth.uid() AND p.role='student' AND p.status='active') THEN (
 WITH eligible AS MATERIALIZED (
 SELECT a.id,a.student_id,a.is_primary,a.provider_account_id,a.vault_account_id,coalesce(g.generation,0) generation,coalesce(s.history_revision,'') history_revision
 FROM public.olon_own_accounts a JOIN public.profiles p ON p.id=a.student_id AND p.role='student' AND p.status='active'
 JOIN public.olon_mt_sync_state s ON s.student_id=a.student_id AND s.provider_account_id=a.provider_account_id AND s.backfill_done IS TRUE
 LEFT JOIN private.olfx_history_generation g ON g.student_id=a.student_id
 WHERE a.admin_deleted_at IS NULL AND a.status IN ('active','waiting','error') AND a.last_sync_at IS NOT NULL
 )
 SELECT jsonb_build_object('own',md5(coalesce(jsonb_agg(jsonb_build_array(id,is_primary,provider_account_id,vault_account_id,generation,history_revision) ORDER BY id) FILTER(WHERE student_id=auth.uid()),'[]'::jsonb)::text),
 'ranking',md5(coalesce(jsonb_agg(jsonb_build_array(id,generation,history_revision) ORDER BY id),'[]'::jsonb)::text))
 FROM eligible
 ) ELSE NULL END
$function$;
REVOKE ALL ON FUNCTION private.olfx_live_calendar_revision() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.olfx_live_calendar_revision() TO authenticated;
CREATE OR REPLACE FUNCTION public.olfx_live_calendar_revision()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO '' AS $function$ SELECT private.olfx_live_calendar_revision() $function$;
REVOKE ALL ON FUNCTION public.olfx_live_calendar_revision() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.olfx_live_calendar_revision() TO authenticated;
