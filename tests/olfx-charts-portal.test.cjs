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
test('Charts has no separate sidebar entry and administration targets the integrated view',()=>{
 const html=fs.readFileSync('index.html','utf8');assert.match(html,/data-gex-view="charts"/);assert.doesNotMatch(html,/<a class="portalNavLink" href="\.\/charts.html"/);
 assert.match(fs.readFileSync('admin-shell.js','utf8'),/href:"\.\/index.html\?market=charts#charts-admin"/);
});
