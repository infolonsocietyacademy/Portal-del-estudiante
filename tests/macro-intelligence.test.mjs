import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {JSDOM} from 'jsdom';
import {blsPoints,fredPoints,transform,metric,outlook} from '../supabase/functions/olfx-macro-intelligence/core.mjs';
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
  const input=[['cpi',3,.2],['core',3,.1],['real',2,.03],['unemployment',4.1,0],['payrolls',165,30]].map(([id,value,delta])=>({id,value,delta,stale:false}));
  assert.equal(outlook(input).direction,1);
  input[2].delta=-.03;assert.equal(outlook(input).direction,0);
  input[2].stale=true;assert.equal(outlook(input).coverage,2);assert.equal(outlook(input).direction,0);
  assert.equal('confidence' in outlook(input),false);
});

function fixture(){
  const metrics=['cpi','core','unemployment','payrolls','fed','treasury','real','curve'].map(id=>metric(id,[{date:'2026-10-01',value:2},{date:'2026-11-01',value:3}],['cpi','core','unemployment','payrolls'].includes(id)?'BLS':'FRED',id));
  return {metrics,outlook:outlook(metrics),errors:[],providers:{bls:'ok',fred:'ok'},checkedAt:new Date().toISOString(),nextCheckAt:new Date(Date.now()+1800000).toISOString()};
}
function setup(response,{session=true,hidden=false}={}){
  const section=fs.readFileSync('index.html','utf8').match(/<section id="macroIntelligencePage"[\s\S]*?<\/section>/)[0];
  const dom=new JSDOM(`<main id="portal" class="${hidden?'hidden':''}">${section}</main>`,{runScripts:'outside-only',url:'https://portal.example'}),w=dom.window;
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
  s.root.getElementById('macroPeriod').value='24';s.root.getElementById('macroPeriod').dispatchEvent(new s.w.Event('change',{bubbles:true}));assert.equal(s.root.querySelectorAll('tbody tr').length,2);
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
