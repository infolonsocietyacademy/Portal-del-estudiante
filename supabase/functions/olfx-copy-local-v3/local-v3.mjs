// Strict data-only contracts for local execution telemetry and closed history.
export const metricNames=['master_detection','detection_window','engine','broker','copy','paper_execution','supabase'];
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
export function validateLatency(value,ids){
 if(!value||!['paper','demo'].includes(value.mode)||!value.receivers||typeof value.receivers!=='object'||Array.isArray(value.receivers))throw Error('Mediciones inválidas');
 const receivers=Object.create(null);
 for(const [id,metrics] of Object.entries(value.receivers)){
  if(!ids.includes(id)||!metrics||typeof metrics!=='object'||Array.isArray(metrics))throw Error('Receptora inválida');
  receivers[id]={};
  for(const key of metricNames){
   const row=metrics[key];
   if(row===null||row===undefined){receivers[id][key]=null;continue;}
   const clean={};
   for(const n of ['last_ms','avg_ms','max_ms','jitter_ms']){
    if(n==='jitter_ms'&&row[n]===null){clean[n]=null;continue;}
    if(typeof row[n]!=='number'||!Number.isFinite(row[n])||row[n]<0)throw Error('Duración inválida');
    clean[n]=row[n]; // Never cap, smooth or replace a measured value.
   }
   if(!Number.isSafeInteger(row.count)||row.count<1||row.count>256||typeof row.at!=='number'||!Number.isFinite(row.at)||row.at<0)throw Error('Ventana inválida');
   if(clean.max_ms<clean.last_ms||clean.max_ms<clean.avg_ms)throw Error('Resumen inconsistente');
   receivers[id][key]={...clean,count:row.count,at:row.at};
  }
  if(value.mode==='paper'&&receivers[id].broker!==null)throw Error('La simulación no mide ejecución del bróker');
 }
 return {version:3,mode:value.mode,window:256,jitter:'mean_absolute_successive_difference',receivers};
}

export function validateClosedEvents(events,accounts){
 if(!Array.isArray(events)||events.length<1||events.length>30)throw Error('Lote inválido');
 const seen=new Set();
 return events.map(e=>{
  if(!uuid(e.event_id)||seen.has(e.event_id)||!accounts.includes(e.account_id)||!['paper','demo'].includes(e.mode))throw Error('Evento inválido');
  seen.add(e.event_id);
  if(typeof e.occurred_at!=='number'||!Number.isFinite(e.occurred_at)||e.occurred_at<=0||e.occurred_at>Date.now()/1000+60)throw Error('Fecha inválida');
  const a=e.payload?.action,m=e.payload?.metrics;
  if(!a||!['open','close','stops'].includes(a.kind)||typeof a.symbol!=='string'||!/^[A-Za-z0-9_.#-]{1,48}$/.test(a.symbol)||typeof a.magic!=='string'||!/^[1-9][0-9]{0,19}$/.test(a.magic)||!m||typeof m!=='object')throw Error('Operación inválida');
  const action={kind:a.kind,symbol:a.symbol,magic:a.magic};
  for(const key of ['ticket','position_id']){
   if(a[key]!==undefined){if(typeof a[key]!=='string'||!/^[1-9][0-9]{0,19}$/.test(a[key]))throw Error('Ticket inválido');action[key]=a[key];}
  }
  for(const key of ['side','volume','price','sl','tp','before_volume']){
   if(a[key]!==undefined){if(typeof a[key]!=='number'||!Number.isFinite(a[key])||a[key]<0)throw Error('Operación inválida');action[key]=a[key];}
  }
  const metrics={};
  for(const key of metricNames){if(m[key]!==undefined){if(typeof m[key]!=='number'||!Number.isFinite(m[key])||m[key]<0)throw Error('Medición inválida');metrics[key]=m[key];}}
  if(e.mode==='paper'&&metrics.broker!==undefined)throw Error('La simulación no mide el bróker');
  return {event_id:e.event_id,account_id:e.account_id,mode:e.mode,payload:{action,metrics},occurred_at:new Date(e.occurred_at*1000).toISOString()};
 });
}
