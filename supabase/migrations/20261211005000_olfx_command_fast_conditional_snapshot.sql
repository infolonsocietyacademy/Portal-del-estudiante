CREATE OR REPLACE FUNCTION private.olfx_command_fast_snapshot(p_revision text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE started timestamptz := clock_timestamp(); revision text; cache_ready boolean; result jsonb; agents jsonb;
BEGIN
 IF (SELECT auth.uid()) IS NULL OR NOT (SELECT private.is_olon_admin()) THEN
  RAISE EXCEPTION 'Only active administrators may access Command Center' USING ERRCODE='42501';
 END IF;
 SELECT md5(coalesce(jsonb_agg(jsonb_build_array(
  a.id,a.student_id,p.full_name,p.status,a.monitor_sample,a.provider_account_id,a.vault_account_id,a.broker_server,a.login_masked,a.status,a.last_sync_at,a.last_error IS NOT NULL AND a.last_error<>'',a.agent_id,
  s.source_version,s.balance,s.equity,s.currency,s.last_success_at,s.last_attempt_at,s.backfill_done,s.synced_deals,
  coalesce(gen.generation,0), CASE WHEN a.broker_server ~* '^Axi-' THEN ((now() AT TIME ZONE 'America/New_York')+interval '7 hours')::date ELSE (now() AT TIME ZONE 'America/Puerto_Rico')::date END,
  cache.expires_at
 ) ORDER BY a.id),'[]'::jsonb)::text),coalesce(bool_and(cache.account_id IS NOT NULL),true)
 INTO revision,cache_ready
 FROM public.olon_own_accounts a
 LEFT JOIN public.profiles p ON p.id=a.student_id
 LEFT JOIN public.olon_mt_sync_state s ON s.provider_account_id=a.provider_account_id AND s.student_id=a.student_id
 LEFT JOIN private.olfx_history_generation gen ON gen.student_id=a.student_id
 LEFT JOIN private.olfx_history_cache cache ON cache.account_id=a.id AND cache.student_id=a.student_id
 AND cache.generation=coalesce(gen.generation,0) AND cache.expires_at>now()
 AND cache.identity_key=jsonb_build_array(a.provider_account_id,a.vault_account_id,a.broker_server,coalesce(s.source_version,1),'single-scan-v2')
 AND cache.broker_day=CASE WHEN a.broker_server ~* '^Axi-' THEN ((now() AT TIME ZONE 'America/New_York')+interval '7 hours')::date ELSE (now() AT TIME ZONE 'America/Puerto_Rico')::date END
 WHERE a.admin_deleted_at IS NULL AND a.status<>'revoked';
 IF cache_ready AND p_revision IS NOT NULL AND p_revision=revision THEN
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',g.id,'status',g.status,'last_seen_at',g.last_seen_at,'monitor_sample',g.monitor_sample)),'[]'::jsonb)
  INTO agents FROM public.olon_own_agents g WHERE g.status='paired';
  result:=jsonb_build_object('unchanged',true,'agents',agents,'server_at',now(),'revision',revision);
 ELSE
  result:=private.olfx_command_snapshot() || jsonb_build_object('unchanged',false,'revision',CASE WHEN cache_ready THEN revision ELSE NULL END);
 END IF;
 RETURN result || jsonb_build_object('database_ms',round((extract(epoch FROM clock_timestamp()-started)*1000)::numeric,2),'server_finished_at',clock_timestamp());
END $function$;
REVOKE ALL ON FUNCTION private.olfx_command_fast_snapshot(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.olfx_command_fast_snapshot(text) TO authenticated;
CREATE OR REPLACE FUNCTION public.olfx_command_fast_snapshot(p_revision text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path TO '' AS $function$
 SELECT private.olfx_command_fast_snapshot(p_revision)
$function$;
REVOKE ALL ON FUNCTION public.olfx_command_fast_snapshot(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.olfx_command_fast_snapshot(text) TO authenticated;
