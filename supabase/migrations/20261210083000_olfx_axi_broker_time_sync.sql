-- Axi broker day: New York 17:00, including US daylight saving time.
-- Existing occurred_at values are treated as UTC instants; do not rewrite trade history.
CREATE OR REPLACE FUNCTION private.olfx_command_snapshot()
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
CREATE OR REPLACE VIEW public.olon_own_account_statistics AS
WITH base AS (
         SELECT a.id AS account_id,
            a.student_id,
            d.id AS deal_id,
            d.deal_type,
            d.entry_type,
            d.occurred_at,
            d.comment AS balance_comment,
            COALESCE((NULLIF(d.broker_time, ''::text))::timestamp without time zone, CASE WHEN a.broker_server ~* '^Axi-' THEN (d.occurred_at AT TIME ZONE 'America/New_York') + interval '7 hours' ELSE d.occurred_at AT TIME ZONE 'UTC' END) AS business_time,
                CASE
                    WHEN (a.broker_server ~* '^Axi-'::text) THEN ((now() AT TIME ZONE 'America/New_York'::text) + '07:00:00'::interval)
                    ELSE (now() AT TIME ZONE 'UTC'::text)
                END AS server_now,
            COALESCE(d.profit, (0)::numeric) AS profit,
            COALESCE(d.commission, (0)::numeric) AS commission,
            COALESCE(d.swap, (0)::numeric) AS swap,
            COALESCE(d.fee, (0)::numeric) AS fee,
            (((COALESCE(d.profit, (0)::numeric) + COALESCE(d.commission, (0)::numeric)) + COALESCE(d.swap, (0)::numeric)) + COALESCE(d.fee, (0)::numeric)) AS net,
            (d.deal_type = ANY (ARRAY['DEAL_TYPE_BUY'::text, 'DEAL_TYPE_SELL'::text])) AS trade,
            (d.entry_type = ANY (ARRAY['DEAL_ENTRY_OUT'::text, 'DEAL_ENTRY_OUT_BY'::text, 'DEAL_ENTRY_INOUT'::text])) AS closed
           FROM ((olon_own_accounts a
             LEFT JOIN olon_mt_sync_state s ON ((s.provider_account_id = a.provider_account_id)))
             LEFT JOIN olon_mt_deals d ON (((d.student_id = a.student_id) AND
                CASE
                    WHEN (COALESCE(s.source_version, 1) >= 2) THEN (d.provider_account_id = a.provider_account_id)
                    ELSE (((a.vault_account_id IS NOT NULL) AND (d.vault_account_id = a.vault_account_id)) OR ((a.vault_account_id IS NULL) AND (d.provider_account_id = a.provider_account_id)))
                END)))
          WHERE (a.status <> 'revoked'::text)
        )
 SELECT account_id,
    student_id,
    count(deal_id) FILTER (WHERE (trade AND closed)) AS closed_trades,
    count(deal_id) FILTER (WHERE (trade AND closed AND (net > (0)::numeric))) AS wins,
    COALESCE(sum(net) FILTER (WHERE trade), (0)::numeric) AS net_profit,
    COALESCE(sum(net) FILTER (WHERE (trade AND (date_trunc('month'::text, business_time) = date_trunc('month'::text, server_now)))), (0)::numeric) AS month_net,
    count(deal_id) AS total_deals,
    count(deal_id) FILTER (WHERE (trade AND closed AND (net < (0)::numeric))) AS losses,
    count(deal_id) FILTER (WHERE (trade AND closed AND (net = (0)::numeric))) AS breakeven_trades,
    COALESCE(sum(net) FILTER (WHERE (trade AND ((business_time)::date = (server_now)::date))), (0)::numeric) AS today_net,
    COALESCE(sum(net) FILTER (WHERE (trade AND (date_trunc('week'::text, business_time) = date_trunc('week'::text, server_now)))), (0)::numeric) AS week_net,
    COALESCE(sum(net) FILTER (WHERE (trade AND closed AND (net > (0)::numeric))), (0)::numeric) AS gross_profit,
    COALESCE(sum((- net)) FILTER (WHERE (trade AND closed AND (net < (0)::numeric))), (0)::numeric) AS gross_loss,
    COALESCE(sum(profit) FILTER (WHERE ((deal_type = 'DEAL_TYPE_BALANCE'::text) AND (profit > (0)::numeric) AND ((balance_comment ~~* 'DEP %'::text) OR (balance_comment ~~* 'DEPOSIT %'::text)))), (0)::numeric) AS deposits,
    COALESCE(sum((- profit)) FILTER (WHERE ((deal_type = 'DEAL_TYPE_BALANCE'::text) AND (profit < (0)::numeric) AND ((balance_comment ~~* 'WDL %'::text) OR (balance_comment ~~* 'WDR %'::text) OR (balance_comment ~~* 'WITHDRAWAL %'::text)))), (0)::numeric) AS withdrawals,
    COALESCE(sum(((commission + swap) + fee)) FILTER (WHERE trade), (0)::numeric) AS fees,
    max(occurred_at) FILTER (WHERE (trade AND closed)) AS last_closed_trade_at,
    COALESCE(sum(profit) FILTER (WHERE ((deal_type = 'DEAL_TYPE_BALANCE'::text) AND (profit > (0)::numeric) AND (balance_comment ~~* 'Transfer from%'::text))), (0)::numeric) AS transfer_in,
    COALESCE(sum((- profit)) FILTER (WHERE ((deal_type = 'DEAL_TYPE_BALANCE'::text) AND (profit < (0)::numeric) AND (balance_comment ~~* 'Transfer to%'::text))), (0)::numeric) AS transfer_out,
    COALESCE(sum(profit) FILTER (WHERE ((deal_type = 'DEAL_TYPE_BALANCE'::text) AND (balance_comment !~~* 'DEP %'::text) AND (balance_comment !~~* 'DEPOSIT %'::text) AND (balance_comment !~~* 'WDL %'::text) AND (balance_comment !~~* 'WDR %'::text) AND (balance_comment !~~* 'WITHDRAWAL %'::text) AND (balance_comment !~~* 'Transfer from%'::text) AND (balance_comment !~~* 'Transfer to%'::text))), (0)::numeric) AS balance_adjustments
   FROM base
  GROUP BY account_id, student_id;
CREATE OR REPLACE FUNCTION private.olon_own_account_stats(p_student_id uuid)
 RETURNS TABLE(own_id uuid, closed_trades bigint, wins bigint, net_profit numeric, month_net numeric, total_deals bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 SELECT a.id,
  count(d.id) FILTER (WHERE d.deal_type IN ('DEAL_TYPE_BUY','DEAL_TYPE_SELL') AND d.entry_type IN ('DEAL_ENTRY_OUT','DEAL_ENTRY_OUT_BY','DEAL_ENTRY_INOUT'))::bigint,
  count(d.id) FILTER (WHERE d.deal_type IN ('DEAL_TYPE_BUY','DEAL_TYPE_SELL') AND d.entry_type IN ('DEAL_ENTRY_OUT','DEAL_ENTRY_OUT_BY','DEAL_ENTRY_INOUT')
   AND (coalesce(d.profit,0)+coalesce(d.commission,0)+coalesce(d.swap,0)+coalesce(d.fee,0)) > 0)::bigint,
  coalesce(sum(coalesce(d.profit,0)+coalesce(d.commission,0)+coalesce(d.swap,0)+coalesce(d.fee,0))
   FILTER (WHERE d.deal_type IN ('DEAL_TYPE_BUY','DEAL_TYPE_SELL')),0)::numeric,
  coalesce(sum(coalesce(d.profit,0)+coalesce(d.commission,0)+coalesce(d.swap,0)+coalesce(d.fee,0))
   FILTER (WHERE d.deal_type IN ('DEAL_TYPE_BUY','DEAL_TYPE_SELL') AND
   d.occurred_at >= (CASE WHEN a.broker_server ~* '^Axi-' THEN ((date_trunc('month', (now() AT TIME ZONE 'America/New_York') + interval '7 hours') - interval '7 hours') AT TIME ZONE 'America/New_York') ELSE (date_trunc('month',now() AT TIME ZONE 'America/Puerto_Rico') AT TIME ZONE 'America/Puerto_Rico') END) AND d.occurred_at <= now()),0)::numeric,
  count(d.id)::bigint
 FROM public.olon_own_accounts a
 LEFT JOIN public.olon_mt_deals d ON d.provider_account_id=a.provider_account_id AND d.student_id=a.student_id
 WHERE a.student_id=p_student_id AND a.status<>'revoked'
 GROUP BY a.id
$function$;
