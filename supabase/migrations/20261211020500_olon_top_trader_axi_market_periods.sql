CREATE OR REPLACE FUNCTION private.olon_mt_rank_performance(p_period_type text, p_period_key text)
 RETURNS TABLE(student_id uuid, deposited numeric, net numeric, trade_count bigint, return_pct numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  WITH sources AS (
    SELECT a.student_id, a.provider_account_id,
      coalesce(a.vault_account_id, st.vault_account_id) AS vault_account_id,
      coalesce((to_jsonb(st)->>'source_version')::integer, 1) AS source_version,
      1 AS priority, st.last_success_at, a.broker_server
    FROM public.olon_own_accounts a
    JOIN public.olon_mt_sync_state st ON st.provider_account_id=a.provider_account_id
      AND st.student_id=a.student_id AND st.backfill_done IS TRUE
      AND st.last_success_at IS NOT NULL
    WHERE a.status IN ('active','waiting','error') AND a.last_sync_at IS NOT NULL AND a.admin_deleted_at IS NULL
    UNION ALL
    SELECT a.student_id, a.provider_account_id, st.vault_account_id,
      coalesce((to_jsonb(st)->>'source_version')::integer, 1),
      2, st.last_success_at, a.broker_server
    FROM public.olon_metaapi_accounts a
    JOIN public.olon_mt_sync_state st ON st.provider_account_id=a.provider_account_id
      AND st.student_id=a.student_id AND st.backfill_done IS TRUE
      AND st.last_success_at IS NOT NULL
    WHERE upper(coalesce(a.connection_status,''))='CONNECTED'
      AND upper(coalesce(a.provider_state,''))='DEPLOYED'
  ), preferred AS (
    SELECT s.*, row_number() OVER (
      PARTITION BY s.student_id, s.vault_account_id,
        CASE WHEN s.vault_account_id IS NULL THEN s.provider_account_id END
      ORDER BY s.priority, s.last_success_at DESC, s.provider_account_id
    ) AS source_position
    FROM sources s
  ), deals AS (
    SELECT d.*,
      coalesce(nullif(d.broker_time,'')::timestamp, CASE WHEN matched.broker_server ~* '^Axi-' THEN (d.occurred_at AT TIME ZONE 'America/New_York')+interval '7 hours' ELSE d.occurred_at AT TIME ZONE 'UTC' END) AS business_time
    FROM public.olon_mt_deals d
    JOIN LATERAL (
      SELECT c.broker_server FROM preferred c
      WHERE c.source_position=1 AND c.student_id=d.student_id
        AND CASE
          -- A reconciled native snapshot supersedes the provider archives.
          WHEN c.source_version>=2 THEN d.provider_account_id=c.provider_account_id
          -- Earlier imports share unique vault/ticket keys across providers.
          WHEN c.vault_account_id IS NOT NULL THEN d.vault_account_id=c.vault_account_id
          ELSE d.provider_account_id=c.provider_account_id
        END
      ORDER BY c.priority,c.last_success_at DESC,c.provider_account_id LIMIT 1
    ) matched ON true
  ), period_deals AS (
    SELECT d.*,
      (p_period_type='all'
        OR (p_period_type='weekly' AND to_char(d.business_time,'IYYY-"W"IW')=p_period_key)
        OR (p_period_type='monthly' AND to_char(d.business_time,'YYYY-MM')=p_period_key)
        OR (p_period_type='annual' AND to_char(d.business_time,'YYYY')=p_period_key)) AS in_period
    FROM deals d
  ), sums AS (
    SELECT p.id AS sid,
      coalesce(sum(d.profit) FILTER (WHERE d.deal_type='DEAL_TYPE_BALANCE' AND d.profit>0),0)::numeric AS capital,
      coalesce(sum(d.profit+d.commission+d.swap+d.fee) FILTER (
        WHERE d.deal_type IN ('DEAL_TYPE_BUY','DEAL_TYPE_SELL') AND d.in_period
      ),0)::numeric AS pnl,
      count(d.id) FILTER (WHERE d.deal_type IN ('DEAL_TYPE_BUY','DEAL_TYPE_SELL')
        AND d.entry_type IN ('DEAL_ENTRY_OUT','DEAL_ENTRY_OUT_BY','DEAL_ENTRY_INOUT')
        AND d.in_period)::bigint AS operations
    FROM public.profiles p
    LEFT JOIN period_deals d ON d.student_id=p.id
    WHERE p.role='student'
    GROUP BY p.id
  )
  SELECT s.sid, s.capital, s.pnl, s.operations,
    CASE WHEN s.capital>0 AND s.operations>0
      AND p.status IN ('active','approved')
      AND (p.next_payment_date IS NULL OR p.next_payment_date>(now() AT TIME ZONE 'America/Puerto_Rico')::date)
      AND NOT EXISTS (SELECT 1 FROM private.olon_ranking_exclusions x WHERE x.student_id=s.sid)
    THEN round(s.pnl*100/s.capital,2) ELSE NULL::numeric END
  FROM sums s JOIN public.profiles p ON p.id=s.sid;
$function$
;
