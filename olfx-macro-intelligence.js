/* Shared public macro research; credentials and upstream requests stay on Supabase. */
(() => {
  'use strict';
  const page=document.getElementById('macroIntelligencePage'),portal=document.getElementById('portal'),host=document.getElementById('olfxMacroHost');
  if(!page||!portal||!host)return;
  const root=host.attachShadow({mode:'open'});
  const definitions={
    cpi:{name:'Inflación CPI',unit:'%',digits:2,sub:'Variación interanual · sin ajuste estacional',frequency:'Mensual',change:'p.p. vs. mes anterior',source:'https://www.bls.gov/cpi/'},
    core:{name:'Inflación núcleo',unit:'%',digits:2,sub:'Sin alimentos ni energía · interanual',frequency:'Mensual',change:'p.p. vs. mes anterior',source:'https://www.bls.gov/cpi/'},
    unemployment:{name:'Desempleo',unit:'%',digits:1,sub:'Tasa U-3 · ajuste estacional',frequency:'Mensual',change:'p.p. vs. mes anterior',source:'https://www.bls.gov/cps/'},
    payrolls:{name:'Nóminas no agrícolas',unit:' mil',digits:0,sub:'Cambio mensual de empleo · ajuste estacional',frequency:'Mensual',change:'mil vs. cambio del mes previo',source:'https://www.bls.gov/ces/'},
    fed:{name:'Tasa de la Fed',unit:'%',digits:2,sub:'Límite superior del rango objetivo',frequency:'Diaria',change:'p.p. vs. observación anterior',source:'https://fred.stlouisfed.org/series/DFEDTARU'},
    treasury:{name:'Treasury 10 años',unit:'%',digits:2,sub:'Rendimiento nominal · cierre publicado',frequency:'Diaria',change:'p.p. vs. observación anterior',source:'https://fred.stlouisfed.org/series/DGS10'},
    real:{name:'Rendimiento real',unit:'%',digits:2,sub:'TIPS a 10 años · cierre publicado',frequency:'Diaria',change:'p.p. vs. observación anterior',source:'https://fred.stlouisfed.org/series/DFII10'},
    curve:{name:'Curva 10Y − 2Y',unit:' p.p.',digits:2,sub:'Diferencial de rendimientos del Tesoro',frequency:'Diaria',change:'p.p. vs. observación anterior',source:'https://fred.stlouisfed.org/series/T10Y2Y'}
  };
  let payload=null,busy=false,selected='cpi',months=12,request=0,controller=null,nextRetry=0;
  const visible=()=>!page.classList.contains('hidden')&&!portal.classList.contains('hidden');
  const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const number=(n,d=2)=>n===null||n===undefined||!Number.isFinite(n)?'—':new Intl.NumberFormat('es-PR',{minimumFractionDigits:d,maximumFractionDigits:d}).format(n);
  const date=(s,monthly=false)=>s?new Intl.DateTimeFormat('es-PR',{timeZone:'America/Puerto_Rico',year:'numeric',month:'short',...(monthly?{}:{day:'numeric'})}).format(new Date(s.slice(0,10)+'T12:00:00Z')):'Sin dato';
  const timestamp=s=>s?new Intl.DateTimeFormat('es-PR',{timeZone:'America/Puerto_Rico',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(s))+' PR':'Pendiente';
  const value=(m,def)=>number(m?.value,def.digits)+(m?.value===null||m?.value===undefined?'':def.unit);
  function shell(){
    root.innerHTML=`<link rel="stylesheet" href="./olfx-macro-intelligence.css?v=20261130-macro-1"><div class="macro">
      <header class="masthead"><div class="wordmark"><img src="./assets/favicon.png" alt="OLFX" width="30" height="30"><span>OLFX <i>/</i> ECONOMIC RESEARCH</span></div><span class="edition">ESTADOS UNIDOS · USD</span></header>
      <div class="heading"><div><p class="eyebrow">LA ECONOMÍA, EN PERSPECTIVA</p><h1>Macro <em>Intelligence</em><span>.</span></h1><p class="intro">Del dato económico al contexto de tu mercado.</p></div><button class="refresh" type="button" data-refresh><span aria-hidden="true">↻</span> Actualizar</button></div>
      <div id="macroNotice" class="notice" role="status" aria-live="polite" hidden></div>
      <div id="macroContent" aria-busy="true"><div class="loading"><span class="loadLine"></span><p>Consultando los indicadores oficiales…</p><small>Inflación · empleo · política monetaria</small></div></div>
      <footer class="foot"><span>BLS · FRED / Federal Reserve Bank of St. Louis</span><span>Datos sujetos a revisión. Uso informativo; no es asesoría financiera.</span></footer>
    </div>`;
  }
  function setNotice(message){const el=root.getElementById('macroNotice');el.textContent=message;el.hidden=!message;}
  function cards(){return Object.entries(definitions).map(([id,d],index)=>{
    const m=payload.metrics.find(m=>m.id===id),delta=m?.delta;
    const change=delta==null?'Sin comparación':`${delta>0?'+':''}${number(delta,id==='payrolls'?0:2)} ${d.change}`;
    return `<button type="button" class="metric ${selected===id?'selected':''}" data-metric="${id}" aria-pressed="${selected===id}"><div class="metricTop"><span>${String(index+1).padStart(2,'0')} / ${escape(d.name)}</span><span class="tag">${d.frequency}</span></div><strong>${value(m,d)}</strong><p class="delta">${escape(change)}</p><p class="metricSub">${escape(d.sub)}</p><div class="metricBottom"><time>${date(m?.date,m?.frequency==='monthly')}</time><span>${m?.value==null?'Sin dato':m?.retained?'Último dato guardado':m?.stale?'Dato atrasado':m?.preliminary?'Preliminar':m.source}</span></div></button>`;
  }).join('');}
  function marketCards(){
    const dir=payload.outlook.direction,ready=payload.outlook.coverage===3;
    return [
      ['XAUUSD','Oro',ready&&dir<0?'Contexto favorable':ready&&dir>0?'Presión potencial':'Contexto mixto','Un menor rendimiento real puede favorecer al oro; uno mayor puede elevar su costo de oportunidad.'],
      ['USD','Dólar',ready&&dir>0?'Soporte potencial':ready&&dir<0?'Presión potencial':'Contexto mixto','Una mayor presión de tasas puede apoyar al dólar. También importa la política de otros bancos centrales.'],
      ['NAS100','Nasdaq',ready&&dir<0?'Menor presión de tasas':ready&&dir>0?'Presión de descuento':'Contexto mixto','Tasas más altas pueden pesar sobre las valoraciones. Crecimiento y resultados también influyen.'],
      ['EURUSD','Euro / dólar',ready&&dir>0?'Presión por el USD':ready&&dir<0?'Menor presión del USD':'Contexto mixto','Lectura desde Estados Unidos. Se necesita el contexto del BCE y de la eurozona para completarla.']
    ].map(([symbol,name,state,text])=>`<article class="market"><div><span>${symbol}</span><small>${name}</small></div><h3>${state}</h3><p>${text}</p></article>`).join('');
  }
  function render(){
    if(!payload)return;
    const out=payload.outlook;
    root.getElementById('macroContent').setAttribute('aria-busy','false');
    root.getElementById('macroContent').innerHTML=`<div class="sync"><span><i class="dot ${payload.errors.length?'warning':''}"></i> ${payload.errors.length?'Cobertura parcial':'Fuentes conectadas'} <b>·</b> Consulta ${timestamp(payload.checkedAt)}</span><span>Próxima consulta <strong id="macroCountdown">—</strong></span></div>
      <section class="brief" aria-label="Lectura macro"><div class="briefMain"><p class="eyebrow">LECTURA DEL ENTORNO</p><h2>${escape(out.title)}</h2><p>${escape(out.description)}</p><span class="coverage">${out.coverage}/3 pilares con datos recientes</span></div><div class="drivers">${out.drivers.map((d,i)=>`<div class="driver"><span class="driverNumber">0${i+1}</span><div><strong>${escape(d.label)}</strong><p>${escape(d.text)}</p></div><span class="direction" aria-label="${d.state===null?'Sin dato':d.state>0?'Al alza':d.state<0?'A la baja':'Mixto'}">${d.state===null?'—':d.state>0?'↗':d.state<0?'↘':'↔'}</span></div>`).join('')}</div></section>
      <div class="sectionTitle"><h2>El pulso de la economía</h2><span>Selecciona un indicador para explorar su historia</span></div><div class="metrics">${cards()}</div>
      <section class="history" aria-label="Histórico del indicador"><div class="historyHeading"><div><p class="eyebrow">EVOLUCIÓN HISTÓRICA</p><h2 id="macroChartTitle"></h2></div><label>Período <select id="macroPeriod"><option value="6">6 meses</option><option value="12">12 meses</option><option value="24">24 meses</option></select></label></div><div id="macroChart"></div><div id="macroChartMeta" class="chartMeta"></div><details class="observations"><summary>Ver observaciones y fuente</summary><div id="macroTable"></div></details></section>
      <div class="sectionTitle"><h2>Contexto para tus mercados</h2><span>Relaciones orientativas · sin señal de entrada</span></div><div class="markets">${marketCards()}</div>
      <details class="method"><summary>Cómo se construye esta lectura <span>Metodología OLFX</span></summary><p>Combinamos tres pilares con reglas descriptivas, sin modelo predictivo: inflación, rendimiento real y empleo. Solo se presenta una dirección conjunta cuando los tres pilares tienen cobertura reciente y al menos dos apuntan en la misma dirección sin una señal opuesta.</p><p>Inflación: CPI y núcleo deben subir o bajar más de 0.05 puntos porcentuales en su tasa interanual. Rendimiento real: cambio superior a ±0.015 p.p. frente a la observación previa. Empleo: desempleo baja más de 0.05 p.p. con nóminas superiores a 200 mil, o sube más de 0.05 p.p. con nóminas inferiores a 100 mil. Los umbrales son reglas de lectura, no probabilidades.</p><p>El CPI interanual se calcula con índices sin ajuste estacional frente al mismo mes del año anterior. Las nóminas muestran el cambio mensual de la serie ajustada estacionalmente, en miles. La tasa de la Fed corresponde al límite superior del rango objetivo. El período de observación no es la fecha de publicación. Se excluyen valores faltantes y promedios anuales; un dato diario de más de 8 días o mensual de más de 65 días se marca atrasado y se excluye de la lectura conjunta.</p><p>Consulta compartida bajo demanda cada 30 minutos, o reintento en 5 minutos si una fuente falla. El contador es de consulta, no de publicación ni de datos en tiempo real. El panel se actualiza mientras está abierto. No compara con consenso de analistas ni calcula soportes, resistencias o GEX.</p></details>`;
    root.getElementById('macroPeriod').value=String(months);
    setNotice(payload.errors.join(' '));
    renderChart();tick();
  }
  function renderChart(){
    const m=payload?.metrics.find(m=>m.id===selected),def=definitions[selected];
    if(!m)return;
    const cutoff=new Date();cutoff.setUTCMonth(cutoff.getUTCMonth()-months);
    const points=(m.history||[]).filter(p=>Date.parse(p.date+'T12:00:00Z')>=cutoff.getTime());
    root.getElementById('macroChartTitle').textContent=def.name;
    root.getElementById('macroChartMeta').textContent=`${def.sub} · ${points.length} observaciones · ${m.source} / ${m.sourceId}`;
    const chart=root.getElementById('macroChart');
    if(!points.length){chart.innerHTML='<p class="empty">No hay observaciones disponibles para este período.</p>';}
    else {
      const values=points.map(p=>p.value),min=Math.min(...values),max=Math.max(...values),range=max-min||1;
      const t0=Date.parse(points[0].date),span=Date.parse(points.at(-1).date)-t0||1;
      const coordinates=points.map(p=>[60+(Date.parse(p.date)-t0)/span*840,190-(p.value-min)/range*140]);
      const path=coordinates.map(([x,y],i)=>`${i?'L':'M'} ${x.toFixed(2)} ${y.toFixed(2)}`).join(' ');
      chart.innerHTML=`<svg viewBox="0 0 960 245" role="img" aria-label="${escape(def.name)}: ${points.length} observaciones entre ${date(points[0].date)} y ${date(points.at(-1).date)}. Último valor ${escape(value(m,def))}."><defs><linearGradient id="macroArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="currentColor" stop-opacity=".2"/><stop offset="100%" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>${[min,(min+max)/2,max].map((v,i)=>`<line x1="60" y1="${190-i*70}" x2="900" y2="${190-i*70}" class="grid"/><text x="48" y="${194-i*70}" text-anchor="end">${number(v,def.digits)}</text>`).join('')}<path d="${path} L ${coordinates.at(-1)[0]} 205 L 60 205 Z" fill="url(#macroArea)"/><path d="${path}" fill="none" stroke="currentColor" stroke-width="2.5" vector-effect="non-scaling-stroke"/><circle cx="${coordinates.at(-1)[0]}" cy="${coordinates.at(-1)[1]}" r="4" fill="currentColor"/><text x="60" y="233">${date(points[0].date,true)}</text><text x="900" y="233" text-anchor="end">${date(points.at(-1).date,true)}</text></svg>`;
    }
    root.getElementById('macroTable').innerHTML=`<a href="${def.source}" target="_blank" rel="noopener noreferrer">Consultar fuente oficial ↗</a><table><thead><tr><th>Período / observación</th><th>${escape(def.name)} (${escape(def.unit.trim())})</th></tr></thead><tbody>${[...points].reverse().map(p=>`<tr><td>${date(p.date,m.frequency==='monthly')}</td><td>${number(p.value,def.digits)}</td></tr>`).join('')||'<tr><td colspan="2">Sin observaciones</td></tr>'}</tbody></table>`;
  }
  function tick(){
    if(!visible())return;
    const next=payload?.nextCheckAt?Date.parse(payload.nextCheckAt):0,remaining=Math.max(0,next-Date.now());
    const el=root.getElementById('macroCountdown');if(el)el.textContent=`${String(Math.floor(remaining/60000)).padStart(2,'0')}:${String(Math.floor(remaining/1000)%60).padStart(2,'0')}`;
    if(!busy && Date.now()>=nextRetry && (!payload||remaining<=0))void load();
  }
  async function load(){
    if(busy||!visible())return;
    busy=true;const generation=++request;
    const button=root.querySelector('[data-refresh]');button.disabled=true;
    try{
      const {data,error}=await supabaseClient.auth.getSession();
      if(error||!data?.session?.access_token)throw new Error('Inicia sesión para consultar Macro Intelligence.');
      controller=new AbortController();const timeout=setTimeout(()=>controller?.abort(),45000);
      let response;
      try{response=await fetch(`${SUPABASE_URL}/functions/v1/olfx-macro-intelligence`,{method:'POST',headers:{apikey:SUPABASE_KEY,Authorization:`Bearer ${data.session.access_token}`,'Content-Type':'application/json'},body:'{}',signal:controller.signal});}finally{clearTimeout(timeout);}
      const result=await response.json();
      if(!response.ok)throw new Error(result.message||'No se pudo consultar la información. Reintenta en un minuto.');
      if(generation!==request||!visible())return;
      if(!Array.isArray(result.metrics)||!result.outlook||!Array.isArray(result.errors))throw new Error('La respuesta está incompleta. Vuelve a intentarlo.');
      payload=result;nextRetry=Date.now()+15000;render();
    }catch(error){
      if(generation!==request||!visible())return;
      nextRetry=Date.now()+60000;
      setNotice(error.name==='AbortError'?'La consulta tardó demasiado. Reintentaremos en un minuto.':error.message||'No se pudo cargar la información.');
      if(!payload)root.getElementById('macroContent').innerHTML='<div class="empty"><h2>Lectura no disponible</h2><p>Usa Actualizar para volver a consultar las fuentes.</p></div>';
      root.getElementById('macroContent').setAttribute('aria-busy','false');
    }finally{if(generation===request){busy=false;button.disabled=false;}}
  }
  function reset(){request++;controller?.abort();controller=null;busy=false;payload=null;nextRetry=0;shell();}
  shell();
  root.addEventListener('click',e=>{
    const metric=e.target.closest('[data-metric]');
    if(metric&&payload){selected=metric.dataset.metric;root.querySelectorAll('[data-metric]').forEach(b=>{b.classList.toggle('selected',b===metric);b.setAttribute('aria-pressed',String(b===metric));});renderChart();}
    if(e.target.closest('[data-refresh]'))void load();
  });
  root.addEventListener('change',e=>{if(e.target.id==='macroPeriod'){months=Number(e.target.value);renderChart();}});
  window.addEventListener('olon:pagechange',e=>{if(e.detail?.id===page.id){if(payload)tick();else void load();}});
  new MutationObserver(()=>{if(visible())tick();else{request++;controller?.abort();busy=false;const b=root.querySelector('[data-refresh]');if(b)b.disabled=false;}}).observe(portal,{attributes:true,attributeFilter:['class']});
  if(typeof supabaseClient!=='undefined')supabaseClient.auth.onAuthStateChange((event)=>{if(event==='SIGNED_OUT'||event==='SIGNED_IN'){reset();if(visible())queueMicrotask(()=>void load());}});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&visible())tick();});
  setInterval(tick,1000);
  if(visible())void load();
})();
