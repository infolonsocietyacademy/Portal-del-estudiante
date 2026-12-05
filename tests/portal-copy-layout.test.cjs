const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM}=require('jsdom');
function harness(width=1280,admin=false){
 const dom=new JSDOM(fs.readFileSync('index.html','utf8'),{url:'https://qa.invalid/',runScripts:'outside-only',pretendToBeVisual:true});
 const w=dom.window,d=w.document;
 Object.defineProperty(w,'innerWidth',{value:width,writable:true});
 const media=[];
 w.matchMedia=query=>{
  const limit=Number(query.match(/max-width:\s*(\d+)px/)?.[1]);
  const listeners=[];
  const value={matches:w.innerWidth<=limit,limit,addEventListener:(event,fn)=>listeners.push(fn),listeners};media.push(value);return value;
 };
 w.HTMLElement.prototype.scrollIntoView=function(){};
 if(admin){
  w.currentUser={id:'qa-admin',role:'admin',status:'active'};w.isAdminUser=u=>u?.role==='admin';
  w.showPage=id=>d.querySelectorAll('.page').forEach(el=>el.classList.toggle('hidden',el.id!==id));
  d.getElementById('portal').classList.add('admin-mode');w.showPage('admin');
  w.eval(fs.readFileSync('admin-shell.js','utf8'));
 }
 w.olonMtRecords={linked:()=>false};
 const nodes={canvas:d.querySelector('#balanceChart'),license:d.querySelector('#olonLicenseCode'),login:d.querySelector('#loginCode'),signup:d.querySelector('#signupEmail'),goal:d.querySelector('#monthlyGoalInput')};
 for(const file of ['terminal-workspace.js','student-dashboard.js','portal-copy-layout.js'])w.eval(fs.readFileSync(file,'utf8'));
 d.dispatchEvent(new w.Event('DOMContentLoaded'));
 return {dom,w,d,nodes,resize(next){
  w.innerWidth=next;const changed=[];
  for(const value of media){const matches=next<=value.limit;if(matches!==value.matches)changed.push(value);value.matches=matches;}
  for(const value of changed)for(const fn of value.listeners)fn({matches:value.matches});
  w.dispatchEvent(new w.Event('resize'));
 }};
}
test('Copy Engine layout preserves live metric roots, canvas and account controls',()=>{
 const q=harness();try{
  assert.equal(q.d.querySelector('#dashboard .ctLayout .ctWorkspace #balanceChart'),q.nodes.canvas);
  assert.equal(q.d.querySelector('#dashboard .ctInspector #olonLicenseCode'),q.nodes.license);
  assert.equal(q.d.querySelector('#dashboard .ctInspector #monthlyGoalInput'),q.nodes.goal);
  assert.equal(q.d.querySelector('#olonSummaryKPIs [data-kpi-source=mBalance]').closest('#dashboard'),q.d.getElementById('dashboard'));
  assert.equal(q.d.querySelectorAll('#olonSummaryKPIs').length,1);
  q.w.olonStudentSummary.setConnectionState(false);
  for(const value of q.d.querySelectorAll('#olonSummaryKPIs [data-kpi-source]'))assert.equal(value.textContent,'—');
 }finally{q.w.close();}
});
test('mobile puts access and account controls ahead of the chart without losing their values',()=>{
 const q=harness(390);try{
  const workspace=q.d.querySelector('.portalCopyWorkspace'),account=q.d.getElementById('olonSummaryMT5'),license=q.d.getElementById('vipPayment');
  const children=[...workspace.children];
  assert.ok(children.indexOf(account)<children.indexOf(q.d.getElementById('olonSummaryGrowth')));
  assert.ok(children.indexOf(license)<children.indexOf(q.d.getElementById('olonSummaryGrowth')));
  assert.equal(q.d.querySelector('.portalCopyAccountDetails').open,false);
  q.nodes.license.value='OLFX-30D-EXAMPLE';q.nodes.login.value='qa@example.invalid';
  assert.equal(q.d.querySelector('.homeShell').firstElementChild.id,'homeAccess');
  q.resize(1280);
  assert.equal(q.d.querySelector('.portalCopyInspector #olonLicenseCode'),q.nodes.license);
  assert.equal(q.nodes.license.value,'OLFX-30D-EXAMPLE');assert.equal(q.nodes.login.value,'qa@example.invalid');
  assert.equal(q.d.querySelector('.portalCopyAccountDetails').open,true);
  assert.equal(q.d.querySelector('.portalCopyInspector').hidden,false);
  q.resize(390);assert.equal(q.d.querySelector('.portalCopyInspector').hidden,true);
  assert.equal(q.d.querySelectorAll('.portalCopyAccountDetails').length,1);
 }finally{q.w.close();}
});
test('admin header and bottom bar open and close the administrative menu',()=>{
 const q=harness(390,true);try{
  const root=q.d.getElementById('olAdminWorkspace');
  q.d.getElementById('mobileMenuToggle').click();
  assert.equal(root.classList.contains('olAdminMenuOpen'),true);
  assert.equal(q.d.getElementById('mobileMenuToggle').getAttribute('aria-controls'),'olAdminSidebar');
  q.d.getElementById('portalMoreToggle').click();
  assert.equal(root.classList.contains('olAdminMenuOpen'),false);
  q.d.getElementById('portalMoreToggle').click();
  q.d.querySelector('.olAdminCloseMenu').click();
  assert.equal(root.classList.contains('olAdminMenuOpen'),false);
  assert.equal(q.d.getElementById('sidebar').classList.contains('open'),false);
 }finally{q.w.close();}
});
test('tablet administration uses the same drawer through the 980px breakpoint',()=>{
 const q=harness(950,true);try{
  q.d.getElementById('mobileMenuToggle').click();
  assert.equal(q.d.getElementById('olAdminWorkspace').classList.contains('olAdminMenuOpen'),true);
  assert.equal(q.d.querySelector('.olAdminMenuToggle').getAttribute('aria-expanded'),'true');
  q.d.querySelector('.olAdminCloseMenu').click();
  assert.equal(q.d.getElementById('olAdminWorkspace').classList.contains('olAdminMenuOpen'),false);
  assert.equal(q.d.querySelector('#sidebar').classList.contains('open'),false);
 }finally{q.w.close();}
});
test('entry retains the original login and registration fields and handlers',()=>{
 const q=harness();try{
  assert.equal(q.d.querySelector('#auth .homeLoginCard #loginCode'),q.nodes.login);
  assert.equal(q.d.querySelector('#auth .homeLoginCard #signupEmail'),q.nodes.signup);
  assert.equal(q.d.querySelector('#loginSubmitBtn').getAttribute('onclick'),'login()');
  assert.equal(q.d.querySelector('#signupSubmitBtn').getAttribute('onclick'),'signup()');
  assert.equal(q.d.querySelectorAll('#auth>.ctSidebar').length,0);
  assert.equal(q.d.querySelectorAll('#auth .olfxCenteredShell #homeAccess').length,1);
  const ids=[...q.d.querySelectorAll('[id]')].map(el=>el.id);
  assert.equal(ids.length,new Set(ids).size);
 }finally{q.w.close();}
});
test('existing summary shortcuts and the new connect button use the original router',()=>{
 const q=harness();try{
  const calls=[];q.w.showPage=(id,button)=>calls.push([id,button]);
  q.d.querySelector('#dashboard [data-summary-goto=historial]').click();
  q.d.querySelector('.portalCopyHeadingAction').click();
  assert.equal(calls[0][0],'historial');assert.equal(calls[1][0],'metaapiAccountsPage');
  assert.equal(calls[1][1],q.d.querySelector('#sidebar [data-page=metaapiAccountsPage]'));
 }finally{q.w.close();}
});
test('layout initialization is idempotent and leaves page visibility to the router',()=>{
 const q=harness();try{
  q.w.eval(fs.readFileSync('portal-copy-layout.js','utf8'));
  assert.equal(q.d.querySelectorAll('#dashboard>.ctLayout').length,1);
  assert.equal(q.d.querySelectorAll('#auth>.ctSidebar').length,0);
  assert.equal(q.d.querySelectorAll('#auth .olfxCenteredShell #homeAccess').length,1);
  const dashboard=q.d.getElementById('dashboard');dashboard.classList.add('hidden');
  q.w.dispatchEvent(new q.w.CustomEvent('olon:pagechange',{detail:{id:'historial'}}));
  assert.equal(dashboard.classList.contains('hidden'),true);
  assert.equal(q.d.querySelector('.portalCopyHeadingAction').hidden,true);
  assert.equal(q.d.getElementById('portal').classList.contains('hidden'),true);
 }finally{q.w.close();}
});
test('quick navigator keeps routes and logout, filters accents and resets on close',async()=>{
 const q=harness(390);try{
  const sidebar=q.d.getElementById('sidebar');
  assert.deepEqual([...sidebar.querySelectorAll('.quickNavCard')].map(x=>x.dataset.page),['dashboard','metaapiAccountsPage','academyClassesPage','comparacion']);
  assert.equal(sidebar.querySelectorAll('[data-page="historial"]').length,1);
  assert.equal(sidebar.querySelector('[data-olon-logout]').getAttribute('onclick'),'logout(event)');
  const input=sidebar.querySelector('input[type="search"]');
  sidebar.classList.add('open');input.value='simulacion';input.dispatchEvent(new q.w.Event('input'));
  assert.equal(sidebar.querySelector('[data-page="copyTradePage"]').classList.contains('quickSearchHidden'),false);
  assert.equal(sidebar.querySelector('[data-page="dashboard"]').classList.contains('quickSearchHidden'),true);
  input.value='zzzz';input.dispatchEvent(new q.w.Event('input'));assert.equal(sidebar.querySelector('.quickSearchEmpty').hidden,false);
  sidebar.classList.remove('open');await Promise.resolve();assert.equal(input.value,'');
  assert.equal(sidebar.querySelector('.quickSearchEmpty').hidden,true);
 }finally{q.w.close();}
});
test('profile greeting replaces the dashboard heading and stays above account panels on resize',()=>{
 const q=harness(390);try{
  const greeting=q.d.getElementById('portalWelcomeCard');
  assert.equal(greeting.closest('.portalPageInfo'),q.d.querySelector('.portalPageInfo'));
  assert.equal(greeting.querySelector('.ctTextButton'),null);
  assert.ok(greeting.querySelector('[data-profile-photo="avatar"]'));
  q.resize(1280);q.resize(390);
  assert.equal(greeting.closest('.portalPageInfo'),q.d.querySelector('.portalPageInfo'));
  assert.equal(q.d.querySelector('#dashboard #olonSummaryMT5'),q.d.getElementById('olonSummaryMT5'));
  q.d.getElementById('dashboard').classList.add('hidden');
  q.w.dispatchEvent(new q.w.CustomEvent('olon:pagechange',{detail:{id:'historial'}}));
  assert.equal(greeting.hidden,true);
  q.d.getElementById('dashboard').classList.remove('hidden');
  q.w.dispatchEvent(new q.w.CustomEvent('olon:pagechange',{detail:{id:'dashboard'}}));
  assert.equal(greeting.hidden,false);
 }finally{q.w.close();}
});
test('menu cover uses saved profile media, opens the existing editor and clears on logout',async()=>{
 const q=harness(390);try{
  const {w,d}=q;
  w.currentUser={id:'cover-owner',full_name:'Nolo'};w.isAdminUser=()=>false;
  w.supabaseClient={from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{display_name:'NoLo PR10',cover_path:'cover-owner/cover/photo.jpg',revision:1}})})})}),storage:{from:()=>({createSignedUrl:async()=>({data:{signedUrl:'https://media.example/own-cover.jpg'}})})}};
  const dialog=d.getElementById('profileDialog');dialog.showModal=()=>dialog.setAttribute('open','');dialog.close=()=>dialog.removeAttribute('open');
  w.eval(fs.readFileSync('profile-settings.js','utf8'));w.olonProfile.start();
  await new Promise(resolve=>setImmediate(resolve));
  const cover=d.querySelector('#sidebar [data-profile-photo="cover"]');
  assert.equal(cover.hidden,false);assert.equal(cover.src,'https://media.example/own-cover.jpg');
  assert.equal(d.getElementById('portalWelcomeText').textContent,'Hola, NoLo PR10');
  d.querySelector('.olfxMenuCoverEdit').click();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(dialog.open,true);
  assert.equal(d.activeElement,d.querySelector('#profileForm input[name="cover"]'));
  w.olonProfile.clear();assert.equal(cover.hidden,true);assert.equal(cover.hasAttribute('src'),false);
 }finally{q.w.close();}
});
