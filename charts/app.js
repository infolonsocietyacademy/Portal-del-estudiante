(() => {
'use strict';
const $=id=>document.getElementById(id),core=window.OLFXChartsCore;
const client=window.supabase?.createClient('https://xanhhfashgkyrvphprts.supabase.co','sb_publishable_JQ9TWOn3GvY2nTth0JLHIQ_AtTgwz8B');
let profile=null,chart=null,series=null,snapshot=null,settings=null,channel=null,socket=null,heartbeat=null,reconnect=null,tf='1m',generation=0,authGeneration=0,checking=false,revision=0,lines=[],lastTick=0,lastReceived=0,retries=0,closed=true,lastBar=null,liveBars=[],pendingPing=null;
const disabled=new Set();let drawFrame=0,chartDark=null;
const stamp=v=>v?new Intl.DateTimeFormat('es-PR',{timeZone:'America/Puerto_Rico',dateStyle:'short',timeStyle:'medium'}).format(new Date(v)):'—';
const format=n=>typeof n==='number'?n.toLocaleString('en-US',{maximumFractionDigits:['EURUSD'].includes($('asset').value)?5:3}):'—';
const active=()=>profile&&!document.hidden;
const state=(type,message)=>{$('connection').dataset.state=type;$('connection').textContent=message;};
for(const id of ['asset','adminAsset'])for(const asset of core.assets){const option=document.createElement('option');option.value=asset;option.textContent=asset;$(id).append(option);}
function theme(){
 let stored;try{stored=localStorage.getItem('olfx-charts-theme');}catch{}
 let dark=stored?stored==='dark':matchMedia('(prefers-color-scheme: dark)').matches;
 if(window.parent!==window){try{dark=window.parent.document.body.classList.contains('atlas-dark');}catch{}}
 if(document.body.classList.contains('dark')!==dark)document.body.classList.toggle('dark',dark);
 $('theme').textContent=dark?'Modo claro':'Modo oscuro';
 if(chart&&chartDark!==dark){chartDark=dark;const style=getComputedStyle(document.body);chart.applyOptions({layout:{background:{type:'solid',color:style.getPropertyValue('--panel').trim()},textColor:style.getPropertyValue('--muted').trim()},grid:{vertLines:{visible:false},horzLines:{color:style.getPropertyValue('--grid').trim()}}});}
}
$('theme').onclick=()=>{try{localStorage.setItem('olfx-charts-theme',document.body.classList.contains('dark')?'light':'dark');}catch{}theme();};theme();
function createChart(){
 if(chart)return;
 if(!window.LightweightCharts)throw Error('No se pudo cargar la librería de gráficas.');
 chart=window.LightweightCharts.createChart($('chart'),{autoSize:true,layout:{fontFamily:'system-ui',fontSize:13},rightPriceScale:{borderVisible:false,minimumWidth:75},timeScale:{timeVisible:true,secondsVisible:false,borderVisible:false},handleScroll:{horzTouchDrag:true,vertTouchDrag:false},handleScale:{pinch:true},localization:{timeFormatter:t=>stamp(t*1000)}});
 series=chart.addCandlestickSeries({upColor:'#10a37f',downColor:'#df4565',wickUpColor:'#10a37f',wickDownColor:'#df4565',borderVisible:false});
 chart.timeScale().subscribeVisibleLogicalRangeChange(scheduleHeat);chart.subscribeCrosshairMove(scheduleHeat);
 new ResizeObserver(scheduleHeat).observe($('chartWrap'));theme();
}
function scheduleHeat(){if(!drawFrame)drawFrame=requestAnimationFrame(()=>{drawFrame=0;drawHeat();});}
function drawHeat(){
 const canvas=$('heatmap'),box=$('chart'),rows=snapshot?.heatmap||[];
 if(!chart||!$('showHeatmap').checked||!rows.length||!liveBars.length){
  if(canvas.width){canvas.width=0;canvas.height=0;}return;
 }
 const ratio=devicePixelRatio||1,widthPx=Math.round(box.clientWidth*ratio),heightPx=Math.round(box.clientHeight*ratio);
 if(canvas.width!==widthPx||canvas.height!==heightPx){canvas.width=widthPx;canvas.height=heightPx;canvas.style.width=box.clientWidth+'px';canvas.style.height=box.clientHeight+'px';}
 const ctx=canvas.getContext('2d');ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,box.clientWidth,box.clientHeight);
 const maximum=Math.max(1,...rows.map(r=>Math.abs(r.net_gex))),width=box.clientWidth-chart.priceScale('right').width(),height=chart.paneSize().height;
 ctx.save();ctx.beginPath();ctx.rect(0,0,width,height);ctx.clip();
 for(const row of rows){const y=series.priceToCoordinate(row.price);if(y===null)continue;ctx.fillStyle=`rgba(${row.net_gex>=0?'16,163,127':'223,69,101'},${.05+.35*Math.abs(row.net_gex)/maximum})`;ctx.fillRect(0,y-4,width,8);}ctx.restore();
}
function renderLevels(){
 if(!series)return;for(const line of lines)series.removePriceLine(line);lines=[];$('levels').replaceChildren();
 for(const [index,level] of (snapshot?.levels||[]).entries()){
  const key=level.label+':'+level.price,row=document.createElement('label');row.className='level';
  const check=document.createElement('input');check.type='checkbox';check.checked=!disabled.has(key);check.setAttribute('aria-label','Mostrar '+level.label+' '+level.price);check.onchange=()=>{if(check.checked)disabled.delete(key);else disabled.add(key);renderLevels();};
  const swatch=document.createElement('i');swatch.className='swatch';swatch.style.backgroundColor=level.color;
  const label=document.createElement('span');label.textContent=level.label;const price=document.createElement('strong');price.textContent=format(level.price);
  row.append(check,swatch,label,price);$('levels').append(row);
  if(check.checked)lines.push(series.createPriceLine({price:level.price,color:level.color,lineWidth:/Flip/.test(level.label)?2:1,lineStyle:2,axisLabelVisible:true,title:innerWidth<650?'':level.label}));
 }
 $('dataTime').textContent=stamp(snapshot?.created_at);
 $('dataStatus').textContent=snapshot?`${snapshot.levels.length} niveles · ${snapshot.source} · Observados: ${stamp(snapshot.observed_at)}`:'No hay niveles guardados para este activo.';
 $('heatNote').textContent=snapshot?.heatmap?.length?`${snapshot.heatmap.length} strikes · exposición neta de esta actualización; no representa un historial temporal.`:'Sin exposición por strike. Los niveles por sí solos no permiten construir un heatmap GEX.';
 $('showHeatmap').disabled=!snapshot?.heatmap?.length;scheduleHeat();
}
function applySnapshot(row){if(!row||row.symbol!==$('asset').value)return;if(snapshot&&Number(row.id)<=Number(snapshot.id))return;snapshot=row;renderLevels();}
async function loadLatest(){
 const symbol=$('asset').value,version=++revision;
 const {data,error}=await client.from('olfx_market_snapshots').select('*').eq('symbol',symbol).order('id',{ascending:false}).limit(1);
 if(!profile||symbol!==$('asset').value||version!==revision)return;
 if(error){$('dataStatus').textContent='No se pudo cargar Market Data. Reintenta el acceso.';return;}
 if(data?.[0])applySnapshot(data[0]);else if(!snapshot)renderLevels();
}
async function loadSettings(){
 const {data,error}=await client.from('olfx_chart_settings').select('*').eq('id',true).maybeSingle();
 if(!profile)return;if(error){$('feedMessage').textContent='No se pudo consultar la conexión de precios.';return;}
 settings=data;$('wsUrl').value=data?.ws_url||'';$('feedProvider').value=data?.provider||'';$('rightsReference').value=data?.rights_reference||'';$('feedRights').checked=data?.distribution_verified===true;
 startFeed();
}
function resetPrice(){lastTick=lastReceived=0;lastBar=null;liveBars=[];pendingPing=null;if(series)series.setData([]);$('quote').textContent='—';$('priceTime').textContent='—';$('latency').textContent='—';$('emptyChart').hidden=false;scheduleHeat();}
function stopFeed(){closed=true;generation++;clearTimeout(reconnect);clearInterval(heartbeat);if(socket){socket.onclose=null;socket.close();socket=null;}pendingPing=null;state('disconnected','Desconectado');$('latency').textContent='—';}
function retryFeed(gen){if(closed||gen!==generation||!active())return;state('reconnecting','Reconectando');clearTimeout(reconnect);reconnect=setTimeout(()=>void connectFeed(),Math.min(30000,1000*2**Math.min(retries++,5))+Math.random()*500);}
function startFeed(){
 stopFeed();resetPrice();$('provider').textContent=settings?.provider||'Sin configurar';
 $('feedDetail').textContent='No hay precios simulados. La disponibilidad depende del proveedor conectado.';
 if(!active())return;
 const privatePreview=profile?.role==='admin'&&profile.status==='active'&&['wss://precios.olonsocietyacademy.com','wss://precios.olonsocietyacademy.com/'].includes(settings?.ws_url);
 if(!settings?.ws_url||(!settings?.distribution_verified&&!privatePreview)){$('feedMessage').textContent='Pendiente de conectar y verificar el proveedor de precios en administración.';return;}
 if(privatePreview&&!settings?.distribution_verified)$('feedMessage').textContent='Vista privada de administrador · esperando el servicio MT5 de la VPS.';
 closed=false;retries=0;void connectFeed();
}
async function connectFeed(){
 if(closed||!active())return;const gen=++generation;clearInterval(heartbeat);state('reconnecting','Reconectando');
 const {data}=await client.auth.getSession();if(gen!==generation||!active())return;
 if(!data.session){deny('Tu sesión expiró. Inicia sesión desde el portal.');return;}
 try{
  const url=new URL(settings.ws_url);if(url.protocol!=='wss:'||url.username||url.password||url.search||url.hash)throw Error();
  const ws=new WebSocket(url.href);socket=ws;
  ws.onopen=()=>{if(gen!==generation)return ws.close();ws.send(JSON.stringify({type:'auth',token:data.session.access_token,symbol:$('asset').value,timeframe:tf}));};
  ws.onmessage=event=>{
   if(gen!==generation||!active())return;
   try{
    const msg=JSON.parse(event.data);
    if(msg.type==='error'){$('feedMessage').textContent=String(msg.message||'El proveedor no tiene precios disponibles.');state('disconnected','Desconectado');return;}
    if(msg.type==='ready'){$('provider').textContent=String(msg.provider||settings.provider);$('feedDetail').textContent=`${msg.provider||settings.provider} · ${msg.broker_symbol||$('asset').value} · ${msg.price_basis==='bid'?'Velas Bid del bróker':'Última negociación'} · ${msg.private_only?'Vista privada de administrador · ':''}Sin retraso añadido`;return;}
    if(msg.type==='history'&&msg.symbol===$('asset').value&&msg.timeframe===tf){liveBars=core.bars(msg.bars);lastBar=liveBars.at(-1)||null;series.setData(liveBars);if(liveBars.length){$('emptyChart').hidden=true;chart.timeScale().fitContent();$('feedMessage').textContent='Historial del proveedor cargado; esperando cotización reciente.';}scheduleHeat();return;}
    if(msg.type==='bar'&&msg.symbol===$('asset').value&&msg.timeframe===tf&&core.candle(msg.bar)&&Number.isFinite(msg.tick_time)){
     if(msg.tick_time> Date.now()+5000||Date.now()-msg.tick_time>15000){state('disconnected','Sin precio reciente');$('feedDetail').textContent='El último precio del proveedor no es reciente. Mercado cerrado o feed sin actualizar.';return;}
     if(lastBar&&msg.bar.time<lastBar.time)return;
     if(lastBar?.time===msg.bar.time)liveBars[liveBars.length-1]=msg.bar;else liveBars.push(msg.bar);
     if(liveBars.length>2000)liveBars.shift();lastBar=msg.bar;lastTick=msg.tick_time;lastReceived=Date.now();series.update(msg.bar);$('emptyChart').hidden=true;$('quote').textContent=format(msg.bar.close);$('priceTime').textContent=stamp(lastTick);state('connected','Conectado');retries=0;scheduleHeat();return;
    }
    if(msg.type==='pong'&&pendingPing&&msg.id===pendingPing.id){$('latency').textContent=Math.round(performance.now()-pendingPing.sent)+' ms';pendingPing=null;}
   }catch{/* Ignore malformed provider messages. */}
  };
  ws.onclose=e=>{if(gen!==generation)return;if(e.code===4404){closed=true;state('disconnected','Activo no disponible');return;}if(e.code===4401||e.code===4403){deny('Tu sesión o permiso de Market Data ya no es válido.');return;}retryFeed(gen);};
  ws.onerror=()=>{if(gen===generation)ws.close();};
  const openedAt=Date.now();heartbeat=setInterval(()=>{
   if(gen!==generation)return;
   if((lastReceived&&Date.now()-lastReceived>15000)||(!lastReceived&&Date.now()-openedAt>15000)){state('disconnected','Sin precio reciente');$('feedDetail').textContent='Sin cotizaciones recientes. El mercado puede estar cerrado o el proveedor desconectado.';}
   if(pendingPing&&performance.now()-pendingPing.sent>12000){ws.close();return;}
   if(ws.readyState===WebSocket.CONNECTING&&Date.now()-openedAt>12000){ws.close();return;}
   if(ws.readyState===WebSocket.OPEN&&!pendingPing){const id=crypto.randomUUID();pendingPing={id,sent:performance.now()};ws.send(JSON.stringify({type:'ping',id}));}
  },5000);
 }catch{$('feedMessage').textContent='La dirección WSS no es válida.';state('disconnected','Desconectado');}
}
function cleanup(){stopFeed();if(channel){void client.removeChannel(channel);channel=null;}revision++;snapshot=null;settings=null;disabled.clear();resetPrice();if(series)renderLevels();$('history').replaceChildren();$('paste').value='';$('previewList').replaceChildren();}
function deny(message){if(window.parent!==window)window.parent.postMessage({type:'olfx:charts-fullscreen',active:false},location.origin);profile=null;cleanup();$('workspace').hidden=true;$('gate').hidden=false;$('admin').hidden=true;$('gateMessage').textContent=message;document.body.classList.remove('chartFullscreen');$('chartPanel').classList.remove('immersive');}
async function verify(){
 if(checking||document.hidden)return;checking=true;const version=authGeneration;
 try{
  if(!client)throw Error('No se pudo cargar la conexión. Comprueba internet.');
  const {data:user,error}=await client.auth.getUser();if(error||!user?.user)throw Error('Inicia sesión en el Portal del Trader para abrir OLFX Charts.');
  const [{data:p,error:pe},{data:maintenance,error:me}]=await Promise.all([client.from('profiles').select('id,role,status,market_data_enabled').eq('id',user.user.id).maybeSingle(),client.from('olon_portal_maintenance').select('enabled').eq('id',true).single()]);
  if(version!==authGeneration||document.hidden)return;
  if(pe||me)throw Error('No se pudo verificar tu acceso. Reintenta.');
  const admin=p?.role==='admin'&&p.status==='active';
  if(!p||!['active','approved'].includes(p.status)||(!admin&&!p.market_data_enabled))throw Error('Activa tu membresía de Market Data desde administración.');
  if(maintenance.enabled&&!((admin&&user.user.email?.toLowerCase()==='erickinventus@gmail.com')||(user.user.email?.toLowerCase()==='nolotraderfx@gmail.com'&&p.role==='student')))throw Error('El portal está en mantenimiento. Vuelve más tarde.');
  const first=!profile||profile.id!==p.id;if(first)cleanup();profile=p;$('gate').hidden=true;$('workspace').hidden=false;$('admin').hidden=!admin;createChart();
  if(first){
   if(location.hash==='#admin'&&admin)$('admin').scrollIntoView({block:'start'});
   let subscribedOnce=false;
   channel=client.channel('olfx-charts-'+crypto.randomUUID()).on('postgres_changes',{event:'INSERT',schema:'public',table:'olfx_market_snapshots'},payload=>{if(profile)applySnapshot(payload.new);}).on('postgres_changes',{event:'UPDATE',schema:'public',table:'olfx_chart_settings'},()=>{if(profile)void loadSettings();}).subscribe(status=>{
    if(!profile)return;$('syncStatus').textContent=status==='SUBSCRIBED'?'Sincronización de niveles conectada':'Reconectando sincronización de niveles…';
    if(status==='SUBSCRIBED'){if(subscribedOnce){void loadLatest();void loadSettings();}subscribedOnce=true;}
   });
   await Promise.all([loadLatest(),loadSettings()]);
  }
 }catch(e){if(version===authGeneration)deny(e.message);}finally{checking=false;}
}
$('asset').onchange=()=>{snapshot=null;disabled.clear();$('instrumentTitle').textContent=$('asset').value;series.applyOptions({priceFormat:{type:'price',precision:$('asset').value==='EURUSD'?5:$('asset').value==='USDJPY'?3:2,minMove:$('asset').value==='EURUSD'?.00001:$('asset').value==='USDJPY'?.001:.01}});renderLevels();$('history').replaceChildren();void loadLatest();startFeed();};
for(const button of document.querySelectorAll('[data-tf]'))button.onclick=()=>{tf=button.dataset.tf;for(const b of document.querySelectorAll('[data-tf]'))b.setAttribute('aria-pressed',String(b===button));startFeed();};
$('fit').onclick=()=>{chart?.timeScale().fitContent();chart?.priceScale('right').applyOptions({autoScale:true});};
$('showHeatmap').onchange=scheduleHeat;
$('toggleAll').onclick=()=>{const all=(snapshot?.levels||[]).every(l=>disabled.has(l.label+':'+l.price));for(const l of snapshot?.levels||[]){const key=l.label+':'+l.price;if(all)disabled.delete(key);else disabled.add(key);}$('toggleAll').textContent=all?'Ocultar todos':'Mostrar todos';renderLevels();};
function fullscreen(){const on=$('chartPanel').classList.toggle('immersive');$('exitFullscreen').hidden=!on;if(window.parent!==window)window.parent.postMessage({type:'olfx:charts-fullscreen',active:on},location.origin);document.body.classList.toggle('chartFullscreen',on);$('fullscreen').textContent=on?'Salir de pantalla completa':'Pantalla completa';}
$('fullscreen').onclick=fullscreen;$('exitFullscreen').onclick=fullscreen;document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('chartPanel').classList.contains('immersive'))fullscreen();});
$('loadHistory').onclick=async()=>{const symbol=$('asset').value;const {data,error}=await client.from('olfx_market_snapshots').select('id,symbol,created_at,observed_at,source').eq('symbol',symbol).order('id',{ascending:false}).limit(20);if(!profile||symbol!==$('asset').value)return;$('history').replaceChildren();if(error){$('history').textContent='No se pudo consultar el historial.';return;}for(const row of data){const item=document.createElement('div');item.className='historyRow';item.textContent=`#${row.id} · ${row.symbol} · Guardada ${stamp(row.created_at)} · Observada ${stamp(row.observed_at)} · ${row.source}`;$('history').append(item);}if(!data.length)$('history').textContent='Sin actualizaciones guardadas.';};
function preview(){const data=core.parse($('paste').value,$('adminAsset').value);$('previewList').replaceChildren();for(const level of data.levels){const row=document.createElement('div');row.textContent=level.label+' · '+level.price;$('previewList').append(row);}return data;}
$('preview').onclick=()=>{try{const data=preview();$('adminMessage').textContent=`${data.levels.length} niveles válidos. ${data.heatmap.length} strikes con exposición.`;}catch(e){$('adminMessage').textContent=e.message;}};
$('dataForm').onsubmit=async e=>{e.preventDefault();if(profile?.role!=='admin')return;$('publish').disabled=true;try{const data=preview(),observed=new Date($('observed').value);if(!Number.isFinite(observed.getTime())||observed.getTime()>Date.now()+300000)throw Error('Revisa la fecha de observación.');const {data:row,error}=await client.from('olfx_market_snapshots').insert({symbol:$('adminAsset').value,source:$('source').value.trim(),observed_at:observed.toISOString(),levels:data.levels,heatmap:data.heatmap,distribution_confirmed:$('dataRights').checked}).select().single();if(error)throw Error('No se pudo guardar. Comprueba permisos, fecha y formato.');applySnapshot(row);$('adminMessage').textContent='Actualización #'+row.id+' guardada y enviada a las gráficas conectadas.';}catch(e){$('adminMessage').textContent=e.message;}finally{$('publish').disabled=false;}};
$('feedForm').onsubmit=async e=>{e.preventDefault();try{const raw=$('wsUrl').value.trim();if(raw){const url=new URL(raw);if(url.protocol!=='wss:'||url.search||url.hash||url.username||url.password)throw Error('Usa una dirección wss:// sin claves ni parámetros.');}if($('feedRights').checked&&(!$('rightsReference').value.trim()||!raw||!$('feedProvider').value.trim()))throw Error('Incluye WSS, proveedor y referencia de distribución.');const {error}=await client.from('olfx_chart_settings').update({ws_url:raw||null,provider:$('feedProvider').value.trim(),rights_reference:$('rightsReference').value.trim(),distribution_verified:$('feedRights').checked}).eq('id',true);if(error)throw Error('No se pudo guardar la conexión.');$('feedSaveMessage').textContent='Conexión guardada.';await loadSettings();}catch(e){$('feedSaveMessage').textContent=e.message;}};
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&document.body.classList.contains('chartFullscreen'))fullscreen();});
$('retry').onclick=()=>void verify();
client?.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'||(profile&&session?.user?.id!==profile.id)){authGeneration++;deny('Tu sesión cambió. Vuelve a iniciar sesión.');}if(event==='TOKEN_REFRESHED'&&profile)startFeed();});
document.addEventListener('visibilitychange',()=>{if(document.hidden){stopFeed();if(channel){void client.removeChannel(channel);channel=null;}profile=null;}else void verify();});
window.addEventListener('pagehide',()=>{authGeneration++;profile=null;cleanup();});window.addEventListener('pageshow',()=>void verify());
setInterval(()=>{if(!document.hidden)void verify();},30000);
if(window.parent!==window){
 // Measure content, never the iframe viewport: avoid parent/child resize feedback.
 let sizeFrame=0,lastHeight=0;
 const notifySize=()=>{
  if(sizeFrame)return;
  sizeFrame=requestAnimationFrame(()=>{
   sizeFrame=0;
   if(document.hidden||document.body.classList.contains('chartFullscreen')||$('workspace').hidden)return;
   const height=Math.ceil(document.querySelector('main').getBoundingClientRect().height);
   if(height>0&&Math.abs(height-lastHeight)>2){lastHeight=height;window.parent.postMessage({type:'olfx:charts-size',height},location.origin);}
  });
 };
 const sizeObserver=new ResizeObserver(notifySize);sizeObserver.observe(document.querySelector('main'));
 new MutationObserver(notifySize).observe(document.body,{attributes:true,attributeFilter:['class']});
 window.addEventListener('pagehide',()=>{sizeObserver.disconnect();cancelAnimationFrame(sizeFrame);},{once:true});
 try{new MutationObserver(theme).observe(window.parent.document.body,{attributes:true,attributeFilter:['class']});}catch{}
}
void verify();
})();
