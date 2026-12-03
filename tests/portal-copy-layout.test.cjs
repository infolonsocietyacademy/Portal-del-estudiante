const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM}=require('jsdom');
function harness(){
 const dom=new JSDOM(fs.readFileSync('index.html','utf8'),{url:'https://qa.invalid/',runScripts:'outside-only',pretendToBeVisual:true});
 const w=dom.window,d=w.document;
 w.olonMtRecords={linked:()=>false};
 const nodes={canvas:d.querySelector('#balanceChart'),license:d.querySelector('#olonLicenseCode'),login:d.querySelector('#loginCode'),signup:d.querySelector('#signupEmail'),goal:d.querySelector('#monthlyGoalInput')};
 for(const file of ['terminal-workspace.js','student-dashboard.js','portal-copy-layout.js'])w.eval(fs.readFileSync(file,'utf8'));
 d.dispatchEvent(new w.Event('DOMContentLoaded'));
 return {dom,w,d,nodes};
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
test('entry retains the original login and registration fields and handlers',()=>{
 const q=harness();try{
  assert.equal(q.d.querySelector('#auth .ctInspector #loginCode'),q.nodes.login);
  assert.equal(q.d.querySelector('#auth .ctInspector #signupEmail'),q.nodes.signup);
  assert.equal(q.d.querySelector('#loginSubmitBtn').getAttribute('onclick'),'login()');
  assert.equal(q.d.querySelector('#signupSubmitBtn').getAttribute('onclick'),'signup()');
  assert.equal(q.d.querySelectorAll('#auth>.ctSidebar').length,1);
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
  assert.equal(q.d.querySelectorAll('#auth>.ctSidebar').length,1);
  const dashboard=q.d.getElementById('dashboard');dashboard.classList.add('hidden');
  q.w.dispatchEvent(new q.w.CustomEvent('olon:pagechange',{detail:{id:'historial'}}));
  assert.equal(dashboard.classList.contains('hidden'),true);
  assert.equal(q.d.querySelector('.portalCopyHeadingAction').hidden,true);
  assert.equal(q.d.getElementById('portal').classList.contains('hidden'),true);
 }finally{q.w.close();}
});
