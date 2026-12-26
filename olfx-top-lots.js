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
.olfxTopLots[hidden]{display:none!important}.olfxTopLots *{box-sizing:border-box!important}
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
`;
document.head.append(css);
const make=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n;};
const panels=[];
let owner=null,data=null,flight=null,lastRead=0,epoch=0;
function user(){return typeof currentUser!=="undefined"?currentUser:null;}
function isAdmin(u){return !!u&&typeof isAdminUser==="function"&&isAdminUser(u);}
function eligible(){const u=user();return !!u&&u.status==="active"&&(u.role==="student"||isAdmin(u))&&!document.hidden&&!portal.inert&&!portal.classList.contains("hidden")&&!portal.classList.contains("olfxPinLocked");}
function shown(p){return !p.root.hidden&&p.root.getClientRects().length>0&&!p.root.closest("[hidden],.page.hidden");}
function create(mode){
 const root=make("section","olfxTopLots");root.id=mode==="admin"?"olfxTopLotsAdmin":"olfxTopLotsStudent";root.hidden=true;
 root.setAttribute("aria-label","OLFX TOP LOTS");
 const header=make("header"),title=make("div");title.append(make("h3","","🏆 OLFX TOP LOTS"),make("p","","Ranking de lotaje operado · MT5"));const reload=make("button","","↻ Actualizar");reload.type="button";header.append(title,reload);
 const tabs=make("div","tlTabs");tabs.setAttribute("role","group");tabs.setAttribute("aria-label","Período de lotaje");
 const stats=make("div","tlStats"),a=make("div"),b=make("div"),total=make("strong","","—"),count=make("strong","","—");a.append(make("small","","LOTES TOTALES"),total);b.append(make("small","","TRADERS CLASIFICADOS"),count);stats.append(a,b);
 const rows=make("div","tlRows");const own=make("p"),status=make("p");status.setAttribute("role","status");
 const foot=make("div","tlFoot");foot.append(make("small","","Operaciones cerradas · no mide rentabilidad ni calidad del trading."),status);
 root.append(header,tabs,stats,rows,own,foot);
 const p={root,mode,tabs,rows,total,count,own,status,period:"week",reload};panels.push(p);
 for(const [key,label] of periods){const btn=make("button","",label);btn.type="button";btn.dataset.tlPeriod=key;btn.setAttribute("aria-pressed",String(key===p.period));btn.addEventListener("click",()=>{p.period=key;render(p);if(!data)void read(true);});tabs.append(btn);}
 reload.addEventListener("click",()=>void read(true));
 return p;
}
function render(p){
 for(const b of p.tabs.children)b.setAttribute("aria-pressed",String(b.dataset.tlPeriod===p.period));
 const view=data?.periods?.[p.period];p.rows.replaceChildren();p.total.textContent=view?lots(view.total):"—";p.count.textContent=view?String(view.participants):"—";p.own.textContent="";
 if(!view){p.rows.append(make("p","","Sin datos verificados todavía."));return;}
 const rows=Array.isArray(view.rows)?view.rows:[];
 for(const [i,r] of rows.entries()){const row=make("div","tlRow");if(i<3)row.dataset.medal=String(i+1);const medal=make("span","",i<3?["🥇","🥈","🥉"][i]:String(r.rank));const detail=make("div");detail.append(make("strong","tlName",String(r.name||"Trader OLON")),make("small","",(r.self?"Tu cuenta · ":"")+"Puesto #"+r.rank));const val=make("strong","tlValue",lots(r.lots)+" lotes");row.append(medal,detail,val);p.rows.append(row);}
 if(!rows.length)p.rows.append(make("p","","Sin lotes cerrados en este período."));
 if(p.mode==="student"&&view.my_lots!==null&&view.my_lots!==undefined)p.own.textContent="Tu lotaje: "+lots(view.my_lots)+" · "+(view.my_rank?"Puesto #"+view.my_rank:"Sin clasificación");
 p.status.textContent="Virginia · "+new Date(data.as_of).toLocaleString("es-PR",{timeZone:"America/Puerto_Rico",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"});
}
function sync(){
 const u=user(),key=u?u.id+":"+u.role:null;
 if(key!==owner){owner=key;epoch++;data=null;flight=null;lastRead=0;for(const p of panels){p.status.textContent="";render(p);}}
 const ok=eligible();
 for(const p of panels)p.root.hidden=!ok||(p.mode==="admin")!==isAdmin(u);
 return ok;
}
async function read(force=false){
 if(!sync()||!panels.some(shown)||flight||(!force&&Date.now()-lastRead<30000))return;
 if(!window.olfxVirginiaMt5?.readTopLots){for(const p of panels)if(shown(p))p.status.textContent="Conexión Virginia no disponible";return;}
 const e=epoch,requestOwner=owner;lastRead=Date.now();const request=window.olfxVirginiaMt5.readTopLots();flight=request;
 for(const p of panels)if(shown(p)){p.reload.disabled=true;p.status.textContent="Consultando Virginia…";}
 try{const result=await request;if(e!==epoch||requestOwner!==owner||!eligible())return;
 if(result.admin!==isAdmin(user())||!periods.every(([k])=>Array.isArray(result.periods?.[k]?.rows)))throw Error("Respuesta no válida");
 data=result;for(const p of panels)if(shown(p))render(p);
 }catch(err){if(e===epoch&&requestOwner===owner){for(const p of panels)if(shown(p))p.status.textContent=data?"No se actualizó · última lectura conservada":"No disponible · verifica tu sesión Virginia";}}
 finally{if(flight===request){flight=null;for(const p of panels)p.reload.disabled=false;}}
}
const ranking=$("olonLeaderboard"),admin=$("olonRankingAdmin");
const student=ranking?create("student"):null;if(student)ranking.after(student.root);
if(admin)admin.append(create("admin").root);
function reconcile(){if(student&&ranking&&student.root.previousElementSibling!==ranking)ranking.after(student.root);sync();void read();}
const watch=new MutationObserver(reconcile);watch.observe(portal,{attributes:true,attributeFilter:["class","inert"]});
document.addEventListener("visibilitychange",reconcile);
window.addEventListener("olon:mt5-updated",()=>void read());
if(typeof IntersectionObserver==="function"){const io=new IntersectionObserver(entries=>{if(entries.some(x=>x.isIntersecting))reconcile();});for(const p of panels)io.observe(p.root);}
setInterval(reconcile,15000);reconcile();
})();
