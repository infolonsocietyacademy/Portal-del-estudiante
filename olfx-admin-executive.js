/* OLFX Admin Executive — production presentation only; all actions use existing authorized modules. */
(()=>{
"use strict";
const $=id=>document.getElementById(id),portal=$("portal");
if(!portal)return;
const fmt=new Intl.NumberFormat("es-PR",{minimumFractionDigits:2,maximumFractionDigits:2});
const periods=[["day","Día"],["week","Semana"],["month","Mes"],["year","Año"],["all","Histórico"]];
const el=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n;};
const owner=()=>typeof currentUser!=="undefined"&&currentUser?.status==="active"&&typeof isAdminUser==="function"&&isAdminUser(currentUser)?currentUser.id:null;
const value=n=>n!==null&&n!==undefined&&Number.isFinite(Number(n))?fmt.format(Number(n)):"—";
const stamp=t=>t&&Number.isFinite(Date.parse(t))?new Date(t).toLocaleString("es-PR",{timeZone:"America/Puerto_Rico",dateStyle:"short",timeStyle:"short"}):"Sin verificar";
function button(label,dest){const b=el("button","exButton",label);b.type="button";b.dataset.adminOpen=dest;return b;}
function panel(title,sub,action){const card=el("section","exCard"),h=el("header","exCardHead"),t=el("div");t.append(el("h3","",title),el("p","exMuted",sub));h.append(t);if(action)h.append(action);const body=el("div","exCardBody");card.append(h,body);return {card,body};}
function tile(label,note){const card=el("article","exTile"),v=el("strong","exNumber","—"),s=el("small","exMuted",note);card.append(el("span","exMuted",label),v,s);return {card,v,s};}
function statusSummary(d){
 if(d?.region!=="Virginia"||!Array.isArray(d.accounts)||!Array.isArray(d.agents))throw Error("Estado Virginia no válido");
 const accounts=d.accounts.filter(a=>a.status!=="revoked"),active=accounts.filter(a=>a.status==="active").length;
 const pending=accounts.filter(a=>["waiting","registered"].includes(a.status)).length,errors=accounts.filter(a=>a.status==="error").length;
 const other=accounts.length-active-pending-errors;
 const paired=d.agents.filter(a=>a.status==="paired"),fresh=paired.filter(a=>Number.isFinite(Date.parse(a.last_seen_at))&&Date.now()-Date.parse(a.last_seen_at)>=0&&Date.now()-Date.parse(a.last_seen_at)<120000);
 return {total:accounts.length,active,pending,errors,other,paired:paired.length,fresh:fresh.length,replicaFresh:d.replica_fresh===true,at:d.sampled_at||d.source_at};
}
let mounted=false;
function init(){
 const shell=$("olAdminWorkspace"),intro=$("adminOverviewBlock"),view=$("olAdminView-adminOverviewBlock");
 if(mounted||!shell||!intro||!view)return;mounted=true;
 const root=el("section","exDashboard");root.id="olfxAdminExecutiveDashboard";
 const heading=el("div","exHeading"),lead=el("div");lead.append(el("span","exKicker","OLFX / ADMINISTRATION"),el("h3","","Centro de administración"),el("p","exMuted","Supervisa las operaciones y accede a las áreas de gestión."));
 const actions=el("div","exActions"),reload=el("button","exButton","↻ Actualizar");reload.type="button";
 const comm=button("+ Nuevo comunicado","olfxCommunicationBlock");comm.classList.add("exPrimary");actions.append(button("Gestionar estudiantes","adminStudentsBlock"),comm,reload);heading.append(lead,actions);
 const state=el("p","exStatus","Esperando consulta autorizada de Virginia");state.setAttribute("role","status");
 const metrics=el("div","exMetrics"),m1=tile("Cuentas MT5 activas","Estado de conexión"),m2=tile("Lotes históricos","Operaciones cerradas"),m3=tile("Agentes Windows recientes","Heartbeat registrado"),m4=tile("Cuentas por revisar","Pendientes y errores");
 for(const m of [m1,m2,m3,m4])metrics.append(m.card);
 const grid=el("div","exGrid");
 const ranking=panel("OLFX TOP LOTS","Clasificación por operaciones cerradas",button("Ver ranking","olonRankingAdmin"));
 const tabs=el("div","exTabs");tabs.setAttribute("role","group");tabs.setAttribute("aria-label","Período de lotaje");const rows=el("div","exRows"),rankMeta=el("p","exMuted");
 ranking.body.append(tabs,rows,rankMeta,el("small","exMuted","El lotaje no equivale a rentabilidad."));
 const infra=panel("Infraestructura","Estado de la última consulta",button("Command Center","olfxCommandCenterBlock"));
 const infraRows=el("div","exRows");infra.body.append(infraRows);
 const shortcuts=panel("Gestión diaria","Acceso directo a módulos administrativos",null),quick=el("div","exQuick");
 for(const [name,dest] of [["Estudiantes","adminStudentsBlock"],["Cuentas MT5","adminMt5AccountsBlock"],["Solicitudes","adminRequestsBlock"],["Licencias VIP","olonLicenseAdminBlock"],["Facturación","adminBillingBlock"],["Rebates y lotaje","adminRebatesBlock"],["Comunicados","olfxCommunicationBlock"],["Mantenimiento","olonMaintenanceAdminBlock"]])quick.append(button(name,dest));shortcuts.body.append(quick);
 grid.append(ranking.card,infra.card);root.append(heading,state,metrics,grid,shortcuts.card);intro.after(root);
 let uid=null,generation=0,flight=null,lastRead=0,period="week",lotData=null,mtData=null,lotFailed=false,mtFailed=false;
 const visible=()=>!!owner()&&!document.hidden&&!portal.inert&&!portal.classList.contains("hidden")&&!portal.classList.contains("olfxPinLocked")&&!shell.hidden&&!view.hidden&&root.getClientRects().length>0;
 function draw(){
  m1.v.textContent=mtData?mtData.active+" / "+mtData.total:"—";m1.s.textContent=mtData?mtData.pending+" pendientes · "+mtData.errors+" errores":"Sin verificar";
  m2.v.textContent=value(lotData?.periods?.all?.total);m2.s.textContent=lotData?value(lotData.periods.week.total)+" lotes esta semana":"Sin verificar";
  m3.v.textContent=mtData?mtData.fresh+" / "+mtData.paired:"—";m3.s.textContent="Heartbeat inferior a 2 minutos";
  m4.v.textContent=mtData?String(mtData.pending+mtData.errors+mtData.other):"—";m4.s.textContent="Requieren revisión";
  for(const b of tabs.children)b.setAttribute("aria-pressed",String(b.dataset.period===period));
  rows.replaceChildren();const p=lotData?.periods?.[period];const ranked=p?.rows||[];
  if(!p||!ranked.length)rows.append(el("p","exMuted",p?"Sin lotes cerrados en este período.":"Sin datos verificados."));
  else{const max=Math.max(...ranked.map(r=>Number(r.lots)),0.01);
   for(const r of ranked.slice(0,8)){const row=el("div","exRankRow"),n=el("div","exRankName"),bar=el("div","exBar"),fill=el("i");fill.style.width=Math.max(0,Math.min(100,100*Number(r.lots)/max))+"%";bar.append(fill);n.append(el("strong","",String(r.name||"Trader OLON")),bar);row.append(el("span","exRankNo",String(r.rank).padStart(2,"0")),n,el("strong","exLots",value(r.lots)));rows.append(row);}
  }
  rankMeta.textContent=p?value(p.total)+" L · "+p.participants+" clasificados"+(lotFailed?" · Última lectura, sin actualizar":""):"";
  infraRows.replaceChildren();
  for(const [label,description,badge,tone] of [
   ["API Virginia",mtData?stamp(mtData.at):"Sin lectura",mtData?(mtFailed?"Anterior":"Verificada"):"Sin verificar",mtData&&!mtFailed?"good":"warn"],
   ["Agente Windows",mtData?mtData.fresh+" recientes de "+mtData.paired+" emparejados":"Sin lectura",mtData?.fresh?"Reciente":"Revisar",mtData?.fresh?"good":"warn"],
   ["Réplica de comandos",mtData?(mtData.replicaFresh?"Actualizada":"No reciente"):"Sin lectura",mtData?.replicaFresh?"Verificada":"Revisar",mtData?.replicaFresh?"good":"warn"],
   ["OLFX TOP LOTS",lotData?stamp(lotData.as_of):"Sin lectura",lotData?(lotFailed?"Anterior":"Verificado"):"Sin verificar",lotData&&!lotFailed?"good":"warn"]
  ]){const row=el("div","exInfraRow"),t=el("div");t.append(el("strong","",label),el("small","exMuted",description));row.append(t,el("span","exBadge "+tone,badge));infraRows.append(row);}
 }
 for(const [k,label] of periods){const b=el("button","exButton",label);b.type="button";b.dataset.period=k;b.addEventListener("click",()=>{period=k;draw();});tabs.append(b);}
 function reset(){generation++;uid=owner();flight=null;lastRead=0;lotData=mtData=null;lotFailed=mtFailed=false;reload.disabled=false;state.textContent="Esperando consulta autorizada de Virginia";draw();}
 async function refresh(force=false){
  if(uid!==owner())reset();if(!visible()||flight||(!force&&Date.now()-lastRead<30000))return;
  const api=window.olfxVirginiaMt5;if(!api?.readAdminStatus||!api?.readTopLots){state.textContent="Conexión Virginia no disponible";return;}
  const g=generation,id=uid;lastRead=Date.now();reload.disabled=true;state.textContent="Consultando Virginia…";
  const job=Promise.allSettled([Promise.resolve().then(()=>api.readAdminStatus({reuse:true})).then(statusSummary),Promise.resolve().then(()=>api.readTopLots())]);flight=job;
  try{const [a,b]=await job;if(g!==generation||id!==owner()||!visible())return;
   mtFailed=a.status!=="fulfilled";if(!mtFailed)mtData=a.value;
   lotFailed=b.status!=="fulfilled"||b.value?.region!=="Virginia"||b.value?.admin!==true||!periods.every(([k])=>Array.isArray(b.value?.periods?.[k]?.rows));if(!lotFailed)lotData=b.value;
   state.textContent=mtFailed||lotFailed?"Consulta parcial · revisa las fuentes marcadas.":"Virginia · actualizado "+stamp(new Date().toISOString());draw();
  }finally{if(flight===job){flight=null;reload.disabled=false;}}
 }
 reload.addEventListener("click",()=>{$("adminRefreshBtn")?.click();void refresh(true);});
 const observe=new MutationObserver(()=>{if(uid!==owner())reset();if(visible())void refresh();});
 for(const n of [portal,shell,view])observe.observe(n,{attributes:true,attributeFilter:["class","hidden","inert"]});
 document.addEventListener("visibilitychange",()=>{if(visible())void refresh(true);});
 setInterval(()=>{if(uid!==owner())reset();if(visible())void refresh();},15000);reset();void refresh();
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();
