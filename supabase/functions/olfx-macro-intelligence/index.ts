import {loadCalendar} from './calendar.mjs';
import {BLS_SERIES,FRED_SERIES,blsPoints,fredPoints,transform,metric,inflationMetric,outlook} from './core.mjs';
const cors = {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Content-Type':'application/json','Cache-Control':'no-store'};
const env=Deno.env.toObject();
function secret(provider:string) {
  const candidates=[`${provider}_API_KEY`,`${provider}_APIKEY`,`${provider}_KEY`,provider];
  for(const name of candidates){const key=Object.keys(env).find(k=>k.toUpperCase()===name);if(key && env[key]?.trim())return env[key].trim();}
  return '';
}
const url=Deno.env.get('SUPABASE_URL')!, service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
async function db(path:string, method='GET', body?:unknown) {
  const response=await fetch(`${url}/rest/v1/olfx_macro_cache?${path}`,{method,headers:{apikey:service,Authorization:`Bearer ${service}`,'Content-Type':'application/json',Prefer:'return=representation'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw new Error('cache_unavailable');
  return response.json();
}
async function jsonFetch(endpoint:string, init:RequestInit={}) {
  const response=await fetch(endpoint,{...init,signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw new Error(`provider_http_${response.status}`);
  return response.json();
}
async function load() {
  const now=new Date(), today=now.toISOString().slice(0,10), errors:string[]=[], metrics:any[]=[];
  const fredKey=secret('FRED'),blsKey=secret('BLS');
  const calendarPromise=loadCalendar(fredKey,now);
  const providers={bls:blsKey?'pending':'missing_key',fred:fredKey?'pending':'missing_key'};
  await Promise.all([
    (async()=>{
      if(!blsKey){errors.push('BLS: falta configurar la clave de API.');return;}
      try{
        const data=await jsonFetch('https://api.bls.gov/publicAPI/v2/timeseries/data/',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({seriesid:Object.values(BLS_SERIES),startyear:String(now.getUTCFullYear()-4),endyear:String(now.getUTCFullYear()),registrationkey:blsKey})});
        if(data.status!=='REQUEST_SUCCEEDED')throw new Error('provider_rejected');
        for(const [id,seriesId] of Object.entries(BLS_SERIES)){
          const points=blsPoints(data.Results?.series?.find((s:any)=>s.seriesID===seriesId));
          const history=transform(points,id==='cpi'||id==='core'?'yoy':id==='payrolls'?'change':'level');
          metrics.push(id==='cpi'||id==='core'?inflationMetric(id,points,'BLS',seriesId,now):metric(id,history,'BLS',seriesId,now));
        }
        providers.bls=metrics.filter(m=>m.source==='BLS' && m.value!==null).length===4?'ok':'partial';
        if(providers.bls!=='ok')errors.push('BLS: algunas series no están disponibles.');
      }catch{providers.bls='error';errors.push('BLS: no se pudo consultar la fuente. Se reintentará automáticamente.');}
    })(),
    (async()=>{
      if(!fredKey){errors.push('FRED: falta configurar la clave de API.');return;}
      const results=await Promise.allSettled(Object.entries(FRED_SERIES).map(async([id,seriesId])=>{
        const params=new URLSearchParams({series_id:seriesId,api_key:fredKey,file_type:'json',sort_order:'desc',limit:'1100',observation_end:today});
        const data=await jsonFetch(`https://api.stlouisfed.org/fred/series/observations?${params}`);
        if(!Array.isArray(data.observations))throw new Error('provider_rejected');
        return metric(id,fredPoints(data),'FRED',seriesId,now);
      }));
      for(const r of results)if(r.status==='fulfilled')metrics.push(r.value);
      providers.fred=results.every(r=>r.status==='fulfilled'&&r.value.value!==null)?'ok':results.some(r=>r.status==='fulfilled'&&r.value.value!==null)?'partial':'error';
      if(providers.fred!=='ok')errors.push('FRED: una o más series no se pudieron consultar.');
    })()
  ]);
  for(const [id,sourceId] of Object.entries({...BLS_SERIES,...FRED_SERIES}))if(!metrics.some(m=>m.id===id))metrics.push(metric(id,[],Object.hasOwn(BLS_SERIES,id)?'BLS':'FRED',sourceId,now));
  return {version:5,calendar:await calendarPromise,checkedAt:now.toISOString(),providers,errors,metrics,outlook:outlook(metrics)};
}
Deno.serve(async(req:Request)=>{
  if(req.method==='OPTIONS')return new Response('ok',{headers:cors});
  if(!['GET','POST'].includes(req.method))return new Response(JSON.stringify({error:'method_not_allowed'}),{status:405,headers:cors});
  // Gateway verifies JWT. This endpoint returns only shared, public economic statistics.
  // Cache writes and provider credentials are restricted to this server process.
  try{
    const now=new Date(), rows=await db('id=eq.main&select=*'), cached=rows[0];
    if(!cached)throw new Error('cache_unavailable');
    if(cached.payload?.version===5 && Date.parse(cached.refresh_after)>now.getTime())return new Response(JSON.stringify({...cached.payload,nextCheckAt:cached.refresh_after,servedFromCache:true}),{headers:cors});
    const lease=await db(`id=eq.main&locked_until=lt.${encodeURIComponent(now.toISOString())}${cached.payload?.version===5?'&refresh_after=lte.'+encodeURIComponent(now.toISOString()):''}`,'PATCH',{locked_until:new Date(now.getTime()+90000).toISOString()});
    if(!lease.length){
      if(cached.payload)return new Response(JSON.stringify({...cached.payload,nextCheckAt:new Date(now.getTime()+15000).toISOString(),refreshing:true}),{headers:cors});
      return new Response(JSON.stringify({error:'refresh_in_progress',message:'Preparando la primera lectura macroeconómica. Reintenta en unos segundos.'}),{status:503,headers:{...cors,'Retry-After':'10'}});
    }
    let payload;
    try{payload=await load();}catch{
      await db('id=eq.main','PATCH',{locked_until:'1970-01-01T00:00:00Z',refresh_after:new Date(Date.now()+60000).toISOString()});
      throw new Error('provider_unavailable');
    }
    const partial=payload.errors.length>0||payload.calendar.errors.length>0;
    // Preserve previous valid observations if one upstream provider is temporarily unavailable.
    for(const m of payload.metrics)if(m.value===null){const previous=cached.payload?.metrics?.find((old:any)=>old.id===m.id&&old.value!==null);if(previous)Object.assign(m,previous,{stale:true,retained:true});}
    payload.outlook=outlook(payload.metrics);
    const nextCheckAt=new Date(Date.now()+(partial?5:30)*60000).toISOString();
    await db('id=eq.main','PATCH',{payload,refresh_after:nextCheckAt,locked_until:'1970-01-01T00:00:00Z'});
    return new Response(JSON.stringify({...payload,nextCheckAt,servedFromCache:false}),{headers:cors});
  }catch{
    return new Response(JSON.stringify({error:'macro_unavailable',message:'No se pudo cargar Macro Intelligence. Vuelve a intentarlo.'}),{status:503,headers:cors});
  }
});
