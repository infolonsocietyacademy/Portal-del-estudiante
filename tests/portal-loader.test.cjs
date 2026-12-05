const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('script.js','utf8');
function harness(){
  let open=false;
  const loader={hidden:false,dataset:{}},auth={inert:false},status={};
  const portal={classList:{contains:()=>!open}};
  const elements={olonLoader:loader,auth,portal,portalLoaderStatus:status};
  const context={$:id=>elements[id],document:{getElementById:id=>elements[id],body:{classList:{contains:()=>false}}},setTimeout:()=>1,clearTimeout:()=>{}};
  vm.createContext(context);
  vm.runInContext(source.slice(source.indexOf('let olonLoaderTimeout='),source.indexOf('// Totales públicos')),context);
  return {context,loader,auth,setOpen:()=>{open=true}};
}
test('dismissed startup splash cannot reopen on background recovery',()=>{
  const h=harness();h.context.showPortalLoader('Startup');assert.equal(h.loader.hidden,false);
  h.context.hidePortalLoader();h.context.showPortalLoader('Background retry');
  assert.equal(h.loader.hidden,true);assert.equal(h.auth.inert,false);
});
test('explicit sign-in may show loading after startup has finished',()=>{
  const h=harness();h.context.showPortalLoader('Startup');h.context.hidePortalLoader();
  h.context.showPortalLoader('Sign in',{signIn:true});assert.equal(h.loader.hidden,false);
});
test('open portal never permits splash reappearance',()=>{
  const h=harness();h.context.hidePortalLoader();h.setOpen();
  h.context.showPortalLoader('Refresh');h.context.showPortalLoader('Sign in',{signIn:true});
  assert.equal(h.loader.hidden,true);assert.equal(h.auth.inert,false);
});
