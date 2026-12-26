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
  let activeTab="panorama",asset="XAUUSD",eventFilter="upcoming",compareA="cpi",compareB="fed",heroSeries="real",heroCursor=0;
  const visible=()=>!document.hidden&&!page.classList.contains('hidden')&&!portal.classList.contains('hidden');
  const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const number=(n,d=2)=>n===null||n===undefined||!Number.isFinite(n)?'—':new Intl.NumberFormat('es-PR',{minimumFractionDigits:d,maximumFractionDigits:d}).format(n);
  const date=(s,monthly=false)=>s?new Intl.DateTimeFormat('es-PR',{timeZone:'America/Puerto_Rico',year:'numeric',month:'short',...(monthly?{}:{day:'numeric'})}).format(new Date(s.slice(0,10)+'T12:00:00Z')):'Sin dato';
  const timestamp=s=>s?new Intl.DateTimeFormat('es-PR',{timeZone:'America/Puerto_Rico',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(s))+' PR':'Pendiente';
  const value=(m,def)=>number(m?.value,def.digits)+(m?.value===null||m?.value===undefined?'':def.unit);
  function shell(){
    root.innerHTML=`<link rel="stylesheet" href="./olfx-macro-intelligence.css?v=20261210-quant-black-v1"><style>.eventBias{margin:12px 0 4px;padding:12px;border:1px solid currentColor;border-color:rgba(128,128,128,.25);border-radius:10px;display:grid;gap:8px;min-width:0}.eventBias>strong,.eventBiasScenario>strong{font-size:10px;letter-spacing:.07em;text-transform:uppercase}.eventBiasRow{display:flex;flex-wrap:wrap;gap:6px}.eventBiasChip{display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:650;padding:5px 8px;border-radius:6px;border:1px solid currentColor;white-space:normal}.eventBiasChip.bull{color:#16835b;background:rgba(22,131,91,.09)}.eventBiasChip.bear{color:#d05252;background:rgba(208,82,82,.09)}.eventBiasChip.neutral{color:inherit;opacity:.82}.eventBias small{font-size:11px;line-height:1.5;white-space:normal}.eventBiasScenario{display:grid;gap:6px;padding-top:8px;border-top:1px solid rgba(128,128,128,.25)}@media(max-width:600px){.eventBiasChip{font-size:10px;padding:4px 6px}.eventBias{padding:9px}}.eventResearch{margin:12px 0;display:grid;gap:9px;padding:14px;border:1px solid rgba(128,128,128,.26);border-radius:10px;min-width:0}.eventResearch>strong{font-size:11px;letter-spacing:.06em}.eventResearch small,.eventResearch p{font-size:12px;line-height:1.5;margin:0;white-space:normal}.eventResearchScroll{overflow-x:auto;max-width:100%}.eventResearch table{width:100%;border-collapse:collapse;font-size:12px;text-align:left;min-width:360px}.eventResearch th,.eventResearch td{padding:8px 6px;border-bottom:1px solid rgba(128,128,128,.2);white-space:normal;font-variant-numeric:tabular-nums}.eventResearch thead th{font-size:10px;text-transform:uppercase;opacity:.8}.eventResearchSources{display:flex;flex-wrap:wrap;gap:10px;font-size:11px}.plainForecast{display:grid;gap:10px;margin:12px 0;padding:14px;border:1px solid rgba(128,128,128,.28);border-radius:12px;min-width:0}.plainForecastHead{display:flex;flex-wrap:wrap;justify-content:space-between;gap:5px}.plainForecastHead strong{font-size:11px;letter-spacing:.08em}.plainForecast small{font-size:11px;line-height:1.5;opacity:.85}.plainForecastGrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:8px}.plainForecastTile{border:1px solid rgba(128,128,128,.24);border-radius:8px;padding:10px;display:grid;gap:5px}.plainForecastTile span{font-size:11px;opacity:.85}.plainForecastTile strong{font-size:15px;line-height:1.3}.plainForecast p{font-size:13px;line-height:1.5;margin:0;white-space:normal}.eventResearchDetails{margin:8px 0}.eventResearchDetails summary{cursor:pointer;font-weight:650}.forecastAccuracy .plainForecastTile strong{font-variant-numeric:tabular-nums}.forecastAccuracy table{width:100%;border-collapse:collapse;font-size:12px;text-align:left}.forecastAccuracy th,.forecastAccuracy td{padding:8px;border-bottom:1px solid rgba(128,128,128,.2)}.forecastAccuracy .eventResearchDetails .plainForecastGrid{margin:10px 0}.historicalAccuracy table{width:100%;border-collapse:collapse;font-size:12px;text-align:left;min-width:320px}.historicalAccuracy th,.historicalAccuracy td{padding:8px 5px;border-bottom:1px solid rgba(128,128,128,.24)}.eventBaseline{display:grid;gap:7px;border-top:1px solid rgba(128,128,128,.25);padding-top:10px}.eventBaseline>strong{font-size:12px}.baselineBar{display:grid;grid-template-columns:40px minmax(40px,1fr) 56px;gap:8px;align-items:center;font-size:12px}.baselineBar b{text-align:right}.baselineTrack{height:7px;border-radius:8px;background:rgba(128,128,128,.2);overflow:hidden}.baselineTrack i{display:block;height:100%;background:#748eab;border-radius:8px}</style><div class="macro atelier">
      <header class="masthead"><div class="wordmark"><img src="./assets/logo.webp" alt="OLON Society Academy" width="56" height="56"><span class="quantBrandName">OLFX</span><span class="quantDivider" aria-hidden="true"></span><span class="quantProduct">Intelligence</span><span class="quantBadge">QUANT TERMINAL</span></div><span class="edition">RESEARCH DIVISION / US MACRO</span></header><div id="macroQuantNav"></div>
      <div class="heading"><div><p class="eyebrow">PERSPECTIVA PARA DECIDIR MEJOR</p><h1>Macro Intelligence</h1><p class="intro">Análisis macroeconómico · Contexto · Escenarios</p></div><button class="refresh" type="button" aria-label="Consultar fuentes" data-refresh><span aria-hidden="true">↻</span><span class="refreshCaption">Consultar fuentes</span></button></div>
      <div id="macroNotice" class="notice" role="status" aria-live="polite" hidden></div>
      <div id="macroContent" aria-busy="true"><div class="loading"><span class="loadLine"></span><p>Consultando los indicadores oficiales…</p><small>Inflación · empleo · política monetaria</small></div></div>
      <footer class="foot"><span>BLS · FRED / Federal Reserve Bank of St. Louis</span><span>Datos sujetos a revisión. Uso informativo; no es asesoría financiera.</span></footer>
    </div>`;
  }
  function setNotice(message){const el=root.getElementById('macroNotice');el.textContent=message;el.hidden=!message;}
  function sparkline(history){
    const points=history.filter(p=>Number.isFinite(p.value)).slice(-24);if(points.length<2)return '<div class="sparkline sparkEmpty" aria-hidden="true"></div>';
    const min=Math.min(...points.map(p=>p.value)),max=Math.max(...points.map(p=>p.value)),range=max-min||1;
    const path=points.map((p,i)=>`${i?'L':'M'} ${i/(points.length-1)*180} ${46-(p.value-min)/range*40}`).join(' ');
    return `<svg class="sparkline" viewBox="0 0 180 52" preserveAspectRatio="none" aria-hidden="true"><path d="${path}" fill="none" stroke="currentColor" stroke-width="1.4" vector-effect="non-scaling-stroke"/></svg>`;
  }
  function cards(){return Object.entries(definitions).map(([id,d],index)=>{
    const m=payload.metrics.find(m=>m.id===id),delta=m?.delta;
    const change=delta==null?'Sin comparación':`${delta>0?'+':''}${number(delta,id==='payrolls'?0:2)} ${d.change}`;
    return `<button type="button" class="metric ${selected===id?'selected':''}" data-metric="${id}" aria-pressed="${selected===id}"><div class="metricTop"><span>${escape(d.name)}</span><span class="tag">${d.frequency}</span></div><strong>${value(m,d)}</strong>${sparkline(m?.history||[])}<p class="delta">${escape(change)}</p><p class="metricSub">${escape(d.sub)}</p>${m?.comparisonGap?`<p class="metricGap">Interanual de ${date(m.latestDate,true)} no disponible.${m.monthly?.value!=null?` Mensual sin ajuste: ${number(m.monthly.value)}%.`:""}</p>`:""}<div class="metricBottom"><time>${date(m?.date,m?.frequency==='monthly')}</time><span>${m?.value==null?'Sin dato':m?.retained?'Último dato guardado':m?.comparisonGap?'Último interanual válido':m?.stale?'Dato atrasado':m?.preliminary?'Preliminar':m.source}</span></div></button>`;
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
      <section class="brief" aria-label="Lectura macro"><div class="briefMain"><p class="eyebrow">LECTURA DEL ENTORNO</p><h2>${escape(out.title)}</h2><p>${escape(out.description)}</p><span class="coverage">${out.coverage}/3 pilares con datos utilizables</span>${out.inflationNote?`<p class="basisNote">${escape(out.inflationNote)}</p>`:""}</div><div class="drivers">${out.drivers.map((d,i)=>`<div class="driver"><span class="driverNumber">0${i+1}</span><div><strong>${escape(d.label)}</strong><p>${escape(d.text)}</p></div><span class="direction" aria-label="${d.state===null?'Sin dato':d.state>0?'Al alza':d.state<0?'A la baja':'Mixto'}">${d.state===null?'—':d.state>0?'↗':d.state<0?'↘':'↔'}</span></div>`).join('')}</div></section>
      <div class="sectionTitle"><h2>El pulso de la economía</h2><span>Selecciona un indicador para explorar su historia</span></div><div class="metrics">${cards()}</div>
      <section class="history" aria-label="Histórico del indicador"><div class="historyHeading"><div><p class="eyebrow">EVOLUCIÓN HISTÓRICA</p><h2 id="macroChartTitle"></h2></div><label>Período <select id="macroPeriod"><option value="6">6 meses</option><option value="12">12 meses</option><option value="24">24 meses</option></select></label></div><div id="macroChart"></div><div id="macroChartMeta" class="chartMeta"></div><details class="observations"><summary>Ver observaciones y fuente</summary><div id="macroTable"></div></details></section>
      <div class="sectionTitle"><h2>Contexto para tus mercados</h2><span>Relaciones orientativas · sin señal de entrada</span></div><div class="markets">${marketCards()}</div>
      <details class="method"><summary>Cómo se construye esta lectura <span>Metodología OLFX</span></summary><p>Combinamos tres pilares con reglas descriptivas, sin modelo predictivo: inflación, rendimiento real y empleo. Solo se presenta una dirección conjunta cuando los tres pilares tienen datos utilizables y recientes y al menos dos apuntan en la misma dirección sin una señal opuesta.</p><p>Inflación: CPI y núcleo deben subir o bajar más de 0.05 puntos porcentuales en su tasa interanual. Rendimiento real: cambio superior a ±0.015 p.p. frente a la observación previa. Empleo: desempleo baja más de 0.05 p.p. con nóminas superiores a 200 mil, o sube más de 0.05 p.p. con nóminas inferiores a 100 mil. Los umbrales son reglas de lectura, no probabilidades.</p><p>Si falta la comparación anual más reciente, el pilar inflación puede usar el cambio de la variación mensual sin ajuste estacional, con umbral de ±0.05 p.p. y períodos consecutivos para CPI y núcleo. Se identifica la base mensual en pantalla; no equivale al dato mensual ajustado por estacionalidad ni sustituye el histórico interanual. El CPI interanual se calcula con índices sin ajuste estacional frente al mismo mes del año anterior. Las nóminas muestran el cambio mensual de la serie ajustada estacionalmente, en miles. La tasa de la Fed corresponde al límite superior del rango objetivo. El período de observación no es la fecha de publicación. Se excluyen valores faltantes y promedios anuales; un dato diario de más de 8 días o mensual de más de 65 días se marca atrasado y se excluye de la lectura conjunta.</p><p>Consulta compartida bajo demanda cada 30 minutos, o reintento en 5 minutos si una fuente falla. El contador es de consulta, no de publicación ni de datos en tiempo real. El panel se actualiza mientras está abierto. No compara con consenso de analistas ni calcula soportes, resistencias o GEX.</p></details>`;
    root.getElementById('macroPeriod').value=String(months);
    setNotice(payload.errors.join(' '));
    buildTerminal();renderChart();renderComparison();applyTab();tick();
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
    root.getElementById('macroTable').innerHTML=`<a href="${def.source}" target="_blank" rel="noopener noreferrer">Consultar fuente oficial</a><table><thead><tr><th>Período / observación</th><th>${escape(def.name)} (${escape(def.unit.trim())})</th></tr></thead><tbody>${[...points].reverse().map(p=>`<tr><td>${date(p.date,m.frequency==='monthly')}</td><td>${number(p.value,def.digits)}</td></tr>`).join('')||'<tr><td colspan="2">Sin observaciones</td></tr>'}</tbody></table>`;
  }

  const assetInfo={XAUUSD:{name:'Oro',headline:'Inflación, dólar y costo de oportunidad.',positive:'Rendimientos reales descendentes, menor presión monetaria y demanda de refugio pueden favorecer al oro.',negative:'Rendimientos reales ascendentes y un dólar fortalecido pueden ejercer presión.',watch:'Confirma el movimiento de rendimientos y la reacción de XAUUSD; una sorpresa inflacionaria puede provocar respuestas opuestas.'},USD:{name:'Dólar estadounidense',headline:'La expectativa de tasas marca el diferencial.',positive:'Inflación persistente y empleo firme pueden sostener expectativas de tasas elevadas.',negative:'Moderación de inflación y enfriamiento del empleo pueden reducir el soporte de tasas.',watch:'Compara también las políticas de otros bancos centrales y los flujos de refugio.'},NAS100:{name:'Nasdaq 100',headline:'El equilibrio entre crecimiento y tasas.',positive:'Menores rendimientos pueden aliviar el descuento de beneficios futuros.',negative:'Rendimientos más altos o deterioro del crecimiento pueden presionar las valoraciones.',watch:'Una economía débil no implica automáticamente subidas: vigila resultados empresariales y expectativas de crecimiento.'},EURUSD:{name:'Euro / dólar',headline:'La lectura estadounidense del par.',positive:'Menor soporte de tasas para el dólar puede favorecer al par, si el contexto europeo acompaña.',negative:'Mayor soporte de tasas para el dólar puede presionar al par.',watch:'Falta el pilar europeo: contrasta BCE, inflación y crecimiento de la eurozona.'}};
  const prDay=(d=new Date())=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Puerto_Rico'}).format(d);
  const clock=at=>new Intl.DateTimeFormat('es-PR',{timeZone:'America/Puerto_Rico',hour:'2-digit',minute:'2-digit'}).format(new Date(at))+' PR';
  function relevantEvents(){return (payload?.calendar?.events||[]).filter(e=>['Alto','Medio'].includes(e.importance)).sort((a,b)=>(a.sortDate||a.at||a.day+'T23:59:59Z').localeCompare(b.sortDate||b.at||b.day+'T23:59:59Z'));}
  const impactClass=e=>e.importance==='Alto'?'impactHigh':'impactMedium';
  const impactBadge=e=>`<span class="impact ${impactClass(e)}"><i aria-hidden="true"></i>Impacto ${e.importance==='Alto'?'alto':'medio'}</span>`;
  function upcoming(){return relevantEvents().filter(e=>e.at?Date.parse(e.at)>Date.now():e.day>=prDay());}
  function eventLink(e){return /^https:\/\/(www\.(bls|bea|federalreserve)\.gov|fred\.stlouisfed\.org)\//.test(e.sourceUrl||'')?e.sourceUrl:'#';}
  function buildTerminal(){
    const content=root.getElementById('macroContent');
    const sync=content.querySelector('.sync'),brief=content.querySelector('.brief'),metrics=content.querySelector('.metrics'),history=content.querySelector('.history'),markets=content.querySelector('.markets'),method=content.querySelector('.method');
    const a=assetInfo[asset],out=payload.outlook;
    const icons={panorama:'<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',mercados:'<path d="M3 18l6-7 4 3 8-10M15 4h6v6M3 22h18"/>',historico:'<path d="M3 12a9 9 0 1 0 3-7M3 3v5h5M12 7v5l3 2"/>',calendario:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4M17 3v4M3 11h18M7 15h2M12 15h2"/>'};
    const nav=document.createElement('nav');nav.className='terminalControls';nav.setAttribute('aria-label','Herramientas macro');nav.innerHTML=`<p class="railLabel">WORKSPACE</p><div class="tabBar" role="tablist" aria-label="Macro Intelligence">${[['panorama','Panorama'],['mercados','Mercados'],['historico','Histórico'],['calendario','Calendario']].map(([id,label])=>`<button type="button" role="tab" id="macro-tab-${id}" aria-controls="macro-panel-${id}" data-tab="${id}" aria-selected="${activeTab===id}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[id]}</svg><span>${label}</span></button>`).join('')}</div><div class="railSignature"><img src="./assets/favicon.webp" alt="" width="38" height="38"><span>OLON SOCIETY<small>ACADEMY</small></span></div>`;
    const assetNav=document.createElement('div');assetNav.className='assetSwitch';assetNav.setAttribute('role','group');assetNav.setAttribute('aria-label','Tu mercado');assetNav.innerHTML=Object.entries(assetInfo).map(([id,a])=>`<button type="button" data-asset="${id}" aria-pressed="${asset===id}"><span class="assetMonogram" aria-hidden="true">${id==='XAUUSD'?'Au':id==='USD'?'$':id==='NAS100'?'N':'€'}</span><span>${id}<small>${a.name}</small></span><span class="assetSelected" aria-hidden="true">✓</span></button>`).join('');
    const news=document.createElement('div');news.id='macroNextNews';news.className='nextNews';
    const panels=document.createElement('div');panels.className='terminalPanels';
    for(const id of ['panorama','mercados','historico','calendario']){const p=document.createElement('div');p.id='macro-panel-'+id;p.dataset.panel=id;p.setAttribute('role','tabpanel');p.setAttribute('aria-labelledby','macro-tab-'+id);panels.append(p);}
    const workspace=document.createElement('div');workspace.className='workspaceBody';workspace.append(sync,assetNav,panels,news,method);
    content.classList.add('workspaceGrid');root.getElementById('macroQuantNav').replaceChildren(nav);content.replaceChildren(workspace);
    const panorama=root.getElementById('macro-panel-panorama');
    panorama.innerHTML=`<div class="panoramaScene"><div class="assetHero"><p class="eyebrow">${a.name.toUpperCase()} / PERSPECTIVA MACRO</p><h2>${asset}</h2><p class="assetThesis">${a.headline}</p><div class="heroRead"><span>LECTURA DEL ENTORNO</span><strong>${escape(out.title)}</strong><small>${out.coverage} de 3 pilares con datos utilizables</small>${out.inflationNote?`<p class="basisNote">${escape(out.inflationNote)}</p>`:""}</div><p class="assetWatch">${a.watch}</p><button type="button" class="sceneAction" data-open-market>Explorar escenarios <span aria-hidden="true">＋</span></button></div><section class="heroInstrument" aria-label="Indicador protagonista"><div class="instrumentHeader"><span>EL FACTOR A OBSERVAR</span><span class="chartBadge">DATOS OFICIALES</span></div><div class="heroSeriesNav" role="group" aria-label="Indicador protagonista">${['real','treasury','cpi'].map(id=>`<button type="button" data-hero-series="${id}" aria-pressed="${heroSeries===id}">${id==='real'?'Tasa real':id==='treasury'?'Treasury 10Y':'Inflación'}</button>`).join('')}</div><div id="macroHeroChart"></div></section></div>`;
    const accuracyOverview=document.createElement('div');accuracyOverview.id='macroForecastAccuracyOverview';accuracyOverview.innerHTML=baselineDashboard()+renderForecastWinrate();panorama.append(accuracyOverview);
    brief.querySelectorAll('.driverNumber').forEach(el=>el.remove());panorama.append(brief);
    const changes=document.createElement('section');changes.className='changes';changes.innerHTML=`<div class="sectionTitle"><h2>Qué cambió</h2><span>Última observación frente a su anterior</span></div><div class="changeGrid">${['cpi','unemployment','real'].map(id=>{const original=payload.metrics.find(m=>m.id===id),monthly=id==='cpi'&&out.inflationBasis==='mom',m=monthly?original?.monthly:original,d=definitions[id];return `<article><span>${d.name}${monthly?' · mensual sin ajuste':''}</span><strong>${m?.delta==null?'Sin comparación':(m.delta>0?'+':'')+number(m.delta,2)+' p.p.'}</strong><p>${m?.date?date(m.previousDate,m.frequency==='monthly')+' → '+date(m.date,m.frequency==='monthly'):'Esperando fuente'}${m?.stale?' · dato atrasado':''}</p></article>`;}).join('')}</div>`;
    panorama.append(changes);
    const title=document.createElement('div');title.className='sectionTitle';title.innerHTML='<h2>Monitor económico</h2><span>Ocho indicadores · período real de cada observación</span>';panorama.append(title,metrics);
    // Quant Terminal: move existing live nodes; never replace official values or calculations.
    const scene=panorama.querySelector('.panoramaScene');
    const assetHero=scene.querySelector('.assetHero'),instrument=scene.querySelector('.heroInstrument');
    const middle=document.createElement('div');middle.className='quantMiddle';middle.append(instrument,brief,news);
    scene.replaceWith(assetHero);panorama.replaceChildren(assetHero,title,metrics,middle,changes,accuracyOverview);
    const mp=root.getElementById('macro-panel-mercados');mp.innerHTML=`<div class="sectionTitle"><h2>Mapa de presión macro</h2><span>Lectura condicional OLFX · no es flujo de órdenes</span></div><div class="matrixScroll"><table class="pressure"><thead><tr><th>Pilar</th>${Object.keys(assetInfo).map(id=>`<th class="${id===asset?'assetColumn':''}">${id}</th>`).join('')}</tr></thead><tbody>${out.drivers.map((d,i)=>`<tr><th>${escape(d.label)}<small>${escape(d.text)}</small></th>${Object.keys(assetInfo).map(id=>{const v=d.state==null?null:i===2&&id==='NAS100'?0:d.state*(id==='USD'?1:-1);return `<td class="${id===asset?'assetColumn':''}"><span class="pressureCell ${v==null?'missing':v>0?'support':v<0?'headwind':'mixed'}">${v==null?'Sin cobertura':v>0?'Apoyo potencial':v<0?'Presión potencial':'Mixto'}</span></td>`;}).join('')}</tr>`).join('')}</tbody></table></div><p class="matrixNote">Relaciones orientativas desde EE. UU. El oro también responde a refugio; Nasdaq a crecimiento y beneficios; EURUSD requiere contexto europeo. No representan una predicción.</p><div class="sectionTitle"><h2>Escenarios para ${asset}</h2><span>Qué observar antes de interpretar el movimiento</span></div><div class="scenarioGrid"><article><span class="scenarioLabel support">CONDICIONES DE APOYO</span><h3>Si el entorno acompaña</h3><p>${a.positive}</p></article><article><span class="scenarioLabel headwind">FACTORES DE PRESIÓN</span><h3>Si el entorno se endurece</h3><p>${a.negative}</p></article><article><span class="scenarioLabel">CONFIRMACIÓN</span><h3>Qué falta observar</h3><p>${a.watch}</p></article></div><div class="sectionTitle"><h2>Vista de los cuatro mercados</h2></div>`;mp.append(markets);
    const hp=root.getElementById('macro-panel-historico');hp.append(history);
    const comparison=document.createElement('section');comparison.className='history comparison';comparison.innerHTML=`<div class="historyHeading"><div><p class="eyebrow">RELACIONES MACRO</p><h2>Comparar indicadores</h2></div><span>Período compartido: ${months} meses</span></div><div class="compareControls">${[['macroCompareA',compareA,'Indicador A'],['macroCompareB',compareB,'Indicador B']].map(([id,val,label])=>`<label>${label}<select id="${id}">${Object.entries(definitions).map(([key,d])=>`<option value="${key}" ${key===val?'selected':''}>${d.name}</option>`).join('')}</select></label>`).join('')}</div><div id="macroComparisonChart"></div><p class="chartMeta">Ejes independientes · unidades originales · último dato disponible de cada mes. Las series no implican causalidad.</p><details class="observations"><summary>Ver valores comparados</summary><div id="macroComparisonTable"></div></details>`;hp.append(comparison);
    renderNews();renderCalendar();renderHero();
  }
  function renderHero(){
    const box=root.getElementById('macroHeroChart');if(!box||!payload)return;
    const m=payload.metrics.find(m=>m.id===heroSeries),d=definitions[heroSeries],cutoff=new Date();cutoff.setUTCMonth(cutoff.getUTCMonth()-6);
    const points=(m?.history||[]).filter(p=>Date.parse(p.date+'T12:00:00Z')>=cutoff.getTime());
    box.innerHTML=`<div class="instrumentQuote"><div><p>${d.name}</p><strong>${value(m,d)}</strong></div><span class="instrumentDelta">${m?.delta==null?'Sin comparación':(m.delta>0?'+':'')+number(m.delta,2)+' p.p.'}<small>vs. observación anterior</small></span></div><div id="macroHeroPlot"></div><div class="instrumentFoot"><span>${m?.source||'Fuente'} · ${date(m?.date,m?.frequency==='monthly')}${m?.stale?' · dato atrasado':''}</span><span>6 MESES</span></div><output id="macroHeroTooltip" class="heroTooltip" aria-live="off">Explora la gráfica para ver cada observación</output>`;
    const plot=root.getElementById('macroHeroPlot');
    if(!points.length){plot.innerHTML='<div class="empty">No hay observaciones disponibles.</div>';return;}
    const min=Math.min(...points.map(p=>p.value)),max=Math.max(...points.map(p=>p.value)),range=max-min||1,t0=Date.parse(points[0].date),span=Date.parse(points.at(-1).date)-t0||1;
    const coords=points.map(p=>[28+(Date.parse(p.date)-t0)/span*544,190-(p.value-min)/range*138]);
    const path=coords.map(([x,y],i)=>`${i?'L':'M'} ${x.toFixed(2)} ${y.toFixed(2)}`).join(' ');
    plot.innerHTML=`<svg viewBox="0 0 600 240" data-hero-plot tabindex="0" role="img" aria-label="${d.name}, últimas ${points.length} observaciones. Usa las flechas para explorar."><defs><linearGradient id="heroWash" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="currentColor" stop-opacity=".24"/><stop offset="100%" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>${[65,130,195].map(y=>`<line x1="28" x2="572" y1="${y}" y2="${y}" class="heroGrid"/>`).join('')}<text x="28" y="27">${number(max,d.digits)}${d.unit}</text><text x="572" y="214" text-anchor="end">${number(min,d.digits)}${d.unit}</text><path d="${path} L ${coords.at(-1)[0]} 205 L 28 205 Z" fill="url(#heroWash)"/><path class="heroLine" d="${path}" fill="none" stroke="currentColor" stroke-width="2.2" vector-effect="non-scaling-stroke"/><circle cx="${coords.at(-1)[0]}" cy="${coords.at(-1)[1]}" r="4" fill="currentColor"/><line id="heroCrosshair" x1="${coords.at(-1)[0]}" x2="${coords.at(-1)[0]}" y1="40" y2="205" class="heroCrosshair"/><text x="28" y="237">${date(points[0].date,true)}</text><text x="572" y="237" text-anchor="end">${date(points.at(-1).date,true)}</text></svg>`;
    heroCursor=points.length-1;
    box._hero={points,coords,definition:d};
  }
  function heroPoint(index){
    const box=root.getElementById('macroHeroChart'),data=box?._hero;if(!data?.points.length)return;
    heroCursor=Math.max(0,Math.min(data.points.length-1,index));const point=data.points[heroCursor],x=data.coords[heroCursor][0];
    root.getElementById('macroHeroTooltip').textContent=`${date(point.date)} · ${number(point.value,data.definition.digits)}${data.definition.unit}`;
    const line=root.getElementById('heroCrosshair');line.setAttribute('x1',String(x));line.setAttribute('x2',String(x));
  }
  function applyTab(){
    const news=root.getElementById('macroNextNews'),middle=root.querySelector('.quantMiddle'),workspace=root.querySelector('.workspaceBody'),method=workspace?.querySelector('.method');
    if(news&&middle&&workspace){if(activeTab==='panorama'){if(news.parentNode!==middle)middle.append(news);}else if(news.parentNode!==workspace){workspace.insertBefore(news,method||null);}}
    root.querySelectorAll('[data-panel]').forEach(p=>p.hidden=p.dataset.panel!==activeTab);
    root.querySelectorAll('[data-tab]').forEach(b=>{const yes=b.dataset.tab===activeTab;b.setAttribute('aria-selected',String(yes));b.tabIndex=yes?0:-1;});
  }

  // Event research snapshots are explicitly dated and scoped to one release.
  // Never reuse a forecast for a later release, or label it an actual result.
  const releaseResearch={
    'jobs:2026-12-04':{
      asOf:'03 dic 2026',period:'Noviembre 2026',priorPeriod:'Octubre 2026',
      priorUrl:'https://www.bls.gov/news.release/archives/empsit_11062026.htm',
      forecastUrl:'https://www.newsquawk.com/headlines/preview-us-november-2026-jobs-data-is-due-on-4th-december-at-1330gmt0830est',
      adpUrl:'https://mediacenter.adp.com/2026-12-02-ADP-National-Employment-Report-Private-Sector-Employment-Increased-by-76%2C000-Jobs-in-November',
      rows:[['NFP',165,92,0,'K'],['Salarios mensuales',0.4,0.3,1,'%'],['Salarios anuales',3.1,3.0,1,'%'],['Desempleo',4.1,4.1,1,'%']],
      leading:[['Empleo privado ADP (anterior revisado)',67,76,0,'K'],['Salario base anual ADP',3.2,3.3,1,'%'],['Salario bruto anual ADP',4.7,4.8,1,'%']],
      reading:'Empleo esperado más lento y presión salarial privada ligeramente mayor: lectura mixta. ADP no predice directamente el resultado BLS.'
    }
  };
  // Shared forecast register. A forecast must exist before the release date.
  // AI and analyst benchmarks are separate; only verified first-release results count.
  // Future backend payload.forecastLedger can supply model forecasts and official outcomes.
  const forecastBenchmark=Object.freeze([
    {id:'2026-12-04-nfp',indicator:'NFP',prior:165,consensus:92,digits:0,unit:'K'},
    {id:'2026-12-04-ahe-mom',indicator:'Salarios mensuales',prior:0.4,consensus:0.3,digits:1,unit:'%'},
    {id:'2026-12-04-ahe-yoy',indicator:'Salarios anuales',prior:3.1,consensus:3.0,digits:1,unit:'%'},
    {id:'2026-12-04-unemployment',indicator:'Desempleo',prior:4.1,consensus:4.1,digits:1,unit:'%'}
  ].map(x=>Object.freeze({...x,kind:'consensus',recordedDay:'2026-12-03',releaseDay:'2026-12-04',releaseAt:'2026-12-04T13:30:00Z',actual:null,source:releaseResearch['jobs:2026-12-04'].forecastUrl})));
  function forecastStats(records,kind,days,now=Date.now()){
    const sign=n=>n>0?1:n<0?-1:0;
    const result={correct:0,wrong:0,pending:0,unverified:0,total:0,rate:null,items:[]};
    const seen=new Set();
    for(const r of records){
      if(!r||r.kind!==kind||typeof r.id!=='string'||seen.has(r.id))continue;
      const release=Date.parse(r.releaseAt),recorded=Date.parse(r.recordedAt||r.recordedDay);
      if(!Number.isFinite(release)||!Number.isFinite(recorded)||recorded>=release||recorded>now)continue;
      if(!r.recordedAt&&!(r.recordedDay<r.releaseDay))continue;
      if(days&&release<now-days*86400000)continue;
      const digits=r.digits;
      if(!Number.isInteger(digits)||digits<0||digits>6)continue;
      const round=n=>Math.round(n*10**digits);
      const expected=kind==='ai'?r.prediction:Number.isFinite(r.prior)&&Number.isFinite(r.consensus)?sign(round(r.consensus)-round(r.prior)):null;
      const base=kind==='ai'?r.consensus:r.prior;
      if(![-1,0,1].includes(expected)||!Number.isFinite(base))continue;
      seen.add(r.id);
      let status='Pendiente';
      if(release>now){result.pending++;}
      else if(!Number.isFinite(r.actual)||r.firstReleaseVerified!==true||!/^https:\/\//.test(r.actualSource||'')||!Number.isFinite(Date.parse(r.actualPublishedAt))||Date.parse(r.actualPublishedAt)<release||Date.parse(r.actualPublishedAt)>now){status='Por verificar';result.unverified++;}
      else if(sign(round(r.actual)-round(base))===expected){status='Acierto';result.correct++;}
      else{status='Fallo';result.wrong++;}
      result.items.push({...r,status,expected});
    }
    result.total=result.correct+result.wrong;
    result.rate=result.total?100*result.correct/result.total:null;
    return result;
  }
  function forecastRecords(){
    const incoming=Array.isArray(payload?.forecastLedger)?payload.forecastLedger:[];
    // Static benchmark expectations take precedence; backend can only attach outcomes.
    const baseline=forecastBenchmark.map(r=>{const x=incoming.find(y=>y?.kind==='consensus'&&y.id===r.id);return x?{...r,actual:x.actual,actualSource:x.actualSource,actualPublishedAt:x.actualPublishedAt,firstReleaseVerified:x.firstReleaseVerified}:r;});
    return [...baseline,...incoming.filter(r=>r?.kind==='ai')];
  }
  // Empirical reference from consecutive monthly observations, not an AI/news forecast.
  // Walk-forward scoring uses only earlier observations in the currently available vintage.
  function historyBaseline(metric,digits){
    const month=s=>{if(typeof s!=='string'||!/^\d{4}-(0[1-9]|1[0-2])/.test(s))return NaN;return Number(s.slice(0,4))*12+Number(s.slice(5,7))-1;};
    const round=v=>Math.round(v*10**digits);
    const points=[...new Map((metric?.history||[]).filter(p=>Number.isFinite(p.value)&&Number.isFinite(month(p.date))).map(p=>[month(p.date),{...p,key:month(p.date)}])).values()].sort((a,b)=>a.key-b.key);
    const changes=[];
    for(let i=1;i<points.length;i++)if(points[i].key===points[i-1].key+1)changes.push({key:points[i].key,date:points[i].date,dir:Math.sign(round(points[i].value)-round(points[i-1].value))});
    function distribution(previous,known){
      if(known.length<12)return null;
      const conditional=previous?known.filter((x,i)=>i>0&&known[i-1].key===x.key-1&&known[i-1].dir===previous.dir):[];
      const sample=conditional.length>=8?conditional:known;
      const counts=[0,0,0];for(const x of sample)counts[x.dir+1]++;
      const max=Math.max(...counts),leaders=counts.map((v,i)=>v===max?i-1:null).filter(v=>v!==null);
      return {counts,n:sample.length,conditional:conditional.length>=8,prediction:leaders.length===1?leaders[0]:null};
    }
    const evaluations=[];
    for(let i=12;i<changes.length;i++){
      const target=changes[i],prior=changes[i-1];
      if(prior.key!==target.key-1)continue;
      const model=distribution(prior,changes.slice(0,i));
      if(model&&model.prediction!==null)evaluations.push({date:target.date,correct:model.prediction===target.dir});
    }
    const latest=points.at(-1),last=changes.at(-1);
    return {latest,model:latest&&last?.key===latest.key?distribution(last,changes):null,evaluations,observations:points.length};
  }
  const baselineIds=['payrolls','unemployment','cpi','core'];
  function baselineFor(id){
    const m=payload?.metrics.find(m=>m.id===id),d=definitions[id];
    if(!m||!d||m.frequency!=='monthly')return null;
    return {id,m,d,...historyBaseline(m,d.digits)};
  }
  function baselineRate(evaluations){
    const correct=evaluations.filter(e=>e.correct).length;
    return {correct,total:evaluations.length,rate:evaluations.length?100*correct/evaluations.length:null};
  }
  function baselineDashboard(){
    const rows=baselineIds.map(baselineFor).filter(Boolean);
    const fmt=s=>s.rate===null?'—':number(s.rate,1)+'% ('+s.correct+'/'+s.total+')';
    const all=rows.flatMap(r=>r.evaluations),recent=all.filter(e=>Date.parse(e.date+'T12:00:00Z')>=Date.now()-365*86400000);
    return '<section class="plainForecast historicalAccuracy" aria-label="Backtest estadístico histórico"><div class="plainForecastHead"><strong>BACKTEST ECONÓMICO · DATOS HISTÓRICOS</strong><small>Referencia estadística, no aciertos de IA en vivo</small></div><div class="plainForecastGrid"><div class="plainForecastTile"><span>Precisión histórica de dirección</span><strong>'+escape(fmt(baselineRate(all)))+'</strong></div><div class="plainForecastTile"><span>Últimos 12 meses de observaciones</span><strong>'+escape(fmt(baselineRate(recent)))+'</strong></div><div class="plainForecastTile"><span>Indicadores con histórico</span><strong>'+rows.filter(r=>r.observations>0).length+'</strong></div></div><div class="eventResearchScroll"><table><thead><tr><th>Indicador</th><th>Último dato</th><th>Observaciones</th><th>Aciertos / pruebas</th></tr></thead><tbody>'+rows.map(r=>'<tr><th scope="row">'+escape(r.d.name)+'</th><td>'+escape(value(r.m,r.d))+' · '+escape(date(r.m.date,true))+(r.m.stale?' (atrasado)':'')+'</td><td>'+r.observations+'</td><td>'+escape(fmt(baselineRate(r.evaluations)))+'</td></tr>').join('')+'</tbody></table></div><small>Prueba cronológica: pronostica si el próximo dato sube, baja o permanece igual frente al anterior, con al menos 12 cambios anteriores. Omite empates del modelo y meses faltantes. Series oficiales con revisiones posteriores; no es una prueba de primera publicación ni una probabilidad de superar el consenso.</small></section>';
  }
  function eventBaseline(e){
    const future=e.at?Date.parse(e.at)>Date.now():e.day>prDay();
    if(!future||!e.metric||!baselineIds.includes(e.metric))return '';
    const ids=e.metric==='payrolls'?['payrolls','unemployment']:e.metric==='cpi'?['cpi','core']:[e.metric];
    return ids.map(id=>{
      const r=baselineFor(id);
      if(!r)return '';
      const eventMonth=Number(e.day.slice(0,4))*12+Number(e.day.slice(5,7))-1;
      if(!r.model||r.m.stale||r.m.retained||r.latest?.key!==eventMonth-2)return '<p><b>'+escape(r.d.name)+':</b> Sin estimación para esta publicación: histórico insuficiente o dato de referencia atrasado.</p>';
      const model=r.model,stats=baselineRate(r.evaluations);
      const bars=model.counts.map((n,i)=>{const pct=Math.round(1000*n/model.n)/10;return '<div class="baselineBar"><span>'+['Baja','Igual','Sube'][i]+'</span><span class="baselineTrack"><i style="width:'+pct+'%"></i></span><b>'+number(pct,1)+'%</b></div>';}).join('');
      return '<div class="eventBaseline"><strong>'+escape(r.d.name)+' · frecuencia histórica frente al dato anterior</strong><p>Referencia: '+escape(value(r.m,r.d))+' ('+escape(date(r.m.date,true))+'). '+(model.prediction===null?'Sin dirección dominante.':'La categoría histórica más frecuente es: '+['baja','igual','sube'][model.prediction+1]+'.')+'</p>'+bars+'<small>Muestra: '+model.n+' cambios '+(model.conditional?'con dirección previa comparable':'del histórico')+'. Backtest: '+(stats.rate===null?'sin pruebas':number(stats.rate,1)+'% ('+stats.correct+'/'+stats.total+')')+'. No es una probabilidad calibrada de la sorpresa ni del movimiento del oro.</small></div>';
    }).join('');
  }

  function renderForecastWinrate(){
    const records=forecastRecords(), all=forecastStats(records,'ai',0), m30=forecastStats(records,'ai',30),m60=forecastStats(records,'ai',60),bench=forecastStats(records,'consensus',0);
    const fmt=s=>s.rate===null?'—':number(s.rate,1)+'%';
    const tile=(label,v)=>'<div class="plainForecastTile"><span>'+escape(label)+'</span><strong>'+escape(v)+'</strong></div>';
    const rows=all.items.length?'<div class="eventResearchScroll"><table><thead><tr><th>Noticia</th><th>Fecha</th><th>Predicción vs consenso</th><th>Resultado</th></tr></thead><tbody>'+all.items.slice().sort((a,b)=>Date.parse(b.releaseAt)-Date.parse(a.releaseAt)).slice(0,30).map(r=>'<tr><th scope="row">'+escape(r.indicator||r.id)+'</th><td>'+escape(r.releaseDay||r.releaseAt)+'</td><td>'+(['Inferior','Igual','Superior'][r.expected+1])+'</td><td>'+escape(r.status)+'</td></tr>').join('')+'</tbody></table></div>':'<p>Aún no hay predicciones de IA registradas antes de una publicación.</p>';
    return '<section class="plainForecast forecastAccuracy" aria-label="Win rate de predicciones económicas"><div class="plainForecastHead"><strong>OLFX MACRO AI · WIN RATE</strong><small>Precisión de noticias, no rentabilidad de trading</small></div><div class="plainForecastGrid">'+tile('Win rate general',fmt(all))+tile('Últimos 30 días',fmt(m30))+tile('Últimos 60 días',fmt(m60))+tile('Aciertos',all.correct)+tile('Fallos',all.wrong)+tile('Pendientes / sin verificar',all.pending+all.unverified)+'</div><p>'+all.total+' predicciones evaluadas. Win rate = aciertos ÷ (aciertos + fallos). Una predicción acierta si clasifica correctamente el dato oficial frente al consenso: superior, igual o inferior.</p>'+rows+'<details class="eventResearchDetails"><summary>Previsiones registradas de analistas (no IA)</summary><div class="plainForecastGrid">'+tile('Win rate de tendencia',fmt(bench))+tile('Aciertos / fallos',bench.correct+' / '+bench.wrong)+tile('Pendientes / sin verificar',bench.pending+bench.unverified)+'</div><p>Referencia separada: dirección del pronóstico frente al dato anterior. Los resultados se verifican con la primera publicación oficial. No se cuentan revisiones, estimaciones sin fecha ni datos pendientes. Cada indicador cuenta por separado.</p><div class="eventResearchScroll"><table><thead><tr><th>Indicador</th><th>Anterior</th><th>Pronóstico guardado</th><th>Estado</th></tr></thead><tbody>'+bench.items.map(r=>'<tr><th scope="row">'+escape(r.indicator)+'</th><td>'+number(r.prior,r.digits)+escape(r.unit||'')+'</td><td>'+number(r.consensus,r.digits)+escape(r.unit||'')+'</td><td>'+escape(r.status)+'</td></tr>').join('')+'</tbody></table></div></details><small>El motor de IA y la alimentación de resultados oficiales aún no están conectados. No se generan porcentajes sin resultados verificados.</small></section>';
  }

  function researchFor(e){
    const label=(e.title+' '+(e.originalTitle||'')).toLowerCase();
    return (e.metric==='payrolls'||/nfp|employment situation|nóminas no agrícolas/.test(label))?releaseResearch['jobs:'+e.day]:null;
  }
  // Plain-language preview. No numeric probability without a validated forecasting model.
  function renderPlainForecast(e){
    const r=researchFor(e),future=e.at?Date.parse(e.at)>Date.now():e.day>prDay();
    const b=eventBias(e);
    const tile=(label,body)=>'<div class="plainForecastTile"><span>'+escape(label)+'</span><strong>'+escape(body)+'</strong></div>';
    const gold=!future?'Pendiente de resultado':r?'Mixto · sin ventaja clara':b.dir('XAUUSD',b.state)>0?'Contexto favorable al oro':b.dir('XAUUSD',b.state)<0?'Contexto desfavorable al oro':'Sin dirección clara';
    const summary=!future?'La hora programada ya transcurrió o no está confirmada. Falta verificar el dato publicado.':r?'Se esperaba menor crecimiento de empleo y salarios mensuales; ADP mostraba cierta resistencia salarial. Las señales se contradicen.':b.state===0?'No hay suficiente información para anticipar la sorpresa de esta publicación.':b.reason+' Es contexto histórico, no una predicción del dato.';
    const scenarios=r?'<p><b>Si los salarios superan el 0.3%:</b> podrían fortalecer el USD y presionar al oro. <b>Si quedan por debajo:</b> podrían favorecer al oro, si empleo y desempleo no contradicen esa lectura.</p>':'<p><b>Si el dato es más fuerte de lo esperado:</b> '+escape(b.scenarios[0])+'. <b>Si es más débil:</b> '+escape(b.scenarios[1])+'. El efecto depende de las tasas y la reacción del mercado.</p>';
    return '<section class="plainForecast" aria-label="Pronóstico anticipado en lenguaje sencillo"><div class="plainForecastHead"><strong>LECTURA ANTICIPADA</strong><small>'+(r?'Investigación fechada · '+escape(r.asOf):'Contexto de fuentes disponibles')+'</small></div><div class="plainForecastGrid">'+tile('¿Qué se espera?',!future?'Resultado por verificar':r?'Desaceleración esperada':'Consenso no conectado')+tile('¿Favorece al oro?',gold)+tile('Predicción IA','Sin conectar')+'</div><p>'+escape(summary)+'</p>'+scenarios+eventBaseline(e)+'<small>Motor IA de noticias y consenso en vivo: pendiente de conectar. La referencia histórica no es una señal de entrada.</small></section>';
  }

  function renderEventResearch(e){
    const r=researchFor(e), future=e.at?Date.parse(e.at)>Date.now():e.day>prDay();
    const m=payload.metrics.find(x=>x.id===e.metric),d=definitions[e.metric];
    const fmt=(v,digits,unit)=>Number.isFinite(v)?number(v,digits)+unit:'—';
    const trend=(a,b)=>!Number.isFinite(a)||!Number.isFinite(b)?'Sin datos':b>a?'↑ Aumenta':b<a?'↓ Disminuye':'= Estable';
    const row=(name,a,b,digits,unit)=>'<tr><th scope="row">'+escape(name)+'</th><td>'+fmt(a,digits,unit)+'</td><td>'+fmt(b,digits,unit)+'</td><td>'+escape(trend(a,b))+'</td><td>'+(future?'Pendiente':'Sin verificar')+'</td></tr>';
    const link=(url,label)=>'<a href="'+escape(url)+'" target="_blank" rel="noopener noreferrer">'+escape(label)+'</a>';
    const historical=m&&d&&!m.stale&&!m.retained&&Number.isFinite(m.value)?'<p>Contexto de la serie (no resultado del evento): '+escape(d.name)+' · '+escape(date(m.previousDate,m.frequency==='monthly'))+' '+escape(fmt(m.previous,d.digits,d.unit))+' → '+escape(date(m.date,m.frequency==='monthly'))+' '+escape(value(m,d))+'.</p>':'';
    const table='<div class="eventResearchScroll"><table><thead><tr><th>Indicador</th><th>Anterior</th><th>Pronóstico</th><th>Tendencia</th><th>Publicado</th></tr></thead><tbody>'+(r?r.rows.map(x=>row(...x)).join(''):row(d?.name||e.title,null,null,d?.digits??2,d?.unit||''))+'</tbody></table></div>';
    const adp=r?'<strong>DATOS ADELANTADOS · ADP</strong><div class="eventResearchScroll"><table><thead><tr><th>Indicador</th><th>Octubre</th><th>Noviembre</th><th>Variación</th></tr></thead><tbody>'+r.leading.map(([name,a,b,digits,unit])=>'<tr><th scope="row">'+escape(name)+'</th><td>'+fmt(a,digits,unit)+'</td><td>'+fmt(b,digits,unit)+'</td><td>'+trend(a,b)+'</td></tr>').join('')+'</tbody></table></div><p>'+escape(r.reading)+'</p><strong>ESCENARIOS SALARIALES · USD / XAUUSD</strong><div class="eventResearchScroll"><table><thead><tr><th>Salarios mensuales</th><th>USD potencial</th><th>Oro potencial</th></tr></thead><tbody><tr><th scope="row">0.1% – 0.2%</th><td>Débil</td><td>Alcista</td></tr><tr><th scope="row">0.3%</th><td>En línea</td><td>Indeterminado</td></tr><tr><th scope="row">0.4%</th><td>Fuerte</td><td>Bajista</td></tr><tr><th scope="row">0.5% o más</th><td>Muy fuerte</td><td>Bajista</td></tr></tbody></table></div><p>Escenarios condicionados al NFP, desempleo, revisiones y expectativas de tasas. No son señales ni probabilidades.</p><div class="eventResearchSources">'+link(r.priorUrl,'BLS · anterior')+' '+link(r.forecastUrl,'Newsquawk · consenso 03 dic')+' '+link(r.adpUrl,'ADP · 02 dic')+'</div>':'<p>Sin proveedor de consenso conectado para esta publicación. No se estima el resultado.</p>'+historical;
    return '<section class="eventResearch" aria-label="Comparación económica"><strong>ANTERIOR VS. PRONÓSTICO VS. PUBLICADO</strong><small>'+(r?'Corte de investigación: '+r.asOf+' · '+r.priorPeriod+' → '+r.period+(future?'':' · Pronóstico histórico, resultado pendiente de verificar'):'Comparación del evento · cobertura según fuente')+'</small>'+table+adp+'</section>';
  }

  // Event-specific conditional scenarios, not a forecast of an unpublished release.
  function eventBias(e){
    const text=(e.title+' '+(e.originalTitle||'')).toLowerCase();
    const kind=e.metric==='cpi'||/\bcpi\b|consumer price/.test(text)?'inflation':
      e.metric==='payrolls'||/nfp|employment situation/.test(text)?'jobs':
      /pce|personal income/.test(text)?'pce':/ppi|producer price/.test(text)?'ppi':
      e.metric==='fed'||/fomc/.test(text)?'fed':/jolts|job openings/.test(text)?'jolts':
      /\bpib\b|\bgdp\b|gross domestic product/.test(text)?'growth':'other';
    const out=payload.outlook,drivers=out.drivers||[];
    const metricOk=id=>{const m=payload.metrics.find(x=>x.id===id);return !!m&&!m.stale&&!m.retained&&Number.isFinite(m.value);};
    const future=e.at?Date.parse(e.at)>Date.now():e.day>prDay();
    let state=0,reason='La API no ofrece consenso ni resultado específico del evento.';
    if(future&&kind==='inflation'&&metricOk('cpi')&&metricOk('core')){
      const d=drivers[0];state=Number(d?.state)||0;reason=d?.text||'Inflación sin tendencia utilizable.';
    }else if(future&&kind==='jobs'&&metricOk('unemployment')&&metricOk('payrolls')){
      const d=drivers[2];state=Number(d?.state)||0;reason=d?.text||'Empleo sin tendencia utilizable.';
    }else if(future&&kind==='fed'&&out.coverage===3&&payload.metrics.filter(m=>['cpi','core','real','unemployment','payrolls'].includes(m.id)).every(m=>!m.stale&&!m.retained)){
      state=Number(out.direction)||0;reason=out.title+' · contexto de tasas, no pronóstico de la Fed.';
    }
    if(future&&researchFor(e)){state=0;reason=researchFor(e).reading;}
    if(!future){state=0;reason='Resultado del evento no verificado; no se emite sesgo previo.';}
    const mixedNas=['jobs','jolts','growth'].includes(kind);
    const scenarios={
      inflation:['CPI más alto de lo esperado','CPI más bajo de lo esperado'],
      pce:['Inflación PCE superior al consenso','Inflación PCE inferior al consenso'],
      ppi:['PPI superior al consenso','PPI inferior al consenso'],
      jobs:['Empleo y salarios más fuertes de lo esperado','Empleo y salarios más débiles de lo esperado'],
      jolts:['Vacantes superiores al consenso','Vacantes inferiores al consenso'],
      growth:['PIB superior al consenso y tasas esperadas al alza','PIB inferior al consenso y tasas esperadas a la baja'],
      fed:['Fed más restrictiva de lo esperado','Fed más flexible de lo esperado'],
      other:['Si aumentan las expectativas de tasas de EE. UU.','Si disminuyen las expectativas de tasas de EE. UU.']
    }[kind];
    const dir=(symbol,s)=>symbol==='NAS100'&&mixedNas?0:s*(symbol==='USD'?1:-1);
    return {state,reason,scenarios,dir};
  }
  function renderEventBias(e,symbols=Object.keys(assetInfo),compact=false){
    const b=eventBias(e);
    const chip=(symbol,s)=>{const v=b.dir(symbol,s);return '<span class="eventBiasChip '+(v>0?'bull':v<0?'bear':'neutral')+'"><b>'+symbol+'</b> '+(v>0?'↗ Posible LONG':v<0?'↘ Posible SHORT':'↔ NEUTRAL')+'</span>';};
    const row=s=>symbols.map(symbol=>chip(symbol,s)).join('');
    return '<section class="eventBias" aria-label="Escenarios de impacto macro"><strong>SESGO PREVIO · CONTEXTO HISTÓRICO</strong><div class="eventBiasRow">'+row(b.state)+'</div><small>'+escape(b.reason)+(researchFor(e)?' · Consulta el consenso fechado en la comparación.':' · Sin consenso conectado')+'; no es probabilidad ni señal de entrada.</small>'+
      (compact?'':'<div class="eventBiasScenario"><strong>SI '+escape(b.scenarios[0])+'</strong><div class="eventBiasRow">'+row(1)+'</div></div><div class="eventBiasScenario"><strong>SI '+escape(b.scenarios[1])+'</strong><div class="eventBiasRow">'+row(-1)+'</div></div><small>Escenarios condicionales por canal de tasas. Nasdaq puede reaccionar en ambos sentidos a crecimiento y empleo. Confirmar con el dato publicado y la reacción del precio.</small>')+'</section>';
  }
  function renderNews(){
    const e=upcoming()[0],box=root.getElementById('macroNextNews');if(!box)return;
    box.className='nextNews'+(e?' '+impactClass(e):'');
    box.innerHTML=e?`<div>${impactBadge(e)}<p class="eyebrow">PRÓXIMO EVENTO IMPORTANTE / ${asset}</p><h3>${escape(e.title)}</h3><p>${date(e.day)} · ${e.at?clock(e.at):'Hora por confirmar'} · ${escape(e.source)}</p>${renderPlainForecast(e)}</div><div class="newsClock"><span>TIEMPO HASTA EL EVENTO</span><strong data-event-countdown="${escape(e.at||'')}">${e.at?'—':'Fecha confirmada'}</strong><button type="button" data-open-calendar>Abrir agenda</button></div>`:'<p>No hay próximos eventos confirmados en las fuentes disponibles.</p>';
  }
  function renderCalendar(){
    const box=root.getElementById('macro-panel-calendario');if(!box)return;
    const now=prDay(),tom=new Date(now+'T12:00:00Z');tom.setUTCDate(tom.getUTCDate()+1);const tomorrow=tom.toISOString().slice(0,10);
    const week=new Date(now+'T12:00:00Z');week.setUTCDate(week.getUTCDate()+(7-week.getUTCDay())%7);const weekEnd=week.toISOString().slice(0,10);
    const events=relevantEvents().filter(e=>eventFilter==='today'?e.day===now:eventFilter==='tomorrow'?e.day===tomorrow:eventFilter==='week'?e.day>=now&&e.day<=weekEnd:e.at?Date.parse(e.at)>Date.now():e.day>=now);
    box.innerHTML=`<div class="calendarHeading"><div><p class="eyebrow">AGENDA ECONÓMICA / ESTADOS UNIDOS</p><h2>Próximas noticias</h2><p>Publicaciones programadas · horario de Puerto Rico</p></div><span>Consulta ${timestamp(payload.calendar?.checkedAt)}</span></div><div class="eventFilters" role="group" aria-label="Período de noticias">${[['today','Hoy'],['tomorrow','Mañana'],['week','Esta semana'],['upcoming','Próximos eventos']].map(([id,label])=>`<button type="button" data-event-filter="${id}" aria-pressed="${eventFilter===id}">${label}</button>`).join('')}</div>${(payload.calendar?.errors||[]).map(error=>`<p class="notice">${escape(error)}</p>`).join('')}${baselineDashboard()}${renderForecastWinrate()}<div class="agendaOverview"><div><strong>${events.length}</strong><span>eventos en este período</span></div><div class="impactLegend"><span class="impact impactHigh"><i aria-hidden="true"></i>${events.filter(e=>e.importance==='Alto').length} alto impacto</span><span class="impact impactMedium"><i aria-hidden="true"></i>${events.filter(e=>e.importance==='Medio').length} impacto medio</span></div></div><div class="eventList">${events.length?events.map(e=>{const m=payload.metrics.find(m=>m.id===e.metric),d=definitions[e.metric];return `<article class="event ${impactClass(e)}"><div class="eventTime"><strong>${date(e.day)}</strong><span>${e.at?clock(e.at):'Hora por confirmar'}</span><small>${e.at&&Date.parse(e.at)<=Date.now()?'Horario transcurrido':'Programado'}</small></div><div class="eventBody"><div class="eventLabel">${impactBadge(e)}<span>USD · XAUUSD · NAS100 · EURUSD</span></div><h3>${escape(e.title)}</h3><p>${escape(e.why)}</p>${renderPlainForecast(e)}<details class="eventResearchDetails"><summary>Ver comparación, datos adelantados y fuentes</summary>${renderEventResearch(e)}${renderEventBias(e)}</details><details><summary>Detalle y último dato disponible</summary><p>${escape(e.originalTitle)}</p>${m&&d?`<p>Último dato de la serie: <strong>${value(m,d)}</strong> · ${date(m.date,m.frequency==='monthly')}. Anterior: ${number(m.previous,d.digits)}${d.unit} · ${date(m.previousDate,m.frequency==='monthly')}. Estos valores corresponden a los períodos indicados, no al evento futuro.</p>`:'<p>Resultado de esta publicación: pendiente de una fuente de resultados. No hay consenso de analistas conectado.</p>'}<a href="${escape(eventLink(e))}" target="_blank" rel="noopener noreferrer">Calendario oficial · ${escape(e.source)}</a></details></div>${e.at&&Date.parse(e.at)>Date.now()?`<strong class="eventCountdown" data-event-countdown="${escape(e.at)}">—</strong>`:''}</article>`;}).join(''):'<div class="empty"><h3>Sin eventos confirmados para este período</h3><p>Explora Próximos eventos. La agenda puede cambiar por decisión del organismo.</p></div>'}</div><p class="matrixNote">Solo impacto alto y medio, clasificados por OLFX. Cobertura: BLS, BEA, reuniones de la Fed y fechas de FRED según disponibilidad. No es un servicio de titulares de última hora. Las fechas pueden revisarse; una hora ausente no se estima.</p>`;
  }
  function renderComparison(){
    const chart=root.getElementById('macroComparisonChart');if(!chart)return;
    const end=new Date(),start=new Date(Date.UTC(end.getUTCFullYear(),end.getUTCMonth()-months+1,1));
    const monthsList=[];for(let d=new Date(start);d<=end;d.setUTCMonth(d.getUTCMonth()+1))monthsList.push(d.toISOString().slice(0,7));
    const sets=[compareA,compareB].map(id=>{const map=new Map();for(const p of payload.metrics.find(m=>m.id===id)?.history||[])map.set(p.date.slice(0,7),p);return {id,map};});
    const colors=['#c5a46d','#72b7ca'];
    chart.innerHTML=`<div class="compareLegend">${sets.map((s,i)=>`<span style="color:${colors[i]}">${i?'B /':'A /'} ${definitions[s.id].name} (${definitions[s.id].unit.trim()})</span>`).join('')}</div><svg viewBox="0 0 960 260" role="img" aria-label="Comparación mensual de ${definitions[compareA].name} y ${definitions[compareB].name}; ejes independientes">${sets.map((s,i)=>{const vals=monthsList.map(key=>s.map.get(key)?.value).filter(v=>v!=null);if(!vals.length)return '';const min=Math.min(...vals),max=Math.max(...vals),range=max-min||1;let drawing=false;const path=monthsList.map((key,j)=>{const p=s.map.get(key);if(!p){drawing=false;return '';}const c=`${drawing?'L':'M'} ${65+j/Math.max(1,monthsList.length-1)*830} ${195-(p.value-min)/range*145}`;drawing=true;return c;}).join(' ');return `<path d="${path}" fill="none" stroke="${colors[i]}" stroke-width="2.5" vector-effect="non-scaling-stroke"/>${[min,max].map((v,j)=>`<text x="${i?910:50}" y="${j?55:200}" text-anchor="${i?'start':'end'}" style="fill:${colors[i]}">${number(v,definitions[s.id].digits)}</text>`).join('')}`;}).join('')}<text x="65" y="240">${date(monthsList[0]+'-01',true)}</text><text x="895" y="240" text-anchor="end">${date(monthsList.at(-1)+'-01',true)}</text></svg>`;
    root.getElementById('macroComparisonTable').innerHTML=`<table><thead><tr><th>Mes</th>${sets.map(s=>`<th>${definitions[s.id].name} (${definitions[s.id].unit.trim()})</th>`).join('')}</tr></thead><tbody>${[...monthsList].reverse().map(key=>`<tr><td>${date(key+'-01',true)}</td>${sets.map(s=>`<td>${number(s.map.get(key)?.value,definitions[s.id].digits)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }
  function tick(){
    if(!visible())return;
    root.querySelectorAll('[data-event-countdown]').forEach(el=>{const at=el.dataset.eventCountdown;if(!at)return;const seconds=Math.max(0,Math.floor((Date.parse(at)-Date.now())/1000));el.textContent=seconds?`${Math.floor(seconds/86400)}d ${String(Math.floor(seconds/3600)%24).padStart(2,'0')}:${String(Math.floor(seconds/60)%60).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`:'Horario alcanzado';});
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
      if(generation!==request||!visible())return;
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
  function suspend(){request++;controller?.abort();controller=null;busy=false;const button=root.querySelector('[data-refresh]');if(button)button.disabled=false;}
  function reset(){request++;controller?.abort();controller=null;busy=false;payload=null;nextRetry=0;shell();}
  shell();
  root.addEventListener('click',e=>{
    const hs=e.target.closest('[data-hero-series]');if(hs){heroSeries=hs.dataset.heroSeries;root.querySelectorAll('[data-hero-series]').forEach(b=>b.setAttribute('aria-pressed',String(b===hs)));renderHero();}
    if(e.target.closest('[data-open-market]')){activeTab='mercados';applyTab();}
    const tab=e.target.closest('[data-tab]');if(tab){activeTab=tab.dataset.tab;applyTab();}
    const market=e.target.closest('[data-asset]');if(market&&payload){asset=market.dataset.asset;render();}
    const filter=e.target.closest('[data-event-filter]');if(filter){eventFilter=filter.dataset.eventFilter;renderCalendar();tick();}
    if(e.target.closest('[data-open-calendar]')){activeTab='calendario';applyTab();}
    const metric=e.target.closest('[data-metric]');
    if(metric&&payload){selected=metric.dataset.metric;activeTab='historico';applyTab();root.querySelectorAll('[data-metric]').forEach(b=>{b.classList.toggle('selected',b===metric);b.setAttribute('aria-pressed',String(b===metric));});renderChart();}
    if(e.target.closest('[data-refresh]'))void load();
  });
  root.addEventListener('change',e=>{if(e.target.id==='macroPeriod'){months=Number(e.target.value);renderChart();renderComparison();const label=root.querySelector('.comparison .historyHeading>span');if(label)label.textContent='Período compartido: '+months+' meses';}if(e.target.id==='macroCompareA'){compareA=e.target.value;renderComparison();}if(e.target.id==='macroCompareB'){compareB=e.target.value;renderComparison();}});
  root.addEventListener('pointermove',e=>{const svg=e.target.closest('[data-hero-plot]');if(!svg)return;const rect=svg.getBoundingClientRect();if(!rect.width)return;const data=root.getElementById('macroHeroChart')._hero;const x=(e.clientX-rect.left)/rect.width*600;let best=0;for(let i=1;i<data.coords.length;i++)if(Math.abs(data.coords[i][0]-x)<Math.abs(data.coords[best][0]-x))best=i;heroPoint(best);});
  root.addEventListener('keydown',e=>{if(e.target.closest('[data-hero-plot]')&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();heroPoint(heroCursor+(['ArrowRight','ArrowDown'].includes(e.key)?1:-1));return;}const tab=e.target.closest('[data-tab]');if(!tab||!['ArrowRight','ArrowLeft','ArrowDown','ArrowUp','Home','End'].includes(e.key))return;e.preventDefault();const tabs=[...root.querySelectorAll('[data-tab]')];let i=tabs.indexOf(tab);i=e.key==='Home'?0:e.key==='End'?tabs.length-1:(i+(['ArrowRight','ArrowDown'].includes(e.key)?1:-1)+tabs.length)%tabs.length;activeTab=tabs[i].dataset.tab;applyTab();tabs[i].focus();});
  window.addEventListener('olon:pagechange',e=>{if(e.detail?.id===page.id){if(payload)tick();else void load();}else suspend();});
  new MutationObserver(()=>{if(visible())tick();else{request++;controller?.abort();busy=false;const b=root.querySelector('[data-refresh]');if(b)b.disabled=false;}}).observe(portal,{attributes:true,attributeFilter:['class']});
  if(typeof supabaseClient!=='undefined')supabaseClient.auth.onAuthStateChange((event)=>{if(event==='SIGNED_OUT'||event==='SIGNED_IN'){reset();if(visible())queueMicrotask(()=>void load());}});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)suspend();else if(visible())tick();});
  setInterval(tick,1000);
  if(visible())void load();
})();
