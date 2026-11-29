/* OLON Society Academy · NEBULA presentation controller.
   Reuse live nodes and canonical routing; no account data or credentials are stored here. */
(() => {
  "use strict";
  if (window.olonNebula) return;
  const byId = id => document.getElementById(id);
  function init() {
    const auth=byId("auth"), portal=byId("portal"), access=byId("homeAccess"), stage=byId("nebulaStage");
    if(!auth || !portal || !access || !stage) return;
    const dialog=document.createElement("dialog");
    dialog.id="nebulaAccessDialog";
    dialog.setAttribute("aria-labelledby","nebulaAccessHeading");
    const close=document.createElement("button");
    close.type="button";close.className="nebulaAccessClose";
    close.setAttribute("aria-label","Cerrar acceso");close.textContent="×";
    dialog.append(close,access);auth.append(dialog);
    const heading=access.querySelector(".authPanelIntro h2");
    if(heading)heading.id="nebulaAccessHeading";
    let returnFocus=null, introPlayed=false, introTimer=null, destroyed=false;
    const reduced=window.matchMedia("(prefers-reduced-motion: reduce)");
    function endIntro(){
      clearTimeout(introTimer);
      if(document.body.classList.contains("nebulaIntro"))document.body.classList.remove("nebulaIntro");
      byId("nebulaSkipIntro").hidden=true;
    }
    function playIntro(){
      if(introPlayed || auth.classList.contains("hidden") ||
        document.body.classList.contains("olonMaintenancePending") ||
        document.body.classList.contains("olonMaintenanceBlocked") ||
        document.body.classList.contains("olonMaintenanceAdminLogin")) return;
      introPlayed=true;
      if(reduced.matches)return;
      document.body.classList.add("nebulaIntro");
      byId("nebulaSkipIntro").hidden=false;
      introTimer=setTimeout(endIntro,3200);
    }
    function closeAccess(restore=true){
      if(dialog.open && typeof dialog.close==="function")dialog.close();
      else dialog.removeAttribute("open");
      document.body.classList.remove("nebulaAccessOpen");
      if(restore && !auth.classList.contains("hidden") && returnFocus?.isConnected)
        returnFocus.focus({preventScroll:true});
    }
    function openAccess(mode="login",trigger=null){
      if(auth.classList.contains("hidden"))return;
      endIntro();returnFocus=trigger || document.activeElement;
      if(typeof window.toggleAuth==="function")window.toggleAuth(mode);
      if(!dialog.open){
        if(typeof dialog.showModal==="function")dialog.showModal();
        else dialog.setAttribute("open","");
      }
      document.body.classList.add("nebulaAccessOpen");
      const focus=byId(mode==="signup"?"signupName":"loginCode");
      focus?.focus({preventScroll:true});
    }
    close.addEventListener("click",()=>closeAccess());
    dialog.addEventListener("click",event=>{if(event.target===dialog)closeAccess();});
    dialog.addEventListener("close",()=>document.body.classList.remove("nebulaAccessOpen"));
    dialog.addEventListener("cancel",()=>document.body.classList.remove("nebulaAccessOpen"));
    byId("nebulaSkipIntro").addEventListener("click",endIntro);
    document.addEventListener("click",event=>{
      const trigger=event.target.closest("[data-nebula-auth]");
      if(trigger){
        event.preventDefault();event.stopPropagation();
        openAccess(trigger.dataset.nebulaAuth,trigger);
        return;
      }
      const jump=event.target.closest("[data-nebula-jump]");
      if(jump){
        const target=byId(jump.dataset.nebulaJump);
        if(target){
          if(target.tagName==="DETAILS")target.open=true;
          target.scrollIntoView?.({behavior:reduced.matches?"auto":"smooth",block:"start"});
        }
      }
      const support=event.target.closest('a[href="#homeSupport"]');
      if(support){event.preventDefault();openAccess("login",support);}
    },true);
    function syncVisibility(){
      if(auth.classList.contains("hidden")){if(dialog.open)closeAccess(false);endIntro();}
      else playIntro();
      const admin=portal.classList.contains("admin-mode");
      portal.querySelectorAll("[data-nebula-dock]").forEach(button=>button.classList.toggle("hidden",admin));
    }
    // Keep native hidden state aligned with the route classes, including
    // license gates and modules that reuse the canonical page containers.
    function syncPageState(page){
      const hidden=page.classList.contains("hidden");
      if(page.hidden!==hidden)page.hidden=hidden;
    }
    const pageObserver=new MutationObserver(records=>{
      for(const record of records)syncPageState(record.target);
    });
    portal.querySelectorAll(".page").forEach(page=>{
      syncPageState(page);
      pageObserver.observe(page,{attributes:true,attributeFilter:["class"]});
    });
    const stateObserver=new MutationObserver(syncVisibility);
    stateObserver.observe(auth,{attributes:true,attributeFilter:["class"]});
    stateObserver.observe(portal,{attributes:true,attributeFilter:["class"]});
    stateObserver.observe(document.body,{attributes:true,attributeFilter:["class"]});
    function dockLink(page,label){
      const dock=byId("portalDock");
      if(!dock || dock.querySelector('[data-dock-page="'+page+'"]'))return;
      const source=portal.querySelector('#sidebar .portalNavLink[data-page="'+page+'"]');
      if(!source)return;
      const button=document.createElement("button");
      button.type="button";button.className="portalDockLink studentNav";
      button.dataset.dockPage=page;button.dataset.nebulaDock="true";
      button.setAttribute("aria-label",label);
      const icon=source.querySelector(".portalNavIcon")?.cloneNode(true);
      if(icon)button.append(icon);
      const text=document.createElement("span");text.className="portalDockLabel";text.textContent=label;
      button.append(text);dock.insertBefore(button,byId("portalMoreToggle"));
    }
    dockLink("metaapiAccountsPage","Cuentas");
    dockLink("propTraderzPage","Market Data");
    const moreLabel=byId("portalMoreToggle")?.querySelector(".portalDockLabel");
    if(moreLabel)moreLabel.textContent="Herramientas";
    function fold(id,title,nodes){
      const details=document.createElement("details");details.id=id;details.className="nebulaFold";
      const summary=document.createElement("summary");summary.textContent=title;
      const inner=document.createElement("div");inner.className="nebulaFoldBody";
      nodes.forEach(node=>inner.append(node));details.append(summary,inner);return details;
    }
    let ringObserver=null;
    function arrange(){
      const dashboard=byId("dashboard");
      if(!dashboard || dashboard.dataset.nebulaLayout==="ready")return true;
      const kpis=byId("olonSummaryKPIs"), growth=byId("olonSummaryGrowth"), goals=byId("olonSummaryGoals");
      const ranking=byId("olonSummaryRanking"), account=byId("olonSummaryMT5"), calendar=byId("olonSummaryCalendar");
      const welcome=byId("portalWelcomeCard"), quick=byId("olonSummaryQuickLinks");
      if(!kpis || !growth || !goals || !ranking || !account || !calendar || !welcome || !quick)return false;
      dashboard.dataset.nebulaLayout="ready";
      const instrument=document.createElement("section");instrument.className="nebulaInstrumentStage";
      instrument.setAttribute("aria-label","Rendimiento e indicadores");
      const insights=document.createElement("aside");insights.className="nebulaInsights";
      insights.setAttribute("aria-label","WinRate, metas y comunidad");
      const winValue=kpis.querySelector('[data-kpi-source="analyticsWinrate"]');
      if(winValue){
        const win=winValue.closest(".olSummaryKPI");win.classList.add("nebulaWinrate");
        const ring=document.createElement("div");ring.className="nebulaWinrateRing";
        ring.append(winValue);win.append(ring);insights.append(win);
        const refreshRing=()=>{
          const text=winValue.textContent.trim(), match=text.match(/-?\d+(?:[.,]\d+)?/);
          const value=match?Number(match[0].replace(",",".")):NaN;
          const valid=Number.isFinite(value)&&value>=0&&value<=100;
          ring.style.setProperty("--nebula-progress",valid?value+"%":"0%");
          ring.dataset.empty=String(!valid);
        };
        refreshRing();ringObserver=new MutationObserver(refreshRing);
        ringObserver.observe(winValue,{subtree:true,childList:true,characterData:true});
      }
      const goalFold=fold("nebulaGoals","Metas mensual y anual",[goals]);
      goalFold.classList.add("nebulaInsightFold");
      insights.append(goalFold,ranking);instrument.append(growth,insights);
      const actions=document.createElement("div");actions.className="nebulaWorkspaceActions";
      [["nebulaCalendar","Calendario"],["nebulaAccount","Cuenta y licencia VIP"]].forEach(([id,label])=>{
        const button=document.createElement("button");button.type="button";button.dataset.nebulaJump=id;button.textContent=label;
        actions.append(button);
      });
      const accountFold=fold("nebulaAccount","Mi cuenta conectada y licencia VIP",[account,welcome]);
      const calendarFold=fold("nebulaCalendar","Calendario de resultados",[calendar]);
      // Move existing live widgets; observers, IDs, forms and event listeners survive.
      kpis.append(actions,instrument);
      dashboard.append(kpis,accountFold,calendarFold,quick);
      requestAnimationFrame(()=>window.dispatchEvent(new Event("resize")));
      return true;
    }
    const layoutObserver=new MutationObserver(()=>{if(arrange())layoutObserver.disconnect();});
    if(!arrange())layoutObserver.observe(byId("dashboard"),{childList:true});
    const onReduced=()=>{if(reduced.matches)endIntro();};
    reduced.addEventListener?.("change",onReduced);
    window.olonNebula={openAccess,closeAccess,arrange,destroy(){
      if(destroyed)return;destroyed=true;endIntro();stateObserver.disconnect();pageObserver.disconnect();layoutObserver.disconnect();ringObserver?.disconnect();
      reduced.removeEventListener?.("change",onReduced);
    }};
    document.body.classList.add("nebulaReady");
    syncVisibility();
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});
  else init();
})();