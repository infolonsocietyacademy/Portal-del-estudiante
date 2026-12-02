(() => {
 'use strict';
 const protocol='OLFX_TV_BRIDGE_V1',pending=new Map();
 window.addEventListener('message',event=>{
  const m=event.data;
  if(event.source!==window||event.origin!==location.origin||m?.protocol!==protocol||!['response','progress'].includes(m.direction))return;
  const call=pending.get(m.id);if(!call)return;
  if(m.direction==='progress'){call.onProgress?.(m.phase);return;}
  pending.delete(m.id);clearTimeout(call.timer);
  if(m.result?.ok)call.resolve(m.result);else call.reject(new Error(m.result?.error||'No se pudo conectar TradingView.'));
 });
 function send(operation,data={},timeout=1500,onProgress){
  return new Promise((resolve,reject)=>{
   const id=crypto.randomUUID();
   const timer=setTimeout(()=>{pending.delete(id);reject(new Error(operation==='ping'?'Instala OLFX TradingView Connect y recarga el portal.':'El permiso no se pudo verificar. Revisa la pestaña de TradingView y vuelve a intentarlo.'));},timeout);
   pending.set(id,{resolve,reject,timer,onProgress});
   window.postMessage({protocol,direction:'request',id,operation,...data},location.origin);
  });
 }
 window.olfxTradingViewBridge={ping:()=>send('ping'),grant:(requestId,token,onProgress)=>send('grant',{requestId,token},190000,onProgress),remove:(requestId,token,onProgress)=>send('revoke',{requestId,token},190000,onProgress),recoverRemoval:(requestId,token)=>send('revokeReceipt',{requestId,token},20000),recover:(requestId,token)=>send('receipt',{requestId,token},20000)};
 window.addEventListener('pagehide',()=>{for(const call of pending.values()){clearTimeout(call.timer);call.reject(new Error('Se cerró la conexión del portal.'));}pending.clear();});
})();
