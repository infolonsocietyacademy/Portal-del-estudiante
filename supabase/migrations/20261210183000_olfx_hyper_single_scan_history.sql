-- Reduce expensive cache misses to a single scan. Keep both existing source matching rules.
CREATE OR REPLACE FUNCTION private.olfx_command_history(p_account uuid, p_student uuid, p_provider uuid, p_vault uuid, p_broker text, p_source integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE g bigint; day_key date; key_data jsonb; result jsonb; expiry timestamptz; next_deal timestamptz; can_write boolean;
BEGIN
 SELECT coalesce((SELECT generation FROM private.olfx_history_generation WHERE student_id=p_student),0) INTO g;
 day_key := CASE WHEN p_broker ~* '^Axi-' THEN ((now() AT TIME ZONE 'America/New_York')+interval '7 hours')::date ELSE (now() AT TIME ZONE 'America/Puerto_Rico')::date END;
 key_data := jsonb_build_array(p_provider,p_vault,p_broker,p_source,'single-scan-v2');
 SELECT c.payload INTO result FROM private.olfx_history_cache c WHERE c.account_id=p_account AND c.student_id=p_student AND c.identity_key=key_data AND c.generation=g AND c.broker_day=day_key AND c.expires_at>now();
 IF FOUND THEN RETURN result; END IF;
 can_write := pg_try_advisory_xact_lock(hashtextextended('olfx-history:'||p_account::text,0));
 -- One scan of account history for all Command Center aggregates. Preserve legacy source-v2 matching.
 SELECT jsonb_build_object(
 'today_net',coalesce(sum(q.net) FILTER(WHERE q.lot_match AND q.closed AND q.occurred_at<=now() AND q.occurred_at>=bounds.day_at),0),
 'lots_today',coalesce(sum(q.volume) FILTER(WHERE q.lot_match AND q.closed AND q.occurred_at<=now() AND q.occurred_at>=bounds.day_at),0),
 'lots_week',coalesce(sum(q.volume) FILTER(WHERE q.lot_match AND q.closed AND q.occurred_at<=now() AND q.occurred_at>=bounds.week_at),0),
 'lots_month',coalesce(sum(q.volume) FILTER(WHERE q.lot_match AND q.closed AND q.occurred_at<=now() AND q.occurred_at>=bounds.month_at),0),
 'lots_total',coalesce(sum(q.volume) FILTER(WHERE q.lot_match AND q.closed AND q.occurred_at<=now()),0),
 'closed_trades',count(*) FILTER(WHERE q.stats_match AND q.closed),
 'net_profit',coalesce(sum(q.net) FILTER(WHERE q.stats_match),0),
 'wins',count(*) FILTER(WHERE q.stats_match AND q.closed AND q.net>0),
 'losses',count(*) FILTER(WHERE q.stats_match AND q.closed AND q.net<0),
 'last_closed_trade_at',max(q.occurred_at) FILTER(WHERE q.stats_match AND q.closed))
 INTO result
 FROM (SELECT
 CASE WHEN p_broker ~* '^Axi-' THEN ((date_trunc('day',(now() AT TIME ZONE 'America/New_York')+interval '7 hours')-interval '7 hours') AT TIME ZONE 'America/New_York') ELSE date_trunc('day',now() AT TIME ZONE 'America/Puerto_Rico') AT TIME ZONE 'America/Puerto_Rico' END day_at,
 CASE WHEN p_broker ~* '^Axi-' THEN ((date_trunc('week',(now() AT TIME ZONE 'America/New_York')+interval '7 hours')-interval '7 hours') AT TIME ZONE 'America/New_York') ELSE date_trunc('week',now() AT TIME ZONE 'America/Puerto_Rico') AT TIME ZONE 'America/Puerto_Rico' END week_at,
 CASE WHEN p_broker ~* '^Axi-' THEN ((date_trunc('month',(now() AT TIME ZONE 'America/New_York')+interval '7 hours')-interval '7 hours') AT TIME ZONE 'America/New_York') ELSE date_trunc('month',now() AT TIME ZONE 'America/Puerto_Rico') AT TIME ZONE 'America/Puerto_Rico' END month_at) bounds
 CROSS JOIN LATERAL (
 SELECT d.occurred_at,d.volume,coalesce(d.profit,0)+coalesce(d.commission,0)+coalesce(d.swap,0)+coalesce(d.fee,0) net,
 d.entry_type IN ('DEAL_ENTRY_OUT','DEAL_ENTRY_OUT_BY','DEAL_ENTRY_INOUT') closed,
 ((p_vault IS NOT NULL AND d.vault_account_id=p_vault) OR (p_vault IS NULL AND d.provider_account_id=p_provider)) lot_match,
 CASE WHEN p_source>=2 THEN d.provider_account_id=p_provider ELSE ((p_vault IS NOT NULL AND d.vault_account_id=p_vault) OR (p_vault IS NULL AND d.provider_account_id=p_provider)) END stats_match
 FROM public.olon_mt_deals d
 WHERE d.student_id=p_student AND d.deal_type IN ('DEAL_TYPE_BUY','DEAL_TYPE_SELL')
 AND ((p_vault IS NOT NULL AND d.vault_account_id=p_vault) OR ((p_vault IS NULL OR p_source>=2) AND d.provider_account_id=p_provider))
 ) q;
 IF can_write AND result IS NOT NULL THEN
  SELECT min(d.occurred_at) INTO next_deal FROM public.olon_mt_deals d WHERE d.student_id=p_student AND ((p_vault IS NOT NULL AND d.vault_account_id=p_vault) OR (p_vault IS NULL AND d.provider_account_id=p_provider)) AND d.occurred_at>now();
  expiry:=least(now()+interval '10 minutes',coalesce(next_deal,'infinity'::timestamptz));
  INSERT INTO private.olfx_history_cache(account_id,student_id,identity_key,generation,broker_day,expires_at,payload) VALUES(p_account,p_student,key_data,g,day_key,expiry,result)
  ON CONFLICT(account_id) DO UPDATE SET student_id=excluded.student_id,identity_key=excluded.identity_key,generation=excluded.generation,broker_day=excluded.broker_day,expires_at=excluded.expires_at,payload=excluded.payload;
 END IF;
 RETURN result;
END $function$;
-- Do not invalidate on identical upserts or imported_at-only changes.
CREATE OR REPLACE FUNCTION private.olfx_history_dirty()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF TG_OP='INSERT' THEN
  INSERT INTO private.olfx_history_generation AS g(student_id) SELECT DISTINCT student_id FROM new_rows WHERE student_id IS NOT NULL ORDER BY student_id ON CONFLICT(student_id) DO UPDATE SET generation=g.generation+1;
 ELSIF TG_OP='DELETE' THEN
  INSERT INTO private.olfx_history_generation AS g(student_id) SELECT DISTINCT student_id FROM old_rows WHERE student_id IS NOT NULL ORDER BY student_id ON CONFLICT(student_id) DO UPDATE SET generation=g.generation+1;
 ELSE
  INSERT INTO private.olfx_history_generation AS g(student_id) SELECT student_id FROM (
 SELECT n.student_id FROM new_rows n FULL JOIN old_rows o USING(id)
 WHERE n.id IS NULL OR o.id IS NULL OR ROW(n.student_id,n.provider_account_id,n.vault_account_id,n.occurred_at,n.deal_type,n.entry_type,n.volume,n.profit,n.commission,n.swap,n.fee) IS DISTINCT FROM ROW(o.student_id,o.provider_account_id,o.vault_account_id,o.occurred_at,o.deal_type,o.entry_type,o.volume,o.profit,o.commission,o.swap,o.fee)
 UNION
 SELECT o.student_id FROM new_rows n FULL JOIN old_rows o USING(id)
 WHERE n.id IS NULL OR o.id IS NULL OR ROW(n.student_id,n.provider_account_id,n.vault_account_id,n.occurred_at,n.deal_type,n.entry_type,n.volume,n.profit,n.commission,n.swap,n.fee) IS DISTINCT FROM ROW(o.student_id,o.provider_account_id,o.vault_account_id,o.occurred_at,o.deal_type,o.entry_type,o.volume,o.profit,o.commission,o.swap,o.fee)
 ) x WHERE student_id IS NOT NULL ORDER BY student_id ON CONFLICT(student_id) DO UPDATE SET generation=g.generation+1;
 END IF;
 RETURN NULL;
END $function$;
