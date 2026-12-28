const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');
const source=fs.readFileSync('olon-own-connect.js','utf8');
const start=source.indexOf('function initialHistoryPending('),end=source.indexOf('function renderConnectMonitor()',start);
assert.ok(start>=0&&end>start);const context={};vm.runInNewContext(source.slice(start,end),context);
const base={id:'a',status:'active',last_sync_at:'2026-12-27T20:00:00Z',backfill_done:true,is_primary:false,last_error:null};
test('secondary accounts reach the same completed stage as the first',()=>{assert.equal(context.connectProgress(base).stage,4);assert.equal(context.connectProgress(base).available,true);});
test('cold history error means verified identity and pending history, not invalid credentials',()=>{const a={...base,last_sync_at:null,backfill_done:false,status:'error',last_error:'AXI oficial: historial completo no disponible tras espera; datos anteriores conservados'};const p=context.connectProgress(a);assert.equal(p.stage,2);assert.equal(p.historyPending,true);assert.equal(p.failure,false);assert.equal(p.available,false);});
test('real access errors still require review',()=>{const p=context.connectProgress({...base,last_sync_at:null,backfill_done:false,status:'error',last_error:'MT5 no pudo iniciar sesión'});assert.equal(p.stage,1);assert.equal(p.failure,true);});
test('queued cold history is pending without declaring completed trades',()=>{const p=context.connectProgress({...base,last_sync_at:null,backfill_done:false,status:'waiting',last_error:'AXI oficial: historial completo no disponible tras espera; datos anteriores conservados'});assert.equal(p.stage,2);assert.equal(p.running,true);assert.equal(p.available,false);});
