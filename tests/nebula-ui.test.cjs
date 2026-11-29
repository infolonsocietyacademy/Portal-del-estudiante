const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const {JSDOM}=require("jsdom");
const html=fs.readFileSync("index.html","utf8").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"");
const controller=fs.readFileSync("nebula-experience.js","utf8");
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function setup({reduced=false,width=1440}={}){
  const dom=new JSDOM(html,{url:"https://portal.example.test/",runScripts:"outside-only",pretendToBeVisual:true});
  const w=dom.window,d=w.document;
  Object.defineProperty(w,"innerWidth",{value:width,writable:true});
  w.matchMedia=()=>({matches:reduced,addEventListener(){},removeEventListener(){}});
  w.HTMLElement.prototype.scrollIntoView=function(){};
  w.HTMLDialogElement.prototype.showModal=function(){this.setAttribute("open","");};
  w.HTMLDialogElement.prototype.close=function(){this.removeAttribute("open");this.dispatchEvent(new w.Event("close"));};
  w.toggleAuth=mode=>{
    d.getElementById("loginForm").classList.toggle("active",mode==="login");
    d.getElementById("signupForm").classList.toggle("active",mode==="signup");
  };
  d.body.classList.remove("olonMaintenancePending");
  const original={login:d.getElementById("loginCode"),signup:d.getElementById("signupName"),license:d.getElementById("olonLicenseCode"),chart:d.getElementById("balanceChart")};
  w.eval(fs.readFileSync("terminal-workspace.js","utf8"));
  w.eval(fs.readFileSync("student-dashboard.js","utf8"));
  d.dispatchEvent(new w.Event("DOMContentLoaded"));
  w.eval(controller);
  await tick();
  return {w,d,original,close(){w.olonNebula?.destroy();w.close();}};
}
test("NEBULA retains the original brand files, form nodes and one instance of every ID",async()=>{
  const q=await setup();
  try{
    assert.match(q.d.querySelector(".nebulaHeroEmblem img").getAttribute("src"),/assets\/favicon\.png/);
    assert.match(q.d.querySelector(".homeCardMark img").getAttribute("src"),/assets\/logo\.png/);
    assert.equal(q.d.getElementById("loginCode"),q.original.login);
    assert.equal(q.d.getElementById("signupName"),q.original.signup);
    assert.equal(q.d.getElementById("olonLicenseCode"),q.original.license);
    const ids=[...q.d.querySelectorAll("[id]")].map(n=>n.id);
    assert.equal(ids.length,new Set(ids).size);
  }finally{q.close();}
});
test("entry and signup open the existing form in a dismissible modal",async()=>{
  const q=await setup();
  try{
    const dialog=q.d.getElementById("nebulaAccessDialog");
    q.d.querySelector('[data-nebula-auth="login"]').click();
    assert.equal(dialog.open,true);
    assert.equal(q.d.activeElement,q.original.login);
    q.d.querySelector(".nebulaAccessClose").click();
    assert.equal(dialog.open,false);
    q.d.querySelector('[data-nebula-auth="signup"]').click();
    assert.equal(dialog.open,true);
    assert.equal(q.d.getElementById("signupForm").classList.contains("active"),true);
    assert.equal(q.d.activeElement,q.original.signup);
  }finally{q.close();}
});
test("restored authenticated state closes the public access modal",async()=>{
  const q=await setup();
  try{
    q.w.olonNebula.openAccess("login");
    q.d.getElementById("auth").classList.add("hidden");
    await tick();
    assert.equal(q.d.getElementById("nebulaAccessDialog").open,false);
    assert.equal(q.d.body.classList.contains("nebulaAccessOpen"),false);
  }finally{q.close();}
});
test("the intro can be skipped and reduced motion starts without an animation",async()=>{
  const q=await setup();
  try{
    assert.equal(q.d.body.classList.contains("nebulaIntro"),true);
    q.d.getElementById("nebulaSkipIntro").click();
    assert.equal(q.d.body.classList.contains("nebulaIntro"),false);
    assert.equal(q.d.getElementById("nebulaSkipIntro").hidden,true);
  }finally{q.close();}
  const r=await setup({reduced:true});
  try{
    assert.equal(r.d.body.classList.contains("nebulaIntro"),false);
    assert.equal(r.d.getElementById("nebulaSkipIntro").hidden,true);
  }finally{r.close();}
});
test("the new composition moves real charts, licenses and account widgets without cloning",async()=>{
  const q=await setup();
  try{
    assert.equal(q.d.querySelector(".nebulaInstrumentStage #balanceChart"),q.original.chart);
    assert.ok(q.d.querySelector(".nebulaInsights #olonSummaryRanking"));
    assert.ok(q.d.querySelector(".nebulaInsights #olonSummaryGoals"));
    assert.equal(q.d.querySelector("#nebulaAccount #olonLicenseCode"),q.original.license);
    assert.ok(q.d.querySelector("#nebulaAccount #olonSummaryMT5"));
    q.d.querySelector('[data-nebula-jump="nebulaAccount"]').click();
    assert.equal(q.d.getElementById("nebulaAccount").open,true);
    q.d.querySelector('[data-nebula-jump="nebulaCalendar"]').click();
    assert.equal(q.d.getElementById("nebulaCalendar").open,true);
    q.w.olonNebula.arrange();
    assert.equal(q.d.querySelectorAll(".nebulaInstrumentStage").length,1);
  }finally{q.close();}
});
test("WinRate ring follows its live value and never invents a percentage for missing data",async()=>{
  const q=await setup();
  try{
    const value=q.d.querySelector(".nebulaWinrate [data-kpi-source]"),ring=q.d.querySelector(".nebulaWinrateRing");
    value.textContent="68.5%";await tick();
    assert.equal(ring.style.getPropertyValue("--nebula-progress"),"68.5%");
    q.w.olonStudentSummary.setConnectionState(false);await tick();
    assert.equal(ring.dataset.empty,"true");
    assert.equal(value.textContent,"—");
  }finally{q.close();}
});
test("all tools remain in the canonical menu and new dock links reuse their routes",async()=>{
  const q=await setup();
  try{
    for(const page of ["metaapiAccountsPage","propTraderzPage"]){
      assert.ok(q.d.querySelector('#sidebar [data-page="'+page+'"]'));
      assert.ok(q.d.querySelector('#portalDock [data-dock-page="'+page+'"]'));
    }
    q.d.getElementById("portal").classList.add("admin-mode");await tick();
    assert.equal([...q.d.querySelectorAll("[data-nebula-dock]")].every(n=>n.classList.contains("hidden")),true);
  }finally{q.close();}
});
test("desktop tools open as a modal panel and release background focus when closed",async()=>{
  const q=await setup({width:1440});
  try{
    const src=fs.readFileSync("script.js","utf8");
    const start=src.indexOf("const portalMenuBreakpoint ="),end=src.indexOf("function syncPortalNavigation",start);
    assert.ok(start>0&&end>start);
    q.w.$=id=>q.d.getElementById(id);
    q.w.HTMLElement.prototype.getClientRects=function(){return [{width:20,height:20}];};
    q.w.eval(src.slice(start,end)+"\nwindow.nebulaTestMenu=setPortalMenu;");
    const portal=q.d.getElementById("portal"),side=q.d.getElementById("sidebar"),dock=q.d.getElementById("portalDock");
    portal.classList.remove("hidden");
    q.w.nebulaTestMenu(true);
    assert.equal(side.classList.contains("open"),true);
    assert.equal(side.inert,false);
    assert.equal(portal.querySelector("main.main").inert,true);
    assert.equal(dock.inert,true);
    q.w.nebulaTestMenu(false);
    assert.equal(side.inert,true);
    assert.equal(portal.querySelector("main.main").inert,false);
  }finally{q.close();}
});

test("route changes release restored inline hiding and never leave the selected page natively hidden",async()=>{
  const q=await setup({width:390});
  try{
    const core=fs.readFileSync("script.js","utf8");
    const start=core.indexOf("function showPage(id,btn){"),end=core.indexOf("function showPageById",start);
    q.w.eval(core.slice(start,end));
    const account=q.d.getElementById("metaapiAccountsPage"),dashboard=q.d.getElementById("dashboard");
    account.style.display="none";account.hidden=true;
    q.w.showPage("metaapiAccountsPage",q.d.querySelector('[data-page="metaapiAccountsPage"]'));
    assert.equal(account.hidden,false);
    assert.equal(account.style.display,"");
    assert.equal(account.classList.contains("hidden"),false);
    assert.equal(dashboard.hidden,true);
    assert.equal(q.d.querySelectorAll(".page:not(.hidden)").length,1);
    q.w.showPage("unknown-missing-route");
    assert.equal(account.hidden,false);
    assert.equal(q.d.querySelectorAll(".page:not(.hidden)").length,1);
  }finally{q.close();}
});
test("route visibility also follows a module changing the canonical page class directly",async()=>{
  const q=await setup();
  try{
    const page=q.d.getElementById("metaapiAccountsPage");
    assert.equal(page.hidden,true);
    page.classList.remove("hidden");await tick();
    assert.equal(page.hidden,false);
    page.classList.add("hidden");await tick();
    assert.equal(page.hidden,true);
  }finally{q.close();}
});
test("hidden state has its own first cascade layer so the public landing cannot reserve blank space",()=>{
  const source=fs.readFileSync("index.html","utf8");
  const recovery=fs.readFileSync("recuperar.html","utf8");
  const css=fs.readFileSync("nebula.css","utf8");
  for(const page of [source,recovery]){
    assert.match(page,/@layer\s+olfxVisibility,\s*olfxNebula\s*;/);
    assert.ok(page.indexOf("@layer olfxVisibility")<page.indexOf('href="./style.css'));
  }
  assert.ok(css.indexOf("@layer olfxVisibility")<css.indexOf("@layer olfxNebula"));
  const visibility=css.slice(css.indexOf("@layer olfxVisibility"),css.indexOf("@layer olfxNebula"));
  assert.match(visibility,/\.hidden[\s\S]*?display\s*:\s*none\s*!important/);
  assert.match(visibility,/\[hidden\]/);
  assert.match(css,/#dashboard\.olSummaryFocused:not\(\.hidden\)/);
});
