const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM}=require('jsdom');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const id='10000000-0000-0000-0000-000000000002';
async function setup(){
 const source=fs.readFileSync('index.html','utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
 const dom=new JSDOM(source,{url:'https://portal.example',runScripts:'outside-only'}),w=dom.window;
 const student={id,role:'student',status:'active',full_name:'Estudiante de prueba',email:'member@example.com',market_data_enabled:false,copy_trade_enabled:false};
 let fail=false;const writes=[];
 w.currentUser={role:'admin',status:'active'};w.isAdminUser=u=>u?.role==='admin';
 w.supabaseClient={from:table=>{
  let patch=null;
  const query={select:()=>query,eq:()=>query,order:async()=>({data:[{...student}],error:null}),update:value=>{patch=value;return query;},maybeSingle:async()=>{
   writes.push(patch);if(fail)return {data:null,error:{message:'Permission denied'}};
   Object.assign(student,patch);return {data:{...student},error:null};
  }};return query;
 }};
 w.eval(fs.readFileSync('admin-workspace.js','utf8'));
 await w.olonAdmin.refresh();
 return {dom,w,student,writes,reject:()=>{fail=true;},close:()=>dom.window.close()};
}
test('desktop and mobile switches save both activation and deactivation and retain the server state',async()=>{
 const s=await setup();try{
  const buttons=()=>[...s.w.document.querySelectorAll('[data-market-student]')];
  assert.equal(buttons().length,2);assert.ok(buttons().every(b=>b.getAttribute('aria-checked')==='false'));
  buttons()[0].click();await tick();await tick();assert.equal(s.student.market_data_enabled,true);assert.ok(buttons().every(b=>b.getAttribute('aria-checked')==='true'&&!b.disabled));
  buttons()[1].click();await tick();await tick();assert.equal(s.student.market_data_enabled,false);assert.deepEqual(s.writes.map(p=>p.market_data_enabled),[true,false]);
  await s.w.olonAdmin.refresh();assert.ok(buttons().every(b=>b.getAttribute('aria-checked')==='false'));
 }finally{s.close();}
});
test('a rejected save restores both switches and reports the error',async()=>{
 const s=await setup();try{
  s.reject();s.w.document.querySelector('[data-market-student]').click();await tick();await tick();
  assert.equal(s.student.market_data_enabled,false);assert.ok([...s.w.document.querySelectorAll('[data-market-student]')].every(b=>b.getAttribute('aria-checked')==='false'&&!b.disabled));
  assert.match(s.w.document.getElementById('adminActionFeedback').textContent,/No se pudo guardar/);
 }finally{s.close();}
});
test('student sessions cannot use the administrator control',async()=>{
 const s=await setup();try{s.w.currentUser={role:'student',status:'active'};s.w.document.querySelector('[data-market-student]').click();await tick();assert.equal(s.writes.length,0);}finally{s.close();}
});
test('Copy Trade switches activate and deactivate separately from Market Data on desktop and mobile',async()=>{
 const s=await setup();try{
  const buttons=()=>[...s.w.document.querySelectorAll('[data-copy-student]')];
  assert.equal(buttons().length,2);assert.ok(buttons().every(b=>b.getAttribute('aria-checked')==='false'));
  buttons()[0].click();await tick();await tick();assert.equal(s.student.copy_trade_enabled,true);
  assert.equal(s.student.market_data_enabled,false);
  assert.ok(buttons().every(b=>b.getAttribute('aria-checked')==='true'&&!b.disabled));
  buttons()[1].click();await tick();await tick();assert.equal(s.student.copy_trade_enabled,false);
  assert.deepEqual(s.writes.map(p=>p.copy_trade_enabled),[true,false]);
 }finally{s.close();}
});
test('failed Copy Trade permission writes restore switches and students cannot grant access',async()=>{
 const s=await setup();try{
  s.reject();s.w.document.querySelector('[data-copy-student]').click();await tick();await tick();
  assert.equal(s.student.copy_trade_enabled,false);
  assert.ok([...s.w.document.querySelectorAll('[data-copy-student]')].every(b=>b.getAttribute('aria-checked')==='false'&&!b.disabled));
  const writes=s.writes.length;s.w.currentUser={role:'student',status:'active'};
  s.w.document.querySelector('[data-copy-student]').click();await tick();assert.equal(s.writes.length,writes);
 }finally{s.close();}
});
