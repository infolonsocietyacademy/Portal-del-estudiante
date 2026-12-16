/* OLFX Live Console: administrator's current browser only.
   Bounded, local, passive telemetry; no request/response bodies, URLs or tokens.
   Never forwards student activity or changes authentication. */
(()=>{
 "use strict";
 const host=document.getElementById("olfxLiveConsoleMount"),portal=document.getElementById("portal");
 if(!host||!portal)return;
 const eventsPanel=document.getElementById("nxEvents"),adminPanel=document.getElementById("olfxCommandCenterBlock");
 const LIMIT=120, prefix="olfx_admin_local_trace_v1:";
 const labels={"navigation":"Navegación","screen-change":"Vista activa","scroll":"Scroll","resize":"Viewport","visibility":"Visibilidad","pagehide":"Salida de página","pageshow":"Página visible","auth":"Autenticación","javascript-error":"Error JavaScript","promise-error":"Error asíncrono","online":"Conexión","offline":"Sin conexión","license-check":"Licencia","monitor-start":"Monitor iniciado"};
 const allowed=new Set(Object.keys(labels));
 const validRow=e=>e&&allowed.has(e.event)&&typeof e.t==="string"&&typeof e.info==="string"&&["info","ok","warn","error"].includes(e.level);
 let owner=null,rows=[],paused=false,lastScroll=0,lastScreen="",lastSize="",scheduled=false,filter="all";
 const time=()=>new Intl.DateTimeFormat("es-PR",{timeZone:"America/Puerto_Rico",hour:"2-digit",minute:"2-digit",second:"2-digit",hour12:false}).format(new Date());
 const safeType=value=>["navigate","reload","back_forward","prerender"].includes(value)?value:"unknown";
 function adminId(){
  try{const user=typeof currentUser==="undefined"?null:currentUser;
   return user?.id&&String(user.role||"").toLowerCase()==="admin"&&portal.classList.contains("admin-mode")&&!portal.classList.contains("hidden")?String(user.id):null;
  }catch{return null;}
 }
 function key(){return owner?prefix+owner:null;}
 function save(){try{if(key())sessionStorage.setItem(key(),JSON.stringify(rows));}catch{}}
 function read(){try{const data=JSON.parse(sessionStorage.getItem(key())||"[]");return Array.isArray(data)?data.filter(validRow).slice(-LIMIT):[];}catch{return [];}}
 function active(){return !!owner&&adminId()===owner&&!paused;}
 function visible(){return !!owner&&eventsPanel&&!eventsPanel.hidden&&!adminPanel?.hidden&&host.getClientRects().length>0;}
 const root=host.attachShadow({mode:"open"});
 root.innerHTML=`<style>
 :host{display:block;min-width:0;color:#d9e7ef;font:11px/1.5 Inter,system-ui,sans-serif} [hidden]{display:none!important}
 .box{border:1px solid #283c49;background:#050a10;border-radius:10px;padding:12px;margin:10px 0 15px;min-width:0;box-sizing:border-box}
 .head,.tools,.stats{display:flex;flex-wrap:wrap;gap:7px;align-items:center}
 .head{justify-content:space-between;margin-bottom:9px}.head strong{font-size:15px;color:#eef7fd}.eyebrow{color:#7daabc;font-size:9px;letter-spacing:1.2px}
 .badge{border:1px solid #24513e;color:#72e0a9;background:#0d2119;padding:4px 8px;border-radius:99px;font-weight:700;font-size:10px}
 .badge[data-paused=true]{color:#f1cc82;background:#251d0d;border-color:#67532d}
 .stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin:10px 0}.metric{border:1px solid #263642;padding:8px;background:#0b121b;border-radius:6px;min-width:0}
 .metric b{display:block;font:650 20px/1.2 ui-monospace,monospace;color:#cce6f3}.metric span{color:#879ba9;font-size:10px}
 button,select{min-height:36px;max-width:100%;padding:6px 9px;border:1px solid #30495a;border-radius:6px;background:#101c27;color:#cbe3f2;font:600 11px system-ui;cursor:pointer;box-sizing:border-box}
 button:focus-visible,select:focus-visible{outline:2px solid #6acaff;outline-offset:2px}
 .tools{margin:10px 0}.tools select{flex:1;min-width:100px}
 .console{max-height:340px;min-height:128px;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;background:#020609;border:1px solid #223542;border-radius:6px}
 .row{display:grid;grid-template-columns:60px minmax(85px,115px) minmax(0,1fr);gap:6px;padding:7px 8px;border-bottom:1px solid #14232c;font:10px/1.4 ui-monospace,monospace;overflow-wrap:anywhere}
 .row time{color:#91a4b5}.row b{color:#84c6e8}.row[data-level=ok] b{color:#75e1ab}.row[data-level=warn] b{color:#f0c879}.row[data-level=error] b{color:#ff8797}
 .row span{color:#b7c8d6}.empty{padding:14px;color:#889eae}.note{font-size:10px;color:#8ca3b5;margin:8px 0 0}
 @media(max-width:380px){.row{grid-template-columns:52px 77px minmax(0,1fr);gap:4px;padding:6px}.box{padding:9px}}
 </style><section class="box" aria-label="OLFX Live Console"><div class="head"><div><div class="eyebrow">OLFX / BROWSER DIAGNOSTICS</div><strong>Live Console</strong></div><span class="badge" id="state">● LIVE LOCAL</span></div><div class="stats"><div class="metric"><b id="total">0</b><span>Eventos</span></div><div class="metric"><b id="reloads">0</b><span>Recargas</span></div><div class="metric"><b id="errors">0</b><span>Errores</span></div></div><div class="tools"><select id="filter" aria-label="Filtrar eventos"><option value="all">Todos</option><option value="navigation">Navegación y recargas</option><option value="scroll">Scroll y pantalla</option><option value="error">Errores y alertas</option><option value="auth">Autenticación</option></select><button id="pause" type="button">Pausar</button><button id="copy" type="button">Copiar</button><button id="clear" type="button">Limpiar</button></div><div class="console" id="log" role="region" aria-label="Eventos recientes" tabindex="0"></div><p class="note" id="note" role="status">Solo este navegador · últimos 120 eventos · sin contraseñas, tokens ni datos de estudiantes · sin tráfico al servidor.</p></section>`;
 const $=id=>root.getElementById(id);
 function match(e){return filter==="all"||filter==="error"&&["warn","error"].includes(e.level)||filter==="navigation"&&["navigation","pagehide","pageshow","screen-change"].includes(e.event)||filter==="scroll"&&["scroll","resize","screen-change"].includes(e.event)||filter==="auth"&&e.event==="auth";}
 function paint(){
  scheduled=false;if(!visible())return;
  $("state").textContent=paused?"● EN PAUSA":"● LIVE LOCAL";$("state").dataset.paused=String(paused);
  $("pause").textContent=paused?"Reanudar":"Pausar";
  $("total").textContent=String(rows.length);$("reloads").textContent=String(rows.filter(e=>e.event==="navigation"&&e.info==="reload").length);
  $("errors").textContent=String(rows.filter(e=>e.level==="error").length);
  const frag=document.createDocumentFragment(),filtered=rows.filter(match).slice().reverse();
  for(const e of filtered){const row=document.createElement("div");row.className="row";row.dataset.level=e.level;
   const t=document.createElement("time"),b=document.createElement("b"),span=document.createElement("span");t.textContent=e.t;b.textContent=e.event;span.textContent=e.info;row.append(t,b,span);frag.append(row);}
  if(!filtered.length){const empty=document.createElement("div");empty.className="empty";empty.textContent="Sin eventos para este filtro.";frag.append(empty);}
  $("log").replaceChildren(frag);
 }
 function schedule(){if(!scheduled&&visible()){scheduled=true;requestAnimationFrame(paint);}}
 function record(event,info="",level="info"){if(!active()||!allowed.has(event))return;rows.push({t:time(),event,info:String(info).slice(0,80),level});rows=rows.slice(-LIMIT);save();schedule();}
 function screen(){const page=document.querySelector("#portal .page:not(.hidden)")?.id||"-";return /^[a-zA-Z0-9_-]{1,64}$/.test(page)?page:"-";}
 function syncScreen(){if(!active())return;const next=screen();if(next!==lastScreen){lastScreen=next;record("screen-change",next);}}
 function syncOwner(){
  const next=adminId();if(next===owner)return;
  owner=next;rows=[];paused=false;lastScreen="";lastScroll=0;lastSize="";
  host.hidden=!owner;
  if(!owner){$("log").replaceChildren();return;}
  rows=read();
  record("navigation",safeType(performance.getEntriesByType?.("navigation")?.[0]?.type),performance.getEntriesByType?.("navigation")?.[0]?.type==="reload"?"warn":"info");
  record("monitor-start","Administrador · captura local","ok");syncScreen();schedule();
 }
 $("filter").addEventListener("change",()=>{filter=$("filter").value;paint();});
 $("pause").addEventListener("click",()=>{if(!owner)return;paused=!paused;if(!paused)record("monitor-start","Captura reanudada","ok");paint();});
 $("clear").addEventListener("click",()=>{if(!owner)return;rows=[];save();paint();});
 $("copy").addEventListener("click",async()=>{if(!owner)return;const report="OLFX LIVE CONSOLE — DIAGNÓSTICO LOCAL\n"+rows.map((e,i)=>String(i+1).padStart(2,"0")+" "+JSON.stringify(e)).join("\n");try{await navigator.clipboard.writeText(report);$("note").textContent="Registro copiado. Solo eventos locales.";}catch{$("note").textContent="El navegador no permitió copiar el registro."; }});
 // Capture only passive signals. Never cancel, block or alter scroll/touch events.
 window.addEventListener("scroll",()=>{if(!active())return;const now=Date.now();if(now-lastScroll<1000)return;lastScroll=now;record("scroll","Desplazamiento vertical");},{passive:true});
 window.addEventListener("resize",()=>{if(!active())return;const next=window.innerWidth+"×"+window.innerHeight;if(next===lastSize)return;const before=lastSize;lastSize=next;record("resize",next+(before&&before.split("×")[0]===next.split("×")[0]?" · solo altura":""));},{passive:true});
 window.addEventListener("pagehide",e=>record("pagehide",e.persisted?"bfcache":"leave"));
 window.addEventListener("pageshow",e=>{syncOwner();record("pageshow",e.persisted?"bfcache":"normal");});
 document.addEventListener("visibilitychange",()=>record("visibility",document.visibilityState));
 window.addEventListener("online",()=>record("online","Navegador en línea","ok"));
 window.addEventListener("offline",()=>record("offline","Navegador sin conexión","warn"));
 window.addEventListener("error",e=>{if(e instanceof ErrorEvent)record("javascript-error","Excepción detectada","error");});
 window.addEventListener("unhandledrejection",()=>record("promise-error","Promesa rechazada","error"));
 try{if(typeof supabaseClient!=="undefined")supabaseClient.auth.onAuthStateChange((event,session)=>{const types=["INITIAL_SESSION","SIGNED_IN","SIGNED_OUT","TOKEN_REFRESHED","USER_UPDATED","PASSWORD_RECOVERY","MFA_CHALLENGE_VERIFIED"];if(types.includes(event))record("auth",event+" · sesión "+(session?"sí":"no"),event==="SIGNED_OUT"?"warn":"info");});}catch{}
 const observer=new MutationObserver(()=>{syncOwner();syncScreen();});
 observer.observe(portal,{attributes:true,attributeFilter:["class","hidden"]});
 for(const page of portal.querySelectorAll(".page"))observer.observe(page,{attributes:true,attributeFilter:["class","hidden"]});
 if(eventsPanel)new MutationObserver(schedule).observe(eventsPanel,{attributes:true,attributeFilter:["hidden","class","style"]});
 if(adminPanel)new MutationObserver(schedule).observe(adminPanel,{attributes:true,attributeFilter:["hidden","class","style"]});
 syncOwner();
})();