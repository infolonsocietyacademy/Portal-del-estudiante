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
  // One statistical profile: retain account identity and sum verified snapshots once.
  // Never copy deal rows or identify an account by its masked login.
  function consolidateVerifiedAccounts(input){
    const unique=new Map();
    for(const a of Array.isArray(input)?input:[]){
      if(!a?.id||a.admin_deleted_at||a.status==="revoked"||String(a.platform||"MT5").toUpperCase()!=="MT5")continue;
      const key=String(a.id);
      const prev=unique.get(key);
      if(!prev||(Date.parse(a.last_sync_at)||0)>(Date.parse(prev.last_sync_at)||0))unique.set(key,a);
    }
    const accounts=Array.from(unique.values());
    const primary=accounts.find(a=>a.is_primary)||accounts[0]||null;
    const verified=accounts.filter(a=>["active","waiting","error"].includes(a.status)&&Boolean(a.last_sync_at)&&a.backfill_done===true);
    const sum=field=>{
      if(!verified.length)return null;
      let n=0;
      for(const a of verified){
        const v=a[field];
        if(v==null||v===""||!Number.isFinite(Number(v)))return null;
        n+=Number(v);
      }
      return n;
    };
    const currencies=new Set(verified.map(a=>String(a.currency||"").trim().toUpperCase()));
    const currency=currencies.size===1&&/^[A-Z]{3}$/.test([...currencies][0])?[...currencies][0]:null;
    const wins=sum("wins"),losses=sum("losses");
    const totals={};
    for(const [key,field] of [["balance","balance"],["equity","equity"],["month","month_net"],["today","today_net"],["week","week_net"],["net","net_profit"]])totals[key]=currency?sum(field):null;
    totals.trades=sum("closed_trades");
    totals.winrate=wins!=null&&losses!=null&&wins+losses>0?100*wins/(wins+losses):null;
    // Balances may be confirmed by the read-only MT5 account observation before history.
    const balanceRecords=new Map();
    const validAmount=v=>v!=null&&v!==""&&Number.isFinite(Number(v));
    for(const a of accounts){
      const s=a.balance_snapshot;
      const observation=s&&Date.parse(s.sampled_at)>0?s:verified.includes(a)?a:null;
      if(observation&&validAmount(observation.balance)&&/^[A-Z]{3}$/.test(observation.currency||""))balanceRecords.set(a.id,observation);
    }
    const balanceCurrencies=new Set([...balanceRecords.values()].map(a=>a.currency));
    const balanceCurrency=balanceCurrencies.size===1?[...balanceCurrencies][0]:null;
    const balanceSum=field=>balanceCurrency&&[...balanceRecords.values()].every(a=>validAmount(a[field]))
      ?[...balanceRecords.values()].reduce((total,a)=>total+Number(a[field]),0):null;
    const balanceTotals={balance:balanceSum("balance"),equity:balanceSum("equity")};
    return {primary,accounts,verified,currency,totals,balanceRecords,balanceCurrency,balanceTotals};
  }
  function mt5Overview(renderBalance){
    const block=section("olSummaryMT5Block","Mi perfil MetaTrader 5","Balance y rendimiento de tus cuentas verificadas, consolidados en un solo perfil. Datos originales de MT5.","metaapiAccountsPage");
    block.id="olonSummaryMT5";
    const addAccount=block.querySelector("[data-summary-goto]");
    if(addAccount){addAccount.textContent="+ Agregar cuenta MT5";addAccount.dataset.openMt5Registration="true";}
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
    refresh.addEventListener("click",async()=>{
      refresh.disabled=true;
      try{
        if(multiAccount&&typeof window.olonRequestPortalEntrySync==="function")await window.olonRequestPortalEntrySync();
        else await window.olonMt5Live?.refresh?.();
      }catch{
        // A failed request does not change the balances already imported.
        foot.textContent="No se pudo solicitar la actualización. Vuelve a intentarlo en Mis cuentas MT4/MT5.";
      }finally{refresh.disabled=false;void load(true);}
    });
    top.append(refresh);block.append(top);
    const grid=document.createElement("div");
    grid.className="olSummaryMT5Metrics";
    const fields=[
      ["balance","Balance"],["equity","Equity"],["winrate","WinRate"],
      ["trades","Operaciones cerradas"],["month","Resultado mensual"],["today","Resultado de hoy"],
      ["week","Resultado semanal"],["net","P&L importado"]
    ];
    const nodes={},labels={};
    fields.forEach(([key,label])=>{
      const cell=document.createElement("div");cell.className="olSummaryMT5Metric";
      labels[key]=textEl("span",label);cell.append(labels[key]);
      const value=textEl("strong","—");value.dataset.mtMetric=key;
      nodes[key]=value;cell.append(value);grid.append(cell);
    });
    block.append(grid);
    const foot=textEl("div","Vincula tus cuentas MT5 para consultar sus estadísticas en un solo perfil.","olSummaryMT5Foot");
    block.append(foot);
    let loading=false,lastRequest=0,periodRows=null,multiAccount=false,allowPeriodRecords=false,summaryOwner=null,lastVerifiedProfile=null;
    function setPeriodRecords(records=periodRows){
      periodRows=records;
      if(!allowPeriodRecords||multiAccount||String(typeof currentUser!=="undefined"?(currentUser?.id||currentUser?.email||""):"")!==summaryOwner||!Array.isArray(records)||!window.olonMtRecords?.linked?.())return;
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
      const owner=String(u.id||u.email||"");
      if(owner!==summaryOwner){if(summaryOwner!==null)periodRows=null;summaryOwner=owner;lastVerifiedProfile=null;allowPeriodRecords=false;multiAccount=false;lastRequest=0;clear();renderBalance(null);}
      if(!force&&Date.now()-lastRequest<25000)return;
      if(!window.olonOwnAccountStatus){
        state.textContent="Conector no disponible. Abre Mis cuentas MT4/MT5.";
        return;
      }
      loading=true;lastRequest=Date.now();refresh.disabled=true;
      try{
        // A native Virginia session is preferred. A transient failure must not
        // prevent the existing authenticated portal account reader from working.
        let result=null,source="Virginia";
        try{result=await window.olfxVirginiaMt5?.readStudentAccountStatus?.();}catch(e){if(lastVerifiedProfile?.source==="Virginia")throw e;}
        if(!result){
          source="Sesión del portal";
          result=provided||await window.olonOwnAccountStatus();
        }
        if(!Array.isArray(result?.accounts))throw Error("Respuesta de cuentas no válida");
        if(typeof currentUser==="undefined"||String(currentUser?.id||currentUser?.email||"")!==owner||currentUser.role!=="student"||currentUser.status!=="active"||byId("portal")?.classList.contains("hidden"))return;
        const profile={...consolidateVerifiedAccounts(result.accounts),source};
        lastVerifiedProfile=profile;
        renderBalance(profile);
        const {primary}=profile;
        multiAccount=profile.accounts.length>1;
        allowPeriodRecords=false;
        labels.winrate.textContent=multiAccount?"WinRate histórico":"WinRate";
        labels.trades.textContent=multiAccount?"Operaciones históricas":"Operaciones cerradas";
        labels.net.textContent=multiAccount?"P&L histórico":"P&L importado";
        if(!primary){
          clear();
          state.textContent="Sin cuenta MT5 vinculada";
          foot.textContent="Conecta tu propia cuenta en Mis cuentas MT4/MT5. Los historiales antiguos no se incluyen.";
          return;
        }
        if(multiAccount){
          const count=profile.verified.length,waiting=profile.accounts.length-count;
          state.textContent="Principal · "+(primary.login_masked||"Cuenta")+" · "+count+"/"+profile.accounts.length+" cuentas verificadas"+(waiting?" · Sincronización pendiente":"");
          clear();
          if(count){
            for(const key of ["month","today","week","net"]){
              const value=profile.totals[key];
              set(key,money(value,profile.currency),value!=null&&value<0);
            }
            set("winrate",profile.totals.winrate==null?"—":profile.totals.winrate.toFixed(2)+"%");
            set("trades",String(profile.totals.trades??"—"));
          }
          set("balance",money(profile.balanceTotals.balance,profile.balanceCurrency));
          set("equity",money(profile.balanceTotals.equity,profile.balanceCurrency));
          const stale=profile.verified.some(a=>a.last_error||a.status==="error");
          foot.textContent="Un estudiante, un ranking y un lotaje; cada operación pertenece a su cuenta original. "+
            (waiting?"El balance puede estar disponible mientras se importa el historial. Las estadísticas incluyen los historiales verificados. ":"")+
            (count&&!profile.currency?"No se suman importes de monedas distintas o no identificadas. ":"")+
            (stale?"Una cuenta muestra su última sincronización válida. ":"")+
            "El calendario y el historial reúnen las cuentas verificadas de la misma moneda.";
          return;
        }
        const ready=["active","waiting","error"].includes(primary.status)&&Boolean(primary.last_sync_at);
        state.textContent=(primary.broker_server||"MT5")+" · "+(primary.login_masked||"Cuenta")
          +(primary.last_error||primary.status==="error"?ready?" · Última actualización falló":" · Acceso MT5 sin verificar":primary.status==="waiting"?" · Verificando y sincronizando":ready?" · Sincronizada":" · Registrada, acceso MT5 sin verificar");
        if(!ready){
          clear();
          if(profile.balanceRecords.has(primary.id)){
            state.textContent="Saldo verificado · historial pendiente";
            set("balance",money(profile.balanceTotals.balance,profile.balanceCurrency));
            set("equity",money(profile.balanceTotals.equity,profile.balanceCurrency));
            foot.textContent="El historial se está sincronizando; el saldo fue confirmado por MT5.";
            return;
          }
          foot.textContent=primary.status==="error"
            ?"La sincronización presentó un error. Abre Mis cuentas MT4/MT5 para ver el detalle."
            :"La cuenta está registrada, pero aún no se ha verificado el acceso a MT5. Pulsa Actualizar estadísticas en Mis cuentas MT4/MT5 y mantén el conector abierto en Windows.";
          return;
        }
        const currency=primary.currency||"USD";
        set("balance",money(profile.balanceTotals.balance,profile.balanceCurrency));
        set("equity",money(profile.balanceTotals.equity,profile.balanceCurrency));
        set("winrate",primary.win_rate==null?"—":Number(primary.win_rate).toFixed(2)+"%");
        set("trades",String(primary.closed_trades??"—"));
        for(const [key,field] of [["month","month_net"],["today","today_net"],["week","week_net"],["net","net_profit"]]){
          const val=primary[field];
          set(key,money(val,currency),Number(val)<0);
        }
        allowPeriodRecords=Boolean(primary.is_primary);setPeriodRecords();
        const updated=new Date(primary.last_sync_at);
        foot.replaceChildren();
        foot.append(textEl("span","MT5 · Última actualización: "+(Number.isFinite(updated.getTime())
          ?updated.toLocaleString("es-PR",{timeZone:"America/Puerto_Rico",day:"numeric",month:"short",hour:"numeric",minute:"2-digit"}):"—")));
        const syncDetails=document.createElement("details");
        syncDetails.append(textEl("summary","Sobre la sincronización"),textEl("p","Hora y movimientos originales de MT5. Sincronización MT5 al entrar, recargar o solicitar una actualización. El calendario y el WinRate utilizan los cierres guardados."));
        foot.append(syncDetails);
      }catch(e){
        if(String(currentUser?.id||currentUser?.email||"")!==owner)return;
        if(currentUser?.role!=="student"||currentUser.status!=="active"||byId("portal")?.classList.contains("hidden"))return;
        renderBalance(lastVerifiedProfile?{...lastVerifiedProfile,stale:true}:{unavailable:true});
        allowPeriodRecords=false;
        state.textContent=lastVerifiedProfile?"Última lectura verificada · actualización pendiente":"No se pudieron consultar las estadísticas de MT5";
        foot.textContent="Comprueba tu sesión o abre Mis cuentas MT4/MT5. "+String(e?.message||"Error").slice(0,110);
      }finally{loading=false;refresh.disabled=false;}
    }
    // Poll only the lightweight status endpoint when the student visits Resumen.
    const timer=setInterval(()=>{
      if(!byId("dashboard")?.classList.contains("hidden"))void load();
    },30000);
    window.addEventListener("pagehide",event=>{if(!event.persisted)clearInterval(timer);});
    window.addEventListener("pageshow",()=>void load(true));
    window.addEventListener("online",()=>void load(true));
    new MutationObserver(()=>{if(!byId("dashboard")?.classList.contains("hidden"))void load(true);}).observe(byId("dashboard"),{attributes:true,attributeFilter:["class"]});
    document.addEventListener("visibilitychange",()=>{
      if(document.visibilityState==="visible"&&!byId("dashboard")?.classList.contains("hidden"))void load();
    });
    window.olonSummaryMt5Refresh=()=>load(true);
    window.addEventListener("olon:mt5-updated",()=>void load(true));
    window.addEventListener("olfx:virginia-session-ready",()=>void load(true));
    new MutationObserver(()=>{
      const u=typeof currentUser!=="undefined"?currentUser:null;
      if(byId("portal")?.classList.contains("hidden")||u?.role!=="student"||u.status!=="active"||String(u.id||u.email||"")!==summaryOwner){
        lastVerifiedProfile=null;summaryOwner=null;lastRequest=0;clear();renderBalance(null);
      }
      if(u?.role==="student"&&u.status==="active"&&!byId("portal")?.classList.contains("hidden"))void load();
    }).observe(byId("portal"),{attributes:true,attributeFilter:["class"]});
    window.addEventListener("olon:mt5-status",event=>void load(true,event.detail));
    return {block,load,setPeriodRecords};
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

    const kpiBlock=section("olSummaryKPIsBlock","Rendimiento consolidado","Historial de las cuentas verificadas del perfil MT5; si hay monedas distintas se muestra la cuenta principal.","comparacion");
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
      {label:"Balance MT5",source:"mBalance",empty:"—"},
      {label:"Resultado del período",source:"analyticsNet",empty:"—"},
      {label:"WinRate · período",source:"analyticsWinrate",empty:"—"},
      {label:"Operaciones del período",source:"analyticsSample",empty:"0",operation:true}
    ];
    let balanceMetric;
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
      if(item.source==="mBalance")balanceMetric={card,name,value};
    }
    kpiBlock.append(kpiGrid);

    const mtOverview=mt5Overview(profile=>{
      const {card,name,value}=balanceMetric;
      const accounts=profile?.accounts||[];
      const balances=profile?.balanceRecords||new Map();
      const multiple=accounts.length>1;
      name.textContent=multiple?(balances.size<accounts.length?"Balance parcial MT5":"Balance total MT5"):"Balance MT5";
      value.textContent=profile?.balanceCurrency?money(profile.balanceTotals.balance,profile.balanceCurrency):"—";
      const entries=accounts.map(account=>{
        const known=balances.get(account.id);
        const amount=known?money(known.balance,known.currency)+" "+known.currency:"Saldo pendiente";
        return (account.login_masked||"Cuenta MT5")+" · "+amount;
      });
      card.dataset.accountBalances=multiple?entries.join("\n"):"";
      card.dataset.accountCount=String(accounts.length);
      card.dataset.balanceStatus=multiple&&!profile.balanceCurrency&&balances.size===accounts.length
        ?"Consultar saldos por moneda":balances.size+" de "+accounts.length+" saldos verificados";
      const amount=v=>v!=null&&v!==""&&Number.isFinite(Number(v))?Number(v):null;
      const items=accounts.map(a=>{
        const observed=balances.get(a.id),verified=profile?.verified?.includes(a)===true;
        return {id:String(a.id),login:a.login_masked||"MT5",broker:a.broker_server||"MT5",primary:!!a.is_primary,
          balance:amount(observed?.balance),equity:amount(observed?.equity),currency:observed?.currency||null,
          deals:verified?amount(a.total_deals):null,verified,warning:!!a.last_error||a.status==="error",at:observed?.sampled_at||a.last_sync_at||null};
      });
      card.dataset.accountModel=JSON.stringify({items,stale:!!profile?.stale,unavailable:!!profile?.unavailable,source:profile?.source||null,currency:profile?.balanceCurrency||null,balance:amount(profile?.balanceTotals?.balance),equity:amount(profile?.balanceTotals?.equity)});
    });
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

    const growth=section("olSummaryGrowthBlock","Evolución del perfil MT5","Balance registrado · Historial de cuentas verificadas", "comparacion");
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
    layout.append(top,welcome,mtOverview.block,kpiBlock,growth,goalBlock,calendarBlock);
    dashboard.replaceChildren(layout);
    dashboard.classList.add("olSummaryFocused");

    dashboard.addEventListener("click",event=>{
      const trigger=event.target.closest("[data-summary-goto]");
      if(!trigger)return;
      const page=trigger.dataset.summaryGoto;
      const button=document.querySelector('#sidebar .portalNavLink[data-page="'+page+'"]');
      if(typeof window.showPage==="function"){
        window.showPage(page,button);
        if(trigger.dataset.openMt5Registration==="true")window.olonOpenMt5Registration?.();
      }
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
            if(value.dataset.kpiSource!=="mBalance"){value.textContent="—";value.classList.remove("negative");}
          });
        }else this.refresh();
      },
      refresh() {
        if(!window.olonMtRecords?.linked?.()){
          this.setConnectionState(false);return;
        }
        updateSummaryPeriod();
      }
    };
    void mtOverview.load(true);
    requestAnimationFrame(()=>window.dispatchEvent(new Event("resize")));
  }

  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});
  else init();
})();
