import postgres from 'npm:postgres@3.4.7';
import { createAgentLookup } from './agent-auth.mjs';
import { validateLatency,validateClosedEvents } from './local-v3.mjs';
import { createProbeDiagnostics } from './connection-timing.mjs';
import { createClient } from 'npm:@supabase/supabase-js@2.57.4';
import { validateSettings } from './config.mjs';
import { managedActions,handleManaged,managedRead,validateAssignment,verifyManagedResume } from './managed.ts';

const url=Deno.env.get('SUPABASE_URL')!;
const db=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
// Bounded server-only connection. Parameterized SELECT; no authorization cache.
const databaseURL=Deno.env.get('SUPABASE_DB_URL');
const sql=databaseURL?postgres(databaseURL,{prepare:false,max:1,connect_timeout:2,idle_timeout:20,max_lifetime:1800,
 ssl:{rejectUnauthorized:true},connection:{statement_timeout:2000},onnotice:()=>{}}):null;
const lookupAgent=createAgentLookup(sql?async (digest:string)=>{
 const rows=await sql`select a.id,a.created_by,json_build_object('role',p.role,'status',p.status) as principal
  from public.olon_own_agents a left join public.profiles p on p.id=a.created_by
  where a.token_hash=${digest} and a.status='paired' limit 1`;
 return rows[0]||null;
}:null,async (digest:string)=>{
 const result=await db.from('olon_own_agents').select('id,created_by,principal:profiles!olon_own_agents_created_by_fkey(role,status)').eq('token_hash',digest).eq('status','paired').maybeSingle();
 if(result.error)throw Error('Agent lookup unavailable');
 return result.data;
},{onFallback:()=>console.info('OLFX_AUTH_TRANSPORT_FALLBACK')});
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info,x-olfx-agent-token','Access-Control-Allow-Methods':'POST,OPTIONS','Content-Type':'application/json','Cache-Control':'no-store'};
const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers});
const hash=async(v:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v)))).map(b=>b.toString(16).padStart(2,'0')).join('');
const safeRevision=(v:unknown)=>Number.isSafeInteger(v)&&Number(v)>0;
const columns='id,settings,mode,paused,revision,updated_at';
const diagnoseProbe=createProbeDiagnostics();

Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers});
 if(req.method!=='POST')return reply({error:'Método no permitido'},405);
 try{
  const raw=await req.text();
  if(raw.length>60000)return reply({error:'Configuración demasiado grande'},413);
  let input;try{input=JSON.parse(raw);}catch{return reply({error:'Solicitud inválida'},400);}
  const action=input?.action;
  if(managedActions.has(action)){
   if(action==='agent-ping'&&input.ping_ms===undefined)
    return await diagnoseProbe(lookup=>handleManaged(db,req,input,reply,hash,lookup),lookupAgent);
   return await handleManaged(db,req,input,reply,hash,lookupAgent);
  }
  if(['agent-config','agent-heartbeat'].includes(action)){
   const token=req.headers.get('x-olfx-agent-token')||'';
   if(token.length<40||token.length>200)return reply({error:'Agente no autorizado'},401);
   const {data:agent,error:ae}=await db.from('olon_own_agents').select('id,created_by').eq('token_hash',await hash(token)).eq('status','paired').maybeSingle();
   if(ae||!agent)return reply({error:'Agente no autorizado'},401);
   const {data:profile}=await db.from('profiles').select('status,copy_trade_enabled').eq('id',agent.created_by).maybeSingle();
   if(profile?.status!=='active')return reply({error:'Propietario inactivo'},403);
   if(profile.copy_trade_enabled!==true)return reply({error:'Membresía de Copy Trade desactivada',code:'COPY_ACCESS_REQUIRED'},403);
   const {data:group,error:ge}=await db.from('olfx_copy_groups').select(columns).eq('owner_id',agent.created_by).maybeSingle();
   if(ge)return reply({error:'No se pudo leer el grupo'},503);
   if(action==='agent-config')return reply({group});
   if(!group||input.group_id!==group.id||input.revision!==group.revision)return reply({error:'Configuración cambió; actualiza antes del siguiente ciclo'},409);
   if(!['paused','paper','demo','error'].includes(input.state))return reply({error:'Estado inválido'},400);
   if(!input.followers||typeof input.followers!=='object'||Array.isArray(input.followers))return reply({error:'Estado de cuentas inválido'},400);
   // Only fixed status codes, never broker strings, tokens, logins or credentials.
   const allowed=new Set(['ok','paused','blocked','error']);
   const followers=Object.fromEntries(group.settings.followers.map((f:{id:string})=>[f.id,allowed.has(input.followers[f.id])?input.followers[f.id]:'error']));
   const {error}=await db.from('olfx_copy_runtime').upsert({group_id:group.id,agent_id:agent.id,revision:group.revision,state:input.state,followers,last_seen_at:new Date().toISOString()},{onConflict:'group_id'});
   return error?reply({error:'No se pudo registrar el estado'},503):reply({ok:true});
  }
  const jwt=/^Bearer (\S+)$/i.exec(req.headers.get('authorization')||'')?.[1];
  if(!jwt)return reply({error:'Inicia sesión en el portal'},401);
  const {data:auth,error:authError}=await db.auth.getUser(jwt);
  if(authError||!auth?.user)return reply({error:'Sesión no autorizada'},401);
  const owner=auth.user.id;
  const {data:profile,error:pe}=await db.from('profiles').select('status,copy_trade_enabled').eq('id',owner).maybeSingle();
  if(pe||profile?.status!=='active')return reply({error:'Acceso no disponible'},403);
  if(profile.copy_trade_enabled!==true)return reply({error:'Activa tu membresía de Copy Trade',code:'COPY_ACCESS_REQUIRED'},403);
  const {data:group,error:ge}=await db.from('olfx_copy_groups').select(columns).eq('owner_id',owner).maybeSingle();
  if(ge)return reply({error:'No se pudo consultar Copy Trade'},503);
  if(action==='read'&&input.managed===true){
   const full=await db.from('olfx_copy_groups').select(columns+',agent_id').eq('owner_id',owner).maybeSingle();
   if(full.error)return reply({error:'No se pudo consultar Copy Trade'},503);
   return reply(await managedRead(db,owner,full.data));
  }
  if(action==='read'){
   const {data:agent}=await db.from('olon_own_agents').select('id').eq('created_by',owner).eq('status','paired').limit(1).maybeSingle();
   let runtime=null;
   if(group){const result=await db.from('olfx_copy_runtime').select('revision,state,followers,last_seen_at').eq('group_id',group.id).maybeSingle();if(result.error)return reply({error:'Estado de VPS no disponible'},503);runtime=result.data;}
   return reply({group,runtime,agentPaired:!!agent});
  }
  if(action==='save'){
   let settings;try{settings=validateSettings(input.settings);}catch(e){return reply({error:e instanceof Error?e.message:'Configuración inválida'},400);}
   if(!['paper','demo'].includes(input.mode))return reply({error:'Selecciona simulación o demo'},400);
   if(group&&!group.paused)return reply({error:'Pausa el grupo antes de editarlo'},409);
   if(group&&input.revision!==group.revision)return reply({error:'Otro cambio fue guardado; actualiza antes de editar'},409);
   if(!group&&input.revision!==null)return reply({error:'Actualiza la configuración'},409);
   let assignment={};
   if(settings.version===2){try{assignment={agent_id:await validateAssignment(db,owner,settings)};}catch(e){return reply({error:e instanceof Error?e.message:'Cuentas no válidas'},400);}}
   const values={settings,mode:input.mode,paused:true,updated_at:new Date().toISOString(),...assignment};
   const q=group?db.from('olfx_copy_groups').update({...values,revision:group.revision+1}).eq('owner_id',owner).eq('revision',group.revision):db.from('olfx_copy_groups').insert({...values,owner_id:owner});
   const {data,error}=await q.select(columns).maybeSingle();
   if(error||!data)return reply({error:'No se pudo guardar; actualiza e intenta otra vez'},409);
   return reply({group:data});
  }
  if(action==='pause'||action==='resume'){
   if(!group||!safeRevision(input.revision)||input.revision!==group.revision)return reply({error:'Actualiza la configuración antes de continuar'},409);
   if(action==='resume'){
    if(group.settings.version===2){const full=await db.from('olfx_copy_groups').select('agent_id').eq('owner_id',owner).maybeSingle();try{await verifyManagedResume(db,owner,{...group,agent_id:full.data?.agent_id});}catch(e){return reply({error:e instanceof Error?e.message:'Servicio sin conexión'},409);}}
    if(!group.settings.followers.some((f:{enabled:boolean})=>f.enabled))return reply({error:'Activa al menos una receptora y guarda'},400);
    const {data:runtime}=await db.from('olfx_copy_runtime').select('last_seen_at,state,revision').eq('group_id',group.id).maybeSingle();
    if(group.settings.version===2&&(!runtime||Date.now()-Date.parse(runtime.last_seen_at)>20000)){
     // Explicitly prioritize this paused group for the bounded VPS worker pool.
     await db.from('olfx_copy_groups').update({updated_at:new Date().toISOString()}).eq('owner_id',owner).eq('revision',group.revision).eq('paused',true);
     return reply({error:'Preparando tus conexiones en la VPS. Espera la pausa confirmada y vuelve a iniciar.',code:'COPY_PREPARING'},409);
    }
    if(!runtime||Date.now()-Date.parse(runtime.last_seen_at)>20000||runtime.revision!==group.revision||runtime.state==='error')return reply({error:'Primero inicia el agente Copy Trade en Windows y espera su conexión'},409);
   }
   const {data,error}=await db.from('olfx_copy_groups').update({paused:action==='pause',revision:group.revision+1,updated_at:new Date().toISOString()}).eq('owner_id',owner).eq('revision',group.revision).select(columns).maybeSingle();
   return error||!data?reply({error:'La configuración cambió; actualiza'},409):reply({group:data});
  }
  return reply({error:'Acción no disponible'},400);
 }catch{return reply({error:'Copy Trade no pudo completar la solicitud'},503);}
});
