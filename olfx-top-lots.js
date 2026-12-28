/* OLFX TOP LOTS — Virginia verified closed MT5 lotage, independent of return rankings. */
(()=>{
"use strict";
const periods=[["day","Día"],["week","Semana"],["month","Mes"],["year","Año"],["all","Histórico"]];
const $=id=>document.getElementById(id),portal=$("portal");
if(!portal)return;
const fmt=new Intl.NumberFormat("es-PR",{minimumFractionDigits:2,maximumFractionDigits:2});
const number=v=>typeof v==="number"||typeof v==="string"&&v.trim()!==""?Number(v):NaN;
const lots=v=>Number.isFinite(number(v))?fmt.format(number(v)):"—";
const css=document.createElement("style");
css.textContent=`
.olfxTopLots{box-sizing:border-box!important;display:grid!important;gap:12px!important;padding:15px!important;margin:12px 0!important;border:1px solid #294052!important;border-radius:14px!important;background:#08131f!important;color:#e6f0ff!important;min-width:0!important}
.olfxTopLots[hidden],.olfxTopLots button[hidden]{display:none!important}.olfxTopLots *{box-sizing:border-box!important}
.olfxTopLots header{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:8px!important;flex-wrap:wrap!important}
.olfxTopLots h3{font-size:17px!important;letter-spacing:.07em!important;margin:0!important;color:#e9f5ff!important}
.olfxTopLots p,.olfxTopLots small{margin:0!important;font-size:11px!important;color:#9db2c8!important}
.olfxTopLots .tlTabs{display:flex!important;flex-wrap:wrap!important;gap:5px!important}
.olfxTopLots button{font:600 11px/1.3 system-ui!important;color:#bbd2e8!important;background:#101f30!important;border:1px solid #2c4257!important;border-radius:7px!important;padding:7px 10px!important;cursor:pointer!important}
.olfxTopLots button[aria-pressed=true]{color:#07141c!important;background:#6dd9f3!important;border-color:#6dd9f3!important}
.olfxTopLots .tlStats{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:8px!important}
.olfxTopLots .tlStats>div{background:#0e1e2d!important;border:1px solid #263b50!important;border-radius:8px!important;padding:9px!important}
.olfxTopLots .tlStats strong{display:block!important;font-size:19px!important;font-variant-numeric:tabular-nums!important;color:#b4edfa!important}
.olfxTopLots .tlRows{display:grid!important;gap:6px!important}
.olfxTopLots .tlRow{display:grid!important;grid-template-columns:32px minmax(0,1fr) auto!important;align-items:center!important;gap:9px!important;padding:10px!important;border:1px solid #263b50!important;border-radius:8px!important;background:#101c2a!important}
.olfxTopLots .tlRow[data-medal="1"]{border-color:#967339!important}.olfxTopLots .tlRow[data-medal="2"]{border-color:#65768a!important}.olfxTopLots .tlRow[data-medal="3"]{border-color:#8e5c42!important}
.olfxTopLots .tlName{display:block!important;overflow-wrap:anywhere!important;font-size:13px!important;color:#e6f0ff!important}
.olfxTopLots .tlValue{white-space:nowrap!important;color:#a9eafc!important;font-size:14px!important;font-variant-numeric:tabular-nums!important}
.olfxTopLots .tlFoot{display:flex!important;gap:8px!important;justify-content:space-between!important;flex-wrap:wrap!important}
@media(max-width:480px){.olfxTopLots{padding:10px!important}.olfxTopLots button{padding:7px 8px!important}.olfxTopLots .tlRow{gap:6px!important;padding:8px!important}}
/* Proposal 01 — Market Ticker. Student dashboard only; admin keeps full ranking. */
#portal #olfxTopLotsStudent.olfxTopLots{display:grid!important;gap:0!important;padding:0!important;margin:8px 0 12px!important;background:#000!important;color:#eef4fb!important;border:0!important;border-block:1px solid #303a43!important;border-radius:0!important;overflow:hidden!important;min-width:0!important;box-shadow:none!important}
#portal #olfxTopLotsStudent[hidden]{display:none!important}
#portal #olfxTopLotsStudent .tlMarketHead{display:flex!important;justify-content:space-between!important;align-items:center!important;padding:9px 10px 0!important;gap:8px!important}
#portal #olfxTopLotsStudent h3{font:800 13px/1.3 system-ui!important;letter-spacing:1px!important;color:#f3f5f7!important;margin:0!important}
#portal #olfxTopLotsStudent .tlSource{font:600 10px/1.3 system-ui!important;color:#6fe0b2!important}
#portal #olfxTopLotsStudent .tlTabs{padding:0 10px!important;margin:8px 0!important;gap:4px!important;display:flex!important;flex-wrap:wrap!important}
#portal #olfxTopLotsStudent button{font:600 10px/1.3 system-ui!important;min-width:0!important;min-height:28px!important;width:auto!important;height:auto!important;padding:4px 8px!important;border-radius:3px!important;border:1px solid #2b3a4b!important;background:#080b10!important;color:#aebed0!important;box-shadow:none!important}
#portal #olfxTopLotsStudent button[aria-pressed=true]{background:#d9b761!important;color:#171208!important;border-color:#d9b761!important}
#portal #olfxTopLotsStudent button:focus-visible{outline:2px solid #68dbf4!important;outline-offset:2px}
#portal #olfxTopLotsStudent .tlTickerWindow{overflow:hidden!important;border-top:1px solid #29313a!important;min-width:0!important;max-width:100%!important;direction:ltr}
#portal #olfxTopLotsStudent .tlTickerTrack{display:flex!important;width:max-content!important;gap:0!important;animation:olfxTopLotsSlide 18s linear infinite;will-change:transform}
#portal #olfxTopLotsStudent .tlTickerTrack.tlStatic{animation:none!important;will-change:auto}
#portal #olfxTopLotsStudent .tlTickerTrack.tlPaused{animation-play-state:paused!important}
#portal #olfxTopLotsStudent .tlTickerGroup{display:flex!important;flex:0 0 auto!important;gap:0!important}
#portal #olfxTopLotsStudent .tlQuote{display:grid!important;grid-template-columns:27px minmax(0,1fr) auto!important;align-items:center!important;gap:7px!important;flex:0 0 280px!important;width:280px!important;max-width:none!important;padding:12px 10px!important;border-right:1px solid #323232!important;background:#000!important}
#portal #olfxTopLotsStudent .tlMedal{font-size:20px!important}
#portal #olfxTopLotsStudent .tlQuoteLabel{display:block!important;color:#e2c977!important;font:600 9px/1.35 system-ui!important;letter-spacing:.6px!important;margin:0!important}
#portal #olfxTopLotsStudent .tlQuoteName{display:block!important;color:#fff!important;font:700 13px/1.4 system-ui!important;overflow-wrap:anywhere!important;margin:0!important}
#portal #olfxTopLotsStudent .tlQuoteValue{white-space:nowrap!important;font:800 19px/1.3 system-ui!important;color:#70e0a8!important;font-variant-numeric:tabular-nums!important}
#portal #olfxTopLotsStudent .tlQuoteValue small{font-size:10px!important;color:#9bacbd!important}
#portal #olfxTopLotsStudent .tlMarketFoot{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:6px!important;padding:5px 10px!important;flex-wrap:wrap!important}
#portal #olfxTopLotsStudent .tlActions{display:flex!important;gap:4px!important}
#portal #olfxTopLotsStudent .tlOwn,#portal #olfxTopLotsStudent .tlMarketStatus{padding:0 10px 4px!important;font-size:10px!important;color:#9bacbd!important}
#portal #olfxTopLotsStudent .tlOwn:empty{display:none!important}
#portal #olfxTopLotsStudent .tlEmpty{padding:12px 10px!important;text-align:center!important;color:#9bacbd!important}
@keyframes olfxTopLotsSlide{to{transform:translateX(-50%)}}
@media(prefers-reduced-motion:reduce){#portal #olfxTopLotsStudent .tlTickerTrack{animation:none!important;will-change:auto}#portal #olfxTopLotsStudent .tlTickerWindow{overflow-x:auto!important}#portal #olfxTopLotsStudent .tlTickerGroup[aria-hidden=true]{display:none!important}}

`;
document.head.append(css);
const make=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n;};
const panels=[];
let owner=null,data=null,flight=null,lastRead=0,epoch=0,lastFailure=null,pendingRead=false,reconnecting=false;
function user(){return typeof currentUser!=="undefined"?currentUser:null;}
function isAdmin(u){return !!u&&typeof isAdminUser==="function"&&isAdminUser(u);}
function eligible(){const u=user();return !!u&&u.status==="active"&&(u.role==="student"||isAdmin(u))&&!document.hidden&&!portal.inert&&!portal.classList.contains("hidden")&&!portal.classList.contains("olfxPinLocked");}
function shown(p){return !p.root.hidden&&p.root.getClientRects().length>0&&!p.root.closest("[hidden],.page.hidden");}
function createMarket(){
 const root=make("section","olfxTopLots");root.id="olfxTopLotsStudent";root.hidden=true;root.setAttribute("aria-label","OLFX TOP LOTS");
 const head=make("div","tlMarketHead");head.append(make("h3","","◈ OLFX TOP LOTS"),make("span","tlSource","MT5"));
 const tabs=make("div","tlTabs");tabs.setAttribute("role","group");tabs.setAttribute("aria-label","Período de lotaje");
 const rows=make("div","tlTickerWindow"),foot=make("div","tlMarketFoot"),total=make("small","","—"),actions=make("div","tlActions");
 const pause=make("button","","Ⅱ Pausar"),reload=make("button","","↻"),reconnect=make("button","","Reconectar Virginia");reconnect.type="button";reconnect.hidden=true;pause.type=reload.type="button";reload.setAttribute("aria-label","Actualizar lotaje");
 const own=make("p","tlOwn"),status=make("p","tlMarketStatus");status.setAttribute("role","status");
 actions.append(pause,reconnect,reload);foot.append(total,actions);root.append(head,tabs,rows,foot,own,status);
 const p={root,mode:"student",tabs,rows,total,own,status,period:"week",reload,reconnect,pause,paused:false,renderKey:null};panels.push(p);
 const reduced=typeof matchMedia==="function"&&matchMedia("(prefers-reduced-motion: reduce)").matches;
 p.paused=reduced;pause.hidden=reduced;
 for(const [key,label] of periods){const btn=make("button","",label);btn.type="button";btn.dataset.tlPeriod=key;btn.setAttribute("aria-pressed",String(key===p.period));btn.addEventListener("click",()=>{p.period=key;render(p);if(!data)void read(true);});tabs.append(btn);}
 pause.addEventListener("click",()=>{p.paused=!p.paused;marketPause(p);});reload.addEventListener("click",()=>void read(true));reconnect.addEventListener("click",()=>void reconnectVirginia(p));
 return p;
}
function marketPause(p){
 p.rows.querySelector(".tlTickerTrack")?.classList.toggle("tlPaused",p.paused);
 p.pause.textContent=p.paused?"▶ Reanudar":"Ⅱ Pausar";p.pause.setAttribute("aria-pressed",String(p.paused));
}
function renderMarket(p,view){
 const rows=Array.isArray(view?.rows)?view.rows.slice(0,3):[];
 const key=JSON.stringify([p.period,!!view,rows.map(r=>[r.rank,r.name,r.lots,r.self])]);
 if(p.renderKey!==key){
  p.renderKey=key;p.rows.replaceChildren();
  if(!rows.length)p.rows.append(make("p","tlEmpty",view?"Sin lotes cerrados en este período.":"Sin datos verificados todavía."));
  else{
   const track=make("div","tlTickerTrack"),group=make("div","tlTickerGroup");
   for(const [i,r] of rows.entries()){
    const quote=make("div","tlQuote"),identity=make("div"),value=make("strong","tlQuoteValue",lots(r.lots));
    const label=periods.find(x=>x[0]===p.period)?.[1]||"";
    identity.append(make("span","tlQuoteLabel","TOP LOTS · "+label.toUpperCase()),make("strong","tlQuoteName",String(r.name||"Trader OLON")));
    value.append(make("small",""," L"));quote.append(make("span","tlMedal",["🥇","🥈","🥉"][i]),identity,value);group.append(quote);
   }
   track.append(group);
   if(rows.length>1){const duplicate=group.cloneNode(true);duplicate.setAttribute("aria-hidden","true");track.append(duplicate);}
   else track.classList.add("tlStatic");
   p.rows.append(track);
  }
 }
 const reduced=typeof matchMedia==="function"&&matchMedia("(prefers-reduced-motion: reduce)").matches;
 p.pause.hidden=rows.length<2||reduced;marketPause(p);
 p.total.textContent=view?lots(view.total)+" lotes · "+view.participants+" traders":"—";
 p.own.textContent=view?.my_lots!==null&&view?.my_lots!==undefined?"Tu lotaje: "+lots(view.my_lots)+" · "+(view.my_rank?"Puesto #"+view.my_rank:"Sin clasificación"):"";
 if(view)p.status.textContent="Virginia · "+new Date(data.as_of).toLocaleString("es-PR",{timeZone:"America/Puerto_Rico",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"})+" · Lotes cerrados; no mide rentabilidad.";
}
function create(mode){
 if(mode==="student")return createMarket();
 const root=make("section","olfxTopLots");root.id=mode==="admin"?"olfxTopLotsAdmin":"olfxTopLotsStudent";root.hidden=true;
 root.setAttribute("aria-label","OLFX TOP LOTS");
 const header=make("header"),title=make("div");title.append(make("h3","","🏆 OLFX TOP LOTS"),make("p","","Ranking de lotaje operado · MT5"));const reload=make("button","","↻ Actualizar"),reconnect=make("button","","Reconectar Virginia");reload.type=reconnect.type="button";reconnect.hidden=true;header.append(title,reconnect,reload);
 const tabs=make("div","tlTabs");tabs.setAttribute("role","group");tabs.setAttribute("aria-label","Período de lotaje");
 const stats=make("div","tlStats"),a=make("div"),b=make("div"),total=make("strong","","—"),count=make("strong","","—");a.append(make("small","","LOTES TOTALES"),total);b.append(make("small","","TRADERS CLASIFICADOS"),count);stats.append(a,b);
 const rows=make("div","tlRows");const own=make("p"),status=make("p");status.setAttribute("role","status");
 const foot=make("div","tlFoot");foot.append(make("small","","Operaciones cerradas · no mide rentabilidad ni calidad del trading."),status);
 root.append(header,tabs,stats,rows,own,foot);
 const p={root,mode,tabs,rows,total,count,own,status,period:"week",reload,reconnect};panels.push(p);
 for(const [key,label] of periods){const btn=make("button","",label);btn.type="button";btn.dataset.tlPeriod=key;btn.setAttribute("aria-pressed",String(key===p.period));btn.addEventListener("click",()=>{p.period=key;render(p);if(!data)void read(true);});tabs.append(btn);}
 reload.addEventListener("click",()=>void read(true));reconnect.addEventListener("click",()=>void reconnectVirginia(p));
 return p;
}
function showFailure(p){
 p.reconnect.hidden=lastFailure!=="session";
 if(!lastFailure)return;
 p.status.textContent=lastFailure==="session"?(data?"Sesión Virginia pendiente · última lectura conservada":"Conecta tu sesión de Virginia para ver los lotes."):(data?"No se actualizó · última lectura conservada":"Virginia no respondió · reintentando.");
}
async function reconnectVirginia(p){
 if(reconnecting||!eligible())return;
 const requestOwner=owner;reconnecting=true;p.reconnect.disabled=true;
 try{if(typeof window.olfxMigrationGate?.reconnect!=="function")throw Error("reconnect unavailable");
  const ok=await window.olfxMigrationGate.reconnect();
  if(ok&&requestOwner===owner)void read(true);
 }catch{if(requestOwner===owner)p.status.textContent="No se pudo reconectar · vuelve a iniciar sesión.";}
 finally{reconnecting=false;p.reconnect.disabled=false;}
}
function render(p){
 for(const b of p.tabs.children)b.setAttribute("aria-pressed",String(b.dataset.tlPeriod===p.period));
 const view=data?.periods?.[p.period];if(p.mode==="student"){renderMarket(p,view);showFailure(p);return;}p.rows.replaceChildren();p.total.textContent=view?lots(view.total):"—";p.count.textContent=view?String(view.participants):"—";p.own.textContent="";
 if(!view){p.rows.append(make("p","","Sin datos verificados todavía."));showFailure(p);return;}
 const rows=Array.isArray(view.rows)?view.rows:[];
 for(const [i,r] of rows.entries()){const row=make("div","tlRow");if(i<3)row.dataset.medal=String(i+1);const medal=make("span","",i<3?["🥇","🥈","🥉"][i]:String(r.rank));const detail=make("div");detail.append(make("strong","tlName",String(r.name||"Trader OLON")),make("small","",(r.self?"Tu cuenta · ":"")+"Puesto #"+r.rank));const val=make("strong","tlValue",lots(r.lots)+" lotes");row.append(medal,detail,val);p.rows.append(row);}
 if(!rows.length)p.rows.append(make("p","","Sin lotes cerrados en este período."));
 if(p.mode==="student"&&view.my_lots!==null&&view.my_lots!==undefined)p.own.textContent="Tu lotaje: "+lots(view.my_lots)+" · "+(view.my_rank?"Puesto #"+view.my_rank:"Sin clasificación");
 p.status.textContent="Virginia · "+new Date(data.as_of).toLocaleString("es-PR",{timeZone:"America/Puerto_Rico",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"});showFailure(p);
}
function sync(){
 const u=user(),key=u?u.id+":"+u.role:null;
 if(key!==owner){owner=key;epoch++;data=null;flight=null;lastRead=0;lastFailure=null;pendingRead=false;for(const p of panels){p.status.textContent="";render(p);}}
 const ok=eligible();
 for(const p of panels)p.root.hidden=!ok||(p.mode==="admin")!==isAdmin(u);
 return ok;
}
async function read(force=false){
 if(!sync()||!panels.some(shown))return;
 if(flight){if(force)pendingRead=true;return;}
 if(!force&&Date.now()-lastRead<30000)return;
 if(!window.olfxVirginiaMt5?.readTopLots){for(const p of panels)if(shown(p))p.status.textContent="Conexión Virginia no disponible";return;}
 const e=epoch,requestOwner=owner;lastRead=Date.now();const request=window.olfxVirginiaMt5.readTopLots();flight=request;
 for(const p of panels)if(shown(p)){p.reload.disabled=true;p.status.textContent="Consultando Virginia…";}
 try{const result=await request;if(e!==epoch||requestOwner!==owner||!eligible())return;
 if(result.admin!==isAdmin(user())||!periods.every(([k])=>Array.isArray(result.periods?.[k]?.rows)))throw Error("Respuesta no válida");
 data=result;lastFailure=null;for(const p of panels)if(shown(p))render(p);
 }catch(err){if(e===epoch&&requestOwner===owner){lastFailure=err?.code==="VA_SESSION_REQUIRED"?"session":"connection";for(const p of panels)if(shown(p))showFailure(p);}}
 finally{if(flight===request){flight=null;for(const p of panels)p.reload.disabled=false;if(pendingRead){pendingRead=false;void read(true);}}}
}
const ranking=$("olonLeaderboard"),admin=$("olonRankingAdmin");
const student=ranking?create("student"):null;if(student)ranking.after(student.root);
if(admin)admin.append(create("admin").root);
function reconcile(){if(student&&ranking&&student.root.previousElementSibling!==ranking)ranking.after(student.root);sync();void read();}
const watch=new MutationObserver(reconcile);watch.observe(portal,{attributes:true,attributeFilter:["class","inert"]});
document.addEventListener("visibilitychange",reconcile);
window.addEventListener("olon:mt5-updated",()=>void read());
window.addEventListener("olfx:virginia-session-ready",()=>void read(true));
window.addEventListener("online",()=>void read(true));
if(typeof IntersectionObserver==="function"){const io=new IntersectionObserver(entries=>{if(entries.some(x=>x.isIntersecting))reconcile();});for(const p of panels)io.observe(p.root);}
setInterval(reconcile,15000);reconcile();
})();
