-- Retain exact financial aggregates; expire only on broker rollover, a future deal becoming effective, or generation/identity change.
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
  -- Calendar-aware cache: no artificial 10-minute expiry.
  -- History generation and identity remain mandatory on every cache hit.
  expiry:=least(
    CASE WHEN p_broker ~* '^Axi-' THEN ((day_key+1)::timestamp - interval '7 hours') AT TIME ZONE 'America/New_York'
         ELSE (day_key+1)::timestamp AT TIME ZONE 'America/Puerto_Rico' END,
    coalesce(next_deal,'infinity'::timestamptz));
  INSERT INTO private.olfx_history_cache(account_id,student_id,identity_key,generation,broker_day,expires_at,payload) VALUES(p_account,p_student,key_data,g,day_key,expiry,result)
  ON CONFLICT(account_id) DO UPDATE SET student_id=excluded.student_id,identity_key=excluded.identity_key,generation=excluded.generation,broker_day=excluded.broker_day,expires_at=excluded.expires_at,payload=excluded.payload;
 END IF;
 RETURN result;
END $function$;
