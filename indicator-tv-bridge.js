(() => {
 'use strict';
 const protocol='OLFX_TV_BRIDGE_V1',pending=new Map();
 window.addEventListener('message',event=>{
  const m=event.data;
  if(event.source!==window||event.origin!==location.origin||m?.protocol!==protocol||m.direction!=='response')return;
  const call=pending.get(m.id);if(!call)return;
  pending.delete(m.id);clearTimeout(call.timer);
  if(m.result?.ok)call.resolve(m.result);else call.reject(new Error(m.result?.error||'No se pudo conectar TradingView.'));
 });
 function send(operation,data={},timeout=1500){
  return new Promise((resolve,reject)=>{
   const id=crypto.randomUUID();
   const timer=setTimeout(()=>{pending.delete(id);reject(new Error(operation==='ping'?'Instala OLFX TradingView Connect y recarga el portal.':'El permiso no se pudo verificar. Revisa la pestaña de TradingView y vuelve a intentarlo.'));},timeout);
   pending.set(id,{resolve,reject,timer});
   window.postMessage({protocol,direction:'request',id,operation,...data},location.origin);
  });
 }
 window.olfxTradingViewBridge={ping:()=>send('ping'),grant:(requestId,token)=>send('grant',{requestId,token},190000)};
 window.addEventListener('pagehide',()=>{for(const call of pending.values()){clearTimeout(call.timer);call.reject(new Error('Se cerró la conexión del portal.'));}pending.clear();});
})();
