/* Only the portal's authenticated active administrators can change indicator access.
   TradingView passwords and cookies are never read or exported. */
'use strict';
const PORTAL='https://infolonsocietyacademy.github.io';
const PATH='/Portal-del-estudiante/';
const SCRIPT='https://www.tradingview.com/script/eREVvTkW-OLFX-MARKET-ANALYZER-V1-7/';
const API='https://xanhhfashgkyrvphprts.supabase.co';
// Same public, publishable key already shipped by the portal; this is not a secret.
const PUBLIC_KEY='sb_publishable_JQ9TWOn3GvY2nTth0JLHIQ_AtTgwz8B';
const uuid=v=>/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v||'');
function portalSender(sender){try{const u=new URL(sender.url);return sender.tab?.id!=null&&u.origin===PORTAL&&u.pathname.startsWith(PATH);}catch{return false;}}
function tvSender(sender,job){try{const u=new URL(sender.url);return sender.tab?.id!=null&&u.origin==='https://www.tradingview.com'&&u.pathname===new URL(job.scriptUrl||SCRIPT).pathname;}catch{return false;}}
async function api(path,token){
 const r=await fetch(API+path,{headers:{apikey:PUBLIC_KEY,Authorization:'Bearer '+token},signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw new Error('No se pudo validar la solicitud con tu sesión de administrador.');
 return r.json();
}
async function authorize(message){
 if(!uuid(message.requestId)||typeof message.token!=='string'||message.token.length>10000)throw new Error('Solicitud de conexión inválida.');
 const user=await api('/auth/v1/user',message.token);
 if(!uuid(user.id))throw new Error('Inicia sesión en el portal.');
 const profiles=await api('/rest/v1/profiles?id=eq.'+user.id+'&select=role,status',message.token);
 if(profiles[0]?.role!=='admin'||profiles[0]?.status!=='active')throw new Error('Acceso exclusivo de administración.');
 const requests=await api('/rest/v1/olon_indicator_requests?id=eq.'+message.requestId+'&select=id,script_id,status,tradingview_username,expires_on,expires_at,reviewed_at',message.token);
 const r=requests[0],action=message.action||'grant';
 if(!['grant','revoke'].includes(action))throw new Error('Operación inválida.');
 if(!r||!/^[A-Za-z0-9]{8}$/.test(r.script_id)||(action==='revoke'?!['active','approved','revoked'].includes(r.status):r.status!=='approved'||!r.expires_on||new Date(r.expires_at).getTime()<=Date.now()||!r.expires_at))throw new Error(action==='revoke'?'Esta solicitud no tiene un acceso que pueda retirarse. Actualiza la lista.':'Guarda primero una fecha de vencimiento válida y aprueba la solicitud.');
 if(!/^[A-Za-z0-9_-]{3,30}$/.test(r.tradingview_username)||(action==='grant'&&!/^\d{4}-\d{2}-\d{2}$/.test(r.expires_on)))throw new Error('Usuario o fecha inválidos.');
 const scripts=r.script_id==='eREVvTkW'?[{script_url:SCRIPT}]:await api('/rest/v1/olon_indicator_catalog?script_id=eq.'+r.script_id+'&select=script_url',message.token);
 const scriptUrl=scripts[0]?.script_url;const match=scriptUrl?.match(/^https:\/\/www\.tradingview\.com\/script\/([A-Za-z0-9]{8})(?:-[A-Za-z0-9_-]+)?\/$/);if(!match||match[1]!==r.script_id)throw Error('Indicador no válido.');
 return {scriptId:r.script_id,scriptUrl,requestId:r.id,username:r.tradingview_username,expiresOn:r.expires_on,reviewedAt:r.reviewed_at,action};
}
let starting=false;
async function handle(message,sender){
 if(message?.type==='PING'&&portalSender(sender))return {ok:true,version:'1.3.0'};
 if(message?.type==='RECEIPT'&&portalSender(sender)){
  const jobs=Object.values(await chrome.storage.session.get(null));
  if(!jobs.some(j=>j.state==='done'&&j.requestId===message.requestId&&j.action===(message.action||'grant')))return {ok:true,verified:false};
  const approved=await authorize(message);
  const receipt=jobs.find(j=>j.state==='done'&&j.requestId===approved.requestId&&j.username===approved.username&&j.expiresOn===approved.expiresOn&&j.action===approved.action&&j.reviewedAt===approved.reviewedAt&&j.scriptId===approved.scriptId);
  return {ok:true,verified:!!receipt,removed:!!receipt&&approved.action==='revoke',...approved,verifiedAt:receipt?.verifiedAt};
 }
 if(message?.type==='START'&&portalSender(sender)){
  if(starting)throw new Error('Ya se está preparando otro acceso.');
  starting=true;
  try{
   const approved=await authorize(message); // JWT used only for validation, never stored.
   const all=await chrome.storage.session.get(null);
   if(Object.values(all).some(j=>j.state==='running'&&j.deadline>Date.now()))throw new Error('Espera a que termine el acceso que está en proceso.');
   const id=crypto.randomUUID();
   const job={...approved,id,state:'running',portalTab:sender.tab.id,deadline:Date.now()+180000,phase:'opening'};
   await chrome.storage.session.set({[id]:job});
   try{
    const tab=await chrome.tabs.create({url:approved.scriptUrl+'#olfx-job='+id,active:true});
    job.tvTab=tab.id;await chrome.storage.session.set({[id]:job});
   }catch(e){await chrome.storage.session.remove(id);throw e;}
   return {ok:true,id};
  }finally{starting=false;}
 }
 if(!uuid(message?.id))throw new Error('Conexión no autorizada.');
 const job=(await chrome.storage.session.get(message.id))[message.id];
 if(!job)throw new Error('La conexión expiró. Vuelve a intentarlo desde el portal.');
 if(message.type==='STATUS'&&portalSender(sender)&&job.portalTab===sender.tab.id){
  if(job.deadline<Date.now()&&job.state==='running'){job.state='error';job.error='El acceso no se pudo verificar a tiempo. Revisa la pestaña de TradingView.';await chrome.storage.session.set({[job.id]:job});}
  return {ok:true,state:job.state,error:job.error,phase:job.phase,verified:job.state==='done',username:job.username,expiresOn:job.expiresOn,requestId:job.requestId,action:job.action,removed:job.state==='done'&&job.action==='revoke',reviewedAt:job.reviewedAt};
 }
 if(tvSender(sender,job)&&job.tvTab===sender.tab.id){
  if(message.type==='PROGRESS'&&job.state==='running'&&['locating','saving','removing','verifying'].includes(message.phase)){
   job.phase=message.phase;await chrome.storage.session.set({[job.id]:job});return {ok:true};
  }
  if(message.type==='JOB'&&job.state==='running'&&job.deadline>Date.now())return {ok:true,id:job.id,username:job.username,expiresOn:job.expiresOn,action:job.action};
  if(message.type==='COMPLETE'&&job.state==='running'&&job.deadline>Date.now()){
   const valid=message.verified===true&&message.username===job.username&&message.expiresOn===job.expiresOn&&(message.action||'grant')===job.action&&(job.action!=='revoke'||message.removed===true);
   job.state=valid?'done':'error';if(valid)job.verifiedAt=new Date().toISOString();job.error=valid?undefined:String(message.error||'No se pudo verificar el permiso en TradingView.').slice(0,300);
   await chrome.storage.session.set({[job.id]:job});return {ok:true};
  }
 }
 throw new Error('Conexión no autorizada.');
}
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
 handle(message,sender).then(reply,e=>reply({ok:false,error:e.message||'Error de conexión.'}));return true;
});
