CREATE OR REPLACE FUNCTION public.olfx_va_adopt_mt5_writer_lease(p_hash text, p_origin jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE a public.olon_own_accounts%ROWTYPE; w olfx_trading.mt5_native_writer_accounts%ROWTYPE; o public.olon_own_accounts%ROWTYPE;
BEGIN
 SELECT * INTO o FROM jsonb_populate_record(NULL::public.olon_own_accounts,p_origin);
 IF o.id IS NULL OR o.sync_lease_id IS NULL OR o.sync_lease_until<=clock_timestamp() OR o.status<>'waiting' THEN RETURN 'invalid'; END IF;
 SELECT * INTO w FROM olfx_trading.mt5_native_writer_accounts WHERE account_id=o.id AND enabled FOR UPDATE;
 IF NOT FOUND THEN RETURN 'disabled'; END IF;
 SELECT t.* INTO a FROM public.olon_own_accounts t JOIN public.olon_own_agents g ON g.id=t.agent_id AND g.status='paired' AND g.token_hash=p_hash
 WHERE t.id=o.id AND t.admin_deleted_at IS NULL FOR UPDATE OF t;
 IF NOT FOUND OR a.student_id IS DISTINCT FROM o.student_id OR a.provider_account_id IS DISTINCT FROM o.provider_account_id OR a.vault_account_id IS DISTINCT FROM o.vault_account_id OR a.agent_id IS DISTINCT FROM o.agent_id OR a.identity_fingerprint IS DISTINCT FROM o.identity_fingerprint OR a.platform IS DISTINCT FROM o.platform OR a.broker_server IS DISTINCT FROM o.broker_server OR o.encrypted_payload IS NULL OR o.admin_deleted_at IS NOT NULL THEN RETURN 'identity_changed'; END IF;
 IF w.lease_id=o.sync_lease_id AND w.last_finished THEN RETURN 'completed'; END IF;
 IF a.sync_lease_id=o.sync_lease_id AND a.status='waiting' AND a.sync_lease_until>clock_timestamp() THEN RETURN 'adopted'; END IF;
 IF a.sync_lease_id IS NOT NULL OR EXISTS(SELECT 1 FROM olfx_trading.mt5_native_projection_outbox e WHERE e.account_id=a.id AND e.acknowledged_at IS NULL) THEN RETURN 'busy'; END IF;
 -- First-time registrations can adopt an authenticated origin lease only after
 -- their writer is explicitly enabled and both regions agree on the vault identity.
 -- A blank state is not evidence of a broker connection; retain the production fence.
 IF a.status<>'active' AND NOT(
  a.status IN ('registered','waiting','error') AND a.last_sync_at IS NULL
  AND a.vault_account_id IS NOT NULL
  AND EXISTS(SELECT 1 FROM public.olon_mt_sync_state s
    WHERE s.provider_account_id=a.provider_account_id AND s.student_id=a.student_id
    AND s.vault_account_id=a.vault_account_id AND s.last_success_at IS NULL AND NOT s.backfill_done
    AND s.source_version=1 AND s.synced_deals=0)
 ) THEN RETURN 'busy'; END IF;
 UPDATE olfx_trading.mt5_native_writer_accounts SET lease_id=o.sync_lease_id,last_finished=false WHERE account_id=a.id;
 UPDATE public.olon_own_accounts SET encrypted_payload=o.encrypted_payload,is_primary=o.is_primary,status='waiting',sync_lease_id=o.sync_lease_id,sync_lease_until=o.sync_lease_until,updated_at=clock_timestamp() WHERE id=a.id;
 RETURN 'adopted';
END $function$
;
DO $validation$
DECLARE s uuid; g uuid; h text; a uuid; v uuid; lease uuid; o jsonb; result text; marker text:='OLFX-LEASE-VALIDATION-20261227';
BEGIN
 SELECT p.id INTO s FROM public.profiles p WHERE p.role='student' AND p.status='active' AND NOT EXISTS(SELECT 1 FROM public.olon_own_accounts x WHERE x.student_id=p.id AND x.status<>'revoked') LIMIT 1;
 SELECT id,token_hash INTO g,h FROM public.olon_own_agents WHERE status='paired' LIMIT 1;
 IF s IS NULL OR g IS NULL OR h IS NULL THEN RAISE EXCEPTION 'Missing isolated validation prerequisites'; END IF;
 BEGIN
  a:=public.olon_own_connect_account(s,g,marker,'992026122701239100','{"validation":true}'::jsonb);
  lease:=gen_random_uuid();
  SELECT to_jsonb(x)||jsonb_build_object('sync_lease_id',lease,'sync_lease_until',clock_timestamp()+interval '15 minutes','status','waiting') INTO o FROM public.olon_own_accounts x WHERE x.id=a;
  IF public.olfx_va_adopt_mt5_writer_lease(h,o)<>'disabled' THEN RAISE EXCEPTION 'Unapproved writer accepted'; END IF;
  INSERT INTO olfx_trading.mt5_native_writer_accounts(account_id,enabled) VALUES(a,true);
  IF public.olfx_va_adopt_mt5_writer_lease(h,o)<>'busy' THEN RAISE EXCEPTION 'Missing vault accepted'; END IF;
  v:=public.olon_mt_register_own_vault(a,'992026122701239100','mt5',marker);
  UPDATE public.olon_mt_sync_state st SET vault_account_id=v FROM public.olon_own_accounts x WHERE x.id=a AND st.provider_account_id=x.provider_account_id;
  SELECT to_jsonb(x)||jsonb_build_object('sync_lease_id',lease,'sync_lease_until',clock_timestamp()+interval '15 minutes','status','waiting') INTO o FROM public.olon_own_accounts x WHERE x.id=a;
  IF public.olfx_va_adopt_mt5_writer_lease(h,o||jsonb_build_object('student_id',gen_random_uuid()))<>'identity_changed' THEN RAISE EXCEPTION 'Wrong owner accepted'; END IF;
  result:=public.olfx_va_adopt_mt5_writer_lease(h,o);
  IF result<>'adopted' OR NOT EXISTS(SELECT 1 FROM public.olon_own_accounts WHERE id=a AND sync_lease_id=lease AND status='waiting' AND last_sync_at IS NULL) THEN RAISE EXCEPTION 'Prepared first lease not accepted'; END IF;
  IF public.olfx_va_adopt_mt5_writer_lease(h,o)<>'adopted' THEN RAISE EXCEPTION 'Lease retry not idempotent'; END IF;
  RAISE EXCEPTION 'Intentional rollback of synthetic registration, vault and writer' USING ERRCODE='PZ004';
 EXCEPTION WHEN SQLSTATE 'PZ004' THEN NULL;
 END;
 IF EXISTS(SELECT 1 FROM public.olon_own_accounts WHERE broker_server=marker) OR EXISTS(SELECT 1 FROM public.olon_mt_vault_accounts WHERE broker_server=marker) THEN RAISE EXCEPTION 'Synthetic rows persisted'; END IF;
 IF has_function_privilege('anon','public.olfx_va_adopt_mt5_writer_lease(text,jsonb)','EXECUTE') OR has_function_privilege('authenticated','public.olfx_va_adopt_mt5_writer_lease(text,jsonb)','EXECUTE') THEN RAISE EXCEPTION 'Direct client access'; END IF;
END
$validation$;