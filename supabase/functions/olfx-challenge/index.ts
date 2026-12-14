import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.4';
const url=Deno.env.get('SUPABASE_URL')!, key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Access-Control-Allow-Methods':'POST,OPTIONS','Content-Type':'application/json','Cache-Control':'no-store'};
const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers});
const uuid=(v:unknown)=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
async function checked(q:any){const {data,error}=await q;if(error)throw Error(error.message);return data;}
const table=(s:string)=>db.from('olfx_challenge_'+s);
async function signal(){await checked(table('updates').update({updated_at:new Date().toISOString(),revision:Date.now()}).eq('id',1));}
function validTiers(t:any){return Array.isArray(t)&&t.length>0&&t.length<=10&&t.every((x,i)=>Number.isFinite(x.percent)&&Number.isFinite(x.prize)&&x.percent>0&&x.prize>0&&x.prize<=1e6&&Math.abs(Math.round(x.prize*100)-x.prize*100)<1e-7&&(i===0||x.percent>t[i-1].percent));}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{headers});
 // Temporary owner-requested pause. Restore by setting this flag to false.
 const challengePaused: boolean = true;
 if(challengePaused)return new Response(JSON.stringify({error:'OLFX Challenge temporalmente desactivado',code:'CHALLENGE_PAUSED',retry:false}),{status:503,headers:{...headers,'Retry-After':'3600'}});
 if(req.method!=='POST')return reply({error:'POST requerido'},405);
 try{
  if(Number(req.headers.get('content-length')||0)>4_000_000)return reply({error:'Solicitud demasiado grande'},413);
  const token=req.headers.get('Authorization')?.replace(/^Bearer\s+/i,'');
  if(!token)return reply({error:'Sesión requerida'},401);
  const {data:{user},error:authError}=await db.auth.getUser(token);
  // VPS uses a dedicated authenticated portal administrator, never a service key.
  if(authError||!user)return reply({error:'Sesión inválida'},401);
  const profile=await checked(db.from('profiles').select('id,role,status,full_name').eq('id',user.id).single());
  if(profile.status!=='active')return reply({error:'Acceso inactivo'},403);
  const admin=profile.role==='admin';
  const body=await req.json(), action=body.action;let savedChallengeId:string|undefined;
  const adminActions=['admin','save','verify','exclude','import','payment','sync','connector','heartbeat','connector_state','capture','process_captures','capture_status','delete','restore','reuse_accounts'];
  if(adminActions.includes(action)&&!admin)return reply({error:'Solo administración'},403);
  if(action==='reuse_accounts'){const captures=await checked(table('captures').select('rows').order('created_at',{ascending:false}).limit(100));let linked=0;for(const c of captures){const r=await checked(db.rpc('olfx_challenge_reuse_accounts',{p_rows:c.rows}));linked+=r.linked;}await signal();return reply({ok:true,linked});}
  if(action==='capture_status'){const captures=await checked(table('captures').select('row_count,imported_at').is('imported_at',null));return reply({pending_rows:captures.reduce((n:number,c:any)=>n+c.row_count,0)});}
  if(action==='connector_state')return reply({accounts:await checked(table('accounts').select('account_number,platform,verified_at')),connector:await checked(table('connector').select('*').eq('id',1).single()),windows:await checked(db.from('olfx_challenges').select('starts_at,ends_at').is('deleted_at',null).order('starts_at',{ascending:true}).limit(100))});
  if(['dashboard','admin'].includes(action)){
   const observer=!admin&&action==='dashboard'&&!!await checked(table('observers').select('user_id').eq('user_id',user.id).eq('enabled',true).maybeSingle());
   let comps=await checked(db.from('olfx_challenges').select('*').order('starts_at',{ascending:false}));
   comps=comps.filter((c:any)=>admin&&action==='admin'&&body.include_deleted?!!c.deleted_at:!c.deleted_at);
   const coverPaths=[...new Set(comps.map((c:any)=>c.cover_path).filter(Boolean))] as string[];
   if(coverPaths.length){const {data:links}=await db.storage.from('olfx-challenge-covers').createSignedUrls(coverPaths,3600);const lookup=new Map((links||[]).map((l:any)=>[l.path,l.signedUrl]));comps=comps.map((c:any)=>({...c,cover_display_url:lookup.get(c.cover_path)||c.cover_url||''}));}
   if(!admin)comps=comps.filter((c:any)=>c.active||observer).map(({approval_reference,...c}:any)=>c);
   const chosen=comps.find((c:any)=>c.id===body.challenge_id)||comps.find((c:any)=>new Date(c.starts_at)<=new Date()&&new Date(c.ends_at)>new Date())||[...comps].reverse().find((c:any)=>new Date(c.starts_at)>new Date())||comps[0];
   const accounts=await checked(table('accounts').select('*').match(admin?{}:{user_id:user.id}));
   const connector=await checked(table('connector').select('*').eq('id',1).single());
   if(!chosen)return reply({observer_access:observer,competitions:[],accounts:admin?accounts:accounts.map((a:any)=>({id:a.id,account_number:a.account_number,platform:a.platform,verified_at:a.verified_at})),connector:admin?connector:{last_success:connector.last_success,status:'pending'},me:null,ranking:[],history:[],profile});
   const scores=await checked(db.rpc('olfx_challenge_scores',{p_challenge:chosen.id}));
   const participants=await checked(table('participants').select('*').eq('challenge_id',chosen.id));
   const payments=await checked(table('payments').select('*').eq('challenge_id',chosen.id));
   const me=scores.find((s:any)=>s.user_id===user.id)||null;
   const ranking=scores.filter((s:any)=>s.ranking_consent).sort((a:any,b:any)=>Number(b.percent)-Number(a.percent)||a.alias.localeCompare(b.alias)).map((s:any)=>({alias:s.alias,percent:s.percent,prize:s.prize}));
   const history=[];
   for(const c of (observer?[]:comps.slice(0,52))){
    const result=c.id===chosen.id?scores:await checked(db.rpc('olfx_challenge_scores',{p_challenge:c.id}));
    const score=result.find((s:any)=>s.user_id===user.id);
    if(score)history.push({id:c.id,name:c.name,percent:score.percent,prize:score.prize,ends_at:c.ends_at});
   }
   const payload:any={observer_access:observer,competitions:comps,selected:chosen.id,accounts:admin?accounts:accounts.map((a:any)=>({id:a.id,account_number:a.account_number,platform:a.platform,verified_at:a.verified_at})),me,ranking,history,profile,participation:participants.find((p:any)=>p.user_id===user.id)||null,connector:admin?connector:{last_success:connector.last_success,status:connector.status}};
   if(observer){
    const captures=await checked(table('captures').select('row_count').is('imported_at',null));
    payload.followup={participant_count:participants.filter((p:any)=>!p.excluded).length,public_alias_count:ranking.length,pending_rows:captures.reduce((n:number,c:any)=>n+c.row_count,0),preview:!chosen.active,
     milestones:chosen.tiers.map((t:any)=>({percent:t.percent,reached:scores.filter((r:any)=>Number(r.percent)>=t.percent).length})),
     rows:ranking.map((r:any)=>{const next=chosen.tiers.find((t:any)=>t.percent>Number(r.percent));return {...r,next_percent:next?.percent??null,remaining_percent:next?Math.max(0,next.percent-Number(r.percent)):0};})};
   }
   if(admin){
    payload.ledger=await checked(db.rpc('olfx_challenge_ledger',{p_challenge:chosen.id}));
    payload.captures=await checked(table('captures').select('created_at,row_count,imported_at,source_timezone').order('created_at',{ascending:false}).limit(100));
    payload.scores=scores;payload.participants=participants;payload.payments=payments;
    payload.users=await checked(db.from('profiles').select('id,full_name').eq('role','student'));
    payload.imports=await checked(table('imports').select('*').order('created_at',{ascending:false}).limit(30));
    payload.totals={all_confirmed:payload.ledger.reduce((s:number,r:any)=>s+Number(r.rebate),0),confirmed:scores.reduce((s:number,r:any)=>s+Number(r.percent),0),potential_prizes:scores.reduce((s:number,r:any)=>s+Number(r.prize),0),paid:payments.reduce((s:number,p:any)=>s+Number(p.paid_amount),0)};
   }
   return reply(payload);
  }
  if(action==='link'){
   const account=String(body.account_number||'').trim(),platform=String(body.platform||'').toUpperCase();
   if(!/^\d{1,40}$/.test(account)||!['MT4','MT5','AXI'].includes(platform))throw Error('Cuenta o plataforma inválida');
   let ownerId=user.id;
   if(admin&&body.target_user_id){if(!uuid(body.target_user_id))throw Error('Estudiante inválido');const target=await checked(db.from('profiles').select('id,role').eq('id',body.target_user_id).single());if(target.role!=='student')throw Error('Selecciona un estudiante');ownerId=target.id;}
   await checked(table('accounts').insert({user_id:ownerId,account_number:account,platform}));
  }else if(action==='join'){
   if(!uuid(body.challenge_id))throw Error('Competencia inválida');
   const c=await checked(db.from('olfx_challenges').select('*').eq('id',body.challenge_id).single());
   if(!c.active||new Date(c.ends_at)<=new Date())throw Error('Inscripción no disponible');
   const alias=String(body.alias||'').trim();if(alias.length<2||alias.length>40||body.accept_rules!==true)throw Error('Acepta las reglas y usa un alias de 2 a 40 caracteres');
   const existing=await checked(table('participants').select('excluded').match({challenge_id:c.id,user_id:user.id}).maybeSingle());
   if(existing?.excluded)throw Error('Participación excluida; contacta administración');
   // Never upsert excluded/joined_at fields from a student request.
   if(existing)await checked(table('participants').update({alias,ranking_consent:body.ranking_consent===true}).match({challenge_id:c.id,user_id:user.id}));
   else await checked(table('participants').insert({challenge_id:c.id,user_id:user.id,alias,ranking_consent:body.ranking_consent===true}));
  }else if(action==='save'){
   const c=body.competition;
   if(!c||!validTiers(c.tiers)||!['highest','cumulative'].includes(c.prize_mode))throw Error('Metas o regla de premios inválidas');
   if(!/^#[\da-f]{6}$/i.test(c.gold)||!/^#[\da-f]{6}$/i.test(c.emerald))throw Error('Colores inválidos');
   if(c.cover_url&&(!String(c.cover_url).startsWith('https://')||String(c.cover_url).length>2048))throw Error('La portada requiere una URL HTTPS');
   if(!c.name?.trim()||c.name.length>120||!Number.isFinite(Date.parse(c.starts_at))||!Number.isFinite(Date.parse(c.ends_at))||Date.parse(c.ends_at)<=Date.parse(c.starts_at))throw Error('Nombre o fechas inválidas');
   if(c.active&&String(c.approval_reference||'').trim().length<10)throw Error('Registra la referencia a la aprobación escrita de Axi antes de activar');
   const coverPath=String(c.cover_path||'');
   if(coverPath){if(!/^[a-f0-9-]{36}\/[a-f0-9-]{36}\.(webp|png|jpg|jpeg)$/.test(coverPath))throw Error('Foto no válida');const [folder,file]=coverPath.split('/');const objects=await checked(db.storage.from('olfx-challenge-covers').list(folder,{search:file,limit:2}));if(!objects.some((o:any)=>o.name===file))throw Error('La foto no se ha subido correctamente.');}
   const fields={cover_path:coverPath,name:c.name.trim(),starts_at:c.starts_at,ends_at:c.ends_at,active:!!c.active,approval_reference:String(c.approval_reference||'').slice(0,1000),tiers:c.tiers,prize_mode:c.prize_mode,cover_url:c.cover_url||'',gold:c.gold,emerald:c.emerald,rules:String(c.rules||'').slice(0,10000)};
   if(c.id){
    if(!uuid(c.id))throw Error('Challenge inválido');
    const pays=await checked(table('payments').select('user_id').eq('challenge_id',c.id));
    const old=await checked(db.from('olfx_challenges').select('*').eq('id',c.id).single());
    if(old.deleted_at)throw Error('Restaura el Challenge antes de editarlo.');
    if(pays.length&&(Date.parse(old.starts_at)!==Date.parse(c.starts_at)||Date.parse(old.ends_at)!==Date.parse(c.ends_at)||old.prize_mode!==c.prize_mode||JSON.stringify(old.tiers.map((t:any)=>[t.percent,t.prize]))!==JSON.stringify(c.tiers.map((t:any)=>[t.percent,t.prize]))))throw Error('Existen premios aprobados: fechas y metas quedan bloqueadas');
    const saved=await checked(db.from('olfx_challenges').update(fields).eq('id',c.id).select('id').single());savedChallengeId=saved.id;
   }else {const saved=await checked(db.from('olfx_challenges').insert(fields).select('id').single());savedChallengeId=saved.id;}
  }else if(action==='delete'||action==='restore'){
   if(!uuid(body.challenge_id))throw Error('Challenge inválido');
   await checked(db.from('olfx_challenges').update({deleted_at:action==='delete'?new Date().toISOString():null,active:false}).eq('id',body.challenge_id).select('id').single());savedChallengeId=body.challenge_id;
  }else if(action==='verify'){
   if(!uuid(body.account_id)||String(body.evidence||'').trim().length<10)throw Error('Añade evidencia de titularidad: referencia de revisión del estado de cuenta y del cliente IB');
   await checked(table('accounts').update({verified_at:new Date().toISOString(),verified_by:user.id,evidence:String(body.evidence).slice(0,1000)}).eq('id',body.account_id));
  }else if(action==='exclude'){
   if(!uuid(body.challenge_id)||!uuid(body.user_id)||String(body.reason||'').trim().length<5)throw Error('Identifica participante y motivo');
   const pay=await checked(table('payments').select('status').match({challenge_id:body.challenge_id,user_id:body.user_id}).maybeSingle());
   if(pay)throw Error('Resuelve el premio aprobado antes de cambiar elegibilidad');
   await checked(table('participants').update({excluded:!!body.excluded,exclusion_reason:String(body.reason).slice(0,1000)}).match({challenge_id:body.challenge_id,user_id:body.user_id}));
  }else if(action==='capture'||action==='process_captures'){
   const cfg=await checked(table('connector').select('mode').eq('id',1).single());
   if(!['browser_observed','axi_authorized'].includes(cfg.mode))throw Error('La lectura del navegador está pausada.');
   if(action==='capture'){
    if(!/^[a-f0-9]{64}$/.test(body.file_hash))throw Error('Captura invalida');
    await checked(db.rpc('olfx_challenge_reuse_accounts',{p_rows:body.rows}));
    return reply(await checked(db.rpc('olfx_challenge_record_capture',{p_hash:body.file_hash,p_actor:user.id,p_rows:body.rows})));
   }
   const zone=await checked(table('connector').select('source_timezone').eq('id',1).single());
   if(!zone.source_timezone||zone.source_timezone!==body.source_timezone)throw Error('Confirma primero en Admin la zona de origen con evidencia de Axi.');
   return reply(await checked(db.rpc('olfx_challenge_process_captures',{p_timezone:body.source_timezone,p_actor:user.id})));
  }else if(action==='import'){
   if(!/^[a-f0-9]{64}$/.test(body.file_hash)||body.confirm_settled!==true||body.confirm_usd!==true)throw Error('Confirma el origen Settled Rebates y la moneda USD');
   const source=body.source==='axi_authorized'?'axi_authorized':'excel';
   if(source==='axi_authorized'){
    const cfg=await checked(table('connector').select('*').eq('id',1).single());
    if(cfg.mode!=='axi_authorized')throw Error('La lectura automática está desactivada.');
   }
   const result=await checked(db.rpc('olfx_challenge_import_students',{p_hash:body.file_hash,p_name:String(body.file_name||'Export').slice(0,200),p_actor:user.id,p_source:source,p_timezone:String(body.source_timezone||'').slice(0,80),p_rows:body.rows}));
   await checked(table('audit').insert({actor:user.id,action:'import',details:result}));return reply(result);
  }else if(action==='payment'){
   if(!uuid(body.challenge_id)||!uuid(body.user_id))throw Error('Participante inválido');
   const result=await checked(db.rpc('olfx_challenge_payment',{p_challenge:body.challenge_id,p_user:body.user_id,p_actor:user.id,p_action:body.payment_action,p_reference:String(body.reference||'').slice(0,200)}));
   await checked(table('audit').insert({actor:user.id,action:'payment_'+body.payment_action,details:{challenge_id:body.challenge_id,user_id:body.user_id,reference:body.reference||null,...result}}));await signal();return reply(result);
  }else if(action==='sync'){
   const cfg=await checked(table('connector').select('*').eq('id',1).single());
   if(cfg.mode==='browser_observed')throw Error('Selecciona lectura automática con tu sesión para consultar desde Admin.');
   if(cfg.mode!=='axi_authorized')throw Error('Activa la lectura automática con tu sesión.');
   if(!cfg.from_date||!cfg.to_date)throw Error('Configura las fechas del Challenge.');
   await checked(table('connector').update({sync_requested_at:new Date().toISOString()}).eq('id',1));
  }else if(action==='connector'){
   if(!['excel','axi_authorized','browser_observed'].includes(body.mode))throw Error('Modo inválido');
   const fields:any={mode:body.mode,authorization_reference:String(body.authorization_reference||'').trim().slice(0,1000),auto_sync:body.auto_sync===true};
   if(body.from_date||body.to_date){if(!/^\d{4}-\d{2}-\d{2}$/.test(body.from_date||'')||!/^\d{4}-\d{2}-\d{2}$/.test(body.to_date||'')||body.from_date>body.to_date||!Number.isFinite(Date.parse(body.from_date))||!Number.isFinite(Date.parse(body.to_date)))throw Error('Rango de fechas inválido');fields.from_date=body.from_date;fields.to_date=body.to_date;}
   fields.frequency_seconds=Number(body.frequency_seconds||300);if(!Number.isInteger(fields.frequency_seconds)||fields.frequency_seconds<300||fields.frequency_seconds>86400)throw Error('Frecuencia mínima: 5 minutos');
   fields.source_timezone=body.source_timezone||null;fields.timezone_evidence=String(body.timezone_evidence||'').trim().slice(0,1000);
   if(fields.source_timezone&&(!/^[+-](?:0\d|1[0-4]):[0-5]\d$/.test(fields.source_timezone)||fields.timezone_evidence.length<10))throw Error('Confirma la zona UTC del reporte con evidencia de Axi');
   if(fields.auto_sync&&(fields.mode!=='axi_authorized'||!fields.from_date))throw Error('Selecciona lectura automática y las fechas del Challenge');
   await checked(table('connector').update(fields).eq('id',1));
  }else if(action==='heartbeat'){
   await checked(table('connector').update({last_contact:new Date().toISOString(),status:String(body.status||'waiting').slice(0,80),...(body.browser_contact?{browser_contact:body.browser_contact}:{}),...(body.axi_status?{axi_status:String(body.axi_status).slice(0,80)}:{}),...(body.sync_acknowledged_at?{sync_acknowledged_at:body.sync_acknowledged_at}:{}),last_error:body.error?String(body.error).slice(0,300):null}).eq('id',1));
  }else return reply({error:'Acción desconocida'},400);
  if(admin&&action!=='heartbeat')await checked(table('audit').insert({actor:user.id,action,details:{challenge_id:body.challenge_id||body.competition?.id||savedChallengeId||null,account_id:body.account_id||null,user_id:body.user_id||null}}));
  await signal();return reply({ok:true,challenge_id:savedChallengeId});
 }catch(e){return reply({error:e instanceof Error?e.message:'No se pudo completar'},400);}
});
