// The paired administrator's VPS may serve explicitly assigned member groups.
// Encrypted broker payloads are returned only to that VPS, never to browser reads.
export const managedActions=new Set(['agent-ping','agent-presence','agent-roster','agent-group','agent-permit','agent-managed-heartbeat','agent-local-lease','agent-local-heartbeat','agent-local-history','agent-local-capabilities']);
const idsFor=(settings:any)=>[settings.master.account_id,...settings.followers.map((f:any)=>f.account_id)];
const metadata='id,student_id,agent_id,platform,broker_server,login_masked,status,admin_deleted_at';
const groupColumns='id,owner_id,agent_id,settings,mode,paused,revision,updated_at';
const fresh=(stamp:any)=>typeof stamp==='string'&&Date.now()-Date.parse(stamp)<30000;
export async function validateAssignment(db:any,owner:string,settings:any){
 const ids=idsFor(settings);
 const result=await db.from('olon_own_accounts').select(metadata).eq('student_id',owner).in('id',ids).eq('platform','mt5').neq('status','revoked').is('admin_deleted_at',null);
 if(result.error)throw Error('No se pudieron comprobar las cuentas conectadas');
 const accounts=result.data||[];
 if(accounts.length!==ids.length||new Set(accounts.map((a:any)=>a.agent_id)).size!==1)throw Error('Selecciona cuentas MT5 propias conectadas al mismo servicio OLFX');
 const agentId=accounts[0]?.agent_id;
 const paired=await db.from('olon_own_agents').select('id').eq('id',agentId).eq('status','paired').maybeSingle();
 if(paired.error||!paired.data)throw Error('El servicio de estas cuentas no está emparejado');
 return agentId;
}
export async function managedRead(db:any,owner:string,group:any){
 const result=await db.from('olon_own_accounts').select(metadata).eq('student_id',owner).eq('platform','mt5').neq('status','revoked').is('admin_deleted_at',null).order('created_at',{ascending:false}).limit(50);
 if(result.error)throw Error('No se pudieron consultar tus cuentas conectadas');
 const accounts=(result.data||[]).map(({student_id,admin_deleted_at,...a}:any)=>a);
 let agentId=group?.agent_id||accounts[0]?.agent_id;
 let paired;
 if(agentId)paired=await db.from('olon_own_agents').select('id').eq('id',agentId).eq('status','paired').maybeSingle();
 else paired=await db.from('olon_own_agents').select('id').eq('status','paired').order('created_at',{ascending:false}).limit(1).maybeSingle();
 if(paired.error)throw Error('No se pudo comprobar el servicio de copia');
 agentId=paired.data?.id;
 const service=agentId?await db.from('olfx_copy_agents').select('last_seen_at,version,worker_count,ping_ms,ping_at').eq('agent_id',agentId).maybeSingle():{data:null,error:null};
 if(service.error)throw Error('No se pudo consultar la conexión del servicio');
 const runtime=group?await db.from('olfx_copy_runtime').select('revision,state,followers,last_seen_at,latency').eq('group_id',group.id).maybeSingle():{data:null,error:null};
 if(runtime.error)throw Error('Estado del grupo no disponible');
 return {group,accounts,agentPaired:!!agentId,service:service.data,runtime:runtime.data};
}
export async function handleManaged(db:any,req:Request,input:any,reply:any,hash:any,lookup:any=null){
 const token=req.headers.get('x-olfx-agent-token')||'';
 if(token.length<40||token.length>200)return reply({error:'Agente no autorizado'},401);
 const digest=await hash(token);
 const result=lookup?{data:await lookup(digest),error:null}:await db.from('olon_own_agents').select('id,created_by,principal:profiles!olon_own_agents_created_by_fkey(role,status)').eq('token_hash',digest).eq('status','paired').maybeSingle();
 if(result.error||!result.data)return reply({error:'Agente no autorizado'},401);
 const agent=result.data;
 // The FK embeds the current owner profile in the same query; no cached authorization.
 const principal=agent.principal;
 if(!principal||principal.role!=='admin'||principal.status!=='active')return reply({error:'Servicio administrador no autorizado'},403);
 if(input.action==='agent-local-capabilities')return reply({version:3,live_enabled:false,lease_ttl_seconds:15});
 if(input.action==='agent-ping'){
  if(input.ping_ms===undefined)return reply({ok:true});
  if(!Number.isSafeInteger(input.ping_ms)||input.ping_ms<0||input.ping_ms>60000)return reply({error:'Medición inválida'},400);
  // Update only an existing supervisor presence: a ping never keeps the copier online.
  const update=await db.from('olfx_copy_agents').update({ping_ms:input.ping_ms,ping_at:new Date().toISOString()}).eq('agent_id',agent.id);
  return update.error?reply({error:'Medición no disponible'},503):reply({ok:true});
 }
 if(input.action==='agent-presence'){
  if(!Number.isSafeInteger(input.worker_count)||input.worker_count<0||input.worker_count>50)return reply({error:'Estado inválido'},400);
  const update=await db.from('olfx_copy_agents').upsert({agent_id:agent.id,last_seen_at:new Date().toISOString(),version:input.version==='local-3'?'local-3':'managed-1',worker_count:input.worker_count},{onConflict:'agent_id'});
  return update.error?reply({error:'No se pudo actualizar la conexión'},503):reply({ok:true});
 }
 if(input.action==='agent-roster'){
  const result=await db.from('olfx_copy_groups').select('id,owner_id,revision,settings').eq('agent_id',agent.id).order('paused',{ascending:true}).order('updated_at',{ascending:false}).limit(50);
  if(result.error)return reply({error:'No se pudo consultar la cola de copia'},503);
  const rows=result.data||[];
  if(!rows.length)return reply({groups:[]});
  const owners=await db.from('profiles').select('id').in('id',rows.map((r:any)=>r.owner_id)).eq('status','active').eq('copy_trade_enabled',true);
  if(owners.error)return reply({error:'No se pudo verificar el acceso'},503);
  const allowed=new Set((owners.data||[]).map((p:any)=>p.id));
  return reply({groups:rows.filter((r:any)=>allowed.has(r.owner_id)).map(({id,revision,settings}:any)=>({id,revision,terminal_count:1+(settings?.followers||[]).filter((f:any)=>f.enabled).length}))});
 }
 if(typeof input.group_id!=='string'||!/^[0-9a-f-]{36}$/i.test(input.group_id))return reply({error:'Grupo inválido'},400);
 const found=await db.from('olfx_copy_groups').select(groupColumns).eq('id',input.group_id).eq('agent_id',agent.id).maybeSingle();
 if(found.error||!found.data)return reply({error:'Grupo no asignado a este servicio'},403);
 const group=found.data;
 if(input.action==='agent-local-history'){
  // Archive only accounts belonging to this owner and pairing, even if now revoked.
  // Never return their encrypted payload and never reactivate their permissions.
  const historyAccounts=await db.from('olon_own_accounts').select('id').eq('student_id',group.owner_id).eq('agent_id',agent.id).eq('platform','mt5');
  if(historyAccounts.error)return reply({error:'Historial no disponible'},503);
  let events;try{events=validateClosedEvents(input.events,(historyAccounts.data||[]).map((a:any)=>a.id));}catch{return reply({error:'Eventos inválidos'},400);}
  const saved=await db.from('olfx_copy_local_history').upsert(events.map((event:any)=>({...event,group_id:group.id,owner_id:group.owner_id,agent_id:agent.id})),{onConflict:'group_id,account_id,event_id',ignoreDuplicates:true});
  return saved.error?reply({error:'Historial pendiente'},503):reply({accepted:events.length});
 }
 const owner=await db.from('profiles').select('status,copy_trade_enabled').eq('id',group.owner_id).maybeSingle();
 if(owner.error||owner.data?.status!=='active'||owner.data?.copy_trade_enabled!==true)return reply({error:'Acceso a Copy Trade desactivado'},403);
 if(group.settings?.version!==2)return reply({error:'Actualiza la configuración del grupo'},409);
 let accounts;
 try{
  const assigned=await validateAssignment(db,group.owner_id,group.settings);
  if(assigned!==agent.id)return reply({error:'Asignación de cuentas cambió'},409);
  if(input.action==='agent-group'||input.action==='agent-local-lease'){
   const result=await db.from('olon_own_accounts').select(metadata+',encrypted_payload').eq('student_id',group.owner_id).eq('agent_id',agent.id).in('id',idsFor(group.settings)).neq('status','revoked').is('admin_deleted_at',null);
   if(result.error||result.data?.length!==idsFor(group.settings).length)return reply({error:'Cuentas no disponibles'},409);
   accounts=result.data;
  }
 }catch{return reply({error:'Cuenta desconectada o asignación no válida'},409);}
 if(input.action==='agent-group')return reply({group,accounts});
 if(input.action==='agent-local-lease'){
  if(!['paper','demo'].includes(group.mode))return reply({error:'Ejecución real bloqueada'},409);
  // Short-lived grant over authenticated TLS. Stored in process memory only.
  // Current profile/account/revision validation above is repeated on every renewal.
  return reply({group,accounts,lease:group.paused?null:{revision:group.revision,ttl_seconds:15}});
 }
 if(input.revision!==group.revision)return reply({error:'La configuración cambió'},409);
 if(input.action==='agent-permit')return group.paused?reply({error:'Grupo pausado'},409):reply({ok:true,revision:group.revision});
 if(input.action==='agent-managed-heartbeat'||input.action==='agent-local-heartbeat'){
  if(!['paused','paper','demo','error'].includes(input.state)||!input.followers||typeof input.followers!=='object'||Array.isArray(input.followers))return reply({error:'Estado inválido'},400);
  const allowed=new Set(['ok','paused','blocked','error','preparing','authorization_required']);
  const followers=Object.fromEntries(group.settings.followers.map((f:any)=>[f.id,allowed.has(input.followers[f.id])?input.followers[f.id]:'error']));
  let latency=null;
  if(input.action==='agent-local-heartbeat'){
   try{latency=validateLatency(input.latency,group.settings.followers.map((f:any)=>f.id));if(latency.mode!==group.mode)throw Error();}catch{return reply({error:'Mediciones inválidas'},400);}
  }
  const update=await db.from('olfx_copy_runtime').upsert({group_id:group.id,agent_id:agent.id,revision:group.revision,state:input.state,followers,latency,last_seen_at:new Date().toISOString()},{onConflict:'group_id'});
  return update.error?reply({error:'Estado no disponible'},503):reply({ok:true});
 }
 return reply({error:'Acción no disponible'},400);
}
export async function verifyManagedResume(db:any,owner:string,group:any){
 if(await validateAssignment(db,owner,group.settings)!==group.agent_id)throw Error('Actualiza las cuentas de tu grupo');
 const active=await db.from('olfx_copy_groups').select('id').eq('agent_id',group.agent_id).eq('paused',false).limit(8);
 if(active.error)throw Error('No se pudo comprobar la capacidad del servicio');
 if(active.data?.length>=8)throw Error('La VPS alcanzó la capacidad de grupos activos; administración debe liberar capacidad');
 const service=await db.from('olfx_copy_agents').select('last_seen_at').eq('agent_id',group.agent_id).maybeSingle();
 if(service.error||!fresh(service.data?.last_seen_at))throw Error('El servicio de copia todavía no está conectado');
}
