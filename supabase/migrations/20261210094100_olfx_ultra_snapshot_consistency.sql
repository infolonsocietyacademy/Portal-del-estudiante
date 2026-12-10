CREATE OR REPLACE FUNCTION private.olfx_command_ultra_snapshot() RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
DECLARE started timestamptz:=clock_timestamp(); result jsonb; enriched jsonb; version_map jsonb;
BEGIN
 IF (SELECT auth.uid()) IS NULL OR NOT (SELECT private.is_olon_admin()) THEN RAISE EXCEPTION 'Only active administrators may access Command Center' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_object_agg(a.id::text,jsonb_build_object('history_generation',coalesce(g.generation,0)::text,'source_version',coalesce(s.source_version,1))),'{}'::jsonb) INTO version_map
 FROM public.olon_own_accounts a LEFT JOIN public.olon_mt_sync_state s ON s.provider_account_id=a.provider_account_id AND s.student_id=a.student_id LEFT JOIN private.olfx_history_generation g ON g.student_id=a.student_id WHERE a.admin_deleted_at IS NULL AND a.status<>'revoked';
 result:=private.olfx_command_snapshot();
 SELECT coalesce(jsonb_agg(x.value||coalesce(version_map->(x.value->>'id'),'{}'::jsonb) ORDER BY x.ordinality),'[]'::jsonb) INTO enriched FROM jsonb_array_elements(result->'accounts') WITH ORDINALITY AS x(value,ordinality);
 RETURN jsonb_set(result,'{accounts}',enriched)||jsonb_build_object('database_ms',round((extract(epoch FROM clock_timestamp()-started)*1000)::numeric,2));
END $$;