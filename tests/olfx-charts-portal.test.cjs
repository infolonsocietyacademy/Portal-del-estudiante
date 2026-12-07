const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom');
function setup(){
 const html=fs.readFileSync('index.html','utf8'),section=html.match(/<section id="propTraderzPage"[\s\S]*?<\/section>/)[0];
 const dom=new JSDOM('<main id="portal">'+section+'</main>',{url:'https://portal.example/index.html',runScripts:'outside-only'}),w=dom.window;let allowed=true;
 w.olfxMarketAccess={allowed:()=>allowed};w.document.getElementById('propTraderzPage').classList.remove('hidden');
 w.eval(fs.readFileSync('charts/portal.js','utf8'));
 return {w,dom,frame:w.document.getElementById('olfxChartsFrame'),panel:w.document.getElementById('olfxChartsPanel'),allow:value=>allowed=value};
}
test('Charts is an internal Market Data tab with lazy frame; view switch and access revocation unload it',()=>{
 const q=setup();try{
 assert.equal(q.frame.hasAttribute('src'),false);
 q.w.dispatchEvent(new q.w.CustomEvent('olfx:market-view',{detail:{view:'charts'}}));assert.equal(q.panel.hidden,false);assert.equal(q.frame.getAttribute('src'),'./charts.html?embedded=1');
 q.w.dispatchEvent(new q.w.CustomEvent('olfx:market-view',{detail:{view:'levels'}}));assert.equal(q.panel.hidden,true);assert.equal(q.frame.hasAttribute('src'),false);
 q.w.dispatchEvent(new q.w.CustomEvent('olfx:market-view',{detail:{view:'charts'}}));q.allow(false);q.w.dispatchEvent(new q.w.Event('olfx:market-access'));assert.equal(q.frame.hasAttribute('src'),false);
 }finally{q.dom.window.close();}
});
test('Charts has no separate sidebar entry and is excluded from admin navigation',()=>{
 const html=fs.readFileSync('index.html','utf8');assert.match(html,/data-gex-view="charts"/);assert.doesNotMatch(html,/<a class="portalNavLink" href="\.\/charts.html"/);
 assert.doesNotMatch(fs.readFileSync('admin-shell.js','utf8'),/market=charts#charts-admin/);
});
test('iframe height changes are bounded, deduplicated, authenticated and ignored in fullscreen',()=>{
 const q=setup();try{
  q.w.dispatchEvent(new q.w.CustomEvent('olfx:market-view',{detail:{view:'charts'}}));
  const send=(height,origin='https://portal.example',source=q.frame.contentWindow)=>q.w.dispatchEvent(new q.w.MessageEvent('message',{origin,source,data:{type:'olfx:charts-size',height}}));
  send(1500,'https://foreign.example');assert.equal(q.frame.style.height,'');
  send(1500);assert.equal(q.frame.style.height,'1500px');
  send(1501);assert.equal(q.frame.style.height,'1500px');
  q.w.dispatchEvent(new q.w.MessageEvent('message',{origin:'https://portal.example',source:q.frame.contentWindow,data:{type:'olfx:charts-fullscreen',active:true}}));
  send(600);assert.equal(q.frame.style.height,'1500px');
  q.w.dispatchEvent(new q.w.MessageEvent('message',{origin:'https://portal.example',source:q.frame.contentWindow,data:{type:'olfx:charts-fullscreen',active:false}}));
  send(20000);assert.equal(q.frame.style.height,'12000px');
  send(NaN);assert.equal(q.frame.style.height,'12000px');
  q.w.dispatchEvent(new q.w.CustomEvent('olfx:market-view',{detail:{view:'levels'}}));
  assert.equal(q.frame.style.height,'');assert.equal(q.w.document.body.classList.contains('chartsPortalFullscreen'),false);
 }finally{q.dom.window.close();}
});

test('admin mode does not load the student charts frame even on a direct view event',()=>{
 const q=setup();try{
  q.w.document.getElementById('portal').classList.add('admin-mode');
  q.w.dispatchEvent(new q.w.CustomEvent('olfx:market-view',{detail:{view:'charts'}}));
  assert.equal(q.panel.hidden,true);
  assert.equal(q.frame.hasAttribute('src'),false);
 }finally{q.dom.window.close();}
});
