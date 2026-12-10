-- Extra Turbo: exact existing history calculations, cached per account.
CREATE TABLE private.olfx_history_generation(student_id uuid PRIMARY KEY, generation bigint NOT NULL DEFAULT 1);
CREATE TABLE private.olfx_history_cache(account_id uuid PRIMARY KEY, student_id uuid NOT NULL, identity_key jsonb NOT NULL, generation bigint NOT NULL, broker_day date NOT NULL, expires_at timestamptz NOT NULL, payload jsonb NOT NULL);
ALTER TABLE private.olfx_history_generation ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.olfx_history_cache ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.olfx_history_generation,private.olfx_history_cache FROM PUBLIC,anon,authenticated;
CREATE FUNCTION private.olfx_history_dirty() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  INSERT INTO private.olfx_history_generation AS g(student_id) SELECT DISTINCT student_id FROM new_rows WHERE student_id IS NOT NULL ORDER BY student_id ON CONFLICT(student_id) DO UPDATE SET generation=g.generation+1;
 ELSIF TG_OP='DELETE' THEN
  INSERT INTO private.olfx_history_generation AS g(student_id) SELECT DISTINCT student_id FROM old_rows WHERE student_id IS NOT NULL ORDER BY student_id ON CONFLICT(student_id) DO UPDATE SET generation=g.generation+1;
 ELSE
  INSERT INTO private.olfx_history_generation AS g(student_id) SELECT student_id FROM (SELECT student_id FROM new_rows UNION SELECT student_id FROM old_rows) x WHERE student_id IS NOT NULL ORDER BY student_id ON CONFLICT(student_id) DO UPDATE SET generation=g.generation+1;
 END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION private.olfx_history_dirty() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER olfx_history_dirty_insert AFTER INSERT ON public.olon_mt_deals REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION private.olfx_history_dirty();
CREATE TRIGGER olfx_history_dirty_update AFTER UPDATE ON public.olon_mt_deals REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION private.olfx_history_dirty();
CREATE TRIGGER olfx_history_dirty_delete AFTER DELETE ON public.olon_mt_deals REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION private.olfx_history_dirty();

CREATE FUNCTION private.olfx_command_history(p_account uuid,p_student uuid,p_provider uuid,p_vault uuid,p_broker text,p_source integer) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path='' AS $$
DECLARE g bigint; day_key date; key_data jsonb; result jsonb; expiry timestamptz; next_deal timestamptz; can_write boolean;
BEGIN
 SELECT coalesce((SELECT generation FROM private.olfx_history_generation WHERE student_id=p_student),0) INTO g;
 day_key := CASE WHEN p_broker ~* '^Axi-' THEN ((now() AT TIME ZONE 'America/New_York')+interval '7 hours')::date ELSE (now() AT TIME ZONE 'America/Puerto_Rico')::date END;
 key_data := jsonb_build_array(p_provider,p_vault,p_broker,p_source);
 SELECT c.payload INTO result FROM private.olfx_history_cache c WHERE c.account_id=p_account AND c.student_id=p_student AND c.identity_key=key_data AND c.generation=g AND c.broker_day=day_key AND c.expires_at>now();
 IF FOUND THEN RETURN result; END IF;
 can_write := pg_try_advisory_xact_lock(hashtextextended('olfx-history:'||p_account::text,0));
 SELECT to_jsonb(v)||jsonb_build_object('closed_trades',t.closed_trades,'net_profit',t.net_profit,'wins',t.wins,'losses',t.losses,'last_closed_trade_at',t.last_closed_trade_at) INTO result
 FROM public.olon_own_accounts a
 LEFT JOIN public.olon_own_account_statistics t ON t.account_id=a.id AND t.student_id=a.student_id
 LEFT JOIN LATERAL (
 SELECT coalesce(sum(coalesce(d.profit,0)+coalesce(d.commission,0)+coalesce(d.swap,0)+coalesce(d.fee,0)) FILTER (WHERE d.occurred_at >= (CASE WHEN a.broker_server ~* '^Axi-' THEN ((date_trunc('day', (now() AT TIME ZONE 'America/New_York') + interval '7 hours') - interval '7 hours') AT TIME ZONE 'America/New_York') ELSE (date_trunc('day',now() AT TIME ZONE 'America/Puerto_Rico') AT TIME ZONE 'America/Puerto_Rico') END)),0) AS today_net,
 coalesce(sum(d.volume) FILTER (WHERE d.entry_type IN ('DEAL_ENTRY_OUT','DEAL_ENTRY_OUT_BY','DEAL_ENTRY_INOUT') AND d.occurred_at >= (CASE WHEN a.broker_server ~* '^Axi-' THEN ((date_trunc('day', (now() AT TIME ZONE 'America/New_York') + interval '7 hours') - interval '7 hours') AT TIME ZONE 'America/New_York') ELSE (date_trunc('day',now() AT TIME ZONE 'America/Puerto_Rico') AT TIME ZONE 'America/Puerto_Rico') END)),0) AS lots_today,
 coalesce(sum(d.volume) FILTER (WHERE d.entry_type IN ('DEAL_ENTRY_OUT','DEAL_ENTRY_OUT_BY','DEAL_ENTRY_INOUT') AND d.occurred_at >= (CASE WHEN a.broker_server ~* '^Axi-' THEN ((date_trunc('week', (now() AT TIME ZONE 'America/New_York') + interval '7 hours') - interval '7 hours') AT TIME ZONE 'America/New_York') ELSE (date_trunc('week',now() AT TIME ZONE 'America/Puerto_Rico') AT TIME ZONE 'America/Puerto_Rico') END)),0) AS lots_week,
 coalesce(sum(d.volume) FILTER (WHERE d.entry_type IN ('DEAL_ENTRY_OUT','DEAL_ENTRY_OUT_BY','DEAL_ENTRY_INOUT') AND d.occurred_at >= (CASE WHEN a.broker_server ~* '^Axi-' THEN ((date_trunc('month', (now() AT TIME ZONE 'America/New_York') + interval '7 hours') - interval '7 hours') AT TIME ZONE 'America/New_York') ELSE (date_trunc('month',now() AT TIME ZONE 'America/Puerto_Rico') AT TIME ZONE 'America/Puerto_Rico') END)),0) AS lots_month,
 coalesce(sum(d.volume) FILTER (WHERE d.entry_type IN ('DEAL_ENTRY_OUT','DEAL_ENTRY_OUT_BY','DEAL_ENTRY_INOUT')),0) AS lots_total
 FROM public.olon_mt_deals d
 WHERE d.student_id=a.student_id
 AND ((a.vault_account_id IS NOT NULL AND d.vault_account_id=a.vault_account_id)
 OR (a.vault_account_id IS NULL AND d.provider_account_id=a.provider_account_id))
 AND d.deal_type IN ('DEAL_TYPE_BUY','DEAL_TYPE_SELL')
 AND d.entry_type IN ('DEAL_ENTRY_OUT','DEAL_ENTRY_OUT_BY','DEAL_ENTRY_INOUT')
 AND d.occurred_at <= now()
 ) v ON true
 WHERE a.id=p_account AND a.student_id=p_student;
 IF can_write AND result IS NOT NULL THEN
  SELECT min(d.occurred_at) INTO next_deal FROM public.olon_mt_deals d WHERE d.student_id=p_student AND ((p_vault IS NOT NULL AND d.vault_account_id=p_vault) OR (p_vault IS NULL AND d.provider_account_id=p_provider)) AND d.occurred_at>now();
  expiry:=least(now()+interval '10 minutes',coalesce(next_deal,'infinity'::timestamptz));
  INSERT INTO private.olfx_history_cache(account_id,student_id,identity_key,generation,broker_day,expires_at,payload) VALUES(p_account,p_student,key_data,g,day_key,expiry,result)
  ON CONFLICT(account_id) DO UPDATE SET student_id=excluded.student_id,identity_key=excluded.identity_key,generation=excluded.generation,broker_day=excluded.broker_day,expires_at=excluded.expires_at,payload=excluded.payload;
 END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION private.olfx_command_history(uuid,uuid,uuid,uuid,text,integer) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION private.olfx_command_snapshot_uncached()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result jsonb;
BEGIN
 IF (SELECT auth.uid()) IS NULL OR NOT (SELECT private.is_olon_admin()) THEN
  RAISE EXCEPTION 'Only active administrators may access Command Center' USING ERRCODE='42501';
 END IF;
 SELECT jsonb_build_object(
 'server_at',now(),
 'agents',coalesce((SELECT jsonb_agg(jsonb_build_object('id',g.id,'status',g.status,'last_seen_at',g.last_seen_at)) FROM public.olon_own_agents g WHERE g.status='paired'),'[]'::jsonb),
 'accounts',coalesce((SELECT jsonb_agg(jsonb_build_object(
 'id',a.id,'student_id',a.student_id,'name',p.full_name,'student_status',p.status,'login',a.login_masked,'broker',a.broker_server,'status',a.status,'last_sync_at',a.last_sync_at,'has_error',a.last_error IS NOT NULL AND a.last_error <> '', 'agent_id',a.agent_id,'vault_id',a.vault_account_id,
 'broker_day',CASE WHEN a.broker_server ~* '^Axi-' THEN ((now() AT TIME ZONE 'America/New_York') + interval '7 hours')::date ELSE (now() AT TIME ZONE 'America/Puerto_Rico')::date END,'session_start_at',(CASE WHEN a.broker_server ~* '^Axi-' THEN ((date_trunc('day', (now() AT TIME ZONE 'America/New_York') + interval '7 hours') - interval '7 hours') AT TIME ZONE 'America/New_York') ELSE (date_trunc('day',now() AT TIME ZONE 'America/Puerto_Rico') AT TIME ZONE 'America/Puerto_Rico') END),'balance',s.balance,'equity',s.equity,'currency',s.currency,'last_success_at',s.last_success_at,'last_attempt_at',s.last_attempt_at,'backfill_done',s.backfill_done,'synced_deals',s.synced_deals,
 'lots_today',CASE WHEN a.last_sync_at IS NOT NULL OR s.last_success_at IS NOT NULL THEN v.lots_today ELSE NULL END,'lots_week',CASE WHEN a.last_sync_at IS NOT NULL OR s.last_success_at IS NOT NULL THEN v.lots_week ELSE NULL END,'lots_month',CASE WHEN a.last_sync_at IS NOT NULL OR s.last_success_at IS NOT NULL THEN v.lots_month ELSE NULL END,'lots_total',CASE WHEN a.last_sync_at IS NOT NULL OR s.last_success_at IS NOT NULL THEN v.lots_total ELSE NULL END,'closed_trades',t.closed_trades,'today_net',CASE WHEN a.last_sync_at IS NOT NULL OR s.last_success_at IS NOT NULL THEN v.today_net ELSE NULL END,'net_profit',t.net_profit,'wins',t.wins,'losses',t.losses,'last_closed_trade_at',t.last_closed_trade_at
 ) ORDER BY a.last_sync_at DESC NULLS LAST,a.id) FROM public.olon_own_accounts a
 LEFT JOIN public.profiles p ON p.id=a.student_id
 LEFT JOIN public.olon_mt_sync_state s ON s.provider_account_id=a.provider_account_id AND s.student_id=a.student_id
 LEFT JOIN public.olon_own_account_statistics t ON t.account_id=a.id AND t.student_id=a.student_id
 LEFT JOIN LATERAL (
 SELECT coalesce(sum(coalesce(d.profit,0)+coalesce(d.commission,0)+coalesce(d.swap,0)+coalesce(d.fee,0)) FILTER (WHERE d.occurred_at >= (CASE WHEN a.broker_server ~* '^Axi-' THEN ((date_trunc('day', (now() AT TIME ZONE 'America/New_York') + interval '7 hours') - interval '7 hours') AT TIME ZONE 'America/New_York') ELSE (date_trunc('day',now() AT TIME ZONE 'America/Puerto_Rico') AT TIME ZONE 'America/Puerto_Rico') END)),0) AS today_net,
 coalesce(sum(d.volume) FILTER (WHERE d.entry_type IN ('DEAL_ENTRY_OUT','DEAL_ENTRY_OUT_BY','DEAL_ENTRY_INOUT') AND d.occurred_at >= (CASE WHEN a.broker_server ~* '^Axi-' THEN ((date_trunc('day', (now() AT TIME ZONE 'America/New_York') + interval '7 hours') - interval '7 hours') AT TIME ZONE 'America/New_York') ELSE (date_trunc('day',now() AT TIME ZONE 'America/Puerto_Rico') AT TIME ZONE 'America/Puerto_Rico') END)),0) AS lots_today,
 coalesce(sum(d.volume) FILTER (WHERE d.entry_type IN ('DEAL_ENTRY_OUT','DEAL_ENTRY_OUT_BY','DEAL_ENTRY_INOUT') AND d.occurred_at >= (CASE WHEN a.broker_server ~* '^Axi-' THEN ((date_trunc('week', (now() AT TIME ZONE 'America/New_York') + interval '7 hours') - interval '7 hours') AT TIME ZONE 'America/New_York') ELSE (date_trunc('week',now() AT TIME ZONE 'America/Puerto_Rico') AT TIME ZONE 'America/Puerto_Rico') END)),0) AS lots_week,
 coalesce(sum(d.volume) FILTER (WHERE d.entry_type IN ('DEAL_ENTRY_OUT','DEAL_ENTRY_OUT_BY','DEAL_ENTRY_INOUT') AND d.occurred_at >= (CASE WHEN a.broker_server ~* '^Axi-' THEN ((date_trunc('month', (now() AT TIME ZONE 'America/New_York') + interval '7 hours') - interval '7 hours') AT TIME ZONE 'America/New_York') ELSE (date_trunc('month',now() AT TIME ZONE 'America/Puerto_Rico') AT TIME ZONE 'America/Puerto_Rico') END)),0) AS lots_month,
 coalesce(sum(d.volume) FILTER (WHERE d.entry_type IN ('DEAL_ENTRY_OUT','DEAL_ENTRY_OUT_BY','DEAL_ENTRY_INOUT')),0) AS lots_total
 FROM public.olon_mt_deals d
 WHERE d.student_id=a.student_id
 AND ((a.vault_account_id IS NOT NULL AND d.vault_account_id=a.vault_account_id)
 OR (a.vault_account_id IS NULL AND d.provider_account_id=a.provider_account_id))
 AND d.deal_type IN ('DEAL_TYPE_BUY','DEAL_TYPE_SELL')
 AND d.entry_type IN ('DEAL_ENTRY_OUT','DEAL_ENTRY_OUT_BY','DEAL_ENTRY_INOUT')
 AND d.occurred_at <= now()
 ) v ON true
 WHERE a.admin_deleted_at IS NULL AND a.status <> 'revoked'),'[]'::jsonb)
 ) INTO result;
 RETURN result;
END $function$;
REVOKE ALL ON FUNCTION private.olfx_command_snapshot_uncached() FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION private.olfx_command_snapshot()
 RETURNS jsonb
 LANGUAGE plpgsql
 VOLATILE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result jsonb;
BEGIN
 IF (SELECT auth.uid()) IS NULL OR NOT (SELECT private.is_olon_admin()) THEN
  RAISE EXCEPTION 'Only active administrators may access Command Center' USING ERRCODE='42501';
 END IF;
 SELECT jsonb_build_object(
 'server_at',now(),
 'agents',coalesce((SELECT jsonb_agg(jsonb_build_object('id',g.id,'status',g.status,'last_seen_at',g.last_seen_at)) FROM public.olon_own_agents g WHERE g.status='paired'),'[]'::jsonb),
 'accounts',coalesce((SELECT jsonb_agg(jsonb_build_object(
 'id',a.id,'student_id',a.student_id,'name',p.full_name,'student_status',p.status,'login',a.login_masked,'broker',a.broker_server,'status',a.status,'last_sync_at',a.last_sync_at,'has_error',a.last_error IS NOT NULL AND a.last_error <> '', 'agent_id',a.agent_id,'vault_id',a.vault_account_id,
 'broker_day',CASE WHEN a.broker_server ~* '^Axi-' THEN ((now() AT TIME ZONE 'America/New_York') + interval '7 hours')::date ELSE (now() AT TIME ZONE 'America/Puerto_Rico')::date END,'session_start_at',(CASE WHEN a.broker_server ~* '^Axi-' THEN ((date_trunc('day', (now() AT TIME ZONE 'America/New_York') + interval '7 hours') - interval '7 hours') AT TIME ZONE 'America/New_York') ELSE (date_trunc('day',now() AT TIME ZONE 'America/Puerto_Rico') AT TIME ZONE 'America/Puerto_Rico') END),'balance',s.balance,'equity',s.equity,'currency',s.currency,'last_success_at',s.last_success_at,'last_attempt_at',s.last_attempt_at,'backfill_done',s.backfill_done,'synced_deals',s.synced_deals,
 'lots_today',CASE WHEN a.last_sync_at IS NOT NULL OR s.last_success_at IS NOT NULL THEN v.lots_today ELSE NULL END,'lots_week',CASE WHEN a.last_sync_at IS NOT NULL OR s.last_success_at IS NOT NULL THEN v.lots_week ELSE NULL END,'lots_month',CASE WHEN a.last_sync_at IS NOT NULL OR s.last_success_at IS NOT NULL THEN v.lots_month ELSE NULL END,'lots_total',CASE WHEN a.last_sync_at IS NOT NULL OR s.last_success_at IS NOT NULL THEN v.lots_total ELSE NULL END,'closed_trades',v.closed_trades,'today_net',CASE WHEN a.last_sync_at IS NOT NULL OR s.last_success_at IS NOT NULL THEN v.today_net ELSE NULL END,'net_profit',v.net_profit,'wins',v.wins,'losses',v.losses,'last_closed_trade_at',v.last_closed_trade_at
 ) ORDER BY a.last_sync_at DESC NULLS LAST,a.id) FROM public.olon_own_accounts a
 LEFT JOIN public.profiles p ON p.id=a.student_id
 LEFT JOIN public.olon_mt_sync_state s ON s.provider_account_id=a.provider_account_id AND s.student_id=a.student_id
 LEFT JOIN LATERAL jsonb_to_record(private.olfx_command_history(a.id,a.student_id,a.provider_account_id,a.vault_account_id,a.broker_server,coalesce(s.source_version,1))) AS v(today_net numeric,lots_today numeric,lots_week numeric,lots_month numeric,lots_total numeric,closed_trades bigint,net_profit numeric,wins bigint,losses bigint,last_closed_trade_at timestamptz) ON true
 WHERE a.admin_deleted_at IS NULL AND a.status <> 'revoked'),'[]'::jsonb)
 ) INTO result;
 RETURN result;
END $function$;
