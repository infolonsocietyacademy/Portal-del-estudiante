const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const connector=fs.readFileSync('olon-own-connect.js','utf8');
const dashboard=fs.readFileSync('student-dashboard.js','utf8');

function harness({hidden=false,busy=false}={}){
 const page={classList:{contains:()=>hidden}};
 let scrolled=0,monitored=0;
 const form={hidden:true,scrollIntoView(){scrolled++}};
 const steps={hidden:true},add={hidden:false,textContent:'Agregar'};
 const nodes={metaapiAccountsPage:page,metaapiConnectForm:form,metaapiAddAccount:add};
 const context={window:{},PAGE:'metaapiAccountsPage',$:id=>nodes[id],qs:()=>steps,busy,addingAccount:false,cpTarget:'old',cpError:true,renderConnectMonitor(){monitored++}};
 const start=connector.indexOf('window.olonOpenMt5Registration=()=>{');
 const end=connector.indexOf('// Read-only, authenticated status',start);
 assert.ok(start>=0&&end>start);
 vm.runInNewContext(connector.slice(start,end),context);
 return {context,form,steps,add,scrolled:()=>scrolled,monitored:()=>monitored};
}
test('summary opens actual MT5 registration, including a second account',()=>{
 const h=harness();
 assert.equal(h.context.window.olonOpenMt5Registration(),true);
 assert.equal(h.form.hidden,false);
 assert.equal(h.steps.hidden,false);
 assert.equal(h.context.addingAccount,true);
 assert.equal(h.context.cpTarget,null);
 assert.equal(h.context.cpError,false);
 assert.equal(h.add.textContent,'Cancelar nueva conexión');
 assert.equal(h.scrolled(),1);
 assert.equal(h.monitored(),1);
});
test('registration shortcut respects hidden pages and an in-progress request',()=>{
 for(const args of [{hidden:true},{busy:true}]){
  const h=harness(args);
  assert.equal(h.context.window.olonOpenMt5Registration(),false);
  assert.equal(h.form.hidden,true);
  assert.equal(h.context.addingAccount,false);
  assert.equal(h.monitored(),0);
 }
});
test('dashboard route navigates before opening the form and requires the MT5 shortcut',()=>{
 const start=dashboard.indexOf('dashboard.addEventListener("click",event=>{');
 const end=dashboard.indexOf('window.olonStudentSummary=',start);
 assert.ok(start>=0&&end>start);
 let listener;
 const calls=[];
 const sandbox={dashboard:{addEventListener(_name,fn){listener=fn;}},document:{querySelector:()=>({})},window:{showPage:page=>calls.push(page),olonOpenMt5Registration:()=>calls.push('registration')}};
 vm.runInNewContext(dashboard.slice(start,end),sandbox);
 listener({target:{closest:()=>({dataset:{summaryGoto:'metaapiAccountsPage',openMt5Registration:'true'}})}});
 assert.deepEqual(calls,['metaapiAccountsPage','registration']);
 calls.length=0;
 listener({target:{closest:()=>({dataset:{summaryGoto:'comparacion'}})}});
 assert.deepEqual(calls,['comparacion']);
});
