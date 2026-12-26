/* OLON administration: one shared workspace, using the existing page handlers. */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const VIEW_IDS = ["olfxBacktestBlock","olfxEmailIntelligenceBlock","olfxCommunicationBlock", "adminIndicatorBlock", "adminOverviewBlock", "adminStudentsBlock", "adminRequestsBlock", "olfxReferralAdminBlock", "olLeadershipAdminBlock", "olonLicenseAdminBlock", "olonRankingAdmin", "olonPerformanceBlock", "adminMt5AccountsBlock", "olfxCommandCenterBlock", "adminBillingBlock", "adminRebatesBlock", "olfxPartnerApiBlock", "adminReminderBlock", "olonMaintenanceAdminBlock"];
  const MENU = [
    {group:"General",id:"adminOverviewBlock",icon:"overview",name:"Resumen ejecutivo",desc:"Indicadores, seguimiento y decisiones de la academia",tab:"overview"},
    {group:"Academia",id:"adminStudentsBlock",icon:"people",name:"Estudiantes",desc:"Directorio, membresías y acceso",tab:"people"},
    {id:"adminMt5AccountsBlock",icon:"connect",name:"Cuentas MT5 de estudiantes",desc:"Cuentas vinculadas y estado de sincronización",tab:"people"},
    {id:"adminRequestsBlock",icon:"requests",name:"Solicitudes",desc:"Revisa los nuevos registros",counter:"adminRequestsNavCount",tab:"people"},
    {id:"olLeadershipAdminBlock",icon:"star",name:"Leadership Management",desc:"Crear grupos, líderes y subgrupos",tab:"people"},
    {id:"olfxReferralAdminBlock",icon:"people",name:"Referidos",desc:"Estudiantes, códigos y sus invitados",tab:"people"},
    {id:"olonLicenseAdminBlock",icon:"key",name:"Licencias VIP",desc:"Códigos, renovaciones y vencimientos",tab:"people"},
    {route:"academyAdminClassesPage",icon:"calendar",name:"Clases",desc:"Programa sesiones y administra grabaciones",tab:"overview"},
    {group:"Finanzas",id:"adminBillingBlock",icon:"invoice",name:"Facturación",desc:"Facturas, pagos y cuentas por cobrar",tab:"finance"},
    {id:"adminRebatesBlock",icon:"chart",name:"Volumen y rebates",desc:"Importa y consulta los reportes del bróker",tab:"finance"},
    {id:"olfxPartnerApiBlock",icon:"connect",name:"OLFX Partner API",desc:"Axi IB Partner · Session Guardian · Paid USD",tab:"finance"},
    {group:"Trading",id:"adminIndicatorBlock",icon:"key",name:"OLFX Indicators",desc:"Catálogo, solicitudes, vencimientos y activaciones",tab:"trading"},
    {id:"olfxCommandCenterBlock",icon:"pulse",name:"OLFX Command Center",desc:"Live data y rastreo eléctrico de sincronización",tab:"trading"},
    {id:"olfxBacktestBlock",icon:"chart",name:"Backtesting Intelligence",desc:"Bot oficial · OLFX Precision Scalper · XAUUSD en simulación",tab:"trading"},
    {id:"olonPerformanceBlock",icon:"pulse",name:"Rendimiento",desc:"Resultados de los traders por período",tab:"trading"},
    {id:"olonRankingAdmin",icon:"star",name:"Ranking / TOP LOTS",desc:"Clasificación de rendimiento y lotaje operado",tab:"trading"},
    {group:"Comunicación",route:"adminChat",icon:"message",name:"Mensajes",desc:"Conversaciones privadas con estudiantes",counter:"adminNavUnread",tab:"overview"},
    {id:"olfxCommunicationBlock",icon:"message",name:"OLFX Communication Center",desc:"Comunicaciones globales y borradores de correo",tab:"overview"},
    {id:"olfxEmailIntelligenceBlock",icon:"chart",name:"OLFX Email Intelligence",desc:"Consumo de Resend y actividad Auth en Virginia",tab:"overview"},
    {id:"adminReminderBlock",icon:"bell",name:"Recordatorios",desc:"Publica avisos y da seguimiento",tab:"overview"},
    {group:"Sistema",id:"olonMaintenanceAdminBlock",icon:"settings",name:"Mantenimiento",desc:"Controla la disponibilidad del portal",tab:"settings"}
  ];

  const GROUPS = [
    {key:"overview",name:"General",icon:"overview",members:["adminOverviewBlock"],labels:["Resumen ejecutivo"]},
    {key:"command",name:"System Control",icon:"pulse",members:["olfxCommandCenterBlock","olonMaintenanceAdminBlock","olonOwnAdminPage"],labels:["Command Center","Mantenimiento","Configuración avanzada"]},
    {key:"students",name:"Student Management",icon:"people",members:["adminStudentsBlock","adminMt5AccountsBlock","adminRequestsBlock","olonLicenseAdminBlock"],labels:["Estudiantes","Cuentas MT5","Solicitudes","Licencias VIP"],counter:"adminRequestsNavCount"},
    {key:"academy",name:"Academy Management",icon:"calendar",members:["academyAdminClassesPage","olLeadershipAdminBlock","olfxReferralAdminBlock"],labels:["Clases","Leadership","Referidos"]},
    {key:"trading",name:"Trading Intelligence",icon:"chart",members:["olonPerformanceBlock","olonRankingAdmin","adminIndicatorBlock","olfxBacktestBlock"],labels:["Rendimiento","Ranking","OLFX Indicators","Backtesting Intelligence"]},
    {key:"finance",name:"Financial Center",icon:"invoice",members:["adminBillingBlock","adminRebatesBlock","olfxPartnerApiBlock"],labels:["Facturación","Volumen y rebates","OLFX Partner API"]},
    {key:"communication",name:"Communication Center",icon:"message",members:["olfxCommunicationBlock","adminChat","olfxEmailIntelligenceBlock","adminReminderBlock"],labels:["Comunicados","Mensajes","Email Intelligence","Recordatorios"],counter:"adminNavUnread"},
  ];
  const ADVANCED_ROUTES = [{route:"olonOwnAdminPage",icon:"connect",name:"Configuración avanzada",desc:"Emparejamiento del agente Windows y credenciales de conexión"}];
  const ROUTE_ITEMS = [...MENU,...ADVANCED_ROUTES];
  const itemKey=item=>item.id||item.route;
  const itemByKey=key=>ROUTE_ITEMS.find(item=>itemKey(item)===key);
  const groupByKey=key=>GROUPS.find(group=>group.members.includes(key));
  function setDestination(button,key){
    const item=itemByKey(key);
    if(!item)return;
    delete button.dataset.adminOpen;delete button.dataset.adminRoute;
    if(item.id)button.dataset.adminOpen=item.id;
    else if(item.route)button.dataset.adminRoute=item.route;
  }
  const PATHS = {
    overview:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><path d="M3 14h7v7H3zM14 14h7v7h-7z"/>',
    people:'<circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6m2 4a5 5 0 0 1 3 5"/>',
    requests:'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
    key:'<circle cx="8" cy="8" r="5"/><path d="m12 12 9 9m-5-5 3-3m-6 0 3-3"/>',
    calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 11h18m-13 5h2m4 0h2"/>',
    invoice:'<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Zm3 5h6m-6 4h6"/>',
    chart:'<path d="M3 3v18h18M7 15l4-5 4 3 6-7"/>',
    receipt:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18m-13 5h4"/>',
    connect:'<rect x="3" y="3" width="18" height="12" rx="2"/><path d="M8 21h8m-4-6v6m-5-12 3-3m4 6 3-3"/>',
    pulse:'<path d="M2 12h5l3-8 4 16 3-8h5"/>',
    star:'<path d="m12 3 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1 3-6Z"/>',
    message:'<path d="M21 11a8 8 0 0 1-8 8H7l-4 3V6a3 3 0 0 1 3-3h7a8 8 0 0 1 8 8Z"/><path d="M7 8h10M7 12h7"/>',
    bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
    settings:'<path d="M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2.1 2.1m8.6 8.6 2.1 2.1m0-12.8-2.1 2.1m-8.6 8.6-2.1 2.1"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
    menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
    close:'<path d="m6 6 12 12M18 6 6 18"/>',
    search:'<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',
    lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>'
  };
  const icon = name => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+PATHS[name]+'</svg>';
  function isAdmin() {
    return typeof currentUser !== "undefined" && !!currentUser && typeof isAdminUser === "function" && isAdminUser(currentUser) && currentUser.status === "active";
  }
  // Administrator console: keep the visible, unlocked screen awake, never bypass OS locks.
  function installAdminAlwaysOn(){
    const portal=$("portal");if(!portal)return;
    let lock=null,requesting=false,retry=null,guarded=false;
    const active=()=>isAdmin()&&!document.hidden&&!portal.classList.contains("hidden")&&portal.classList.contains("portalReady")&&!portal.inert&&!portal.classList.contains("olfxPinLocked");
    function warn(event){if(!active())return;event.preventDefault();event.returnValue="";}
    function release(){const old=lock;lock=null;if(old&&!old.released)void old.release().catch(()=>{});}
    async function sync(){
      const on=active();
      if(on!==guarded){guarded=on;if(on)window.addEventListener("beforeunload",warn);else window.removeEventListener("beforeunload",warn);}
      if(!on){clearInterval(retry);retry=null;release();return;}
      if(!navigator.wakeLock?.request)return;
      if(!retry)retry=setInterval(sync,30000);
      if(requesting||(lock&&!lock.released))return;
      requesting=true;
      try{
        const next=await navigator.wakeLock.request("screen");
        if(!active()){await next.release();return;}
        lock=next;
        next.addEventListener("release",()=>{if(lock===next)lock=null;},{once:true});
      }catch{/* OS/browser may deny wake lock; retry only while visible. */}
      finally{requesting=false;}
    }
    new MutationObserver(sync).observe(portal,{attributes:true,attributeFilter:["class","inert"]});
    document.addEventListener("visibilitychange",sync);
    document.addEventListener("pointerdown",sync,{passive:true});
    window.addEventListener("pageshow",sync);
    window.addEventListener("pagehide",()=>{clearInterval(retry);retry=null;release();});
    void sync();
  }

  // Independent read-only mail monitor; no requests while hidden or locked.
  function installEmailIntelligence(admin,portal){
    const panel=document.getElementById("olfxEmailIntelligenceBlock")||document.createElement("section");
    panel.id="olfxEmailIntelligenceBlock";
    panel.className="adminWorkspaceCard";
    panel.setAttribute("aria-labelledby","olfxEmailHeading");
    if(!panel.querySelector("#eiRefresh"))panel.innerHTML=`<style>
#olfxEmailIntelligenceBlock{background:#000;color:#e9eef7;border:1px solid #292d36;border-radius:15px;padding:clamp(13px,2.5vw,24px)}
#olfxEmailIntelligenceBlock .ei-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:18px}
#olfxEmailIntelligenceBlock .ei-head h3{color:#f4f6fb;font-size:clamp(19px,3vw,26px);margin:6px 0}
#olfxEmailIntelligenceBlock .ei-kicker{color:#8daaff;letter-spacing:.14em;font-size:10px;font-weight:800}
#olfxEmailIntelligenceBlock .ei-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:12px}
#olfxEmailIntelligenceBlock .ei-card{background:#000;border:1px solid #292d36;border-radius:12px;padding:16px;min-width:0}
#olfxEmailIntelligenceBlock .ei-card h4{font-size:14px;color:#f4f6fb;margin:0 0 14px}
#olfxEmailIntelligenceBlock .ei-row{display:flex;justify-content:space-between;align-items:center;gap:12px;margin:9px 0;font-size:13px}
#olfxEmailIntelligenceBlock .ei-row span,#olfxEmailIntelligenceBlock .ei-muted{color:#9ba8bc;font-size:12px;overflow-wrap:anywhere;line-height:1.5}
#olfxEmailIntelligenceBlock .ei-row strong{color:#eaf0ff;text-align:right;font-variant-numeric:tabular-nums}
#olfxEmailIntelligenceBlock .ei-total{font-size:clamp(23px,4vw,32px)!important;font-weight:800;letter-spacing:-.04em}
#olfxEmailIntelligenceBlock .ei-track{height:7px;background:#1b2029;border-radius:10px;overflow:hidden;margin:12px 0}
#olfxEmailIntelligenceBlock .ei-bar{display:block;height:100%;background:#50d6a5;width:0;transition:width .5s ease;border-radius:10px}
#olfxEmailIntelligenceBlock .ei-state{font-size:11px;color:#9ba8bc;border:1px solid #292d36;padding:5px 10px;border-radius:8px;display:inline-block}
#olfxEmailIntelligenceBlock .ei-state[data-status=ok]{color:#50d6a5;border-color:#265745}
#olfxEmailIntelligenceBlock .ei-state[data-status=unavailable],#olfxEmailIntelligenceBlock .ei-state[data-status=no_records]{color:#ffcc75;border-color:#684f26}
#olfxEmailIntelligenceBlock .ei-history{display:flex;gap:5px;align-items:flex-end;height:86px;margin:10px 0}
#olfxEmailIntelligenceBlock .ei-col{flex:1;min-width:0;text-align:center;display:flex;flex-direction:column;justify-content:flex-end;height:100%;gap:4px;font-size:10px;color:#9ba8bc}
#olfxEmailIntelligenceBlock .ei-col i{display:block;background:#688cfa;border-radius:3px 3px 0 0}
#olfxEmailIntelligenceBlock .ei-sync{background:#111b30;color:#b3c7ff;border:1px solid #364d80;border-radius:8px;padding:10px 14px;font:inherit;font-size:12px;cursor:pointer}
#olfxEmailIntelligenceBlock .ei-sync:disabled{opacity:.5;cursor:wait}
@media(prefers-reduced-motion:reduce){#olfxEmailIntelligenceBlock .ei-bar{transition:none}}
</style><div class="ei-head"><div><div class="ei-kicker">OLFX / NEXUS · VIRGINIA</div><h3 id="olfxEmailHeading">OLFX Email Intelligence</h3><div class="ei-muted">Cuotas reales y actividad de autenticación · Solo lectura</div></div><button class="ei-sync" type="button" id="eiRefresh">Sincronizar ahora</button></div>
<div class="ei-head"><span class="ei-state" id="eiStatus" role="status">Sin verificar</span><span class="ei-muted" id="eiUpdated">Última sincronización: —</span></div>
<div class="ei-grid">
<div class="ei-card"><h4>RESEND · HOY</h4><div class="ei-row"><span>Consumo de cuota</span><strong class="ei-total" id="eiDaily">—</strong></div><div class="ei-track" aria-hidden="true"><i class="ei-bar" id="eiDailyBar"></i></div><div class="ei-row"><span>Enviados</span><strong id="eiDailySent">—</strong></div><div class="ei-row"><span>Recibidos</span><strong id="eiDailyReceived">—</strong></div><div class="ei-row"><span>Disponibles</span><strong id="eiDailyLeft">—</strong></div><div class="ei-muted" id="eiDailyReset">Reinicio: —</div></div>
<div class="ei-card"><h4>RESEND · ESTE MES</h4><div class="ei-row"><span>Consumo de cuota</span><strong class="ei-total" id="eiMonthly">—</strong></div><div class="ei-track" aria-hidden="true"><i class="ei-bar" id="eiMonthlyBar"></i></div><div class="ei-row"><span>Enviados</span><strong id="eiMonthlySent">—</strong></div><div class="ei-row"><span>Recibidos</span><strong id="eiMonthlyReceived">—</strong></div><div class="ei-row"><span>Disponibles</span><strong id="eiMonthlyLeft">—</strong></div><div class="ei-row"><span>Consumo</span><strong id="eiMonthlyPct">—</strong></div><div class="ei-muted" id="eiMonthlyReset">Reinicio: —</div></div>
<div class="ei-card"><h4>RESEND · ENTREGABILIDAD</h4><div class="ei-row"><span>Entregados</span><strong id="eiDelivered">—</strong></div><div class="ei-row"><span>Fallidos</span><strong id="eiFailed">—</strong></div><div class="ei-row"><span>Rebotados</span><strong id="eiBounced">—</strong></div><div class="ei-history" id="eiChart" aria-label="Envíos diarios"></div><div class="ei-muted" id="eiMetricsPeriod">Sin métricas verificadas.</div></div>
<div class="ei-card"><h4>SUPABASE AUTH · VIRGINIA</h4><div class="ei-row"><span>Auditoría</span><strong id="eiAuthState">—</strong></div><div class="ei-row"><span>Recuperación (hoy / mes)</span><strong id="eiRecovery">—</strong></div><div class="ei-row"><span>Confirmación (hoy / mes)</span><strong id="eiConfirm">—</strong></div><div class="ei-row"><span>Reautenticación (hoy / mes)</span><strong id="eiReauth">—</strong></div><div class="ei-row"><span>Invitaciones (hoy / mes)</span><strong id="eiInvite">—</strong></div><div class="ei-muted" id="eiAuthNote">Son eventos de Auth, no pruebas de correos entregados.</div><div id="eiAuthHistory"></div></div>
</div><p class="ei-muted" style="margin:16px 0 0">Resend informa consumo a nivel de cuenta. Los eventos de Supabase no se suman a la cuota de Resend para evitar duplicar envíos SMTP. Actualización cada 5 minutos únicamente con este panel visible. Fechas de Auth: Puerto Rico.</p>`;
    admin.append(panel);
    const get=id=>panel.querySelector("#"+id),fmt=n=>typeof n==="number"&&Number.isFinite(n)?n.toLocaleString("es-PR"):"—";
    const write=(id,v)=>{get(id).textContent=v;};
    let running=false,timer=null,controller=null,lastOwner=null,lastRead=0;
    const visible=()=>isAdmin()&&!document.hidden&&!portal.classList.contains("hidden")&&!portal.inert&&!portal.classList.contains("olfxPinLocked")&&!panel.closest("[hidden],.hidden,[inert]")&&panel.getClientRects().length>0;
    const time=v=>{if(!v)return "—";const d=new Date(v);return Number.isNaN(d.getTime())?"—":d.toLocaleString("es-PR",{timeZone:"America/Puerto_Rico"});};
    function quota(prefix,q){
      const has=!!q&&typeof q.used==="number", cap=has&&typeof q.limit==="number", pct=cap&&q.limit>0?q.used/q.limit*100:null;
      write(prefix,has?fmt(q.used)+" / "+(cap?fmt(q.limit):"Sin límite"):"—");
      write(prefix+"Sent",fmt(q?.sent));write(prefix+"Received",fmt(q?.received));write(prefix+"Left",cap?fmt(Math.max(0,q.limit-q.used)):has?"Sin límite":"—");
      write(prefix+"Reset","Reinicio: "+time(q?.resets_at));
      if(prefix==="eiMonthly")write("eiMonthlyPct",pct===null?"—":pct.toFixed(1)+"%");
      const bar=get(prefix+"Bar");bar.style.width=pct===null?"0%":Math.min(100,pct)+"%";
      bar.style.background=pct>=100?"#f36c73":pct>=90?"#f39a50":pct>=70?"#f2ce6e":"#50d6a5";
    }
    function render(result){
      const res=result?.resend,auth=result?.auth,m=res?.metrics;
      quota("eiDaily",res?.daily);quota("eiMonthly",res?.monthly);
      write("eiDelivered",fmt(m?.delivered));write("eiFailed",fmt(m?.failed));write("eiBounced",fmt(m?.bounced));
      const chart=get("eiChart");chart.replaceChildren();
      const days=(m?.daily||[]).filter(x=>typeof x.sent==="number").slice(-14);
      const max=Math.max(1,...days.map(x=>x.sent));
      for(const x of days){const d=document.createElement("div"),b=document.createElement("i"),t=document.createElement("span");d.className="ei-col";const day=String(x.period).slice(8,10);d.title=String(x.period)+": "+fmt(x.sent)+" enviados";b.style.height=Math.max(x.sent?3:0,x.sent/max*60)+"px";t.textContent=day;d.append(b,t);chart.append(d);}
      write("eiMetricsPeriod",m?time(m.start)+" — "+time(m.end):"Sin métricas verificadas.");
      const status=get("eiStatus");status.dataset.status=res?.state||"unavailable";
      const p=res?.monthly?.limit>0?res.monthly.used/res.monthly.limit*100:0,dp=res?.daily?.limit>0?res.daily.used/res.daily.limit*100:0;
      const high=Math.max(p,dp);write("eiStatus",res?.state==="ok"?(high>=100?"Límite alcanzado":high>=90?"Consumo crítico":high>=70?"Consumo elevado":"Resend conectado"):res?.reason||"Sin datos de Resend");
      if(res?.state==="ok"&&high>=70)status.dataset.status="unavailable";
      write("eiAuthState",auth?.state==="ok"?"Registros disponibles":auth?.state==="no_records"?"Sin registros":"No disponible");
      const rows=auth?.rows||[];
      for(const [id,key] of [["eiRecovery","user_recovery_requested"],["eiConfirm","user_confirmation_requested"],["eiReauth","user_reauthenticate_requested"],["eiInvite","user_invited"]]){
        const row=rows.find(x=>x.action===key);
        write(id,auth?.state==="ok"?fmt(row?.today??0)+" / "+fmt(row?.month??0):"—");
      }
      write("eiAuthNote",auth?.state==="ok"?"Cobertura desde "+time(auth.coverage?.oldest)+". Solicitudes, no correos entregados; confirmación también puede incluir teléfono.":auth?.reason||"Sin datos de auditoría.");
      const history=get("eiAuthHistory");history.replaceChildren();
      if(auth?.state==="ok"&&Array.isArray(auth.history)){for(const item of auth.history){const row=document.createElement("div"),label=document.createElement("span"),count=document.createElement("strong");row.className="ei-row";label.textContent=String(item.month);count.textContent=fmt(item.count);row.append(label,count);history.append(row);}}
      write("eiUpdated","Última sincronización: "+time(result?.updated_at));
    }
    async function refresh(){
      if(!visible()||running)return;
      const owner=currentUser.id;running=true;lastRead=Date.now();get("eiRefresh").disabled=true;
      controller=new AbortController();
      try{
        const {data:{session}}=await supabaseClient.auth.getSession();
        if(!visible()||currentUser.id!==owner)return;
        if(!session)throw Error("Inicia sesión nuevamente.");
        const res=await fetch("https://ucmfiqvppsemplfarqme.supabase.co/functions/v1/olfx-email-intelligence",{method:"POST",headers:{Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},body:"{}",signal:controller.signal});
        const result=await res.json();if(!res.ok)throw Error(result.error||"Error de conexión");
        if(visible()&&currentUser.id===owner){render(result);lastRead=Date.now();}
      }catch(e){if(visible()&&currentUser.id===owner&&e.name!=="AbortError"){render(null);write("eiStatus",e.message||"Consulta no disponible");lastRead=Date.now();}}
      finally{running=false;controller=null;get("eiRefresh").disabled=false;sync();}
    }
    function sync(){
      clearTimeout(timer);timer=null;
      if(!visible()){controller?.abort();return;}
      if(lastOwner!==currentUser.id){lastOwner=currentUser.id;lastRead=0;render(null);}
      if(running)return;
      const delay=Math.max(0,300000-(Date.now()-lastRead));
      timer=setTimeout(()=>void refresh(),delay);
    }
    get("eiRefresh").addEventListener("click",()=>void refresh());
    document.addEventListener("visibilitychange",sync);
    window.addEventListener("pagehide",()=>{clearTimeout(timer);controller?.abort();});
    return sync;
  }

  function installPartnerApi(admin,portal){
    if($("olfxPartnerApiBlock"))return ()=>{};
    const panel=document.createElement("section");panel.id="olfxPartnerApiBlock";panel.className="adminWorkspaceCard";panel.innerHTML=`
    <style>#olfxPartnerApiBlock{padding:14px;color:#dce9f1;background:#000;border:1px solid #263945;border-radius:8px}#olfxPartnerApiBlock .pa-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:8px;margin:12px 0}#olfxPartnerApiBlock .pa-cell{border:1px solid #263945;padding:10px;min-width:0}#olfxPartnerApiBlock small,#olfxPartnerApiBlock label{color:#9ab1bc;font-size:11px}#olfxPartnerApiBlock strong{display:block;color:#c9f7ff;margin-top:4px;overflow-wrap:anywhere}#olfxPartnerApiBlock input:not([type=checkbox]){display:block;width:100%;box-sizing:border-box;background:#081014;color:#e4f5fa;border:1px solid #334c58;padding:8px;border-radius:4px}#olfxPartnerApiBlock button{background:#0a1b22;color:#d0f6ff;border:1px solid #3a788a;padding:9px 12px;border-radius:5px;cursor:pointer}#olfxPartnerApiBlock button:disabled{opacity:.5;cursor:wait}#olfxPartnerApiBlock .pa-actions{display:flex;gap:8px;flex-wrap:wrap}#olfxPartnerApiBlock p{font-size:12px;line-height:1.5;overflow-wrap:anywhere}</style>
    <small>OLFX / PARTNER · VIRGINIA · V1.0</small><h3>OLFX Partner API</h3><p>AXI Settled Rebates · Paid USD · Descarga programada T+2 hábiles · Estado real, sin datos simulados. El agente requiere autorización de Axi y una sesión válida.</p>
    <div class="pa-grid"><div class="pa-cell"><small>Session Guardian / agente</small><strong id="paState">Sin verificar</strong></div><div class="pa-cell"><small>Rebates pagados USD</small><strong id="paTotal">—</strong></div><div class="pa-cell"><small>Lotaje</small><strong id="paVolume">—</strong></div><div class="pa-cell"><small>Cuentas con operaciones</small><strong id="paAccounts">—</strong></div><div class="pa-cell"><small>Registros Paid</small><strong id="paRows">—</strong></div><div class="pa-cell"><small>Último contacto</small><strong id="paHeartbeat">—</strong></div><div class="pa-cell"><small>Último reporte completo</small><strong id="paSuccess">—</strong></div><div class="pa-cell"><small>Período leído</small><strong id="paPeriod">—</strong></div></div>
    <form id="paForm"><div class="pa-grid"><label>Desde<input id="paFrom" type="date" required></label><label>Hasta<input id="paTo" type="date" required></label><label>UTC de Closed Time (confirmar en Axi)<input id="paTimezone" placeholder="+00:00" pattern="[+-][0-9]{2}:[0-9]{2}" required></label></div><p><label><input id="paEnabled" type="checkbox"> Autorizar descarga automática de lunes a viernes a las 8:00 a. m. PR · T+2 días hábiles (solo con permiso de Axi)</label></p><div class="pa-actions"><button type="submit">Guardar configuración</button><button type="button" id="paPair">Generar clave del agente</button><button type="button" id="paSync">Sincronizar ahora</button><button type="button" id="paRefresh">Actualizar estado</button><a href="./rebates-connect/partner_agent.py?v=20261214-reader-v5" download>Descargar agente Python</a><a href="./rebates-connect/browser-extension/report-parser.js?v=20261214-reader-v5" download>Descargar parser</a></div></form>
    <div id="paKeyBox" hidden><p>Clave de emparejamiento: cópiala en la VPS, no la compartas. Solo se muestra ahora.</p><input id="paKey" type="text" readonly autocomplete="off" spellcheck="false" aria-label="Clave privada" style="user-select:text!important;-webkit-user-select:text!important;pointer-events:auto!important"><div class="pa-actions"><button type="button" id="paCopy">Copiar clave</button><button type="button" id="paDownloadKey">Descargar archivo de conexión</button><button type="button" id="paHide">Ocultar clave</button></div><p id="paCopyStatus" role="status"></p></div><p id="paMessage" role="status">Esperando consulta de Virginia.</p><p>La sincronización conserva el último reporte válido; un dato anterior no se considera una sesión activa. El rango máximo inicial es de 32 días naturales. No incluye pendientes ni clientes sin operaciones.</p>`;
    admin.append(panel);
    let busy=false,loaded=false,lastOwner=null,keyTimer=null;
    const stateLabels={not_connected:"No conectado",waiting_login:"Inicia sesión en Axi",checking:"Consultando",session_expired:"Sesión expirada",blocked:"Bloqueado por Axi",rate_limited:"Límite de consultas",schema_error:"Reporte no validado",network_error:"Error de red",paused:"Pausado",ready:"Reporte confirmado"};
    const date=v=>v?new Date(v).toLocaleString("es-PR",{timeZone:"America/Puerto_Rico"}):"—";
    const txt=(id,v)=>{$(id).textContent=v??"—";};
    function clearKey(){clearTimeout(keyTimer);keyTimer=null;$("paKey").value="";$("paKeyBox").hidden=true;$("paCopyStatus").textContent="";}
    function clearData(){for(const id of ["paState","paTotal","paVolume","paAccounts","paRows","paHeartbeat","paSuccess","paPeriod"])txt(id,"—");clearKey();loaded=false;}
    async function call(action,payload){if(!isAdmin())throw Error("Acceso administrativo requerido");const api=window.olfxVirginiaRealtime?.partnerAction;if(!api)throw Error("Conexión Virginia todavía no disponible");return api(action,payload);}
    function render(d,fill){
      const s=d.snapshot,c=d.config;
      const age=s.agent_at?Date.now()-Date.parse(s.agent_at):Infinity;
      txt("paState",!c.enabled?"Desactivado":!s.agent_at?"Sin agente conectado":age>720000?"Sin contacto reciente":stateLabels[s.agent_state]||"Sin verificar");
      txt("paTotal",s.total_usd==null?"—":new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:2}).format(Number(s.total_usd)));
      txt("paVolume",s.volume??"—");txt("paAccounts",s.accounts);txt("paRows",s.row_count);txt("paHeartbeat",date(s.agent_at));txt("paSuccess",date(s.last_success));txt("paPeriod",s.report_from?s.report_from+" → "+s.report_to:"—");
      if(fill||!loaded){$("paEnabled").checked=c.enabled;$("paFrom").value=c.from_date||"";$("paTo").value=c.to_date||"";$("paTimezone").value=c.source_timezone||"";loaded=true;}
      return s;
    }
    async function run(action="read",payload,fill=false){
      if(busy||!isAdmin())return;busy=true;const owner=currentUser.id;
      if(lastOwner!==owner){clearData();lastOwner=owner;}
      panel.querySelectorAll("button").forEach(b=>b.disabled=true);
      try{if(action!=="read")await call(action,payload);const data=await call("read");if(!isAdmin()||currentUser.id!==owner)return;render(data,fill);
      txt("paMessage",action==="sync"?"Solicitud registrada; el agente debe recogerla.":action==="configure"?"Configuración confirmada en Virginia.":action==="pair"?"Clave nueva confirmada. La anterior quedó revocada.":"Estado consultado en Virginia.");return true;}
      catch(e){if(isAdmin()&&currentUser.id===owner)txt("paMessage",e.message||"Consulta fallida");return false;}
      finally{busy=false;panel.querySelectorAll("button").forEach(b=>b.disabled=false);}
    }
    $("paForm").addEventListener("submit",e=>{e.preventDefault();if(!isAdmin())return;const from=$("paFrom").value,to=$("paTo").value,tz=$("paTimezone").value;if(Date.parse(to)<Date.parse(from)||Date.parse(to)-Date.parse(from)>31*86400000||!/^([+-])(?:0[0-9]|1[0-4]):[0-5][0-9]$/.test(tz)){txt("paMessage","Revisa el rango de fechas y la zona UTC.");return;}void run("configure",{enabled:$("paEnabled").checked,from_date:from,to_date:to,source_timezone:tz},true);});
    $("paPair").addEventListener("click",async()=>{if(!isAdmin()||busy||!confirm("Generar una nueva clave revocará la anterior. ¿Continuar?"))return;clearKey();const key=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join("");const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(key))),b=>b.toString(16).padStart(2,"0")).join("");const owner=currentUser.id;if(await run("pair",{token_hash:hash})&&isAdmin()&&currentUser.id===owner){$("paKey").value=key;$("paKeyBox").hidden=false;$("paCopyStatus").textContent="Copia la clave o descarga el archivo de conexión directamente en el VPS. Disponible durante 5 minutos.";keyTimer=setTimeout(clearKey,300000);}});
    $("paCopy").onclick=async()=>{if(!isAdmin()||portal.classList.contains("olfxPinLocked")||portal.inert||$("paKeyBox").hidden)return;const field=$("paKey"),key=field.value;if(!/^[0-9a-f]{64}$/.test(key))return;let copied=false;try{await navigator.clipboard.writeText(key);copied=true;}catch{try{field.focus();field.select();field.setSelectionRange(0,key.length);copied=document.execCommand("copy");}catch{}}$("paCopyStatus").textContent=copied?"Clave copiada. Pégala únicamente en tu agente de la VPS.":"No se pudo copiar automáticamente. Mantén pulsado el campo y selecciona Copiar.";};
    $("paDownloadKey").onclick=()=>{if(!isAdmin()||portal.classList.contains("olfxPinLocked")||portal.inert||$("paKeyBox").hidden)return;const key=$("paKey").value;if(!/^[0-9a-f]{64}$/.test(key))return;const url=URL.createObjectURL(new Blob([key+"\n"],{type:"text/plain"}));const a=document.createElement("a");a.href=url;a.download="OLFX-Partner-Conexion.olfxkey";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);$("paCopyStatus").textContent="Descarga solicitada. Abre el archivo desde el agente en la VPS y elimínalo después. No lo compartas."};
    $("paKey").addEventListener("click",()=>{if(isAdmin()&&!$("paKeyBox").hidden){$("paKey").select();$("paKey").setSelectionRange(0,$("paKey").value.length);}});
    $("paHide").onclick=clearKey;$("paSync").onclick=()=>void run("sync");$("paRefresh").onclick=()=>void run();
    const visible=()=>isAdmin()&&!document.hidden&&!portal.classList.contains("hidden")&&!portal.inert&&!portal.classList.contains("olfxPinLocked")&&!panel.closest("[hidden],.hidden,[inert]")&&panel.getClientRects().length>0;
    setInterval(()=>{if(visible())void run();else if(!isAdmin()||portal.classList.contains("hidden")||portal.classList.contains("olfxPinLocked"))clearData();else if(!panel.getClientRects().length)clearKey();},60000);
    return ()=>{if(visible())void run();};
  }

  function init() {
    const admin=$("admin"), portal=$("portal"), nav=admin?.querySelector(".adminWorkspaceNav");
    if(!admin || !portal || !nav || $("olAdminWorkspace"))return;
    installAdminAlwaysOn();
    const syncEmail=installEmailIntelligence(admin,portal);
    const syncPartner=installPartnerApi(admin,portal);
    const original=Array.from(admin.children);
    const subject=$("olfxCommSubject"), body=$("olfxCommBody");
    if(subject&&body){
      const previewFrame=$("olfxCommEmailFrame");
      let certificateImage=null;
      const certAnchor='<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:24px 0;">';
      const localCertificateHtml=html=>certificateImage?html.replace(certAnchor,'<div style="margin:24px 0;text-align:center"><div style="font-size:12px;font-weight:bold;color:#475569;margin-bottom:10px">CERTIFICADO OFICIAL</div><img src="'+certificateImage.src+'" alt="Certificado de Consistencia del Mercado" width="536" style="display:block;width:100%;max-width:536px;height:auto;margin:0 auto;border:0"></div>'+certAnchor):html;
      const resizeCampaignPreview=()=>{
        if(!previewFrame)return;
        try{
          const doc=previewFrame.contentDocument;
          if(!doc?.body)return;
          const height=Math.ceil(doc.body.getBoundingClientRect().height);
          if(height>0)previewFrame.style.setProperty("height",height+2+"px","important");
        }catch{}
      };
      previewFrame?.addEventListener("load",()=>{
        resizeCampaignPreview();
        try{previewFrame.contentDocument?.querySelectorAll("img").forEach(img=>{if(!img.complete)img.addEventListener("load",resizeCampaignPreview,{once:true});});}catch{}
      });
      if(previewFrame&&typeof ResizeObserver==="function"){
        let lastWidth=0;
        const frameObserver=new ResizeObserver(entries=>{
          const width=entries[0]?.contentRect.width||0;
          if(width!==lastWidth){lastWidth=width;resizeCampaignPreview();}
        });
        frameObserver.observe(previewFrame);
      }
      const renderCampaignPreview=html=>{
        if(!previewFrame||typeof html!=="string"||!html.startsWith("<!doctype html>"))return false;
        if(previewFrame.srcdoc!==html)previewFrame.srcdoc=html;
        return true;
      };
      const preview=()=>{
        if(typeof window.olfxRenderEmail==="function"&&renderCampaignPreview(localCertificateHtml(window.olfxRenderEmail(subject.value,body.value))))return;
        // Retain compatibility with the previous HTML during a cached-page transition.
        const oldSubject=$("olfxCommPreviewSubject"),oldBody=$("olfxCommPreviewBody");
        if(oldSubject)oldSubject.textContent=subject.value||"Asunto del correo";
        if(oldBody)oldBody.textContent=(body.value||"Tu mensaje aparecerá aquí.").replace(/\n\nAtentamente,[\s\S]*$/i,"").replace(/\nErick Delgado[^\n]*$/i,"");
      };
      subject.addEventListener("input",preview);body.addEventListener("input",preview);
      const audience=$("olfxCommAudience"), individual=$("olfxCommIndividual"), search=$("olfxCommSearch"), student=$("olfxCommStudent");
      let recipients=[], recipientOwner=null, requestVersion=0;
      function renderRecipients(){
        const selected=student.value,q=search.value.trim().toLowerCase();
        student.replaceChildren(new Option("Selecciona un estudiante",""));
        for(const u of recipients){const label=(u.full_name||"Sin nombre")+" · "+u.email;if(label.toLowerCase().includes(q))student.add(new Option(label,u.id));}
        if([...student.options].some(o=>o.value===selected))student.value=selected;
      }
      async function loadRecipients(){
        if(!isAdmin())return;
        const uid=currentUser.id, version=++requestVersion;
        recipients=[];recipientOwner=null;renderRecipients();student.disabled=true;
        try{
          const rows=[];
          for(let start=0;;start+=500){
            const {data,error}=await supabaseClient.from("profiles").select("id,full_name,email").eq("role","student").not("email","is",null).order("id").range(start,start+499);
            if(error)throw error;rows.push(...(data||[]));if(!data||data.length<500)break;
          }
          if(version!==requestVersion||!isAdmin()||currentUser.id!==uid)return;
          recipients=rows.filter(u=>u.email).sort((a,b)=>(a.full_name||a.email).localeCompare(b.full_name||b.email));recipientOwner=uid;renderRecipients();
          $("olfxCommStatus").textContent=recipients.length+" estudiantes disponibles.";
        }catch{if(version===requestVersion)$("olfxCommStatus").textContent="No se pudo cargar el directorio de estudiantes.";}
        finally{if(version===requestVersion)student.disabled=false;}
      }
      audience.addEventListener("change",()=>{individual.hidden=audience.value!=="individual";if(!individual.hidden)void loadRecipients();else{++requestVersion;recipients=[];recipientOwner=null;search.value="";renderRecipients();}});
      search.addEventListener("input",()=>{if(isAdmin()&&recipientOwner===currentUser.id)renderRecipients();});
      
      // Private institutional certificates: only the assigned profile may receive its file.
      const certificateCard=document.createElement("section");
      certificateCard.className="adminWorkspaceCard";
      certificateCard.id="olfxCommCertificateCard";
      certificateCard.innerHTML='<span class="adminSectionEyebrow">OLON SOCIETY ACADEMY · RECONOCIMIENTOS</span><h3 style="margin:8px 0">Certificados de Consistencia del Mercado</h3><p>Selecciona un certificado para preparar un correo individual con su archivo PNG adjunto.</p><div id="olfxCommCertificateList" style="display:grid;gap:8px"></div><div class="adminActions" style="margin-top:10px"><button type="button" class="btn secondary" id="olfxCommCertificateLoad">Consultar certificados</button><button type="button" class="btn secondary" id="olfxCommCertificateClear" hidden>Quitar certificado</button></div><div id="olfxCommCertificateVisual" hidden style="margin-top:14px"><div id="olfxCommCertificateScroll" style="overflow:auto;max-height:70vh;border-radius:8px;background:#e9edf3;text-align:center"><img id="olfxCommCertificateImage" alt="Certificado original" style="display:block;width:100%;max-width:560px;height:auto;margin:auto;cursor:zoom-in"></div><div class="adminActions" style="margin-top:10px"><button type="button" class="btn secondary" id="olfxCommCertificateZoom">Ampliar certificado</button><a class="btn secondary" id="olfxCommCertificateDownload" download>Descargar PNG original</a></div></div><p id="olfxCommCertificateState" role="status">Los archivos son privados y solo se envían al estudiante correspondiente.</p>';
      audience.closest("label").before(certificateCard);
      let selectedCertificate=null,certificateOwner=null,certificateLoading=false;
      const certState=$("olfxCommCertificateState"),certList=$("olfxCommCertificateList"),certLoad=$("olfxCommCertificateLoad"),certClear=$("olfxCommCertificateClear");
      const certVisual=$("olfxCommCertificateVisual"),certImg=$("olfxCommCertificateImage"),certZoom=$("olfxCommCertificateZoom"),certDownload=$("olfxCommCertificateDownload");
      let imageVersion=0,certZoomed=false;
      const certAccess=()=>isAdmin()&&!portal.inert&&!portal.classList.contains("olfxPinLocked")&&!portal.classList.contains("hidden");
      function zoomCertificate(){
        if(!certAccess()||!certificateImage)return;
        certZoomed=!certZoomed;certImg.style.width=certZoomed?Math.max(1200,certImg.naturalWidth)+"px":"100%";certImg.style.maxWidth=certZoomed?"none":"560px";certImg.style.margin=certZoomed?"0":"auto";certImg.style.cursor=certZoomed?"zoom-out":"zoom-in";certZoom.textContent=certZoomed?"Reducir certificado":"Ampliar certificado";
        if(!certZoomed){$("olfxCommCertificateScroll").scrollLeft=0;$("olfxCommCertificateScroll").scrollTop=0;}
      }
      certZoom.onclick=zoomCertificate;certImg.onclick=zoomCertificate;
      certDownload.addEventListener("click",e=>{if(!certAccess()||!certificateImage)e.preventDefault();});
      function resetCertificateImage(){
        ++imageVersion;certificateImage=null;certVisual.hidden=true;certImg.removeAttribute("src");certDownload.removeAttribute("href");certDownload.removeAttribute("download");certZoomed=false;certImg.style.width="100%";certImg.style.maxWidth="560px";certImg.style.margin="auto";certImg.style.cursor="zoom-in";certZoom.textContent="Ampliar certificado";
      }
      async function loadCertificateImage(c){
        const version=imageVersion,owner=currentUser.id;
        const stillCurrent=()=>version===imageVersion&&certAccess()&&currentUser.id===owner&&selectedCertificate===c;
        try{
          const {data:{session}}=await supabaseClient.auth.getSession();
          if(!session)throw Error("Inicia sesión nuevamente.");
          const res=await fetch("https://ucmfiqvppsemplfarqme.supabase.co/functions/v1/olfx-communication-ai",{method:"POST",cache:"no-store",headers:{Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},body:JSON.stringify({action:"certificate_image",audience:"individual",student:c.student_id,certificate:c.filename})});
          const data=await res.json();
          if(!stillCurrent())return;
          if(!res.ok)throw Error(data.error||"No se pudo cargar el certificado.");
          if(data.filename!==c.filename||data.student_id!==c.student_id||!(/^[a-f0-9]{64}$/).test(data.hash)||typeof data.content_b64!=="string"||data.content_b64.length>8000000||!(/^iVBORw0KGgo[A-Za-z0-9+/=]+$/).test(data.content_b64))throw Error("La imagen no corresponde al certificado.");
          const src="data:image/png;base64,"+data.content_b64;
          const probe=new Image();
          await new Promise((resolve,reject)=>{probe.onload=resolve;probe.onerror=()=>reject(Error("No se pudo abrir el PNG original."));probe.src=src;});
          if(!stillCurrent())return;
          certificateImage={src,hash:data.hash};certImg.src=src;certImg.alt="Certificado de "+c.display_name;certDownload.href=src;certDownload.download=c.filename;certVisual.hidden=false;preview();
          certState.textContent="Imagen original y adjunto verificados · "+(c.profile_name||c.display_name)+". Listo para revisar.";
        }catch(e){if(stillCurrent())certState.textContent=(e.message||"No se pudo cargar la imagen.")+" Selecciona nuevamente el certificado para reintentar.";}
      }
      function clearCertificate(){
        resetCertificateImage();
        if(!selectedCertificate)return;
        selectedCertificate=null;audience.disabled=false;search.disabled=false;student.disabled=false;certClear.hidden=true;
        subject.value="";body.value="";preview();
        audience.dispatchEvent(new Event("change"));
        certState.textContent="Certificado retirado del borrador.";
      }
      function selectCertificate(c){
        if(!certAccess()||certificateOwner!==currentUser.id||$("olfxCommSend")?.disabled)return;
        resetCertificateImage();selectedCertificate=c;
        ++requestVersion;recipients=[];recipientOwner=null;
        audience.value="individual";audience.disabled=true;individual.hidden=false;search.value="";search.disabled=true;
        student.replaceChildren(new Option(c.profile_name||c.display_name,c.student_id,true,true));student.disabled=true;certClear.hidden=false;
        subject.value="Reconocimiento oficial | Certificado de Consistencia del Mercado";
        body.value="Estimado "+c.display_name+":\n\nEn nombre de Olon Society Academy, te felicitamos por tu disciplina, constancia, compromiso y gestión del riesgo en los mercados financieros.\n\nAdjuntamos tu Certificado de Consistencia del Mercado como reconocimiento a tu esfuerzo y evolución como trader.\n\nContinúa trabajando con disciplina, paciencia y compromiso con tu plan de trading. Que este reconocimiento sea el comienzo de muchos más logros.\n\n¡Felicidades!";
        preview();
        certState.textContent="Cargando imagen original de "+(c.profile_name||c.display_name)+"…";
        void loadCertificateImage(c);
        $("olfxCommStatus").textContent="Comunicado individual preparado. Ningún correo ha sido enviado.";
      }
      async function loadCertificates(){
        if(!isAdmin()||certificateLoading)return;
        const owner=currentUser.id;certificateLoading=true;certLoad.disabled=true;certState.textContent="Consultando certificados privados en Virginia…";
        try{
          const {data:{session}}=await supabaseClient.auth.getSession();
          if(!session)throw Error("Inicia sesión nuevamente.");
          const res=await fetch("https://ucmfiqvppsemplfarqme.supabase.co/functions/v1/olfx-communication-ai",{method:"POST",headers:{Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},body:JSON.stringify({action:"certificates"})});
          const data=await res.json();if(!res.ok||!Array.isArray(data.certificates))throw Error(data.error||"No se pudieron consultar los certificados.");
          if(!isAdmin()||currentUser.id!==owner)return;
          certificateOwner=owner;certList.replaceChildren();
          for(const c of data.certificates){
            const button=document.createElement("button");button.type="button";button.className="btn secondary";button.textContent="Preparar certificado · "+c.display_name;button.onclick=()=>selectCertificate(c);certList.append(button);
          }
          certState.textContent=selectedCertificate?"Adjunto: "+selectedCertificate.filename:data.certificates.length+" certificados disponibles · envío individual.";
        }catch(e){if(isAdmin()&&currentUser.id===owner)certState.textContent=e.message||"Consulta fallida.";}
        finally{certificateLoading=false;certLoad.disabled=false;}
      }
      certLoad.onclick=()=>void loadCertificates();certClear.onclick=()=>{if(!$("olfxCommSend")?.disabled)clearCertificate();};
      let lastCertAttempt=0;
      setInterval(()=>{
        if(!certAccess()){if(certificateOwner||selectedCertificate){clearCertificate();certificateOwner=null;certList.replaceChildren();}return;}
        if(certificateOwner&&certificateOwner!==currentUser.id){clearCertificate();certificateOwner=null;certList.replaceChildren();}
        if(!certificateOwner&&certificateCard.getClientRects().length&&Date.now()-lastCertAttempt>30000){lastCertAttempt=Date.now();void loadCertificates();}
      },1500);
      const updates=$("olfxCommUpdates"), scan=$("olfxCommScan");
      const templatePanel=updates?.parentElement;
      templatePanel?.addEventListener("click",e=>{if(e.target.closest("button")&&e.target.closest("button")!==scan&&selectedCertificate)clearCertificate();},true);
      $("olfxCommTemplate")?.addEventListener("click",()=>{if(selectedCertificate)clearCertificate();},true);
      const graphicsUpdate={commit:{message:"OLFX Graphics V3.0 — Full Compact y Tiny Typography",committer:{date:"2026-12-14T00:00:00-04:00"}},officialGraphics:true};
      const graphicsSubject="Nueva actualización | OLFX Graphics V3.0 — Full Compact y Tiny";
      const graphicsBody="Estimados estudiantes de Olon Society Academy:\n\nComo parte de la evolución continua del Portal del Trader, presentamos OLFX Graphics V3.0 — Full Compact y Tiny Typography, una actualización enfocada en mejorar la experiencia de navegación desde dispositivos móviles.\n\n¿QUÉ HEMOS MEJORADO?\n\n• Diseño compacto y uniforme en las secciones del portal.\n• Tipografía Tiny: textos más pequeños y organizados para visualizar más información en pantalla.\n• Optimización de botones, menús, formularios, tablas y cuadros de estadísticas.\n• Nueva distribución del catálogo de indicadores OLFX y de la Trader Card.\n• Mejor aprovechamiento del espacio en el inicio de sesión y el registro.\n• Conservación de la identidad visual, las animaciones y la nitidez adaptativa según la resolución nativa de cada dispositivo.\n\nLa actualización es visual y no modifica las operaciones, el historial ni las cuentas MT5. Los campos de escritura conservan un tamaño adecuado para evitar el zoom automático de Safari. Puedes ajustar el tamaño de letra desde Personalización.\n\nCuando la actualización esté disponible, recarga el Portal del Trader para visualizar los cambios.\n\nGracias por formar parte de nuestra comunidad. Seguimos desarrollando una plataforma más organizada, moderna y profesional para nuestros traders.\n\nAtentamente,\nErick Delgado | NOLO";
      const migrationUpdate={commit:{message:"Traslado a Virginia — verificación de seguridad",committer:{date:"2026-12-13T00:00:00-04:00"}},officialMigration:true};
      const migrationSubject="OLFX | Actualización importante del Portal del Trader";
      const migrationBody="Estimado estudiante:\n\nComo parte de nuestro compromiso con la seguridad, estabilidad y evolución tecnológica de Olon Society Academy, hemos iniciado el traslado de nuestra infraestructura hacia un nuevo servidor ubicado en Virginia, Estados Unidos.\n\n¿QUÉ DEBES HACER?\n\n1. Al ingresar al Portal del Trader, selecciona Verificar traslado si aparece esta opción.\n2. Recibirás un código de seguridad de ocho dígitos por correo electrónico.\n3. Introduce el código en la ventana de verificación del portal.\n4. Completa la verificación y continúa utilizando tu cuenta.\n\nEste proceso se realiza una sola vez. Una vez completado, volverás a tener disponible tu acceso habitual. Tus datos, historial de operaciones, cuentas MT5 y permisos existentes se mantienen.\n\nIMPORTANTE: Nunca compartas tu código de seguridad con otras personas. Si ya completaste la verificación, no necesitas repetirla.\n\nAcceso oficial:\nhttps://portal.olonsocietyacademy.com\n\nContinuamos trabajando para ofrecerte una infraestructura más eficiente, estable y segura.\n\nGracias por formar parte de Olon Society Academy.";
      const prepareMigration=()=>{if(!isAdmin())return;subject.value=migrationSubject;body.value=migrationBody;preview();$("olfxCommStatus").textContent="Borrador de traslado preparado. No se ha enviado ningún correo.";};
      function migrationCard(){
        const card=document.createElement("div");card.className="adminWorkspaceCard";
        const heading=document.createElement("strong");heading.textContent="Traslado a Virginia — verificación de seguridad";
        const date=document.createElement("p");date.textContent="13/12/2026 · Comunicado prioritario";
        const btn=document.createElement("button");btn.type="button";btn.className="btn secondary";btn.textContent="Preparar comunicado";btn.onclick=prepareMigration;
        card.append(heading,date,btn);return card;
      }
      $("olfxCommMigrationTemplate")?.addEventListener("click",prepareMigration);
      $("olfxCommSecurityUpcomingTemplate")?.addEventListener("click",()=>{if(!isAdmin())return;subject.value="OLFX Security | Próximamente: nueva protección para tu cuenta";body.value="Estimados estudiantes de Olon Society Academy:\n\nComo parte de la evolución del Portal del Trader, estamos preparando una nueva actualización de seguridad: OLFX Security Intelligence, diseñada para reforzar la protección de sus cuentas y accesos.\n\n¿QUÉ VIENE PRÓXIMAMENTE?\n\n• Autenticación en dos pasos mediante Google Authenticator u otras aplicaciones compatibles.\n• Alertas por correo electrónico ante accesos nuevos o sospechosos.\n• Mayor control de los dispositivos y las sesiones conectadas a tu cuenta.\n• Opciones para reportar accesos que no reconozcas y reforzar la protección de tu sesión.\n\nLa autenticación en dos pasos será opcional para estudiantes y obligatoria para administradores, según la configuración prevista.\n\n¿QUÉ DEBES HACER AHORA?\n\nMantente pendiente de tu correo electrónico y de los comunicados oficiales del Portal del Trader. Una vez disponible la actualización, compartiremos las instrucciones para activar las nuevas funciones de seguridad. Por ahora no necesitas realizar ningún cambio.\n\nIMPORTANTE: Nunca compartas tu contraseña, códigos de seguridad ni códigos QR de autenticación. Olon Society Academy nunca te solicitará estos datos por mensaje o correo electrónico.\n\nSeguimos trabajando para ofrecerte una plataforma más segura, estable y profesional. La protección de nuestra comunidad es una prioridad.\n\nAtentamente,\nErick Delgado | NOLO";audience.selectedIndex=0;audience.dispatchEvent(new Event("change"));preview();$("olfxCommStatus").textContent="Borrador de próxima actualización de seguridad preparado. Revisa los destinatarios y confirma antes de enviar.";});
      $("olfxCommStrategyReviewTemplate")?.addEventListener("click",()=>{if(!isAdmin())return;subject.value="OLFX STRATEGY | Repaso de clase — 7:30 p. m. por Discord";body.value="Estimados estudiantes:\n\nLes invitamos a participar en nuestro repaso de clase de OLFX STRATEGY, la estrategia de trading de Olon Society Academy.\n\nINFORMACIÓN DE LA CLASE\n\n• Hora: 7:30 p. m. (Puerto Rico).\n• Plataforma: Discord.\n• Tema: Repaso de OLFX STRATEGY.\n\nDurante la sesión repasaremos los fundamentos de nuestra estrategia, la identificación de oportunidades de entrada, las confirmaciones y la gestión del riesgo. También tendremos espacio para aclarar dudas y reforzar lo aprendido.\n\nLes recomendamos conectarse unos minutos antes, tener sus gráficas preparadas y participar activamente.\n\nLa disciplina, la práctica y la constancia son fundamentales para nuestro crecimiento como traders.\n\n¡Nos vemos a las 7:30 p. m. en Discord!\n\nAtentamente,\nErick Delgado | NOLO";audience.selectedIndex=1;audience.dispatchEvent(new Event("change"));preview();$("olfxCommStatus").textContent="Borrador de repaso OLFX STRATEGY preparado para estudiantes activos. Revisa y confirma antes de enviar.";});
      $("olfxCommRenewalTemplate")?.addEventListener("click",()=>{if(!isAdmin())return;subject.value="OLFX | Aviso importante: renovación de membresía y reactivación de acceso";body.value="Estimado estudiante:\n\nRecibe un cordial saludo de parte de Olon Society Academy.\n\nTe informamos que tu acceso al Portal del Trader se encuentra actualmente suspendido debido a que tu membresía está pendiente de renovación.\n\nDurante los últimos días, hemos incorporado importantes actualizaciones tecnológicas a nuestra plataforma, incluyendo OLFX Graphics V3.0, optimización visual, mejoras de infraestructura y nuevas herramientas diseñadas para fortalecer tu experiencia como trader.\n\nAl renovar tu membresía, podrás recuperar el acceso a los beneficios correspondientes a tu plan, incluyendo:\n\n• Clases y contenido educativo.\n• Herramientas de análisis financiero.\n• Indicadores exclusivos OLFX.\n• Estadísticas y seguimiento de rendimiento.\n• Comunidad privada de traders.\n• Nuevas actualizaciones del Portal del Trader.\n\nTe invitamos a comunicarte con Administración para gestionar tu renovación y reactivar tu acceso. Si ya realizaste tu pago, por favor, notifícanos para verificarlo.\n\nQueremos que continúes formando parte de nuestra comunidad y aproveches los avances tecnológicos que estamos desarrollando.\n\nTu crecimiento es nuestra prioridad. La evolución continúa.\n\nAtentamente,\nErick Delgado | NOLO";audience.value="suspended";audience.dispatchEvent(new Event("change"));preview();$("olfxCommStatus").textContent="Borrador de renovación preparado. Solo estudiantes con estado Suspendido. Revisa el total y confirma antes de enviar.";});
      function graphicsCard(){const card=document.createElement("div");card.className="adminWorkspaceCard";const heading=document.createElement("strong");heading.textContent="OLFX Graphics V3.0 — Full Compact y Tiny Typography";const date=document.createElement("p");date.textContent="14/12/2026 · Actualización visual";const btn=document.createElement("button");btn.type="button";btn.className="btn secondary";btn.textContent="Preparar comunicado";btn.onclick=()=>{if(!isAdmin())return;subject.value=graphicsSubject;body.value=graphicsBody;preview();$("olfxCommStatus").textContent="Borrador de actualización preparado. No se ha enviado ningún correo.";};card.append(heading,date,btn);return card;}
      if(updates&&!updates.children.length)updates.append(graphicsCard(),migrationCard());
      let lastScan=0, scanning=false;
      async function scanUpdates(){
        if(!isAdmin()||!updates||scanning)return;
        scanning=true;scan.disabled=true;
        try{
          const res=await fetch("https://api.github.com/repos/infolonsocietyacademy/Portal-del-estudiante/commits?sha=main&per_page=3",{headers:{Accept:"application/vnd.github+json"},cache:"no-cache"});
          if(!res.ok)throw Error("GitHub no disponible ("+res.status+")");
          const items=await res.json();if(!Array.isArray(items))throw Error("Respuesta inválida");
          updates.replaceChildren();
          const domainUpdate={commit:{message:"Nuevo dominio oficial del Portal del Trader",committer:{date:"2026-12-11T00:00:00-04:00"}},officialDomain:true};
          for(const item of [graphicsUpdate,migrationUpdate,domainUpdate,...items.filter(x=>!/domain|dominio|OLFX Graphics V[23]|HiDPI canvas|responsive original OLON|adaptive HiDPI|GPU detection|Apple device detection/i.test(x.commit?.message||""))].slice(0,3)){
            if(item.officialMigration){updates.append(migrationCard());continue;}
            const raw=String(item.commit?.message||"").split("\n")[0].slice(0,180);
            const rules=[[/communication|campaign|email|recipient|resend|comunicaci|correo/i,"Mejoras en el centro de comunicaciones"],[/pin|security|auth|seguridad|login/i,"Mejoras de seguridad y acceso al portal"],[/connect|latency|sync|command center|virginia|latencia/i,"Mejoras en la conexión y sincronización del portal"],[/calendar|calendario/i,"Actualización del calendario"],[/ranking|top trader|winrate|performance/i,"Actualización de estadísticas de trading"],[/billing|payment|invoice|factur/i,"Mejoras en facturación y pagos"],[/student|estudiante|membership/i,"Mejoras en la gestión de estudiantes"],[/domain|dominio/i,"Actualización del dominio del portal"],[/design|layout|style|ui|diseño/i,"Mejoras en el diseño del portal"]];
            const title=item.officialGraphics?"OLFX Graphics V3.0 — Full Compact y Tiny Typography":item.officialDomain?"Nuevo dominio oficial del Portal del Trader":rules.find(([pattern])=>pattern.test(raw))?.[1]||"Actualización técnica del Portal del Trader";
            const card=document.createElement("div");card.className="adminWorkspaceCard";
            const heading=document.createElement("strong");heading.textContent=title;
            const date=document.createElement("p");date.textContent=item.officialGraphics?"14/12/2026 · Actualización visual":item.officialDomain?"Comunicado prioritario":new Date(item.commit?.committer?.date).toLocaleString("es-PR");
            const btn=document.createElement("button");btn.type="button";btn.className="btn secondary";btn.textContent="Preparar comunicado";
            btn.onclick=()=>{if(!isAdmin())return;if(item.officialGraphics){subject.value=graphicsSubject;body.value=graphicsBody;preview();return;}if(item.officialDomain){subject.value="Comunicado oficial | Nuevo dominio del Portal del Trader";body.value="Estimados estudiantes de Olon Society Academy:\n\nNos complace anunciar un nuevo paso en la evolución de nuestra infraestructura tecnológica: el lanzamiento del dominio oficial del Portal del Trader.\n\nNUEVO ACCESO OFICIAL\nhttps://portal.olonsocietyacademy.com\n\nEsta actualización consolida nuestra identidad digital y forma parte de nuestro compromiso continuo con la seguridad, la innovación y la experiencia de nuestra comunidad de traders.\n\nA partir de hoy, recomendamos utilizar esta dirección para acceder al portal y actualizar sus favoritos o accesos directos. Verifiquen siempre que la dirección corresponda al dominio oficial antes de introducir sus credenciales.\n\nAgradecemos su confianza y el respaldo que nos brindan mientras continuamos desarrollando una plataforma exclusiva para nuestra comunidad.\n\nAtentamente,\nErick Delgado (NOLO)\nFundador y desarrollador del Portal del Trader\nOlon Society Academy";preview();return;}subject.value="Actualización del Portal del Trader";body.value="Estimados estudiantes:\n\nHemos publicado una actualización del Portal del Trader correspondiente a la siguiente categoría: "+title+".\n\nLes invitamos a acceder al portal para conocer los cambios.\n\nGracias por formar parte de Olon Society Academy.\nErick Delgado — NOLO";preview();};
            card.append(heading,date,btn);updates.append(card);
          }
          lastScan=Date.now();
        }catch(e){updates.textContent="No se pudieron consultar las actualizaciones: "+e.message;updates.append(migrationCard());const card=document.createElement("div");card.className="adminWorkspaceCard";const heading=document.createElement("strong");heading.textContent="OLFX Graphics V3.0 — Full Compact y Tiny Typography";const btn=document.createElement("button");btn.type="button";btn.className="btn secondary";btn.textContent="Preparar comunicado";btn.onclick=()=>{if(!isAdmin())return;subject.value=graphicsSubject;body.value=graphicsBody;preview();};card.append(heading,btn);updates.append(card);}finally{scanning=false;scan.disabled=false;}
      }
      if(scan){scan.addEventListener("click",scanUpdates);setInterval(()=>{if(isAdmin()&&updates?.getClientRects().length&&Date.now()-lastScan>300000)void scanUpdates();},30000);}

      // Nexus Authorization — real server preview, explicit administrator consent.
      function confirmNexusCampaign(data,payload,audienceLabel){
        const count=Number(data?.count);
        if(!Number.isSafeInteger(count)||count<1||!data?.digest)throw Error("No se pudo verificar la audiencia.");
        if(count>50)throw Error("Máximo 50 destinatarios por campaña. Reduce la audiencia.");
        if(!isAdmin())return Promise.resolve(false);
        const dialog=document.createElement("dialog");
        dialog.id="olfxNexusAuthorization";
        dialog.setAttribute("aria-labelledby","olfxNexusAuthTitle");
        dialog.setAttribute("aria-describedby","olfxNexusAuthDesc");
        dialog.innerHTML='<div class="nxa-inside"><div class="nxa-cap"><span>OLFX / NEXUS · AUTH GATE</span><button class="nxa-x" type="button" data-nxa-cancel aria-label="Cerrar">×</button></div><div class="nxa-line"></div><div class="nxa-row"><h2 id="olfxNexusAuthTitle">Autorizar campaña</h2><span class="nxa-pill">VERIFICADO</span></div><p id="olfxNexusAuthDesc" class="nxa-desc">Control de salida · comunicación institucional</p><div class="nxa-count"><b data-nxa-count></b><div><strong>Estudiantes</strong><small>Destinatarios validados por el servidor</small></div></div><div class="nxa-details"><div class="nxa-row nxa-field"><span class="nxa-label">Audiencia</span><span class="nxa-value" data-nxa-audience></span></div><div class="nxa-row nxa-field"><span class="nxa-label">Asunto</span><span class="nxa-value" data-nxa-subject></span></div><div class="nxa-row nxa-field"><span class="nxa-label">Servicio</span><span class="nxa-value">Resend · Virginia</span></div></div><div class="nxa-log"><div><span>[OK]</span> Borrador preparado</div><div><span>[OK]</span> <span data-nxa-log-count></span> destinatarios validados</div><div>[WAIT] Autorización del administrador</div></div><div class="nxa-warn"><span aria-hidden="true">⚠</span><span>Revisa la audiencia y el total antes de autorizar. El correo no se puede recuperar una vez enviado.</span></div><label class="nxa-check"><input type="checkbox" data-nxa-check> <span>Confirmo que he revisado los destinatarios.</span></label><p class="nxa-note">Ningún correo se envía hasta que autorices.</p></div><div class="nxa-actions"><button type="button" class="nxa-btn" data-nxa-cancel>Cancelar</button><button type="button" class="nxa-btn nxa-primary" data-nxa-accept disabled></button></div>';
        const find=sel=>dialog.querySelector(sel);
        find("[data-nxa-count]").textContent=String(count).padStart(2,"0");
        find("[data-nxa-log-count]").textContent=String(count);
        find("[data-nxa-audience]").textContent=audienceLabel;
        find("[data-nxa-subject]").textContent=payload.subject;
        if(data.attachment){
          find("[data-nxa-audience]").textContent=audienceLabel+" · "+data.attachment.email;
          const attached=document.createElement("div");attached.className="nxa-row nxa-field";
          const label=document.createElement("span");label.className="nxa-label";label.textContent="Adjunto";
          const value=document.createElement("span");value.className="nxa-value";value.textContent=data.attachment.filename;
          attached.append(label,value);find(".nxa-details").append(attached);
        }
        const check=find("[data-nxa-check]"), accept=find("[data-nxa-accept]");
        accept.textContent="Autorizar envío · "+count;
        return new Promise((resolve,reject)=>{
          let done=false;
          const finish=allowed=>{
            if(done)return;done=true;
            if(dialog.open)dialog.close();
            dialog.remove();
            resolve(allowed);
          };
          check.addEventListener("change",()=>{accept.disabled=!check.checked;});
          dialog.querySelectorAll("[data-nxa-cancel]").forEach(btn=>btn.addEventListener("click",()=>finish(false)));
          dialog.addEventListener("cancel",e=>{e.preventDefault();finish(false);});
          dialog.addEventListener("close",()=>finish(false),{once:true});
          dialog.addEventListener("click",e=>{
            if(e.target!==dialog)return;
            const rect=dialog.getBoundingClientRect();
            if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)finish(false);
          });
          accept.addEventListener("click",()=>{if(check.checked&&!accept.disabled)finish(isAdmin());});
          document.body.append(dialog);
          try{dialog.showModal();find(".nxa-x").focus({preventScroll:true});}
          catch(e){done=true;dialog.remove();reject(Error("No se pudo abrir la autorización segura."));}
        });
      }
      const send=$("olfxCommSend");
      if(send)send.addEventListener("click",async()=>{
        if(!isAdmin())return;
        const status=$("olfxCommStatus"), payload={audience:["all","active","expired","individual","suspended"][audience.selectedIndex],student:student.value,subject:subject.value,message:body.value};
        if(selectedCertificate){
          if(!certAccess()||certificateOwner!==currentUser.id){status.textContent="Vuelve a consultar los certificados.";return;}
          if(!certificateImage){status.textContent="Primero carga y revisa la imagen original del certificado.";return;}
          payload.audience="individual";payload.student=selectedCertificate.student_id;payload.certificate=selectedCertificate.filename;
        }
        const audienceLabel=selectedCertificate?(selectedCertificate.profile_name||selectedCertificate.display_name)+" · Certificado individual":audience.options[audience.selectedIndex]?.textContent||"Destinatarios";
        send.disabled=true;
        status.textContent="Verificando destinatarios…";
        try{
          const {data:{session}}=await supabaseClient.auth.getSession();
          if(!session)throw Error("Inicia sesión nuevamente.");
          const call=async(action,extra={})=>{
            const res=await fetch("https://ucmfiqvppsemplfarqme.supabase.co/functions/v1/olfx-communication-ai",{method:"POST",headers:{Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},body:JSON.stringify({...payload,action,...extra})});
            const result=await res.json();if(!res.ok)throw Error(result.error||"Error del servicio");return result;
          };
          const preview=await call("preview");
          if(payload.certificate&&(!certAccess()||!certificateImage||preview.count!==1||preview.attachment?.filename!==payload.certificate||preview.attachment?.hash!==certificateImage.hash||!preview.html?.includes('src="cid:olfx-certificate"')))throw Error("No se pudo validar la imagen del certificado y su destinatario. Selecciona nuevamente el certificado.");
          if(previewFrame&&!renderCampaignPreview(payload.certificate?preview.html.replace('src="cid:olfx-certificate"','src="'+certificateImage.src+'"'):preview.html))throw Error("No se pudo verificar el diseño HTML del correo. Recarga el portal.");
          if(!await confirmNexusCampaign(preview,payload,audienceLabel)){status.textContent="Envío cancelado. No se ha enviado ningún correo.";return;}
          if(!certAccess()||(payload.certificate&&(!selectedCertificate||!certificateImage||selectedCertificate.filename!==payload.certificate||certificateImage.hash!==preview.attachment?.hash)))throw Error("La sesión o el certificado cambió. Vuelve a revisar el comunicado.");
          status.textContent="Enviando comunicado…";
          const result=await call("send",{confirm:true,digest:preview.digest});
          status.textContent="Aceptados por Resend: "+result.sent+" · Fallidos: "+result.failed+(payload.certificate?" · "+payload.certificate:"");
        }catch(e){status.textContent=e.message||"No se pudo completar el envío.";}finally{send.disabled=false;}
      });
      $("olfxCommTemplate").addEventListener("click",()=>{if(!isAdmin())return;subject.value="Comunicado oficial | Nuevo dominio del Portal del Trader";body.value="Estimados estudiantes de Olon Society Academy:\n\nNos complace anunciar un nuevo paso en la evolución de nuestra infraestructura tecnológica: el lanzamiento del dominio oficial del Portal del Trader.\n\nNUEVO ACCESO OFICIAL\nhttps://portal.olonsocietyacademy.com\n\nEsta actualización consolida nuestra identidad digital y forma parte de nuestro compromiso continuo con la seguridad, la innovación y la experiencia de nuestra comunidad de traders.\n\nA partir de hoy, recomendamos utilizar esta dirección para acceder al portal y actualizar sus favoritos o accesos directos. Verifiquen siempre que la dirección corresponda al dominio oficial antes de introducir sus credenciales.\n\nAgradecemos su confianza y el respaldo que nos brindan mientras continuamos desarrollando una plataforma exclusiva para nuestra comunidad.\n\nAtentamente,\nErick Delgado (NOLO)\nFundador y desarrollador del Portal del Trader\nOlon Society Academy";preview();});
      $("olfxCommCopy").addEventListener("click",async()=>{if(!isAdmin())return;try{await navigator.clipboard.writeText("Asunto: "+subject.value+"\n\n"+body.value);$("olfxCommStatus").textContent="Borrador copiado. No se ha enviado ningún correo.";}catch{$("olfxCommStatus").textContent="No se pudo copiar el borrador.";}});preview();
    }
    const shell=document.createElement("div");
    shell.id="olAdminWorkspace";
    shell.className="olAdminShell olAdminExecutive";
    shell.hidden=true;
    admin.before(shell);
    const repo=document.createElement("header");
    repo.className="olAdminRepositoryHeader";
    repo.innerHTML='<div class="olAdminRepositoryIdentity"><span class="olAdminRepositoryMark" aria-hidden="true">OL</span><span class="olAdminRepositoryOwner">OLFX</span><span class="olAdminRepositorySlash">/</span><strong>Administración</strong><span class="olAdminPrivateBadge">'+icon("lock")+'Privado</span></div><nav class="olAdminRepositoryTabs" aria-label="Accesos de administración"></nav>';
    for(const group of GROUPS){
      const button=document.createElement("button");
      button.type="button";
      button.className="olAdminRepositoryTab";
      button.dataset.adminTab=group.key;
      setDestination(button,group.members[0]);
      button.innerHTML=icon(group.icon)+'<span>'+group.name+'</span>';
      repo.querySelector("nav").append(button);
    }
    const sidebar=document.createElement("aside");
    sidebar.className="olAdminSidebar";
    sidebar.id="olAdminSidebar";
    sidebar.setAttribute("aria-label","Navegación administrativa");
    sidebar.innerHTML='<div class="olAdminSidebarHeading"><strong>Administración</strong><button type="button" class="olAdminCloseMenu" aria-label="Cerrar menú administrativo">'+icon("close")+'</button></div>';
    const finder=document.createElement("div");
    finder.className="olAdminFinder";
    finder.innerHTML=icon("search")+'<input id="olAdminMenuSearch" type="search" placeholder="Buscar sección…" autocomplete="off" aria-label="Buscar secciones administrativas" maxlength="80"><kbd>/</kbd>';
    const empty=document.createElement("p");
    empty.className="olAdminNoResults";
    empty.textContent="No se encontraron secciones.";
    empty.setAttribute("role","status");
    empty.hidden=true;
    const footer=document.createElement("div");
    footer.className="olAdminSidebarFooter";
    footer.innerHTML='<strong>OLON Society Academy</strong><span>Portal del Trader</span>';
    const logoutButton=document.createElement("button");
    logoutButton.type="button";
    logoutButton.className="portalExitBtn olAdminLogout";
    logoutButton.setAttribute("data-olon-logout","");
    logoutButton.setAttribute("aria-label","Cerrar sesión del portal");
    logoutButton.innerHTML='<span>Salir del portal</span>';
    logoutButton.addEventListener("click",event=>window.logout(event));
    footer.append(logoutButton);
    sidebar.append(finder,nav,empty,footer);
    const content=document.createElement("div");
    content.className="olAdminMain";
    content.id="olAdminMain";
    const mobileBar=document.createElement("div");
    mobileBar.className="olAdminMobileBar";
    mobileBar.innerHTML='<button type="button" class="olAdminMenuToggle" aria-controls="olAdminSidebar" aria-expanded="false">'+icon("menu")+'<span>Secciones</span></button><span id="olAdminMobileTitle">Resumen</span>';
    const topbar=document.createElement("div");
    topbar.className="olAdminWorkspaceTopbar";
    topbar.innerHTML='<div class="olAdminWorkspaceHeading"><span class="olAdminBreadcrumb">Administración <span aria-hidden="true">/</span> <span id="olAdminBreadcrumbCurrent">Resumen</span></span><h2 id="olAdminWorkspaceTitle" tabindex="-1">Resumen</h2><p id="olAdminWorkspaceMeta">Actividad y prioridades de la academia</p></div>';
    const pageHost=document.createElement("div");
    pageHost.className="olAdminPageHost";
    const subnav=document.createElement("nav");
    subnav.id="olAdminGroupTabs";
    subnav.className="olAdminGroupTabs";
    subnav.setAttribute("aria-label","Módulos de la sección");
    content.append(mobileBar,topbar,subnav,pageHost);
    const groupStyle=document.createElement("style");
    groupStyle.textContent=`
#portal .olAdminShell .olAdminGroupTabs{display:flex;align-items:center;gap:8px;max-width:100%;min-width:0;overflow-x:auto;scrollbar-width:thin;scrollbar-color:#273741 transparent;background:#000;padding:9px 0 12px;margin:0 0 14px;border-bottom:1px solid #222d34;box-sizing:border-box}
#portal .olAdminShell .olAdminGroupTabs[hidden]{display:none!important}
#portal .olAdminShell .olAdminGroupTabs button{flex:0 0 auto;white-space:nowrap;min-height:40px;border:1px solid #28323c;background:#000;color:#aebbc7;border-radius:8px;font:600 12px/1.2 Inter,system-ui,sans-serif;padding:9px 14px;cursor:pointer}
#portal .olAdminShell .olAdminGroupTabs button.active{color:#78e3ff;border-color:#38748a;background:#08151b}
#portal .olAdminShell .olAdminGroupTabs button:focus-visible{outline:2px solid #78e3ff;outline-offset:-3px}
#portal.admin-mode.admin-workspace-active .olAdminShell.nx-command .olAdminNavItem[hidden],#portal .olAdminShell .olAdminNavItem[hidden]{display:none!important}
#portal .olAdminShell .olAdminNavItem .olAdminNavName{overflow-wrap:anywhere}
@media(max-width:700px){#portal .olAdminShell .olAdminGroupTabs button{min-height:44px}#portal .olAdminShell .olAdminGroupTabs{gap:6px}}
`;
    shell.append(groupStyle);
    const backdrop=document.createElement("button");
    backdrop.type="button";
    backdrop.className="olAdminBackdrop";
    backdrop.hidden=true;
    backdrop.tabIndex=-1;
    backdrop.setAttribute("aria-label","Cerrar menú administrativo");
    shell.append(repo,sidebar,content,backdrop);
    const viewContainer=document.createElement("div");
    viewContainer.className="olAdminViewContainer";
    const views=new Map();
    for(const id of VIEW_IDS){
      const view=document.createElement("div");
      view.className="olAdminView";
      view.dataset.adminView=id;
      view.id="olAdminView-"+id;
      view.setAttribute("role","region");
      view.setAttribute("aria-label",MENU.find(item=>item.id===id)?.name||"Administración");
      view.hidden=true;
      viewContainer.append(view);
      views.set(id,view);
    }
    for(const child of original){
      if(child===nav)continue;
      (views.get(child.id)||views.get("adminOverviewBlock")).append(child);
    }
    const btHost=views.get("olfxBacktestBlock");
    let btJob=null;
    function clearBacktest(){
      if(!btJob)return;
      btJob.abort();btJob=null;
      btHost.replaceChildren();
    }
    async function showBacktest(){
      if(btJob||!isAdmin()||btHost.hidden||shell.hidden||admin.classList.contains("hidden"))return;
      const job=btJob=new AbortController(), owner=currentUser.id;
      const valid=()=>btJob===job&&isAdmin()&&currentUser.id===owner&&!btHost.hidden&&!shell.hidden&&!admin.classList.contains("hidden");
      const status=document.createElement("p");
      status.setAttribute("role","status");
      status.textContent="Cargando simulaciones de XAUUSD…";
      btHost.replaceChildren(status);
      const timer=setTimeout(()=>job.abort(),20000);
      try{
        const {data,error}=await supabaseClient.auth.getSession();
        if(!valid())return;
        if(error||!data.session?.access_token||data.session.user.id!==owner)throw Error("session");
        const res=await fetch("https://ucmfiqvppsemplfarqme.supabase.co/functions/v1/olfx-admin-backtesting",{
          method:"POST",cache:"no-store",credentials:"omit",signal:job.signal,
          headers:{Authorization:"Bearer "+data.session.access_token,apikey:"sb_publishable_gZC8qPFG7IT99xU_kGRGlw_oO2410vE"}});
        if(!res.ok)throw Error([401,403].includes(res.status)?"session":"network");
        const bytes=Uint8Array.from(atob(await res.text()),ch=>ch.charCodeAt(0));
        const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
        const html=await new Response(stream).text();
        if(!valid()||job.signal.aborted)throw Error("expired");
        const frame=document.createElement("iframe");
        frame.setAttribute("sandbox","allow-scripts allow-downloads");
        frame.referrerPolicy="no-referrer";
        frame.title="Backtesting Intelligence · Simulaciones de XAUUSD";
        frame.style.cssText="display:block;width:100%;height:clamp(510px,78dvh,1100px);border:0;border-radius:14px;background:#090f17";
        frame.srcdoc=html.replace(/<\/html>\s*$/i,()=>"<script>"+"(function mountBasket(engineFactory){\n const root=document.createElement(\"article\");root.id=\"olfxBasketV1\";\n root.innerHTML=`<h2 style=\"color:#edc67c\">OLFX Precision Scalper V1.2 · Bot oficial de backtesting</h2><p>Simulación · XAUUSD M1/M5 · 3–5 posiciones en la misma dirección. Utiliza las fechas, fuente, capital, lotaje por posición, spread y comisión configurados arriba. Sin órdenes reales.</p>\n <p><strong>Alta precisión experimental:</strong> objetivo de 90%, no certificado. En la muestra Dukascopy del 27 nov. al 16 dic. 2026: 27/29 grupos positivos (93.10%), +$30; tramo revisado 9–16 dic.: 8/9 (88.89%), +$4. Prueba con 0.01 por ticket, spread 0.18 USD/oz, slippage 0.02 por lado y comisión 0. Con spread 0.28 y slippage 0.05 por lado: −$12. Muestra pequeña y reutilizada; no representa rendimiento futuro ni ejecución Axi. Un SL de $12 equivale a seis TP de $2.</p><div class=\"inputs\"><label>Perfil<select id=\"bkPreset\"><option value=\"precision\">Alta precisión V1.2 (experimental)</option><option value=\"baseline\">Original V1.1</option><option value=\"custom\">Personalizado</option></select></label><label>Posiciones<select id=\"bkCount\"><option selected>3</option><option>4</option><option>5</option><option value=\"all\">Comparar 3 / 4 / 5</option></select></label><label>TP neto USD / grupo<input id=\"bkTP\" type=\"number\" min=\".01\" step=\".01\" value=\"2\"></label><label>SL neto USD / grupo<input id=\"bkSL\" type=\"number\" min=\".01\" step=\".01\" value=\"12\"></label><label>Máx. minutos<input id=\"bkTime\" type=\"number\" min=\"1\" max=\"30\" step=\"1\" value=\"8\"></label><label>Slippage USD/oz por lado<input id=\"bkSlip\" type=\"number\" min=\"0\" step=\".01\" value=\".02\"></label><label>Sesión NY<select id=\"bkSession\"><option value=\"ny\">08:00–11:30 NY</option><option value=\"pm\">18:00–21:30 NY</option><option value=\"all\">Todas</option></select></label><label>Trailing por cierre M1<select id=\"bkTrail\"><option value=\"yes\">Activado</option><option value=\"no\">Desactivado</option></select></label><label>Fuerza M5<select id=\"bkStrength\"><option value=\"0.5\">0.5 × rango M1 (V1.2)</option><option value=\"1\">1 × rango M1 (V1.1)</option><option value=\"0\">Sin filtro adicional</option></select></label><label>Cuerpo mínimo M1<select id=\"bkBody\"><option value=\"0.7\">70% (V1.2)</option><option value=\"0.55\">55% (V1.1)</option></select></label><label>Validar desde (NY, opcional)<input id=\"bkCut\" type=\"date\"></label><button id=\"bkRun\" type=\"button\">Probar Scalper</button><button id=\"bkExport\" type=\"button\" disabled>Exportar grupos CSV</button></div>\n <p id=\"bkStatus\" role=\"status\">Selecciona una fecha de corte para evaluar el tramo final por separado.</p><div id=\"bkSummary\"></div><div id=\"bkMonthly\"></div><small>Meta por grupo ≥90% de acierto y neto positivo. El filtro exige una separación entre EMA9 y EMA21 de M5 de al menos el múltiplo seleccionado del rango medio suavizado de 14 velas M1. La vela de confirmación debe cumplir el porcentaje mínimo de cuerpo. Entrada al siguiente Open después de retroceso EMA30, ruptura M1 y tendencia M5. Bid/Ask aproximado, costos fijos por posición, SL primero si TP y SL coinciden en una vela, salida por tiempo o salto de datos. Trailing se actualiza al cierre de la vela. No simula margen, ejecución separada, noticias ni GEX histórico; no considera cinco tickets como cinco señales independientes. DD de balance cerrado. Los resultados dependen de la cobertura real de M1.</small>`;\n document.getElementById(\"dates\").after(root);\n const b=id=>document.getElementById(id), num=id=>b(id).valueAsNumber;\n const stamp=t=>new Date(t*60000).toISOString().slice(0,16).replace(\"T\",\" \");\n const usd=n=>(Math.round(n*1e6)/1e6).toLocaleString(\"en-US\",{style:\"currency\",currency:\"USD\"});\n let current=null,results=[];\n const presetFields=[\"bkCount\",\"bkTP\",\"bkSL\",\"bkTime\",\"bkStrength\",\"bkBody\",\"bkSession\",\"bkTrail\",\"bkSlip\"];\n b(\"bkPreset\").onchange=()=>{const p=b(\"bkPreset\").value;if(p===\"custom\")return;const vals=p===\"precision\"?[\"3\",\"2\",\"12\",\"8\",\"0.5\",\"0.7\",\"ny\",\"yes\",\"0.02\"]:[\"3\",\"6\",\"12\",\"5\",\"1\",\"0.55\",\"ny\",\"yes\",\"0.02\"];presetFields.forEach((id,i)=>b(id).value=vals[i]);};\n presetFields.forEach(id=>b(id).addEventListener(\"input\",()=>{b(\"bkPreset\").value=\"custom\";}));\n b(\"bkRun\").onclick=async()=>{\n  if(current){current.abort();return;}\n  if(active){b(\"bkStatus\").textContent=\"Finaliza primero el backtest anterior.\";return;}\n  const a=b(\"begin\").value,z=b(\"end\").value,local=b(\"source\").value===\"csv\",files=[...b(\"file\").files].sort((a,b)=>a.name.localeCompare(b.name));\n  if(!a||!z||a>z||(!local&&(+a.slice(0,4)<2009||+z.slice(0,4)>2026))||(local&&!files.length)){b(\"bkStatus\").textContent=\"Selecciona fechas y una fuente válidas.\";return;}\n  const split=b(\"bkCut\").value;\n  if(split && (split<=a || split>z)){b(\"bkStatus\").textContent=\"El corte debe ser posterior al inicio y estar dentro del período.\";return;}\n  const cut=split?Date.parse(split)/86400000:Infinity;\n  const cfg={strength:+b(\"bkStrength\").value,body:+b(\"bkBody\").value,lots:num(\"lots\"),capital:num(\"cap\"),spread:+b(\"sp\").value,fee:num(\"fee\"),slip:num(\"bkSlip\"),target:num(\"bkTP\"),stop:num(\"bkSL\"),minutes:num(\"bkTime\"),trail:b(\"bkTrail\").value===\"yes\",session:b(\"bkSession\").value};\n  if(!b(\"sizing\").checkValidity()||![\"bkTP\",\"bkSL\",\"bkTime\",\"bkSlip\"].every(id=>b(id).checkValidity())){b(\"bkStatus\").textContent=\"Revisa los parámetros.\";return;}\n  const counts=b(\"bkCount\").value===\"all\"?[3,4,5]:[+b(\"bkCount\").value];\n  if(counts.some(n=>n*cfg.lots*(100*(cfg.spread+2*cfg.slip)+cfg.fee)>=cfg.stop)){b(\"bkStatus\").textContent=\"El costo de entrada alcanza el SL; reduce tamaño o ajusta riesgo.\";return;}\n  const ctl=current=new AbortController(),signal=ctl.signal;\n  const disabled=[...document.querySelectorAll(\"input,select,button\")].filter(e=>e!==b(\"bkRun\")&&!e.disabled);disabled.forEach(e=>e.disabled=true);\n  b(\"bkRun\").textContent=\"Cancelar\";b(\"bkExport\").disabled=true;b(\"bkSummary\").textContent=\"\";b(\"bkMonthly\").textContent=\"\";results=[];\n  try{\n   const engines=counts.map(count=>engineFactory({...cfg,count}));\n   const validation=split?counts.map(count=>engineFactory({...cfg,count})):[];\n   const collector={bar(...args){engines.forEach(e=>e.bar(...args));if(args[0]>=cut)validation.forEach(e=>e.bar(...args));},duplicate(){engines.forEach(e=>e.duplicate());}};\n   const y0=+a.slice(0,4),y1=+z.slice(0,4);\n   for(let i=0;i<(local?files.length:y1-y0+1);i++){\n    signal.throwIfAborted();b(\"bkStatus\").textContent=\"Procesando \"+(local?files[i].name:y0+i)+\"...\";\n    const txt=local?await files[i].text():await external(y0+i,signal);\n    await parseBars(txt,collector,Date.parse(a)/86400000,Date.parse(z)/86400000,local?+b(\"zone\").value:0,signal);\n   }\n   results=engines.map(e=>e.result());\n   if(!results[0].bars)throw Error(\"No hay velas para el periodo.\");\n   const row=r=>`<tr><td>${r.count}</td><td>${r.cycles}</td><td>${r.cycles*r.count}</td><td>${r.win===null?\"—\":(100*r.win).toFixed(2)+\"%\"}</td><td>${usd(r.net)}</td><td>${r.pf===null?\"—\":r.pf.toFixed(2)}</td><td>${(100*r.dd).toFixed(2)}%</td></tr>`;\n   b(\"bkSummary\").innerHTML=\"<table><tr><th>Tickets/grupo</th><th>Grupos</th><th>Tickets</th><th>WinRate grupo</th><th>Neto</th><th>PF</th><th>DD cerrado</th></tr>\"+results.map(row).join(\"\")+\"</table>\";\n   if(split){\n    const checks=validation.map(e=>e.result());\n    const label=r=>!r.cycles?\"Sin operaciones\":r.win>=.9&&r.net>0?(r.cycles>=100?\"Meta observada en este tramo (no garantiza resultados futuros)\":\"Meta observada, muestra insuficiente\"):\"Meta no alcanzada\";\n    const table=b(\"bkSummary\").innerHTML;\n    b(\"bkSummary\").innerHTML=\"<h2>Período completo</h2>\"+table+\"<h2>Validación desde \"+split+\" · cálculo independiente</h2>\"+table.slice(0,table.indexOf(\"</tr>\")+5)+checks.map(row).join(\"\")+\"</table>\"+checks.map(r=>\"<p>\"+r.count+\" posiciones · \"+label(r)+\" · \"+r.days+\" días con datos\"+(r.cycles<100?\" · Menos de 100 grupos\":\"\")+\"</p>\").join(\"\");\n   }\n   const months={};for(const r of results)for(const x of r.out){const k=r.count+\"|\"+stamp(x.exit).slice(0,7);const m=months[k]??={n:0,w:0,p:0};m.n++;m.w+=x.net>0?1:0;m.p+=x.net;}\n   b(\"bkMonthly\").innerHTML=\"<h2>Desglose mensual NY</h2><table><tr><th>Tickets / mes</th><th>Grupos</th><th>WinRate</th><th>Neto</th></tr>\"+Object.entries(months).sort().map(([k,m])=>`<tr><td>${k.replace(\"|\",\" / \")}</td><td>${m.n}</td><td>${(100*m.w/m.n).toFixed(2)}%</td><td>${usd(m.p)}</td></tr>`).join(\"\")+\"</table>\";\n   const r=results[0];b(\"bkStatus\").textContent=\"Simulación finalizada · \"+r.bars.toLocaleString()+\" velas · \"+stamp(r.first)+\" a \"+stamp(r.last)+\" NY · \"+r.days+\" días con datos · \"+r.skipped+\" duplicados excluidos · \"+r.paused+\" huecos. No equivale a ejecución Axi.\";\n  }catch(e){results=[];b(\"bkStatus\").textContent=signal.aborted?\"Prueba cancelada.\":\"Error: \"+e.message;}\n  finally{current=null;disabled.forEach(e=>e.disabled=false);b(\"bkRun\").textContent=\"Probar Scalper\";b(\"bkExport\").disabled=!results.length;}\n };\n b(\"bkExport\").onclick=()=>{const csv=[\"tickets,entrada_NY,salida_NY,lado,neto_USD,motivo\",...results.flatMap(r=>r.out.map(x=>[x.positions,stamp(x.entry),stamp(x.exit),x.side,x.net,x.why].join(\",\")))].join(\"\\r\\n\");const a=document.createElement(\"a\");a.href=URL.createObjectURL(new Blob([csv],{type:\"text/csv\"}));a.download=\"OLFX_scalper_basket.csv\";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);};\n})(function basketEngine(cfg){\n const {count,lots,spread,fee,slip,target,stop,minutes,trail,session,capital}=cfg;\n if(![3,4,5].includes(count)||![lots,spread,fee,slip,target,stop,minutes,capital].every(Number.isFinite)||lots<=0||spread<0||fee<0||slip<0||target<=0||stop<=0||minutes<1||capital<=0)throw Error(\"Invalid basket parameters\");\n const oz=count*lots*100,cost=oz*(spread+2*slip)+count*lots*fee;\n let avgRange,fast,slow,m5fast,m5slow,ema,prev=null,last=null,m5n=0,warm=0,pending=0,pos=null,peak=capital,equity=capital,dd=0,days={},out=[],skipped=0,paused=0,stopped=false,first=null;\n const money=(p,x)=>p.d*(x-p.e)*oz-cost;\n function exit(p,o,h,l,c,t){\n  const at=money(p,o),best=money(p,p.d===1?h:l),worst=money(p,p.d===1?l:h);\n  const floor=p.floor;\n  if(at<=floor)return [at,\"SL / gap\"];\n  if(at>=target)return [target,\"TP\"];\n  if(worst<=floor)return [floor,floor>0?\"Trailing\":\"SL\"];\n  if(best>=target)return [target,\"TP\"];\n  if(t-p.t+1>=minutes)return [money(p,c),\"Tiempo\"];\n  if(trail){const mark=money(p,c);if(mark>=target*5/6)p.floor=Math.max(floor,target*7/12);else if(mark>=target*2/3)p.floor=Math.max(floor,target/3);}\n  return null;\n }\n function finish(t,net,why){\n  net=Math.round(net*1e6)/1e6;\n  equity+=net;peak=Math.max(peak,equity);dd=Math.max(dd,1-equity/peak);\n  out.push({entry:pos.t,exit:t,side:pos.d===1?\"BUY\":\"SELL\",positions:count,net,why});\n  pos=null;if(equity<=0)stopped=true;\n }\n function bar(day,m,o,h,l,c){\n  const t=day*1440+m;\n  if(last&&t<=last.t)throw Error(\"Unordered minutes\");\n  const gap=last&&t!==last.t+1;\n  if(gap){paused++;pending=0;warm=0;m5n=0;avgRange=ema=fast=slow=m5fast=m5slow=undefined;prev=null;if(pos)finish(t,money(pos,o),\"Gap / salida\");}\n  first??=t;days[day]=(days[day]||0)+1;\n  const inSession=session===\"all\"||(session===\"ny\"&&m>=480&&m<690)||(session===\"pm\"&&m>=1080&&m<1290);\n  if(!pos&&pending&&inSession&&!stopped&&!gap&&cost<stop){pos={d:pending,e:o,t,floor:-stop};}\n  pending=0;\n  if(pos){const r=exit(pos,o,h,l,c,t);if(r)finish(t,...r);}\n  avgRange=avgRange===undefined?h-l:avgRange+(h-l-avgRange)/14;\n  ema=ema===undefined?c:ema+(c-ema)*2/31;\n  fast=fast===undefined?c:fast+(c-fast)*2/10;\n  slow=slow===undefined?c:slow+(c-slow)*2/22;\n  if(m%5===0)m5n=0;m5n++;if(m%5===4&&m5n===5){m5fast=m5fast===undefined?c:m5fast+(c-m5fast)*2/10;m5slow=m5slow===undefined?c:m5slow+(c-m5slow)*2/22;}\n  warm++;\n  if(!pos&&!stopped&&inSession&&warm>=110&&prev&&m5fast!==undefined){\n   const body=Math.abs(c-o),range=h-l;\n   if(range>0&&body/range>=(cfg.body??0.55) && (!cfg.strength || Math.abs(m5fast-m5slow)>=cfg.strength*avgRange)){\n    if(m5fast>m5slow&&fast>slow&&c>ema&&prev.l<=prev.ema&&c>prev.h&&c>o)pending=1;\n    else if(m5fast<m5slow&&fast<slow&&c<ema&&prev.h>=prev.ema&&c<prev.l&&c<o)pending=-1;\n   }\n  }\n  prev={h,l,ema};last={t,c};\n }\n return {bar,duplicate(){skipped++;},result(){\n  if(pos)finish(last.t,money(pos,last.c),\"Fin del periodo\");\n  const wins=out.filter(r=>r.net>0).length,loss=out.reduce((a,r)=>a+Math.max(0,-r.net),0),gain=out.reduce((a,r)=>a+Math.max(0,r.net),0);\n  return {count,first,last:last?.t,bars:Object.values(days).reduce((a,b)=>a+b,0),days:Object.keys(days).length,skipped,paused,cycles:out.length,wins,win:out.length?wins/out.length:null,net:gain-loss,pf:loss?gain/loss:null,dd,out,cost};\n }};\n});"+"<\/script></html>");
        btHost.replaceChildren(frame);
      }catch(err){
        if(!valid())return;
        status.textContent=err.message==="session"?"Se necesita una sesión administrativa activa.":"No se pudo abrir el informe. Comprueba tu conexión y usa un navegador actualizado.";
        const retry=document.createElement("button");
        retry.className="btn secondary";retry.type="button";retry.textContent="Reintentar";
        retry.onclick=()=>{clearBacktest();void showBacktest();};
        btHost.append(retry);
      }finally{clearTimeout(timer);}
    }
    window.addEventListener("pagehide",clearBacktest);
    window.addEventListener("pageshow",()=>{if(!btHost.hidden)void showBacktest();});
    admin.replaceChildren(viewContainer);
    pageHost.append(admin);
    const routePages=ROUTE_ITEMS.filter(item=>item.route).map(item=>$(item.route)).filter(Boolean);
    for(const page of routePages)pageHost.append(page);
    admin.querySelector(".adminCommandBar")?.setAttribute("hidden","");
    nav.replaceChildren();
    nav.className="adminWorkspaceNav olAdminRepoNav";
    nav.setAttribute("aria-label","Secciones administrativas");
    nav.dataset.sectionsVersion="7";
    sidebar.querySelector(".olAdminSidebarHeading strong").textContent="OLFX · ADMIN EXECUTIVE";
    const menuButtons=new Map(),menuHeadings=new Map();
    const navGroups=[...GROUPS].sort((a,b)=>["overview","students","academy","trading","finance","communication","command"].indexOf(a.key)-["overview","students","academy","trading","finance","communication","command"].indexOf(b.key));
    for(const group of navGroups){
      const heading=document.createElement("div");heading.className="olAdminExecutiveGroup";heading.textContent=group.name;nav.append(heading);menuHeadings.set(group.key,heading);
      for(const [index,key] of group.members.entries()){
      const button=document.createElement("button");
      button.type="button";
      button.className="olAdminNavItem";
      setDestination(button,key);
      button.innerHTML='<span class="olAdminNavIcon">'+icon(itemByKey(key).icon)+'</span><span class="olAdminNavName">'+group.labels[index]+'</span>';
      button.title=itemByKey(key).desc;
      if(itemByKey(key).counter){
        const count=document.createElement("span");
        count.className="olAdminNavCounter";
        count.id=itemByKey(key).counter;
        count.textContent="0";
        button.append(count);
      }
      nav.append(button);
      menuButtons.set(key,button);
      }
    }
    const search=finder.querySelector("input");
    const norm=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("es");
    function filterNavigation(){
      const query=norm(search.value.trim());
      let any=false;
      for(const group of navGroups){
        let groupVisible=false;
        for(const [index,key] of group.members.entries()){
          const item=itemByKey(key),button=menuButtons.get(key);
          button.hidden=!!query&&!norm(group.name+" "+group.labels[index]+" "+item.name+" "+item.desc).includes(query);
          if(!button.hidden){any=true;groupVisible=true;}
        }
        menuHeadings.get(group.key).hidden=!groupVisible;
      }
      empty.hidden=any;
    }
    let displayedGroup=null;
    function renderGroupTabs(group,key){
      if(!group)return;
      if(displayedGroup!==group.key){
        displayedGroup=group.key;
        subnav.replaceChildren();
        group.members.forEach((id,index)=>{
          const button=document.createElement("button");
          button.type="button";
          button.dataset.groupModule=id;
          setDestination(button,id);
          button.textContent=group.labels[index];
          subnav.append(button);
        });
      }
      subnav.hidden=group.members.length<2;
      for(const button of subnav.querySelectorAll("button")){
        const on=button.dataset.groupModule===key;
        button.classList.toggle("active",on);
        if(on)button.setAttribute("aria-current","page");
        else button.removeAttribute("aria-current");
      }
    }
    search.addEventListener("input",filterNavigation);
    search.addEventListener("keydown",event=>{
      if(event.key==="Enter"){
        const first=nav.querySelector(".olAdminNavItem:not([hidden])");
        if(first){event.preventDefault();first.click();search.blur();}
      }
      if(event.key==="Escape"){search.value="";filterNavigation();}
    });
    let selected="adminOverviewBlock",restoredFor=null;
    const toggle=mobileBar.querySelector("button");
    // Keep the existing navigation and keyboard shortcuts available in the wide monitor.
    let flowSidebarOpen=true;
    const flowMode=()=>shell.classList.contains("nx-command");
    const mobile=()=>window.innerWidth<=(flowMode()?700:980);
    function setMenu(opening,restoreFocus=false){
      if(flowMode()&&!mobile()){
        flowSidebarOpen=!!opening;
        shell.classList.toggle("flow-sidebar-visible",flowSidebarOpen);
        shell.classList.remove("olAdminMenuOpen");
        toggle.setAttribute("aria-expanded",String(flowSidebarOpen));
        backdrop.hidden=true;
        sidebar.inert=!flowSidebarOpen;
        sidebar.setAttribute("aria-hidden",String(!flowSidebarOpen));
        content.inert=false;repo.inert=false;
        if(restoreFocus)toggle.focus();
        return;
      }
      shell.classList.remove("flow-sidebar-visible");
      opening=opening&&mobile();
      shell.classList.toggle("olAdminMenuOpen",opening);
      toggle.setAttribute("aria-expanded",String(opening));
      backdrop.hidden=!opening;
      sidebar.inert=mobile()&&!opening;
      if(mobile())sidebar.setAttribute("aria-hidden",String(!opening));
      else sidebar.removeAttribute("aria-hidden");
      content.inert=opening;
      repo.inert=opening;
      if(opening)sidebar.querySelector(".olAdminCloseMenu").focus();
      else if(restoreFocus&&mobile())toggle.focus();
    }
    function closeMenu(restoreFocus=false){if(flowMode()&&!mobile()&&!restoreFocus)return;setMenu(false,restoreFocus);}
    function select(item){
      if(!item)return;
      const key=item.id||item.route;
      const group=groupByKey(key);
      const monitor=key==="olfxCommandCenterBlock" && !!$("nxMenuSlot");
      if(shell.classList.contains("nx-command")!==monitor){
        shell.classList.toggle("nx-command",monitor);
        if(monitor){$("nxMenuSlot").append(toggle);setMenu(!mobile()&&flowSidebarOpen);}
        else {mobileBar.prepend(toggle);setMenu(false);}
      }
      const nxTop=monitor?$("olfxCommandCenterBlock")?.querySelector(".nx-top"):null;
      if(nxTop){if(subnav.previousElementSibling!==nxTop)nxTop.after(subnav);}
      else if(subnav.parentElement!==content)content.insertBefore(subnav,pageHost);
      renderGroupTabs(group,key);
      menuButtons.forEach((button,id)=>{
        const active=id===key;
        button.classList.toggle("active",active);
        if(active)button.setAttribute("aria-current","true");
        else button.removeAttribute("aria-current");
      });
      for(const button of repo.querySelectorAll(".olAdminRepositoryTab")){
        const active=button.dataset.adminTab===group?.key;
        button.classList.toggle("active",active);
        if(active)button.setAttribute("aria-current","page");
        else button.removeAttribute("aria-current");
      }
      $("olAdminWorkspaceTitle").textContent=item.name;
      $("olAdminWorkspaceMeta").textContent=item.desc;
      $("olAdminBreadcrumbCurrent").textContent=group?.name||item.name;
      $("olAdminMobileTitle").textContent=group?.name||item.name;
    }
    function open(id,options={}){
      if(!isAdmin()||!views.has(id))return false;
      if(admin.classList.contains("hidden")&&typeof window.showPage==="function"){
        window.showPage("admin",document.querySelector('.portalNavLink[data-page="admin"]'));
      }
      if(id!=="olfxBacktestBlock")clearBacktest();
      selected=id;
      try{sessionStorage.setItem("olon_admin_view_"+currentUser.id,id);}catch{}
      views.forEach((view,key)=>{view.hidden=key!==id;});
      select(MENU.find(item=>item.id===id));
      closeMenu();
      if(options.scroll!==false)shell.scrollIntoView({behavior:"auto",block:"start"});
      if(options.focus)$(id==="olfxCommandCenterBlock"?"ocTitle":"olAdminWorkspaceTitle").focus({preventScroll:true});
      syncEmail();
      if(id==="olfxCommunicationBlock")$("olfxCommScan")?.click();
      if(id==="olfxCommunicationBlock"&&$("olfxCommAudience")?.value==="individual")$("olfxCommAudience").dispatchEvent(new Event("change"));
      if(id==="olfxCommandCenterBlock")void window.olfxCommandCenter?.activate?.();
      if(id==="adminMt5AccountsBlock")void window.olonAdminMt5?.activate?.();
      if(id==="adminBillingBlock")window.olonBilling?.activate?.();
      if(id==="adminRebatesBlock")window.olonRebates?.activate?.();
      if(id==="olfxPartnerApiBlock")syncPartner();
      if(id==="adminRequestsBlock")void window.olonRequests?.refresh?.();
      if(id==="olLeadershipAdminBlock")void window.olfxLeadership?.refresh?.();
      if(id==="olfxReferralAdminBlock")void window.olonRequests?.loadReferrals?.();
      if(id==="olonRankingAdmin")$("olonRankReload")?.click();
      if(id==="olfxBacktestBlock")void showBacktest();
      if(id==="olonPerformanceBlock")$("olonPerformanceReload")?.click();
      return true;
    }
    shell.addEventListener("click",event=>{
      const button=event.target.closest("[data-admin-open],[data-admin-route],[data-admin-href]");
      if(!button||!isAdmin())return;
      if(button.dataset.adminHref){window.location.assign(button.dataset.adminHref);return;}
      if(button.dataset.adminOpen){const destination=button.dataset.adminOpen;if(search.value){search.value="";filterNavigation();}open(destination,{focus:true});return;}
      const route=button.dataset.adminRoute;
      if(!route||!routePages.some(page=>page.id===route))return;
      if(search.value){search.value="";filterNavigation();}
      closeMenu();
      if(typeof window.showPage==="function")window.showPage(route,route==="olonOwnAdminPage"?$("olfxAdvancedConnectOpen"):document.querySelector('.portalNavLink[data-page="'+route+'"]'));
      select(itemByKey(route));
      shell.scrollIntoView({behavior:"auto",block:"start"});
      $("olAdminWorkspaceTitle").focus({preventScroll:true});
      syncEmail();
    });
    toggle.addEventListener("click",()=>setMenu(!(flowMode()&&!mobile()?flowSidebarOpen:shell.classList.contains("olAdminMenuOpen"))));
    sidebar.querySelector(".olAdminCloseMenu").addEventListener("click",()=>closeMenu(true));
    backdrop.addEventListener("click",()=>closeMenu(true));
    document.addEventListener("keydown",event=>{
      if(shell.hidden||!isAdmin())return;
      if(event.key==="Escape"&&shell.classList.contains("olAdminMenuOpen")){event.preventDefault();closeMenu(true);}
      if(event.key==="/"&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!["INPUT","TEXTAREA","SELECT"].includes(document.activeElement?.tagName)&&!document.activeElement?.isContentEditable){
        event.preventDefault();if(mobile())setMenu(true);search.focus();
      }
      if(event.key==="Tab"&&shell.classList.contains("olAdminMenuOpen")){
        const focusable=[...sidebar.querySelectorAll("button,input")].filter(el=>!el.hidden&&!el.closest("[hidden]")&&!el.disabled);
        const first=focusable[0],last=focusable[focusable.length-1];
        if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
        else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
      }
    });
    let previousWidth=window.innerWidth;
    window.addEventListener("resize",()=>{
      if(window.innerWidth===previousWidth)return;
      previousWidth=window.innerWidth;
      if(flowMode()&&!mobile())setMenu(flowSidebarOpen);else setMenu(false);
    },{passive:true});
    function ensureWorkspace(){
      const visible=[admin,...routePages].find(page=>!page.classList.contains("hidden"));
      const active=!!visible&&isAdmin();
      if(!active||visible!==admin||restoredFor!==currentUser?.id)clearBacktest();
      shell.hidden=!active;
      if(portal.classList.contains("admin-workspace-active")!==active)portal.classList.toggle("admin-workspace-active",active);
      if(!active){closeMenu();syncEmail();return;}
      if(visible===admin){
        if(restoredFor!==currentUser.id){
          restoredFor=currentUser.id;
          selected="adminOverviewBlock";
          try{const saved=sessionStorage.getItem("olon_admin_view_"+currentUser.id);if(views.has(saved))selected=saved;}catch{}
        }
        if(views.get(selected).hidden)open(selected,{scroll:false});
        else select(MENU.find(item=>item.id===selected));
        if(selected==="olfxBacktestBlock")void showBacktest();
      }else select(itemByKey(visible.id));
      syncEmail();
    }
    const observer=new MutationObserver(ensureWorkspace);
    for(const page of [admin,...routePages])observer.observe(page,{attributes:true,attributeFilter:["class"]});
    observer.observe(portal,{attributes:true,attributeFilter:["class"]});
    window.olonAdminSections={open,current:()=>selected,closeMenu};
    setMenu(false);
    ensureWorkspace();
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);
  else init();
})();
