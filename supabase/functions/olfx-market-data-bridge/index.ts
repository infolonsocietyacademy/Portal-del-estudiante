// Fixed-source Market Data bridge. Existing portal identity and RLS are checked on every request.
const authBase='https://xanhhfashgkyrvphprts.supabase.co';
const authKey="sb_publishable_JQ9TWOn3GvY2nTth0JLHIQ_AtTgwz8B";
const source='https://www.proptraderz.com/wp-json/wp/v2/pages/8263?_fields=content';
const publicPage='https://www.proptraderz.com/market-direction-analyzer/';
const origins=new Set(['https://portal.olonsocietyacademy.com','https://infolonsocietyacademy.github.io']);
const ttl=300000, retryMs=60000, maxBytes=5000000;
let cache=null, pending=null, failure=null;
function answer(body,status,headers){return new Response(JSON.stringify(body),{status,headers:{...headers,'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});}
function fail(status,message){return Object.assign(new Error(message),{status});}
async function boundedText(response){
  if(Number(response.headers.get('content-length'))>maxBytes) throw fail(502,'Respuesta demasiado grande');
  const reader=response.body?.getReader();
  if(!reader)throw fail(502,'Respuesta vacía');
  const decoder=new TextDecoder();let size=0,output='';
  try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBytes){await reader.cancel();throw fail(502,'Respuesta demasiado grande');}output+=decoder.decode(value,{stream:true});}return output+decoder.decode();}
  finally{reader.releaseLock();}
}
async function upstream(url,isHtml){
  const response=await fetch(url,{headers:{Accept:isHtml?'text/html':'application/json'},redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!response.ok){await response.body?.cancel();throw fail(response.status,'PropTraderz HTTP '+response.status);}
  const raw=await boundedText(response);
  let html=raw;
  if(!isHtml){try{html=JSON.parse(raw)?.content?.rendered;}catch{throw fail(422,'WordPress no devolvió JSON válido');}}
  if(typeof html!=='string'||!html.includes('nqp-gex-card')||!/_gex["']/.test(html))throw fail(422,'No se encontró el formato GEX esperado');
  return {content:{rendered:html},retrievedAt:new Date().toISOString(),source:isHtml?'public-page':'wordpress'};
}
async function refresh(){
  try{return await upstream(source,false);}catch(e){
    // A missing page or changed format may have a public HTML representation.
    // Explicit refusals and rate limits are not retried or circumvented.
    if(![404,410,422].includes(e.status))throw e;
    return upstream(publicPage,true);
  }
}
async function load(){
  if(cache&&Date.now()-cache.at<ttl)return cache.body;
  if(failure&&Date.now()-failure.at<retryMs)throw failure.error;
  if(!pending)pending=refresh().then(body=>{cache={body,at:Date.now()};failure=null;return body;}).catch(error=>{failure={error,at:Date.now()};throw error;}).finally(()=>{pending=null;});
  return pending;
}
Deno.serve(async req=>{
  const origin=req.headers.get('origin')||'';
  const cors={'Vary':'Origin','Access-Control-Allow-Methods':'GET, OPTIONS','Access-Control-Allow-Headers':'authorization, apikey, x-client-info, content-type','Access-Control-Max-Age':'600'};
  if(origins.has(origin))cors['Access-Control-Allow-Origin']=origin;
  if(origin&&!origins.has(origin))return answer({error:'Origen no permitido'},403,cors);
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
  if(req.method!=='GET')return answer({error:'Método no permitido'},405,cors);
  const authorization=req.headers.get('authorization')||'';
  if(!/^Bearer [A-Za-z0-9._-]+$/.test(authorization))return answer({error:'Sesión requerida'},401,cors);
  try{
    const headers={apikey:authKey,Authorization:authorization};
    const userResponse=await fetch(authBase+'/auth/v1/user',{headers,signal:AbortSignal.timeout(5000)});
    if(!userResponse.ok)return answer({error:'Sesión no válida'},401,cors);
    const user=await userResponse.json();
    if(!/^[a-f0-9-]{36}$/i.test(user.id||''))return answer({error:'Sesión no válida'},401,cors);
    const profileResponse=await fetch(authBase+'/rest/v1/profiles?select=market_data_enabled,status,role&id=eq.'+encodeURIComponent(user.id),{headers,signal:AbortSignal.timeout(5000)});
    if(!profileResponse.ok)return answer({error:'No se pudo comprobar el permiso'},503,cors);
    const profile=(await profileResponse.json())[0];
    if(!((profile?.role==='admin'&&profile.status==='active')||(profile?.market_data_enabled===true&&['active','approved'].includes(profile.status))))return answer({error:'Market Data no autorizado'},403,cors);
    try{return answer(await load(),200,cors);}
    catch(e){console.warn('market_upstream_failure',e.status||'network',e.message);return answer({error:e.status?'Fuente externa: '+e.message:'Fuente externa no disponible',upstreamStatus:e.status||null},502,cors);}
  }catch(e){console.warn('market_auth_failure',e.name);return answer({error:'No se pudo validar la sesión'},503,cors);}
});
