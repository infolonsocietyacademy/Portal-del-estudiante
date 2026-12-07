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
