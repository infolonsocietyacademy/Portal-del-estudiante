ALTER TABLE public.olon_own_accounts ADD COLUMN monitor_sample jsonb;

ALTER TABLE public.olon_own_agents ADD COLUMN monitor_sample jsonb;

CREATE OR REPLACE FUNCTION private.olfx_command_snapshot()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result jsonb;
BEGIN
 IF (SELECT auth.uid()) IS NULL OR NOT (SELECT private.is_olon_admin()) THEN
  RAISE EXCEPTION 'Only active administrators may access Command Center' USING ERRCODE='42501';
 END IF;
 SELECT jsonb_build_object(
 'server_at',now(),
 'agents',coalesce((SELECT jsonb_agg(jsonb_build_object('id',g.id,'status',g.status,'last_seen_at',g.last_seen_at,'monitor_sample',g.monitor_sample)) FROM public.olon_own_agents g WHERE g.status='paired'),'[]'::jsonb),
 'accounts',coalesce((SELECT jsonb_agg(jsonb_build_object(
 'id',a.id,'student_id',a.student_id,'monitor_sample',a.monitor_sample,
 'history_generation',coalesce(gen.generation,0)::text,'source_version',coalesce(s.source_version,1),'name',p.full_name,'student_status',p.status,'login',a.login_masked,'broker',a.broker_server,'status',a.status,'last_sync_at',a.last_sync_at,'has_error',a.last_error IS NOT NULL AND a.last_error <> '', 'agent_id',a.agent_id,'vault_id',a.vault_account_id,
 'broker_day',CASE WHEN a.broker_server ~* '^Axi-' THEN ((now() AT TIME ZONE 'America/New_York') + interval '7 hours')::date ELSE (now() AT TIME ZONE 'America/Puerto_Rico')::date END,'session_start_at',(CASE WHEN a.broker_server ~* '^Axi-' THEN ((date_trunc('day', (now() AT TIME ZONE 'America/New_York') + interval '7 hours') - interval '7 hours') AT TIME ZONE 'America/New_York') ELSE (date_trunc('day',now() AT TIME ZONE 'America/Puerto_Rico') AT TIME ZONE 'America/Puerto_Rico') END),'balance',s.balance,'equity',s.equity,'currency',s.currency,'last_success_at',s.last_success_at,'last_attempt_at',s.last_attempt_at,'backfill_done',s.backfill_done,'synced_deals',s.synced_deals,
 'lots_today',CASE WHEN a.last_sync_at IS NOT NULL OR s.last_success_at IS NOT NULL THEN v.lots_today ELSE NULL END,'lots_week',CASE WHEN a.last_sync_at IS NOT NULL OR s.last_success_at IS NOT NULL THEN v.lots_week ELSE NULL END,'lots_month',CASE WHEN a.last_sync_at IS NOT NULL OR s.last_success_at IS NOT NULL THEN v.lots_month ELSE NULL END,'lots_total',CASE WHEN a.last_sync_at IS NOT NULL OR s.last_success_at IS NOT NULL THEN v.lots_total ELSE NULL END,'closed_trades',v.closed_trades,'today_net',CASE WHEN a.last_sync_at IS NOT NULL OR s.last_success_at IS NOT NULL THEN v.today_net ELSE NULL END,'net_profit',v.net_profit,'wins',v.wins,'losses',v.losses,'last_closed_trade_at',v.last_closed_trade_at
 ) ORDER BY a.last_sync_at DESC NULLS LAST,a.id) FROM public.olon_own_accounts a
 LEFT JOIN public.profiles p ON p.id=a.student_id
 LEFT JOIN public.olon_mt_sync_state s ON s.provider_account_id=a.provider_account_id AND s.student_id=a.student_id
 LEFT JOIN private.olfx_history_generation gen ON gen.student_id=a.student_id
 LEFT JOIN private.olfx_history_cache cache ON cache.account_id=a.id AND cache.student_id=a.student_id
  AND cache.generation=coalesce(gen.generation,0) AND cache.expires_at>now()
  AND cache.identity_key=jsonb_build_array(a.provider_account_id,a.vault_account_id,a.broker_server,coalesce(s.source_version,1),'single-scan-v2')
  AND cache.broker_day=CASE WHEN a.broker_server ~* '^Axi-' THEN ((now() AT TIME ZONE 'America/New_York')+interval '7 hours')::date ELSE (now() AT TIME ZONE 'America/Puerto_Rico')::date END
 LEFT JOIN LATERAL jsonb_to_record(coalesce(cache.payload,private.olfx_command_history(a.id,a.student_id,a.provider_account_id,a.vault_account_id,a.broker_server,coalesce(s.source_version,1)))) AS v(today_net numeric,lots_today numeric,lots_week numeric,lots_month numeric,lots_total numeric,closed_trades bigint,net_profit numeric,wins bigint,losses bigint,last_closed_trade_at timestamptz) ON true
 WHERE a.admin_deleted_at IS NULL AND a.status <> 'revoked'),'[]'::jsonb)
 ) INTO result;
 RETURN result;
END $function$;

CREATE OR REPLACE FUNCTION private.olfx_command_ultra_snapshot()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE started timestamptz := clock_timestamp(); result jsonb;
BEGIN
 result := private.olfx_command_snapshot();
 RETURN result || jsonb_build_object('database_ms',round((extract(epoch FROM clock_timestamp()-started)*1000)::numeric,2));
END $function$;

CREATE OR REPLACE FUNCTION private.olfx_live_account(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v jsonb;
BEGIN
 SELECT jsonb_build_object('id',a.id,'monitor_sample',a.monitor_sample,'student_id',a.student_id,'broker',a.broker_server,'agent_id',a.agent_id,'vault_id',a.vault_account_id,'status',a.status,'has_error',a.last_error IS NOT NULL AND a.last_error<>'','last_sync_at',a.last_sync_at,'last_success_at',s.last_success_at,'last_attempt_at',s.last_attempt_at,'balance',s.balance,'equity',s.equity,'currency',s.currency,'backfill_done',s.backfill_done,'synced_deals',s.synced_deals,'source_version',coalesce(s.source_version,1),'history_generation',coalesce(g.generation,0)::text) INTO v
 FROM public.olon_own_accounts a LEFT JOIN public.olon_mt_sync_state s ON s.provider_account_id=a.provider_account_id AND s.student_id=a.student_id LEFT JOIN private.olfx_history_generation g ON g.student_id=a.student_id WHERE a.id=p_id AND a.admin_deleted_at IS NULL AND a.status<>'revoked';
 PERFORM private.olfx_live_put('account',p_id,coalesce(v,jsonb_build_object('id',p_id,'removed',true)));
END $function$;

CREATE OR REPLACE FUNCTION private.olfx_live_source_trigger()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE a_id uuid; provider uuid; student uuid; agent uuid;
BEGIN
 IF TG_TABLE_NAME='olon_own_accounts' THEN
  IF TG_OP='DELETE' THEN PERFORM private.olfx_live_account(OLD.id); ELSE PERFORM private.olfx_live_account(NEW.id); END IF;
 ELSIF TG_TABLE_NAME='olon_mt_sync_state' THEN
  IF TG_OP='DELETE' THEN provider:=OLD.provider_account_id;student:=OLD.student_id; ELSE provider:=NEW.provider_account_id;student:=NEW.student_id; END IF;
  FOR a_id IN SELECT a.id FROM public.olon_own_accounts a WHERE a.provider_account_id=provider AND a.student_id=student LOOP PERFORM private.olfx_live_account(a_id); END LOOP;
 ELSIF TG_TABLE_NAME='olon_own_agents' THEN
  IF TG_OP='DELETE' THEN PERFORM private.olfx_live_put('agent',OLD.id,jsonb_build_object('id',OLD.id,'removed',true));
  ELSE PERFORM private.olfx_live_put('agent',NEW.id,CASE WHEN NEW.status='paired' THEN jsonb_build_object('id',NEW.id,'status',NEW.status,'last_seen_at',NEW.last_seen_at,'monitor_sample',NEW.monitor_sample) ELSE jsonb_build_object('id',NEW.id,'removed',true) END); END IF;
 END IF;
 RETURN NULL;
EXCEPTION WHEN OTHERS THEN
 -- Monitoring must never abort a source write. HTTP reconciliation recovers missed signals.
 RAISE WARNING 'OLFX live projection skipped (%)',SQLSTATE;
 RETURN NULL;
END $function$;
