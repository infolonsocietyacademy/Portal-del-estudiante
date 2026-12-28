CREATE OR REPLACE FUNCTION private.olfx_student_ledger_snapshot(p_known text,p_offset integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE uid uuid:=auth.uid(); scopes jsonb; chosen jsonb; a jsonb; st jsonb; rev text; gen bigint; n integer; selected_count integer; currency_count integer; rows jsonb; has_more boolean; started timestamptz:=clock_timestamp();
BEGIN
 IF (auth.uid() IS NOT NULL AND auth.jwt()->>'iss'='https://ucmfiqvppsemplfarqme.supabase.co/auth/v1' AND auth.jwt()->>'role'='authenticated' AND EXISTS(SELECT 1 FROM public.profiles p JOIN auth.users au ON au.id=p.id JOIN auth.sessions sess ON sess.user_id=au.id WHERE p.id=auth.uid() AND p.role='student' AND p.status='active' AND (p.next_payment_date IS NULL OR p.next_payment_date>(now() AT TIME ZONE 'America/Puerto_Rico')::date) AND sess.id::text=auth.jwt()->>'session_id' AND (sess.not_after IS NULL OR sess.not_after>now()) AND au.deleted_at IS NULL AND (au.banned_until IS NULL OR au.banned_until<=now()))) IS NOT TRUE THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
 IF p_offset IS NULL OR p_offset<0 OR p_offset>200000 OR p_offset%1000<>0 THEN RAISE EXCEPTION 'Invalid pagination' USING ERRCODE='22023'; END IF;
 -- One eligible source per physical account; a verified vault is required when present.
 WITH eligible AS (
 SELECT DISTINCT ON (coalesce(x.vault_account_id,x.provider_account_id))
 x.id,x.provider_account_id,x.vault_account_id,x.platform,x.broker_server,x.login_masked,x.status,x.last_sync_at,x.is_primary,x.created_at,
 coalesce(s.source_version,1) source_version,s.balance,s.equity,s.currency,s.last_success_at,s.last_error,s.backfill_done,s.history_revision,s.synced_deals,
 coalesce(x.vault_account_id,x.provider_account_id) account_scope
 FROM public.olon_own_accounts x
 JOIN public.olon_mt_sync_state s ON s.student_id=uid AND s.provider_account_id=x.provider_account_id
 WHERE x.student_id=uid AND x.admin_deleted_at IS NULL AND x.platform='mt5' AND x.status IN ('active','waiting','error') AND x.last_sync_at IS NOT NULL AND s.backfill_done IS TRUE
 AND (x.vault_account_id IS NULL OR EXISTS(SELECT 1 FROM public.olon_mt_vault_accounts v WHERE v.id=x.vault_account_id AND v.student_id=uid AND v.platform='mt5' AND lower(v.broker_server)=lower(x.broker_server) AND v.active_provider_account_id=x.provider_account_id))
 ORDER BY coalesce(x.vault_account_id,x.provider_account_id),x.is_primary DESC,x.last_sync_at DESC,x.id
 )
 SELECT coalesce(jsonb_agg(to_jsonb(eligible) ORDER BY is_primary DESC,created_at,id),'[]'::jsonb),count(*),count(DISTINCT coalesce(nullif(currency,''),'UNKNOWN')) INTO scopes,n,currency_count FROM eligible;
 IF n=0 THEN RETURN jsonb_build_object('linked',false,'account_count',0); END IF;
 a:=scopes->0;
 -- The existing accounting views use a single monetary unit. Never sum different currencies.
 chosen:=CASE WHEN currency_count>1 OR EXISTS(SELECT 1 FROM jsonb_array_elements(scopes) x WHERE coalesce(x->>'currency','') !~ '^[A-Z]{3}$') THEN jsonb_build_array(a) ELSE scopes END;
 selected_count:=jsonb_array_length(chosen);
 SELECT jsonb_build_object('balance',CASE WHEN count(balance)=count(*) THEN sum(balance) END,'equity',CASE WHEN count(equity)=count(*) THEN sum(equity) END,'currency',min(currency),'last_success_at',max(last_success_at),'last_error',max(last_error),'backfill_done',true,'source_version',max(source_version),'history_revision',CASE WHEN selected_count=1 THEN max(history_revision) ELSE md5(jsonb_agg(history_revision ORDER BY id)::text) END,'synced_deals',sum(synced_deals)) INTO st
 FROM jsonb_to_recordset(chosen) AS x(id uuid,balance numeric,equity numeric,currency text,last_success_at timestamptz,last_error text,source_version integer,history_revision text,synced_deals bigint);
 SELECT coalesce((SELECT generation FROM private.olfx_history_generation WHERE student_id=uid),0) INTO gen;
 SELECT md5(jsonb_build_array(uid,gen,jsonb_agg(jsonb_build_array(id,account_scope,provider_account_id,source_version,history_revision,is_primary) ORDER BY id),n,selected_count)::text) INTO rev
 FROM jsonb_to_recordset(chosen) AS x(id uuid,account_scope uuid,provider_account_id uuid,source_version integer,history_revision text,is_primary boolean);
 IF p_offset>0 AND p_known IS DISTINCT FROM rev THEN RETURN jsonb_build_object('linked',true,'changed',true,'revision',rev); END IF;
 IF p_offset>0 OR p_known IS DISTINCT FROM rev THEN
 WITH selected AS (SELECT * FROM jsonb_to_recordset(chosen) AS x(account_scope uuid,provider_account_id uuid,vault_account_id uuid,source_version integer,broker_server text,login_masked text)),
 page AS (
 SELECT d.id,d.deal_id,d.position_id,d.order_id,d.occurred_at,d.broker_time,d.deal_type,d.entry_type,d.symbol,d.volume,d.profit,d.commission,d.swap,d.fee,d.comment,d.imported_at,d.provider_account_id,x.account_scope,x.broker_server,x.login_masked
 FROM selected x JOIN public.olon_mt_deals d ON d.student_id=uid AND (CASE WHEN x.vault_account_id IS NOT NULL THEN d.vault_account_id=x.vault_account_id ELSE d.provider_account_id=x.provider_account_id END) AND (x.source_version<2 OR d.provider_account_id=x.provider_account_id)
 ORDER BY d.occurred_at,d.id OFFSET p_offset LIMIT 1001
 ), numbered AS (SELECT *,row_number() OVER(ORDER BY occurred_at,id) rn FROM page)
 SELECT coalesce(jsonb_agg(to_jsonb(numbered)-'rn' ORDER BY occurred_at,id) FILTER(WHERE rn<=1000),'[]'::jsonb),count(*)>1000 INTO rows,has_more FROM numbered;
 END IF;
 RETURN jsonb_build_object('linked',true,'account',a,'state',st,'account_count',n,'selected_count',selected_count,'mixed_currencies',n<>selected_count,'revision',rev,'unchanged',p_offset=0 AND p_known IS NOT DISTINCT FROM rev,'deals',rows,'has_more',coalesce(has_more,false),'database_ms',round((extract(epoch FROM clock_timestamp()-started)*1000)::numeric,2));
END $function$;
REVOKE ALL ON FUNCTION private.olfx_student_ledger_snapshot(text,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.olfx_student_ledger_snapshot(text,integer) TO authenticated;
CREATE OR REPLACE FUNCTION public.olfx_student_ledger_snapshot(p_known text,p_offset integer)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path TO '' AS $function$ SELECT private.olfx_student_ledger_snapshot(p_known,p_offset) $function$;
REVOKE ALL ON FUNCTION public.olfx_student_ledger_snapshot(text,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.olfx_student_ledger_snapshot(text,integer) TO authenticated;
