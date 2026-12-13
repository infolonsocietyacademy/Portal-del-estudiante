/* OLON Society Academy — focused student dashboard and dedicated Results workspace.
   Move existing elements rather than cloning them: IDs, controls and stored data stay intact. */
(() => {
  "use strict";
  const byId = id => document.getElementById(id);

  function section(className, title, description, detailLink) {
    const root=document.createElement("section");
    root.className="olSummaryBlock "+className;
    const header=document.createElement("header");
    header.className="olSummaryBlockHeader";
    const copy=document.createElement("div");
    const heading=document.createElement("h3");
    heading.textContent=title;
    copy.append(heading);
    if(description) {
      const paragraph=document.createElement("p");
      paragraph.textContent=description;
      copy.append(paragraph);
    }
    header.append(copy);
    if(detailLink) {
      const button=document.createElement("button");
      button.type="button";
      button.className="olSummaryDetail";
      button.dataset.summaryGoto=detailLink;
      button.textContent="Ver detalles";
      header.append(button);
    }
    root.append(header);
    return root;
  }

  function move(node,where) {if(node&&where)where.append(node);return node;}

  function textEl(tag,value,className="") {
    const node=document.createElement(tag);
    node.textContent=String(value??"");
    if(className)node.className=className;
    return node;
  }
  function money(value, currency="USD"){
    if(value===null||value===undefined||value==="")return "—";
    const n=Number(value);
    if(!Number.isFinite(n))return "—";
    const iso=/^[A-Z]{3}$/.test(String(currency||""))?currency:"USD";
    try{return new Intl.NumberFormat("es-PR",{style:"currency",currency:iso,maximumFractionDigits:2}).format(n)}
    catch{return n.toFixed(2)+" "+iso}
  }
  function mt5Overview(){
    const block=section("olSummaryMT5Block","Mi cuenta MetaTrader 5","Balance, rendimiento y conexión de tu cuenta principal. Datos importados de MT5; sin cifras simuladas.","metaapiAccountsPage");
    block.id="olonSummaryMT5";
    const top=document.createElement("div");
    top.className="olSummaryMT5Top";
    const state=textEl("div","Consultando cuentas vinculadas…","olSummaryMT5Status");
    state.id="olonSummaryMT5Status";
    state.setAttribute("role","status");
    top.append(state);
    const refresh=document.createElement("button");
    refresh.type="button";
    refresh.textContent="Actualizar datos";
    refresh.className="olSummaryMT5Refresh";
    refresh.addEventListener("click",async()=>{await window.olonMt5Live?.refresh?.();void load(true);});
    top.append(refresh);block.append(top);
    const grid=document.createElement("div");
    grid.className="olSummaryMT5Metrics";
    const fields=[
      ["balance","Balance"],["equity","Equity"],["winrate","WinRate"],
      ["trades","Operaciones cerradas"],["month","Resultado mensual"],["today","Resultado de hoy"],
      ["week","Resultado semanal"],["net","P&L importado"]
    ];
    const nodes={};
    fields.forEach(([key,label])=>{
      const cell=document.createElement("div");cell.className="olSummaryMT5Metric";
      cell.append(textEl("span",label));
      const value=textEl("strong","—");value.dataset.mtMetric=key;
      nodes[key]=value;cell.append(value);grid.append(cell);
    });
    block.append(grid);
    const foot=textEl("div","Selecciona una cuenta MT5 para que sus estadísticas aparezcan aquí.","olSummaryMT5Foot");
    block.append(foot);
    let loading=false,lastRequest=0,periodRows=null;
    function setPeriodRecords(records=periodRows){
      periodRows=records;
      if(!Array.isArray(records)||!window.olonMtRecords?.linked?.())return;
      const core=window.olonAnalyticsCore;
      const bounds=window.olonHistoryRange?.summaryBounds?.()||core.range("month");
      const selected=records.filter(r=>core.validDate(r.date)&&(!bounds.start||r.date>=bounds.start)&&r.date<=bounds.end);
      const stats=window.olonAnalyticsCore.stats(selected.filter(window.olonAnalyticsCore.trading));
      set("winrate",stats.winrate===null?"—":stats.winrate.toFixed(2)+"%");
      set("trades",String(stats.total));
      set("net",money(stats.net),stats.net<0);
      const today=core.today();
      for(const [key,range] of [["today",{start:today,end:today}],["week",core.range("week",today)],["month",core.range("month",today)]]){
        const net=core.stats(records.filter(r=>core.validDate(r.date)&&r.date>=range.start&&r.date<=range.end)).net;
        set(key,money(net,window.olonMtRecords?.snapshot?.()?.currency||"USD"),net<0);
      }
    }
    function clear(){
      Object.values(nodes).forEach(node=>{node.textContent="—";node.classList.remove("negative")});
    }
    function set(key,value,negative=false){
      const node=nodes[key];if(!node)return;
      node.textContent=String(value??"—");
      node.classList.toggle("negative",Boolean(negative));
    }
    async function load(force=false,provided=null){
      const u=typeof currentUser!=="undefined"?currentUser:null;
      if(u?.role!=="student"||u.status!=="active"||byId("portal")?.classList.contains("hidden")||byId("dashboard")?.classList.contains("hidden"))return;
      if(loading||document.visibilityState==="hidden")return;
      if(!force&&Date.now()-lastRequest<25000)return;
      if(!window.olonOwnAccountStatus){
        state.textContent="Conector no disponible. Abre Mis cuentas MT4/MT5.";
        return;
      }
      loading=true;lastRequest=Date.now();refresh.disabled=true;
      try{
        const result=provided||await window.olonOwnAccountStatus();
        const accounts=Array.isArray(result?.accounts)?result.accounts:[];
        const primary=accounts.find(a=>a.is_primary)||accounts[0];
        if(!primary){
          clear();
          state.textContent="Sin cuenta MT5 vinculada";
          foot.textContent="Conecta tu propia cuenta en Mis cuentas MT4/MT5. Los historiales antiguos no se incluyen.";
          return;
        }
        const ready=["active","waiting","error"].includes(primary.status)&&Boolean(primary.last_sync_at);
        state.textContent=(primary.broker_server||"MT5")+" · "+(primary.login_masked||"Cuenta")
          +(primary.last_error||primary.status==="error"?ready?" · Última actualización falló":" · Acceso MT5 sin verificar":primary.status==="waiting"?" · Verificando y sincronizando":ready?" · Sincronizada":" · Registrada, acceso MT5 sin verificar");
        if(!ready){
          clear();
          foot.textContent=primary.status==="error"
            ?"La sincronización presentó un error. Abre Mis cuentas MT4/MT5 para ver el detalle."
            :"La cuenta está registrada, pero aún no se ha verificado el acceso a MT5. Pulsa Actualizar estadísticas en Mis cuentas MT4/MT5 y mantén el conector abierto en Windows.";
          return;
        }
        const currency=primary.currency||"USD";
        set("balance",money(primary.balance,currency));
        set("equity",money(primary.equity,currency));
        set("winrate",primary.win_rate==null?"—":Number(primary.win_rate).toFixed(2)+"%");
        set("trades",String(primary.closed_trades??"—"));
        for(const [key,field] of [["month","month_net"],["today","today_net"],["week","week_net"],["net","net_profit"]]){
          const val=primary[field];
          set(key,money(val,currency),Number(val)<0);
        }
        setPeriodRecords();
        const updated=new Date(primary.last_sync_at);
        foot.replaceChildren();
        foot.append(textEl("span","MT5 · Última actualización: "+(Number.isFinite(updated.getTime())
          ?updated.toLocaleString("es-PR",{timeZone:"America/Puerto_Rico",day:"numeric",month:"short",hour:"numeric",minute:"2-digit"}):"—")));
        const syncDetails=document.createElement("details");
        syncDetails.append(textEl("summary","Sobre la sincronización"),textEl("p","Hora y movimientos originales de MT5. Sincronización MT5 al entrar, recargar o solicitar una actualización. El calendario y el WinRate utilizan los cierres guardados."));
        foot.append(syncDetails);
      }catch(e){
        state.textContent="No se pudieron consultar las estadísticas de MT5";
        foot.textContent="Comprueba tu sesión o abre Mis cuentas MT4/MT5. "+String(e?.message||"Error").slice(0,110);
      }finally{loading=false;refresh.disabled=false;}
    }
    // Poll only the lightweight status endpoint when the student visits Resumen.
    const timer=setInterval(()=>{
      if(!byId("dashboard")?.classList.contains("hidden"))void load();
    },30000);
    window.addEventListener("pagehide",()=>clearInterval(timer),{once:true});
    document.addEventListener("visibilitychange",()=>{
      if(document.visibilityState==="visible"&&!byId("dashboard")?.classList.contains("hidden"))void load();
    });
    window.olonSummaryMt5Refresh=()=>load(true);
    window.addEventListener("olon:mt5-updated",()=>void load(true));
    window.addEventListener("olon:mt5-status",event=>void load(true,event.detail));
    return {block,load,setPeriodRecords};
  }
  function quickLinks(){
    const block=section("olSummaryQuickBlock","Todo tu portal en un lugar","Abre cualquiera de tus herramientas sin sobrecargar el Resumen.");
    block.id="olonSummaryQuickLinks";
    const links=[
      ["Mis cuentas MT4/MT5","metaapiAccountsPage","Conecta y revisa cuentas"],
      ["Resultados","comparacion","Estadísticas y reportes"],
      ["Historial","historial","Operaciones y calendario"],
      ["Checklist","academyChecklistPage","Rutina y disciplina"],
      ["Clases","academyClassesPage","Contenido educativo"],
      ["Noticias","newsProPage","Eventos del mercado"],
      ["Notificaciones","notificationsPage","Mensajes importantes"]
    ];
    const grid=document.createElement("div");grid.className="olSummaryQuickGrid";
    links.forEach(([label,page,description])=>{
      const button=document.createElement("button");
      button.type="button";button.dataset.summaryGoto=page;
      button.className="olSummaryQuickLink";
      button.append(textEl("strong",label),textEl("span",description));
      grid.append(button);
    });
    block.append(grid);
    return block;
  }

  function init() {
    const dashboard=byId("dashboard"), results=byId("comparacion"), register=byId("registro");
    if(!dashboard||!results||!register||byId("olonSummaryKPIs"))return;

    const welcome=byId("portalWelcomeCard");
    const equity=dashboard.querySelector(".terminalEquityPanel")||dashboard.querySelector(".chartBox");
    const calendar=dashboard.querySelector(".calendarCard");
    const leaderboard=byId("olonLeaderboard");
    const goals=Array.from(dashboard.querySelectorAll(".goalCard"));
    const analytics=byId("traderAnalytics");
    if(!welcome||!equity||!calendar||!leaderboard||goals.length!==2||!analytics)return;

    const detailed=document.createElement("div");
    detailed.id="olonDetailedResults";
    detailed.className="olDetailedResults";
    const detailsIntro=document.createElement("div");
    detailsIntro.className="olDetailedResultsIntro";
    const detailsH=document.createElement("h3");
    detailsH.textContent="Análisis completo de trading";
    const detailsP=document.createElement("p");
    detailsP.textContent="Estadísticas avanzadas, reportes, Trader Score, capital y comparativas en una sola página.";
    detailsIntro.append(detailsH,detailsP);
    detailed.append(detailsIntro);
    results.append(detailed);

    const metrics=dashboard.querySelector(".terminalSummaryMetrics")||dashboard.querySelector(":scope > .v3Grid");
    const ledger=dashboard.querySelector(".terminalAccountStrip")||dashboard.querySelector(":scope > .ledgerMetrics");
    const report=dashboard.querySelector(".selectedReportCard");
    const score=dashboard.querySelector(".traderScoreCard");
    const ai=dashboard.querySelector(".aiCard");
    const quote=byId("dailyQuote");
    const privateNote=dashboard.querySelector(":scope > .layout");
    const quick=dashboard.querySelector(".ledgerQuickActions");
    const rails=dashboard.querySelectorAll(".cyberRailCard");
    const classesShortcut=rails[0], registerShortcut=rails[1];

    // Results: same live charts, reports and analytic controls, no duplicated IDs.
    move(analytics,detailed);
    if(metrics){
      const block=section("olDetailedBlock","Indicadores de rendimiento","Ranking, crecimiento y drawdown histórico.");
      move(metrics,block);detailed.append(block);
    }
    if(ledger){
      const block=section("olDetailedBlock","Capital y movimientos","Depósitos, retiros, resultado neto y balance registrado.");
      const period=byId("mtLedgerPeriod")?.closest(".ledgerPeriod");
      if(period)move(period,block);
      move(ledger,block);detailed.append(block);
    }
    if(report){
      const block=section("olDetailedBlock","Reportes semanales, mensuales y anuales","Consulta o descarga tu reporte premium.");
      move(report,block);detailed.append(block);
    }
    if(score){
      const block=section("olDetailedBlock","Psicología y Trader Score","Disciplina, consistencia y control de riesgo.");
      move(score,block);detailed.append(block);
    }
    if(ai){
      const block=section("olDetailedBlock","Análisis automático","Revisa las recomendaciones que genera tu historial.");
      move(ai,block);detailed.append(block);
    }
    if(privateNote)move(privateNote,detailed);
    if(quote)move(quote,detailed);
    // Keep the live risk calculator and any additional functioning widgets.
    const calculator=byId("olonRiskCalculator");
    if(calculator) {
      const block=section("olDetailedBlock","Calculadora de riesgo","Calcula el tamaño de posición con tus propios parámetros.");
      move(calculator,block);
      detailed.append(block);
    }
    const terminalIntro=dashboard.querySelector(".olonTerminalIntro");
    if(terminalIntro)move(terminalIntro,detailed);

    if(quick)register.prepend(quick);
    if(classesShortcut)byId("academyClassesPage")?.append(classesShortcut);
    if(registerShortcut)register.append(registerShortcut);
    // License activation remains in the student's profile card inside the welcome
    // area, independent of the retired payment-proof submission page.

    const kpiBlock=section("olSummaryKPIsBlock","Tu rendimiento de un vistazo","Datos calculados desde tu historial personal.","comparacion");
    kpiBlock.id="olonSummaryKPIs";
    const connectionNote=document.createElement("p");
    connectionNote.id="olonSummaryConnectionNotice";
    connectionNote.setAttribute("role","status");
    connectionNote.className="metaapi-muted";
    connectionNote.textContent="Comprobando conexión MT5…";
    const diagnostic=textEl("small","OLFX · V6.9 · comprobando historial","metaapi-muted");
    diagnostic.id="olonStudentLedgerDiagnostic";
    window.addEventListener("olon:student-views-rendered",event=>{
      const detail=event.detail||{};
      diagnostic.textContent="OLFX V6.9 · "+(detail.linked?detail.records+" movimientos disponibles":"Sin cuenta MT5 verificada")+(detail.failedSections?.length?" · Vistas pendientes: "+detail.failedSections.join(", "):"");
    });
    kpiBlock.append(connectionNote);
    kpiBlock.append(diagnostic);
    const kpiGrid=document.createElement("div");
    kpiGrid.className="olSummaryKPIGrid";
    const kpiItems=[
      {label:"Balance MT5",source:"mBalance",empty:"$0.00"},
      {label:"Resultado del período",source:"analyticsNet",empty:"—"},
      {label:"WinRate · período",source:"analyticsWinrate",empty:"—"},
      {label:"Operaciones del período",source:"analyticsSample",empty:"0",operation:true}
    ];
    const mirrors=[];
    let summaryRecords=[];
    let periodReady=false;
    for(const item of kpiItems){
      const card=document.createElement("div");
      card.className="olSummaryKPI";
      const name=document.createElement("span");
      name.textContent=item.label;
      const value=document.createElement("strong");
      value.textContent=item.empty;
      value.dataset.kpiSource=item.source;
      card.append(name,value);
      if(item.source==="analyticsWinrate"){
        card.classList.add("olfxWinratePro");
        const bar=document.createElement("div");bar.className="olfxWinrateTrack";bar.setAttribute("aria-hidden","true");
        const fill=document.createElement("i");fill.id="olfxSummaryWinFill";bar.append(fill);
        const caption=textEl("small","—","olfxWinrateCounts");caption.id="olfxSummaryWinCounts";
        const period=textEl("small","Período seleccionado","olfxWinratePeriod");period.id="olfxSummaryWinPeriod";
        card.append(bar,caption,period);
      }
      kpiGrid.append(card);
      const original=byId(item.source);
      if(!original||item.source!=="mBalance")continue;
      const update=()=>{
        const sourceValue=window.olonMtRecords?.linked?.()?original.textContent.trim():"—";
        if(item.operation) {
          const count=sourceValue.match(/\d[\d.,]*/)?.[0];
          value.textContent=count||"0";
        } else value.textContent=sourceValue||item.empty;
        card.classList.toggle("negative",/^[−-]/.test(value.textContent));
      };
      update();
      const observer=new MutationObserver(update);
      observer.observe(original,{subtree:true,childList:true,characterData:true});
      mirrors.push(observer);
    }
    kpiBlock.append(kpiGrid);

    const mtOverview=mt5Overview();
    function updateSummaryPeriod(){
      const linked=Boolean(window.olonMtRecords?.linked?.());
      const core=window.olonAnalyticsCore;
      const bounds=window.olonHistoryRange?.summaryBounds?.()||core.range("month");
      const stats=core.stats(summaryRecords.filter(r=>core.validDate(r.date)&&(!bounds.start||r.date>=bounds.start)&&r.date<=bounds.end));
      const valid=linked&&periodReady;
      const values={analyticsNet:stats.total?(stats.net>0?"+":stats.net<0?"−":"")+money(Math.abs(stats.net)):"—",analyticsWinrate:stats.winrate===null?"—":stats.winrate.toFixed(2)+"%",analyticsSample:String(stats.total)};
      for(const [source,value] of Object.entries(values)){
        const node=kpiBlock.querySelector('[data-kpi-source="'+source+'"]');
        if(node){node.textContent=valid?value:"—";node.closest(".olSummaryKPI")?.classList.toggle("negative",valid&&source==="analyticsNet"&&stats.net<0);}
      }
      const fill=byId("olfxSummaryWinFill"),counts=byId("olfxSummaryWinCounts"),period=byId("olfxSummaryWinPeriod");
      if(fill){fill.style.width=(valid&&stats.winrate!==null?stats.winrate:0)+"%";fill.parentElement.classList.toggle("hasTrades",valid&&stats.winrate!==null);}
      if(counts)counts.textContent=valid?stats.wins+" G · "+stats.losses+" P · "+stats.flat+" BE":"Sin datos";
      if(period)period.textContent=(bounds.start||"Todo el historial")+" → "+bounds.end;
      if(linked&&periodReady)connectionNote.textContent="Período: "+(bounds.start||"Inicio del historial")+" → "+bounds.end+" · WinRate: "+stats.wins+" G / "+stats.losses+" P · "+stats.flat+" BE excluidos.";
    }
    const shortcutPanel=quickLinks();

    const growth=section("olSummaryGrowthBlock","Evolución de tu cuenta","Balance registrado · Historial MT4/MT5", "comparacion");
    growth.id="olonSummaryGrowth";
    const balanceHead=document.createElement("div");
    balanceHead.className="olGrowthBalance";
    const balanceValue=textEl("strong","—");
    balanceValue.id="olonGrowthBalance";
    balanceHead.append(textEl("span","BALANCE DE LA CUENTA"),balanceValue);
    const balanceSource=byId("mBalance");
    const refreshBalance=()=>{
      balanceValue.textContent=window.olonMtRecords?.linked?.()?balanceSource?.textContent.trim()||"—":"—";
    };
    if(balanceSource)new MutationObserver(refreshBalance).observe(balanceSource,{subtree:true,childList:true,characterData:true});
    window.addEventListener("olon:mt5-updated",refreshBalance);
    refreshBalance();
    growth.append(balanceHead);
    const filters=document.createElement("div");
    filters.className="olGrowthPeriods";
    filters.setAttribute("role","group");filters.setAttribute("aria-label","Período de la gráfica de balance");
    for(const [period,label] of [["week","1S"],["month","1M"],["quarter","3M"],["year","1A"],["all","Todo"]]){
      const button=textEl("button",label);button.type="button";button.dataset.growthPeriod=period;
      button.setAttribute("aria-pressed",String(period==="all"));
      button.addEventListener("click",()=>{
        window.olonGrowthPeriod=period;
        filters.querySelectorAll("button").forEach(b=>b.setAttribute("aria-pressed",String(b===button)));
        if(window.olonHistoryRange?.bounds()){
          const end=window.olonHistoryRange.today(),from=new Date(end+"T00:00:00Z");
          const days={week:7,month:30,quarter:90,year:365}[period];
          if(days)from.setUTCDate(from.getUTCDate()-days+1);
          window.olonHistoryRange.apply(days?from.toISOString().slice(0,10):"");
        }
        if(typeof window.renderChart==="function")window.renderChart();
      });
      filters.append(button);
    }
    growth.append(filters);
    // Keep a dedicated canvas container so Chart.js can measure its actual height.
    const plot=document.createElement("div");plot.className="olGrowthPlot";
    const canvas=byId("balanceChart");
    if(canvas){
      canvas.setAttribute("role","img");canvas.setAttribute("aria-label","Evolución del balance registrado de la cuenta MT4/MT5");
      plot.append(canvas);equity.append(plot);
    }
    move(equity,growth);
    const periodCaption=textEl("p","Todo el historial · Fechas originales de MT4/MT5","olGrowthCaption");
    periodCaption.id="olonGrowthCaption";growth.append(periodCaption);

    const goalBlock=section("olSummaryGoalsBlock","Tus metas","Tu progreso, de un vistazo.");
    goalBlock.id="olonSummaryGoals";
    const goalGrid=document.createElement("div");
    goalGrid.className="olSummaryGoalsGrid";
    goals.forEach(goal=>{
      const field=goal.querySelector(".field"), save=goal.querySelector(".yearlySaveBtn");
      if(field){
        const editor=document.createElement("details");editor.className="olGoalEditor";
        editor.append(textEl("summary","Editar meta"));
        editor.append(field);if(save)editor.append(save);goal.append(editor);
      }
      const value=goal.querySelector(".goalMeta span");
      const markNegative=()=>goal.classList.toggle("olGoalNegative",/^\s*[-−]|\$\s*-/.test(value?.textContent||""));
      if(value)new MutationObserver(markNegative).observe(value,{subtree:true,childList:true,characterData:true});
      markNegative();move(goal,goalGrid);
    });
    goalBlock.append(goalGrid);

    const calendarBlock=section("olSummaryCalendarBlock","Calendario Pro","Tus resultados diarios y semanales de trading.","historial");
    calendarBlock.id="olonSummaryCalendar";
    move(calendar,calendarBlock);

    const top=section("olSummaryRankingBlock","Comunidad OLON","TOP 3 semanal, mensual y anual.");
    top.id="olonSummaryRanking";
    move(leaderboard,top);

    // Preserve any other functional modules added by external portal scripts.
    for(const extra of Array.from(dashboard.children)) {
      if(extra===welcome)continue;
      if(extra.querySelector("button,input,select,textarea,canvas,[id]")) {
        const block=section("olDetailedBlock","Otras herramientas","Funciones complementarias del portal.");
        move(extra,block);
        detailed.append(block);
      }
    }

    // Cohesive dashboard: VIP profile, KPIs, MT5, chart, goals, calendar, Top 3 and shortcuts.
    const layout=document.createDocumentFragment();
    layout.append(top,welcome,kpiBlock,mtOverview.block,growth,goalBlock,calendarBlock,shortcutPanel);
    dashboard.replaceChildren(layout);
    dashboard.classList.add("olSummaryFocused");

    dashboard.addEventListener("click",event=>{
      const trigger=event.target.closest("[data-summary-goto]");
      if(!trigger)return;
      const page=trigger.dataset.summaryGoto;
      const button=document.querySelector('#sidebar .portalNavLink[data-page="'+page+'"]');
      if(typeof window.showPage==="function")window.showPage(page,button);
    });

    window.olonStudentSummary={
      setPeriodRecords(records){
        summaryRecords=Array.isArray(records)?records.slice():[];
        periodReady=true;
        mtOverview.setPeriodRecords(summaryRecords);
        updateSummaryPeriod();
      },
      setConnectionState(connected){
        const hint=byId("olonSummaryConnectionNotice");
        if(hint)hint.textContent=connected
          ?"Datos obtenidos de una cuenta MT conectada."
          :"Sin cuenta MT conectada. Los historiales antiguos se conservan en Account Vault, pero no se incluyen en Resumen.";
        byId("dashboard")?.classList.toggle("olonSummaryDisconnected",!connected);
        if(!connected){
          if(byId("olonGrowthBalance"))byId("olonGrowthBalance").textContent="—";
          updateSummaryPeriod();
          byId("olonSummaryKPIs")?.querySelectorAll("[data-kpi-source]").forEach(value=>{
            value.textContent="—";value.classList.remove("negative");
          });
        }else this.refresh();
      },
      refresh() {
        if(!window.olonMtRecords?.linked?.()){
          this.setConnectionState(false);return;
        }
        const balanceNode=kpiBlock.querySelector('[data-kpi-source="mBalance"]');
        if(balanceNode)balanceNode.textContent=byId("mBalance")?.textContent.trim()||"—";
        updateSummaryPeriod();
      }
    };
    void mtOverview.load(true);
    requestAnimationFrame(()=>window.dispatchEvent(new Event("resize")));
  }

  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});
  else init();
})();
