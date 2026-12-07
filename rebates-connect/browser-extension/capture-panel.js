async function refresh(){
 const r=await chrome.runtime.sendMessage({kind:'capture_status',body:{}});
 document.getElementById('status').textContent=r?.error?'Servicio local no disponible. Revisa la tarea OLFX Rebates Connect.':'En cola del navegador: '+(r.browser_queued||0)+'\nEntregas locales pendientes: '+(r.queued||0)+'\nModo: '+(r.mode||'esperando servicio')+'\n'+(r.notice||'Esperando la próxima respuesta POST de Settled Rebates.');
}
document.getElementById('refresh').addEventListener('click',()=>void refresh());void refresh();setInterval(()=>void refresh(),5000);
