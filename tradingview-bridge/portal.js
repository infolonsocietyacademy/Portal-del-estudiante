(() => {
 'use strict';
 const protocol='OLFX_TV_BRIDGE_V1';
 const pending=new Set();
 const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 window.addEventListener('message',async event=>{
  const m=event.data;
  if(event.source!==window||event.origin!==location.origin||m?.protocol!==protocol||m.direction!=='request'||typeof m.id!=='string'||pending.has(m.id))return;
  if(!['ping','grant','receipt','revoke','revokeReceipt'].includes(m.operation))return;
  pending.add(m.id);
  let result;
  try{
   if(m.operation==='ping')result=await chrome.runtime.sendMessage({type:'PING'});
   else if(['receipt','revokeReceipt'].includes(m.operation))result=await chrome.runtime.sendMessage({type:'RECEIPT',action:m.operation==='revokeReceipt'?'revoke':'grant',requestId:m.requestId,token:m.token});
   else{
    const started=await chrome.runtime.sendMessage({type:'START',action:m.operation==='revoke'?'revoke':'grant',requestId:m.requestId,token:m.token});
    if(!started?.ok)throw new Error(started?.error||'No se pudo iniciar la conexión.');
    const end=Date.now()+185000;
    while(Date.now()<end){
     const status=await chrome.runtime.sendMessage({type:'STATUS',id:started.id});
     if(!status?.ok)throw new Error(status?.error||'Conexión interrumpida.');
     window.postMessage({protocol,direction:'progress',id:m.id,phase:status.phase},location.origin);
     if(status.state==='done'){result=status;break;}
     if(status.state==='error')throw new Error(status.error);
     await pause(750);
    }
    if(!result)throw new Error('No se confirmó el permiso. Revisa la pestaña de TradingView y vuelve a intentarlo.');
   }
  }catch(e){result={ok:false,error:e.message||'Recarga el portal después de instalar la extensión.'};}
  finally{pending.delete(m.id);}
  // Never echo the token or any other credential to the page.
  window.postMessage({protocol,direction:'response',id:m.id,result},location.origin);
 });
})();
