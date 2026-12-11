CREATE OR REPLACE FUNCTION private.olfx_student_ledger_snapshot(p_known text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE uid uuid:=auth.uid(); a record; st record; v record; rev text; gen bigint; rows jsonb; n bigint; started timestamptz:=clock_timestamp();
BEGIN
 IF uid IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=uid AND p.role='student' AND p.status='active') THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
 SELECT x.id,x.provider_account_id,x.vault_account_id,x.platform,x.broker_server,x.login_masked,x.status,x.last_sync_at,x.is_primary INTO a
 FROM public.olon_own_accounts x WHERE x.student_id=uid AND x.admin_deleted_at IS NULL AND x.status<>'revoked' ORDER BY x.is_primary DESC,x.created_at DESC LIMIT 1;
 IF NOT FOUND THEN RETURN jsonb_build_object('linked',false); END IF;
 IF a.platform<>'mt5' OR a.status NOT IN ('active','waiting','error') OR a.last_sync_at IS NULL OR a.provider_account_id IS NULL THEN RETURN jsonb_build_object('linked',false); END IF;
 IF a.vault_account_id IS NOT NULL THEN
 SELECT x.id,x.login_masked INTO v FROM public.olon_mt_vault_accounts x WHERE x.id=a.vault_account_id AND x.student_id=uid AND x.platform='mt5' AND lower(x.broker_server)=lower(a.broker_server) AND x.active_provider_account_id=a.provider_account_id;
 IF NOT FOUND THEN RETURN jsonb_build_object('linked',false,'identity_error',true); END IF;
 END IF;
 SELECT s.provider_account_id,s.vault_account_id,s.balance,s.equity,s.currency,s.last_success_at,s.last_error,s.backfill_done,s.source_version,s.history_revision,s.synced_deals INTO st FROM public.olon_mt_sync_state s WHERE s.student_id=uid AND s.provider_account_id=a.provider_account_id;
 SELECT coalesce((SELECT generation FROM private.olfx_history_generation WHERE student_id=uid),0) INTO gen;
 rev:=md5(jsonb_build_array(uid,a.id,a.provider_account_id,a.vault_account_id,coalesce(st.source_version,1),gen,st.history_revision)::text);
 IF p_known IS DISTINCT FROM rev THEN
 SELECT count(*) INTO n FROM (SELECT 1 FROM public.olon_mt_deals d WHERE d.student_id=uid AND (CASE WHEN a.vault_account_id IS NOT NULL THEN d.vault_account_id=a.vault_account_id ELSE d.provider_account_id=a.provider_account_id END) AND (coalesce(st.source_version,1)<2 OR d.provider_account_id=a.provider_account_id) LIMIT 5001) q;
 IF n>5000 THEN RETURN jsonb_build_object('linked',true,'fallback',true); END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',d.id,'deal_id',d.deal_id,'position_id',d.position_id,'order_id',d.order_id,'occurred_at',d.occurred_at,'broker_time',d.broker_time,'deal_type',d.deal_type,'entry_type',d.entry_type,'symbol',d.symbol,'volume',d.volume,'profit',d.profit,'commission',d.commission,'swap',d.swap,'fee',d.fee,'comment',d.comment,'imported_at',d.imported_at,'provider_account_id',d.provider_account_id) ORDER BY d.occurred_at,d.id),'[]'::jsonb) INTO rows FROM public.olon_mt_deals d WHERE d.student_id=uid AND (CASE WHEN a.vault_account_id IS NOT NULL THEN d.vault_account_id=a.vault_account_id ELSE d.provider_account_id=a.provider_account_id END) AND (coalesce(st.source_version,1)<2 OR d.provider_account_id=a.provider_account_id);
 END IF;
 RETURN jsonb_build_object('linked',true,'account',to_jsonb(a),'state',to_jsonb(st),'revision',rev,'unchanged',p_known IS NOT DISTINCT FROM rev,'deals',rows,'database_ms',round((extract(epoch FROM clock_timestamp()-started)*1000)::numeric,2));
END $function$;
REVOKE ALL ON FUNCTION private.olfx_student_ledger_snapshot(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.olfx_student_ledger_snapshot(text) TO authenticated;
CREATE OR REPLACE FUNCTION public.olfx_student_ledger_snapshot(p_known text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path TO '' AS $function$ SELECT private.olfx_student_ledger_snapshot(p_known) $function$;
REVOKE ALL ON FUNCTION public.olfx_student_ledger_snapshot(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.olfx_student_ledger_snapshot(text) TO authenticated;
