/* Data-only extension to the existing Copy Engine activity card. */
(() => {
 'use strict';
 const labels={master_detection:'Master Detection (estimada)',detection_window:'Ventana de detección local',engine:'Engine Latency',broker:'Broker Execution',copy:'Copy Execution',paper_execution:'Ejecución simulada',supabase:'Informes VPS ↔ portal'};
 let latest=null,selected=null,section=null,polling=false;
 const el=(tag,value)=>{const node=document.createElement(tag);if(value!==undefined)node.textContent=value;return node;};
 const ms=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v.toFixed(2)+' ms':'—';
 function render(){
  const activity=document.getElementById('ctActivity');if(!activity)return;
  if(!section){
   section=el('section');section.className='ctActivitySection ctLatency';section.setAttribute('aria-label','Ejecución Forex y CFDs · motor local');
   const head=el('div');head.className='ctSectionHead';head.append(el('h2','Ejecución Forex y CFDs · motor local'));
   const label=el('label','Cuenta receptora '),select=el('select');select.setAttribute('aria-label','Receptora del monitor de latencia');select.id='ctLatencyReceiver';label.append(select);head.append(label);
   select.addEventListener('change',()=>{selected=select.value;render();});section.append(head);
   const summary=el('div');summary.id='ctCopyLatencySummary';summary.className='ctCopyLatencySummary';summary.setAttribute('aria-label','Latencia de copia de operaciones');
   summary.append(el('h3','Copia de operaciones'),Object.assign(el('p'),{id:'ctCopyLatencyMode'}));
   const stats=el('dl');stats.className='ctCopyLatencyStats';
   for(const [id,label] of [['Last','Último intento'],['Average','Promedio'],['Max','Máximo']]){
    const item=el('div');item.append(el('dt',label),Object.assign(el('dd','—'),{id:'ctCopyLatency'+id}));stats.append(item);
   }
   summary.append(stats,Object.assign(el('p'),{id:'ctCopyLatencySample'}),el('p','Desde la detección local hasta el resultado del envío. Incluye cola, validaciones e intentos fallidos. No es el ping del portal.'));
   section.append(summary);
   section.append(Object.assign(el('p'),{id:'ctLatencyStatus'}));
   const wrap=el('div');wrap.className='ctTableWrap';const table=el('table'),thead=el('thead'),tr=el('tr');
   for(const name of ['Medición','Última','Promedio','Máxima','Jitter','Muestras'])tr.append(el('th',name));thead.append(tr);table.append(thead,Object.assign(el('tbody'),{id:'ctLatencyRows'}));wrap.append(table);section.append(wrap);
   section.append(el('p','Ventana: últimas 256 muestras por medición y receptora. Jitter: media de las diferencias absolutas entre muestras consecutivas. Se incluyen intentos de envío fallidos y valores altos.'));
   section.append(el('p','Forex y CFDs en MT5. El motor envía las órdenes desde la VPS. El permiso remoto mantiene su vencimiento y la pausa de emergencia.'));
   section.append(el('p','Engine: detección local hasta order_send, incluida la cola y las validaciones. Broker: duración de order_send. Copy: detección hasta el resultado. Supabase: ida y vuelta del informe remoto; se ejecuta en segundo plano.'));
   section.append(el('p','Master Detection compara la hora del bróker con la VPS y depende de sus relojes. Un cierre sin marca de tiempo muestra —; la ventana de detección indica el intervalo entre lecturas. La simulación no mide ejecución del bróker.'));
   activity.after(section);
  }
  const group=latest?.group,r=latest?.result?.runtime,applied=group?.revision===undefined||r?.revision===group.revision;
  const latency=applied?r?.latency:null,select=document.getElementById('ctLatencyReceiver');
  const followers=group?.settings?.followers||[];select.replaceChildren();
  for(const f of followers){const option=el('option',f.id);option.value=f.id;select.append(option);}
  if(!followers.some(f=>f.id===selected))selected=followers[0]?.id||null;select.value=selected||'';
  const fresh=r&&Date.now()-Date.parse(r.last_seen_at)<20000;
  const mode=latency?.mode,copy=['paper','demo'].includes(mode)?latency?.receivers?.[selected]?.copy:null;
  const measured=copy&&Number.isFinite(copy.last_ms)&&copy.last_ms>=0&&copy.count>0;
  document.getElementById('ctCopyLatencyMode').textContent=mode==='paper'?'SIMULACIÓN LOCAL · no mide al bróker':mode==='demo'?'MT5 DEMO · por cuenta receptora':'Esperando mediciones de la VPS';
  for(const [id,key] of [['Last','last_ms'],['Average','avg_ms'],['Max','max_ms']])document.getElementById('ctCopyLatency'+id).textContent=measured?ms(copy[key]):'—';
  const sample=document.getElementById('ctCopyLatencySample');
  sample.textContent=measured?(fresh?'Última muestra: ':'Dato histórico · última muestra: ')+new Date(copy.at*1000).toLocaleString('es-PR')+' · '+copy.count+' muestras.':'Sin intentos de copia medidos para esta receptora. Aparecerán después de ejecutar una copia en simulación o demo.';
  document.getElementById('ctCopyLatencySummary').dataset.latencyStale=String(measured&&!fresh);
  document.getElementById('ctLatencyStatus').textContent=!latency?'Esperando mediciones de la VPS con V3.':(latency.mode==='paper'?'SIMULACIÓN · ':'DEMO · ')+(fresh?'Informe recibido.':'Informe histórico; VPS sin confirmación reciente.');
  const rows=document.getElementById('ctLatencyRows');rows.replaceChildren();
  for(const [key,label] of Object.entries(labels)){
   const value=latency?.receivers?.[selected]?.[key],row=el('tr');row.append(el('td',label));
   for(const field of ['last_ms','avg_ms','max_ms','jitter_ms'])row.append(el('td',ms(value?.[field])));
   row.append(el('td',value?.count??'—'));
   if(value){const age=Date.now()/1000-value.at;row.dataset.latencyStale=String(!fresh||age>60);row.title='Última muestra: '+new Date(value.at*1000).toLocaleString('es-PR');}
   rows.append(row);
  }
 }
 async function poll(){
  if(polling||typeof currentUser==='undefined'||!currentUser?.id||typeof supabaseClient==='undefined'||document.hidden||document.getElementById('copyTradePage')?.classList.contains('hidden'))return;
  const owner=currentUser.id;polling=true;
  try{
   const {data,error}=await supabaseClient.functions.invoke('olfx-copy-local-v3',{body:{action:'read',managed:true}});
   if(owner!==currentUser?.id)return;
   if(!error&&data&&!data.error){latest={group:data.group,result:data};render();}
  }catch{}finally{polling=false;}
 }
 document.addEventListener('olfx-copy-runtime',event=>{
  const incoming=event.detail;
  // Legacy controls keep using their original service. V3 monitoring is read-only.
  if(incoming?.group?.id&&latest?.group?.id===incoming.group.id&&latest.group.revision===incoming.group.revision&&latest.result?.runtime?.revision===incoming.result?.runtime?.revision&&incoming.result?.runtime?.latency===undefined){
   // A legacy status refresh must not make an old V3 report look newly received.
   latest={group:incoming.group,result:{...incoming.result,runtime:latest.result?.runtime}};
  }else latest=incoming;
  render();poll();
 });
 setInterval(()=>{render();poll();},5000);
})();
