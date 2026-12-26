/* OLFX Live Console: administrator's current browser only.
   Bounded, local, passive telemetry; no request/response bodies, URLs or tokens.
   Never forwards student activity or changes authentication. */
(()=>{
 "use strict";
 const host=document.getElementById("olfxLiveConsoleMount"),portal=document.getElementById("portal");
 if(!host||!portal||host.shadowRoot)return;
 const shortcut=document.getElementById("olfxLiveConsoleShortcut");
 const LIMIT=240, prefix="olfx_admin_local_trace_v1:";
 const labels={"navigation":"Navegación","screen-change":"Vista activa","scroll":"Scroll","resize":"Viewport","visibility":"Visibilidad","pagehide":"Salida de página","pageshow":"Página visible","auth":"Autenticación","javascript-error":"Error JavaScript","promise-error":"Error asíncrono","online":"Conexión","offline":"Sin conexión","license-check":"Licencia","monitor-start":"Monitor iniciado","api":"API Virginia","agent":"OLFX Core"};
 const allowed=new Set(Object.keys(labels));
 const validRow=e=>e&&allowed.has(e.event)&&typeof e.t==="string"&&typeof e.info==="string"&&["info","ok","warn","error"].includes(e.level);
 let owner=null,rows=[],paused=false,lastScroll=0,lastScreen="",lastSize="",scheduled=false,filter="all",follow=true,opened=false,expanded=false,returnFocus=null;
 const agentStates=new Map(),apiSamples=new Map();
 let metricExpiry=null,saveTimer=null,resizeTimer=null,paintedRows=[],paintedFilter=null;
 let scrollCount=0,scrollTimer=null,scrollStarted=0;
 const clock=new Intl.DateTimeFormat("es-PR",{timeZone:"America/Puerto_Rico",hour:"2-digit",minute:"2-digit",second:"2-digit",hour12:false});
 const time=()=>clock.format(new Date());
 const safeType=value=>["navigate","reload","back_forward","prerender"].includes(value)?value:"unknown";
 function adminId(){
  try{const user=typeof currentUser==="undefined"?null:currentUser;
   return user?.id&&String(user.role||"").toLowerCase()==="admin"&&portal.classList.contains("admin-mode")&&!portal.classList.contains("hidden")?String(user.id):null;
  }catch{return null;}
 }
 function key(){return owner?prefix+owner:null;}
 function save(){clearTimeout(saveTimer);saveTimer=null;try{if(key())sessionStorage.setItem(key(),JSON.stringify(rows));}catch{}}
 function queueSave(){if(saveTimer===null)saveTimer=setTimeout(save,1500);}
 function read(){try{const data=JSON.parse(sessionStorage.getItem(key())||"[]");return Array.isArray(data)?data.filter(validRow).slice(-LIMIT):[];}catch{return [];}}
 function active(){return canOpen()&&!paused;}
 function canOpen(){return !!owner&&adminId()===owner&&!portal.inert&&!portal.classList.contains("olfxPinLocked");}
 function visible(){return opened&&canOpen()&&!host.hidden;}
 const root=host.attachShadow({mode:"open"});
 root.innerHTML=`<style>
 :host{display:block;position:fixed;right:max(12px,env(safe-area-inset-right));bottom:calc(86px + env(safe-area-inset-bottom,0px));z-index:1100;max-width:calc(100vw - 24px);min-width:0;color:#d9e7ef;font:11px/1.5 Inter,system-ui,sans-serif;pointer-events:none}
 :host([hidden]),[hidden]{display:none!important}
 :host([data-open=true]){left:max(12px,env(safe-area-inset-left));right:max(12px,env(safe-area-inset-right));bottom:calc(12px + env(safe-area-inset-bottom,0px));max-width:min(920px,calc(100vw - 24px));margin-left:auto}
 :host([data-full=true]){top:calc(10px + env(safe-area-inset-top,0px));max-width:none}
 .launch{display:flex;align-items:center;gap:7px;min-height:42px!important;pointer-events:auto;border:1px solid #426878!important;border-radius:999px!important;background:#07141e!important;color:#d2eefb!important;box-shadow:0 6px 22px #0009;font:700 11px ui-monospace,monospace!important}
 .launch .prompt{font-size:16px;color:#70e1b1}.launch .dot{width:6px;height:6px;border-radius:50%;background:#65dca6}.launch .count{padding:2px 5px;border-radius:8px;background:#162933;color:#bcd4e1}.launch[data-errors=true] .count{background:#402027;color:#ff9fa9}
 .headActions{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.headActions button{min-width:36px}
 .box{pointer-events:auto}
 :host([data-full=true]) .box{height:100%;max-height:none}
 @media(max-width:600px){:host([data-open=true]){left:max(6px,env(safe-area-inset-left));right:max(6px,env(safe-area-inset-right));max-width:none;bottom:calc(6px + env(safe-area-inset-bottom,0px))}.headActions{gap:4px}.launch .launchText{display:none}.launch{min-width:54px;justify-content:center}}
 .box{display:flex;flex-direction:column;max-height:min(68dvh,650px);border:1px solid #365361;background:#050a10;border-radius:12px;padding:12px;margin:0;min-width:0;box-sizing:border-box;overflow:auto;box-shadow:0 16px 55px #000c}
 .head,.tools,.stats{display:flex;flex-wrap:wrap;gap:7px;align-items:center}
 .head{justify-content:space-between;margin-bottom:9px}.head strong{font-size:15px;color:#eef7fd}.eyebrow{color:#7daabc;font-size:9px;letter-spacing:1.2px}
 .badge{border:1px solid #24513e;color:#72e0a9;background:#0d2119;padding:4px 8px;border-radius:99px;font-weight:700;font-size:10px}
 .badge[data-paused=true]{color:#f1cc82;background:#251d0d;border-color:#67532d}
 .stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin:10px 0}.metric{border:1px solid #263642;padding:8px;background:#0b121b;border-radius:6px;min-width:0}
 .latency .metric small{display:block;color:#7894a6;font-size:9px;overflow-wrap:anywhere}.latency .metric[data-level=warn] b{color:#f0c879}.latency .metric[data-level=error] b{color:#ff8797}.latency .metric[data-level=ok] b{color:#75e1ab}
 .metric b{display:block;font:650 20px/1.2 ui-monospace,monospace;color:#cce6f3}.metric span{color:#879ba9;font-size:10px}
 button,select{min-height:36px;max-width:100%;padding:6px 9px;border:1px solid #30495a;border-radius:6px;background:#101c27;color:#cbe3f2;font:600 11px system-ui;cursor:pointer;box-sizing:border-box}
 button:focus-visible,select:focus-visible{outline:2px solid #6acaff;outline-offset:2px}
 .tools{margin:10px 0}.tools select{flex:1;min-width:100px}
 .console{flex:1 1 auto;min-height:90px;height:clamp(110px,32dvh,380px);overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;background:#000;border:1px solid #24343d;border-radius:0 0 7px 7px;padding:9px 10px;box-sizing:border-box;font:11px/1.65 ui-monospace,SFMono-Regular,Consolas,monospace}
 .terminalbar{display:flex;align-items:center;gap:8px;background:#111921;border:1px solid #24343d;border-bottom:0;padding:7px 9px;border-radius:7px 7px 0 0;font:10px ui-monospace,monospace;color:#a6bac8}
 .lights{display:inline-flex;gap:4px}.lights i{width:7px;height:7px;border-radius:50%;background:#e96969}.lights i:nth-child(2){background:#d9b35f}.lights i:nth-child(3){background:#59cf94}.terminalbar>span:last-child{margin-left:auto;color:#72c8ae}
 .row{display:block;padding:0;margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;color:#c4d0d9}
 .row time{color:#738697}.row b{color:#70bce8;font-weight:600}.row[data-level=ok] b{color:#75e1ab}.row[data-level=warn] b{color:#f0c879}.row[data-level=error] b{color:#ff8797}.row[data-level=error] span{color:#ffb5be}
 .empty{padding:6px 0;color:#889eae}.note{font-size:10px;color:#8ca3b5;margin:8px 0 0}
 .follow{display:inline-flex;gap:5px;align-items:center;color:#a9c3d3;font-size:10px}.follow input{accent-color:#70cda4}
 @media(max-width:380px){.console{font-size:10px;padding:7px}.box{padding:9px}}
 </style><button type="button" id="launcher" class="launch" aria-label="Abrir Live Console" aria-expanded="false" aria-controls="panel"><span class="dot" aria-hidden="true"></span><span class="prompt">&gt;_</span><span class="launchText">LIVE CONSOLE</span><span class="count" id="globalErrors">0</span></button><section id="panel" class="box" role="region" aria-label="OLFX Live Console" hidden><div class="head"><div><div class="eyebrow">OLFX / DEVELOPER MODE</div><strong>Live Console V3.5</strong></div><div class="headActions"><span class="badge" id="state">● LIVE LOCAL</span><button type="button" id="expand" aria-label="Expandir consola" aria-pressed="false">⛶</button><button type="button" id="close" aria-label="Cerrar consola">✕</button></div></div><div class="stats"><div class="metric"><b id="total">0</b><span>Eventos</span></div><div class="metric"><b id="reloads">0</b><span>Recargas</span></div><div class="metric"><b id="errors">0</b><span>Errores</span></div></div><div class="stats latency"><div class="metric"><b id="heartbeatValue">—</b><span>RTT HTTP · Heartbeat</span><small id="heartbeatStatus">Sin muestra</small></div><div class="metric"><b id="apiValue">—</b><span>API Virginia · RPC</span><small id="apiStatus">Sin muestra</small></div><div class="metric"><b id="ttfbValue">—</b><span>TTFB API · navegador</span><small id="ttfbStatus">Sin muestra</small></div></div><div class="tools"><select id="filter" aria-label="Filtrar eventos"><option value="all">Todos</option><option value="navigation">Navegación y recargas</option><option value="scroll">Scroll y pantalla</option><option value="error">Errores y alertas</option><option value="auth">Autenticación</option><option value="api">API Virginia</option><option value="agent">Agentes OLFX</option></select><button id="pause" type="button">Pausar</button><button id="copy" type="button">Copiar</button><button id="clear" type="button">Limpiar</button><label class="follow"><input id="follow" type="checkbox" checked>Auto-scroll</label></div><div class="terminalbar"><span class="lights" aria-hidden="true"><i></i><i></i><i></i></span><span>olfx://developer/live</span><span>READ ONLY</span></div><div class="console" id="log" role="region" aria-label="Eventos recientes" tabindex="0"></div><p class="note" id="note" role="status">F8 / &gt;_ · Solo este navegador · últimos 240 eventos · sin datos de estudiantes ni solicitudes extra.</p></section>`;
 const $=id=>root.getElementById(id);
 function match(e){return filter==="all"||filter==="error"&&["warn","error"].includes(e.level)||filter==="navigation"&&["navigation","pagehide","pageshow","screen-change"].includes(e.event)||filter==="scroll"&&["scroll","resize","screen-change"].includes(e.event)||filter==="auth"&&e.event==="auth"||filter==="api"&&e.event==="api"||filter==="agent"&&e.event==="agent";}
 const category=e=>({navigation:"SYSTEM","screen-change":"UI",scroll:"SCROLL",resize:"VIEWPORT",visibility:"SYSTEM",pagehide:"SYSTEM",pageshow:"SYSTEM",auth:"AUTH","javascript-error":"JS","promise-error":"JS",online:"NETWORK",offline:"NETWORK","license-check":"LICENSE","monitor-start":"SYSTEM",api:"VIRGINIA",agent:"CORE"}[e.event]||"SYSTEM");
 const severity=e=>({ok:"SUCCESS",warn:"WARN",error:"ERROR",info:"INFO"}[e.level]||"INFO");
 const message=e=>e.event==="navigation"?(e.info==="reload"?"PAGE_RELOAD — recarga del documento":e.info==="navigate"?"PAGE_NAVIGATE — navegación inicial":"PAGE_NAVIGATION · "+e.info):e.event.toUpperCase().replace(/-/g,"_")+" · "+e.info;
 const line=e=>"["+e.t+"] ["+category(e)+"] ["+severity(e)+"] "+message(e);
 function renderLatency(){
  const now=Date.now(),hb=apiSamples.get("HEARTBEAT"),api=apiSamples.get("DELTA_SNAPSHOT");
  function tile(name,sample,field,ttl){
   const value=$(name+"Value"),status=$(name+"Status"),fresh=sample&&now-sample.at<=ttl;
   // A failed connection attempt's elapsed time is NOT HTTP RTT or TTFB.
   const measured=fresh&&Number.isInteger(sample.status)&&Number.isFinite(sample[field]);
   value.textContent=measured?sample[field]+" ms":"—";
   const label=!sample?"Sin muestra":!fresh?"Muestra vencida":sample.outcome==="NO_RESPONSE_RETRY"?"Sin respuesta · reintentando":sample.outcome!=="VERIFIED"?sample.outcome:!measured?"No disponible":"HTTP "+sample.status+(sample.attempt===2?" · recuperado":"");
   status.textContent=label+(fresh?" · "+sample.t:"");
   value.parentElement.dataset.level=!fresh?"info":sample.outcome==="NO_RESPONSE_RETRY"?"warn":sample.outcome!=="VERIFIED"?"error":!measured?"info":sample[field]>=200?"warn":"ok";
  }
  tile("heartbeat",hb,"ms",40000);tile("api",api,"ms",90000);tile("ttfb",api,"ttfb",90000);
  clearTimeout(metricExpiry);metricExpiry=null;
  const due=[hb&&hb.at+40001,api&&api.at+90001].filter(t=>Number.isFinite(t)&&t>now);
  if(due.length&&visible())metricExpiry=setTimeout(()=>{if(visible())renderLatency();},Math.min(...due)-now);
 }
 function paint(){
  scheduled=false;if(!canOpen())return;
  const errorCount=rows.filter(e=>e.level==="error").length;
  $("globalErrors").textContent=String(errorCount);$("launcher").dataset.errors=String(errorCount>0);
  $("launcher").setAttribute("aria-label","Abrir Live Console · "+errorCount+" errores");
  if(!visible())return;
  renderLatency();
  $("state").textContent=paused?"● EN PAUSA":"● LIVE LOCAL";$("state").dataset.paused=String(paused);
  $("pause").textContent=paused?"Reanudar":"Pausar";
  $("total").textContent=String(rows.length);$("reloads").textContent=String(rows.filter(e=>e.event==="navigation"&&e.info==="reload").length);
  $("errors").textContent=String(rows.filter(e=>e.level==="error").length);
  const log=$("log"),filtered=rows.filter(match);
  if(paintedFilter===filter&&filtered.length===paintedRows.length&&filtered.every((e,i)=>e===paintedRows[i]))return;
  const previousTop=log.scrollTop,frag=document.createDocumentFragment();
  // Reuse retained nodes on append and on bounded history rollover.
  let overlap=0,drop=paintedRows.length;
  if(paintedFilter===filter&&paintedRows.length&&filtered.length&&log.firstElementChild?.classList.contains("row")){
   const offset=paintedRows.indexOf(filtered[0]);
   if(offset>=0){const n=Math.min(paintedRows.length-offset,filtered.length);
    if(n&&filtered.slice(0,n).every((e,i)=>e===paintedRows[offset+i])&&offset+n===paintedRows.length){overlap=n;drop=offset;}
   }
  }
  for(let i=0;i<drop&&log.firstChild;i++)log.firstChild.remove();
  if(!overlap)log.replaceChildren();
  for(const e of filtered.slice(overlap)){const row=document.createElement("div");row.className="row";row.dataset.level=e.level;
   const t=document.createElement("time"),b=document.createElement("b"),span=document.createElement("span");t.textContent="["+e.t+"] ";b.textContent="["+category(e)+"] ["+severity(e)+"] ";span.textContent=message(e);row.append(t,b,span);frag.append(row);}
  if(!filtered.length){const empty=document.createElement("div");empty.className="empty";empty.textContent="Sin eventos para este filtro.";frag.append(empty);}
  log.append(frag);paintedRows=filtered;paintedFilter=filter;log.scrollTop=follow?log.scrollHeight:previousTop;
 }
 function schedule(){if(!scheduled&&canOpen()){scheduled=true;requestAnimationFrame(paint);}}
 function record(event,info="",level="info"){if(!active()||!allowed.has(event))return;rows.push({t:time(),event,info:String(info).slice(0,120),level});if(rows.length>LIMIT)rows.splice(0,rows.length-LIMIT);queueSave();schedule();}
 function screen(){const page=document.querySelector("#portal .page:not(.hidden)")?.id||"-";return /^[a-zA-Z0-9_-]{1,64}$/.test(page)?page:"-";}
 function syncScreen(){if(!active())return;const next=screen();if(next!==lastScreen){lastScreen=next;record("screen-change",next);}}
 function setOpen(next,restore=true){
  if(next&&!canOpen())return;
  if(next&&!opened)returnFocus=document.activeElement;
  opened=!!next;host.dataset.open=String(opened);
  if(!opened){expanded=false;host.dataset.full="false";clearTimeout(metricExpiry);metricExpiry=null;}
  $("panel").hidden=!opened;$("launcher").hidden=opened;
  $("launcher").setAttribute("aria-expanded",String(opened));
  $("expand").setAttribute("aria-pressed",String(expanded));$("expand").setAttribute("aria-label",expanded?"Reducir consola":"Expandir consola");
  if(opened){paint();$("close").focus({preventScroll:true});}
  else if(restore&&canOpen()){const target=returnFocus?.isConnected&&returnFocus!==host?returnFocus:$("launcher");target?.focus?.({preventScroll:true});}
  if(!opened)returnFocus=null;
 }
 function syncAccess(){
  const access=canOpen(),changed=host.hidden===access;
  if(!access&&opened)setOpen(false,false);
  host.hidden=!access;
  if(shortcut)shortcut.hidden=!access;
  if(access&&changed)schedule();
 }
 function syncOwner(){
  const next=adminId();if(next===owner){syncAccess();return;}
  if(saveTimer!==null)save();clearTimeout(resizeTimer);resizeTimer=null;clearTimeout(scrollTimer);scrollTimer=null;scrollCount=0;scrollStarted=0;paintedRows=[];paintedFilter=null;$("log").replaceChildren();
  owner=next;rows=[];paused=false;lastScreen="";lastScroll=0;lastSize="";agentStates.clear();apiSamples.clear();clearTimeout(metricExpiry);metricExpiry=null;
  setOpen(false,false);syncAccess();
  if(!owner){$("log").replaceChildren();$("globalErrors").textContent="0";return;}
  rows=read();
  record("navigation",safeType(performance.getEntriesByType?.("navigation")?.[0]?.type),performance.getEntriesByType?.("navigation")?.[0]?.type==="reload"?"warn":"info");
  record("monitor-start","Administrador · captura local","ok");syncScreen();schedule();
 }
 $("launcher").addEventListener("click",()=>setOpen(true));
 $("close").addEventListener("click",()=>setOpen(false));
 $("expand").addEventListener("click",()=>{
  if(!visible())return;expanded=!expanded;host.dataset.full=String(expanded);
  $("expand").setAttribute("aria-pressed",String(expanded));$("expand").setAttribute("aria-label",expanded?"Reducir consola":"Expandir consola");paint();
 });
 shortcut?.addEventListener("click",()=>setOpen(true));
 document.addEventListener("keydown",e=>{
  if(!canOpen()||e.repeat||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||document.querySelector("dialog[open]"))return;
  if(e.key==="F8"&&!e.composedPath().some(n=>n?.matches?.("input,textarea,select,[contenteditable=true]"))){e.preventDefault();setOpen(!opened);}
  else if(e.key==="Escape"&&opened&&e.composedPath().includes(host)){e.preventDefault();setOpen(false);}
 });
 $("filter").addEventListener("change",()=>{filter=$("filter").value;paint();});
 $("follow").addEventListener("change",()=>{follow=$("follow").checked;if(follow)$("log").scrollTop=$("log").scrollHeight;});
 $("pause").addEventListener("click",()=>{if(!owner)return;paused=!paused;if(!paused)record("monitor-start","Captura reanudada","ok");paint();});
 $("clear").addEventListener("click",()=>{if(!owner)return;rows=[];save();paint();});
 $("copy").addEventListener("click",async()=>{if(!owner)return;const report="OLFX LIVE CONSOLE — DIAGNÓSTICO LOCAL\n"+rows.map(line).join("\n");try{await navigator.clipboard.writeText(report);$("note").textContent="Registro copiado. Solo eventos locales.";}catch{$("note").textContent="El navegador no permitió copiar el registro."; }});
 // Direct telemetry from the actual authenticated request handlers. No extra requests.
 window.addEventListener("olfx:api-diagnostics",event=>{
  if(!active())return;
  const d=event.detail;
  if(!d||!["HEARTBEAT","DELTA_SNAPSHOT"].includes(d.service)||!["VERIFIED","HTTP_ERROR","RESPONSE_ERROR","NO_RESPONSE","NO_RESPONSE_RETRY","TIMEOUT"].includes(d.outcome))return;
  const number=n=>typeof n==="number"&&Number.isFinite(n)&&n>=0?Math.round(n):null;
  const status=Number.isInteger(d.status)&&d.status>=100&&d.status<=599?d.status:null,ms=number(d.ms),ttfb=number(d.ttfb);
  const attempt=d.attempt===2?2:1;
  const sample={status,ms,ttfb,outcome:d.outcome,attempt,at:Date.now(),t:time()};
  apiSamples.set(d.service,sample);
  const level=d.outcome==="NO_RESPONSE_RETRY"?"warn":d.outcome!=="VERIFIED"?"error":ms!==null&&ms>=200?"warn":"ok";
  const elapsed=ms===null?"sin tiempo":(status?(d.service==="HEARTBEAT"?"RTT HTTP ":"RPC "):"transcurrido ")+ms+" ms";
  const result=d.outcome==="NO_RESPONSE_RETRY"?"REINTENTO 1/2":d.outcome+(attempt===2?" · intento 2":"");
  record("api",d.service+" · "+(status?"HTTP "+status:"HTTP sin respuesta")+" · "+elapsed+" · "+result,level);
 });
 const modules=new Set(["mt5","data_engine","operations","latency_intelligence","optimization_intelligence","security_intelligence","self_healing","database_intelligence"]);
 window.addEventListener("olfx:core-diagnostics",event=>{
  if(!active()||!Array.isArray(event.detail))return;
  for(const row of event.detail){
   if(!modules.has(row?.key)||!["ok","warn","error","unknown"].includes(row.state))continue;
   if(agentStates.get(row.key)===row.state)continue;
   agentStates.set(row.key,row.state);
   record("agent",row.key.toUpperCase()+" · "+({ok:"CONFIRMED",warn:"STALE",error:"FAULT",unknown:"UNVERIFIED"}[row.state]),row.state==="unknown"?"info":row.state);
  }
 });
 // Capture only passive signals. Never cancel, block or alter scroll/touch events.
 function flushScroll(){clearTimeout(scrollTimer);scrollTimer=null;const count=scrollCount;scrollCount=0;scrollStarted=0;if(count&&active())record("scroll","Desplazamiento vertical · "+count+" muestras agrupadas");}
 window.addEventListener("scroll",()=>{if(!active())return;const now=Date.now();if(now-lastScroll<500)return;lastScroll=now;if(!scrollCount)scrollStarted=now;scrollCount++;clearTimeout(scrollTimer);if(now-scrollStarted>=10000)flushScroll();else scrollTimer=setTimeout(flushScroll,900);},{passive:true});
 window.addEventListener("resize",()=>{if(!active())return;clearTimeout(resizeTimer);const resizeOwner=owner;resizeTimer=setTimeout(()=>{resizeTimer=null;if(!active()||owner!==resizeOwner)return;const next=window.innerWidth+"×"+window.innerHeight;if(next===lastSize)return;const before=lastSize;lastSize=next;const [w,h]=next.split("×").map(Number),[bw,bh]=before.split("×").map(Number);if(before&&w===bw&&Math.abs(h-bh)<120)return;record("resize",next+(before&&w===bw?" · solo altura":""));},250);},{passive:true});
 window.addEventListener("pagehide",e=>{flushScroll();record("pagehide",e.persisted?"bfcache":"leave");if(saveTimer!==null)save();});
 window.addEventListener("pageshow",e=>{syncOwner();record("pageshow",e.persisted?"bfcache":"normal");});
 document.addEventListener("visibilitychange",()=>{if(document.hidden)flushScroll();record("visibility",document.visibilityState);if(document.hidden&&saveTimer!==null)save();});
 window.addEventListener("online",()=>record("online","Navegador en línea","ok"));
 window.addEventListener("offline",()=>record("offline","Navegador sin conexión","warn"));
 // Keep diagnostics local and safe: no raw messages, stack traces, URLs, tokens or account data.
 const errorKinds=new Set(["Error","TypeError","ReferenceError","SyntaxError","RangeError","URIError","EvalError","AbortError","NetworkError","InvalidStateError","NotAllowedError","QuotaExceededError","SecurityError"]);
 function errorKind(error){try{return errorKinds.has(error?.name)?error.name:"Error";}catch{return "Error";}}
 function errorSite(e){try{if(!e.filename)return "origen no disponible";const url=new URL(e.filename,location.href);if(url.origin!==location.origin)return "script externo";const file=url.pathname.split("/").pop();const known=Array.from(document.scripts).some(script=>{if(!script.src)return false;const src=new URL(script.src,location.href);return src.origin===url.origin&&src.pathname===url.pathname;});if(!known&&!/^(?:index\.html)?$/.test(file))return "script local";if(!/^[a-zA-Z0-9_.-]{1,70}$/.test(file))return "script local";const line=Number.isSafeInteger(e.lineno)&&e.lineno>0?e.lineno:0,col=Number.isSafeInteger(e.colno)&&e.colno>0?e.colno:0;return file+(line?":"+line+(col?":"+col:""):"");}catch{return "origen no disponible";}}
 // Classify browser errors with fixed labels only; never store raw messages or stacks.
 function errorCategory(message){
  const s=typeof message==="string"?message:"";
  if(/ResizeObserver loop (?:limit exceeded|completed with undelivered notifications)/i.test(s))return "RESIZE_OBSERVER_LOOP";
  if(/Script error\.?$/i.test(s.trim()))return "SCRIPT_ERROR_REDACTED";
  if(/Load failed|Failed to fetch|NetworkError|network connection was lost/i.test(s))return "NETWORK_FETCH";
  if(/Cannot (?:read|set) properties of (?:null|undefined)|null is not an object|undefined is not an object/i.test(s))return "MISSING_OBJECT";
  if(/is not a function/i.test(s))return "NOT_A_FUNCTION";
  if(/Can't find variable|is not defined/i.test(s))return "MISSING_VARIABLE";
  if(/QuotaExceededError|quota exceeded/i.test(s))return "STORAGE_QUOTA";
  if(/AbortError|operation was aborted/i.test(s))return "ABORTED";
  return "UNCLASSIFIED";
 }
 function errorContext(){
  try{const section=portal.querySelector(".adminProPage [id^='olAdminView-']:not([hidden])");const id=section?.id||"";return /^olAdminView-[A-Za-z0-9_-]{1,64}$/.test(id)?id.replace("olAdminView-",""):"admin";}catch{return "admin";}
 }
 function safeErrorReport(e){
  const kind=errorKind(e.error),category=errorCategory(e.message||e.error?.message),site=errorSite(e);
  return kind+" · "+category+" · "+site+" · vista "+errorContext();
 }
 window.addEventListener("error",e=>{if(e instanceof ErrorEvent)record("javascript-error",safeErrorReport(e),"error");});
 window.addEventListener("unhandledrejection",e=>record("promise-error",errorKind(e.reason)+" · "+errorCategory(e.reason?.message)+" · vista "+errorContext(),"error"));
 try{if(typeof supabaseClient!=="undefined")supabaseClient.auth.onAuthStateChange((event,session)=>{const types=["INITIAL_SESSION","SIGNED_IN","SIGNED_OUT","TOKEN_REFRESHED","USER_UPDATED","PASSWORD_RECOVERY","MFA_CHALLENGE_VERIFIED"];if(types.includes(event))record("auth",event+" · sesión "+(session?"sí":"no"),event==="SIGNED_OUT"?"warn":"info");});}catch{}
 const observer=new MutationObserver(()=>{syncOwner();syncScreen();});
 observer.observe(portal,{attributes:true,attributeFilter:["class","hidden","inert"]});
 for(const page of portal.querySelectorAll(".page"))observer.observe(page,{attributes:true,attributeFilter:["class","hidden"]});

 syncOwner();
})();