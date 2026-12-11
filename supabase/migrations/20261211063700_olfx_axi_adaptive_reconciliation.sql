CREATE OR REPLACE FUNCTION public.olfx_enqueue_live_calendar(p_agent uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
 AND a.last_sync_at<t-CASE
 -- Only the dedicated Axi reader uses the relaxed reconciliation cadence.
 WHEN a.broker_server ~* '^Axi-' AND EXISTS(SELECT 1 FROM public.olon_own_agents g WHERE g.id=p_agent AND g.status='paired' AND g.monitor_sample->>'build'='AXI-V78')
 THEN CASE WHEN coalesce(a.monitor_sample->>'open_positions','') ~ '^[0-9]+
 ORDER BY a.last_sync_at,a.id LIMIT 3 FOR UPDATE OF a SKIP LOCKED
 )
 UPDATE public.olon_own_accounts a SET status='waiting',updated_at=t FROM due WHERE a.id=due.id AND a.status='active';
 GET DIAGNOSTICS n=ROW_COUNT; RETURN n;
END $function$
 THEN CASE WHEN a.monitor_sample->>'open_positions'='0' THEN interval '120 seconds' ELSE interval '30 seconds' END ELSE interval '30 seconds' END
 ELSE CASE WHEN coalesce(a.monitor_sample->>'open_positions','0') ~ '^[0-9]+
 ORDER BY a.last_sync_at,a.id LIMIT 3 FOR UPDATE OF a SKIP LOCKED
 )
 UPDATE public.olon_own_accounts a SET status='waiting',updated_at=t FROM due WHERE a.id=due.id AND a.status='active';
 GET DIAGNOSTICS n=ROW_COUNT; RETURN n;
END $function$
 AND coalesce(a.monitor_sample->>'open_positions','0')<>'0' THEN interval '10 seconds' ELSE interval '30 seconds' END END
 ORDER BY a.last_sync_at,a.id LIMIT 3 FOR UPDATE OF a SKIP LOCKED
 )
 UPDATE public.olon_own_accounts a SET status='waiting',updated_at=t FROM due WHERE a.id=due.id AND a.status='active';
 GET DIAGNOSTICS n=ROW_COUNT; RETURN n;
END $function$
