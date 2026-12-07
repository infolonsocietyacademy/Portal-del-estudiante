const {test}=require('node:test');const assert=require('node:assert/strict');const {JSDOM}=require('jsdom');const fs=require('node:fs');
test('Challenge controls bind on the real portal markup without missing or duplicate IDs',()=>{const html=fs.readFileSync('index.html','utf8'),dom=new JSDOM(html,{runScripts:'outside-only',url:'https://portal.example/'});try{dom.window.eval('let currentUser=null;');assert.doesNotThrow(()=>dom.window.eval(fs.readFileSync('challenge/challenge.js','utf8')));const ids=[...dom.window.document.querySelectorAll('[id^="ch-"]')].map(e=>e.id);assert.equal(ids.length,new Set(ids).size);assert.ok(dom.window.document.querySelector('[data-page="olfxChallengePage"]'));assert.ok(dom.window.document.querySelector('[data-page="olfxChallengeAdminPage"]'));assert.equal(dom.window.document.getElementById('ch-import').querySelector('input[type=file]').accept,'.xlsx');}finally{dom.window.close();}});
test('observer sees the follow-up list instead of a personal Axi linking requirement',async()=>{
 const dom=new JSDOM(fs.readFileSync('index.html','utf8'),{runScripts:'outside-only',url:'https://portal.example/'}),w=dom.window;
 const comp={id:'20000000-0000-4000-8000-000000000001',name:'OLFX Challenge · QA',active:false,starts_at:'2026-12-07T00:00:00-04:00',ends_at:'2026-12-12T00:00:00-04:00',tiers:[{percent:250,prize:85},{percent:500,prize:150},{percent:1000,prize:300}]};
 const payload={observer_access:true,competitions:[comp],selected:comp.id,accounts:[],profile:{full_name:'Observer QA'},connector:{last_success:null},followup:{participant_count:1,public_alias_count:1,pending_rows:0,preview:true,milestones:[{percent:250,reached:1}],rows:[{alias:'Alias autorizado',percent:320,prize:85,next_percent:500,remaining_percent:180}]}};
 try{
  w.currentUser={id:'qa-observer',role:'student'};w.isAdminUser=()=>false;
  w.supabaseClient={auth:{getSession:async()=>({data:{session:{}}})},functions:{invoke:async()=>({data:payload})},channel:()=>({on(){return this},subscribe(){return this}}),removeChannel:async()=>{}};
  w.eval(fs.readFileSync('challenge/challenge.js','utf8'));
  w.document.getElementById('portal').classList.remove('hidden');w.document.getElementById('olfxChallengePage').classList.remove('hidden');w.document.getElementById('ch-refresh').click();
  await new Promise(resolve=>setImmediate(resolve));
  const panel=w.document.getElementById('ch-observer');assert.equal(panel.hidden,false);assert.match(panel.textContent,/Alias autorizado/);assert.match(panel.textContent,/180%/);assert.match(panel.textContent,/Vista previa/);assert.equal(w.document.getElementById('ch-content').hidden,true);assert.equal(w.document.getElementById('ch-link').closest('article').hidden,true);
 }finally{w.close();}
});

test('admin editor loads inclusive dates, starts new drafts and restores archived Challenges',async()=>{
 const dom=new JSDOM(fs.readFileSync('index.html','utf8'),{runScripts:'outside-only',url:'https://portal.example/'}),w=dom.window,doc=w.document;
 const comp={...{id:'20000000-0000-4000-8000-000000000001',name:'Challenge de prueba',active:false,starts_at:'2026-12-07T04:00:00Z',ends_at:'2026-12-12T04:00:00Z',gold:'#d6b66d',emerald:'#20b88a',tiers:[{percent:250,prize:85}],prize_mode:'highest'}};
 const requests=[];const payload=()=>({competitions:[{...comp}],selected:comp.id,connector:{mode:'excel'},accounts:[],participants:[],users:[],ledger:[],imports:[]});
 try{w.currentUser={id:'qa-admin'};w.isAdminUser=()=>true;w.confirm=()=>true;w.supabaseClient={auth:{getSession:async()=>({data:{session:{}}})},functions:{invoke:async(name,{body})=>{requests.push(body);if(body.action==='delete')comp.deleted_at=new Date().toISOString();if(body.action==='restore')comp.deleted_at=null;return {data:['delete','restore','save'].includes(body.action)?{ok:true,challenge_id:comp.id}:payload()};}},channel:()=>({on(){return this},subscribe(){return this}}),removeChannel:async()=>{}};
 w.eval(fs.readFileSync('challenge/calendar.js','utf8'));w.eval(fs.readFileSync('challenge/challenge.js','utf8'));doc.getElementById('portal').classList.remove('hidden');doc.getElementById('olfxChallengeAdminPage').classList.remove('hidden');await new Promise(setImmediate);
 const form=doc.getElementById('ch-config');assert.equal(form.elements.from_date.value,'2026-12-07');assert.equal(form.elements.to_date.value,'2026-12-11');
 doc.getElementById('ch-new').click();assert.equal(form.elements.name.value,'');assert.equal(form.elements.active.checked,false);assert.equal(doc.getElementById('ch-delete').hidden,true);
 doc.getElementById('ch-admin-select').value=comp.id;doc.getElementById('ch-admin-select').dispatchEvent(new w.Event('change'));await new Promise(setImmediate);
 doc.getElementById('ch-delete').click();await new Promise(setImmediate);assert.ok(requests.find(r=>r.action==='delete'));assert.equal(form.elements.name.disabled,true);assert.equal(doc.getElementById('ch-restore').hidden,false);
 doc.getElementById('ch-restore').click();await new Promise(setImmediate);assert.ok(requests.find(r=>r.action==='restore'));assert.equal(form.elements.name.disabled,false);
 }finally{w.close();}
});
