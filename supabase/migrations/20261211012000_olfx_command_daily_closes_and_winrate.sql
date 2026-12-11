CREATE OR REPLACE FUNCTION private.olfx_command_delta_snapshot(p_known jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE started timestamptz := clock_timestamp(); result jsonb; known jsonb;
BEGIN
 IF (SELECT auth.uid()) IS NULL OR NOT (SELECT private.is_olon_admin()) THEN
  RAISE EXCEPTION 'Only active administrators may access Command Center' USING ERRCODE='42501';
 END IF;
 known := CASE WHEN jsonb_typeof(p_known)='object' AND octet_length(p_known::text)<=1000000 THEN p_known ELSE NULL END;
 WITH base AS MATERIALIZED (
 SELECT a.id,a.student_id,a.provider_account_id,a.vault_account_id,a.broker_server,coalesce(s.source_version,1) AS source_version,
 (a.last_sync_at IS NOT NULL OR s.last_success_at IS NOT NULL) AS synced,
 a.last_sync_at,jsonb_build_object('id',a.id,'student_id',a.student_id,'monitor_sample',a.monitor_sample,
 'history_generation',coalesce(gen.generation,0)::text,'source_version',coalesce(s.source_version,1),'name',p.full_name,'student_status',p.status,'login',a.login_masked,'broker',a.broker_server,'status',a.status,'last_sync_at',a.last_sync_at,'has_error',a.last_error IS NOT NULL AND a.last_error <> '', 'agent_id',a.agent_id,'vault_id',a.vault_account_id,
 'broker_day',CASE WHEN a.broker_server ~* '^Axi-' THEN ((now() AT TIME ZONE 'America/New_York') + interval '7 hours')::date ELSE (now() AT TIME ZONE 'America/Puerto_Rico')::date END,'session_start_at',(CASE WHEN a.broker_server ~* '^Axi-' THEN ((date_trunc('day', (now() AT TIME ZONE 'America/New_York') + interval '7 hours') - interval '7 hours') AT TIME ZONE 'America/New_York') ELSE (date_trunc('day',now() AT TIME ZONE 'America/Puerto_Rico') AT TIME ZONE 'America/Puerto_Rico') END),'balance',s.balance,'equity',s.equity,'currency',s.currency,'last_success_at',s.last_success_at,'last_attempt_at',s.last_attempt_at,'backfill_done',s.backfill_done,'synced_deals',s.synced_deals,
 'pr_day',(now() AT TIME ZONE 'America/Puerto_Rico')::date,
 'pr_today_closes',CASE WHEN a.last_sync_at IS NOT NULL OR s.last_success_at IS NOT NULL THEN daily.pr_closes END,
 'pr_today_wins',CASE WHEN a.last_sync_at IS NOT NULL OR s.last_success_at IS NOT NULL THEN daily.pr_wins END,
 'pr_today_losses',CASE WHEN a.last_sync_at IS NOT NULL OR s.last_success_at IS NOT NULL THEN daily.pr_losses END,
 'pr_today_net',CASE WHEN a.last_sync_at IS NOT NULL OR s.last_success_at IS NOT NULL THEN daily.pr_net END,
 'broker_today_closes',CASE WHEN a.last_sync_at IS NOT NULL OR s.last_success_at IS NOT NULL THEN daily.broker_closes END,
 'broker_today_wins',CASE WHEN a.last_sync_at IS NOT NULL OR s.last_success_at IS NOT NULL THEN daily.broker_wins END,
 'broker_today_losses',CASE WHEN a.last_sync_at IS NOT NULL OR s.last_success_at IS NOT NULL THEN daily.broker_losses END) AS meta,cache.payload AS cached
 FROM public.olon_own_accounts a
 LEFT JOIN public.profiles p ON p.id=a.student_id
 LEFT JOIN public.olon_mt_sync_state s ON s.provider_account_id=a.provider_account_id AND s.student_id=a.student_id
 LEFT JOIN private.olfx_history_generation gen ON gen.student_id=a.student_id
 LEFT JOIN private.olfx_history_cache cache ON cache.account_id=a.id AND cache.student_id=a.student_id
  AND cache.generation=coalesce(gen.generation,0) AND cache.expires_at>now()
  AND cache.identity_key=jsonb_build_array(a.provider_account_id,a.vault_account_id,a.broker_server,coalesce(s.source_version,1),'single-scan-v2')
  AND cache.broker_day=CASE WHEN a.broker_server ~* '^Axi-' THEN ((now() AT TIME ZONE 'America/New_York')+interval '7 hours')::date ELSE (now() AT TIME ZONE 'America/Puerto_Rico')::date END

 CROSS JOIN LATERAL (
 SELECT (date_trunc('day',now() AT TIME ZONE 'America/Puerto_Rico') AT TIME ZONE 'America/Puerto_Rico') AS pr_start,
 CASE WHEN a.broker_server ~* '^Axi-' THEN ((date_trunc('day',(now() AT TIME ZONE 'America/New_York')+interval '7 hours')-interval '7 hours') AT TIME ZONE 'America/New_York')
 ELSE (date_trunc('day',now() AT TIME ZONE 'America/Puerto_Rico') AT TIME ZONE 'America/Puerto_Rico') END AS broker_start
 ) bounds
 LEFT JOIN LATERAL (
 SELECT count(*) FILTER (WHERE q.occurred_at>=bounds.pr_start) AS pr_closes,
 count(*) FILTER (WHERE q.occurred_at>=bounds.pr_start AND q.net>0) AS pr_wins,
 count(*) FILTER (WHERE q.occurred_at>=bounds.pr_start AND q.net<0) AS pr_losses,
 coalesce(sum(q.net) FILTER (WHERE q.occurred_at>=bounds.pr_start),0) AS pr_net,
 count(*) FILTER (WHERE q.occurred_at>=bounds.broker_start) AS broker_closes,
 count(*) FILTER (WHERE q.occurred_at>=bounds.broker_start AND q.net>0) AS broker_wins,
 count(*) FILTER (WHERE q.occurred_at>=bounds.broker_start AND q.net<0) AS broker_losses
 FROM (
 SELECT d.occurred_at,coalesce(d.profit,0)+coalesce(d.commission,0)+coalesce(d.swap,0)+coalesce(d.fee,0) AS net
 FROM public.olon_mt_deals d WHERE d.student_id=a.student_id
 AND ((a.vault_account_id IS NOT NULL AND d.vault_account_id=a.vault_account_id) OR (a.vault_account_id IS NULL AND d.provider_account_id=a.provider_account_id))
 AND d.deal_type IN ('DEAL_TYPE_BUY','DEAL_TYPE_SELL') AND d.entry_type IN ('DEAL_ENTRY_OUT','DEAL_ENTRY_OUT_BY','DEAL_ENTRY_INOUT')
 AND d.occurred_at>=least(bounds.pr_start,bounds.broker_start) AND d.occurred_at<=now()
 ) q
 ) daily ON true
 WHERE a.admin_deleted_at IS NULL AND a.status<>'revoked'
 ), keyed AS MATERIALIZED (
 SELECT b.*,CASE WHEN cached IS NOT NULL THEN md5(jsonb_build_array(meta,cached)::text) END AS cached_key FROM base b
 ), changed AS MATERIALIZED (
 SELECT k.*,coalesce(cached,private.olfx_command_history(id,student_id,provider_account_id,vault_account_id,broker_server,source_version)) AS hist
 FROM keyed k WHERE known IS NULL OR cached_key IS NULL OR (known->>id::text) IS DISTINCT FROM cached_key
 ), rows_out AS MATERIALIZED (
 SELECT c.id,c.last_sync_at,md5(jsonb_build_array(c.meta,c.hist)::text) AS row_key,
 c.meta || jsonb_build_object(
 'lots_today',CASE WHEN c.synced THEN v.lots_today ELSE NULL END,
 'lots_week',CASE WHEN c.synced THEN v.lots_week ELSE NULL END,
 'lots_month',CASE WHEN c.synced THEN v.lots_month ELSE NULL END,
 'lots_total',CASE WHEN c.synced THEN v.lots_total ELSE NULL END,
 'closed_trades',v.closed_trades,'today_net',CASE WHEN c.synced THEN v.today_net ELSE NULL END,
 'net_profit',v.net_profit,'wins',v.wins,'losses',v.losses,'last_closed_trade_at',v.last_closed_trade_at
 ) AS payload
 FROM changed c LEFT JOIN LATERAL jsonb_to_record(c.hist) AS v(today_net numeric,lots_today numeric,lots_week numeric,lots_month numeric,lots_total numeric,closed_trades bigint,net_profit numeric,wins bigint,losses bigint,last_closed_trade_at timestamptz) ON true
 )
 SELECT jsonb_build_object(
 'mode',CASE WHEN known IS NULL THEN 'full' WHEN EXISTS(SELECT 1 FROM rows_out) OR EXISTS(SELECT 1 FROM jsonb_object_keys(known) AS x(id) WHERE NOT EXISTS(SELECT 1 FROM keyed k WHERE k.id::text=x.id)) THEN 'delta' ELSE 'light' END,
 'server_at',now(),
 'agents',coalesce((SELECT jsonb_agg(jsonb_build_object('id',g.id,'status',g.status,'last_seen_at',g.last_seen_at,'monitor_sample',g.monitor_sample)) FROM public.olon_own_agents g WHERE g.status='paired'),'[]'::jsonb),
 'accounts',coalesce((SELECT jsonb_agg(payload ORDER BY last_sync_at DESC NULLS LAST,id) FROM rows_out),'[]'::jsonb),
 'keys',coalesce((SELECT jsonb_object_agg(k.id::text,coalesce(o.row_key,k.cached_key)) FROM keyed k LEFT JOIN rows_out o ON o.id=k.id),'{}'::jsonb)
 ) INTO result;
 RETURN result || jsonb_build_object('database_ms',round((extract(epoch FROM clock_timestamp()-started)*1000)::numeric,2),'server_finished_at',clock_timestamp());
END $function$;
REVOKE ALL ON FUNCTION private.olfx_command_delta_snapshot(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.olfx_command_delta_snapshot(jsonb) TO authenticated;
CREATE OR REPLACE FUNCTION public.olfx_command_delta_snapshot(p_known jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path TO '' AS $function$
 SELECT private.olfx_command_delta_snapshot(p_known)
$function$;
REVOKE ALL ON FUNCTION public.olfx_command_delta_snapshot(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.olfx_command_delta_snapshot(jsonb) TO authenticated;
