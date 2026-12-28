CREATE TABLE IF NOT EXISTS private.olfx_initial_history_retries (
 account_id uuid PRIMARY KEY REFERENCES public.olon_own_accounts(id) ON DELETE CASCADE,
 attempts integer NOT NULL CHECK(attempts BETWEEN 1 AND 2),
 first_requested_at timestamptz NOT NULL,
 last_requested_at timestamptz NOT NULL
);
ALTER TABLE private.olfx_initial_history_retries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.olfx_initial_history_retries FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION private.olfx_retry_initial_history(p_account uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $function$
DECLARE chosen uuid; stamp timestamptz:=clock_timestamp(); next_attempt integer;
BEGIN
 -- This job only requeues the existing registered connection. No keys, new leases,
 -- broker access, verified balances, history rows, or writer routing are changed.
 SELECT a.id INTO chosen
 FROM public.olon_own_accounts a
 JOIN public.profiles p ON p.id=a.student_id AND p.role='student' AND p.status='active'
 JOIN public.olon_own_agents g ON g.id=a.agent_id AND g.status='paired' AND g.last_seen_at>=stamp-interval '2 minutes'
 LEFT JOIN public.olon_mt_sync_state s ON s.provider_account_id=a.provider_account_id AND s.student_id=a.student_id
 LEFT JOIN private.olfx_initial_history_retries r ON r.account_id=a.id
 WHERE a.platform='mt5' AND a.status='error' AND a.admin_deleted_at IS NULL AND a.last_sync_at IS NULL
 AND a.encrypted_payload IS NOT NULL AND a.sync_lease_id IS NULL AND (a.sync_lease_until IS NULL OR a.sync_lease_until<=stamp)
 AND s.last_success_at IS NULL AND s.backfill_done IS NOT TRUE AND coalesce(s.source_version,1)<2
 AND a.created_at>=stamp-interval '7 days' AND a.updated_at<=stamp-interval '2 minutes'
 AND a.last_error LIKE 'AXI oficial: historial completo no disponible tras espera%'
 AND (r.account_id IS NULL OR (r.attempts<2 AND r.last_requested_at<=stamp-interval '5 minutes'))
 AND (p_account IS NULL OR a.id=p_account)
 ORDER BY a.updated_at,a.id LIMIT 1 FOR UPDATE OF a SKIP LOCKED;
 IF NOT FOUND THEN RETURN NULL; END IF;
 INSERT INTO private.olfx_initial_history_retries(account_id,attempts,first_requested_at,last_requested_at)
 VALUES(chosen,1,stamp,stamp)
 ON CONFLICT(account_id) DO UPDATE SET attempts=olfx_initial_history_retries.attempts+1,last_requested_at=excluded.last_requested_at
 WHERE olfx_initial_history_retries.attempts<2
 RETURNING attempts INTO next_attempt;
 IF NOT FOUND THEN RETURN NULL; END IF;
 UPDATE public.olon_own_accounts SET status='waiting',updated_at=stamp
 WHERE id=chosen AND status='error' AND sync_lease_id IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Account changed while scheduling'; END IF;
 RETURN chosen;
END $function$;
REVOKE ALL ON FUNCTION private.olfx_retry_initial_history(uuid) FROM PUBLIC,anon,authenticated,service_role;
