-- Virginia only. Applied migration; do not replay automatically.
CREATE OR REPLACE FUNCTION olfx_trading.read_signed_heartbeat(p_payload text, p_signature text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE secret text; b jsonb; now_epoch bigint; expiry bigint; agents jsonb;
BEGIN
 IF p_payload IS NULL OR octet_length(p_payload)>1024 OR p_signature IS NULL OR p_signature !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'Invalid read ticket' USING ERRCODE='42501'; END IF;
 SELECT decrypted_secret INTO secret FROM vault.decrypted_secrets WHERE name='olfx_va_read_ticket_v1';
 IF secret IS NULL OR encode(extensions.hmac(convert_to(p_payload,'UTF8'),decode(secret,'hex'),'sha256'),'hex') IS DISTINCT FROM p_signature THEN RAISE EXCEPTION 'Invalid read ticket' USING ERRCODE='42501'; END IF;
 b:=p_payload::jsonb; now_epoch:=floor(extract(epoch from clock_timestamp()))::bigint; expiry:=(b->>'exp')::bigint;
 IF b->>'scope' IS DISTINCT FROM 'command_shadow_read' OR b->>'aud' IS DISTINCT FROM 'ucmfiqvppsemplfarqme' OR expiry IS NULL OR expiry<now_epoch OR expiry>now_epoch+65 THEN RAISE EXCEPTION 'Expired or invalid ticket' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'status',status,'last_seen_at',last_seen_at,'monitor_sample',monitor_sample)),'[]'::jsonb) INTO agents FROM public.olon_own_agents WHERE status='paired';
 RETURN jsonb_build_object('region','Virginia','server_at',clock_timestamp(),'agents',agents,
 'service_agents',coalesce((
  SELECT jsonb_agg(jsonb_build_object(
    'agent',v.agent,'last_success_at',s.last_success_at,'duration_ms',s.duration_ms,
    'enabled',coalesce(j.active,false),'last_run_status',r.status,
    'mode',case when v.agent='operations' then 'monitor_only' else 'cache_refresh' end
  ) ORDER BY v.agent)
  FROM (VALUES ('data_engine','olfx-data-engine-v1'),('operations','olfx-operations-v1')) v(agent,jobname)
  LEFT JOIN private.olfx_service_agent_status s ON s.agent=v.agent
  LEFT JOIN cron.job j ON j.jobname=v.jobname
  LEFT JOIN LATERAL (SELECT d.status FROM cron.job_run_details d WHERE d.jobid=j.jobid ORDER BY d.runid DESC LIMIT 1) r ON true
 ),'[]'::jsonb));
END $function$
;