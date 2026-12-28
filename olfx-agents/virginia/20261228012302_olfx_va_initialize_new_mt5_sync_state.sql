CREATE OR REPLACE FUNCTION public.olon_own_connect_account(p_student_id uuid, p_agent_id uuid, p_server text, p_login text, p_payload jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_key bytea; v_identity text; v_id uuid; v_count integer;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('olon_own_account_links',0));
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_student_id AND status='active')
 OR NOT EXISTS(SELECT 1 FROM public.olon_own_agents WHERE id=p_agent_id AND status='paired')
 OR trim(p_login)!~'^[0-9]{4,20}$' OR length(trim(p_server)) NOT BETWEEN 2 AND 120
 OR jsonb_typeof(p_payload)<>'object' THEN RAISE EXCEPTION 'Invalid MT5 registration' USING ERRCODE='22023'; END IF;
 SELECT secret INTO v_key FROM olon_internal.mt_vault_identity_secret WHERE slot=1;
 IF v_key IS NULL THEN RAISE EXCEPTION 'Identity key unavailable'; END IF;
 v_identity=encode(extensions.hmac(convert_to('mt5|'||lower(trim(p_server))||'|'||trim(p_login),'UTF8'),v_key,'sha256'),'hex');
 IF EXISTS(SELECT 1 FROM public.olon_own_accounts a WHERE a.status<>'revoked' AND a.platform='mt5'
 AND (a.identity_fingerprint=v_identity OR (a.identity_fingerprint IS NULL
 AND lower(trim(a.broker_server))=lower(trim(p_server)) AND right(a.login_masked,4)=right(trim(p_login),4)))) THEN
  RAISE EXCEPTION 'MT5_ACCOUNT_EXISTS' USING ERRCODE='23505';
 END IF;
 SELECT count(*) INTO v_count FROM public.olon_own_accounts WHERE student_id=p_student_id AND status<>'revoked';
 IF v_count>=10 THEN RAISE EXCEPTION 'MT5_ACCOUNT_LIMIT' USING ERRCODE='P0001'; END IF;
 INSERT INTO public.olon_own_accounts(student_id,agent_id,platform,broker_server,login_masked,encrypted_payload,status,is_primary,identity_fingerprint)
 VALUES(p_student_id,p_agent_id,'mt5',trim(p_server),'••••'||right(trim(p_login),4),p_payload,'waiting',
 NOT EXISTS(SELECT 1 FROM public.olon_own_accounts WHERE student_id=p_student_id AND status<>'revoked' AND is_primary),v_identity)
 RETURNING id INTO v_id;
 -- Initialize a blank first-sync state atomically. Do not claim a lease,
 -- mark data verified, enable a writer, or link an existing vault before broker authentication.
 INSERT INTO public.olon_mt_sync_state(provider_account_id,student_id,backfill_done,source_version)
 SELECT a.provider_account_id,a.student_id,false,1 FROM public.olon_own_accounts a WHERE a.id=v_id;
 RETURN v_id;
END; $function$
;
DO $validation$
DECLARE s uuid; other_s uuid; g uuid; a uuid; b uuid; marker text:='OLFX-INIT-VALIDATION-20261227';
BEGIN
 SELECT p.id INTO s FROM public.profiles p WHERE p.role='student' AND p.status='active' AND NOT EXISTS(SELECT 1 FROM public.olon_own_accounts a WHERE a.student_id=p.id AND a.status<>'revoked') LIMIT 1;
 SELECT p.id INTO other_s FROM public.profiles p WHERE p.role='student' AND p.status='active' AND p.id<>s LIMIT 1;
 SELECT id INTO g FROM public.olon_own_agents WHERE status='paired' LIMIT 1;
 IF s IS NULL OR other_s IS NULL OR g IS NULL THEN RAISE EXCEPTION 'Missing isolated validation prerequisites'; END IF;
 BEGIN
   a:=public.olon_own_connect_account(s,g,marker,'990261227000004812','{"validation":true}'::jsonb);
   IF NOT EXISTS (SELECT 1 FROM public.olon_own_accounts x JOIN public.olon_mt_sync_state st ON x.provider_account_id=st.provider_account_id AND x.student_id=st.student_id WHERE x.id=a AND x.status='waiting' AND x.is_primary AND x.last_sync_at IS NULL AND x.vault_account_id IS NULL AND st.vault_account_id IS NULL AND st.last_success_at IS NULL AND st.balance IS NULL AND st.equity IS NULL AND st.backfill_done=false AND st.source_version=1 AND st.synced_deals=0) THEN RAISE EXCEPTION 'New account did not initialize an unverified empty state'; END IF;
   BEGIN
    PERFORM public.olon_own_connect_account(other_s,g,lower(marker),'990261227000004812','{"validation":true}'::jsonb);
    RAISE EXCEPTION 'Duplicate allowed';
   EXCEPTION WHEN unique_violation THEN NULL;
   END;
   b:=public.olon_own_connect_account(s,g,marker,'880261227000004812','{"validation":true}'::jsonb);
   IF a=b THEN RAISE EXCEPTION 'Distinct identities merged'; END IF;
   IF EXISTS(SELECT 1 FROM olfx_trading.mt5_native_writer_accounts WHERE account_id IN (a,b) AND enabled) THEN RAISE EXCEPTION 'Unexpected writer enabled'; END IF;
   RAISE EXCEPTION 'Intentional rollback of synthetic registrations' USING ERRCODE='PZ003';
 EXCEPTION WHEN SQLSTATE 'PZ003' THEN NULL;
 END;
 IF EXISTS(SELECT 1 FROM public.olon_own_accounts WHERE broker_server=marker) THEN RAISE EXCEPTION 'Synthetic account rollback failed'; END IF;
 IF has_function_privilege('anon','public.olon_own_connect_account(uuid,uuid,text,text,jsonb)','EXECUTE') OR has_function_privilege('authenticated','public.olon_own_connect_account(uuid,uuid,text,text,jsonb)','EXECUTE') THEN RAISE EXCEPTION 'Direct client access'; END IF;
END
$validation$;