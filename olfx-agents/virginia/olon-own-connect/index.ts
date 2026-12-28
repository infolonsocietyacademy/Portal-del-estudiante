import { createClient } from "npm:@supabase/supabase-js@2.57.0";
import { createRemoteJWKSet, jwtVerify } from "npm:jose@5.9.6";
const cors = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info,x-olfx-agent-token,x-retry-count,traceparent,tracestate,baggage","Access-Control-Allow-Methods":"POST,OPTIONS","Content-Type":"application/json","Cache-Control":"no-store"};
const respond=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:cors});
const url=Deno.env.get("SUPABASE_URL")||"";
const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||Deno.env.get("SUPABASE_SECRET_KEY")||"";
const anon=Deno.env.get("SUPABASE_ANON_KEY")||Deno.env.get("SUPABASE_PUBLISHABLE_KEY")||"";
const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
const validUuid=(v:unknown)=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const sha256=async (value:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)))).map(c=>c.toString(16).padStart(2,"0")).join("");
const b64=(v:unknown,min=1,max=6000)=>typeof v==="string"&&v.length>=min&&v.length<=max&&/^[A-Za-z0-9+/]+={0,2}$/.test(v);
const safeNum=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)&&Math.abs(v)<=1e12;
function monitorSample(value:unknown, fields:Record<string,number>, at:string) {
 if (!value || typeof value!=="object") return null;
 const result:Record<string,number|string>={};
 for (const [field,max] of Object.entries(fields)) {
  const n=(value as Record<string,unknown>)[field];
  if(typeof n==="number" && Number.isFinite(n) && n>=0 && n<=max && (field!=="open_positions" || Number.isInteger(n))) result[field]=n;
 }
 return Object.keys(result).length?{...result,at}:null;
}
const fail=(error:string,status=400)=>respond({error},status);
const iso=(v:unknown)=>{if(typeof v!=="string"||v.length>40)return null;const t=Date.parse(v);return Number.isFinite(t)?new Date(t).toISOString():null};
// Public-key verification of Supabase's asymmetric access tokens.
const PROJECT_JWKS = createRemoteJWKSet(new URL(url+"/auth/v1/.well-known/jwks.json"),{timeoutDuration:6000,cooldownDuration:30000,cacheMaxAge:600000});
async function authenticate(req:Request) {
 const jwt=/^Bearer ([A-Za-z0-9_.-]+)$/i.exec(req.headers.get("authorization")||"")?.[1];
 if(!jwt){console.warn("OLFX auth denied: missing_user_jwt");return null;}
 let userId="";
 try{
  const {payload}=await jwtVerify(jwt,PROJECT_JWKS,{
   issuer:url+"/auth/v1",audience:"authenticated",algorithms:["ES256","RS256"]
  });
  if(payload.role==="authenticated"&&validUuid(payload.sub))userId=payload.sub;
  else console.warn("OLFX auth denied: missing_subject_or_role");
 }catch(e){
  console.warn("OLFX JWKS verify unavailable or invalid",e instanceof Error?e.name:"unknown");
 }
 if(!userId){
  // Independent verification by the Supabase Auth server, never decode without a signature check.
  try{
   const auth=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
   const {data,error}=await auth.auth.getUser(jwt);
   if(!error&&data?.user&&validUuid(data.user.id))userId=data.user.id;
   else console.warn("OLFX Auth API verification denied",error?.code||"no_user");
  }catch(e){
   console.warn("OLFX Auth API unavailable",e instanceof Error?e.name:"unknown");
  }
 }
 if(!userId)return null;
 const {data:profile,error:pe}=await db.from("profiles").select("id,role,status").eq("id",userId).maybeSingle();
 if(pe||!profile||profile.status!=="active"){
  console.warn("OLFX profile denied",pe?"profile_db_error":!profile?"profile_missing":"profile_inactive");
  return null;
 }
 return profile;
}
async function agentAuth(req:Request) {
 const token=req.headers.get("x-olfx-agent-token")||"";
 if(token.length<40||token.length>200)return null;
 const hash=await sha256(token);
 const {data}=await db.from("olon_own_agents").select("id,status,created_by").eq("token_hash",hash).eq("status","paired").maybeSingle();
 return data||null;
}
const errorMessage=(value:unknown)=>String(value||"Conexión no disponible").replace(/[\r\n<>]/g," ").slice(0,170);
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return fail("Método no permitido",405);
 if(!url||!service||!anon)return fail("OLFX requiere configuración del servidor",503);
 try{
  if(Number(req.headers.get("content-length")||"0")>1100000)return fail("Solicitud demasiado grande",413);
  const input=await req.json();
  if(!input||typeof input!=="object")return fail("Solicitud inválida");
  const action=String(input.action||"");
  let migrationCanary:any=null, nativeCanary=false,nativeProduction=false,writerAccounts:string[]=[],projectionPending=false;
  const normalizeReader=(value:string)=>value.replace(/ \(variant; SupabaseEdgeRuntime\/[0-9]+(?:\.[0-9]+){1,3}; ref=(?:ucmfiqvppsemplfarqme|xanhhfashgkyrvphprts)\)$/,"");
  const agentToken=req.headers.get("x-olfx-agent-token")||"";
  const readerName=normalizeReader(req.headers.get("user-agent")||"");
  // Balance previews use the authoritative origin lease and do not adopt or finish a history lease.
  if(action==="agent-balance-snapshot"){
   if(agentToken.length<40||agentToken.length>200)return fail("Agente no autorizado",401);
   try{
    const upstream=await fetch("https://xanhhfashgkyrvphprts.supabase.co/functions/v1/olon-own-connect",{method:"POST",headers:{"content-type":"application/json","x-olfx-agent-token":agentToken,"user-agent":readerName},body:JSON.stringify(input),signal:AbortSignal.timeout(8000),redirect:"error",cache:"no-store"});
    return new Response(await upstream.text(),{status:upstream.status,headers:{...cors,"X-OLFX-Write-Region":"Oregon"}});
   }catch{return fail("Saldo temporalmente no disponible",503);}
  }
  async function flushNativeProjection(){
   try{
    const hash=await sha256(agentToken);
    for(let i=0;i<4;i++){
     const {data:e,error}=await db.rpc("olfx_va_next_mt5_native_projection",{p_hash:hash});
     if(error){console.warn("OLFX native projection read failed",error.code);return false;}
     if(!e)return true;
     const r=await fetch("https://xanhhfashgkyrvphprts.supabase.co/functions/v1/olon-own-connect",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:"agent-native-projection",body:e.body,signature:e.signature}),signal:AbortSignal.timeout(5000),redirect:"error",cache:"no-store"});
     if(!r.ok||!(await r.json()).ok){console.warn("OLFX native projection retry required",r.status);return false;}
     const {error:ae}=await db.rpc("olfx_va_ack_mt5_native_projection",{p_hash:hash,p_event:e.event_id});
     if(ae)return false;
     console.info("OLFX native Virginia projection acknowledged");
    }
    return false;
   }catch{console.warn("OLFX native projection transport pending");return false;}
  }
  // Virginia preserves the existing region-health contract; live actions remain
  // deliberately disabled until the official account identity store and Auth
  // have been migrated and the VPS cutover has been validated.
  if(action==="region-health"){
   const begin=performance.now();
   const {data,error}=await db.rpc("olfx_connect_virginia_health");
   if(error||!data)return fail("Database unavailable",503);
   return respond({...data,api_to_db_ms:Math.round((performance.now()-begin)*100)/100,connect_api_version:40,cutover_ready:false});
  }
  // Agent-authenticated, read-only native queue readiness; no reservations or claims.
  // The production cutover lock and Oregon authorization remain unchanged.
  if(action==="agent-queue-readiness"){
   if(agentToken.length<40||agentToken.length>200)return fail("Agente no autorizado",401);
   const started=performance.now();
   const {data,error}=await db.rpc("olfx_va_native_queue_readiness",{p_hash:await sha256(agentToken)});
   if(error)return fail("Virginia: cola local no disponible",503);
   if(!data)return fail("Agente no autorizado",401);
   const ms=Math.round(performance.now()-started);
   console.info("OLFX VA native queue readiness",JSON.stringify({...data,ms}));
   return respond({...data,ms,production_queue_enabled:false});
  }
  // Native reservation endpoint. The database enforces a fail-closed cutover fence.
  // Preview is read-only; this endpoint does not replace the existing production queue yet.
  if(action==="agent-native-queue"){
   if(agentToken.length<40||agentToken.length>200)return fail("Agente no autorizado",401);
   if(readerName!=="OLFXConnect/20261210-parallel-v6"||input.agentBuild!=="AXI-V78")return fail("Lector no compatible",409);
   if(!Number.isInteger(input.capacity)||input.capacity<0||input.capacity>3||!Array.isArray(input.busyAccounts)||input.busyAccounts.length>20||!input.busyAccounts.every(validUuid))return fail("Capacidad o trabajadores inválidos",400);
   const started=performance.now();
   const {data,error}=await db.rpc("olfx_va_claim_native_queue",{p_hash:await sha256(agentToken),p_capacity:input.capacity,p_busy:input.busyAccounts,p_preview:input.preview!==false});
   if(error)return fail("Virginia: reserva nativa no disponible",503);
   if(!data)return fail("Agente no autorizado",401);
   const ms=Math.round(performance.now()-started);
   console.info("OLFX VA native queue result",JSON.stringify({mode:data.mode,ms,accounts:Array.isArray(data.accounts)?data.accounts.length:0}));
   if(data.mode==="blocked")return respond({...data,ms},409);
   return respond({...data,ms});
  }
  // Virginia owns heartbeat independently of the Oregon trade writer.
  if(["agent-heartbeat","agent-queue","agent-push","agent-error"].includes(action)){
   const token=req.headers.get("x-olfx-agent-token")||"";
   if(token.length<40||token.length>200)return fail("Agente no autorizado",401);
   const reader=readerName;
   const supported=["OLFXConnect/20261210-parallel-v6","OLFXConnect/20261210-health-v5","OLFXConnect/20261210-live-v4","OLFXConnect/20261119-history-v2"].includes(reader);
   if(supported){
    const seen=new Date().toISOString();
    const queue=action==="agent-queue"||action==="agent-heartbeat";
    const capacity=Math.max(0,Math.min(3,Math.floor(Number(input.capacity)||0)));
    const busy=Array.isArray(input.busyAccounts)&&input.busyAccounts.length<=20&&input.busyAccounts.every(validUuid)?input.busyAccounts.length:null;
    const sample=queue?{...monitorSample(input.host_metrics,{cpu_pct:100,ram_pct:100},seen),queue_capacity:capacity,busy_workers:busy,...(input.agentBuild==="AXI-V78"?{build:"AXI-V78"}:{})}:null;
    const heartbeatStarted=performance.now();
    const allowIdle=action==="agent-queue"&&reader==="OLFXConnect/20261210-parallel-v6"&&input.agentBuild==="AXI-V78"&&Number.isInteger(input.capacity)&&input.capacity>0&&input.capacity<=3&&busy===0&&input.startupSync!==true&&!input.smartAccount;
    const {data:beat,error:be}=allowIdle
     ?await db.rpc("olfx_va_heartbeat_idle_gate",{p_hash:await sha256(token),p_sample:sample,p_allow_idle:true})
     :await db.rpc("olfx_va_record_heartbeat",{p_hash:await sha256(token),p_sample:sample});
    console.info("OLFX VA heartbeat phase",JSON.stringify({action,ms:Math.round(performance.now()-heartbeatStarted),ok:!be&&!!beat}));
    if(be)console.error("OLFX Virginia heartbeat failed",be.code);
    else if(beat){
     migrationCanary=beat.migration_canary||null;
     writerAccounts=Array.isArray(beat.native_writer_accounts)?beat.native_writer_accounts:[];
     projectionPending=beat.native_projection_pending===true;
     console.info("OLFX Virginia heartbeat confirmed",action);
     if(action==="agent-queue"&&reader==="OLFXConnect/20261210-parallel-v6"&&input.agentBuild==="AXI-V78"){
      // Native queue preflight: read actual eligible local accounts, without claiming jobs.
      // Oregon remains the sole production writer until authorization and portal paths migrate.
      const probe=beat.queue_probe;
      if(!probe)console.warn("OLFX Virginia native queue preflight unavailable");
      else console.info("OLFX Virginia native queue preflight OK",JSON.stringify({pending:probe.pending,active:probe.active,leases:probe.leases,capacity,busy,writer:"Oregon",combinedHeartbeat:true}));
     }
    }
    else console.warn("OLFX Virginia heartbeat authorization denied");
    // A fresh signed origin snapshot proves that there is no queued work
    // during the closed-market window. Periodic origin polls remain mandatory.
    if(allowIdle&&beat?.idle_local===true&&!be){
     console.info("OLFX VA idle queue local",JSON.stringify({ms:Math.round(performance.now()-heartbeatStarted),snapshot_age_ms:beat.idle_snapshot_age_ms}));
     return new Response(JSON.stringify({accounts:[],startupQueued:0,leaseSeconds:900}),{status:200,headers:{...cors,"X-OLFX-Queue-Region":"Virginia"}});
    }
    // A fully occupied V6 worker cannot receive another job. Virginia can
    // confirm this heartbeat locally without consulting the legacy queue.
    // Never suppress an origin poll with available capacity or pending projection.
    if(action==="agent-queue"&&reader==="OLFXConnect/20261210-parallel-v6"&&input.agentBuild==="AXI-V78"&&input.capacity===0&&Array.isArray(input.busyAccounts)&&input.busyAccounts.length>0&&input.busyAccounts.length<=20&&input.busyAccounts.every(validUuid)&&input.startupSync!==true&&!input.smartAccount&&beat&&!be&&!projectionPending){
     console.info("OLFX VA busy heartbeat local",JSON.stringify({capacity:0,busy,ms:Math.round(performance.now()-heartbeatStarted)}));
     return new Response(JSON.stringify({accounts:[],startupQueued:0}),{status:200,headers:{...cors,"X-OLFX-Heartbeat-Region":"Virginia"}});
    }
    if(action==="agent-heartbeat"){
     if(be)return fail("Heartbeat Virginia no disponible",503);
     if(!beat)return fail("Agente no autorizado",401);
     return respond({ok:true,heartbeat:beat.last_seen_at,region:"Virginia"});
    }
   }else if(action==="agent-heartbeat")return fail("Lector no compatible",409);
  }
  // Temporary single-writer recovery: authenticated agent operations remain authoritative in Oregon.
  // Never trust Virginia's staging identity/leases or bypass Oregon's current token validation.
  if(["agent-queue","agent-push","agent-error"].includes(action)){
   if(projectionPending&&!await flushNativeProjection()){
    return fail("Proyección Virginia pendiente; se conserva la escritura original",503);
   }
   if(["agent-push","agent-error"].includes(action)&&writerAccounts.includes(input.accountId)){
    if(readerName!=="OLFXConnect/20261210-parallel-v6"||!validUuid(input.leaseId))return fail("Reserva Virginia inválida",409);
    try{
     const r=await fetch("https://xanhhfashgkyrvphprts.supabase.co/functions/v1/olon-own-connect",{method:"POST",headers:{"content-type":"application/json","x-olfx-agent-token":agentToken,"user-agent":readerName},body:JSON.stringify({action:"agent-native-lease-check",accountId:input.accountId,leaseId:input.leaseId}),signal:AbortSignal.timeout(5000),redirect:"error",cache:"no-store"});
     if(!r.ok)return fail("Reserva de origen no vigente",409);
     const result=await r.json();
     if(result?.ok!==true||result.account?.id!==input.accountId||result.account?.sync_lease_id!==input.leaseId)return fail("Identidad de reserva inválida",409);
     const {data:adopted,error}=await db.rpc("olfx_va_adopt_mt5_writer_lease",{p_hash:await sha256(agentToken),p_origin:result.account});
     if(error){console.warn("OLFX native Virginia lease error",error.code);return fail("Reserva Virginia no confirmada",503);}
     if(adopted==="completed")return respond({ok:true,duplicate:true});
     if(adopted!=="adopted"){console.warn("OLFX native Virginia lease rejected",adopted);return fail("Reserva Virginia no disponible",409);}
     nativeProduction=true;
     console.info("OLFX native Virginia writer lease adopted",action);
    }catch{return fail("No se pudo validar la reserva Virginia",503);}
   }
   if(!nativeProduction){
   if(req.headers.get("x-olfx-native-route")==="oregon")return fail("Escritura Virginia no confirmada",409);
   const test=migrationCanary;
   const reader=readerName;
   const isTestLease=Boolean(test&&input.accountId===test.account_id&&input.leaseId===test.lease_id&&["agent-push","agent-error"].includes(action));
   async function confirmOrigin(){
    if(!test)return false;
    try{
     const result=await fetch("https://xanhhfashgkyrvphprts.supabase.co/functions/v1/olon-own-connect",{method:"POST",headers:{"content-type":"application/json","x-olfx-agent-token":req.headers.get("x-olfx-agent-token")||"","user-agent":reader},body:JSON.stringify({action:"agent-migration-check",accountId:test.account_id,originUpdatedAt:test.origin_updated_at}),signal:AbortSignal.timeout(5000),redirect:"error",cache:"no-store"});
     return result.ok&&(await result.json()).ok===true;
    }catch{return false;}
   }
   if(isTestLease){
    if(reader!=="OLFXConnect/20261210-parallel-v6"||test.state!=="leased"||Date.parse(test.expires_at)<=Date.now()||!await confirmOrigin())return fail("Reserva de prueba Virginia no vigente",409);
    nativeCanary=true;
   }else{
   const token=req.headers.get("x-olfx-agent-token")||"";
   if(token.length<40||token.length>200)return fail("Agente no autorizado",401);
   const body=JSON.stringify(input);
   if(new TextEncoder().encode(body).length>1100000)return fail("Solicitud demasiado grande",413);
   const headers=new Headers({"content-type":"application/json","x-olfx-agent-token":token,"user-agent":readerName,"x-olfx-native-route":"virginia"});
   const controller=new AbortController();
   const timer=setTimeout(()=>controller.abort(),20000);
   try{
    const relayStarted=performance.now();
    const upstream=await fetch("https://xanhhfashgkyrvphprts.supabase.co/functions/v1/olon-own-connect",{method:"POST",headers,body,signal:controller.signal,redirect:"error",cache:"no-store"});
    const result=await upstream.text();
    console.info("OLFX VA origin relay phase",JSON.stringify({action,ms:Math.round(performance.now()-relayStarted),status:upstream.status}));
    if(action==="agent-queue"&&upstream.ok&&test?.state==="ready"&&Date.parse(test.expires_at)>Date.now()+120000&&reader==="OLFXConnect/20261210-parallel-v6"&&input.agentBuild==="AXI-V78"&&Number(input.capacity)>0&&Array.isArray(input.busyAccounts)&&input.busyAccounts.length===0){
     let old:any=null;try{old=JSON.parse(result);}catch{}
     if(Array.isArray(old?.accounts)&&old.accounts.length===0&&!old.upgradeRequired&&await confirmOrigin()){
      const {data:job,error:claimError}=await db.rpc("olfx_va_claim_mt5_canary",{p_hash:await sha256(token),p_account:test.account_id,p_lease:test.lease_id});
      if(claimError)console.warn("OLFX native Virginia canary queue failed",claimError.code);
      else if(job){
       console.info("OLFX native Virginia canary queue claimed");
       return new Response(JSON.stringify({accounts:[job],leaseSeconds:900,startupQueued:0}),{status:200,headers:{...cors,"X-OLFX-Write-Region":"Virginia"}});
      }
     }
    }
    return new Response(result,{status:upstream.status,headers:{...cors,"X-OLFX-Write-Region":"Oregon"}});
   }catch{
    return fail("Origen de sincronizacion temporalmente no disponible",503);
   }finally{clearTimeout(timer);}
   }
   }
  }
  // Explicit cutover lock: backend grants may be prepared without permitting a second production writer.
  const migrationCutoverApproved=false;
  if(!nativeCanary&&!nativeProduction&&(!migrationCutoverApproved||Deno.env.get("OLFX_CONNECT_PRODUCTION_ENABLED")!=="true"))return fail("Virginia: migration validation pending; production actions disabled",409);
  // Supabase's regional fetch runtime appends an identifying suffix to User-Agent.
  // Normalize only the documented Virginia relay suffix; agent token and lease
  // authorization remain mandatory and independent of the reader version.
  const rawReader=req.headers.get("user-agent")||"";
  const canonicalReader=normalizeReader(rawReader);
  // AXI-V78 occupied worker: authenticate and record heartbeat in one DB round trip.
  // No queue scheduling, lease changes, MT5 data writes, or cached authorization.
  if(action==="agent-queue"&&canonicalReader==="OLFXConnect/20261210-parallel-v6"&&input.agentBuild==="AXI-V78"&&Math.max(0,Math.min(3,Math.floor(Number(input.capacity)||0)))===0){
   const token=req.headers.get("x-olfx-agent-token")||"";
   if(token.length<40||token.length>200)return fail("Agente no autorizado",401);
   const hash=await sha256(token),seen=new Date().toISOString();
   const reportedBusy=Array.isArray(input.busyAccounts)&&input.busyAccounts.length<=20&&input.busyAccounts.every(validUuid)?input.busyAccounts as string[]:null;
   const sample={...monitorSample(input.host_metrics,{cpu_pct:100,ram_pct:100},seen),queue_capacity:0,busy_workers:reportedBusy?.length??null,build:"AXI-V78"};
   const {data,error}=await db.from("olon_own_agents").update({last_seen_at:seen,monitor_sample:sample}).eq("token_hash",hash).eq("status","paired").select("id").maybeSingle();
   if(error)return fail("No se pudo confirmar el heartbeat AXI",503);
   if(!data)return fail("Agente no autorizado",401);
   console.info("OLFX heartbeat confirmed busy");
   return respond({accounts:[],startupQueued:0});
  }
  if(action.startsWith("agent-") && action!=="agent-ready"){
   // Queue authentication and heartbeat are a single confirmed database write.
   // Never acknowledge a queue poll when its heartbeat could not be stored.
   let agent;
   let queueHeartbeatConfirmed=false;
   const pollReader=canonicalReader;
   const supportedPoll=["OLFXConnect/20261210-parallel-v6","OLFXConnect/20261210-health-v5","OLFXConnect/20261210-live-v4","OLFXConnect/20261119-history-v2"].includes(pollReader);
   if(action==="agent-queue"&&supportedPoll){
    const token=req.headers.get("x-olfx-agent-token")||"";
    if(token.length<40||token.length>200)return fail("Agente no autorizado",401);
    const seen=new Date().toISOString(),hash=await sha256(token);
    const v6=pollReader==="OLFXConnect/20261210-parallel-v6";
    const capacity=v6?Math.max(0,Math.min(3,Math.floor(Number(input.capacity)||0))):null;
    const busy=v6&&Array.isArray(input.busyAccounts)&&input.busyAccounts.length<=20&&input.busyAccounts.every(validUuid)?input.busyAccounts.length:null;
    const sample={...monitorSample(input.host_metrics,{cpu_pct:100,ram_pct:100},seen),...(v6?{queue_capacity:capacity,busy_workers:busy,...(input.agentBuild==="AXI-V78"?{build:"AXI-V78"}:{})}:{})};
    const {data,error}=await db.from("olon_own_agents").update({last_seen_at:seen,monitor_sample:sample}).eq("token_hash",hash).eq("status","paired").select("id,status,created_by,last_seen_at").maybeSingle();
    if(error){console.error("OLFX heartbeat write failed",error.code);return fail("No se pudo confirmar el heartbeat AXI",503);}
    if(!data)return fail("Agente no autorizado",401);
    if(!data.last_seen_at)return fail("Heartbeat no confirmado",503);
    agent=data;queueHeartbeatConfirmed=true;
    console.info("OLFX heartbeat confirmed queue");
   }else if(["agent-push","agent-error"].includes(action)&&supportedPoll){
    // A genuinely authenticated history/error submission is also evidence that the agent is alive.
    // Preserve the original monitor sample and every lease/history check below.
    const token=req.headers.get("x-olfx-agent-token")||"";
    if(token.length<40||token.length>200)return fail("Agente no autorizado",401);
    const seen=new Date().toISOString(),hash=await sha256(token);
    const {data,error}=await db.from("olon_own_agents").update({last_seen_at:seen}).eq("token_hash",hash).eq("status","paired").select("id,status,created_by,last_seen_at").maybeSingle();
    if(error){console.error("OLFX agent contact write failed",error.code);return fail("No se pudo confirmar el contacto AXI",503);}
    if(!data)return fail("Agente no autorizado",401);
    if(!data.last_seen_at)return fail("Contacto no confirmado",503);
    agent=data;
    console.info("OLFX authenticated contact",action);
   }else{agent=await agentAuth(req);}
   if(!agent)return fail("Agente no autorizado",401);
   // Retired readers can still poll after an automatic restart left another
   // Windows console open. Only the full-history reader may consume or finish
   // jobs, so a stale process cannot certify an empty account first.
   const readerVersion=canonicalReader;
   const v6Reader=readerVersion==="OLFXConnect/20261210-parallel-v6";
   const liveReader=v6Reader||readerVersion==="OLFXConnect/20261210-health-v5"||readerVersion==="OLFXConnect/20261210-live-v4";
   if(["agent-queue","agent-push","agent-error"].includes(action)&&!liveReader&&readerVersion!=="OLFXConnect/20261119-history-v2"){
    if(action==="agent-queue")return respond({accounts:[],upgradeRequired:true,readerRequired:"20261119-history-v2"});
    if(action==="agent-error")return respond({ok:true,ignored:true,upgradeRequired:true});
    return fail("Actualiza OLFX CONNECT: el lector antiguo no puede confirmar historiales.",409);
   }
   if(action==="agent-queue"){
    const seen=new Date().toISOString();
    const queueCapacity=v6Reader?Math.max(0,Math.min(3,Math.floor(Number(input.capacity)||0))):null;
    const reportedBusy=v6Reader&&Array.isArray(input.busyAccounts)&&input.busyAccounts.length<=20&&input.busyAccounts.every(validUuid)?input.busyAccounts as string[]:null;
    const sample={...monitorSample(input.host_metrics,{cpu_pct:100,ram_pct:100},seen),...(v6Reader?{queue_capacity:queueCapacity,busy_workers:reportedBusy?.length??null,...(input.agentBuild==="AXI-V78"?{build:"AXI-V78"}:{})}:{})};
    if(!queueHeartbeatConfirmed)return fail("Heartbeat no confirmado",503);
    // Startup refresh is an explicit, authenticated request from the dedicated AXI reader.
    // Only this agent's eligible native accounts are queued. Preserve errors/history and in-flight leases.
    let startupQueued=0;
    if(v6Reader&&input.agentBuild==="AXI-V78"&&input.startupSync===true&&reportedBusy?.length===0&&queueCapacity===1){
     const cutoff=new Date(Date.now()-20000).toISOString();
     const {data:candidates,error:ce}=await db.from("olon_own_accounts").select("id,student_id,provider_account_id,status,updated_at").eq("agent_id",agent.id).eq("platform","mt5").is("admin_deleted_at",null).in("status",["active","error","registered"]).is("sync_lease_id",null).lt("updated_at",cutoff).limit(100);
     if(ce)return fail("No se pudo consultar la recuperacion inicial AXI",503);
     if(candidates?.length){
      const {data:owners,error:oe}=await db.from("profiles").select("id").in("id",[...new Set(candidates.map(a=>a.student_id))]).eq("status","active").eq("role","student");
      if(oe)return fail("No se pudo verificar el acceso inicial AXI",503);
      const {data:states,error:se}=await db.from("olon_mt_sync_state").select("provider_account_id,student_id,source_version").in("provider_account_id",candidates.map(a=>a.provider_account_id));
      if(se)return fail("No se pudo verificar el origen inicial AXI",503);
      const eligible=candidates.filter(a=>(owners||[]).some(o=>o.id===a.student_id)&&Number((states||[]).find(s=>s.student_id===a.student_id&&s.provider_account_id===a.provider_account_id)?.source_version||1)<2);
      for(const a of eligible){
       const {data:queued,error:qe}=await db.from("olon_own_accounts").update({status:"waiting",updated_at:seen}).eq("id",a.id).eq("agent_id",agent.id).eq("status",a.status).eq("updated_at",a.updated_at).is("sync_lease_id",null).is("admin_deleted_at",null).select("id").maybeSingle();
       if(qe)return fail("No se pudo solicitar la recuperacion inicial AXI",503);
       if(queued)startupQueued++;
      }
     }
    }
    // V8 Smart Sync: only the authenticated paired agent can request its own active AXI account.
    // Existing lease rules, access checks, automatic reconciliation and student-triggered requests remain unchanged.
    if(v6Reader&&input.agentBuild==="AXI-V78"&&input.smartSyncVersion==="8.1"&&(queueCapacity??0)>0&&validUuid(input.smartAccount)){
     const {error:smartError}=await db.rpc("olfx_smart_sync_enqueue",{p_agent:agent.id,p_account:input.smartAccount});
     if(smartError)console.error("Smart Sync signal unavailable",smartError.code);
    }
    // Existing agent polls the server; enqueue bounded automatic reads during the trading week.
    // A fully occupied AXI reader only needs its heartbeat; schedule on its next available poll.
    if((input.automatic===true||v6Reader)&&!(v6Reader&&input.agentBuild==="AXI-V78"&&queueCapacity===0)){
     const {error:liveError}=await db.rpc("olfx_enqueue_live_calendar",{p_agent:agent.id});
     if(liveError)console.error("Live calendar queue unavailable",liveError.code);
    }
    // V6 claims jobs using compare-and-set with a server-issued lease. V5 keeps its original cadence.
    if(v6Reader){
     const capacity=queueCapacity??0;
     if(!capacity)return respond({accounts:[],startupQueued});
     // Reclaim only abandoned reservations explicitly absent from the authenticated worker list.
     // Keep 15-minute full-read leases; do not interrupt a reported busy worker or a recently renewed lease.
     if(reportedBusy!==null){
      const staleRenewal=new Date(Date.now()+900000-120000).toISOString();
      const staleUpdate=new Date(Date.now()-120000).toISOString();
      let abandoned=db.from("olon_own_accounts").update({sync_lease_id:null,sync_lease_until:null,updated_at:seen}).eq("agent_id",agent.id).eq("platform","mt5").eq("status","waiting").is("admin_deleted_at",null).not("sync_lease_id","is",null).lt("sync_lease_until",staleRenewal).lt("updated_at",staleUpdate);
      if(reportedBusy.length)abandoned=abandoned.not("id","in","("+reportedBusy.join(",")+")");
      const {data:released,error:releaseError}=await abandoned.select("id");
      if(releaseError)console.error("V6 abandoned queue recovery failed",releaseError.code);
      else if(released?.length)console.info("V6 abandoned reservations recovered",released.length);
     }
     const cols="id,student_id,provider_account_id,platform,broker_server,encrypted_payload,status,last_sync_at,updated_at,last_error,sync_lease_id,sync_lease_until";
     const free="sync_lease_id.is.null,sync_lease_until.lt."+seen;
     const waiting=await db.from("olon_own_accounts").select(cols).eq("agent_id",agent.id).eq("status","waiting").eq("platform","mt5").is("admin_deleted_at",null).or(free).order("updated_at",{ascending:true}).order("id",{ascending:true}).limit(30);
     if(waiting.error)return fail("No se pudo consultar la cola V6",503);
     const jobs=[...(waiting.data||[])];
     // Manual and automatic requests share the same leased queue.
     if(!jobs.length)return respond({accounts:[],startupQueued});
     const owners=[...new Set(jobs.map(a=>a.student_id))];
     const {data:profiles,error:pe}=await db.from("profiles").select("id").in("id",owners).eq("status","active");
     if(pe)return fail("No se pudo confirmar el acceso de estudiantes",503);
     const enabled=new Set((profiles||[]).map(a=>a.id));
     const {data:states,error:se}=await db.from("olon_mt_sync_state").select("provider_account_id,student_id,backfill_done,source_version").in("provider_account_id",jobs.map(a=>a.provider_account_id));
     if(se)return fail("No se pudo verificar el historial V6",503);
     const busy=new Set(reportedBusy??(Array.isArray(input.busyAccounts)?input.busyAccounts.filter(validUuid).slice(0,20):[]));
     const claimed=[];
     for(const a of jobs){
      if(claimed.length>=capacity)break;
      if(busy.has(a.id)||!enabled.has(a.student_id))continue;
      const st=(states||[]).find(x=>x.provider_account_id===a.provider_account_id&&x.student_id===a.student_id);
      if(Number(st?.source_version||1)>=2)continue;
      const leaseId=crypto.randomUUID(),until=new Date(Date.now()+900000).toISOString();
      const {data:job,error:je}=await db.from("olon_own_accounts").update({status:"waiting",sync_lease_id:leaseId,sync_lease_until:until,updated_at:new Date().toISOString()})
       .eq("id",a.id).eq("agent_id",agent.id).eq("status",a.status).eq("updated_at",a.updated_at).is("admin_deleted_at",null).or(free)
       .select("id,platform,broker_server,encrypted_payload,status,last_sync_at,updated_at,last_error,sync_lease_id").maybeSingle();
      if(je){console.error("V6 claim failed");continue;}
      if(job)claimed.push({...job,sync_mode:st?.backfill_done===true&&a.last_sync_at&&!a.last_error?"incremental":"full"});
     }
     return respond({accounts:claimed,leaseSeconds:900,startupQueued});
    }
    const {data,error}=await db.from("olon_own_accounts")
     .select("id,platform,broker_server,encrypted_payload,status,last_sync_at,updated_at,last_error")
     .eq("agent_id",agent.id).eq("status","waiting").is("admin_deleted_at",null).or("sync_lease_id.is.null,sync_lease_until.lt."+seen)
     .order("created_at",{ascending:true}).limit(50);
    if(error)return fail("No se pudo consultar la cola",503);
    // Manual and bounded automatic live requests share the existing reader.
    const jobs=data||[];
    if(!jobs.length)return respond({accounts:[]});
    const {data:owned,error:oe}=await db.from("olon_own_accounts").select("id,provider_account_id,student_id").in("id",jobs.map(a=>a.id)).eq("agent_id",agent.id);
    if(oe)return fail("No se pudo verificar la cola",503);
    const {data:states,error:se}=await db.from("olon_mt_sync_state").select("provider_account_id,student_id,backfill_done,source_version").in("provider_account_id",(owned||[]).map(a=>a.provider_account_id));
    if(se)return fail("No se pudo verificar el historial",503);
    return respond({accounts:jobs.filter(a=>{const o=(owned||[]).find(x=>x.id===a.id);const st=(states||[]).find(x=>x.provider_account_id===o?.provider_account_id&&x.student_id===o?.student_id);return Number(st?.source_version||1)<2;}).map(a=>{const o=(owned||[]).find(x=>x.id===a.id);const st=(states||[]).find(x=>x.provider_account_id===o?.provider_account_id&&x.student_id===o?.student_id);return {...a,sync_mode:st?.backfill_done===true&&a.last_sync_at&&!a.last_error?"incremental":"full"};})});
   }
   if(action==="agent-error"){
    if(!validUuid(input.accountId))return fail("Cuenta inválida");
    const {data,error:readError}=await db.from("olon_own_accounts").select("id,status,last_sync_at,updated_at,sync_lease_id,sync_lease_until").eq("id",input.accountId).eq("agent_id",agent.id).neq("status","revoked").is("admin_deleted_at",null).maybeSingle();
    if(readError||!data)return fail("Cuenta no asignada",403);
    const activeLease=Boolean(data.sync_lease_id)&&Date.parse(data.sync_lease_until||"")>Date.now();
    if(v6Reader?(!activeLease||data.sync_lease_id!==input.leaseId):activeLease)return respond({ok:true,ignored:true,reason:"lease_mismatch"});
    // Un intento antiguo no puede revertir una sincronizacion posterior que ya fue exitosa.
    const attemptedAt=typeof input.attemptStartedAt==="string"?Date.parse(input.attemptStartedAt):NaN;
    const lastSuccess=data.last_sync_at?Date.parse(data.last_sync_at):NaN;
    if(!v6Reader&&Number.isFinite(attemptedAt)&&Number.isFinite(lastSuccess)&&lastSuccess>=attemptedAt)
     return respond({ok:true,ignored:true});
    // A completed account rejects late/repeated pushes by design. Do not turn that rejection into an MT5 failure.
    if(data.status==="active" && data.last_sync_at && /^OLFX: No existe una actualizacion MT5 solicitada para esta cuenta$/.test(String(input.message||"")))
     return respond({ok:true,ignored:true,reason:"already_completed"});
    // Los fallos de MT5 son de sincronizacion, NO desconexiones del estudiante.
    // Mantener cuentas e historial ya verificados aunque un nuevo intento falle.
    const hasSynced=Boolean(data.last_sync_at);
    const {data:updated,error}=await db.from("olon_own_accounts").update({
     status:hasSynced?"active":"error",last_error:errorMessage(input.message),sync_lease_id:null,sync_lease_until:null,
     updated_at:new Date().toISOString()
    }).eq("id",input.accountId).eq("agent_id",agent.id).eq("status",data.status).eq("updated_at",data.updated_at).is("admin_deleted_at",null).select("id").maybeSingle();
    if(error)return fail("Error guardando estado",503);
    if(nativeProduction&&updated){const mirrored=await flushNativeProjection();return respond({ok:true,connected:hasSynced,ignored:false,writeRegion:"Virginia",mirrorPending:!mirrored});}
    return respond({ok:true,connected:hasSynced,ignored:!updated});
   }
   if(action==="agent-push"){
    if(!validUuid(input.accountId)||typeof input.login!=="string"||!/^[0-9]{4,20}$/.test(input.login)||typeof input.server!=="string")return fail("Identidad inválida");
    if(!safeNum(input.balance)||!safeNum(input.equity)||!Array.isArray(input.deals)||input.deals.length>500)return fail("Lote inválido");
    const {data:account,error:ae}=await db.from("olon_own_accounts").select("id,student_id,provider_account_id,vault_account_id,platform,broker_server,status,sync_lease_id,sync_lease_until").eq("id",input.accountId).eq("agent_id",agent.id).is("admin_deleted_at",null).maybeSingle();
    if(ae||!account||account.status!=="waiting"||account.platform!=="mt5"||account.broker_server.toLowerCase()!==input.server.toLowerCase())return fail("No existe una actualizacion MT5 solicitada para esta cuenta",403);
    const leaseActive=Boolean(account.sync_lease_id)&&Date.parse(account.sync_lease_until||"")>Date.now();
    if(v6Reader){
     if(!leaseActive||account.sync_lease_id!==input.leaseId)return fail("Reserva V6 no vigente",409);
     const {data:renew,error:re}=await db.from("olon_own_accounts").update({sync_lease_until:new Date(Date.now()+900000).toISOString()}).eq("id",account.id).eq("agent_id",agent.id).eq("status","waiting").eq("sync_lease_id",input.leaseId).gt("sync_lease_until",new Date().toISOString()).select("id").maybeSingle();
     if(re||!renew)return fail("Reserva V6 no vigente",409);
    }else if(leaseActive)return fail("Cuenta reservada por OLFX V6",409);
    const {data:vaultId,error:ve}=await db.rpc("olon_mt_register_own_vault",{p_own_id:account.id,p_login:input.login,p_platform:"mt5",p_server:input.server});
    if(ve||!vaultId)return fail("No se pudo verificar la identidad del historial",422);
    const deals=[];
    for(const d of input.deals){
     if(!d||typeof d!=="object"||!/^\d{1,20}$/.test(String(d.deal_id||""))||!iso(d.occurred_at))return fail("Operación inválida");
     const type=String(d.deal_type||"").toUpperCase();
     const entry=String(d.entry_type||"").toUpperCase();
     if(!["DEAL_TYPE_BUY","DEAL_TYPE_SELL","DEAL_TYPE_BALANCE","DEAL_TYPE_CREDIT","DEAL_TYPE_CHARGE","DEAL_TYPE_CORRECTION","DEAL_TYPE_BONUS","DEAL_TYPE_COMMISSION","DEAL_TYPE_COMMISSION_DAILY","DEAL_TYPE_COMMISSION_MONTHLY","DEAL_TYPE_INTEREST","DEAL_TYPE_DIVIDEND","DEAL_TYPE_DIVIDEND_FRANKED","DEAL_TYPE_TAX"].includes(type))return fail("Tipo de operación inválido");
     if(!["","DEAL_ENTRY_IN","DEAL_ENTRY_OUT","DEAL_ENTRY_INOUT","DEAL_ENTRY_OUT_BY"].includes(entry))return fail("Entrada inválida");
     for(const k of ["volume","profit","commission","swap","fee"])if(!safeNum(d[k]??0))return fail("Valor de operación inválido");
     deals.push({
      student_id:account.student_id,provider_account_id:account.provider_account_id,vault_account_id:vaultId,
      deal_id:String(d.deal_id),occurred_at:iso(d.occurred_at),broker_time:null,
      deal_type:type,entry_type:entry||null,
      position_id:d.position_id==null?null:String(d.position_id).slice(0,120),
      order_id:d.order_id==null?null:String(d.order_id).slice(0,120),
      symbol:d.symbol==null?null:String(d.symbol).slice(0,48),
      volume:d.volume??0,profit:d.profit??0,commission:d.commission??0,swap:d.swap??0,fee:d.fee??0,
      comment:d.comment==null?null:String(d.comment).slice(0,220)
     });
    }
    for(let i=0;i<deals.length;i+=150){
     const {error}=await db.from("olon_mt_deals").upsert(deals.slice(i,i+150),{onConflict:"vault_account_id,deal_id",ignoreDuplicates:true});
     if(error)return fail("No se pudieron guardar las operaciones",503);
    }
    const now=new Date().toISOString();
    const currency=typeof input.currency==="string"&&/^[A-Z]{3}$/.test(input.currency)?input.currency:"USD";
    const {count,error:countError}=await db.from("olon_mt_deals").select("id",{head:true,count:"exact"}).eq("vault_account_id",vaultId);
    if(countError)return fail("No se pudo comprobar el historial guardado",503);
    const {error:se}=await db.from("olon_mt_sync_state").upsert({
      provider_account_id:account.provider_account_id,student_id:account.student_id,vault_account_id:vaultId,
      last_success_at:now,last_attempt_at:now,last_error:null,
      backfill_done:input.finished===true,balance:input.balance,equity:input.equity,currency,
      synced_deals:count??0,updated_at:now
    },{onConflict:"provider_account_id"});
    if(se)return fail("No se pudo actualizar el estado",503);
    // Keep queued until the final batch; a second batch must not be treated as unsolicited.
    let finishQuery=db.from("olon_own_accounts").update({
     status:input.finished===true?"active":"waiting",
     ...(input.finished===true?{monitor_sample:monitorSample(input.terminal_metrics,{ping_ms:60000,open_positions:100000},now),sync_lease_id:null,sync_lease_until:null}:{}),
     last_error:null,last_sync_at:now,updated_at:now
    }).eq("id",account.id).eq("agent_id",agent.id).eq("status","waiting");
    finishQuery=v6Reader?finishQuery.eq("sync_lease_id",input.leaseId):finishQuery.or("sync_lease_id.is.null,sync_lease_until.lt."+now);
    const {data:finishedRow,error:ue}=await finishQuery.select("id").maybeSingle();
    if(ue||!finishedRow)return fail("No se pudo confirmar la sincronización",503);
    if(nativeCanary)console.info("OLFX native Virginia canary push OK",JSON.stringify({finished:input.finished===true,received:deals.length,stored:count??0}));
    if(nativeProduction){
     console.info("OLFX native Virginia production push committed",JSON.stringify({finished:input.finished===true,received:deals.length,stored:count??0}));
     const mirrored=await flushNativeProjection();
     return respond({ok:true,synced:deals.length,stored:count??0,writeRegion:"Virginia",mirrorPending:!mirrored});
    }
    return respond({ok:true,synced:deals.length,stored:count??0});
   }
   return fail("Acción de agente desconocida");
  }
  const user=await authenticate(req);
  if(!user)return fail("Inicia sesión en el Portal del Trader",401);
  if(action==="admin-pair"){
   if(user.role!=="admin")return fail("Solo el administrador puede registrar el equipo",403);
   const pem=String(input.publicKeyPem||"");
   if(pem.length<300||pem.length>3000||!pem.includes("-----BEGIN PUBLIC KEY-----")||!pem.includes("-----END PUBLIC KEY-----"))return fail("Clave pública RSA inválida");
   const {data:existing}=await db.from("olon_own_agents").select("id").eq("created_by",user.id).eq("status","paired").limit(1);
   if(existing?.length)return fail("Ya existe un equipo emparejado. Revócalo antes de añadir otro.",409);
   const raw=Array.from(crypto.getRandomValues(new Uint8Array(48))).map(b=>b.toString(16).padStart(2,"0")).join("");
   const token="olfx_"+raw;
   const {data,error}=await db.from("olon_own_agents").insert({created_by:user.id,token_hash:await sha256(token),public_key_pem:pem,status:"paired",paired_at:new Date().toISOString()}).select("id").single();
   if(error)return fail("No se pudo emparejar el equipo",503);
   return respond({ok:true,agentId:data.id,agentToken:token});
  }
  if(action==="admin-rotate-token"){
   if(user.role!=="admin")return fail("Solo el administrador puede renovar el token",403);
   const pem=String(input.publicKeyPem||"").trim();
   if(pem.length<300||pem.length>3000||!pem.includes("-----BEGIN PUBLIC KEY-----")||!pem.includes("-----END PUBLIC KEY-----"))return fail("Pega la clave PUBLICA completa del equipo Windows",400);
   const {data:agent,error:ae}=await db.from("olon_own_agents").select("id,public_key_pem,token_hash").eq("created_by",user.id).eq("status","paired").order("created_at",{ascending:false}).limit(1).maybeSingle();
   if(ae)return fail("No se pudo consultar el equipo",503);
   if(!agent)return fail("Primero debes emparejar tu equipo",404);
   if(String(agent.public_key_pem||"").trim()!==pem)return fail("La clave publica no corresponde al equipo emparejado. Usa CLAVE_PUBLICA_PARA_PORTAL.txt del mismo Windows.",403);
   const random=Array.from(crypto.getRandomValues(new Uint8Array(48))).map(b=>b.toString(16).padStart(2,"0")).join("");
   const token="olfx_"+random;
   const {data:updated,error:ue}=await db.from("olon_own_agents").update({token_hash:await sha256(token),last_seen_at:null}).eq("id",agent.id).eq("created_by",user.id).eq("status","paired").eq("token_hash",agent.token_hash).select("id").maybeSingle();
   if(ue||!updated)return fail("El token no se pudo renovar. Actualiza la pagina y reintenta.",409);
   return respond({ok:true,agentId:agent.id,agentToken:token});
  }
  if(["admin-accounts","admin-account-history","admin-retry-sync","admin-delete-account"].includes(action)){
   if(user.role!=="admin")return fail("Permiso denegado",403);
   if(action==="admin-accounts"){
    const page=Math.min(10000,Math.max(0,Math.floor(Number(input.page)||0)));
    const pageSize=500;
    const {data:accounts,error,count}=await db.from("olon_own_accounts")
     .select("id,student_id,platform,broker_server,login_masked,status,is_primary,last_sync_at,last_error,created_at",{count:"exact"})
     .is("admin_deleted_at",null).order("created_at",{ascending:false}).order("id",{ascending:false}).range(page*pageSize,page*pageSize+pageSize-1);
    if(error)return fail("No se pudieron consultar las cuentas MT5",503);
    const ids=[...new Set((accounts||[]).map(a=>a.student_id))];
    const profiles=ids.length?await db.from("profiles").select("id,full_name,email").in("id",ids):{data:[],error:null};
    if(profiles.error)return fail("No se pudieron consultar los estudiantes",503);
    const owners=new Map((profiles.data||[]).map(p=>[p.id,p]));
    return respond({accounts:(accounts||[]).map(a=>({...a,student:owners.get(a.student_id)||null})),total:count||0,page,pageSize});
   }
   if(!validUuid(input.accountId))return fail("Cuenta MT5 inválida",400);
   const {data:account,error}=await db.from("olon_own_accounts")
    .select("id,student_id,provider_account_id,vault_account_id,status,last_sync_at").eq("id",input.accountId).maybeSingle();
   if(error)return fail("No se pudo consultar la cuenta",503);
   if(!account)return fail("Cuenta no encontrada",404);
   if(action==="admin-delete-account"){
    const {data:removed,error:re}=await db.rpc("olon_own_delete_account",{p_account_id:account.id,p_student_id:account.student_id});
    if(re||!removed)return fail("No se pudo eliminar la cuenta MT5",503);
    return respond({ok:true,message:"Cuenta eliminada. El estudiante puede conectarla nuevamente; su historial se conserva."});
   }
   if(action==="admin-retry-sync"){
    if(account.status==="revoked")return fail("El estudiante debe volver a vincular esta cuenta",409);
    if(account.status==="waiting")return respond({ok:true,alreadyWaiting:true});
    const {data:queued,error:qe}=await db.from("olon_own_accounts")
     .update({status:"waiting",last_error:null,updated_at:new Date().toISOString()})
     .eq("id",account.id).eq("student_id",account.student_id).neq("status","revoked").select("id").maybeSingle();
    if(qe||!queued)return fail("No se pudo solicitar la sincronización",503);
    return respond({ok:true,queued:true});
   }
   const page=Math.min(2000,Math.max(0,Math.floor(Number(input.page)||0))),pageSize=50;
   if(!account.vault_account_id&&!account.last_sync_at)return respond({deals:[],total:0,page,pageSize});
   let history=db.from("olon_mt_deals")
    .select("deal_id,occurred_at,deal_type,symbol,volume,profit,commission,swap,fee",{count:"exact"}).eq("student_id",account.student_id);
   history=account.vault_account_id?history.eq("vault_account_id",account.vault_account_id):history.eq("provider_account_id",account.provider_account_id);
   const result=await history.order("occurred_at",{ascending:false}).order("id",{ascending:false}).range(page*pageSize,page*pageSize+pageSize-1);
   if(result.error)return fail("No se pudo consultar el historial",503);
   return respond({deals:result.data||[],total:result.count||0,page,pageSize});
  }
  if(action==="admin-status"){
   if(user.role!=="admin")return fail("Permiso denegado",403);
   const {data,error}=await db.from("olon_own_agents").select("id,status,last_seen_at,created_at").eq("created_by",user.id).order("created_at",{ascending:false}).limit(5);
   if(error)return fail("No se pudo consultar el equipo",503);
   const {data:accounts}=await db.from("olon_own_accounts").select("status,platform,last_sync_at").limit(500);
   return respond({agents:data||[],accounts:accounts||[]});
  }
  if(action==="agent-ready"){
   const {data,error}=await db.from("olon_own_agents").select("id,public_key_pem,last_seen_at").eq("status","paired").order("created_at",{ascending:false}).limit(1);
   if(error||!data?.length)return fail("La conexión propia aún no está habilitada por administración",503);
   return respond({agentId:data[0].id,publicKeyPem:data[0].public_key_pem,lastSeenAt:data[0].last_seen_at});
  }
  if(action==="status"){
   const {data:accounts,error}=await db.from("olon_own_accounts")
    .select("id,provider_account_id,platform,broker_server,login_masked,status,is_primary,last_sync_at,last_error,created_at")
    .eq("student_id",user.id).is("admin_deleted_at",null).neq("status","revoked").order("created_at",{ascending:false}).limit(20);
   if(error)return fail("No se pudo consultar el estado de las cuentas",503);
   const list=accounts||[];
   if(!list.length)return respond({account:null,accounts:[]});
   const ids=list.map(a=>a.id);
   const providers=list.map(a=>a.provider_account_id).filter(Boolean);
   const [statsResult,syncResult]=await Promise.all([
    db.from("olon_own_account_statistics").select("account_id,closed_trades,wins,losses,breakeven_trades,net_profit,today_net,week_net,month_net,total_deals,gross_profit,gross_loss,deposits,withdrawals,transfer_in,transfer_out,balance_adjustments,fees,last_closed_trade_at").in("account_id",ids),
    providers.length?db.from("olon_mt_sync_state").select("provider_account_id,balance,equity,currency,last_success_at,backfill_done,history_revision,source_version").in("provider_account_id",providers):Promise.resolve({data:[],error:null})
   ]);
   if(statsResult.error||syncResult.error)return fail("No se pudieron consultar las estadísticas de las cuentas",503);
   const stats=new Map((statsResult.data||[]).map(a=>[a.account_id,a]));
   const synced=new Map((syncResult.data||[]).map(a=>[a.provider_account_id,a]));
   const result=list.map(a=>{
    const st=stats.get(a.id)||{},current=synced.get(a.provider_account_id)||{};
    const closed=Number(st.closed_trades||0),wins=Number(st.wins||0),losses=Number(st.losses||0);
    return {id:a.id,platform:a.platform,broker_server:a.broker_server,login_masked:a.login_masked,
     status:a.status,is_primary:a.is_primary,last_sync_at:a.last_sync_at,last_error:a.last_error,
     balance:current.balance??null,equity:current.equity??null,currency:current.currency||"USD",
     closed_trades:closed,wins,win_rate:wins+losses?Math.round(wins*10000/(wins+losses))/100:null,
     history_revision:current.history_revision??null,source_version:Number(current.source_version||1),
     net_profit:Number(st.net_profit||0),today_net:Number(st.today_net||0),
     week_net:Number(st.week_net||0),month_net:Number(st.month_net||0),
     total_deals:Number(st.total_deals||0),losses:Number(st.losses||0),
     breakeven_trades:Number(st.breakeven_trades||0),gross_profit:Number(st.gross_profit||0),
     gross_loss:Number(st.gross_loss||0),deposits:Number(st.deposits||0),
     withdrawals:Number(st.withdrawals||0),transfer_in:Number(st.transfer_in||0),
     transfer_out:Number(st.transfer_out||0),balance_adjustments:Number(st.balance_adjustments||0),
     fees:Number(st.fees||0),
     profit_factor:Number(st.gross_loss||0)>0?Math.round(Number(st.gross_profit||0)/Number(st.gross_loss||1)*100)/100:null,
     last_closed_trade_at:st.last_closed_trade_at||null,backfill_done:current.backfill_done===true};
   });
   return respond({accounts:result,account:result.find(a=>a.is_primary)||result[0]||null});
  }
  if(action==="recent-deals"){
   if(!validUuid(input.accountId))return fail("Cuenta invalida",400);
   const {data:acct,error:ae}=await db.from("olon_own_accounts")
    .select("id,provider_account_id,vault_account_id,status,last_sync_at").eq("id",input.accountId)
    .eq("student_id",user.id).neq("status","revoked").maybeSingle();
   if(ae||!acct)return fail("Cuenta no autorizada",403);
   // El historial verificado sigue visible durante reintentos o errores temporales.
   if(!acct.last_sync_at)return respond({deals:[],total:0,page:0,pageSize:50});
   // Vault is linked only after the agent has verified the broker account.
   // Include all historical providers belonging to this same validated MT5 account.
   const pageSize=50;
   const page=Math.min(2000,Math.max(0,Math.floor(Number(input.page)||0)));
   let query=db.from("olon_mt_deals")
    .select("deal_id,occurred_at,deal_type,entry_type,symbol,volume,profit,commission,swap,fee",{count:"exact"})
    .eq("student_id",user.id);
   if(acct.vault_account_id)query=query.eq("vault_account_id",acct.vault_account_id);
   else query=query.eq("provider_account_id",acct.provider_account_id);
   const {data,error,count}=await query.order("occurred_at",{ascending:false})
    .order("id",{ascending:false}).range(page*pageSize,page*pageSize+pageSize-1);
   if(error)return fail("No se pudo consultar el historial completo",503);
   return respond({deals:data||[],total:Number(count||0),page,pageSize});
  }
  if(action==="update-credentials"){
   if(!validUuid(input.accountId))return fail("Cuenta MT5 invalida",400);
   const {data:target,error:te}=await db.from("olon_own_accounts")
    .select("id,broker_server,login_masked,platform,last_sync_at")
    .eq("id",input.accountId).eq("student_id",user.id).neq("status","revoked").maybeSingle();
   if(te||!target||target.platform!=="mt5")return fail("Cuenta no encontrada",404);
   const login=String(input.login||"").trim();
   if(!/^[0-9]{4,20}$/.test(login)||!target.login_masked.endsWith(login.slice(-4)))
    return fail("El numero MT5 no coincide con la cuenta guardada",400);
   if(String(input.brokerServer||"").trim().toLowerCase()!==target.broker_server.trim().toLowerCase())
    return fail("El servidor no coincide con la cuenta guardada",400);
   const crypt=input.encryptedPayload;
   if(!crypt||typeof crypt!=="object"||!b64(crypt.wrappedKey,100,900)||!b64(crypt.iv,12,60)||!b64(crypt.ciphertext,32,3000))
    return fail("Credenciales cifradas invalidas",400);
   const {data:updated,error:ue}=await db.from("olon_own_accounts")
    .update({encrypted_payload:crypt,status:target.last_sync_at?"active":"waiting",last_error:null,updated_at:new Date().toISOString()})
    .eq("id",target.id).eq("student_id",user.id).neq("status","revoked")
    .select("id").maybeSingle();
   if(ue||!updated)return fail("No se pudo actualizar el acceso de inversor",503);
   return respond({ok:true,queued:!target.last_sync_at,message:target.last_sync_at?"Credenciales guardadas: pulsa Actualizar estadísticas para solicitar la sincronización.":"Credenciales guardadas. La primera sincronización se solicitó automáticamente."});
  }
  if(action==="portal-entry-sync"){
   // Authenticated student's own native MT5 connections only. Repeated visits while pending coalesce.
   if(user.role!=="student")return respond({ok:true,queued:0,alreadyWaiting:0});
   const {data:owned,error:oe}=await db.from("olon_own_accounts").select("id,status,provider_account_id").eq("student_id",user.id).eq("platform","mt5").is("admin_deleted_at",null).neq("status","revoked").limit(10);
   if(oe)return fail("No se pudieron consultar las cuentas MT5",503);
   if(!owned?.length)return respond({ok:true,queued:0,alreadyWaiting:0});
   const {data:states,error:se}=await db.from("olon_mt_sync_state").select("provider_account_id,source_version").eq("student_id",user.id).in("provider_account_id",owned.map(a=>a.provider_account_id));
   if(se)return fail("No se pudo verificar el origen del historial",503);
   const eligible=owned.filter(a=>Number((states||[]).find(st=>st.provider_account_id===a.provider_account_id)?.source_version||1)<2);
   const available=eligible.filter(a=>["registered","active","error"].includes(a.status)).map(a=>a.id);
   if(!available.length)return respond({ok:true,queued:0,alreadyWaiting:eligible.filter(a=>a.status==="waiting").length});
   const now=new Date().toISOString();
   const {data:updated,error:ue}=await db.from("olon_own_accounts").update({status:"waiting",updated_at:now})
    .eq("student_id",user.id).eq("platform","mt5").is("admin_deleted_at",null).in("id",available).in("status",["registered","active","error"])
    .or("sync_lease_id.is.null,sync_lease_until.lt."+now).select("id");
   if(ue)return fail("No se pudo solicitar la actualización de entrada",503);
   return respond({ok:true,queued:updated?.length||0,alreadyWaiting:eligible.filter(a=>a.status==="waiting").length});
  }
  if(action==="refresh-my-accounts"){
   // Solo el estudiante autenticado puede solicitar operaciones de SUS cuentas.
   const {data:owned,error:ownedError}=await db.from("olon_own_accounts")
    .select("id,status").eq("student_id",user.id).neq("status","revoked").limit(11);
   if(ownedError)return fail("No se pudieron verificar las cuentas",503);
   if(!owned?.length)return fail("Conecta primero una cuenta MT5",400);
   const available=owned.filter(a=>a.status!=="waiting").map(a=>a.id);
   if(!available.length)return respond({ok:true,queued:0,alreadyWaiting:owned.length});
   const {data:updated,error:ue}=await db.from("olon_own_accounts")
    .update({status:"waiting",last_error:null,updated_at:new Date().toISOString()})
    .eq("student_id",user.id).in("id",available)
    .in("status",["registered","active","error"])
    .select("id");
   if(ue)return fail("No se pudo solicitar la actualización MT5",503);
   return respond({ok:true,queued:updated?.length||0,alreadyWaiting:owned.length-available.length});
  }
  if(action==="retry-sync"){
   if(!validUuid(input.accountId))return fail("Selecciona una cuenta MT5 valida",400);
   const {data:target,error:te}=await db.from("olon_own_accounts")
    .select("id,status").eq("id",input.accountId).eq("student_id",user.id)
    .neq("status","revoked").maybeSingle();
   if(te||!target)return fail("Cuenta no encontrada",404);
   if(target.status==="waiting")return respond({ok:true,alreadyWaiting:true});
   if(target.status==="active"&&!input.force)return respond({ok:true,alreadyActive:true});
   const {data:updated,error:ue}=await db.from("olon_own_accounts")
    .update({status:"waiting",last_error:null,updated_at:new Date().toISOString()})
    .eq("id",input.accountId).eq("student_id",user.id).neq("status","revoked")
    .select("id").maybeSingle();
   if(ue||!updated)return fail("No se pudo solicitar la sincronizacion",503);
   return respond({ok:true,queued:true});
  }
  if(action==="connect"){
   if(input.platform!=="mt5")return fail("OLFX CONNECT admite solamente MT5 por ahora.");
   const server=String(input.brokerServer||"").trim();
   if(!/^[a-zA-Z0-9_. /+\\-]{2,120}$/.test(server))return fail("Introduce el servidor exacto de MetaTrader");
   const login=String(input.login||"").trim();
   if(!/^[0-9]{4,20}$/.test(login))return fail("Número de cuenta inválido");
   const crypt=input.encryptedPayload;
   if(!crypt||typeof crypt!=="object"||!b64(crypt.wrappedKey,100,900)||!b64(crypt.iv,12,60)||!b64(crypt.ciphertext,32,3000))return fail("Credenciales cifradas inválidas");
   const {data:agent,error:agentErr}=await db.from("olon_own_agents").select("id").eq("status","paired").order("created_at",{ascending:false}).limit(1);
   if(agentErr||!agent?.length)return fail("Primero configura el agente Windows desde administración",503);
   const {data:accountId,error}=await db.rpc("olon_own_connect_account",{
    p_student_id:user.id,p_agent_id:agent[0].id,p_server:server,p_login:login,p_payload:crypt
   });
   if(error?.code==="23505")return fail("Esta cuenta MT5 ya está registrada. Elimina primero la conexión existente para volver a conectarla.",409);
   if(error?.message?.includes("MT5_ACCOUNT_LIMIT"))return fail("Se alcanzó el límite de 10 cuentas MT5 por estudiante",409);
   if(error||!accountId)return fail("No se pudo registrar la cuenta",503);
   return respond({ok:true,accountId,queued:true,message:"Cuenta guardada. La verificación y la importación del historial comenzarán automáticamente cuando el conector esté encendido."});
  }

  if(action==="select-primary"){
   if(!validUuid(input.accountId))return fail("Selecciona una cuenta MT5 válida",400);
   const {data:target,error:te}=await db.from("olon_own_accounts").select("id,is_primary")
     .eq("id",input.accountId).eq("student_id",user.id).neq("status","revoked").maybeSingle();
   if(te||!target)return fail("Cuenta no encontrada",404);
   if(!target.is_primary){
    const {error:clearErr}=await db.from("olon_own_accounts").update({is_primary:false})
      .eq("student_id",user.id).neq("status","revoked").eq("is_primary",true);
    if(clearErr)return fail("No se pudo cambiar la cuenta principal",503);
    const {error:setErr}=await db.from("olon_own_accounts").update({is_primary:true})
      .eq("id",input.accountId).eq("student_id",user.id).neq("status","revoked");
    if(setErr)return fail("No se pudo activar la cuenta elegida. Actualiza e inténtalo de nuevo.",503);
   }
   return respond({ok:true});
  }
  if(action==="disconnect"){
   if(!validUuid(input.accountId))return fail("Selecciona la cuenta que quieres desconectar",400);
   const {data:removed,error}=await db.rpc("olon_own_remove_account",{p_account_id:input.accountId,p_student_id:user.id});
   if(error)return fail("No se pudo eliminar la cuenta",503);
   if(!removed)return fail("Cuenta no encontrada",404);
   return respond({ok:true});
  }

  return fail("Acción desconocida");
 }catch(e){console.error("OLFX own connector:",e instanceof Error?e.name:"unexpected");return fail("No se pudo completar la solicitud",503);}
});

