CREATE OR REPLACE FUNCTION public.olon_automatic_top3_bundle(p_week text,p_month text,p_year text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO '' AS $function$
 SELECT jsonb_build_object(
 'weekly',coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.rank) FROM public.olon_automatic_top3('weekly',p_week) r),'[]'::jsonb),
 'monthly',coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.rank) FROM public.olon_automatic_top3('monthly',p_month) r),'[]'::jsonb),
 'annual',coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.rank) FROM public.olon_automatic_top3('annual',p_year) r),'[]'::jsonb))
$function$;
REVOKE ALL ON FUNCTION public.olon_automatic_top3_bundle(text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.olon_automatic_top3_bundle(text,text,text) TO authenticated;
