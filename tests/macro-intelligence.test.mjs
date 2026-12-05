import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {JSDOM} from 'jsdom';
import {blsPoints,fredPoints,transform,metric,inflationMetric,outlook} from '../supabase/functions/olfx-macro-intelligence/core.mjs';
const turn=()=>new Promise(r=>setImmediate(r));

test('monthly transforms exclude annual summaries and require the exact comparison period',()=>{
  const points=blsPoints({data:[{year:'2026',period:'M13',value:'999'},{year:'2026',period:'M02',value:'110'},{year:'2026',period:'M01',value:'105',footnotes:[{code:'P'}]},{year:'2025',period:'M01',value:'100'},{year:'2025',period:'M12',value:'103'}]});
  assert.equal(points.length,4);
  const annual=transform(points,'yoy');assert.equal(annual.length,1);assert.ok(Math.abs(annual[0].value-5)<1e-8);assert.equal(annual[0].preliminary,true);
  const jobs=transform(points,'change');assert.deepEqual(jobs.map(p=>p.value),[2,5]);
});
test('FRED missing markers never become zero and staleness removes a pillar',()=>{
  assert.deepEqual(fredPoints({observations:[{date:'2026-11-25',value:'.'},{date:'2026-11-24',value:'2.7'},{date:'2026-11-23',value:''}]}),[{date:'2026-11-24',value:2.7}]);
  const m=metric('cpi',[{date:'2026-08-01',value:3},{date:'2026-09-01',value:3.5}],'BLS','CPI',new Date('2026-11-30'));
  assert.equal(m.stale,true);assert.equal(outlook([m]).direction,0);assert.equal(outlook([m]).coverage,0);
});
test('mixed inputs remain neutral; agreement never produces a forecast probability',()=>{
  const input=[['cpi',3,.2],['core',3,.1],['real',2,.03],['unemployment',4.1,0],['payrolls',165,30]].map(([id,value,delta])=>({id,value,delta,stale:false,date:'2026-10-01',previousDate:'2026-09-01'}));
  assert.equal(outlook(input).direction,1);
  input[2].delta=-.03;assert.equal(outlook(input).direction,0);
  input[2].stale=true;assert.equal(outlook(input).coverage,2);assert.equal(outlook(input).direction,0);
  assert.equal('confidence' in outlook(input),false);
});

function fixture(){
  const metrics=['cpi','core','unemployment','payrolls','fed','treasury','real','curve'].map(id=>metric(id,[{date:'2026-10-01',value:2},{date:'2026-11-01',value:3}],['cpi','core','unemployment','payrolls'].includes(id)?'BLS':'FRED',id));
  return {version:5,metrics,outlook:outlook(metrics),errors:[],providers:{bls:'ok',fred:'ok'},checkedAt:new Date().toISOString(),nextCheckAt:new Date(Date.now()+1800000).toISOString()};
}
function setup(response,{session=true,hidden=false}={}){
  const section=fs.readFileSync('index.html','utf8').match(/<section id="macroIntelligencePage"[\s\S]*?<\/section>/)[0];
  const dom=new JSDOM(`<main id="portal" class="${hidden?'hidden':''}">${section}</main>`,{runScripts:'outside-only',url:'https://portal.example',pretendToBeVisual:true}),w=dom.window;
  w.document.getElementById('macroIntelligencePage').classList.remove('hidden');
  let calls=0,authChange;
  w.supabaseClient={auth:{getSession:async()=>({data:{session:session?{access_token:'test-session'}:null}}),onAuthStateChange:fn=>authChange=fn}};
  w.SUPABASE_URL='https://test.supabase.co';w.SUPABASE_KEY='publishable-test';w.AbortController=AbortController;
  w.fetch=async()=>{calls++;return typeof response==='function'?response():{ok:true,json:async()=>response};};
  w.eval(fs.readFileSync('olfx-macro-intelligence.js','utf8'));
  return {w,dom,root:w.document.getElementById('olfxMacroHost').shadowRoot,calls:()=>calls,authChange:()=>authChange};
}
test('macro UI renders eight actual metrics, switches history and clears on signout',async()=>{
 const s=setup(fixture());try{
  await turn();assert.equal(s.calls(),1);assert.equal(s.root.querySelectorAll('[data-metric]').length,8);assert.ok(s.root.querySelector('svg'));
  s.root.querySelector('[data-metric="real"]').click();assert.equal(s.root.getElementById('macroChartTitle').textContent,'Rendimiento real');
  s.root.getElementById('macroPeriod').value='24';s.root.getElementById('macroPeriod').dispatchEvent(new s.w.Event('change',{bubbles:true}));assert.equal(s.root.querySelectorAll('#macroTable tbody tr').length,2);
  s.w.document.getElementById('portal').classList.add('hidden');await turn();s.authChange()('SIGNED_OUT');assert.equal(s.root.querySelectorAll('[data-metric]').length,0);
 }finally{s.dom.window.close();}
});
test('hidden portal and absent session make no provider requests',async()=>{
 for(const options of [{hidden:true},{session:false}]){
  const s=setup(fixture(),options);try{await turn();assert.equal(s.calls(),0);}finally{s.dom.window.close();}
 }
});
test('upstream errors render a useful retry state with no invented metrics',async()=>{
 const s=setup(async()=>({ok:false,json:async()=>({message:'Fuente temporalmente no disponible.'})}));try{
  await turn();assert.equal(s.root.querySelectorAll('[data-metric]').length,0);assert.match(s.root.getElementById('macroNotice').textContent,/temporalmente/);assert.match(s.root.getElementById('macroContent').textContent,/Lectura no disponible/);assert.equal(s.root.querySelector('[data-refresh]').disabled,false);
 }finally{s.dom.window.close();}
});

test('Edge gateway handler serves fresh cache, respects a refresh lease and hides environment secrets',async()=>{
 const savedFetch=globalThis.fetch,savedDeno=globalThis.Deno;
 let handler,cache={id:'main',payload:fixture(),refresh_after:new Date(Date.now()+1800000).toISOString(),locked_until:'1970-01-01T00:00:00Z'},calls=[];
 const environment={SUPABASE_URL:'https://test.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'server-secret'};
 globalThis.Deno={env:{toObject:()=>environment,get:key=>environment[key]},serve:fn=>handler=fn};
 globalThis.fetch=async(url,options={})=>{
  calls.push({url,method:options.method||'GET'});
  assert.ok(url.startsWith('https://test.supabase.co/rest/v1/olfx_macro_cache?'));
  if(options.method==='PATCH')return Response.json([]);
  return Response.json([cache]);
 };
 try{
  await import('../supabase/functions/olfx-macro-intelligence/index.ts?macro-test');
  let response=await handler(new Request('https://macro.example',{method:'POST'}));assert.equal(response.status,200);
  let text=await response.text();assert.ok(!text.includes('server-secret'));assert.equal(JSON.parse(text).servedFromCache,true);assert.equal(calls.length,1);
  cache.refresh_after='1970-01-01T00:00:00Z';calls=[];
  response=await handler(new Request('https://macro.example'));const body=await response.json();assert.equal(body.refreshing,true);assert.equal(calls.length,2);
  cache.payload=null;response=await handler(new Request('https://macro.example'));assert.equal(response.status,503);assert.equal((await response.json()).error,'refresh_in_progress');
  response=await handler(new Request('https://macro.example',{method:'OPTIONS'}));assert.equal(response.status,200);assert.equal(response.headers.get('Access-Control-Allow-Origin'),'*');
 }finally{globalThis.fetch=savedFetch;globalThis.Deno=savedDeno;}
});

test('official calendar times honor New York summer/winter and Puerto Rico dates',async()=>{
 const {easternTime,parseICS}=await import('../supabase/functions/olfx-macro-intelligence/calendar.mjs');
 assert.equal(easternTime('20261204T083000'),'2026-12-04T13:30:00.000Z');
 assert.equal(easternTime('20260702T083000'),'2026-07-02T12:30:00.000Z');
 assert.equal(easternTime('20261204T133000Z'),'2026-12-04T13:30:00.000Z');
 assert.equal(easternTime('20261204'),null);
 const text='BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:one\nSUMMARY:Consumer Price Index\nDTSTART;TZID=US-Eastern:20261210T083000\nEND:VEVENT\nBEGIN:VEVENT\nUID:two\nSUMMARY:Employment Situation\nDTSTART;VALUE=DATE:20261204\nEND:VEVENT\nBEGIN:VEVENT\nSUMMARY:Employment Situation\nSTATUS:CANCELLED\nDTSTART:20261204T133000Z\nEND:VEVENT\nEND:VCALENDAR';
 const events=parseICS(text,'BLS','https://www.bls.gov/schedule/news_release/bls.ics',new Date('2026-11-30'));
 assert.equal(events.length,2);assert.equal(events[0].at,'2026-12-10T13:30:00.000Z');assert.equal(events[1].at,null);assert.equal(events[1].day,'2026-12-04');
});
test('terminal switches four views and assets, compares indicators and filters the official agenda',async()=>{
 const payload=fixture(),today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Puerto_Rico'}).format(new Date());
 payload.calendar={checkedAt:new Date().toISOString(),errors:[],events:[{id:'sample',title:'Inflación CPI',importance:'Alto',metric:'cpi',day:today,at:null,source:'BLS',sourceUrl:'https://www.bls.gov/schedule/news_release/bls.ics',why:'Publicación programada',originalTitle:'Consumer Price Index'}]};
 const s=setup(payload);try{
  await turn();assert.equal(s.root.querySelectorAll('[data-tab]').length,4);assert.equal(s.root.querySelectorAll('[data-asset]').length,4);
  s.root.querySelector('[data-asset="NAS100"]').click();assert.match(s.root.querySelector('.assetHero h2').textContent,/NAS100/);
  s.root.querySelector('[data-tab="mercados"]').click();assert.equal(s.root.getElementById('macro-panel-mercados').hidden,false);assert.equal(s.root.getElementById('macro-panel-panorama').hidden,true);assert.equal(s.root.querySelectorAll('.pressure tbody tr').length,3);assert.equal(s.root.querySelectorAll('.scenarioGrid article').length,3);
  s.root.querySelector('[data-tab="historico"]').click();const select=s.root.getElementById('macroCompareB');select.value='real';select.dispatchEvent(new s.w.Event('change',{bubbles:true}));assert.match(s.root.querySelector('.compareLegend').textContent,/Rendimiento real/);
  s.root.querySelector('[data-tab="calendario"]').click();s.root.querySelector('[data-event-filter="today"]').click();assert.equal(s.root.querySelectorAll('.event').length,1);assert.match(s.root.querySelector('.eventTime').textContent,/Hora por confirmar/);assert.ok(s.root.querySelector('.event a').href.startsWith('https://www.bls.gov/'));assert.match(s.root.querySelector('.event details').textContent,/Contexto de la serie \(no resultado del evento\)/);assert.match(s.root.querySelector('.event .eventBias').textContent,/Sin consenso conectado/);assert.equal(s.root.querySelectorAll('.event .eventBiasScenario').length,2);assert.equal(s.root.querySelectorAll('.event .eventBiasChip').length,12);assert.match(s.root.querySelector('.event .eventBiasScenario').textContent,/Posible SHORT/);
  s.root.querySelector('[data-event-filter="tomorrow"]').click();assert.equal(s.root.querySelectorAll('.event').length,0);
 }finally{s.dom.window.close();}
});

test('Fed meeting dates come from its meeting calendar, never daily FRED rate updates',async()=>{
 const {parseFed,loadCalendar}=await import('../supabase/functions/olfx-macro-intelligence/calendar.mjs');
 const html='<h4>2026 FOMC Meetings</h4><div class="fomc-meeting__month"><strong>December</strong></div><div class="fomc-meeting__date">8-9*</div>';
 const now=new Date('2026-11-30T12:00:00Z');assert.equal(parseFed(html,now)[0].day,'2026-12-09');assert.equal(parseFed(html,now)[0].at,null);
 const previous=globalThis.fetch;globalThis.fetch=async url=>String(url).includes('federalreserve')?new Response(html):String(url).includes('stlouisfed')?Response.json({release_dates:[{release_id:101,release_name:'FOMC Press Release',date:'2026-12-01'},{release_id:101,release_name:'FOMC Press Release',date:'2026-12-02'}]}):new Response('BEGIN:VCALENDAR\nEND:VCALENDAR');
 try{const result=await loadCalendar('test-key',now);assert.equal(result.events.length,1);assert.equal(result.events[0].source,'Fed');assert.equal(result.events[0].day,'2026-12-09');}finally{globalThis.fetch=previous;}
});
test('primary official schedules suppress conflicting secondary FRED dates',async()=>{
 const {loadCalendar}=await import('../supabase/functions/olfx-macro-intelligence/calendar.mjs');const saved=globalThis.fetch;
 globalThis.fetch=async url=>String(url).includes('federalreserve')?new Response('<h4>2026 FOMC Meetings</h4>'):String(url).includes('stlouisfed')?Response.json({release_dates:[{release_id:10,release_name:'Consumer Price Index',date:'2026-12-17'}]}):String(url).includes('bls.gov')?new Response('BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:primary\nSUMMARY:Consumer Price Index\nDTSTART:20261210T133000Z\nEND:VEVENT\nEND:VCALENDAR'):new Response('BEGIN:VCALENDAR\nEND:VCALENDAR');
 try{const d=await loadCalendar('test-key',new Date('2026-11-30'));assert.equal(d.events.length,1);assert.equal(d.events[0].day,'2026-12-10');assert.equal(d.events[0].source,'BLS');}finally{globalThis.fetch=saved;}
});

test('research hero changes actual series and supports keyboard exploration and scenario navigation',async()=>{
 const s=setup(fixture());try{
  await turn();assert.ok(s.root.getElementById('macroHeroChart'));assert.equal(s.root.querySelectorAll('.sparkline').length,8);
  s.root.querySelector('[data-hero-series="treasury"]').click();assert.match(s.root.querySelector('.instrumentQuote p').textContent,/Treasury/);
  const plot=s.root.querySelector('[data-hero-plot]');plot.dispatchEvent(new s.w.KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}));
  assert.match(s.root.getElementById('macroHeroTooltip').textContent,/2026/);assert.match(s.root.getElementById('macroHeroTooltip').textContent,/2\.00/);
  plot.dispatchEvent(new s.w.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));assert.match(s.root.getElementById('macroHeroTooltip').textContent,/3\.00/);
  s.root.querySelector('[data-open-market]').click();assert.equal(s.root.getElementById('macro-panel-mercados').hidden,false);
  const nav=s.root.querySelector('[data-tab="mercados"]');nav.dispatchEvent(new s.w.KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));assert.equal(s.root.getElementById('macro-panel-historico').hidden,false);
 }finally{s.dom.window.close();}
});

test('missing annual base uses two consecutive monthly rates and never invents the annual value',()=>{
 const now=new Date('2026-11-30T12:00:00Z');
 const points=[{date:'2025-08-01',value:100},{date:'2025-09-01',value:101},{date:'2026-08-01',value:103},{date:'2026-09-01',value:105},{date:'2026-10-01',value:106}];
 const cpi=inflationMetric('cpi',points,'BLS','CPI',now),core=inflationMetric('core',points,'BLS','CORE',now);
 assert.equal(cpi.date,'2026-09-01');assert.equal(cpi.latestDate,'2026-10-01');assert.equal(cpi.comparisonGap,true);assert.equal(cpi.stale,true);
 assert.equal(cpi.monthly.date,'2026-10-01');assert.equal(cpi.monthly.stale,false);
 const other=[{id:'real',value:2.7,delta:.03,stale:false},{id:'unemployment',value:4.1,delta:0,stale:false},{id:'payrolls',value:165,delta:30,stale:false}];
 const result=outlook([cpi,core,...other]);assert.equal(result.coverage,3);assert.equal(result.inflationBasis,'mom');assert.equal(result.direction,0);assert.match(result.inflationNote,/sin ajuste estacional/);
 assert.equal(cpi.history.some(p=>p.date==='2026-10-01'),false);
 for(const invalid of [{...cpi,retained:true},{...cpi,monthly:{...cpi.monthly,stale:true}},{...cpi,monthly:{...cpi.monthly,previousDate:'2026-08-01'}},{...cpi,monthly:{...cpi.monthly,date:'2026-09-01'}}])assert.equal(outlook([invalid,core,...other]).coverage,2);
 const restored=points.concat([{date:'2025-10-01',value:102}]).sort((a,b)=>a.date.localeCompare(b.date));
 const annual=outlook([inflationMetric('cpi',restored,'BLS','CPI',now),inflationMetric('core',restored,'BLS','CORE',now),...other]);assert.equal(annual.inflationBasis,'yoy');assert.equal(annual.inflationNote,'');
});

test('calendar and next-event ribbon hide low and unknown impact and order medium before later high',async()=>{
 const data=fixture(),day=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Puerto_Rico'}).format(new Date());
 const base={day,at:null,metric:'cpi',source:'BLS',sourceUrl:'https://www.bls.gov/schedule/news_release/bls.ics',why:'Publicación programada',originalTitle:'Official release'};
 data.calendar={checkedAt:new Date().toISOString(),errors:[],events:[{...base,id:'high',title:'CPI alto',importance:'Alto',day:'2099-12-31'},{...base,id:'low',title:'No mostrar baja',importance:'Bajo'},{...base,id:'unknown',title:'No mostrar desconocida',importance:'Otro'},{...base,id:'medium',title:'PPI medio',importance:'Medio'}]};
 const s=setup(data);try{
  await turn();assert.match(s.root.getElementById('macroNextNews').textContent,/PPI medio/);assert.ok(s.root.getElementById('macroNextNews').classList.contains('impactMedium'));
  s.root.querySelector('[data-tab="calendario"]').click();assert.equal(s.root.querySelectorAll('.event').length,2);assert.equal(s.root.querySelectorAll('.event.impactHigh').length,1);assert.equal(s.root.querySelectorAll('.event.impactMedium').length,1);
  assert.doesNotMatch(s.root.textContent,/No mostrar/);assert.match(s.root.querySelector('.agendaOverview').textContent,/2/);
  s.root.querySelector('[data-event-filter="today"]').click();assert.equal(s.root.querySelectorAll('.event').length,1);assert.ok(s.root.querySelector('.event.impactMedium'));
 }finally{s.dom.window.close();}
});
test('leaving during session lookup prevents a late macro request',async()=>{
 const s=setup(fixture(),{hidden:true});try{
  let resolve;s.w.supabaseClient.auth.getSession=()=>new Promise(r=>{resolve=r;});
  s.w.document.getElementById('portal').classList.remove('hidden');
  s.w.dispatchEvent(new s.w.CustomEvent('olon:pagechange',{detail:{id:'macroIntelligencePage'}}));await turn();
  s.w.document.getElementById('macroIntelligencePage').classList.add('hidden');
  s.w.dispatchEvent(new s.w.CustomEvent('olon:pagechange',{detail:{id:'dashboard'}}));
  resolve({data:{session:{access_token:'test-session'}}});await turn();
  assert.equal(s.calls(),0);
 }finally{s.dom.window.close();}
});
