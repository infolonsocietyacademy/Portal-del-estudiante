/* OLFX Command Center. Read-only, server-authorized snapshots; no simulated metrics. */
(()=>{"use strict";
const $=id=>document.getElementById(id),root=$("olfxCommandCenterBlock");if(!root)return;
/* Isolate the approved SVG from portal-wide rules for SVG, paths and text.
   The monitor still owns every state; the shadow root only owns presentation. */
const flowMapHost=root.querySelector(".nx-map");
const flowGraphicSvg=flowMapHost?.querySelector(".flow-original-svg");
const flowGraphic=flowMapHost&&flowGraphicSvg?flowMapHost.attachShadow({mode:"open"}):root;
if(flowGraphic!==root){
 const style=document.createElement("style");
 style.textContent=`
 :host{display:block;min-width:0;overflow:hidden;color:#f1f6f8}
 svg{display:block;width:100%;height:auto;max-height:320px;border:0;outline:0;background:#000;overflow:hidden}
 svg text{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:10px;font-weight:400;fill:#aabdc7;stroke:none;letter-spacing:normal;text-shadow:none}
 .flow-corelabel{fill:#dcf8ff;font-size:18px;font-weight:700}
 .flow-core-sub{fill:#68e4a8;font-size:9px}
 .flow-chip{fill:#020b10;stroke:#4bc8e9;stroke-width:1.4;filter:drop-shadow(0 0 10px #0c5468)}
 .flow-wire{fill:none;stroke:#26343b;stroke-width:1.4;stroke-dasharray:4 7}
 .flow-pulse{display:none!important}
 .flow-particle{pointer-events:none}
 .flow-particle-head{fill:#d6fbff;stroke:#63dfff;stroke-width:.7}
 .flow-particle-halo{fill:#36d7ff;opacity:.30}
 .flow-particle-tail{fill:#63dfff}
 .flow-lane[data-rx=true] .flow-particle-head{fill:#d4ffea;stroke:#68e4a8}
 .flow-lane[data-rx=true] .flow-particle-halo{fill:#68e4a8}
 .flow-node-metric{fill:#63dfff;font-size:10px;font-variant-numeric:tabular-nums}
 .flow-lane:not([data-state=ok],[data-state=live]) .flow-node-metric{fill:#82919c}
 .flow-lane[data-state=error] .flow-node-metric{fill:#ff879a}
 .flow-lane[data-rx=true] .flow-terminal{fill:#68e4a8;stroke:#d4ffea;filter:drop-shadow(0 0 5px #68e4a8)}
 .flow-lane[data-flow-node="3"] .flow-pulse,.flow-lane[data-flow-node="4"] .flow-pulse,.flow-lane[data-flow-node="1"] .flow-pulse{animation-direction:reverse!important}
 :host([data-flow-live="true"]) .flow-chip{filter:drop-shadow(0 0 10px #0c5468) drop-shadow(0 0 4px #63dfff66)}
 .flow-core-live{fill:#68e4a8;font-size:9px;letter-spacing:.5px}
 .flow-terminal{fill:#000;stroke:#61727b}
 .flow-node-state{fill:#82919c;font-size:9px}
 .flow-lane:is([data-state=ok],[data-state=live]) .flow-wire{stroke:#1b4b59;stroke-dasharray:none}
 .flow-lane:is([data-state=ok],[data-state=live]) .flow-terminal{stroke:#4dcce7}
 .flow-lane:is([data-state=ok],[data-state=live]) .flow-node-state{fill:#68e4a8}
 .flow-lane:is([data-state=ok],[data-state=live]) .flow-wire{stroke:#205767;stroke-width:1.6}
 .flow-lane[data-state=warn] .flow-wire{stroke:#584537}
 .flow-lane[data-state=warn] .flow-node-state{fill:#e7be74}
 .flow-lane[data-state=error] .flow-wire{stroke:#85394b}
 .flow-lane[data-state=error] .flow-node-state{fill:#ff879a}
 @keyframes flow{from{stroke-dashoffset:0}to{stroke-dashoffset:-25}}
 @media(max-width:700px){svg{max-height:none}}
 @media(prefers-reduced-motion:reduce){.flow-pulse{animation:none!important;opacity:0!important}}
 `;
 const ns="http://www.w3.org/2000/svg";
 for(const lane of flowGraphicSvg.querySelectorAll(".flow-lane")){
  const pulse=lane.querySelector(".flow-pulse");pulse.setAttribute("pathLength","100");
  const label=lane.querySelector(".flow-node-state"),metric=document.createElementNS(ns,"text");
  metric.setAttribute("class","flow-node-metric");metric.setAttribute("x",label.getAttribute("x"));metric.setAttribute("y",String(Number(label.getAttribute("y"))+13));metric.setAttribute("text-anchor",Number(label.getAttribute("x"))<290?"end":"start");metric.textContent="—";lane.append(metric);
  const tip=document.createElementNS(ns,"title");lane.prepend(tip);
 }
 const core=document.createElementNS(ns,"text");core.setAttribute("class","flow-core-live");core.setAttribute("x","290");core.setAttribute("y","211");core.setAttribute("text-anchor","middle");core.textContent="SIN LECTURA";flowGraphicSvg.append(core);
 flowGraphic.append(style,flowGraphicSvg);
}
const flowGraphicText=i=>flowGraphic.querySelector("#flowState"+i);
const flowGraphicLane=i=>flowGraphic.querySelector('[data-flow-node="'+i+'"]');
const flowMetric=(i,value,description)=>{const lane=flowGraphicLane(i);if(!lane)return;const metric=lane.querySelector(".flow-node-metric"),tip=lane.querySelector("title");if(metric)setText(metric,value);if(tip)setText(tip,description);};
const flowCore=value=>{const core=flowGraphic.querySelector(".flow-core-live");if(core)setText(core,value);};

/* OLFX CORE — same Nexus surface, with independent transport view.
   Module pulses represent new signed heartbeat confirmations, never invented traffic. */
let coreMapView=null;
const coreLabels={mt5:["MT5","CONNECT"],data_engine:["DATA","ENGINE"],operations:["OPERATIONS",""],latency_intelligence:["LATENCY","INTELLIGENCE"],optimization_intelligence:["OPTIMIZATION","INTELLIGENCE"],security_intelligence:["SECURITY","INTELLIGENCE"],self_healing:["SELF-HEALING",""],database_intelligence:["DATABASE","INTELLIGENCE"]};
const coreStateLabel={ok:"ACTIVO",warn:"ATRASADO",error:"FALLO",unknown:"SIN DATOS"};
function buildCoreMap(){
 if(coreMapView||flowGraphic===root||!flowGraphicSvg)return coreMapView;
 const ns="http://www.w3.org/2000/svg",svgEl=(tag,attrs={},value)=>{const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));if(value!==undefined)n.textContent=value;return n;};
 const css=document.createElement("style");
 css.textContent=`
 .core-toggle{display:flex;align-items:center;flex-wrap:wrap;gap:6px;padding:8px 9px 4px;background:#000;font:10px/1.4 ui-monospace,monospace}
 .core-toggle button{appearance:none;background:#080e12;color:#9bb0ba;border:1px solid #233842;border-radius:4px;padding:8px 11px;font:600 10px/1.4 ui-monospace,monospace;cursor:pointer}
 .core-toggle button[aria-pressed=true]{border-color:#49c9e8;color:#bdf4ff;background:#071c24}
 .core-toggle span{margin-left:auto;color:#82919c;font-size:9px}
 .core-toggle button:focus-visible,.core-node:focus-visible{outline:2px solid #63dfff;outline-offset:2px}
 .core-map{max-height:460px}
 [hidden]{display:none!important}
 .core-board{fill:#000}
 .core-node{cursor:pointer;--signal:#64727b}
 .core-node[data-state=ok]{--signal:#68e4a8}
 .core-node[data-state=warn]{--signal:#e7be74}
 .core-node[data-state=error]{--signal:#ff879a}
 .core-node[data-recovery=true]{--signal:#c39aff}
 .core-node[data-threat=warning],.core-node[data-threat=advisory],.core-node[data-threat=verifying]{--signal:#e7be74}
 .core-node[data-threat=unknown][data-state=ok]{--signal:#82919c}
 .core-node[data-threat=high]{--signal:#ffad64}
 .core-node[data-threat=critical]{--signal:#ff879a}
 .core-spoke{fill:none;stroke:var(--signal);stroke-opacity:.36;stroke-width:1.5;stroke-dasharray:4 5}
 .core-node[data-state=ok] .core-spoke{stroke-dasharray:none;stroke-opacity:.64}
 .core-dot{fill:#050d11;stroke:var(--signal);stroke-width:1.5}
 .core-node[data-state=ok] .core-dot{fill:var(--signal)}
 .core-pulse{fill:none;stroke:#9ceaff;stroke-width:3;stroke-linecap:round;stroke-dasharray:9 100;stroke-dashoffset:10;opacity:0;pointer-events:none}
 .core-node[data-recovery=true] .core-pulse{stroke:#c39aff}
 .core-node .core-title{fill:#e4f2f7;font-size:12px;font-weight:650}
 .core-node .core-state{fill:var(--signal);font-size:10px}
 .core-node .core-time{fill:#91a4af;font-size:10px}
 .core-node[data-selected=true] .core-hit{fill:#0a1a21;stroke:#3d7a8c}
 .core-hit{fill:transparent;stroke:transparent}
 .core-chip-box{fill:#041016;stroke:#43c4e7;stroke-width:1.5}
 .core-chip-inner{fill:none;stroke:#173e4c}
 .core-pins{stroke:#2e7181;stroke-width:1.5}
 .core-brand{font-weight:700;font-size:18px;fill:#e2f9ff}
 .core-version{font-size:10px;fill:#79bfd1}
 .core-count{font-weight:700;font-size:28px;fill:#d6e9ee}
 .core-health{font-size:10px;fill:#8c9da6}
 .core-map[data-health=ok] .core-count,.core-map[data-health=ok] .core-health{fill:#68e4a8}
 .core-map[data-health=warn] .core-count,.core-map[data-health=warn] .core-health{fill:#e7be74}
 .core-map[data-health=error] .core-count,.core-map[data-health=error] .core-health{fill:#ff879a}
 .core-metric{font-size:11px;fill:#b8d6df}
 .core-detail{display:grid;gap:4px;padding:10px 12px 12px;background:#000;border-top:1px solid #14262d;color:#9eafb9;font:11px/1.5 ui-monospace,monospace;overflow-wrap:anywhere}
 .core-detail strong{color:#e2f9ff;font-size:12px}
 .core-detail small{font-size:10px;color:#82919c}
 .core-detail .core-session-exit{justify-self:start;max-width:100%;margin-top:8px;padding:9px 12px;min-height:40px;border:1px solid #944957;border-radius:6px;background:#211015;color:#ffc4ce;font:700 11px/1.4 ui-monospace,monospace;cursor:pointer;text-align:left}
 .core-detail .core-session-exit[hidden]{display:none!important}
 .core-detail .core-session-exit:disabled{opacity:.55;cursor:wait}
 .core-detail .core-session-exit:focus-visible{outline:2px solid #ffc4ce;outline-offset:2px}
 @media(max-width:700px){.core-map{max-height:none}.core-toggle{padding-inline:4px}.core-toggle button{padding:7px 8px}.core-toggle span{font-size:8px}}
 @media(prefers-reduced-motion:reduce){.core-pulse{opacity:0!important}}
 `;
 const toolbar=document.createElement("div");toolbar.className="core-toggle";
 const coreButton=document.createElement("button"),transportButton=document.createElement("button"),maintenanceButton=document.createElement("button"),caption=document.createElement("span");
 coreButton.type=transportButton.type=maintenanceButton.type="button";coreButton.textContent="OLFX CORE";transportButton.textContent="RED / API";maintenanceButton.textContent="MAINTENANCE";caption.textContent="VIRGINIA · LIVE";
 toolbar.append(coreButton,transportButton,maintenanceButton,caption);
 const map=svgEl("svg",{class:"core-map",viewBox:"0 0 580 360",role:"group","aria-label":"OLFX CORE, ocho módulos con estado confirmado"});
 const defs=svgEl("defs"),pattern=svgEl("pattern",{id:"coreGrid",width:20,height:20,patternUnits:"userSpaceOnUse"});pattern.append(svgEl("circle",{cx:2,cy:2,r:.6,fill:"#21343d"}));defs.append(pattern);map.append(defs,svgEl("rect",{class:"core-board",width:580,height:360}),svgEl("rect",{width:580,height:360,fill:"url(#coreGrid)"}));
 const refs=new Map();
 Object.keys(coreLabels).forEach((key,i)=>{
  const left=i<4,j=i%4,y=56+j*82,endY=116+j*42,x=left?143:437,endX=left?205:375,tx=left?132:448,anchor=left?"end":"start",bend=left?173:407;
  const g=svgEl("g",{class:"core-node","data-state":"unknown",role:"button",tabindex:0,"aria-label":coreLabels[key].join(" ").trim()+" · sin datos"});
  g.append(svgEl("rect",{class:"core-hit",x:left?3:441,y:y-30,width:136,height:61,rx:4}));
  const d="M"+x+" "+y+" H"+bend+" L"+endX+" "+endY;
  const pulse=svgEl("path",{class:"core-pulse",d,pathLength:100});
  g.append(svgEl("path",{class:"core-spoke",d}),pulse,svgEl("circle",{class:"core-dot",cx:x,cy:y,r:4}));
  const title=svgEl("text",{class:"core-title",x:tx,y:y-13,"text-anchor":anchor},coreLabels[key][0]);
  const sub=svgEl("text",{class:"core-title",x:tx,y:y,"text-anchor":anchor},coreLabels[key][1]);
  const status=svgEl("text",{class:"core-state",x:tx,y:y+13,"text-anchor":anchor},"SIN DATOS");
  const timing=svgEl("text",{class:"core-time",x:tx,y:y+26,"text-anchor":anchor},"—");
  g.append(title,sub,status,timing);map.append(g);
  refs.set(key,{g,pulse,status,timing,seen:0,animation:null});
  const select=()=>{coreMapView.selected=key;renderCoreDetail();};
  g.addEventListener("click",select);g.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();select();}});
 });
 const pins=svgEl("g",{class:"core-pins"});for(let j=0;j<8;j++){const x=215+j*21.4;pins.append(svgEl("path",{d:"M"+x+" 86V76 M"+x+" 274V284"}));}
 map.append(pins,svgEl("rect",{class:"core-chip-box",x:205,y:86,width:170,height:188,rx:7}),svgEl("rect",{class:"core-chip-inner",x:213,y:94,width:154,height:172,rx:3}));
 const center=(cls,y,value)=>{const n=svgEl("text",{class:cls,x:290,y,"text-anchor":"middle"},value);map.append(n);return n;};
 center("core-brand",121,"OLFX CORE");center("core-version",136,"INTELLIGENCE V1.0");
 const count=center("core-count",172,"— / 08"),health=center("core-health",188,"SIN CONFIRMACIÓN"),ram=center("core-metric",211,"RAM —  ·  CPU —"),rtt=center("core-metric",228,"API RTT —"),security=center("core-health",246,"SEGURIDAD · SIN DATOS"),stamp=center("core-version",258,"VIRGINIA");
 const detail=document.createElement("div");detail.className="core-detail";detail.setAttribute("aria-live","polite");
 const detailTitle=document.createElement("strong"),detailText=document.createElement("span"),detailTime=document.createElement("small");
 const sessionExit=document.createElement("button");sessionExit.type="button";sessionExit.className="core-session-exit";sessionExit.hidden=true;sessionExit.textContent="Cerrar todas mis sesiones";sessionExit.setAttribute("data-olon-logout","");sessionExit.dataset.olonLogoutScope="global";sessionExit.title="Revoca tus sesiones administrativas en Virginia y Oregón; no afecta a otros usuarios.";sessionExit.addEventListener("click",event=>{if(!allowed())return;if(typeof window.olfxGlobalLogout==="function")window.olfxGlobalLogout(event);else alert("Actualiza el portal para cargar el control de sesiones.");});
 const deviceButton=document.createElement("button");deviceButton.type="button";deviceButton.className="core-session-exit";deviceButton.style.cssText="background:#10252d;color:#b2f3ff;border-color:#286072";deviceButton.textContent="Dispositivos y sesiones";deviceButton.setAttribute("data-olfx-devices","");deviceButton.hidden=true;
 detail.append(detailTitle,detailText,detailTime,deviceButton,sessionExit);
 flowGraphic.append(css);flowGraphic.insertBefore(toolbar,flowGraphicSvg);flowGraphic.append(map,detail);
 const maintenanceHost=document.createElement("div");maintenanceHost.hidden=true;maintenanceHost.setAttribute("aria-label","OLFX Maintenance Monitor");flowGraphic.append(maintenanceHost);
 coreMapView={map,refs,detail,detailTitle,detailText,detailTime,sessionExit,deviceButton,count,health,ram,rtt,security,stamp,coreButton,transportButton,maintenanceButton,maintenanceHost,selected:"mt5",rows:[],confirmed:false,transport:false,maintenance:false};
 const switchView=view=>{
  const transport=view==="transport",maintenance=view==="maintenance",core=view==="core";
  coreMapView.transport=transport;coreMapView.maintenance=maintenance;
  flowGraphicSvg.toggleAttribute("hidden",!transport);map.toggleAttribute("hidden",!core);detail.hidden=!core;maintenanceHost.hidden=!maintenance;
  coreButton.setAttribute("aria-pressed",String(core));transportButton.setAttribute("aria-pressed",String(transport));maintenanceButton.setAttribute("aria-pressed",String(maintenance));
  const partner=flowGraphic.querySelector("[data-olfx-partner-monitor]");if(partner)partner.hidden=!core;
  if(!transport)stopFlowMotion();if(!core)for(const ref of refs.values())ref.animation?.cancel();
 };
 coreButton.addEventListener("click",()=>switchView("core"));transportButton.addEventListener("click",()=>switchView("transport"));
 maintenanceButton.addEventListener("click",()=>{if(!allowed()||!visible())return;switchView("maintenance");wmNext=0;void wmTick();});
 switchView("core");
 return coreMapView;
}
// Local, bounded runtime diagnostics. No network requests or sensitive error payloads.
const runtimeHealth={script:0,resource:0,rejection:0,last:0};
function runtimeIncident(kind){runtimeHealth[kind]=Math.min(9999,runtimeHealth[kind]+1);runtimeHealth.last=Date.now();}
window.addEventListener("error",event=>{if(!allowed())return;const t=event.target;if(t&&t!==window){if(["SCRIPT","LINK"].includes(t.tagName))runtimeIncident("resource");}else runtimeIncident("script");},true);
window.addEventListener("unhandledrejection",()=>{if(allowed())runtimeIncident("rejection");});
function runtimeHealthText(){return " · Runtime local: "+runtimeHealth.script+" errores JS · "+runtimeHealth.resource+" recursos fallidos · "+runtimeHealth.rejection+" promesas rechazadas · Último incidente: "+(runtimeHealth.last?date(new Date(runtimeHealth.last).toISOString()):"ninguno observado")+" · Startup Guard: Partner diferido 8 s y hasta snapshot confirmado; prioridad inicial 1500 ms. · Primer snapshot: "+(startupReadyMs===null?"pendiente":startupReadyMs+" ms")+" · Picos ≥150 ms: "+spikeCount+" · Protección adaptativa: "+(latencyProtection()?"ACTIVA":"NORMAL")+" · Partner: 60–120 s, ventana libre compartida · No modifica permisos.";}
function coreModuleInfo(row,summary){
 const n=v=>typeof v==="number"&&Number.isFinite(v)?String(v):"—";
 if(row.state!=="ok")return "No hay confirmación operativa reciente. Revisa la conexión o la última ejecución.";
 switch(row.key){
 case "mt5":return "VPS independiente. El RTT corresponde a la lectura del heartbeat, no al tiempo de ejecución de una orden.";
 case "data_engine":return "Procesamiento de caché programado. Tiempo medido en SQL.";
 case "operations":return "Supervisión de cuentas y servicios de Virginia.";
 case "latency_intelligence":return (latencyProtection()?"Protección adaptativa del administrador activa.":"Monitoreo de latencia activo.")+" · Interrupciones V8 superiores a 45 s: "+n(summary.v8_heartbeat_gaps_over_45s)+".";
 case "optimization_intelligence":return "Diagnóstico de recursos. RAM "+n(summary.ram_pct)+"% · CPU "+n(summary.cpu_pct)+"%. No modifica Windows automáticamente."+runtimeHealthText();
 case "security_intelligence":return "Device Intelligence V5 · motor Defense V"+(summary.version||"—")+" · Virginia · "+securityLabel(securityState(row))+" · Incidentes/señales a revisar: "+n(summary.incident_count)+" · Avisos de configuración: "+n(summary.advisory_count)+" · Verificaciones: "+n(summary.clean_streak)+"/"+n(summary.clean_required)+". "+n(summary.critical_alerts)+" críticas · "+n(summary.high_alerts)+" altas. Sesiones nuevas /15 min: "+n(summary.new_sessions_15m)+". Sesiones admin sin AAL2: "+n(summary.admin_sessions_without_aal2)+". Tablas públicas sin RLS: "+n(summary.public_tables_without_rls)+". Señales: "+(Array.isArray(summary.active_rules)&&summary.active_rules.length?summary.active_rules.map(x=>({rls_disabled:"RLS desactivado",admin_membership_changed:"Cambio de administradores",no_active_admin:"Sin administrador activo",session_burst:"Ráfaga de sesiones",multiple_ip_sessions:"Varias IP por cuenta",shared_ip_burst:"Ráfaga desde IP compartida",admin_without_aal2:"Sesiones admin sin AAL2",sensitive_auth_activity:"Evento sensible de autenticación",guard_unresolved:"Protección pendiente de restaurar"}[x]||"Alerta registrada")).join(", "):"sin alertas observadas")+". Defensa de permisos: "+(summary.autonomous_enabled===true?"ON":"sin confirmar")+" · Objetivos: "+n(summary.policy_targets)+" · Restauraciones verificadas: "+n(summary.auto_restored_total)+" · Fallos: "+n(summary.guard_failures)+" · Pendientes: "+n(summary.guard_deferred)+". Última acción: "+(summary.last_auto_target?summary.last_auto_target+" · "+summary.last_auto_result+" · "+date(summary.last_auto_action_at):"ninguna")+". Bloqueo de IP, WAF e IA generativa: no conectados. SESSION GUARDIAN: "+(summary.session_guardian_enabled===true?"ON":"sin confirmar")+" · Sesiones registradas: "+n(summary.session_guardian_total)+" · Privilegios admin en cuarentena: "+n(summary.session_guardian_quarantined)+" · Sesiones sin cuarentena: "+n(summary.session_guardian_unquarantined)+" · Actividad /24h: "+n(summary.session_guardian_recent)+" · Sin AAL2 fuera de cuarentena: "+n(summary.session_guardian_weak)+" · IP distintas /24h: "+n(summary.session_guardian_recent_ips)+" · Agentes de usuario distintos /24h: "+n(summary.session_guardian_recent_agents)+" · Inactividad límite: "+n(summary.session_inactivity_days)+" días . Cuarentena de privilegios, no cierre global de Auth. MFA: consulta los avisos y sesiones AAL2 anteriores. La confirmación local no equivale a MFA. Verde significa estabilidad de las señales supervisadas, no seguridad total.";
 case "self_healing":return "Recuperación de caché: "+({not_required:"no requerida",cache_retry_invoked:"reintento ejecutado",cache_retry_failed:"reintento fallido"}[summary.data_engine_recovery]||"sin datos")+". No reinicia MT5 ni Windows.";
 case "database_intelligence":return "SQL: "+n(summary.tracked_statements)+" patrones registrados · "+n(summary.slow_statements)+" patrones con media ≥100 ms y al menos 10 ejecuciones.";
 default:return "Sin detalle.";
 }
}

const securityState=r=>{if(r?.state!=="ok")return "unknown";const m=r.summary||{};if(m.critical_alerts>0||m.guard_failures>0||m.guard_deferred>0)return "critical";if(m.high_alerts>0)return "high";if(m.version==="4.2"&&["critical","high","warning","verifying","stable","monitored","unknown"].includes(m.defense_state)){if(["stable","monitored"].includes(m.defense_state)&&!(m.incident_count===0&&m.clean_streak>=m.clean_required&&m.clean_required===2&&m.autonomous_enabled===true&&m.session_guardian_enabled===true))return "unknown";return m.defense_state==="monitored"||m.defense_state==="stable"?(m.advisory_count>0?"advisory":m.defense_state==="stable"?"stable":"healthy"):m.defense_state;}return typeof m.active_alerts==="number"&&m.active_alerts>0?"warning":"unknown";};
const securityLabel=k=>({critical:"CRÍTICO",high:"RIESGO ALTO",warning:"AVISO",verifying:"VERIFICANDO",stable:"ESTABILIZADO",healthy:"ESTABLE",advisory:"VIGILADO",monitored:"VIGILADO",unknown:"SIN DATOS"}[k]||"SIN DATOS");
const securityColor=k=>({critical:"#ff879a",high:"#ffad64",warning:"#e7be74",verifying:"#e7be74",stable:"#68e4a8",healthy:"#68e4a8",advisory:"#e7be74",monitored:"#e7be74",unknown:"#82919c"}[k]||"#82919c");
function renderCoreDetail(){
 const v=coreMapView;if(!v)return;
 const row=v.rows.find(r=>r.key===v.selected);v.sessionExit.hidden=v.deviceButton.hidden=v.selected!=="security_intelligence"||!allowed();if(!row)return;
 for(const [key,ref] of v.refs)if(ref.g.dataset.selected!==String(key===v.selected))ref.g.dataset.selected=String(key===v.selected);
 setText(v.detailTitle,row.label+" · "+coreStateLabel[row.state]+(row.key==="security_intelligence"&&row.state==="ok"?" · RIESGO: "+securityLabel(securityState(row)):""));
 setText(v.detailText,coreModuleInfo(row,row.summary||{}));
 setText(v.detailTime,(row.ms===null?"Sin medición":row.ms+" ms "+row.kind)+" · Última confirmación: "+(row.seen?date(row.seen):"sin datos"));

}
function renderCoreMap(rows,confirmed,serverNow){
 const v=buildCoreMap();if(!v)return;v.rows=rows;v.confirmed=confirmed;
 const active=rows.filter(r=>r.state==="ok").length,known=rows.some(r=>r.state!=="unknown");
 const health=!known?"unknown":rows.some(r=>r.state==="error")?"error":active===rows.length?"ok":"warn";
 if(v.map.dataset.health!==health)v.map.dataset.health=health;
 setText(v.count,known?String(active).padStart(2,"0")+" / 08":"— / 08");
 setText(v.health,!known?"SIN CONFIRMACIÓN":health==="ok"?"MÓDULOS OPERATIVOS":health==="error"?"FALLO DETECTADO":"ESTADO PARCIAL");
 const sample=confirmed?vaHeartbeatAgents.filter(a=>a.status==="paired"&&serverNow-time(a.monitor_sample?.at)<=90000&&time(a.monitor_sample?.at)<=serverNow+5000&&time(a.monitor_sample?.at)>0).sort((a,b)=>time(b.monitor_sample?.at)-time(a.monitor_sample?.at))[0]?.monitor_sample:null;
 const pct=n=>typeof n==="number"&&Number.isFinite(n)?fmt(n)+"%":"—";
 setText(v.ram,"RAM "+pct(sample?.ram_pct)+" · CPU "+pct(sample?.cpu_pct));
 const apiOK=confirmed&&!failed&&nxHttpEpoch===networkEpoch&&nxFresh(lastHttpAt,Date.now())&&Number.isFinite(lastRtt);
 setText(v.rtt,"API RTT "+(apiOK?lastRtt+" ms":"—"));
 const sec=rows.find(r=>r.key==="security_intelligence");
 const threatLevel=securityState;
 const threat=threatLevel(sec);
 setText(v.security,"RIESGO · "+securityLabel(threat));
 v.security.style.fill=securityColor(threat);
 setText(v.stamp,confirmed&&vaServiceServerAt?"VA · "+prDate.format(new Date(vaServiceServerAt)).split(",").at(-1).trim():"VIRGINIA");
 for(const row of rows){
  const ref=v.refs.get(row.key);if(!ref)continue;
  const recovery=row.key==="self_healing"&&row.state==="ok"&&row.summary?.data_engine_recovery==="cache_retry_invoked";
  if(ref.g.dataset.state!==row.state)ref.g.dataset.state=row.state;
  if(ref.g.dataset.recovery!==String(recovery))ref.g.dataset.recovery=String(recovery);
  const level=row.key==="security_intelligence"?threatLevel(row):"none";
  if(ref.g.dataset.threat!==level)ref.g.dataset.threat=level;
  const statusLabel=row.key==="security_intelligence"&&row.state==="ok"?"ACTIVO":recovery?"RECUPERACIÓN":coreStateLabel[row.state];
  setText(ref.status,statusLabel);setText(ref.timing,row.ms===null?"—":row.ms+" ms "+row.kind);
  const aria=row.label+" · "+coreStateLabel[row.state]+(row.ms===null?"":" · "+row.ms+" ms "+row.kind);
  if(ref.g.getAttribute("aria-label")!==aria)ref.g.setAttribute("aria-label",aria);
  const stamp=time(row.seen);
  if(row.state!=="ok"){ref.animation?.cancel();continue;}
  if(stamp>ref.seen){
   ref.seen=stamp;
   if(!v.transport&&!v.maintenance&&visible()&&!document.hidden&&!window.matchMedia("(prefers-reduced-motion: reduce)").matches&&typeof ref.pulse.animate==="function"){
    ref.animation?.cancel();ref.animation=ref.pulse.animate([{strokeDashoffset:"10",opacity:0},{strokeDashoffset:"0",opacity:1,offset:.12},{strokeDashoffset:"-100",opacity:0}],{duration:1050,easing:"linear"});
   }
  }
 }
 renderCoreDetail();
}

let flowReceiptAt=Array(6).fill(0);
function flashFlowReceipt(i){flowReceiptAt[i]=Date.now();}
// Real browser-coordinate motion, independent of CSS dash animations.
// Cyan particles indicate a confirmed route, not individual network packets.
// Green highlights indicate accepted telemetry receipts.
const flowMotionRoutes=[];
let flowMotionFrame=null,flowMotionLast=-Infinity;
function createFlowMotion(){
 if(flowMotionRoutes.length||!flowGraphicSvg)return;
 const ns="http://www.w3.org/2000/svg";
 for(const lane of flowGraphicSvg.querySelectorAll(".flow-lane")){
  const i=Number(lane.dataset.flowNode),path=lane.querySelector(".flow-wire");
  if(!path||!Number.isInteger(i))continue;
  const length=path.getTotalLength();if(!(length>0))continue;
  const reverse=i===1||i===3||i===4;
  // Cache the route geometry once. No layout reads on animation frames.
  const resolution=Math.max(48,Math.ceil(length*2));
  const coordinates=Array.from({length:resolution+1},(_,j)=>{
   const p=path.getPointAtLength(length*(reverse?1-j/resolution:j/resolution));return [p.x,p.y];
  });
  const group=document.createElementNS(ns,"g");
  group.setAttribute("class","flow-particle");group.setAttribute("visibility","hidden");group.setAttribute("aria-hidden","true");
  const count=Math.max(3,Math.ceil(length/39)),packets=[];
  const circle=(cls,r,opacity)=>{const c=document.createElementNS(ns,"circle");c.setAttribute("class",cls);c.setAttribute("r",String(r));if(opacity!==undefined)c.setAttribute("opacity",String(opacity));return c;};
  for(let j=0;j<count;j++){
   const tail=[circle("flow-particle-tail",1.4,.24),circle("flow-particle-tail",1.65,.45),circle("flow-particle-tail",1.9,.70)];
   const halo=circle("flow-particle-halo",5.1),head=circle("flow-particle-head",2.5);
   group.append(...tail,halo,head);packets.push({tail,halo,head});
  }
  lane.append(group);flowMotionRoutes.push({i,lane,group,length,coordinates,resolution,packets,active:false,shown:false});
 }
}
function setFlowPoint(element,route,fraction){
 if(fraction<0||fraction>1){element.setAttribute("visibility","hidden");return;}
 const x=fraction*route.resolution,k=Math.min(route.resolution-1,Math.floor(x)),a=route.coordinates[k],b=route.coordinates[k+1],u=x-k;
 element.setAttribute("cx",(a[0]+(b[0]-a[0])*u).toFixed(1));
 element.setAttribute("cy",(a[1]+(b[1]-a[1])*u).toFixed(1));element.removeAttribute("visibility");
}
function stopFlowMotion(){
 if(flowMotionFrame!==null)cancelAnimationFrame(flowMotionFrame);
 flowMotionFrame=null;flowMotionLast=-Infinity;
 for(const r of flowMotionRoutes){r.active=false;r.shown=false;r.group.setAttribute("visibility","hidden");}
}
function drawFlowMotion(t){
 flowMotionFrame=null;
 if(document.hidden||!visible()||networkOffline||accessDenied||!flowMotionRoutes.some(r=>r.active)){stopFlowMotion();return;}
 if(t-flowMotionLast>=(latencyProtection()?100:50)){
  flowMotionLast=t;
  for(const r of flowMotionRoutes){
   if(!r.active)continue;
   const speed=105/r.length; // SVG units per second, visual speed only.
   r.packets.forEach((p,j)=>{
    const progress=((t/1000*speed+j/r.packets.length+r.i*.13)%1+1)%1;
    setFlowPoint(p.head,r,progress);setFlowPoint(p.halo,r,progress);
    p.tail.forEach((part,k)=>setFlowPoint(part,r,progress-(3-k)*4/r.length));
   });
   if(!r.shown){r.group.setAttribute("visibility","visible");r.shown=true;}
  }
 }
 flowMotionFrame=requestAnimationFrame(drawFlowMotion);
}
function updateFlowMotion(states,enabled){
 if(coreMapView&&!coreMapView.transport){if(flowMotionFrame!==null)stopFlowMotion();return;}
 createFlowMotion();
 for(const r of flowMotionRoutes){
  r.active=enabled&&(states[r.i]==="ok"||states[r.i]==="live");
  if(!r.active&&r.shown){r.group.setAttribute("visibility","hidden");r.shown=false;}
 }
 if(!flowMotionRoutes.some(r=>r.active)){stopFlowMotion();return;}
 if(flowMotionFrame===null)flowMotionFrame=requestAnimationFrame(drawFlowMotion);
}


const allowed=()=>typeof currentUser!=="undefined"&&currentUser?.status==="active"&&typeof isAdminUser==="function"&&isAdminUser(currentUser);
let pageLeaving=false,vaResumeUntil=0;
const visible=()=>{const portal=document.getElementById("portal");return allowed()&&!pageLeaving&&!document.hidden&&!!portal&&!portal.inert&&!portal.classList.contains("olfxPinLocked")&&!!root.closest("#olAdminView-olfxCommandCenterBlock")&&!root.closest("[hidden],.page.hidden")&&portal.classList.contains("admin-mode");};
const el=(tag,value,cls)=>{const e=document.createElement(tag);e.textContent=value===undefined?"":String(value??"—");if(cls)e.className=cls;return e};
const num=x=>x!==null&&x!==undefined&&Number.isFinite(Number(x))?Number(x):null;
const fmt=x=>num(x)===null?"—":num(x).toLocaleString("es-PR",{maximumFractionDigits:2});
const prDate=new Intl.DateTimeFormat("es-PR",{timeZone:"America/Puerto_Rico",dateStyle:"short",timeStyle:"medium"});
const date=x=>x&&Number.isFinite(Date.parse(x))?prDate.format(new Date(x)):"Sin registrar";
const money=(x,c)=>num(x)===null?"—":fmt(x)+" "+(c||"moneda no indicada");
const time=x=>Number.isFinite(Date.parse(x))?Date.parse(x):0;
const sum=(rows,k)=>{const vals=rows.map(a=>num(a[k])).filter(x=>x!==null);return vals.length?vals.reduce((a,b)=>a+b,0):null};
const unique=rows=>{const m=new Map();for(const a of rows){const k=a.vault_id||a.id;if(!m.has(k))m.set(k,a)}return [...m.values()]};
const totals=(rows,k)=>{const m=new Map();for(const a of rows){const v=num(a[k]);if(v===null||!a.currency)continue;m.set(a.currency,(m.get(a.currency)||0)+v)}return [...m].map(([c,v])=>money(v,c)).join(" · ")||"—"};
let snapshot=null,previous=null,accountOwner=null,pending=false,activeNode=0,selectedAccount="",events=[],history=[],lastRtt=null,failed=false,changedAccounts=new Set(),heartbeatChanged=false,controller=null;
const paused=false; // Automatic monitor. Transport guards remain unchanged.
let samples=[],pollCount=0,matrixLogs=[],nextAt=0,lastKpiValues=new Map(),busValue="";

// Latency Intelligence V2: bounded adaptive control of NON-critical diagnostics.
// Never changes MT5 execution, heartbeats, auth, realtime, primary reads or RTT values.
function latencyAdaptiveStep(state,ms,now){
 const x={...state,recent:[...state.recent]};
 if(!Number.isFinite(ms)||ms<0)return x;
 if(x.until&&now>=x.until){x.until=0;x.cooldown=now+120000;x.recent=[];x.good=0;x.reason="trial_complete";}
 if(x.until){
  x.good=ms<70?x.good+1:0;
  if(x.good>=3){x.until=0;x.cooldown=now+60000;x.recent=[];x.good=0;x.reason="recovered";}
  return x;
 }
 if(now<x.cooldown)return x;
 x.recent.push(ms);x.recent=x.recent.slice(-3);
 if(x.recent.length===3&&x.recent.filter(v=>v>=70).length>=2){
  x.until=now+120000;x.good=0;x.reason="high_rtt";
 }
 return x;
}
const newLatencyAdaptive=()=>({recent:[],until:0,cooldown:0,good:0,reason:"normal"});
let latencyAdaptive=newLatencyAdaptive();
function latencyProtection(now=Date.now()){if(latencyAdaptive.until&&now>=latencyAdaptive.until){latencyAdaptive={...newLatencyAdaptive(),cooldown:now+120000,reason:"trial_complete"};infraNext=Math.min(infraNext,now+60000);infraHostNext=Math.min(infraHostNext,now+120000);}return latencyAdaptive.until>now;}
function observeAdaptiveLatency(ms){
 const now=Date.now(),before=latencyProtection(now);
 latencyAdaptive=latencyAdaptiveStep(latencyAdaptive,ms,now);
 if(!before&&latencyProtection(now))matrixLog("Latency Intelligence · protección adaptativa · diagnósticos secundarios reducidos","warn");
 if(before&&!latencyProtection(now)){infraNext=Math.min(infraNext,now+60000);infraHostNext=Math.min(infraHostNext,now+120000);matrixLog("Latency Intelligence · frecuencia normal restaurada","ok");}
}

let apiRevision=null,apiKeys=null,confirmedAccounts=null,lastFullAt=0,lastFullRtt=null,lastFastRtt=null,lastDeltaRtt=null,lastApiMode="Sin consulta",fastHits=0,fullHits=0,deltaHits=0,lastApiBytes=null;
let modeSamples={full:[],light:[],delta:[]},modeDbSamples={full:[],light:[],delta:[]};
const sampleMode=(store,mode,value)=>{if(value!==null){store[mode].push(value);if(store[mode].length>60)store[mode].shift();}};
const modePercentiles=(store,mode)=>store[mode].length?percentile(store[mode],.5)+" / "+percentile(store[mode],.95)+" ms · "+store[mode].length+" muestras":"Sin muestras";
let liveChannel=null,liveStatus="OFFLINE",dirty=false,dirtyReason="",lastStarted=0,dbMs=null,accountRenderKey="";
/* Native Virginia private Realtime. Persist only the administrator's session across browser restarts; students remain tab-scoped. Never reuse an Oregon JWT. */
const VA_RT_STORAGE="olfx-va-realtime-session-v1";
let vaRealtimeClient=null,vaRealtimeOwner=null,vaRealtimeBlockUntil=0,vaRealtimeEpoch=0,liveClient=null,liveRegion="Sin conexión";
function nativeVirginiaClient(create=false){
 if(vaRealtimeClient)return vaRealtimeClient;
 try{
  const admin=allowed();
  let storage=sessionStorage;
  if(admin){
   try{
    const tabSession=sessionStorage.getItem(VA_RT_STORAGE);
    if(!localStorage.getItem(VA_RT_STORAGE)&&tabSession)localStorage.setItem(VA_RT_STORAGE,tabSession);
    storage=localStorage;
    if(tabSession)sessionStorage.removeItem(VA_RT_STORAGE);
   }catch{/* Keep tab storage if persistent storage is unavailable. */}
  }
  if(!create&&!storage.getItem(VA_RT_STORAGE))return null;
  vaRealtimeClient=window.supabase.createClient("https://ucmfiqvppsemplfarqme.supabase.co","sb_publishable_gZC8qPFG7IT99xU_kGRGlw_oO2410vE",{auth:{storage,storageKey:VA_RT_STORAGE,persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
  return vaRealtimeClient;
 }catch{return null;}
}
// Share only an active SDK session lookup; never cache a JWT or a completed result.
let vaSessionReadFlight=null;
function readNativeVirginiaSession(client,owner){
 const epoch=vaRealtimeEpoch,existing=vaSessionReadFlight;
 if(existing&&existing.client===client&&existing.owner===owner&&existing.epoch===epoch)return existing.promise;
 const flight={client,owner,epoch,promise:null};
 flight.promise=Promise.resolve().then(()=>client.auth.getSession()).then(result=>{
  if(epoch!==vaRealtimeEpoch||client!==vaRealtimeClient||currentUser?.id!==owner)throw Error("Sesión Virginia modificada");
  return result;
 }).finally(()=>{if(vaSessionReadFlight===flight)vaSessionReadFlight=null;});
 vaSessionReadFlight=flight;
 return flight.promise;
}
async function clearVirginiaRealtimeSession(){
 vaRealtimeEpoch++;vaSessionReadFlight=null;vaRealtimeOwner=null;vaRealtimeBlockUntil=0;
 const client=vaRealtimeClient;
 if(client&&liveClient===client)stopLive();
 try{if(client)await client.auth.signOut({scope:"local"});}catch{}finally{
  try{sessionStorage.removeItem(VA_RT_STORAGE);}catch{}
  try{localStorage.removeItem(VA_RT_STORAGE);}catch{}
  if(client)try{client.auth.stopAutoRefresh();}catch{}
  if(vaRealtimeClient===client)vaRealtimeClient=null;
 }
}
// Both email verification and password login use the same trusted Virginia SDK session.
// Serialize credential mutations; a completed login must never overwrite a newly verified OTP.
let vaCredentialQueue=Promise.resolve();
function queueVirginiaCredentials(work){
 const next=vaCredentialQueue.then(work,work);
 vaCredentialQueue=next.catch(()=>{});
 return next;
}
function announceVirginiaSession(owner){
 vaRealtimeOwner=owner;vaRealtimeBlockUntil=0;
 window.dispatchEvent(new CustomEvent("olfx:virginia-session-ready"));
 if(visible()){reconnectAt=0;nextAt=Date.now();if(!liveChannel&&!startingLive)void startLive();}
}
function validVirginiaSession(session,owner){
 return !!owner&&session?.user?.id===owner&&!!session.access_token&&!!session.refresh_token;
}
async function matchingOriginSession(owner){
 const origin=await supabaseClient.auth.getSession();
 return !origin.error&&origin.data?.session?.user?.id===owner&&!!origin.data.session.access_token;
}
// The migration modal already verifies the email and profile on Virginia. Preserve the
// resulting native session instead of revoking it when the temporary modal closes.
function adoptVirginiaSession(session,owner){
 return queueVirginiaCredentials(async()=>{
  if(!validVirginiaSession(session,owner)||!await matchingOriginSession(owner))return false;
  if(currentUser&&currentUser.id!==owner)return false;
  const client=nativeVirginiaClient(true);if(!client)return false;
  const epoch=++vaRealtimeEpoch;vaSessionReadFlight=null;
  try{
   const {data,error}=await client.auth.setSession({access_token:session.access_token,refresh_token:session.refresh_token});
   if(epoch!==vaRealtimeEpoch||client!==vaRealtimeClient)return false;
   if(error||!validVirginiaSession(data?.session,owner)||!await matchingOriginSession(owner)||(currentUser&&currentUser.id!==owner)){
    if(epoch===vaRealtimeEpoch)await clearVirginiaRealtimeSession();
    return false;
   }
   if(epoch!==vaRealtimeEpoch||client!==vaRealtimeClient)return false;
   announceVirginiaSession(owner);return true;
  }catch{
   if(epoch===vaRealtimeEpoch)await clearVirginiaRealtimeSession();
   return false;
  }
 });
}
function signInVirginiaRealtime(email,password,owner){
 return queueVirginiaCredentials(async()=>{
  if(currentUser?.id!==owner||!await matchingOriginSession(owner))return false;
  const client=nativeVirginiaClient(true);if(!client)return false;
  const epoch=++vaRealtimeEpoch;vaSessionReadFlight=null;
  try{
   // A confirmed OTP (or a previously refreshed native session) is authoritative.
   // Do not discard it by trying the old-region password again.
   let {data,error}=await client.auth.getSession();
   if(epoch!==vaRealtimeEpoch||client!==vaRealtimeClient||currentUser?.id!==owner)return false;
   if(error||!validVirginiaSession(data?.session,owner)){
    ({data,error}=await client.auth.signInWithPassword({email,password}));
   }
   if(epoch!==vaRealtimeEpoch||client!==vaRealtimeClient)return false;
   if(error||!validVirginiaSession(data?.session,owner)||currentUser?.id!==owner||!await matchingOriginSession(owner)){
    if(epoch===vaRealtimeEpoch)await clearVirginiaRealtimeSession();
    return false;
   }
   if(epoch!==vaRealtimeEpoch||client!==vaRealtimeClient||currentUser?.id!==owner)return false;
   announceVirginiaSession(owner);return true;
  }catch{if(epoch===vaRealtimeEpoch)vaRealtimeBlockUntil=Date.now()+60000;return false;}
 });
}
async function verifiedVirginiaRealtime(owner){
 if(Date.now()<vaRealtimeBlockUntil)return null;
 const client=nativeVirginiaClient();if(!client)return null;
 try{
  const {data,error}=await readNativeVirginiaSession(client,owner);
  if(error||data?.session?.user?.id!==owner||!data.session.access_token){vaRealtimeOwner=null;vaRealtimeBlockUntil=Date.now()+60000;return null;}
  // Start only the transport handshake while the administrator ticket is verified.
  // No channel is joined and no private events are accepted before authorization.
  if(visible()&&!paused&&!networkOffline&&currentUser.id===owner&&!client.realtime?.isConnected?.()){
   try{client.realtime?.connect?.();}catch{}
  }
  const verified=await ensureVirginiaTicket(owner,true);
  if(verified?.auth_region!=="Virginia"||verified?.issuer_region!=="Virginia"){vaRealtimeOwner=null;vaRealtimeBlockUntil=Date.now()+15000;return null;}
  vaRealtimeOwner=owner;return client;
 }catch{vaRealtimeBlockUntil=Date.now()+60000;return null;}
}
async function signOutAllVirginiaSessions(owner){
 if(!owner||currentUser?.id!==owner||!["admin","student"].includes(String(currentUser.role||"").toLowerCase()))throw Error("Cuenta no confirmada");
 const client=nativeVirginiaClient();if(!client)throw Error("Inicia sesión en Virginia antes de cerrar todas las sesiones");
 const result=await readNativeVirginiaSession(client,owner);
 if(result.error||result.data?.session?.user?.id!==owner)throw Error("Sesión Virginia no confirmada");
 const {error}=await client.auth.signOut({scope:"global"});if(error)throw error;
 await clearVirginiaRealtimeSession();
}
async function deviceActionVirginia(action,target){
 const owner=currentUser?.id;if(!owner)throw Error("Sesión no disponible");
 const client=nativeVirginiaClient();if(!client)throw Error("Sesión Virginia no disponible");
 const result=await readNativeVirginiaSession(client,owner);
 if(result.error||result.data?.session?.user?.id!==owner)throw Error("Sesión Virginia no confirmada");
 const {data,error}=await client.functions.invoke("olfx-device-intelligence-v5",{body:{action,target}});
 if(error||!data)throw Error("Operación Virginia no confirmada");
 return data;
}
async function partnerVirginia(action,payload={}){
 const owner=currentUser?.id;if(!allowed()||!owner)throw Error("Acceso administrativo requerido");
 const client=nativeVirginiaClient();if(!client)throw Error("Inicia sesión nuevamente en Virginia");
 const {data,error}=await readNativeVirginiaSession(client,owner);
 if(error||data?.session?.user?.id!==owner)throw Error("Sesión Virginia no confirmada");
 if(action==="read"){
  const [cfg,snap]=await Promise.all([client.from("olfx_partner_config").select("id,enabled,from_date,to_date,source_timezone,request_id,requested_at").eq("id",1).single(),client.from("olfx_partner_snapshot").select("agent_state,agent_at,last_success,request_id,report_from,report_to,report_timezone,row_count,total_usd,volume,accounts,error_code").eq("id",1).single()]);
  if(cfg.error||snap.error)throw Error("Consulta Partner no autorizada o no disponible");
  return {config:cfg.data,snapshot:snap.data};
 }
 const changes={};
 if(action==="configure"){changes.enabled=payload.enabled===true;changes.from_date=payload.from_date||null;changes.to_date=payload.to_date||null;changes.source_timezone=payload.source_timezone||null;changes.request_id=crypto.randomUUID();changes.requested_at=new Date().toISOString();}
 else if(action==="pair"){changes.token_hash=payload.token_hash;}
 else if(action==="sync"){changes.request_id=crypto.randomUUID();changes.requested_at=new Date().toISOString();}
 else throw Error("Acción desconocida");
 const updated=await client.from("olfx_partner_config").update(changes).eq("id",1).select("id").single();
 if(updated.error||!updated.data)throw Error("No se confirmó el cambio en Virginia");
 return true;
}
async function lockdownPairVirginia(action,payload={}){
 const owner=currentUser?.id;
 if(!owner||!["create","list","revoke"].includes(action))throw Error("Sesión o acción no válida");
 const client=nativeVirginiaClient();if(!client)throw Error("Inicia sesión nuevamente para activar Virginia");
 const {data:session,error:authError}=await readNativeVirginiaSession(client,owner);
 if(authError||session?.session?.user?.id!==owner||!session.session.access_token)throw Error("Sesión Virginia no confirmada");
 const {data,error}=await client.functions.invoke("olfx-lockdown-pair",{body:{...payload,action}});
 if(currentUser?.id!==owner)throw Error("Sesión modificada");
 if(error||!data)throw Error("Operación Lockdown no confirmada");
 return data;
}
window.olfxLockdownVirginia={pair:lockdownPairVirginia};
window.olfxVirginiaRealtime={signIn:signInVirginiaRealtime,adoptSession:adoptVirginiaSession,signOut:clearVirginiaRealtimeSession,signOutAll:signOutAllVirginiaSessions,deviceAction:deviceActionVirginia,partnerAction:partnerVirginia};
supabaseClient.auth.onAuthStateChange(event=>{if(event==="SIGNED_OUT")setTimeout(()=>void clearVirginiaRealtimeSession(),0);});
const BACKUP_MS=30000,OFFLINE_MS=10000,MIN_QUERY_MS=1000;
const PRIVATE_TOPIC="olfx-command-admin-v2",COMPARE_MS=30000,STALL_MS=35000;
const TRANSPORT_STALL_MS=75000; // The AXI busy poll interval is 30s; idle source silence is not proof of socket failure.
let networkOffline=navigator.onLine===false,networkEpoch=0,recoveryCount=0,recoveryAt=0,recoveryMs=null,lastReceiveAt=0,duplicateEvents=0,coalescedRequests=0,dbSamples=[],seenEvents=new Map(),watchdogReason="Inicializando";
function resetClock(){clockOffset=clockUncertainty=null;}
function networkChange(reason,offline){if(networkOffline===offline&&offline)return;networkOffline=offline;networkEpoch++;resetClock();stopLive();if(visible())flow();controller?.abort();reconnectAt=0;pgRetryAt=0;transport="broadcast";reconnectDelay=1000;lastReceiveAt=0;recoveryAt=offline?0:Date.now();watchdogReason=reason;if(offline){nextAt=0;if(snapshot&&visible()){state($("ocConnection"),"warn").textContent="● Sin conexión · datos anteriores";$("ocUpdated").textContent="Sin conexión · "+date(snapshot.server_at);paint();}}else{recoveryCount++;dirty=true;nextAt=Date.now();if(visible()&&!paused){startLive();if(!pending)void refresh();}}}
function watchdog(){if(networkOffline)return "Sin conexión";if(accessDenied)return "Acceso no autorizado";if(failed)return "Recuperando HTTP";if(!snapshot)return "Esperando datos";if(liveStatus!=="SUBSCRIBED")return "Conectando canal";if(recoveryAt)return "Reconciliando conexión";if(agentState(heartbeatAgents(),Date.now()).s!=="ok")return "Heartbeat Virginia pendiente";if(lastReceiveAt&&Date.now()-lastReceiveAt>TRANSPORT_STALL_MS)return "Sin eventos recientes";if((snapshot.accounts||[]).some(a=>a.has_error||a.status==="error"))return "Error de sincronización MT5";if((snapshot.accounts||[]).some(a=>a.status==="waiting"||a.status==="registered"))return "Sincronización pendiente";return "Operativo · bajo demanda";}
let shadowChannel=null,transport="broadcast",transportStarted=0,lastBroadcastAt=0,pgRetryAt=0,startingLive=false,joinEpoch=0,accessDenied=false,shadowStatus="OFFLINE",broadcastCount=0,pgCount=0,pairedSamples=[],arrivalPairs=new Map(),broadcastSamples=[],pgSamples=[];
function dropShadow(){const ch=shadowChannel;shadowChannel=null;shadowStatus="OFFLINE";if(ch&&liveClient)void liveClient.removeChannel(ch).catch(()=>{});}
function recordTransport(row,via){const at=performance.now(),stamp=time(row.changed_at),key=row.kind+":"+row.entity_id+":"+stamp;if(via==="broadcast"){broadcastCount++;lastBroadcastAt=Date.now()}else pgCount++;receivedEvents++;if(stamp&&clockOffset!==null){const estimate=Date.now()+clockOffset-stamp;if(estimate>=-Math.max(100,clockUncertainty||0)&&estimate<60000){const values=via==="broadcast"?broadcastSamples:pgSamples;values.push(Math.round(Math.max(0,estimate)));if(values.length>60)values.shift()}}deliverySamples=transport==="broadcast"?broadcastSamples:pgSamples;let pair=arrivalPairs.get(key)||{};if(pair[via]===undefined)pair[via]=at;if(pair.broadcast!==undefined&&pair.postgres!==undefined){pairedSamples.push(Math.round(pair.postgres-pair.broadcast));if(pairedSamples.length>40)pairedSamples.shift();arrivalPairs.delete(key)}else{arrivalPairs.set(key,pair);if(arrivalPairs.size>100)arrivalPairs.delete(arrivalPairs.keys().next().value)}}
function transportLabel(){return liveStatus==="SUBSCRIBED"?(transport==="broadcast"?"Broadcast privado":"Postgres · respaldo")+" · "+liveRegion:"HTTP · respaldo"}
let liveFrame=null, reconnectAt=0, reconnectDelay=1000, httpFailures=0, lastRenderMs=null, clockOffset=null, clockUncertainty=null, deliverySamples=[], renderMemo=new Map(), rowCache=new Map(), lastHealthTick=0, receivedEvents=0;
const percentile=(values,p)=>values.length?[...values].sort((a,b)=>a-b)[Math.max(0,Math.ceil(values.length*p)-1)]:null;
const setText=(node,value)=>{const s=String(value??"—");if(node.textContent!==s)node.textContent=s};
function changedSection(key,value){const signature=JSON.stringify(value);if(renderMemo.get(key)===signature)return false;renderMemo.set(key,signature);return true;}
function scheduleLive(){if((!pending||snapshot)&&liveFrame===null&&liveQueue.size)liveFrame=requestAnimationFrame(()=>{liveFrame=null;flushLive()});}

function backupDelay(){if(failed)return Math.min(30000,1500*Math.pow(2,Math.max(0,Math.min(httpFailures-1,5))));/* Reconcile less often only when the private live stream has demonstrated fresh delivery. Invalidations, reconnects and manual refreshes remain immediate. */if(liveStatus==="SUBSCRIBED"&&transport==="broadcast"&&lastReceiveAt&&Date.now()-lastReceiveAt<10000)return 45000+Math.floor(Math.random()*3000);return liveStatus==="SUBSCRIBED"?BACKUP_MS:OFFLINE_MS;}
let initialJoinDeadline=0,initialJoinDeferrals=0;
let vaCircuitUntil=0,vaConsecutiveFailures=0,vaFailovers=0,vaLastAttemptMs=null,vaCircuitReason="";
let spikeCount=0,lastSpike=null,highestSpike=null;
let vaTicketFlight=null,vaTicketAbort=null,vaTicketRetryAt=0,vaAuthMs=null,vaAuthCount=0,vaAuthWarmCount=0;
let vaRequestPhases=null;
let vaRetainedTickets=0;
let directAB={running:false,pairs:[],skipped:0,error:""},directAbort=null,directRun=0;
let vaNetworkTiming=null,startupJoinMs=null,startupJoinStarted=null;
let vaPhaseSamples={auth:[],http:[],merge:[]},vaHeartbeatDeferrals=0,vaHeartbeatDueSince=null;
let vaTicketEpoch=0,startupWarmOwner=null,startupWarmAt=0,startupWarmHits=0,startupOpenedAt=null,startupReadyMs=null,startupFirstRtt=null,startupFirstRpc=null;
let vaBase=null;
let vaTicket=null,vaTicketOwner=null,vaReplay=new Map(),vaReplayOverflow=false,vaOriginRequired=true,apiRegion="Sin consulta",vaAge=null,vaRouteSamples={Virginia:[],Oregon:[]},vaFallback="";
let liveQueue=new Map(),liveDuringHttp=new Map(),liveVersions=new Map(),lastHttpServerAt=0,lastHttpAt=0,lastLiveAt=0,liveCount=0;
const p95=()=>samples.length?[...samples].sort((a,b)=>a-b)[Math.ceil(samples.length*.95)-1]:null;
const liveFields=["monitor_sample","status","has_error","last_sync_at","last_success_at","last_attempt_at","balance","equity","currency","backfill_done","synced_deals"];
function mergeLiveAccount(old,p){if(!old||p.removed||["student_id","broker","agent_id","vault_id","history_generation","source_version"].some(k=>old[k]!==p[k])||old.history_generation==null||!!(old.last_sync_at||old.last_success_at)!==!!(p.last_sync_at||p.last_success_at))return null;const next={...old};for(const k of liveFields)if(Object.prototype.hasOwnProperty.call(p,k))next[k]=p[k];return next;}
function queueLive(row,via){if(networkOffline||!row||!row.payload||!row.entity_id||!["account","agent"].includes(row.kind))return;const key=row.kind+":"+row.entity_id,t=time(row.changed_at);if(!t)return;recordTransport(row,via);lastReceiveAt=Date.now();const eventKey=key+":"+t;if(seenEvents.has(eventKey)){duplicateEvents++;return}seenEvents.set(eventKey,true);if(seenEvents.size>512)seenEvents.delete(seenEvents.keys().next().value);const retained=vaReplay.get(key);if(!retained||t>=time(retained.changed_at)){if(vaReplay.size>=256&&!vaReplay.has(key))vaReplayOverflow=true;else vaReplay.set(key,row);}const prior=liveQueue.get(key);if(!prior||t>=time(prior.changed_at))liveQueue.set(key,row);if(pending&&snapshot){const replay=liveDuringHttp.get(key);if(!replay||t>=time(replay.changed_at))liveDuringHttp.set(key,row);}scheduleLive();}
function flushLive(httpBase=null,replayedVersions=null){if(!visible()||paused){liveQueue.clear();return httpBase}if(pending&&!snapshot&&!httpBase)return;if(!snapshot&&!httpBase){/* Keep initial events until the verified first snapshot is available. */return}const base=httpBase||snapshot,batch=[...liveQueue.values()];liveQueue.clear();let accounts=[...base.accounts],agents=[...base.agents],at=time(base.server_at),changed=false;for(const row of batch){const p=row.payload,key=row.kind+":"+row.entity_id,t=time(row.changed_at);if(t<lastHttpServerAt||t<=(liveVersions.get(key)||0))continue;liveVersions.set(key,t);if(p.id!==row.entity_id){invalidate("Identidad de evento no coincide");continue}if(row.kind==="account"){const i=accounts.findIndex(a=>a.id===p.id),next=mergeLiveAccount(accounts[i],p);if(!next){invalidate("Historial o identidad de cuenta cambió");continue}if(liveFields.some(k=>next[k]!==accounts[i][k])){accounts[i]=next;changed=true}}else{const i=agents.findIndex(a=>a.id===p.id);if(p.removed){if(i>=0){agents.splice(i,1);changed=true}}else if(p.status==="paired"){if(i<0){agents.push({id:p.id,status:p.status,last_seen_at:p.last_seen_at,monitor_sample:p.monitor_sample});changed=true}else if(time(p.last_seen_at)>=time(agents[i].last_seen_at)&&p.last_seen_at!==agents[i].last_seen_at){agents[i]={id:p.id,status:p.status,last_seen_at:p.last_seen_at,monitor_sample:p.monitor_sample};changed=true}}}at=Math.max(at,t);if(!replayedVersions||t>(replayedVersions.get(key)||0)){liveCount++;lastLiveAt=Date.now();}}if(changed){accounts.sort((a,b)=>time(b.last_sync_at)-time(a.last_sync_at)||String(a.id).localeCompare(String(b.id)));const merged={...base,accounts,agents,server_at:new Date(at).toISOString()};if(httpBase)return merged;acceptSnapshot(merged,"realtime");paintMatrix();}return httpBase;}

const median=()=>samples.length?[...samples].sort((a,b)=>a-b)[Math.floor(samples.length/2)]:null;
const ageSeconds=a=>{const t=Math.max(time(a.last_success_at),time(a.last_sync_at));return t?Math.max(0,Math.round((Date.now()+(clockOffset??0)-t)/1000)):null};
function retainTransportTicket({transportOnly,active,owner,ticketOwner,expiresAt,now}){return transportOnly===true&&active===true&&!!owner&&owner===ticketOwner&&Number.isFinite(Number(expiresAt))&&Number(expiresAt)*1000>now+8000;}
function stopLive(transportOnly=false,hiddenSuspend=false){stopFlowMotion();const owner=typeof currentUser!=="undefined"?currentUser?.id:null,keepTicket=retainTransportTicket({transportOnly,active:canPrewarmPortal(),owner,ticketOwner:vaTicketOwner,expiresAt:vaTicket?.expires_at,now:Date.now()});if(keepTicket)vaRetainedTickets++;if((hiddenSuspend||transportOnly)&&canRetainHeartbeat(hiddenSuspend)){if(hiddenSuspend)suspendVirginiaHeartbeat();}else if(!keepTicket||!visible())resetVirginiaHeartbeat();directRun++;directAbort?.abort();directAbort=null;directAB.running=false;vaTicketEpoch++;vaRequestPhases=null;vaBase=null;initialJoinDeadline=0;vaTicketAbort?.abort();vaTicketAbort=null;vaTicketFlight=null;vaTicketRetryAt=0;vaOriginRequired=true;vaReplay.clear();vaReplayOverflow=false;if(!keepTicket){vaTicket=null;vaTicketOwner=null;}joinEpoch++;startingLive=false;seenEvents.clear();const ch=liveChannel,client=liveClient;liveChannel=null;dropShadow();liveClient=null;liveRegion="Sin conexión";liveStatus="OFFLINE";dirty=false;liveQueue.clear();liveDuringHttp.clear();if(liveFrame!==null){cancelAnimationFrame(liveFrame);liveFrame=null}if(ch&&client)void client.removeChannel(ch).catch(()=>{});}
function fallbackPostgres(){stopLive(true);transport="postgres";pgRetryAt=Date.now()+120000;deliverySamples=pgSamples;reconnectAt=0;nextAt=Math.min(nextAt||Infinity,Date.now()+500);startLive();}
function retryLive(ch,status){if(liveChannel!==ch)return;if(transport==="broadcast"){fallbackPostgres();return}if(liveRegion==="Virginia")vaRealtimeBlockUntil=Date.now()+60000;stopLive(true);liveStatus=status;reconnectAt=Date.now()+reconnectDelay;reconnectDelay=Math.min(reconnectDelay*2,30000);nextAt=Math.min(nextAt||Infinity,Date.now()+1000);if(snapshot&&visible())paint();}
function invalidate(reason="Cambio de datos"){if(dirty)coalescedRequests++;dirty=true;dirtyReason=reason;nextAt=Math.min(nextAt||Infinity,Math.max(Date.now()+100,lastStarted+MIN_QUERY_MS));}
function canReuseHttpBase({recovering,hasFailed,knownKeys,revision,accounts,age}){return !recovering&&!hasFailed&&Array.isArray(accounts)&&age>=0&&age<300000&&(!!knownKeys||!!revision);}
function activateNeedsHttp({hasSnapshot,sameOwner,subscribed,hasFailed,recovering,dirtyState,httpAge,eventAge}){return !hasSnapshot||!sameOwner||!subscribed||hasFailed||recovering||dirtyState||httpAge<0||httpAge>=BACKUP_MS||eventAge<0||eventAge>=STALL_MS;}

function bindPostgres(ch,owner,isShadow){ch.on("postgres_changes",{event:"*",schema:"public",table:"olfx_command_live"},event=>{if((isShadow?shadowChannel:liveChannel)!==ch||!visible()||paused||currentUser.id!==owner||accessDenied)return;if(event.eventType==="DELETE")invalidate("Cuenta o agente eliminado");else queueLive(event.new,"postgres")});}
function startShadow(owner){if(shadowChannel||transport!=="broadcast")return;if(!liveClient||liveRegion!=="Virginia")return;const ch=liveClient.channel("olfx-command-shadow-"+owner);shadowChannel=ch;bindPostgres(ch,owner,true);ch.subscribe(status=>{if(shadowChannel!==ch)return;shadowStatus=status;if(["CHANNEL_ERROR","TIMED_OUT","CLOSED"].includes(status))dropShadow()});}
function prioritizeFirstSnapshot(hasSnapshot,busy,started,now){return !hasSnapshot&&busy&&now>=started&&now-started<2500;}
async function startLive(){if(Date.now()<vaResumeUntil||prioritizeFirstSnapshot(!!snapshot,pending,lastStarted,Date.now())||networkOffline||startingLive||liveChannel||accessDenied||!visible()||paused||Date.now()<reconnectAt||!nativeVirginiaClient())return;const owner=currentUser.id,epoch=++joinEpoch;startingLive=true;liveStatus="CONNECTING";if(startupJoinMs===null&&startupJoinStarted===null)startupJoinStarted=performance.now();if(!initialJoinDeadline)initialJoinDeadline=Date.now()+900;/* Overlap the Virginia authorization round trip with the private Realtime handshake on cold start. Never bypass ticket or snapshot validation. */if(!snapshot&&!accessDenied&&allowed()&&!ticketUsable(vaTicket,vaTicketOwner,owner)&&!vaTicketFlight&&Date.now()>=Math.max(vaTicketRetryAt,vaCircuitUntil))void ensureVirginiaTicket(owner,true).catch(()=>{});let selected=null;try{selected=await verifiedVirginiaRealtime(owner);if(epoch!==joinEpoch||!visible()||paused||currentUser.id!==owner)return;if(!selected){liveStatus="OFFLINE";reconnectAt=Date.now()+15000;return;}const client=selected;if(transport==="broadcast"||selected){if(typeof client.realtime?.setAuth!=="function")throw Error("private channel unavailable");
 if(typeof client.realtime.connect==="function"&&!client.realtime.isConnected?.()){try{client.realtime.connect();}catch{}}await client.realtime.setAuth();}if(epoch!==joinEpoch||!visible()||paused||currentUser.id!==owner)return;const mode=transport,ch=mode==="broadcast"?client.channel(PRIVATE_TOPIC,{config:{private:true}}):client.channel("olfx-command-fallback-"+owner);liveClient=client;liveRegion="Virginia";liveChannel=ch;transportStarted=Date.now();lastBroadcastAt=0;deliverySamples=mode==="broadcast"?broadcastSamples:pgSamples;if(mode==="broadcast"){ch.on("broadcast",{event:"delta"},event=>{if(liveChannel===ch&&visible()&&!paused&&currentUser.id===owner&&!accessDenied)queueLive(event.payload,"broadcast")});/* Avoid duplicate production subscriptions; use Postgres only on fallback. */}else bindPostgres(ch,owner,false);ch.subscribe(observeRegionalJoin("Virginia","Command Center",status=>{if(liveChannel!==ch)return;liveStatus=status;if(status==="SUBSCRIBED"){matrixLog("Realtime "+liveRegion+" · "+(mode==="broadcast"?"Broadcast privado":"Postgres")+" confirmado","ok");initialJoinDeadline=0;reconnectAt=0;reconnectDelay=1000;if(startupJoinMs===null&&startupJoinStarted!==null)startupJoinMs=Math.round(performance.now()-startupJoinStarted);if(snapshot||pending)invalidate("Realtime restablecido");else{nextAt=Date.now();if(visible()&&!paused&&!networkOffline)void refresh();}if(snapshot)paint()}else if(["CHANNEL_ERROR","TIMED_OUT","CLOSED"].includes(status))retryLive(ch,status);}));}catch(e){if(epoch!==joinEpoch)return;if(selected)vaRealtimeBlockUntil=Date.now()+60000;if(transport==="broadcast"){fallbackPostgres();return}stopLive(true);reconnectAt=Date.now()+reconnectDelay;reconnectDelay=Math.min(30000,reconnectDelay*2);}finally{if(epoch===joinEpoch)startingLive=false;}}
function watchTransport(){const now=Date.now();if(transport==="broadcast"&&liveChannel){if(liveStatus==="SUBSCRIBED"&&snapshot&&agentState(snapshot.agents||[],now).s==="ok"&&now-(lastBroadcastAt||transportStarted)>TRANSPORT_STALL_MS){fallbackPostgres();return}if(shadowChannel&&lastBroadcastAt&&now-transportStarted>=COMPARE_MS)dropShadow()}else if(transport==="postgres"&&pgRetryAt&&now>=pgRetryAt&&!pending){stopLive(true);transport="broadcast";pgRetryAt=0;reconnectAt=0;startLive();}}

const stateText={ok:"Confirmado",live:"Actualización",warn:"Aviso / retraso",error:"Error",unknown:"No verificado"};
function state(e,v){e.dataset.state=v;return e}
function addEvent(msg,s="ok",stamp=new Date().toISOString()){events.unshift({msg,s,stamp});events=events.slice(0,50)}
function clear(){latencyAdaptive=newLatencyAdaptive();resetNexusView();vaRetainedTickets=0;directRun++;directAbort?.abort();directAbort=null;directAB={running:false,pairs:[],skipped:0,error:""};vaNetworkTiming=null;startupJoinMs=startupJoinStarted=null;vaPhaseSamples={auth:[],http:[],merge:[]};vaHeartbeatDeferrals=0;startupWarmOwner=null;startupWarmAt=0;startupWarmHits=0;startupOpenedAt=startupReadyMs=startupFirstRtt=startupFirstRpc=null;vaRequestPhases=null;resetVirginiaHeartbeat();spikeCount=0;lastSpike=highestSpike=null;initialJoinDeadline=initialJoinDeferrals=0;vaCircuitUntil=0;vaConsecutiveFailures=0;vaFailovers=0;vaLastAttemptMs=null;vaCircuitReason="";vaAuthMs=null;vaAuthCount=vaAuthWarmCount=0;vaTicket=null;vaTicketOwner=null;vaReplay.clear();vaReplayOverflow=false;vaOriginRequired=true;apiRegion="Sin consulta";vaAge=null;vaFallback="";vaRouteSamples={Virginia:[],Oregon:[]};apiRevision=apiKeys=confirmedAccounts=null;lastFullAt=0;lastFullRtt=lastFastRtt=lastDeltaRtt=lastApiBytes=null;lastApiMode="Sin consulta";fastHits=fullHits=deltaHits=0;modeSamples={full:[],light:[],delta:[]};modeDbSamples={full:[],light:[],delta:[]};stopLive();seenEvents.clear();dbSamples=[];duplicateEvents=coalescedRequests=recoveryCount=0;recoveryAt=lastReceiveAt=0;recoveryMs=null;watchdogReason="Inicializando";transport="broadcast";transportStarted=lastBroadcastAt=pgRetryAt=0;accessDenied=false;broadcastCount=pgCount=0;pairedSamples=[];arrivalPairs.clear();broadcastSamples=[];pgSamples=[];renderMemo.clear();rowCache.clear();expandedMt5Students.clear();reconnectAt=0;reconnectDelay=1000;httpFailures=0;lastRenderMs=null;clockOffset=clockUncertainty=null;deliverySamples=[];receivedEvents=0;lastHealthTick=0;liveVersions.clear();lastHttpServerAt=lastHttpAt=lastLiveAt=liveCount=0;dbMs=null;accountRenderKey="";lastStarted=0;samples=[];pollCount=0;matrixLogs=[];nextAt=0;lastKpiValues.clear();busValue="";snapshot=previous=null;accountOwner=null;events=[];history=[];changedAccounts.clear();heartbeatChanged=false;selectedAccount="";lastRtt=null;failed=false;$("ocTrace").replaceChildren(el("option","Todas las cuentas"));$("ocTrace").firstChild.value="";for(const id of ["ocRows","ocKpis","ocHealth","ocHistory","ocEvents","ocAlerts","ocFlow"])$(id).replaceChildren();$("ocCount").textContent="—";$("ocConnection").textContent="Sin verificar";$("ocConnection").dataset.state="unknown";$("ocUpdated").textContent="Sin datos";$("ocDiagnostic").textContent="Selecciona un nodo para consultar la evidencia.";$("ocHistoryNote").textContent="";$("ocAccount").hidden=true;$("ocAccount").textContent="";paintMatrix();}
function matrixLog(msg,s="ok",stamp=new Date().toISOString()){matrixLogs.unshift({msg,s,stamp});matrixLogs=matrixLogs.slice(0,30)}
// Nexus presentation only. All readings come from the current authorized monitor.
const nexusClock=new Intl.DateTimeFormat("es-PR",{timeZone:"America/Puerto_Rico",hourCycle:"h23",hour:"2-digit",minute:"2-digit",second:"2-digit"});
let nexusSecond=-1;
function updateNexusClock(){
 const second=Math.floor(Date.now()/1000);
 if(second!==nexusSecond){nexusSecond=second;setText($("nxTime"),nexusClock.format(second*1000))}
}
function showNexusDetail(id){
 const panel=$(id);
 panel.open=true;
 panel.querySelector("summary").focus({preventScroll:true});
 panel.scrollIntoView({block:"nearest"});
}
function nexusPanel(name,focus){
 const titles={connection:"Centro de operaciones",accounts:"Cuentas MT5",events:"Eventos observados"};
 if(!Object.hasOwn(titles,name))return;
 const target=$(name==="events"?"nxConsoleFull":"nxConsoleHome");
 if($("nxConsole").parentElement!==target)target.append($("nxConsole"));
 root.querySelectorAll("[data-nx-panel]").forEach(p=>p.hidden=p.dataset.nxPanel!==name);
 root.querySelectorAll(".nx-bar [data-nx-show]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.nxShow===name)));
 setText($("ocTitle"),titles[name]);
 if(focus){$("ocTitle").focus({preventScroll:true});root.scrollIntoView({block:"start"})}
}
root.querySelectorAll("[data-nx-show]").forEach(b=>b.addEventListener("click",()=>{
 if(visible())nexusPanel(b.dataset.nxShow,true);
}));
$("nxMore").addEventListener("click",()=>{if(visible())showNexusDetail("nxTechnical")});
function resetNexusView(){
 resetInfrastructure();
 mt5RegionEpoch++;mt5RegionSample=null;mt5RegionNext=0;mt5RegionFlight=null;
 for(const id of ["nxRegionVa","nxRegionOr"]){const node=$(id);if(node){node.replaceChildren();delete node.dataset.signature;}}
 for(const id of ["nxRegionVaState","nxRegionOrState"]){const node=$(id);if(node)setText(node,"Sin verificar");}
 regionalSecond=-1;
 resetRoutes();
 nexusPanel("connection",false);
 $("nxTrace").open=$("nxTechnical").open=false;
 for(const id of ["nxBeat","nxVps","nxOregon","nxAgent","nxTime"])setText($(id),"—");
 $("nxAgent").removeAttribute("data-state");
 setText($("nxTotal"),"Sin verificar");
 setText($("nxAuto"),"Automático");$("nxAuto").dataset.state="auto";
 setText($("ocDiagnostic"),"Selecciona un nodo para consultar la evidencia.");
}
function renderNexusSummary(){
 const valid=!!snapshot&&!failed&&!networkOffline;
 renderAgentSummary();
 setText($("flowAccounts"),valid?String(unique(snapshot.accounts||[]).length).padStart(2,"0"):"—");
 const accountNote=$("flowAccounts")?.parentElement?.querySelector("em");
 if(accountNote)setText(accountNote,valid?"Cuentas registradas · no implica sync live":"Sin lectura vigente");
 setText($("flowRealtime"),valid?(liveStatus==="SUBSCRIBED"?"Conectado":"Sin confirmar"):"—");
 if(!valid){for(const id of ["flowSync","flowPush"])setText($(id),"—");setText($("flowSyncState"),"Sin verificar");setText($("flowInfra"),"Sin verificar");}
 setText($("nxSamples"),samples.length?samples.length+(samples.length===1?" muestra":" muestras"):"Sin muestras");
 const ms=value=>samples.length?Math.round(value)+" ms":"—";
 setText($("nxMin"),ms(Math.min(...samples)));
 setText($("nxMax"),ms(Math.max(...samples)));
 setText($("nxAvg"),ms(samples.length?samples.reduce((total,n)=>total+n,0)/samples.length:0));
 const counts={ok:0,warn:0,error:0,unknown:0};
 if(valid)for(const account of unique(snapshot.accounts||[]))counts[accountState(account)]++;
 for(const [id,key] of [["nxGood","ok"],["nxWaiting","warn"],["nxErrors","error"]])setText($(id),valid?String(counts[key]).padStart(2,"0"):"—");
 $("nxUnknown").hidden=!counts.unknown;
 setText($("nxUnknown"),counts.unknown?counts.unknown+" sin verificar":"");
 if(!snapshot||networkOffline){
  for(const id of ["nxBeat","nxVps","nxOregon","nxAgent"])setText($(id),"—");
  $("nxAgent").removeAttribute("data-state");
 }
}
// The diagram has independent read-only feeds. Only an accepted reading can
// produce a delivery pulse. A re-render, tab selection or timer cannot do it.
let nxEpoch=-1,nxHttpEpoch=-1,nxReceived=0,nxHasDelta=false;
let nxHeartbeatError=false;
const nxIsOpen=s=>s==="ok"||s==="live";
const nxFresh=(stamp,now)=>stamp>0&&now>=stamp&&now-stamp<=60000;
function resetRoutes(){
 nxEpoch=nxHttpEpoch=-1;nxReceived=0;nxHasDelta=false;nxHeartbeatError=false;
 root.dataset.nexusSignal="off";stopFlowMotion();if(flowMapHost)flowMapHost.dataset.flowLive="false";flowCore("SIN LECTURA");flowReceiptAt.fill(0);
 for(let i=0;i<6;i++){flowMetric(i,"—","Sin muestra");root.dataset["n"+i]="unknown";const lane=flowGraphicLane(i);if(lane)lane.dataset.state="unknown";setText(flowGraphicText(i),"● SIN DATOS");}
}
function renderNexusRoutes(nodes){
 const enabled=visible()&&!networkOffline&&!accessDenied;
 const now=Date.now(),apiValid=enabled&&!failed&&nxHttpEpoch===networkEpoch&&nxFresh(lastHttpAt,now);
 const visualStates=nodes.map((n,i)=>!enabled?"unknown":i===3?(apiValid&&dbMs!==null?"ok":failed?"error":"unknown"):i===4?(apiValid?"ok":failed?"error":"unknown"):i===1?(liveStatus==="SUBSCRIBED"?"live":"unknown"):n[2]);
 const count=visualStates.filter(nxIsOpen).length;
 if(flowMapHost)flowMapHost.dataset.flowLive=String(enabled&&count>0);
 const ms=(v,dec=0)=>v!==null&&v!==undefined&&Number.isFinite(v)?v.toFixed(dec)+" ms":"—";
 const chosen=$("ocTrace").value;
 const rows=unique((snapshot?.accounts||[]).filter(a=>!chosen||a.id===chosen));
 const ping=monitorValue(rows,"ping_ms"," ms",180000);
 const rt=enabled&&liveStatus==="SUBSCRIBED"&&lastReceiveAt&&now-lastReceiveAt<60000?deliverySamples.at(-1):null;
 const heartbeatFresh=enabled&&!nxHeartbeatError&&vaHeartbeatReceivedAt&&now-vaHeartbeatReceivedAt<40000;
 flowMetric(0,nxIsOpen(visualStates[0])&&ping!=="Sin muestra reciente"?ping:"—","MT5: último ping informado por el terminal, máximo si hay varias cuentas; no es ejecución");
 flowMetric(2,heartbeatFresh?"HB "+ms(vaHeartbeatRtt):"—","VPS Miami: RTT del heartbeat OLFX Connect a Virginia; no es ping directo al VPS");
 flowMetric(5,nxIsOpen(visualStates[5])&&lastRenderMs!==null?"JS "+ms(lastRenderMs,2):"—","Portal: tiempo local del último render JavaScript");
 flowMetric(3,apiValid?"SQL "+ms(dbMs,1):"—","Database: duración SQL informada por API Virginia");
 flowMetric(4,apiValid?ms(lastRtt):"—","API Virginia: RTT de la última consulta real, no latencia de una orden");
 flowMetric(1,rt==null?"—":"~"+ms(rt),"Realtime: última estimación de entrega disponible, no ping WebSocket");
 flowCore(!enabled?"OFFLINE":apiValid?"RX · "+ms(lastRtt):count?"ENLACE ACTIVO":"SIN LECTURA");
 const errors=nodes.filter(n=>n[2]==="error").length;
 const signal=count?"on":"off";
 if(root.dataset.nexusSignal!==signal)root.dataset.nexusSignal=signal;
 setText($("nxTotal"),networkOffline?"Sin conexión":accessDenied?"Sin acceso":count+" / "+nodes.length+" activos");
 setText($("nxAuto"),errors?errors+(errors===1?" fallo":" fallos"):"Automático");
 $("nxAuto").dataset.state=errors?"error":"auto";
 for(let i=0;i<nodes.length;i++){
  const key="n"+i, status=enabled?nodes[i][2]:"unknown";
  if(root.dataset[key]!==status)root.dataset[key]=status;
  const visualStatus=visualStates[i];
  const lane=flowGraphicLane(i);if(lane){if(lane.dataset.state!==visualStatus)lane.dataset.state=visualStatus;const receipt=String(nxIsOpen(visualStatus)&&now-flowReceiptAt[i]<1400);if(lane.dataset.rx!==receipt)lane.dataset.rx=receipt;}
  const liveLabels={0:"CONNECT",2:"HEARTBEAT",5:"CLIENT",3:"VIRGINIA",4:"DIRECT",1:"STREAM"};
  setText(flowGraphicText(i),"● "+(nxIsOpen(visualStatus)?liveLabels[i]:({warn:"AVISO",error:"ERROR",unknown:"SIN DATOS"}[visualStatus]||"SIN DATOS")));
  if(i===4){const summary=mt5SyncPresentation(rows,enabled&&nodes[0][2]!=="unknown",status);setText($("flowSync"),summary.value);setText($("flowSyncState"),summary.detail);}
  if(i===2)setText($("flowInfra"),enabled?stateText[status]:"Sin verificar");
 }
 updateFlowMotion(visualStates,enabled);
}
function nxDelivery(i){
 if(!visible()||networkOffline||accessDenied||root.dataset.nexusSignal!=="on"||!nxIsOpen(root.dataset["n"+i]))return;
 const key="rx"+i;
 root.dataset[key]=String((Number(root.dataset[key])||0)+1);if(i===0||i===2||i===5)flashFlowReceipt(i);
}
function nxAccountReceipts(accounts,source){
 const choice=$("ocTrace").value;
 const synced=accounts.filter(a=>(!choice||choice===a.id)&&changedAccounts.has(a.id)&&accountState(a)==="ok");
 if(synced.length)nxDelivery(0);
 if(synced.some(a=>num(a.synced_deals)!==null||a.backfill_done===true))nxDelivery(4);
 if(source==="http"){nxDelivery(3);flashFlowReceipt(3);flashFlowReceipt(4);}else if(source==="realtime")flashFlowReceipt(1);
 nxDelivery(5);
}
function nxHeartbeatReceipts(agents,prior){
 const choice=$("ocTrace").value;
 const rows=agents.filter(a=>!choice||snapshot?.accounts.some(row=>row.id===choice&&row.agent_id===a.id));
 if(rows.some(a=>time(a.last_seen_at)>(prior.get(a.id)?.seen||0)))nxDelivery(1);
 if(rows.some(a=>time(a.monitor_sample?.at)>(prior.get(a.id)?.sample||0)&&monitorValue([a],"ram_pct"," %",90000)!=="Sin muestra reciente"))nxDelivery(2);
}
// Regional telemetry is passive: only requests and channel joins already made by the portal.
const regionalRows={Virginia:new Map(),Oregon:new Map()};
const regionalJoin={Virginia:new Map(),Oregon:new Map()};
let regionalOwner=null,regionalSecond=-1;
const regionalHosts={"ucmfiqvppsemplfarqme.supabase.co":"Virginia","xanhhfashgkyrvphprts.supabase.co":"Oregon"};
function regionalScope(){
 const owner=allowed()?currentUser.id:null;
 if(owner!==regionalOwner){regionalOwner=owner;for(const region of ["Virginia","Oregon"]){regionalRows[region].clear();regionalJoin[region].clear();}regionalSecond=-1;}
 return owner;
}
function regionalCategory(path){
 if(path.includes("/rpc/olfx_infrastructure_read_v5"))return "Monitor CPU/RAM · lectura RPC";
 if(path.includes("/rpc/olfx_infrastructure_read_v1"))return "Monitor infraestructura · SQL";
 if(path.includes("/functions/v1/olfx-infrastructure-monitor"))return "Monitor CPU/RAM · recolección Edge";
 if(path.startsWith("/auth/v1/"))return "Autenticación";
 if(path.startsWith("/storage/v1/"))return "Storage";
 if(/olfx_va_native_command_ticket|olfx_va_issue_read_ticket|olfx-command-ticket/.test(path))return "Tickets";
 if(/olfx_va_heartbeat/.test(path))return "Heartbeat";
 if(/olfx_va_command_shadow|olfx_command_(delta|fast|ultra)_snapshot|olfx-direct-transport/.test(path))return "API Command Center";
 if(/olfx_pool_|olfx_games_|olfx_game_presence/.test(path))return "OLFX Games";
 if(/olfx.challenge|rebate/.test(path))return "Challenge / Rebates";
 if(/olon_classes|olon_.*class/.test(path))return "Clases";
 if(/olon-own-connect|olon_own_|olon_mt_|olon_metaapi_/.test(path))return "MT5 / OLFX Connect";
 if(/olfx_chart|olfx_market_|gex|macro/.test(path))return "Market Data";
 if(path.startsWith("/functions/v1/")){const slug=path.split("/")[3];return /^[a-zA-Z0-9_-]{1,80}$/.test(slug||"")?"Edge · "+slug:"Edge · sin identificar";}
 if(path.startsWith("/rest/v1/"))return "API del portal";
 return null;
}
function recordRegionalResource(entry){
 if(!regionalScope()||!["fetch","xmlhttprequest"].includes(entry.initiatorType)||!Number.isFinite(entry.duration)||entry.duration<=0)return;
 let u;try{u=new URL(entry.name);}catch{return;}
 const region=regionalHosts[u.hostname],name=regionalCategory(u.pathname);if(!region||!name)return;
 const m=regionalRows[region],at=performance.timeOrigin+entry.responseEnd,old=m.get(name);
 if(!Number.isFinite(at)||at<=0||Date.now()-at>600000)return;
 const duration=Math.round(entry.duration),status=Number(entry.responseStatus)||null;
 m.set(name,{ms:duration,at,status,count:(old?.count||0)+1,errors:(old?.errors||0)+(status!==null&&status>=400?1:0)});
}
if(typeof PerformanceObserver==="function"){try{
 const observer=new PerformanceObserver(list=>{for(const entry of list.getEntries())recordRegionalResource(entry);});
 observer.observe({type:"resource",buffered:false});
 }catch{/* Browser does not expose resource timings; leave unmeasured. */}}
function observeRegionalJoin(region,name,callback){
 const started=performance.now(),owner=regionalScope();let measured=false;
 return (status,...rest)=>{
  if(!measured&&status==="SUBSCRIBED"){measured=true;if(owner&&regionalScope()===owner&&regionalJoin[region])regionalJoin[region].set(name,{ms:Math.round(performance.now()-started),at:Date.now()});}
  return callback?.(status,...rest);
 };
}
window.olfxRegionMonitor={observeJoin:observeRegionalJoin};
function regionMs(v){return v==null?"Sin muestra":Math.round(v)+" ms";}
function regionalChannelState(region){
 const client=region==="Virginia"?vaRealtimeClient:supabaseClient;
 if(!client)return {connected:false,count:0};
 try{return {connected:client.realtime?.isConnected?.()===true,count:(client.getChannels?.()||[]).length};}catch{return {connected:false,count:0};}
}
function renderRegionalTelemetry(){
 if(!visible()||!regionalScope())return;
 const second=Math.floor(Date.now()/1000);if(regionalSecond===second)return;regionalSecond=second;
 for(const region of ["Virginia","Oregon"]){
  const isVa=region==="Virginia",id=isVa?"nxRegionVa":"nxRegionOr",target=$(id);
  if(!target)continue;
  const conn=regionalChannelState(region),rows=regionalRows[region],joins=regionalJoin[region],now=Date.now();
  const recent=[...rows.entries()].filter(([,v])=>now-v.at<120000),count=recent.reduce((n,[,v])=>n+v.count,0);
  const headline=$(isVa?"nxRegionVaState":"nxRegionOrState");
  if(headline)setText(headline,networkOffline?"Sin conexión":conn.connected?conn.count+" canal(es) · WebSocket activo":recent.length?"HTTP observado":"Sin actividad reciente");
  const items=[];
  const add=(name,value,note="")=>items.push([name,value,note]);
  if(isVa){
   add("API Command Center",regionMs(lastRtt),lastHttpAt?(lastApiMode.includes("Ligera")?"RPC nativa · ligera":lastApiMode.includes("Delta")?"RPC nativa · delta":"RPC nativa · completa")+" · "+Math.max(0,Math.floor((now-lastHttpAt)/1000))+" s":"Aún sin lectura");
   add("Heartbeat OLFX Connect",regionMs(vaHeartbeatRtt),vaHeartbeatReceivedAt?"Última respuesta directa":"Sin confirmación");
   add("Tickets · autorización",regionMs(vaAuthMs),vaTicket?.auth_region==="Virginia"?"RPC nativa":"Última emisión registrada");
   const mt=mt5RegionSample;
   setText($("flowPush"),mt&&mt.owner===currentUser.id&&now-mt.at<120000?(mt.data.write_region||"Sin verificar"):"—");
   if(mt&&mt.owner===currentUser.id&&now-mt.at<120000){const age=Math.max(0,Math.floor((now-mt.at)/1000));add("MT5 / OLFX Connect",regionMs(mt.ms),(mt.data.source_kind==="native_tables"?"Lectura local Virginia":"Lectura administrativa Virginia")+" · "+mt.data.accounts.length+" cuentas · "+age+" s · reservas "+(mt.data.reservation_region||mt.data.write_region));}
   else add("MT5 / OLFX Connect","Sin muestra","Lectura administrativa Virginia pendiente");
  }
  const joined=[...joins.entries()].sort((a,b)=>b[1].at-a[1].at);
  add("WebSocket",conn.connected?(conn.count+" canal(es)"):"Sin conexión activa",conn.connected?"Estado del cliente regional":"No se abre una conexión de prueba");
  for(const [name,v] of joined)add("Suscripción · "+name,regionMs(v.ms),"Tiempo real de unión · hace "+Math.max(0,Math.floor((now-v.at)/1000))+" s");
  if(!joined.length)add("Tiempo de suscripción","Sin muestra","No es ping WebSocket");
  for(const [name,v] of [...rows.entries()].sort((a,b)=>b[1].at-a[1].at)){
   if(isVa&&["API Command Center","Heartbeat","Tickets","MT5 / OLFX Connect"].includes(name))continue;
   if(now-v.at>=600000)continue;
   const age=Math.max(0,Math.floor((now-v.at)/1000)),status=v.status===null?"Estado HTTP no expuesto":v.status>=400?"HTTP "+v.status:"HTTP "+v.status;
   add(name,regionMs(v.ms),status+" · "+age+" s"+(age>=120?" · anterior":"")+(name.startsWith("Edge · ")?" · "+v.count+" lecturas · "+v.errors+" errores HTTP observados":""));
  }
  if(!isVa&&!rows.size)add("API / otros servicios","Sin muestra","Sin solicitudes observadas en esta sesión");
  const sig=JSON.stringify(items);if(target.dataset.signature===sig)continue;target.dataset.signature=sig;
  // Reuse existing rows when only a measured value or its age changes.
  // Avoid rebuilding the entire live region table every second on mobile.
  const current=Array.from(target.children);
  if(current.length===items.length&&current.every((row,i)=>row.children.length===2&&row.children[0].children.length===2&&row.children[0].children[0].textContent===items[i][0])){
   items.forEach(([,value,note],i)=>{const row=current[i];setText(row.children[0].children[1],note);setText(row.children[1],value);});
  }else target.replaceChildren(...items.map(([name,value,note])=>{const row=el("div","","nx-region-row"),label=el("div",""),metric=el("strong",value);label.append(el("span",name),el("small",note));row.append(label,metric);return row;}));
 }
}
function renderNexusHealth(health,agent){
 if(!snapshot||networkOffline)return;
 const fields=new Map(health);
 setText($("nxBeat"),fields.get("RTT heartbeat"));
 setText($("nxAgent"),nxHeartbeatError?"Error de lectura":fields.get("Estado agente"));
 $("nxAgent").dataset.state=nxHeartbeatError?"error":agent.s;
 const clean=value=>value==="Sin muestra reciente"?"—":value;
 setText($("nxVps"),clean(fields.get("CPU VPS"))+" / "+clean(fields.get("RAM VPS")));
 const last=vaRouteSamples.Oregon.at(-1);
 setText($("nxOregon"),last==null?"Sin muestra":last+" ms");
}

function paintMatrix(){
 const running=visible()&&!networkOffline&&!failed&&!!snapshot,mode=failed||networkOffline?"error":running?"live":"idle";root.dataset.matrixRun=mode;$("ocMatrix").dataset.run=mode;
 const label=networkOffline?"● SIN CONEXIÓN":failed?"● ERROR DE CONSULTA":running?"● MONITOREO ACTIVO":"● SIN VERIFICAR";
 renderNexusSummary();
 $("ocMatrixBadge").textContent=label;$("ocConsoleState").textContent=failed||networkOffline?"ERROR":running?"LIVE / RX":"STANDBY";
 $("ocPolls").textContent=snapshot?String(pollCount).padStart(4,"0"):"—";setText($("ocRtt"),running&&lastRtt!==null&&nxFresh(lastHttpAt,Date.now())?lastRtt:"—");
 const max=Math.max(1,...samples),min=samples.length?Math.min(...samples):0;
 const visibleSamples=samples.slice(-12),chartMin=Math.min(50,...visibleSamples),chartMax=Math.max(150,...visibleSamples);
 const points=visibleSamples.map((v,i)=>[visibleSamples.length===1?460:460*i/(visibleSamples.length-1),135-120*(v-chartMin)/(chartMax-chartMin)]);
 const path=points.map((p,i)=>(i?"L":"M")+p.join(" ")).join(" ");
 $("ocWaveLine").setAttribute("d",path);$("ocWaveArea").setAttribute("d",points.length>1?path+" L460 140 L0 140 Z":"");
 const dot=$("ocWaveDot"),last=points[points.length-1];dot.setAttribute("visibility",last?"visible":"hidden");if(last){dot.setAttribute("cx",last[0]);dot.setAttribute("cy",last[1]);}
 $("ocWaveRange").textContent=samples.length?min+"–"+max+" ms · "+samples.length+" muestras":"Sin muestras";
 const logs=$("ocMatrixLogs");if(changedSection("logs",[matrixLogs,running]))logs.replaceChildren(...(matrixLogs.length?matrixLogs.map((r,i)=>{const row=el("div","","oc-console-row"+(i===0&&running?" oc-incoming":""));row.append(el("time",new Date(r.stamp).toLocaleTimeString("es-PR",{timeZone:"America/Puerto_Rico",hour12:false})),state(el("b",r.s==="error"?"ERR":r.s==="live"?"SYNC":"RX"),r.s),el("span",r.msg));return row}):[el("p","Esperando primera consulta…")]));
 const a=unique(snapshot?.accounts||[]),parts=snapshot?["MT5 "+a.length+" cuentas","LOTES HOY "+fmt(sum(a,"lots_today")),"SEMANA "+fmt(sum(a,"lots_week")),"MES "+fmt(sum(a,"lots_month")),"HISTÓRICO "+fmt(sum(a,"lots_total")),"DEALS "+fmt(sum(a,"synced_deals")),"API "+(lastRtt===null?"—":lastRtt+" ms")]:["Esperando datos verificados"];
 const key=parts.join("|");if(key!==busValue){busValue=key;const track=$("ocBus");track.replaceChildren();for(let i=0;i<2;i++){const group=el("div","","oc-bus-group");if(i)group.setAttribute("aria-hidden","true");for(const item of parts)group.append(el("span",item));track.append(group)}}
 tickMatrix();
}
/* Independent read-only infrastructure samples; never feed these into trading RTT. */
let infraOwner=null,infraNext=0,infraFlight=null,infraEpoch=0;
const infraCpuSamples=new Map(),infraHostSamples=new Map();
let infraHostNext=0;
let txBaseline=null,txLatestRate=null,txQueryFlight=null;
function txSample(data){
 const at=Date.parse(data?.sampled_at||""),reset=Date.parse(data?.stats_reset||""),total=num(data?.transactions),rollbacks=num(data?.rollbacks);
 return Number.isFinite(at)&&Number.isFinite(reset)&&Number.isSafeInteger(total)&&Number.isSafeInteger(rollbacks)&&rollbacks>=0&&total>=rollbacks?{at,reset,total,rollbacks}:null;
}
function txRate(old,sample){
 if(!old||!sample||sample.reset!==old.reset)return null;
 const seconds=(sample.at-old.at)/1000,delta=sample.total-old.total,rb=sample.rollbacks-old.rollbacks;
 if(seconds<10||seconds>300||delta<0||rb<0||rb>delta)return null;
 return {seconds,delta,rb,tps:delta/seconds,rpm:rb*60/seconds,pct:delta?100*rb/delta:null};
}

function txRows(data){
 const sample=txSample(data);if(!sample){txBaseline=null;txLatestRate=null;return [["Transaction Intelligence","Sin muestra","Contadores o reinicio de estadísticas no confirmados"]];}
 if(!txBaseline||sample.reset!==txBaseline.reset||sample.at<txBaseline.at||sample.total<txBaseline.total||sample.rollbacks<txBaseline.rollbacks||sample.at-txBaseline.at>300000){txBaseline=sample;txLatestRate=null;}
 else if(sample.at-txBaseline.at>=10000){txLatestRate=txRate(txBaseline,sample);txBaseline=sample;}
 const rate=txLatestRate,ratio=sample.total?100*sample.rollbacks/sample.total:null;
 const conn=num(data.connections),max=num(data.max_connections),usage=conn!==null&&max>0?100*conn/max:null;
 const flags=[];if(rate&&rate.delta>=20&&rate.pct!==null&&rate.pct>=5)flags.push("Rollbacks elevados (revisar)");
 if(usage!==null&&usage>=70)flags.push("Conexiones ≥70 %");
 const span=rate?"Ventana real: "+fmt(rate.seconds)+" s":"Esperando segunda lectura válida";
 return [["TRANSACTION INTELLIGENCE · V1",flags.length?"AVISO":rate?"Monitor activo":"Calculando",flags.join(" · ")||"Virginia · sin solicitudes adicionales para las tasas"],
 ["Transacciones confirmadas",fmt(sample.total-sample.rollbacks),"Commit acumulado · desde "+date(data.stats_reset)],
 ["Transacciones / segundo",rate?fmt(rate.tps):"Sin muestra",span],
 ["Transacciones / minuto",rate?fmt(rate.tps*60):"Sin muestra","Tasa equivalente · "+span],
 ["Transacciones / hora",rate?fmt(rate.tps*3600):"Sin muestra","Proyección de la tasa actual; no es un total histórico"],
 ["Rollbacks / minuto",rate?fmt(rate.rpm):"Sin muestra",span],
 ["Rollbacks · ventana",rate&&rate.pct!==null?fmt(rate.pct)+" %":"Sin muestra",rate?fmt(rate.rb)+" de "+fmt(rate.delta)+" transacciones; no equivale a errores":"Se necesitan dos muestras"],
 ["Rollbacks · acumulado",ratio===null?"Sin muestra":fmt(ratio)+" %","Desde el reinicio de estadísticas"],
 ["Carga de conexiones",usage===null?"Sin muestra":fmt(usage)+" %",usage!==null&&usage>=70?"Aviso operativo · revisar carga":"Umbral de aviso: 70 %"]];
}
function txQueryPanel(target){
 let panel=$("nxTxQueryPanel");if(panel)return;
 panel=el("section","","nx-region-note");panel.id="nxTxQueryPanel";
 const button=el("button","Analizar consultas SQL","adminSmallButton");button.type="button";
 const result=el("div","Consultas lentas, frecuentes y de mayor coste · análisis manual.","nx-region-note");
 result.setAttribute("aria-live","polite");panel.append(button,result);target.after(panel);
 button.addEventListener("click",async()=>{
  if(txQueryFlight||!infrastructureVisible()||networkOffline||paused)return;
  if(pending||vaHeartbeatFlight||vaTicketFlight||infraFlight||mt5RegionFlight||partnerMonitorFlight||wmFlight||startingLive){setText(result,"El monitor está ocupado. Intenta nuevamente en unos segundos.");return;}
  const owner=currentUser.id,epoch=infraEpoch,abort=new AbortController();txQueryFlight=abort;button.disabled=true;
  setText(result,"Consultando estadísticas acumuladas en Virginia…");
  const timer=setTimeout(()=>abort.abort(),10000);
  const valid=()=>!abort.signal.aborted&&infraEpoch===epoch&&infrastructureVisible()&&currentUser?.id===owner;
  try{
   const client=nativeVirginiaClient(),ses=await readNativeVirginiaSession(client,owner);
   if(!valid()||ses.error||ses.data?.session?.user?.id!==owner)throw Error("Sesión no disponible");
   const {data,error}=await client.rpc("olfx_transaction_queries_v1").abortSignal(abort.signal);
   if(!valid())return;
   if(error||!data||!Array.isArray(data.slow)||!Array.isArray(data.frequent)||!Array.isArray(data.costly))throw Error("Consulta no disponible");
   result.replaceChildren(el("p","Lectura "+date(data.sampled_at)+" · acumulado desde "+date(data.stats_reset)+" · mínimo 10 ejecuciones."));
   for(const [title,key] of [["Más lentas · promedio SQL","slow"],["Más repetidas · llamadas","frequent"],["Mayor tiempo SQL acumulado","costly"]]){
    result.append(el("strong",title));
    for(const q of data[key].slice(0,5)){
     const label=q.function_name||("Query ID "+q.query_id),row=el("div","","nx-region-row"),left=el("div","");
     left.append(el("span",label),el("small",fmt(q.calls)+" llamadas · "+fmt(q.total_ms/1000)+" s SQL acumulados"));
     row.append(left,el("strong",fmt(q.mean_ms)+" ms"));result.append(row);
    }
    if(!data[key].length)result.append(el("p","Sin muestras suficientes."));
   }
   result.append(el("p","Estadísticas SQL históricas; no son RTT ni identifican por sí solas errores. No se muestra el texto de las consultas."));
  }catch(e){if(infraEpoch===epoch&&currentUser?.id===owner)setText(result,"No se pudo completar el diagnóstico. Intenta nuevamente.");}
  finally{clearTimeout(timer);if(txQueryFlight===abort)txQueryFlight=null;button.disabled=false;}
 });
}
function resetInfrastructure(){
 infraEpoch++;infraFlight?.abort();infraFlight=null;infraOwner=null;infraNext=0;infraHostNext=0;infraCpuSamples.clear();infraHostSamples.clear();txBaseline=null;txLatestRate=null;txQueryFlight?.abort();txQueryFlight=null;$("nxTxQueryPanel")?.remove();
 for(const region of ["Va"]){const target=$("nxInfra"+region),state=$("nxInfra"+region+"State");if(target)target.replaceChildren(el("p","Esperando lectura autorizada…","nx-region-note"));if(state)setText(state,"Sin verificar");}
}
function infrastructureVisible(){const section=$("nxInfraPanel");return visible()&&section&&!section.closest("[hidden],.page.hidden");}
function infraMB(value){return num(value)===null?"No disponible":fmt(Number(value)/1000000)+" MB";}
function infraUse(value,limit){if(num(value)===null||!Number.isFinite(limit)||limit<=0)return "No disponible";const pct=100*Number(value)/limit;return fmt(pct)+" % · "+(pct>=95?"CRÍTICO":pct>=85?"ALTO":pct>=70?"AVISO":"Normal");}
function paintInfrastructure(region,data,ms,message,full=false){
 const suffix=region==="Virginia"?"Va":"Or",target=$("nxInfra"+suffix),state=$("nxInfra"+suffix+"State");if(!target||!state)return;
 setText(state,data?(data.host_source==="virginia_persisted_sample"?"Lectura regional V5":full?"Recolección Edge":"Lectura SQL")+" OK · "+ms+" ms":message);
 const items=[["Plan verificado","Free","Consulta administrativa 12 dic 2026; no se actualiza automáticamente"]];
 if(data){
  items.push(["Base de datos",infraMB(data.database_bytes),"Cuota Free: 500 MB por proyecto · "+infraUse(data.database_bytes,500000000)],
   ["Storage (objetos)",infraMB(data.storage_bytes),fmt(data.storage_objects)+" archivos · metadatos de objetos, no consumo facturado"],
   ["Conexiones PostgreSQL",fmt(data.connections)+" / "+fmt(data.max_connections),"Backends cliente directos · "+infraUse(data.connections,Number(data.max_connections))],
   ["Conexiones activas",fmt(data.active_connections),"Incluye esta consulta; no son sesiones de usuario"],
   ["Cache PostgreSQL",num(data.cache_hit_pct)===null?"No disponible":fmt(data.cache_hit_pct)+" %","Tasa de aciertos acumulada; no es RAM usada"],
   ["Transacciones",fmt(data.transactions),"Acumuladas desde reinicio de estadísticas"],
   ["Rollbacks",fmt(data.rollbacks),"Acumulados; no equivalen a errores HTTP"],
   ["Tablas públicas",fmt(data.public_tables),"Catálogo PostgreSQL"],
   ["Última lectura",date(data.sampled_at),"Hora Puerto Rico"]);
  if(region==="Virginia")items.push(...txRows(data));
 }
 if(full&&data?.monitor_timing){const t=data.monitor_timing;items.push(["Ruta de ejecución",t.edge_region||"No verificada","Región real informada por Edge"],["Tiempo interno SQL",num(t.sql_ms)===null?"Sin muestra":regionMs(t.sql_ms),"Autorización y consulta"],["Tiempo interno CPU/RAM",num(t.host_ms)===null?"Sin muestra":regionMs(t.host_ms),t.host_cache==="hit"?"Caché de telemetría":"Lectura de métricas del servidor"]);}
 if(data?.host_source==="virginia_persisted_sample")items.push(["Origen CPU/RAM","Virginia · muestra guardada",data.host_sampled_at?"Muestra real · hace "+Math.max(0,Math.floor((Date.now()-Date.parse(data.host_sampled_at))/1000))+" s":"Esperando recolección"]); 
 const memory=data?.host?.memory,cpu=data?.host?.cpu,at=Date.parse(data?.host_sampled_at||"");
 const old=infraCpuSamples.get(region);let cpuPct=old&&old.at===at?old.pct??null:null;
 if(cpu&&Number.isFinite(at)&&Number.isFinite(cpu.total)&&Number.isFinite(cpu.idle)&&Number.isInteger(cpu.cores)&&cpu.cores>0){
  if(old&&old.cores===cpu.cores&&at-old.at>=30000&&at-old.at<=300000){const all=cpu.total-old.total,idle=cpu.idle-old.idle;if(all>0&&idle>=0&&idle<=all)cpuPct=100*(1-idle/all);}
  infraCpuSamples.set(region,{...cpu,at,pct:cpuPct});
 }else infraCpuSamples.delete(region);
 items.push(["CPU Supabase",cpuPct===null?"Sin muestra":fmt(cpuPct)+" %",cpuPct===null?(cpu?"Necesita dos lecturas válidas":"Métrica no disponible"):"Actividad no idle entre muestras · "+infraUse(cpuPct,100)],["RAM Supabase",memory&&num(memory.used_bytes)!==null&&Number(memory.total_bytes)>0?infraUse(memory.used_bytes,memory.total_bytes):"No disponible",memory?infraMB(memory.used_bytes)+" / "+infraMB(memory.total_bytes)+" · Muestra hace "+Math.max(0,Math.floor((Date.now()-at)/1000))+" s":"Métrica no disponible"]);
 for(const name of ["Disco físico / IOPS","Edge Functions / consumo","API / errores globales","Egress / cuota facturada","WebSockets globales"])items.push([name,"No disponible","Requiere métricas de plataforma autorizadas"]);
 if(region==="Virginia"&&data)txQueryPanel(target);
 const current=Array.from(target.children);
 if(current.length===items.length&&current.every((row,i)=>row.children.length===2&&row.children[0].children.length===2&&row.children[0].children[0].textContent===items[i][0])){
  items.forEach(([,value,note],i)=>{const row=current[i];setText(row.children[0].children[1],note);setText(row.children[1],value);});
 }else target.replaceChildren(...items.map(([label,value,note])=>{const row=el("div","","nx-region-row"),left=el("div",""),metric=el("strong",value);left.append(el("span",label),el("small",note));row.append(left,metric);return row;}));
}
async function tickInfrastructure(){
 if(!infrastructureVisible())return;
 const owner=currentUser.id;
 if(infraOwner!==owner){resetInfrastructure();infraOwner=owner;}
 if(infraFlight||mt5RegionFlight||networkOffline||Date.now()<infraNext||!auxiliaryReadAllowed())return;
 infraNext=Date.now()+(latencyProtection()?120000:60000);
 const abort=new AbortController(),epoch=infraEpoch;infraFlight=abort;
 const timeout=setTimeout(()=>abort.abort(),12000);
 const valid=()=>epoch===infraEpoch&&infrastructureVisible()&&currentUser.id===owner;
 async function read(region,client){
  try{
   if(!client)throw Error("Sesión regional pendiente");
   const session=await readNativeVirginiaSession(client,owner);
   if(session.error||session.data?.session?.user?.id!==owner||!session.data.session.access_token)throw Error("Inicia sesión nuevamente");
   if(!valid()||abort.signal.aborted)return;
   const start=performance.now();
   let {data,error}=await client.rpc("olfx_infrastructure_read_v5").abortSignal(abort.signal);
   if(error||!data||num(data.database_bytes)===null||!data.sampled_at)throw Error("Lectura no autorizada o no disponible");
   if(!valid()||abort.signal.aborted)return;
   const savedAt=Date.parse(data.host_sampled_at||"");
   const local=infraHostSamples.get(region);
   if(!data.host&&local&&Date.now()-Date.parse(local.host_sampled_at)<180000)data={...data,...local,host_source:"virginia_collector_fallback"};
   paintInfrastructure(region,data,Math.round(performance.now()-start),"",false);
   // Read the authorized persisted telemetry first. Collection is an independent
   // measured request; never report its latency as the RPC latency.
   if(Date.now()>=infraHostNext&&(!Number.isFinite(savedAt)||Date.now()-savedAt>=90000)){
    infraHostNext=Date.now()+(latencyProtection()?120000:60000);
    const collected=await client.functions.invoke("olfx-infrastructure-monitor",{region:"us-east-1",body:{},signal:abort.signal,headers:{Authorization:"Bearer "+session.data.session.access_token}});
    if(!valid()||abort.signal.aborted)return;
    if(!collected.error&&collected.data?.monitor_timing?.persisted){
     // Read a new actual database response after successful persistence.
     infraNext=Math.min(infraNext,Date.now()+1000);
    }else if(!collected.error&&collected.data?.host&&collected.data?.sampled_at){
     // Preserve actual readings if persistence is temporarily unavailable; identify collector timing separately.
     infraHostSamples.set(region,{host:collected.data.host,host_sampled_at:collected.data.host_sampled_at});
    }
   }
  }catch(e){if(valid())paintInfrastructure(region,null,null,abort.signal.aborted?"Tiempo agotado":String(e.message||"Sin lectura"));}
 }
 try{await read("Virginia",nativeVirginiaClient());}
 finally{clearTimeout(timeout);if(infraFlight===abort)infraFlight=null;}
}

// Actual Virginia MT5 administration read, not a synthetic ping or production-writer claim.
let mt5RegionEpoch=0,mt5RegionSample=null,mt5RegionNext=0,mt5RegionFlight=null;
async function readMt5VirginiaStatus({reuse=false}={}){
 if(!allowed())throw Error("Acceso administrativo requerido");
 const owner=currentUser.id,epoch=mt5RegionEpoch;
 if(mt5RegionFlight?.owner===owner)return mt5RegionFlight.promise;
 if(reuse&&mt5RegionSample?.owner===owner&&Date.now()-mt5RegionSample.at<5000)return mt5RegionSample.data;
 const client=nativeVirginiaClient();
 if(!client)throw Error("Inicia sesión de nuevo para activar Virginia");
 const promise=(async()=>{
  const {data:session,error:authError}=await client.auth.getSession();
  if(authError||session?.session?.user?.id!==owner)throw Error("Sesión Virginia no disponible");
  const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),8000);
  try{
   const start=performance.now();
   const {data,error}=await client.rpc("olon_mt_connect_status_va").abortSignal(abort.signal);
   if(error||data?.region!=="Virginia"||!Array.isArray(data.accounts)||!Array.isArray(data.agents)||!data.source_at)throw Error("Lectura MT5 Virginia no disponible");
   if(!allowed()||currentUser.id!==owner||epoch!==mt5RegionEpoch)throw Error("Sesión modificada");
   mt5RegionSample={owner,at:Date.now(),ms:Math.round(performance.now()-start),data};
   return data;
  }finally{clearTimeout(timer);}
 })();
 mt5RegionFlight={owner,promise};
 try{return await promise;}finally{if(mt5RegionFlight?.promise===promise)mt5RegionFlight=null;}
}
// Keep the native student read scope separate from the admin monitor.
async function studentMt5ReadClient(){
 const u=typeof currentUser!=="undefined"?currentUser:null;
 if(u?.role!=="student"||u.status!=="active")return null;
 const c=nativeVirginiaClient();if(!c)return null;
 const {data,error}=await c.auth.getSession();
 if(error||data?.session?.user?.id!==u.id||!data.session.access_token||currentUser?.id!==u.id)return null;
 return c;
}
const mt5StudentReadNames=new Set(["olfx_student_ledger_snapshot","olfx_live_calendar_revision","olon_student_rank"]);
const mt5StudentReads=new Map();
async function readMt5StudentRpc(name,args){
 if(!mt5StudentReadNames.has(name))throw Error("RPC MT5 no autorizado");
 const owner=typeof currentUser!=="undefined"?currentUser?.id:null;
 if(!owner||currentUser.role!=="student"||currentUser.status!=="active")throw Error("Sesión de estudiante requerida");
 const c=await studentMt5ReadClient();
 if(currentUser?.id!==owner||currentUser.role!=="student"||currentUser.status!=="active")throw Error("Sesión modificada");
 const region=c?"Virginia":"Oregon · sesión anterior",key=JSON.stringify([owner,region,name,args||{}]);
 if(mt5StudentReads.has(key))return mt5StudentReads.get(key);
 // Coalesce identical in-flight reads only; never cache account data after completion.
 const request=(async()=>{
  const result=await (c||supabaseClient).rpc(name,args||{});
  if(currentUser?.id!==owner||currentUser.role!=="student"||currentUser.status!=="active")throw Error("Sesión modificada");
  return {...result,region};
 })();
 mt5StudentReads.set(key,request);
 try{return await request;}finally{if(mt5StudentReads.get(key)===request)mt5StudentReads.delete(key);}
}
// TOP LOTS reads verified Virginia data with the user's existing authenticated portal session.
let topLotsFlight=null;
function topLotsSessionRequired(){
 const error=new Error("Sesión del portal requerida");error.code="PORTAL_SESSION_REQUIRED";return error;
}
async function readTopLots(){
 const u=typeof currentUser!=="undefined"?currentUser:null;
 if(!u||u.status!=="active"||!(allowed()||u.role==="student"))throw topLotsSessionRequired();
 const owner=u.id,role=u.role;
 if(topLotsFlight?.owner===owner&&topLotsFlight.role===role)return topLotsFlight.promise;
 const promise=(async()=>{
  const {data,error}=await supabaseClient.auth.getSession();
  const session=data?.session;
  if(error||session?.user?.id!==owner||!session.access_token||currentUser?.id!==owner)throw topLotsSessionRequired();
  const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),11000);
  try{
   const response=await fetch("https://ucmfiqvppsemplfarqme.supabase.co/functions/v1/olfx-top-lots-portal",{method:"POST",headers:{Authorization:"Bearer "+session.access_token,apikey:"sb_publishable_gZC8qPFG7IT99xU_kGRGlw_oO2410vE","Content-Type":"application/json"},body:"{}",signal:abort.signal});
   if(currentUser?.id!==owner||currentUser.role!==role||currentUser.status!=="active")throw topLotsSessionRequired();
   if(response.status===401||response.status===403)throw topLotsSessionRequired();
   if(!response.ok)throw Error("Virginia no disponible");
   const payload=await response.json();
   if(currentUser?.id!==owner||currentUser.role!==role||currentUser.status!=="active")throw topLotsSessionRequired();
   if(payload?.region!=="Virginia"||payload.admin!==allowed()||!payload.periods)throw Error("Respuesta Virginia inválida");
   return payload;
  }finally{clearTimeout(timer);}
 })();
 topLotsFlight={owner,role,promise};
 try{return await promise;}finally{if(topLotsFlight?.promise===promise)topLotsFlight=null;}
}
async function readStudentAccountStatus(){
 const owner=typeof currentUser!=="undefined"?currentUser?.id:null;
 if(!owner||currentUser.role!=="student"||currentUser.status!=="active")throw Error("Sesión de estudiante requerida");
 const client=await studentMt5ReadClient();
 if(currentUser?.id!==owner||currentUser.role!=="student"||currentUser.status!=="active")throw Error("Sesión modificada");
 if(!client)return null;
 const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),12000);
 try{
  const {data,error}=await client.functions.invoke("olon-own-connect",{body:{action:"status"},signal:abort.signal});
  if(currentUser?.id!==owner||currentUser.role!=="student"||currentUser.status!=="active")throw Error("Sesión modificada");
  if(error||data?.error||!Array.isArray(data?.accounts))throw Error("No se pudo verificar el saldo en Virginia");
  return data;
 }finally{clearTimeout(timer);}
}
window.olfxVirginiaMt5={readAdminStatus:readMt5VirginiaStatus,readStudentRpc:readMt5StudentRpc,readTopLots,readStudentAccountStatus};
function tickMt5Region(){
 if(!infrastructureVisible()||networkOffline||mt5RegionFlight||infraFlight||!auxiliaryReadAllowed()||Date.now()<mt5RegionNext)return;
 mt5RegionNext=Date.now()+60000;
 void readMt5VirginiaStatus({reuse:true}).catch(()=>{if(allowed()&&mt5RegionSample?.owner!==currentUser.id)mt5RegionSample=null;});
}

function auxiliaryWindow({hasSnapshot,busy,heartbeatBusy,ticketBusy,now,nextQuery,nextHeartbeat}){
 return hasSnapshot&&!busy&&!heartbeatBusy&&!ticketBusy&&nextQuery>now+2500&&nextHeartbeat>now+2500;
}
function auxiliaryReadAllowed(){
 return !txQueryFlight&&!partnerMonitorFlight&&!startingLive&&liveStatus!=="CONNECTING"&&auxiliaryWindow({hasSnapshot:!!snapshot,busy:pending,heartbeatBusy:!!vaHeartbeatFlight,ticketBusy:!!vaTicketFlight,now:Date.now(),nextQuery:nextAt,nextHeartbeat:vaHeartbeatNext});
}
// Prioritize the first real network response over secondary UI work.
// Bound the deferral to two seconds so slow requests never freeze diagnostics.
function deferSecondaryPaint({busy,started,now}){return busy&&now>=started&&now-started<2000;}
function secondaryPaintDeferred(now=Date.now()){return deferSecondaryPaint({busy:pending,started:lastStarted,now});}
let lastMatrixTelemetry=0,lastMaintenanceTick=0;

/* Windows maintenance telemetry: administrator-only, single latest report. */
let wmOwner=null,wmNext=0,wmFlight=false,wmData=null,wmError=false,wmPanel=null,wmRequestBusy=false,wmEventsKey=null,wmEventsFlight=null;
function wmRender(){
 const host=coreMapView?.maintenanceHost; if(!host)return;
 if(!wmPanel){
  const panel=document.createElement("section");panel.className="core-detail";panel.style.cssText="display:grid;gap:8px;padding:14px;border:1px solid #26343b;margin:12px 0;background:#000;color:#c3d2da;border-radius:5px";
  const title=document.createElement("strong");title.textContent="OLFX MAINTENANCE MONITOR · VPS";panel.append(title);
  const status=document.createElement("strong");status.dataset.wmStatus="";status.setAttribute("aria-live","polite");panel.append(status);
  const timer=document.createElement("div");timer.style.cssText="padding:12px;border:1px solid #26343b;border-radius:4px;background:#080d10;display:grid;gap:4px";
  const timerLabel=document.createElement("span");timerLabel.textContent="PRÓXIMO ESCANEO AUTOMÁTICO";timer.append(timerLabel);
  const clock=document.createElement("strong");clock.dataset.wmCountdown="";clock.style.cssText="font:700 28px/1.3 ui-monospace,monospace;font-variant-numeric:tabular-nums;color:#bdf4ff";clock.textContent="--:--:--";timer.append(clock);
  const detail=document.createElement("span");detail.dataset.wmSchedule="";timer.append(detail);
  const requestState=document.createElement("span");requestState.dataset.wmRequestState="";requestState.setAttribute("aria-live","polite");timer.append(requestState);
  const progressLabel=document.createElement("span");progressLabel.dataset.wmProgressLabel="";progressLabel.textContent="PROGRESO DEL MANTENIMIENTO MANUAL · —";timer.append(progressLabel);
  const progress=document.createElement("progress");progress.dataset.wmProgress="";progress.max=100;progress.value=0;progress.setAttribute("aria-label","Etapas del mantenimiento manual completadas");progress.style.cssText="width:100%;height:9px;accent-color:#68e4a8";timer.append(progress);
  const phase=document.createElement("small");phase.dataset.wmPhase="";phase.textContent="Esperando solicitud";timer.append(phase);panel.append(timer);
  const body=document.createElement("div");body.dataset.wmBody="";body.style.cssText="display:grid;gap:5px;font:11px/1.5 ui-monospace,monospace";panel.append(body);
  const buttons=document.createElement("div");buttons.style.cssText="display:flex;gap:8px;flex-wrap:wrap";
  for(const [name,fn] of [["Actualizar",()=>{wmNext=0;void wmTick();}],["Vincular VPS",()=>void wmPair()]]){const b=document.createElement("button");b.type="button";b.textContent=name;b.style.cssText="background:#080e12;color:#d2edf4;border:1px solid #33464f;border-radius:4px;padding:7px 12px;cursor:pointer";b.addEventListener("click",fn);buttons.append(b);}
  const scan=document.createElement("button");scan.type="button";scan.dataset.wmScan="";scan.textContent="Escanear ahora";scan.style.cssText="background:#112b26;color:#b8f5d9;border:1px solid #33775a;border-radius:4px;padding:7px 12px;cursor:pointer";scan.addEventListener("click",()=>void wmRequest());buttons.prepend(scan);
  panel.append(buttons);
  const events=document.createElement("details");events.dataset.wmEvents="";events.style.cssText="border-top:1px solid #26343b;padding-top:10px";
  const eventTitle=document.createElement("summary");eventTitle.textContent="EVENTOS DE WINDOWS · VER DETALLES";eventTitle.style.cssText="cursor:pointer;color:#bdf4ff;font-weight:700;padding:6px 0";events.append(eventTitle);
  const eventBody=document.createElement("div");eventBody.dataset.wmEventsBody="";eventBody.style.cssText="display:grid;gap:8px;padding:8px 0;max-height:460px;overflow:auto";events.append(eventBody);
  events.addEventListener("toggle",()=>{if(events.open){wmEventsKey=null;void wmLoadEvents();}});panel.append(events);host.append(panel);wmPanel=panel;
 }
 const active=!!(coreMapView?.maintenance&&allowed()&&visible()&&currentUser?.id===wmOwner);
 wmPanel.hidden=!active;wmPanel.style.display=active?"grid":"none";
 const body=wmPanel.querySelector("[data-wm-body]"),status=wmPanel.querySelector("[data-wm-status]");
 if(!active){body.replaceChildren();const events=wmPanel.querySelector("[data-wm-events]");events.open=false;events.querySelector("[data-wm-events-body]").replaceChildren();wmEventsKey=null;return;}
 const d=wmData,r=d?.report;
 const workerAge=Date.now()-Date.parse(d?.worker_seen_at||"");
 const workerFresh=Number.isFinite(workerAge)&&workerAge>=-300000&&workerAge<180000;
 const next=Date.parse(d?.next_scan_at||"");
 const remaining=Math.max(0,Math.ceil((next-Date.now())/1000));
 const clock=wmPanel.querySelector("[data-wm-countdown]"),schedule=wmPanel.querySelector("[data-wm-schedule]"),request=wmPanel.querySelector("[data-wm-request-state]"),scan=wmPanel.querySelector("[data-wm-scan]");
 const formatClock=n=>[Math.floor(n/3600),Math.floor(n%3600/60),n%60].map(x=>String(x).padStart(2,"0")).join(":");
 setText(clock,Number.isFinite(next)&&!wmError&&workerFresh?formatClock(remaining):"--:--:--");
 setText(schedule,Number.isFinite(next)?new Date(next).toLocaleString("es-PR",{timeZone:"America/Puerto_Rico"})+" · hora PR"+(workerFresh?"":" · última programación sin confirmar"):"Horario de Windows pendiente de confirmar");
 const labels={pending:"SOLICITADO · esperando al VPS",running:"ESCANEO EN EJECUCIÓN · esperando resultado",completed:"ESCANEO MANUAL COMPLETADO",review:"ESCANEO MANUAL · revisar informe",failed:"ESCANEO NO COMPLETADO",deferred:"APLAZADO POR CARGA",expired:"SOLICITUD VENCIDA",unverified:"SIN CONFIRMACIÓN FINAL · revisar VPS"};
 setText(request,labels[d?.scan_state]|| (workerFresh?"VPS conectado · comprobación cada minuto":"VPS sin confirmación reciente"));
 request.style.color=d?.scan_state==="completed"?"#68e4a8":d?.scan_state==="failed"?"#ff879a":"#e7be74";
 const progress=wmPanel.querySelector("[data-wm-progress]"),progressLabel=wmPanel.querySelector("[data-wm-progress-label]"),phase=wmPanel.querySelector("[data-wm-phase]");
 const stage=Number.isInteger(d?.progress_stage)&&d.progress_stage>=0&&d.progress_stage<=4?d.progress_stage:null;
 const sc=d?.scan_state, busy=sc==="pending"||sc==="running";
 const pctStage=wmError?null:sc==="pending"?0:stage!==null?stage*25:sc==="completed"?100:null;
 const pLabel=pctStage===null?"—":pctStage+"%";
 setText(progressLabel,"PROGRESO POR ETAPAS · "+pLabel);
 if(sc==="running"&&stage===null&&!wmError){progress.removeAttribute("value");}else if(progress.value!==(pctStage??0)||!progress.hasAttribute("value"))progress.value=pctStage??0;
 progress.setAttribute("aria-valuetext",pctStage===null?"Sin porcentaje confirmado":pLabel+" de etapas del mantenimiento");
 const phases=["Preparando diagnóstico","Actualizando firmas","Escaneando con Defender","Verificando y enviando informe","Informe recibido en Virginia"];
 const terminal={completed:"Escaneo completado y resultado confirmado.",review:"Finalizado con observaciones; revisa el informe.",failed:"Escaneo no completado.",deferred:"Aplazado por carga del servidor.",expired:"Solicitud vencida.",unverified:"Sin confirmación final."};
 const phaseText=wmError?"Lectura no disponible":sc==="pending"?"Esperando recepción del VPS":sc==="running"?(stage===null?"En ejecución · esperando telemetría V1.3":phases[stage]+(stage===2?" · Defender no informa porcentaje de archivos":"")):terminal[sc]||"Esperando solicitud";
 setText(phase,phaseText+(busy&&d?.progress_at?" · "+new Date(d.progress_at).toLocaleTimeString("es-PR",{timeZone:"America/Puerto_Rico"}):""));
 const cooldown=Date.now()-Date.parse(d?.scan_requested_at||"")<120000;
 scan.disabled=wmRequestBusy||wmError||!workerFresh||cooldown||["pending","running","unverified"].includes(d?.scan_state);
 scan.style.opacity=scan.disabled?".45":"1";
 setText(scan,wmRequestBusy?"Enviando…":d?.scan_state==="running"?"Escaneando…":d?.scan_state==="pending"?"Solicitud enviada":"Escanear ahora");
 const age=r?.finished_at?Date.now()-Date.parse(r.finished_at):NaN;
 const fresh=Number.isFinite(age)&&age>=-300000&&age<=26*3600000;
 const issues=Array.isArray(r?.warnings)?r.warnings:[];
 const label=wmError?"LECTURA NO DISPONIBLE":!d?"ESPERANDO LECTURA":!d.paired?"VPS SIN VINCULAR":!r?"ESPERANDO PRIMER INFORME":!fresh?"INFORME VENCIDO":r.active_threats>0?"AMENAZA ACTIVA":r.state==="completed_with_review"||issues.length||r.active_threats!==0||r.antivirus!==true||r.realtime!==true||r.scan_state!=="ok"?"REVISAR":"DIAGNÓSTICO Y ESCANEO REPORTADOS";
 status.textContent=label;status.style.color=label==="DIAGNÓSTICO Y ESCANEO REPORTADOS"?"#68e4a8":label==="AMENAZA ACTIVA"?"#ff879a":"#e7be74";
 const val=x=>x===null||x===undefined?"Sin verificar":String(x);
 const pct=x=>typeof x==="number"?x+" %":"Sin verificar";
 const yes=x=>x===true?"Activo":x===false?"Desactivado":"Sin verificar";
 const lines=r?[
 "Último diagnóstico: "+val(r.finished_at),"Recibido en Virginia: "+val(d.received_at),
 "CPU: "+pct(r.cpu_percent)+" · RAM: "+pct(r.ram_percent)+" · Disco: "+pct(r.disk_percent),
 "Defender: "+yes(r.antivirus)+" · Protección en tiempo real: "+yes(r.realtime),
 "Amenazas activas: "+val(r.active_threats)+" · Firmas (días): "+val(r.signature_age),
 "Escaneo: "+val(r.scan_state)+" · Actualización de firmas: "+val(r.signature_update),
 "Duración del escaneo (s): "+val(r.scan_seconds)+" · Fin del último escaneo rápido: "+val(r.quick_scan_end),
 "Versión de firmas: "+val(r.signature_version),
 "Eventos críticos/error Windows (24 h; verificar cobertura): "+val(r.windows_events),
 "CORE: "+val(r.core_state)+" · Agentes: "+val(r.agents_running)+"/"+val(r.agents_registered),
 "Advertencias: "+issues.length,...issues.slice(0,15).map(x=>"• "+String(x)),
 "Informe periódico · no equivale a vigilancia antivirus en directo."
 ]:["Vincula el Python para recibir métricas reales. No se mostrarán datos simulados."];
 const signature=JSON.stringify(lines);if(body.dataset.signature!==signature||!body.childNodes.length){body.dataset.signature=signature;body.replaceChildren(...lines.map(x=>{const t=document.createElement("span");t.textContent=x;return t;}));}
 const ev=wmPanel.querySelector("[data-wm-events]");if(ev.open)void wmLoadEvents();
}
async function wmLoadEvents(){
 if(!wmPanel||!coreMapView?.maintenance||!allowed()||!visible()||currentUser?.id!==wmOwner)return;
 const details=wmPanel.querySelector("[data-wm-events]"),body=details.querySelector("[data-wm-events-body]");
 if(!details.open)return;
 const owner=currentUser.id,stamp=wmData?.report?.finished_at||"",key=owner+"|"+stamp+"|"+Boolean(wmData?.report?.event_details_available);
 if(wmEventsKey===key||wmEventsFlight)return;
 wmEventsKey=key;
 const line=(txt,parent=body)=>{const n=document.createElement("div");n.textContent=txt;parent.append(n);return n;};
 body.replaceChildren();
 if(!wmData?.report?.event_details_available){line("El último informe aún no incluye detalles. Actualiza el agente a V1.4 y ejecuta un diagnóstico.");return;}
 line("Consultando informe en Virginia…");
 const flight={key};wmEventsFlight=flight;
 try{
  const client=nativeVirginiaClient(),ses=await readNativeVirginiaSession(client,owner);
  if(ses.error||ses.data?.session?.user?.id!==owner)throw Error("Session");
  const {data,error}=await client.rpc("olfx_maintenance_events_v4");
  if(error)throw Error("Read");
  if(!allowed()||!visible()||!coreMapView?.maintenance||!details.open||currentUser?.id!==owner||wmData?.report?.finished_at!==stamp)return;
  body.replaceChildren();const d=data?.details;if(!d||data.finished_at!==stamp){line("Detalle no disponible para este informe.");return;}
  const datePR=t=>t&&Number.isFinite(Date.parse(t))?new Date(t).toLocaleString("es-PR",{timeZone:"America/Puerto_Rico"}):"Sin fecha";
  line("CRÍTICOS: "+d.critical+" · ERRORES: "+d.errors+" · REGISTROS: "+d.total+" · GRUPOS: "+d.groups_total).style.color="#bdf4ff";
  line(d.complete?"Cobertura de los canales consultados: completa":"Cobertura parcial: consultar límites y canales no disponibles").style.color=d.complete?"#68e4a8":"#e7be74";
  for(const c of (Array.isArray(d.coverage)?d.coverage:[])){line(String(c.Log)+" · "+c.Captured+" · "+(c.State==="ok"?(c.Limited?"límite alcanzado":"consultado"):"no disponible"));}
  if(d.groups_omitted>0)line("Grupos omitidos del portal: "+d.groups_omitted+" · disponibles en el reporte local.").style.color="#e7be74";
  for(const g of (Array.isArray(d.groups)?d.groups:[])){
   const group=document.createElement("details");group.style.cssText="padding:9px;border:1px solid #26343b;border-radius:4px;overflow-wrap:anywhere";const title=document.createElement("summary");title.style.cssText="cursor:pointer;font-weight:700";title.style.color=g.level===1?"#ff879a":"#e7be74";title.textContent=(g.level===1?"CRÍTICO":"ERROR")+" · "+g.provider+" · ID "+g.event_id+" · "+g.count+" eventos";group.append(title);
   line("Registro: "+g.log,group);line("Primero: "+datePR(g.first_at)+" · Último: "+datePR(g.last_at),group);
   const msg=line("Último mensaje (resumido y con datos sensibles filtrados): "+(g.message||"Windows no proporcionó descripción"),group);msg.style.whiteSpace="pre-wrap";body.append(group);
  }
  if(!d.total)line("Sin eventos críticos o de error en los canales consultados.");
  line("Cada ocurrencia capturada y su mensaje original se conservan en report.json del VPS (mensajes largos limitados).");
 }catch(e){if(allowed()&&visible()&&currentUser?.id===owner&&details.open){body.replaceChildren();line("No se pudo leer el detalle. Cierra y vuelve a abrir esta sección para reintentar.");}}
 finally{if(wmEventsFlight===flight)wmEventsFlight=null;if(!allowed()||!visible()||!details.open||currentUser?.id!==owner)wmEventsKey=null;}
}
async function wmRequest(){
 if(wmRequestBusy||!allowed()||!visible()||!currentUser?.id)return;
 if(!window.confirm("Solicitar un escaneo rápido de Microsoft Defender en el VPS?"))return;
 const owner=currentUser.id;wmRequestBusy=true;wmRender();
 try{
  const client=nativeVirginiaClient(),ses=await readNativeVirginiaSession(client,owner);
  if(ses.error||ses.data?.session?.user?.id!==owner||!allowed()||!visible()||currentUser?.id!==owner)throw Error("Session");
  const {data,error}=await client.rpc("olfx_maintenance_request_scan_v2");
  if(error||data!==true)throw Error("Not accepted");
  if(wmOwner===owner&&currentUser?.id===owner&&wmData)wmData={...wmData,scan_state:"pending",progress_stage:null,progress_at:null,scan_requested_at:new Date().toISOString()};
 }catch(e){window.alert("Solicitud no confirmada. Actualiza el monitor antes de volver a intentar.");}
 finally{wmRequestBusy=false;wmNext=0;wmRender();void wmTick();}
}
async function wmPair(){
 if(!allowed()||!visible()||!currentUser?.id)return;
 if(!window.confirm("Generar nueva clave de envío del VPS? La clave anterior dejará de funcionar."))return;
 const owner=currentUser.id,client=nativeVirginiaClient();
 try{
  const ses=await readNativeVirginiaSession(client,owner);if(ses.error||ses.data?.session?.user?.id!==owner)throw Error("Sesión no válida");
  if(!allowed()||!visible()||currentUser?.id!==owner)return;
  const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,"0")).join("");
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token))),x=>x.toString(16).padStart(2,"0")).join("");
  const {data,error}=await client.rpc("olfx_maintenance_pair_v1",{p_hash:hash});
  if(error||data!==true)throw Error("No se pudo vincular");
  if(!allowed()||!visible()||currentUser?.id!==owner)return;
  window.prompt("Copia esta clave de envío y pégala únicamente en el Python del VPS (comando pair). No la compartas.",token);
  wmNext=0;wmData=null;void wmTick();
 }catch(e){window.alert("No se pudo vincular el monitor. Verifica tu sesión administrativa.");}
}
async function wmTick(){
 const owner=allowed()&&visible()&&!document.hidden?currentUser?.id:null;
 if(owner!==wmOwner){wmOwner=owner;wmData=null;wmNext=0;wmError=false;}
 wmRender();
 if(!owner||!coreMapView?.maintenance||wmFlight||Date.now()<wmNext||networkOffline||!auxiliaryReadAllowed()||infraFlight||mt5RegionFlight)return;
 wmNext=Date.now()+(["pending","running"].includes(wmData?.scan_state)?15000:60000);wmFlight=true;
 const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),12000);
 try{const client=nativeVirginiaClient();const ses=await readNativeVirginiaSession(client,owner);if(ses.error||ses.data?.session?.user?.id!==owner)throw Error("Session");
  if(!allowed()||!visible()||currentUser?.id!==owner)return;
  const {data,error}=await client.rpc("olfx_maintenance_read_v1").abortSignal(abort.signal);
  if(error||!data)throw Error("Read");
  if(wmOwner===owner&&currentUser?.id===owner){wmData=data;wmError=false;}
 }catch(e){if(wmOwner===owner){wmError=true;wmData=null;}}
 finally{clearTimeout(timer);wmFlight=false;wmRender();}
}

function tickMatrix(){if(!allowed()||!visible())return;const now=Date.now();if(prioritizeFirstSnapshot(!!snapshot,pending,lastStarted,now))return;if(now-lastMaintenanceTick>=1000){lastMaintenanceTick=now;void wmTick();}if(now-lastMatrixTelemetry>=(latencyProtection(now)?2000:1000)&&!secondaryPaintDeferred(now)){lastMatrixTelemetry=now;updateNexusClock();renderRegionalTelemetry();}void tickInfrastructure();tickMt5Region();const mode=networkOffline?"—":pending?"RX…":nextAt?String(Math.max(0,Math.ceil((nextAt-Date.now())/1000))).padStart(2,"0")+"s":"—";if($("ocNext").textContent!==mode)$("ocNext").textContent=mode;}
// The heartbeat is read from Virginia only, never from the Oregon account snapshot.
let vaHeartbeatAgents=[],vaHeartbeatOwner=null,vaHeartbeatReceivedAt=0,vaHeartbeatNext=0,vaHeartbeatFlight=null,vaHeartbeatRtt=null;
let vaServiceAgents=[],vaServiceServerAt=0,vaServiceReceivedMono=null;
function serviceAgentStates(confirmed,serverNow,mt5,services,rtt){
 const unknown=(key,label,kind)=>({key,label,kind,state:"unknown",ms:null,seen:null});
 const rows=[unknown("mt5","MT5","RTT HB"),unknown("data_engine","Data Engine","SQL"),unknown("operations","Operations","SQL"),unknown("latency_intelligence","Latency Intelligence","SQL"),unknown("optimization_intelligence","Optimization Intelligence","SQL"),unknown("security_intelligence","Security Intelligence","SQL"),unknown("self_healing","Self-Healing","SQL"),unknown("database_intelligence","Database Intelligence","SQL")];
 if(!confirmed||!Number.isFinite(serverNow))return rows;
 const age=stamp=>{const t=Date.parse(stamp);return Number.isFinite(t)&&t<=serverNow+5000?Math.max(0,serverNow-t):Infinity;};
 const last=mt5.filter(a=>a?.status==="paired"&&age(a.last_seen_at)<Infinity).sort((a,b)=>Date.parse(b.last_seen_at)-Date.parse(a.last_seen_at))[0];
 rows[0]={...rows[0],state:last?(age(last.last_seen_at)<=40000?"ok":"warn"):"error",seen:last?.last_seen_at||null,ms:Number.isFinite(rtt)&&rtt>=0?rtt:null};
 for(let i=1;i<rows.length;i++){
  const row=rows[i],s=services.find(a=>a?.agent===row.key);
  if(!s)continue;
  const recent=age(s.last_success_at)<=150000,run=s.last_run_status,accepted=["succeeded","running","starting","connecting","sending"].includes(run);
  const state=s.enabled===false||run==="failed"?"error":s.enabled!==true?"unknown":recent&&accepted?"ok":s.last_success_at?"warn":"unknown";
  const ms=typeof s.duration_ms==="number"&&Number.isFinite(s.duration_ms)&&s.duration_ms>=0?s.duration_ms:null;
  rows[i]={...row,state,ms,seen:s.last_success_at||null,mode:s.mode,summary:s.summary||{}};
 }
 return rows;
}

let partnerMonitorOwner=null,partnerMonitorData=null,partnerMonitorNext=0,partnerMonitorFlight=null,partnerMonitorError=false;
function renderPartnerMonitor(){
 const v=coreMapView;if(!v)return;
 const host=v.detail?.parentElement;
 if(!host||!v.detail.isConnected)return;
 let panel=host.querySelector("[data-olfx-partner-monitor]");
 if(!panel){panel=document.createElement("div");panel.dataset.olfxPartnerMonitor="";panel.className="core-detail";v.detail.after(panel);}
 const owner=allowed()&&visible()?currentUser?.id:null;
 if(owner!==partnerMonitorOwner){partnerMonitorOwner=owner;partnerMonitorData=null;partnerMonitorNext=Date.now()+8000;partnerMonitorError=false;partnerMonitorFlight=null;}
 panel.hidden=!owner||v.transport||v.maintenance;
 if(!owner){panel.replaceChildren();delete panel.dataset.signature;return;}
 if(v.transport||v.maintenance)return;
 const d=partnerMonitorData,s=d?.snapshot,c=d?.config;
 const age=s?.agent_at?Date.now()-Date.parse(s.agent_at):Infinity;
 const done=!!(c?.request_id&&s?.request_id===c.request_id&&s?.last_success);
 const recent=age>=-5000&&age<=180000;
 const label=partnerMonitorError?"LECTURA NO DISPONIBLE":!d?"VERIFICANDO":!c.enabled?"DESACTIVADO":recent&&s.agent_state==="checking"?"SINCRONIZANDO":recent&&s.agent_state==="ready"?"LISTO":recent&&s.agent_state!=="ready"?"AVISO · "+(s.agent_state||"sin estado"):done?"REPORTE COMPLETO · PRESENCIA NO CONFIRMADA":"SIN CONFIRMACIÓN RECIENTE";
 const signature=JSON.stringify([label,s?.agent_at,s?.last_success,s?.row_count,s?.error_code,c?.requested_at]);
 if(panel.dataset.signature!==signature){panel.dataset.signature=signature;panel.replaceChildren();const title=document.createElement("strong");title.textContent="OLFX PARTNER API · "+label;title.style.color=recent&&!partnerMonitorError&&["ready","checking"].includes(s?.agent_state)&&c?.enabled?"#68e4a8":"#e7be74";panel.append(title);for(const line of ["Último estado recibido: "+(s?.agent_at?date(s.agent_at):"—"),"Último reporte confirmado: "+(s?.last_success?date(s.last_success):"—")+" · Registros: "+(s?.row_count??"—"),"RAM / CPU / navegadores: sin telemetría del agente","Virginia · lectura adaptativa 60–120 s · no confirma presencia durante espera"]){const t=document.createElement("span");t.textContent=line;panel.append(t);}}
 if(!partnerMonitorFlight&&Date.now()>=partnerMonitorNext&&!document.hidden&&!networkOffline&&snapshot&&lastHttpAt&&auxiliaryReadAllowed()&&!infraFlight&&!mt5RegionFlight){
 partnerMonitorNext=Date.now()+(latencyProtection()?120000:partnerMonitorError?120000:60000);
 const flight=partnerVirginia("read");partnerMonitorFlight=flight;
 flight.then(data=>{if(partnerMonitorOwner===owner&&partnerMonitorFlight===flight){partnerMonitorData=data;partnerMonitorError=false;}}).catch(()=>{if(partnerMonitorOwner===owner&&partnerMonitorFlight===flight){partnerMonitorData=null;partnerMonitorError=true;}}).finally(()=>{if(partnerMonitorFlight===flight){partnerMonitorFlight=null;safeRenderPartnerMonitor();}});
 }
}

function safeRenderPartnerMonitor(){try{renderPartnerMonitor();}catch(e){console.warn("OLFX Partner monitor isolated",e);}}
function renderAgentSummary(){
 const confirmed=visible()&&!networkOffline&&vaHeartbeatOwner===currentUser.id&&freshHeartbeatEvidence(vaHeartbeatOwner,Date.now(),vaHeartbeatReceivedAt,vaServiceReceivedMono===null?Infinity:performance.now()-vaServiceReceivedMono,nxHeartbeatError);
 const serverNow=vaServiceServerAt+(confirmed?Math.max(0,performance.now()-vaServiceReceivedMono):0);
 const rows=serviceAgentStates(confirmed,serverNow,vaHeartbeatAgents,vaServiceAgents,vaHeartbeatRtt);
 renderCoreMap(rows,confirmed,serverNow);
 // Publish only existing admin monitor states; no account or credential data.
 if(allowed()&&visible())window.dispatchEvent(new CustomEvent("olfx:core-diagnostics",{detail:rows.map(({key,state})=>({key,state}))}));
 safeRenderPartnerMonitor();
 // Remove the obsolete summary in older cached HTML; the Core map owns the module status.
 const legacy=$("flowAgents");if(legacy)legacy.closest(".nx-flow-metric")?.remove();
}
function heartbeatAgents(){return allowed()&&vaHeartbeatOwner===currentUser.id&&freshHeartbeatEvidence(vaHeartbeatOwner,Date.now(),vaHeartbeatReceivedAt,vaServiceReceivedMono===null?Infinity:performance.now()-vaServiceReceivedMono,nxHeartbeatError)?vaHeartbeatAgents:[];}
// Preserve only fresh, independent heartbeat evidence for the same unlocked admin.
function freshHeartbeatEvidence(owner,now,received,monoAge,error){
 return !!owner&&!error&&received>0&&now>=received&&now-received<40000&&Number.isFinite(monoAge)&&monoAge>=0&&monoAge<40000;
}
function canRetainHeartbeat(hiddenSuspend){
 const portal=$("portal"),owner=allowed()?currentUser.id:null;
 return !pageLeaving&&!networkOffline&&!accessDenied&&!!portal&&!portal.inert&&!portal.classList.contains("olfxPinLocked")&&portal.classList.contains("admin-mode")&&!portal.classList.contains("hidden")&&owner===vaHeartbeatOwner&&(hiddenSuspend?document.hidden:visible())&&freshHeartbeatEvidence(owner,Date.now(),vaHeartbeatReceivedAt,vaServiceReceivedMono===null?Infinity:performance.now()-vaServiceReceivedMono,nxHeartbeatError);
}
function suspendVirginiaHeartbeat(){
 vaHeartbeatFlight?.abort();vaHeartbeatFlight=null;vaHeartbeatDueSince=null;vaHeartbeatNext=0;
}
function resetVirginiaHeartbeat(){if(coreMapView)for(const ref of coreMapView.refs.values()){ref.seen=0;ref.animation?.cancel();}nxHeartbeatError=false;vaHeartbeatDueSince=null;vaHeartbeatFlight?.abort();vaHeartbeatFlight=null;vaHeartbeatAgents=[];vaHeartbeatOwner=null;vaHeartbeatReceivedAt=vaHeartbeatNext=0;vaHeartbeatRtt=null;vaServiceAgents=[];vaServiceServerAt=0;vaServiceReceivedMono=null;renderAgentSummary();}
function deferHeartbeatForApi({now,due,pending,next,first}){
 const overdue=now-due;
 return overdue>=0&&overdue<(first?1000:1250)&&(pending||(next>0&&next>=now&&next-now<=(first?750:350)));
}
// Actual request/response measurements from existing authenticated Virginia calls.
 // Keep telemetry separate from the trading path and never emit payloads or credentials.
 function publishConsoleApi(owner,service,status,ms,outcome,ttfb=null,attempt=1){
  try{
   if(!allowed()||currentUser.id!==owner||!visible())return;
   window.dispatchEvent(new CustomEvent("olfx:api-diagnostics",{detail:{
    service,status:Number.isInteger(status)&&status>=100&&status<=599?status:null,
    ms:Number.isFinite(ms)&&ms>=0?Math.round(ms):null,
    ttfb:Number.isFinite(ttfb)&&ttfb>=0?Math.round(ttfb):null,
    outcome,attempt:attempt===2?2:1
   }}));
  }catch{}
 }
 async function readVirginiaHeartbeat(){
 const now=Date.now();
 if(!visible()||paused||networkOffline||vaHeartbeatFlight||now<vaHeartbeatNext||now<vaResumeUntil)return;
 if(vaHeartbeatDueSince===null)vaHeartbeatDueSince=now;
 if(deferHeartbeatForApi({now,due:vaHeartbeatDueSince,pending,next:nextAt,first:!snapshot})){vaHeartbeatDeferrals++;return;}
 vaHeartbeatDueSince=null;
 const owner=currentUser.id,abort=new AbortController();vaHeartbeatFlight=abort;vaHeartbeatNext=now+10000;
 let timedOut=false,requestStart=null,responseStatus=null,reported=false,headersMs=null,attempt=1;
 const deadline=performance.now()+4000;
 const report=(outcome)=>{if(reported||requestStart===null)return;reported=true;publishConsoleApi(owner,"HEARTBEAT",responseStatus,performance.now()-requestStart,outcome,headersMs,attempt);};
 const failHeartbeat=()=>{
  if(vaHeartbeatFlight!==abort||!allowed()||!visible()||networkOffline||currentUser.id!==owner)return;
  if(!nxHeartbeatError)matrixLog("Heartbeat Virginia sin confirmar · enlace interrumpido","error");
  nxHeartbeatError=true;heartbeatChanged=false;vaHeartbeatReceivedAt=0;vaHeartbeatRtt=null;vaServiceAgents=[];vaServiceServerAt=0;vaServiceReceivedMono=null;
  vaHeartbeatNext=Date.now()+5000;
  flow();if(snapshot)refreshHealth();paintMatrix();
 };
 const timer=setTimeout(()=>{timedOut=true;report("TIMEOUT");abort.abort();failHeartbeat()},4000);
 try{
  const ticket=await ensureVirginiaTicket(owner);
  if(abort.signal.aborted||!visible()||paused||currentUser.id!==owner)return;
  let res;
  // A rejected fetch has no HTTP status and is not an RTT sample. Retry only once,
  // on the same idempotent read, within the original four-second deadline.
  for(let n=1;n<=2;n++){
   if(abort.signal.aborted||!allowed()||!visible()||paused||networkOffline||currentUser?.id!==owner||vaHeartbeatFlight!==abort)return;
   attempt=n;requestStart=performance.now();responseStatus=null;headersMs=null;reported=false;
   try{
    res=await fetch("https://ucmfiqvppsemplfarqme.supabase.co/rest/v1/rpc/olfx_va_heartbeat",{method:"POST",headers:{"apikey":"sb_publishable_gZC8qPFG7IT99xU_kGRGlw_oO2410vE","Content-Type":"application/json"},body:JSON.stringify({p_payload:ticket.payload,p_signature:ticket.signature}),signal:abort.signal,cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer"});
    break;
   }catch(e){
    if(timedOut||abort.signal.aborted)return;
    const retry=n===1&&allowed()&&visible()&&!paused&&!networkOffline&&currentUser?.id===owner&&vaHeartbeatFlight===abort&&performance.now()+550<deadline;
    if(!retry)throw e;
    report("NO_RESPONSE_RETRY");
    await new Promise(resolve=>setTimeout(resolve,220));
   }
  }
  const start=requestStart;
  responseStatus=res.status;headersMs=performance.now()-start;
  if(!res.ok){report("HTTP_ERROR");if((res.status===401||res.status===403)&&vaTicket===ticket){vaTicket=null;vaTicketOwner=null;}throw Error("Heartbeat Virginia HTTP "+res.status);}
  const data=await res.json();
  if(abort.signal.aborted||!visible()||paused||currentUser.id!==owner||vaHeartbeatFlight!==abort)return;
  if(data?.region!=="Virginia"||!time(data.server_at)||!Array.isArray(data.agents)||data.agents.some(a=>!a.id||a.status!=="paired"))throw Error("Heartbeat Virginia inválido");
  report("VERIFIED");
  const old=new Map(vaHeartbeatAgents.map(a=>[a.id,{seen:time(a.last_seen_at),sample:time(a.monitor_sample?.at)}]));
  nxHeartbeatError=false;
  heartbeatChanged=data.agents.some(a=>time(a.last_seen_at)>(old.get(a.id)?.seen||0));
  vaHeartbeatAgents=data.agents;vaHeartbeatOwner=owner;vaHeartbeatReceivedAt=Date.now();vaHeartbeatRtt=Math.round(performance.now()-start);
  vaServiceAgents=Array.isArray(data.service_agents)?data.service_agents.filter(a=>a&&["data_engine","operations","latency_intelligence","optimization_intelligence","security_intelligence","self_healing","database_intelligence"].includes(a.agent)):[];vaServiceServerAt=time(data.server_at);vaServiceReceivedMono=performance.now();
  if(heartbeatChanged){addEvent("Heartbeat Virginia confirmado","live",data.server_at);matrixLog("Heartbeat OLFX Connect · Virginia","live",data.server_at);}
  if(snapshot)paint();else flow();
  nxHeartbeatReceipts(data.agents,old);
 }catch(e){if(!timedOut&&!abort.signal.aborted){report(responseStatus?"RESPONSE_ERROR":"NO_RESPONSE");failHeartbeat();}}
 finally{clearTimeout(timer);if(vaHeartbeatFlight===abort)vaHeartbeatFlight=null;}
}
function agentState(agents,at){const seen=Math.max(0,...agents.map(a=>time(a.last_seen_at)));if(!seen)return {s:"unknown",seen};const age=Math.max(0,(at-seen)/1000);return {s:age>90?"warn":"ok",seen,age}}
const accountState=a=>a.has_error||a.status==="error"?"error":a.status==="waiting"||a.status==="registered"?"warn":a.status==="active"&&time(a.last_success_at||a.last_sync_at)?"ok":"unknown";
function mt5SyncPresentation(rows,verified,processing){
 if(!verified||!rows.length)return {value:"—",detail:"Sin lectura vigente"};
 const counts={ok:0,warn:0,error:0,unknown:0};
 for(const row of rows)counts[accountState(row)]++;
 const detail=counts.ok+"/"+rows.length+" sin error · "+counts.warn+" pendiente(s) · "+counts.error+" error(es)"+(counts.unknown?" · "+counts.unknown+" sin verificar":"");
 return {value:counts.error||counts.warn||counts.unknown?"Parcial":processing==="live"?"Actualización recibida":"Último éxito registrado",detail};
}
function describeFlow(){
 const choice=$("ocTrace").value,all=snapshot?.accounts||[],rows=choice?all.filter(a=>a.id===choice):all;
 const agents=heartbeatAgents().filter(a=>!choice||rows.some(r=>r.agent_id===a.id));
 const now=Date.now(),agent=agentState(agents,Math.max(time(snapshot?.server_at),now));
 const apiOk=!failed&&nxHttpEpoch===networkEpoch&&nxFresh(lastHttpAt,now);
 const current=!!snapshot&&nxEpoch===networkEpoch&&nxFresh(nxReceived,now)&&(!failed||nxHasDelta);
 const good=rows.filter(a=>accountState(a)==="ok");
 const processed=good.filter(a=>num(a.synced_deals)!==null||a.backfill_done===true);
 const latest=Math.max(0,...processed.map(a=>time(a.last_success_at||a.last_sync_at)));
 const mt5=rows.some(a=>accountState(a)==="error")?"error":rows.some(a=>accountState(a)==="warn")?"warn":good.length&&good.length===rows.length?"ok":"unknown";
 const processing=processed.length?processed.some(a=>changedAccounts.has(a.id))?"live":"ok":"unknown";
 const ram=monitorValue(agents,"ram_pct"," %",90000);
 const n=[
  ["▤","Cuentas MT5",current?mt5:"unknown",good.length+" de "+rows.length+" sin error registrado","El pulso requiere una nueva sincronización confirmada. El estado activo no garantiza datos actuales. Una cuenta con error corta el enlace del grupo seleccionado."],
  ["ϟ","OLFX Connect",nxHeartbeatError?"error":agent.s==="ok"&&heartbeatChanged?"live":agent.s,agent.seen?date(new Date(agent.seen).toISOString()):"Sin heartbeat","Heartbeat directo de Virginia. Una consulta fallida corta el enlace. El agente pasa a aviso si supera 90 segundos sin reportarse."],
  ["⌁","VPS Miami",agent.s==="ok"&&ram!=="Sin muestra reciente"?"ok":"unknown","RAM · "+ram,"Requiere un heartbeat válido y una muestra de memoria de los últimos 90 segundos."],
  ["▧","Supabase",failed?"error":apiOk?"ok":"unknown",apiOk&&lastRtt!==null?lastRtt+" ms · consulta":"Sin lectura válida","El pulso se genera al recibir una respuesta verificada de la API."],
  ["◎","Procesamiento",current?processing:"unknown",latest?date(new Date(latest).toISOString()):"Sin sincronización","Solo se aceptan resultados de cuentas sincronizadas y sin error."],
  ["▦","Portal Admin",current?"live":failed?"error":"unknown",current?"Datos recibidos":"Esperando datos","Última recepción validada en este navegador, por API o Realtime."]];
 if(networkOffline||accessDenied){
  for(const d of n){d[2]="unknown";d[3]=accessDenied?"Sin acceso":"Sin conexión";d[4]="Flujo suspendido hasta recibir información válida.";}
 }else{
  if(!current)for(const i of [0,4]){n[i][3]="Sin lectura vigente";n[i][4]+=" Datos suspendidos hasta la próxima lectura válida."}
  if(nxHeartbeatError){n[1][3]="Consulta fallida";n[2][4]+=" Sin telemetría por fallo de la consulta de Virginia."}
 }
 return n;
}
function flow(){const n=describeFlow(),box=$("ocFlow");renderNexusRoutes(n);if(!changedSection("flow",[n,activeNode,paused,failed])){diagnostic(n);return}box.replaceChildren();n.forEach((d,i)=>{if(i){const w=el("div","","oc-wire");let s="unknown";if(i===5&&!failed&&snapshot)s=paused?"ok":"live";else if(i===4&&!failed&&changedAccounts.size&&d[2]==="live")s="live";else if(d[2]==="error")s="error";else if(d[2]==="warn")s="warn";state(w,s);w.setAttribute("aria-hidden","true");const ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg");svg.setAttribute("viewBox","0 0 100 34");svg.setAttribute("preserveAspectRatio","none");for(const cls of ["oc-wire-base","oc-wire-glow"]){const p=document.createElementNS(ns,"path");p.setAttribute("d","M0 17 H32 L40 8 51 26 60 17 H100");p.setAttribute("pathLength","100");p.setAttribute("class",cls);svg.append(p)}w.append(svg);box.append(w)}const b=state(el("button","","oc-node"),d[2]);b.type="button";b.dataset.node=String(i);b.setAttribute("aria-pressed",String(i===activeNode));b.append(el("small",String(i+1).padStart(2,"0"),"oc-node-index"),el("i",d[0]),el("b",d[1]),el("em",stateText[d[2]]),el("span",d[3],"oc-node-value"));box.append(b)});diagnostic(n)}
function diagnostic(n=describeFlow()){const d=n[activeNode];setText($("ocDiagnostic"),d[1]+" · "+stateText[d[2]]+"\n"+d[3]+"\n"+d[4])}
const winRate=(rows,w="wins",l="losses")=>{const wins=sum(rows,w),losses=sum(rows,l);return wins===null||losses===null||wins+losses===0?"—":fmt(100*wins/(wins+losses))+"%";};
function kpis(){const a=unique(snapshot?.accounts||[]),active=a.filter(x=>x.student_status==="active"),known=a.filter(x=>x.status==="active").length,tiles=[["Estudiantes activos",new Set(active.map(x=>x.student_id)).size,"Con cuenta vinculada"],["Cuentas MT5",a.length,known+" con estado activo"],["Trades cerrados",fmt(sum(a,"closed_trades")),"Histórico de cuentas visibles"],["PNL hoy · Puerto Rico",totals(a,"pr_today_net"),"Día calendario · cierres registrados"],["Trades hoy · Puerto Rico",fmt(sum(a,"pr_today_closes")),"Cierres MT5 · no entradas"],["WinRate hoy · Puerto Rico",winRate(a,"pr_today_wins","pr_today_losses"),"Ganados / (ganados + perdidos) · BE excluidos"],["WinRate histórico",winRate(a),"Ganados / (ganados + perdidos)"],["PNL día operativo",totals(a,"today_net"),"Horario de cada bróker"],["Trades día operativo",fmt(sum(a,"broker_today_closes")),"Cierres de la sesión vigente"],["WinRate día operativo",winRate(a,"broker_today_wins","broker_today_losses"),"BE excluidos"],["Balance total",totals(a,"balance"),"Última sincronización por moneda"],["Equity total",totals(a,"equity"),"Último valor registrado"],["Deals sincronizados",fmt(sum(a,"synced_deals")),"Registros, no posiciones abiertas"],["Consulta API",lastRtt===null?"—":lastRtt+" ms","Mediana: "+(median()===null?"—":median()+" ms")+" · P95: "+(p95()===null?"—":p95()+" ms")],["Lotes hoy",fmt(sum(a,"lots_today")),"Volumen cerrado · día operativo"],["Lotes semana",fmt(sum(a,"lots_week")),"Semana operativa del bróker"],["Lotes mes",fmt(sum(a,"lots_month")),"Mes operativo del bróker"],["Lotes históricos",fmt(sum(a,"lots_total")),"Historial sincronizado · solo cierres"]];const box=$("ocKpis");for(let i=0;i<tiles.length;i++){const [label,v,note]=tiles[i],now=String(v);let card=box.children[i];if(!card){card=el("div","","oc-kpi");card.append(el("small",label),el("b",v),el("span",note));box.append(card)}else{if(card.children[0].textContent!==label)card.children[0].textContent=label;if(card.children[1].textContent!==now){card.children[1].textContent=now;card.classList.remove("oc-value-flash");requestAnimationFrame(()=>{if(card.isConnected)card.classList.add("oc-value-flash")})}if(card.children[2].textContent!==note)card.children[2].textContent=note;}lastKpiValues.set(label,now)}}
// Student Intelligence: group by immutable owner identity, not name or account order.
const expandedMt5Students=new Set();
const mt5Search=v=>String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
function mt5StudentGroups(rows,query="",filter="all"){
 const map=new Map();
 for(const r of unique(rows)){
  const key=r.student_id?"student:"+r.student_id:"account:"+r.id;
  if(!map.has(key))map.set(key,{key,studentId:r.student_id||null,name:r.name||"Estudiante",rows:[]});
  map.get(key).rows.push(r);
 }
 const groups=[...map.values()].sort((x,y)=>x.name.localeCompare(y.name,"es",{sensitivity:"base"})||x.key.localeCompare(y.key));
 const q=mt5Search(query.trim());
 return {groups,visible:groups.filter(g=>g.rows.some(r=>(filter==="all"||filter==="alert"&&["warn","error"].includes(accountState(r))||r.status===filter)&&mt5Search([r.name,r.login,r.broker].join(" ")).includes(q)))};
}
function mt5GroupMetric(rows,key,monetary=false){
 const known=rows.filter(r=>num(r[key])!==null&&(!monetary||r.currency));
 if(!known.length)return "—";
 const value=monetary?totals(known,key):fmt(sum(known,key));
 return value+(known.length<rows.length?" · parcial "+known.length+"/"+rows.length:"");
}
function mt5GroupState(rows){
 const states=rows.map(accountState);
 return states.includes("error")?"error":states.includes("warn")?"warn":states.every(x=>x==="ok")?"ok":"unknown";
}
function accounts(){
 const a=snapshot?.accounts||[],q=$("ocSearch").value.trim(),f=$("ocFilter").value;
 const {groups,visible}=mt5StudentGroups(a,q,f);
 const count=gs=>gs.reduce((n,g)=>n+g.rows.length,0);
 $("ocCount").textContent=visible.length+" estudiante"+(visible.length===1?"":"s")+" · "+count(visible)+" cuenta"+(count(visible)===1?"":"s")+(visible.length<groups.length?" / "+groups.length+" estudiantes · "+count(groups)+" cuentas":"");
 const specs=[];
 for(const g of visible){
  const open=expandedMt5Students.has(g.key)||!!q||f!=="all";
  specs.push({key:"group:"+g.key,group:g,open});
  if(open)for(const r of g.rows)specs.push({key:"account:"+r.id,r,group:g});
 }
 const rows=$("ocRows"),key=JSON.stringify(specs.map(x=>[x.key,x.open,x.group.name,x.group.rows.map(r=>[r.id,r.name,r.login,r.broker,r.balance,r.equity,r.currency,r.today_net,r.closed_trades,r.lots_today,r.lots_week,r.lots_month,r.lots_total,r.status,accountState(r),r.last_success_at,r.last_sync_at])]));
 if(key!==accountRenderKey){
  accountRenderKey=key;
  const wanted=new Set(specs.map(x=>x.key));
  for(const [id,tr] of rowCache)if(!wanted.has(id)){tr.remove();rowCache.delete(id)}
  rows.querySelector("[data-empty]")?.remove();
  for(let i=0;i<specs.length;i++){
   const x=specs[i],g=x.group,r=x.r;let tr=rowCache.get(x.key);
   if(!tr){
    tr=el("tr");tr.dataset.mt5Row=r?"account":"student";
    const td=el("td"),b=el("button"),small=el("small");
    b.type="button";b.append(document.createTextNode(""),small);td.append(b);if(!r&&g.studentId){const manage=el("button","Gestionar / sincronizar","oc-group-manage");manage.type="button";manage.dataset.manageMt5Student=g.studentId;td.append(manage);}tr.append(td);
    for(let j=0;j<10;j++)tr.append(el("td"));rowCache.set(x.key,tr);
   }
   const button=tr.children[0].firstChild;
   let label,sub,values,s;
   if(r){
    button.dataset.account=r.id;
    label="↳ "+(r.login||"—");sub=r.broker||"—";
    s=accountState(r);
    values=[money(r.balance,r.currency),money(r.equity,r.currency),money(r.today_net,r.currency),fmt(r.closed_trades),fmt(r.lots_today),fmt(r.lots_week),fmt(r.lots_month),fmt(r.lots_total),r.status+" · "+stateText[s],date(r.last_success_at||r.last_sync_at)];
   }else{
    button.dataset.mt5Student=g.key;button.setAttribute("aria-expanded",String(x.open));button.disabled=!!q||f!=="all";
    label=(x.open?"▾ ":"▸ ")+g.name;sub=g.rows.length+" cuenta"+(g.rows.length===1?"":"s")+" MT5 · "+(x.open?"detalle":"ver cuentas");
    s=mt5GroupState(g.rows);
    const stamps=g.rows.map(v=>time(v.last_success_at||v.last_sync_at));
    const last=stamps.every(Boolean)?date(new Date(Math.min(...stamps)).toISOString()):"Pendiente";
    values=[...["balance","equity","today_net"].map(k=>mt5GroupMetric(g.rows,k,true)),...["closed_trades","lots_today","lots_week","lots_month","lots_total"].map(k=>mt5GroupMetric(g.rows,k)),g.rows.filter(v=>accountState(v)==="ok").length+"/"+g.rows.length+" · "+stateText[s],last];
   }
   if(button.firstChild.nodeValue!==label)button.firstChild.nodeValue=label;
   setText(button.lastChild,sub);
   values.forEach((v,j)=>setText(tr.children[j+1],v));state(tr.children[9],s);
   if(rows.children[i]!==tr)rows.insertBefore(tr,rows.children[i]||null);
  }
  if(!specs.length){const tr=el("tr"),td=el("td","No hay cuentas para este filtro.");tr.dataset.empty="true";td.colSpan=11;tr.append(td);rows.append(tr)}
 }
 const r=a.find(x=>x.id===selectedAccount),d=$("ocAccount");d.hidden=!r;d.textContent=r?(r.name||"Estudiante")+" · "+(r.login||"—")+"\nBalance: "+money(r.balance,r.currency)+" · Equity: "+money(r.equity,r.currency)+"\nTrades cerrados: "+fmt(r.closed_trades)+" · Ganados: "+fmt(r.wins)+" · Perdidos: "+fmt(r.losses)+" · WinRate histórico: "+winRate([r])+"\nHoy Puerto Rico: "+fmt(r.pr_today_closes)+" cierres · WinRate: "+winRate([r],"pr_today_wins","pr_today_losses")+" · PNL: "+money(r.pr_today_net,r.currency)+"\nDía operativo: "+fmt(r.broker_today_closes)+" cierres · WinRate: "+winRate([r],"broker_today_wins","broker_today_losses")+"\nLotes cerrados · Hoy: "+fmt(r.lots_today)+" · Semana: "+fmt(r.lots_week)+" · Mes: "+fmt(r.lots_month)+" · Histórico: "+fmt(r.lots_total)+"\nDía operativo: "+(r.broker_day||"—")+" · Inicio: "+date(r.session_start_at)+"\nPNL realizado hoy (bróker): "+money(r.today_net,r.currency)+" · Última sincronización: "+date(r.last_success_at||r.last_sync_at)+"\nPNL histórico: "+money(r.net_profit,r.currency)+" · Último trade: "+date(r.last_closed_trade_at)+"\nHistorial completo: "+(r.backfill_done===true?"Sí":r.backfill_done===false?"En proceso":"No verificado"):"";}

function monitorValue(rows, field, unit, ttl, total=false){
 const now=Date.now()+(clockOffset??0);
 const values=[];
 for(const row of rows){
  const sample=row.monitor_sample, stamp=time(sample?.at), value=num(sample?.[field]);
  if(stamp && now-stamp<=ttl && stamp-now<=5000 && value!==null)values.push(value);
 }
 if(!values.length)return "Sin muestra reciente";
 const value=total?values.reduce((a,b)=>a+b,0):Math.max(...values);
 const coverage=values.length<rows.length?" · parcial "+values.length+"/"+rows.length:"";
 const aggregation=!total&&values.length>1?" · máximo":"";
 return fmt(value)+unit+aggregation+coverage;
}
function syncDelay(rows){
 if(!rows.length)return "Sin cuentas";
 const ages=rows.map(ageSeconds).filter(x=>x!==null);
 if(!ages.length)return "Pendiente de primera sincronización";
 const pending=rows.length-ages.length;
 return Math.max(...ages)+" s · última lectura más antigua · bajo demanda"+(pending?" · "+pending+" sin sincronizar":"");
}
function refreshHealth(){const a=snapshot?.accounts||[];
 const ag=agentState(heartbeatAgents(),Date.now()), health=[["Agente emparejado",heartbeatAgents().length],["Heartbeat",ag.seen?date(new Date(ag.seen).toISOString()):"No registrado"],["Estado agente",stateText[ag.s]],["Origen heartbeat","Virginia · directo"],["RTT heartbeat",vaHeartbeatRtt===null?"Sin muestra":vaHeartbeatRtt+" ms"],["Consulta API",lastRtt===null?"—":lastRtt+" ms"],["Modo API",lastApiMode],["Región HTTP",apiRegion],["Picos ≥150 ms",spikeCount],["Último pico (fases)",lastSpike||"Sin muestras"],["Mayor pico (fases)",highestSpike?.label||"Sin muestras"],["Autorización · última",vaAuthMs===null?"Sin muestra":vaAuthMs+" ms"],["Emisión de ticket",vaTicket?.issuer_region||"Sin muestra"],["Ruta autorización",vaTicket?.auth_mode==="native_virginia_rpc"?"Virginia · RPC nativa":"Sin muestra"],["Preparación de inicio",startupWarmHits+" tickets anticipados"],["Inicio · primer snapshot",startupReadyMs===null?"Sin muestra":startupReadyMs+" ms"],["Inicio · RTT real / objetivo",startupFirstRtt===null?"Sin muestra":startupFirstRtt+" ms · "+(startupFirstRtt<70?"Meta cumplida":"Meta no cumplida")+" (<70 ms)"],["Inicio · RPC real",startupFirstRpc===null?"Sin muestra":startupFirstRpc+" ms"],["Inicio · conexión Realtime",startupJoinMs===null?"Sin muestra":startupJoinMs+" ms"],["Virginia · protocolo HTTP",vaNetworkTiming?.protocol||"No expuesto por navegador"],["Virginia · DNS / TCP / TLS",vaNetworkTiming?[vaNetworkTiming.dns,vaNetworkTiming.tcp,vaNetworkTiming.tls].map(v=>v===null?"—":v+" ms").join(" / "):"Sin muestra"],["Virginia · TTFB",vaNetworkTiming?.ttfb==null?"No expuesto por navegador":vaNetworkTiming.ttfb+" ms"],["Virginia · RTT inferior a 70 ms",vaRouteSamples.Virginia.length?vaRouteSamples.Virginia.filter(v=>v<70).length+" / "+vaRouteSamples.Virginia.length+" muestras":"Sin muestras"],["Direct Transport V7 · comparación",directAB.running?"En prueba":directAB.error||"Listo · sin sustituir ruta"],["Direct V7 · REST P50 / P95",directAB.pairs.length?percentile(directAB.pairs.map(p=>p.rest),.5)+" / "+percentile(directAB.pairs.map(p=>p.rest),.95)+" ms":"Sin muestra"],["Direct V7 · nuevo P50 / P95",directAB.pairs.length?percentile(directAB.pairs.map(p=>p.direct),.5)+" / "+percentile(directAB.pairs.map(p=>p.direct),.95)+" ms":"Sin muestra"],["Direct V7 · pares válidos / omitidos",directAB.pairs.length+" / "+directAB.skipped],["Virginia · espera de ticket",vaRequestPhases?vaRequestPhases.auth+" ms":"Sin muestra"],["Virginia · HTTP y lectura",vaRequestPhases?vaRequestPhases.http+" ms":"Sin muestra"],["Virginia · validación local",vaRequestPhases?vaRequestPhases.merge+" ms":"Sin muestra"],["Virginia · HTTP P50 / P95",vaPhaseSamples.http.length?percentile(vaPhaseSamples.http,.5)+" / "+percentile(vaPhaseSamples.http,.95)+" ms · "+vaPhaseSamples.http.length+" muestras":"Sin muestra"],["Virginia · espera ticket P50 / P95",vaPhaseSamples.auth.length?percentile(vaPhaseSamples.auth,.5)+" / "+percentile(vaPhaseSamples.auth,.95)+" ms":"Sin muestra"],["Heartbeat · turnos coordinados",vaHeartbeatDeferrals],["Origen de sesión",vaTicket?.auth_region||"Sin muestra"],["Autorizaciones anticipadas / total",vaAuthWarmCount+" / "+vaAuthCount],["Virginia · tickets conservados en reconexión",vaRetainedTickets],["Transporte principal","REST Virginia · Direct V7 solo comparación"],["Antigüedad réplica al recibir",vaAge===null?"—":vaAge.toFixed(1)+" s"],["Ruta de respaldo",vaFallback||"—"],["Virginia · último intento",vaLastAttemptMs===null?"Sin muestra":vaLastAttemptMs+" ms"],["Virginia · cambios a respaldo",vaFailovers],["Virginia · protección de ruta",Date.now()<vaCircuitUntil?"Recuperación · "+Math.ceil((vaCircuitUntil-Date.now())/1000)+" s":"Disponible para consulta"],["Virginia P50 / P95",vaRouteSamples.Virginia.length?percentile(vaRouteSamples.Virginia,.5)+" / "+percentile(vaRouteSamples.Virginia,.95)+" ms · "+vaRouteSamples.Virginia.length+" muestras":"Sin muestras"],["Oregon P50 / P95",vaRouteSamples.Oregon.length?percentile(vaRouteSamples.Oregon,.5)+" / "+percentile(vaRouteSamples.Oregon,.95)+" ms · "+vaRouteSamples.Oregon.length+" muestras":"Sin muestras"],["API completa",lastFullRtt===null?"Sin muestra":lastFullRtt+" ms"],["API ligera",lastFastRtt===null?"Sin muestra":lastFastRtt+" ms"],["API delta",lastDeltaRtt===null?"Sin muestra":lastDeltaRtt+" ms"],["API completa P50 / P95",modePercentiles(modeSamples,"full")],["API ligera P50 / P95",modePercentiles(modeSamples,"light")],["API delta P50 / P95",modePercentiles(modeSamples,"delta")],["Respuesta API (JSON)",lastApiBytes===null?"Sin muestra":lastApiBytes+" bytes"],["Consultas ligera / delta / completa",fastHits+" / "+deltaHits+" / "+fullHits],["Database Speed",dbMs===null?"Sin medición":dbMs+" ms"],["API fuera del cálculo SQL",lastRtt===null||dbMs===null?"Sin medición":Math.max(0,lastRtt-dbMs).toFixed(1)+" ms · transporte y procesamiento"],["Database P50 / P95",dbSamples.length?percentile(dbSamples,.5)+" / "+percentile(dbSamples,.95)+" ms · "+dbSamples.length+" muestras":"Sin muestras"],["DB completa P50 / P95",modePercentiles(modeDbSamples,"full")],["DB ligera P50 / P95",modePercentiles(modeDbSamples,"light")],["DB delta P50 / P95",modePercentiles(modeDbSamples,"delta")],["Performance Watchdog",watchdog()],["Último evento de recuperación",watchdogReason],["Recuperaciones de red",recoveryCount],["Última recuperación",recoveryMs===null?"Sin medición":recoveryMs+" ms"],["Eventos duplicados omitidos",duplicateEvents],["Solicitudes agrupadas",coalescedRequests],["Inicio · espera acotada de Realtime",initialJoinDeferrals],["Realtime",transportLabel()+" · "+liveCount+" deltas"],["Broadcast P50 estimado",broadcastSamples.length?percentile(broadcastSamples,.5)+" ms":"Sin muestra"],["Postgres P50 estimado",pgSamples.length?percentile(pgSamples,.5)+" ms":"Sin muestra"],["Ventaja Broadcast vs Postgres",pairedSamples.length?percentile(pairedSamples,.5)+" ms · "+pairedSamples.length+" pares":"Comparando / sin pares"],["Último delta",lastLiveAt?date(new Date(lastLiveAt).toISOString()):"Sin eventos"],["API P95 (todos los modos)",p95()===null?"—":p95()+" ms · "+samples.length+" muestras"],["API máximo",samples.length?Math.max(...samples)+" ms":"—"],["Entrega Realtime estimada",deliverySamples.length?percentile(deliverySamples,.5)+" ms · P50":"Sin muestra"],["Realtime P95 estimado",deliverySamples.length?percentile(deliverySamples,.95)+" ms":"Sin muestra"],["Margen reloj / red",clockUncertainty===null?"Sin medición":"±"+Math.round(clockUncertainty)+" ms aprox."],["Render JS",lastRenderMs===null?"Sin medición":lastRenderMs.toFixed(2)+" ms"],["Eventos WS recibidos",receivedEvents+" · B "+broadcastCount+" / PG "+pgCount],["Última API",lastHttpAt?date(new Date(lastHttpAt).toISOString()):"Sin consulta"],["Antigüedad de datos MT5",syncDelay(a)],["CPU VPS",monitorValue(heartbeatAgents(),"cpu_pct"," %",90000)],["RAM VPS",monitorValue(heartbeatAgents(),"ram_pct"," %",90000)],["Latencia MT5",monitorValue(unique(a),"ping_ms"," ms",180000)],["Lotes cerrados",fmt(sum(unique(a),"lots_total"))],["Posiciones abiertas",monitorValue(unique(a),"open_positions","",180000,true)]];
 renderNexusHealth(health,ag);
 const healthBox=$("ocHealth");health.forEach(([k,v],i)=>{let d=healthBox.children[i];if(!d){d=el("div");d.append(el("dt",k),el("dd",v));healthBox.append(d)}else{setText(d.children[0],k);setText(d.children[1],v)}});
}
function paint(){const renderStart=performance.now(),a=snapshot?.accounts||[],trace=$("ocTrace"),saved=trace.value;if(changedSection("trace",a.map(r=>[r.id,r.name,r.login]))){trace.replaceChildren();const all=el("option","Todas las cuentas");all.value="";trace.append(all);for(const r of a){const o=el("option",(r.name||"Estudiante")+" · "+(r.login||"—"));o.value=r.id;trace.append(o)}trace.value=a.some(r=>r.id===saved)?saved:"";}flow();kpis();accounts();
 refreshHealth();const ag=agentState(heartbeatAgents(),Date.now());
 const max=Math.max(1,...history.map(x=>x));if(changedSection("history",history))$("ocHistory").replaceChildren(...history.map(x=>{const b=el("i");b.style.height=(x?Math.max(12,x/max*100):4)+"%";b.title=x+" cambios de cuenta observados";return b}));$("ocHistoryNote").textContent=history.length+" actualizaciones observadas · barras: cuentas con sincronización nueva";
 if(changedSection("events",events))$("ocEvents").replaceChildren(...(events.length?events.map(e=>state(el("div",date(e.stamp)+" · "+e.msg,"oc-event"),e.s)):[el("p","Sin cambios observados todavía.")]));
 const alerts=[];if(networkOffline)alerts.push(["warn","Sin conexión de red. Se muestran los últimos datos recibidos."]);if(failed)alerts.push(["error","No se pudo actualizar Supabase. Datos anteriores."]);if(ag.s!=="ok")alerts.push([ag.s,"Heartbeat "+stateText[ag.s].toLowerCase()]);for(const r of a.filter(x=>["warn","error"].includes(accountState(x))))alerts.push([accountState(r),(r.name||"Estudiante")+" · "+(r.login||"—")+" · "+r.status]);if(changedSection("alerts",alerts))$("ocAlerts").replaceChildren(...(alerts.length?alerts.map(([s,msg])=>state(el("div",msg,"oc-event"),s)):[state(el("div","Sin alertas registradas en este snapshot." ,"oc-event"),"ok")]));lastRenderMs=performance.now()-renderStart;
}
function acceptSnapshot(data,source){changedAccounts=new Set();heartbeatChanged=false;if(previous){const m=new Map(previous.accounts.map(a=>[a.id,a]));for(const a of data.accounts){const old=m.get(a.id);if(time(a.last_success_at||a.last_sync_at)>time(old?.last_success_at||old?.last_sync_at)){changedAccounts.add(a.id);addEvent((a.name||"Estudiante")+" · "+(a.login||"—")+" · sincronización registrada","live",data.server_at);matrixLog("Cuenta "+(a.login||"—")+" · sincronización nueva","live",data.server_at)}else if(!old||a.status!==old.status||a.has_error!==old.has_error)addEvent((a.name||"Estudiante")+" · estado: "+a.status,accountState(a),data.server_at)}}else addEvent("Primera consulta verificada de Supabase","ok",data.server_at);if(failed&&source==="http")addEvent("Consulta restablecida","ok",data.server_at);snapshot=previous=data;
 nxEpoch=networkEpoch;nxReceived=Date.now();nxHasDelta=source==="realtime";
 if(source==="http"){failed=false;nxHttpEpoch=networkEpoch;}history.push(changedAccounts.size);history=history.slice(-24);if(!failed)state($("ocConnection"),"ok").textContent=source==="realtime"?"● Realtime "+liveRegion+" · API "+apiRegion:"● API "+apiRegion+" conectada";$("ocUpdated").textContent=(source==="realtime"?"Delta recibido: ":"Última consulta: ")+date(data.server_at);paint();nxAccountReceipts(data.accounts,source);}
function mergeVirginiaDelta(data,base,known){
 if(!["full","delta","light"].includes(data?.mode)||!data.keys||Array.isArray(data.keys)||typeof data.keys!=="object"||!Array.isArray(data.accounts))throw Error("Respuesta delta Virginia inválida");
 const keys=Object.keys(data.keys),has=(obj,k)=>Object.prototype.hasOwnProperty.call(obj,k);
 if(keys.some(k=>typeof data.keys[k]!=="string"||!/^[a-f0-9]{32}$/.test(data.keys[k])))throw Error("Claves Virginia inválidas");
 if(data.mode!=="full"&&(!base||!known))throw Error("Base delta Virginia no disponible");
 const incoming=new Map(data.accounts.map(a=>[a.id,a]));
 if(incoming.size!==data.accounts.length||[...incoming.keys()].some(k=>!has(data.keys,k)))throw Error("Cuentas Virginia inválidas");
 if(data.mode==="light"&&(incoming.size||Object.keys(known).length!==keys.length))throw Error("Respuesta ligera Virginia inválida");
 const prior=new Map((base||[]).map(a=>[a.id,a]));
 return keys.map(k=>{
  if(incoming.has(k))return incoming.get(k);
  if(data.mode==="full"||!has(known,k)||known[k]!==data.keys[k]||!prior.has(k))throw Error("Faltan cambios Virginia");
  return prior.get(k);
 });
}
function validateVirginia(data,labels,floor,replay){
 if(data?.environment!=="virginia_staging"||data.mode!=="full"||data.stale||!Number.isFinite(Number(data.replica_age_seconds))||Number(data.replica_age_seconds)<0||Number(data.replica_age_seconds)>20||!time(data.source_at)||time(data.source_at)<floor||time(data.server_at)!==time(data.source_at)||!Array.isArray(data.accounts)||!Array.isArray(data.agents)||!data.keys||!labels||Array.isArray(labels))throw Error("Réplica no suficientemente reciente");
 const ids=new Set(data.accounts.map(a=>a.id));if(ids.size!==data.accounts.length||Object.keys(labels).length!==ids.size||Object.keys(data.keys).length!==ids.size)throw Error("Directorio cambiado");
 const accounts=data.accounts.map(a=>{const label=Object.prototype.hasOwnProperty.call(labels,a.id)?labels[a.id]:null;if(!label||label.student_id!==a.student_id||!Object.prototype.hasOwnProperty.call(data.keys,a.id)||!/^[a-f0-9]{32}$/.test(data.keys[a.id]))throw Error("Identidad de cuenta cambiada");return {...a,name:label.name,login:label.login};});
 const byId=new Map(accounts.map(a=>[a.id,a]));
 for(const row of replay.values()){if(time(row.changed_at)<=time(data.source_at))continue;if(row.kind==="account"&&!mergeLiveAccount(byId.get(row.entity_id),row.payload))throw Error("Historial nuevo · reconciliar Virginia");}
 return {...data,accounts};
}
function ticketUsable(ticket,ticketOwner,owner,at=Date.now()){return !!ticket&&ticketOwner===owner&&Number.isFinite(Number(ticket.expires_at))&&Number(ticket.expires_at)*1000>at+8000;}
function canReadVirginia({hasSnapshot,initial,dirtyState,originRequired,overflow,hasFailed,recovering,subscribed}){
 return !dirtyState&&!overflow&&!hasFailed&&!recovering&&subscribed&&(hasSnapshot?!originRequired:initial);
}
function eligibleVirginia(initial=false){return canReadVirginia({hasSnapshot:!!snapshot,initial,dirtyState:dirty,originRequired:vaOriginRequired,overflow:vaReplayOverflow,hasFailed:failed,recovering:!!recoveryAt,subscribed:liveStatus==="SUBSCRIBED"});}
async function requestVirginiaTicket(owner,signal){
 const client=nativeVirginiaClient();
 if(!client)throw Error("Inicia sesión nuevamente para activar Virginia");
 const {data:sessionData,error:sessionError}=await readNativeVirginiaSession(client,owner);
 const session=sessionData?.session;
 if(sessionError||!session?.access_token||session.user?.id!==owner||signal.aborted)throw Error("Sesión Virginia no disponible");
 const query=client.rpc("olfx_va_native_command_ticket");
 const result=await (typeof query.abortSignal==="function"?query.abortSignal(signal):query);
 if(signal.aborted||!canPrewarmPortal()||currentUser.id!==owner)throw Error("Sesión cambiada");
 if(result.error)throw result.error;
 const data=result.data;
 if(data?.issuer_region!=="Virginia"||data?.auth_region!=="Virginia"||!data.payload||!data.signature||!data.labels)throw Error("Ticket Virginia inválido");
 return {...data,auth_mode:"native_virginia_rpc"};
}
// Bound the actual RPC attempt, and propagate navigation or logout cancellation.
function boundedSnapshotRead(work,parent,ms){
 const child=new AbortController();
 let timer=null,cancel=null;
 const wait=new Promise((_,reject)=>{
  cancel=()=>{const e=Error("Snapshot cancelado");e.name="SnapshotCancelled";reject(e);child.abort();};
  if(parent.aborted){cancel();return;}
  parent.addEventListener("abort",cancel,{once:true});
  timer=setTimeout(()=>{const e=Error("Tiempo límite de consulta Virginia");e.name="SnapshotTimeout";reject(e);child.abort();},ms);
 });
 const task=Promise.resolve().then(()=>{if(child.signal.aborted)throw Error("Snapshot cancelado");return work(child.signal);});
 return Promise.race([wait,task]).finally(()=>{clearTimeout(timer);if(cancel)parent.removeEventListener("abort",cancel);});
}
async function readVirginiaNative(owner,signal,known){
 const client=nativeVirginiaClient();
 if(!client)throw Error("Inicia sesión nuevamente para activar Virginia");
 const authStart=performance.now();
 const {data,error}=await boundedSnapshotRead(()=>readNativeVirginiaSession(client,owner),signal,4000);
 if(error||data?.session?.user?.id!==owner||!data.session.access_token||signal.aborted)throw Error("Sesión Virginia no disponible");
 // The native RPC independently verifies auth.uid() and active administrator role in Virginia.
 // Signed tickets remain mandatory for private Realtime, signed reads and heartbeat.
 if(signal.aborted||!visible()||!allowed()||currentUser.id!==owner)throw Error("Sesión Virginia no disponible");
 const authMs=Math.round(performance.now()-authStart),deadline=performance.now()+7500;
 let result,httpStart,httpMs,attempt=1,timedOut=false;
 const active=()=>!signal.aborted&&visible()&&!paused&&!networkOffline&&currentUser?.id===owner;
 for(let n=1;n<=2;n++){
  if(!active())throw Error("Sesión cambiada");
  attempt=n;httpStart=performance.now();timedOut=false;
  try{
   const budget=Math.min(3200,Math.max(1,deadline-httpStart));
   // A fresh HTTP request and child signal for each attempt. The Virginia JWT
   // and the server-side administrator/session checks remain mandatory.
   result=await boundedSnapshotRead(async attemptSignal=>{
    const response=await fetch("https://ucmfiqvppsemplfarqme.supabase.co/rest/v1/rpc/olfx_command_delta_snapshot",{
     method:"POST",headers:{"apikey":"sb_publishable_gZC8qPFG7IT99xU_kGRGlw_oO2410vE","Authorization":"Bearer "+data.session.access_token,"Content-Type":"application/json"},
     body:JSON.stringify({p_known:known}),signal:attemptSignal,cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer"
    });
    if(!response.ok)return {status:response.status,error:Error("Snapshot Virginia HTTP "+response.status)};
    try{return {status:response.status,data:await response.json(),error:null};}
    catch(e){return {status:response.status,error:Error("Respuesta Virginia inválida")};}
   },signal,budget);
  }catch(e){timedOut=e?.name==="SnapshotTimeout";result={error:e,status:0};}
  httpMs=Math.round(performance.now()-httpStart);
  if(!active())throw Error("Sesión cambiada");
  if(!result.error)break;
  const noResponse=!(result.status>=100&&result.status<=599);
  const retryDelay=httpMs<100?850:550;
  if(noResponse&&n===1&&performance.now()+retryDelay+300<deadline){
   publishConsoleApi(owner,"DELTA_SNAPSHOT",null,httpMs,"NO_RESPONSE_RETRY");
   await boundedSnapshotRead(retrySignal=>new Promise(resolve=>{
    const done=()=>{clearTimeout(timer);retrySignal.removeEventListener("abort",done);resolve();};
    const timer=setTimeout(done,retryDelay);
    retrySignal.addEventListener("abort",done,{once:true});
   }),signal,retryDelay+250);
   continue;
  }
  publishConsoleApi(owner,"DELTA_SNAPSHOT",result.status,httpMs,noResponse?(timedOut?"TIMEOUT":"NO_RESPONSE"):result.status>=400?"HTTP_ERROR":"RESPONSE_ERROR",null,attempt);
  throw result.error;
 }
 if(signal.aborted||!visible()||currentUser.id!==owner)throw Error("Sesión cambiada");
 const payload=result.data;
 if(!payload||!time(payload.server_at)||!Array.isArray(payload.accounts)||!Array.isArray(payload.agents)||!["full","delta","light"].includes(payload.mode)){publishConsoleApi(owner,"DELTA_SNAPSHOT",result.status,httpMs,"RESPONSE_ERROR");throw Error("Snapshot Virginia inválido");}
 return {...payload,consoleHttpStatus:result.status,consoleAttempt:attempt,wireBytes:new TextEncoder().encode(JSON.stringify(payload)).length,networkTiming:readNetworkTiming("https://ucmfiqvppsemplfarqme.supabase.co/rest/v1/rpc/olfx_command_delta_snapshot",httpStart),requestPhases:{auth:authMs,http:httpMs,merge:0}};
}
function canWarmStartup({admin,portalReady,hidden,locked,paused,offline,denied}){return !!(admin&&portalReady&&!hidden&&!locked&&!paused&&!offline&&!denied);}
function canPrewarmPortal(){
 const portal=$("portal");
 return !pageLeaving&&canWarmStartup({admin:allowed(),portalReady:!!portal&&portal.classList.contains("admin-mode")&&portal.classList.contains("portalReady")&&!portal.classList.contains("hidden"),hidden:document.hidden,locked:!!portal&&(portal.inert||portal.classList.contains("olfxPinLocked")),paused,offline:networkOffline,denied:accessDenied});
}
// Open only the socket on navigation intent; never join a private channel here.
let vaSocketWarmFlight=null,vaSocketWarmAt=0,vaSocketWarmOwner=null;
function warmVirginiaSocket(owner,now,opening=false){
 if((visible()&&!opening)||!canPrewarmPortal()||vaSocketWarmFlight||
    (vaSocketWarmOwner===owner&&now-vaSocketWarmAt<5000))return;
 const client=nativeVirginiaClient(),epoch=vaRealtimeEpoch;
 if(!client||client.realtime?.isConnected?.()||Date.now()<vaRealtimeBlockUntil)return;
 vaSocketWarmAt=now;vaSocketWarmOwner=owner;
 const task=(async()=>{
  const result=await readNativeVirginiaSession(client,owner);
  if(result.error||result.data?.session?.user?.id!==owner||!result.data.session.access_token||
     epoch!==vaRealtimeEpoch||!canPrewarmPortal()||currentUser.id!==owner||client!==vaRealtimeClient||
     (visible()&&!opening)||startingLive||liveChannel||client.realtime?.isConnected?.())return;
  client.realtime?.connect?.();
  setTimeout(()=>{
   if(client===vaRealtimeClient&&!visible()&&!startingLive&&!liveChannel&&
      typeof client.getChannels==="function"&&client.getChannels().length===0)client.realtime?.disconnect?.();
  },4000);
 })().catch(()=>{});
 vaSocketWarmFlight=task;
 void task.finally(()=>{if(vaSocketWarmFlight===task)vaSocketWarmFlight=null;});
}
function warmStartup(intent=false){
 if(!canPrewarmPortal()||(visible()&&!snapshot))return;
 const owner=currentUser.id,now=Date.now();
 if(startupWarmOwner!==owner){startupWarmOwner=owner;startupWarmAt=0;}
 // The document already preconnects Virginia HTTPS. Avoid racing the first RPC with a speculative WebSocket.
 if(vaTicketFlight||ticketUsable(vaTicket,vaTicketOwner,owner,now+5000)||now<vaTicketRetryAt)return;
 if(!intent&&startupWarmAt&&now-startupWarmAt<15000)return;
 startupWarmAt=now;
 void ensureVirginiaTicket(owner,true,now+5000).then(()=>{if(canPrewarmPortal()&&currentUser.id===owner)startupWarmHits++;}).catch(()=>{});
}
async function ensureVirginiaTicket(owner,warm=false,minAt=Date.now()){
 if(ticketUsable(vaTicket,vaTicketOwner,owner,minAt))return vaTicket;
 if(vaTicketFlight)return vaTicketFlight;
 if(!canPrewarmPortal()||(!visible()&&!warm)||currentUser.id!==owner)throw Error("Sesión no disponible");
 const abort=new AbortController(),epoch=vaTicketEpoch,started=performance.now(),timer=setTimeout(()=>abort.abort(),1400);
 vaTicketAbort=abort;
 const flight=(async()=>{
  const data=await requestVirginiaTicket(owner,abort.signal);
  if(!data?.payload||!data?.signature||!data?.labels||!ticketUsable(data,owner,owner))throw Error("Autorización Virginia");
  if(abort.signal.aborted||epoch!==vaTicketEpoch||!canPrewarmPortal()||(!visible()&&!warm)||currentUser.id!==owner)throw Error("Sesión cambiada");
  vaTicket=data;vaTicketOwner=owner;vaTicketRetryAt=0;vaAuthMs=Math.round(performance.now()-started);vaAuthCount++;if(warm)vaAuthWarmCount++;
  return data;
 })();
 vaTicketFlight=flight;
 try{return await flight;}catch(e){if(epoch===vaTicketEpoch)vaTicketRetryAt=Date.now()+(ticketUsable(vaTicket,vaTicketOwner,owner)?2000:15000);throw e;}finally{clearTimeout(timer);if(vaTicketFlight===flight){vaTicketFlight=null;vaTicketAbort=null;}}
}
function vaCircuitDelay(failures){return Math.min(120000,20000*Math.pow(2,Math.max(0,Math.min(failures-1,3))));}
function vaExpectedReconciliation(message){return ["Reconciliación Virginia necesaria","Réplica no suficientemente reciente","Directorio cambiado","Identidad de cuenta cambiada","Historial nuevo · reconciliar Virginia","Sesión cambiada","Sesión no disponible"].includes(message);}
function recordVirginiaFailure(message,now=Date.now()){
 vaFailovers++;
 // Reconcile locally in Virginia without treating the region as down.
 if(vaExpectedReconciliation(message))return;
 vaConsecutiveFailures++;vaCircuitUntil=now+vaCircuitDelay(vaConsecutiveFailures);vaCircuitReason=message;
}
function renewalDue(ticket,ticketOwner,owner,now,retryAt,flight){
 if(flight||now<retryAt)return false;
 return !ticket||ticketOwner!==owner||!Number.isFinite(Number(ticket.expires_at))||Number(ticket.expires_at)*1000<=now+18000;
}
function prewarmVirginiaTicket(){
 if(!visible()||paused||networkOffline||vaTicketFlight||Date.now()<vaTicketRetryAt||prioritizeFirstSnapshot(!!snapshot,pending,lastStarted,Date.now()))return;
 const now=Date.now(),owner=currentUser.id;
 if(!renewalDue(vaTicket,vaTicketOwner,owner,now,vaTicketRetryAt,!!vaTicketFlight))return;
 // Do not compete with a snapshot/heartbeat while the current ticket still has a safe margin.
 if(ticketUsable(vaTicket,vaTicketOwner,owner,now+4000)&&(pending||vaHeartbeatFlight||infraFlight||mt5RegionFlight||nextAt>0&&nextAt-now>=0&&nextAt-now<1500))return;
 void ensureVirginiaTicket(owner,true,now+10000).catch(()=>{});
}
function summarizeTransport(entry){
 if(!entry||!Number.isFinite(entry.duration))return null;
 const ms=n=>Math.max(0,Math.round(n));
 const detailed=entry.requestStart>0&&entry.responseStart>=entry.requestStart;
 return {duration:ms(entry.duration),protocol:entry.nextHopProtocol||null,dns:detailed&&entry.domainLookupStart>0?ms(entry.domainLookupEnd-entry.domainLookupStart):null,tcp:detailed&&entry.connectStart>0?ms(entry.connectEnd-entry.connectStart):null,tls:detailed&&entry.secureConnectionStart>0?ms(entry.connectEnd-entry.secureConnectionStart):null,ttfb:detailed?ms(entry.responseStart-entry.requestStart):null};
}
function readNetworkTiming(url,started){
 try{const entries=performance.getEntriesByName(url,"resource");const entry=entries.filter(e=>e.initiatorType==="fetch"&&e.startTime>=started-2).at(-1);return summarizeTransport(entry);}catch{return null;}
}
async function readVirginia(owner,outerSignal,initial=false){
 const epoch=joinEpoch,abort=new AbortController(),cancel=()=>abort.abort(),timer=setTimeout(cancel,1800);
 if(outerSignal.aborted)cancel();else outerSignal.addEventListener("abort",cancel,{once:true});
 try{
  const authStart=performance.now();
  const ticket=await ensureVirginiaTicket(owner);
  const authWait=performance.now()-authStart;
  if(abort.signal.aborted||epoch!==joinEpoch||!eligibleVirginia(initial)||!visible()||paused||currentUser.id!==owner)throw Error("Reconciliación Virginia necesaria");
  const base=vaBase&&vaBase.owner===owner&&Date.now()-vaBase.fullAt<300000?vaBase:null;
  const httpStart=performance.now();
  const response=await fetch("https://ucmfiqvppsemplfarqme.supabase.co/rest/v1/rpc/olfx_va_command_shadow",{method:"POST",headers:{"apikey":"sb_publishable_gZC8qPFG7IT99xU_kGRGlw_oO2410vE","Content-Type":"application/json"},body:JSON.stringify({p_payload:ticket.payload,p_signature:ticket.signature,p_known:base?.keys??null}),signal:abort.signal,priority:"high",cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer"});
  if(!response.ok){if((response.status===401||response.status===403)&&vaTicket===ticket){vaTicket=null;vaTicketOwner=null;}throw Error("HTTP Virginia "+response.status);}
  const data=await response.json();const httpMs=performance.now()-httpStart;const networkTiming=readNetworkTiming("https://ucmfiqvppsemplfarqme.supabase.co/rest/v1/rpc/olfx_va_command_shadow",httpStart);const mergeStart=performance.now();if(abort.signal.aborted||epoch!==joinEpoch||!eligibleVirginia(initial)||!visible()||paused||currentUser.id!==owner)throw Error("Reconciliación Virginia necesaria");
  const wireBytes=new TextEncoder().encode(JSON.stringify(data)).length;
  const rawAccounts=mergeVirginiaDelta(data,base?.accounts,base?.keys);
  const verified=validateVirginia({...data,mode:"full",accounts:rawAccounts},ticket.labels,lastHttpServerAt,vaReplay);
  vaBase={owner,accounts:rawAccounts,keys:data.keys,fullAt:data.mode==="full"?Date.now():base.fullAt};
  return {...verified,mode:data.mode,wireBytes,networkTiming,requestPhases:{auth:Math.round(authWait),http:Math.round(httpMs),merge:Math.round(performance.now()-mergeStart)}};
 }finally{clearTimeout(timer);outerSignal.removeEventListener("abort",cancel);}
}
function initialReadWait(hasSnapshot,force,subscribed,deadline,now){return hasSnapshot&&!force&&!subscribed&&deadline>now;}
function originReconciliationReason({overflow,recovering,hasFailed,subscribed,dirtyState,reason,originRequired}){if(overflow)return "Desborde de eventos pendientes";if(recovering)return "Recuperación de red";if(hasFailed)return "Recuperación de consulta";if(!subscribed)return "Realtime no suscrito";if(dirtyState)return reason||"Invalidación de datos";if(originRequired)return "Base Virginia pendiente";return "Reconciliación Virginia";}
function recordSpike(total,va,origin,region,reason,outcome){if(!Number.isFinite(total)||total<150)return;const label=Math.round(total)+" ms · "+region+" · VA "+(va===null?"—":va+" ms")+" · OR "+(origin===null?"—":origin+" ms")+" · "+outcome+(outcome==="OK"&&region==="Virginia"&&vaRequestPhases?" · auth "+vaRequestPhases.auth+" / HTTP "+vaRequestPhases.http+" / merge "+vaRequestPhases.merge+" ms":"")+(reason?" · "+reason:"");spikeCount++;lastSpike=label;if(!highestSpike||total>highestSpike.total)highestSpike={total,label};matrixLog("Pico RTT · "+label,"warn");}
async function refresh(force=false){if(networkOffline||!visible()||paused)return;if(!force&&Date.now()<vaResumeUntil){nextAt=Math.max(nextAt||0,vaResumeUntil);return;}if(pending){if(force)coalescedRequests++;return}if(initialReadWait(!!snapshot,force,liveStatus==="SUBSCRIBED",initialJoinDeadline,Date.now())){initialJoinDeferrals++;nextAt=initialJoinDeadline;return;}const owner=currentUser.id;if(accountOwner&&accountOwner!==owner)clear();accountOwner=owner;const initialVirginia=!snapshot;if(initialVirginia&&startupOpenedAt===null)startupOpenedAt=performance.now();/* V6: authoritative native delta RPC is the sole production HTTP route. Signed heartbeat and private Realtime retain their existing independent ticket checks. */liveDuringHttp=new Map(liveQueue);pending=true;dirty=false;lastStarted=Date.now();$("ocNext").textContent="RX…";$("ocRefresh").disabled=true;controller=new AbortController();let requestTimedOut=false;const requestEpoch=networkEpoch,wallStart=Date.now(),requestController=controller,timer=setTimeout(()=>{requestTimedOut=true;requestController.abort();},12000),start=performance.now();let phaseVa=null,phaseOr=null,phaseRegion="Sin respuesta",phaseReason="",phaseOutcome="Error",phaseStarted=false;try{const conditional=canReuseHttpBase({recovering:!!recoveryAt,hasFailed:failed,knownKeys:apiKeys,revision:apiRevision,accounts:confirmedAccounts,age:Date.now()-lastFullAt});
const known=conditional?apiKeys:null,revision=conditional?apiRevision:null;
let data,region="Virginia",nativeRead=true,fallback="";
phaseStarted=true;phaseRegion=region;
const nativeStart=performance.now();
try{data=await readVirginiaNative(owner,requestController.signal,known);}
finally{phaseVa=Math.round(performance.now()-nativeStart);vaLastAttemptMs=phaseVa;}
if(requestEpoch!==networkEpoch||networkOffline||!allowed()||currentUser.id!==owner||!visible()||paused)return;
lastApiBytes=data.wireBytes??new TextEncoder().encode(JSON.stringify(data)).length;
const mergeStarted=performance.now();
const modern=["full","delta","light"].includes(data?.mode);
const mode=modern?data.mode:data?.unchanged===true?"light":"full";
if(modern&&nativeRead){
 if(!data.keys||Array.isArray(data.keys)||typeof data.keys!=="object"||!Array.isArray(data.accounts))throw Error("Respuesta delta inválida");
 const keys=Object.keys(data.keys),validKey=x=>typeof x==="string"&&/^[a-f0-9]{32}$/.test(x);
 if(keys.some(k=>!validKey(data.keys[k])))throw Error("Claves delta inválidas");
 if(mode!=="full"&&(!known||!Array.isArray(confirmedAccounts)))throw Error("Base delta no disponible");
 if(mode==="light"){
  // Light responses do not contain changed accounts. Validate the entire key set,
  // then reuse the previously verified order without rebuilding/sorting a map.
  if(data.accounts.length!==0||Object.keys(known).length!==keys.length)throw Error("Respuesta ligera delta inválida");
  const baseIds=new Set(confirmedAccounts.map(a=>a.id));
  for(const id of keys){if(known[id]!==data.keys[id]||!baseIds.has(id))throw Error("Faltan cambios delta");}
  // Preserve the old behavior if a malformed base contains extra or duplicate IDs.
  if(baseIds.size!==confirmedAccounts.length||baseIds.size!==keys.length)throw Error("Base delta no válida");
  data={...data,accounts:confirmedAccounts.map(a=>({...a}))};
 }else{
  const merged=new Map((mode==="full"?[]:confirmedAccounts).map(a=>[a.id,a]));
  const incoming=new Map(data.accounts.map(a=>[a.id,a]));
  if(incoming.size!==data.accounts.length||[...incoming.keys()].some(id=>!Object.prototype.hasOwnProperty.call(data.keys,id)))throw Error("Cuentas delta inválidas");
  for(const id of keys){if(!incoming.has(id)&&(!known||known[id]!==data.keys[id]||!merged.has(id)))throw Error("Faltan cambios delta");}
  for(const [id,row] of incoming)merged.set(id,row);
  for(const id of merged.keys())if(!Object.prototype.hasOwnProperty.call(data.keys,id))merged.delete(id);
  data={...data,accounts:[...merged.values()].sort((a,b)=>time(b.last_sync_at)-time(a.last_sync_at)||String(a.id).localeCompare(String(b.id)))};
 }
}else if(nativeRead&&mode==="light"){if(!revision||data.revision!==revision||!Array.isArray(confirmedAccounts))throw Error("Revisión de snapshot no válida");data={...data,accounts:confirmedAccounts};}
if(!Array.isArray(data?.accounts)||!Array.isArray(data?.agents))throw Error("Snapshot no disponible");
if(region==="Virginia"&&nativeRead){if(data.requestPhases)data.requestPhases.merge=Math.round(performance.now()-mergeStarted);publishConsoleApi(owner,"DELTA_SNAPSHOT",data.consoleHttpStatus,data.requestPhases?.http,"VERIFIED",data.networkTiming?.ttfb,data.consoleAttempt);}
accessDenied=false;lastRtt=Math.round(performance.now()-start);if(startupOpenedAt!==null&&startupReadyMs===null){startupReadyMs=Math.round(performance.now()-startupOpenedAt);startupFirstRtt=lastRtt;startupFirstRpc=Number.isFinite(data.requestPhases?.http)?data.requestPhases.http:null;matrixLog("Inicio Virginia · RTT "+startupFirstRtt+" ms · meta <70 ms "+(startupFirstRtt<70?"cumplida":"no cumplida"),startupFirstRtt<70?"ok":"warn");}phaseOutcome="OK";httpFailures=0;
vaNetworkTiming=region==="Virginia"?data.networkTiming:null;vaRequestPhases=region==="Virginia"?data.requestPhases:null;if(vaRequestPhases){for(const key of ["auth","http","merge"]){const v=vaRequestPhases[key];if(Number.isFinite(v)){vaPhaseSamples[key].push(v);if(vaPhaseSamples[key].length>60)vaPhaseSamples[key].shift();}}}apiRegion=region;vaAge=nativeRead?null:Number(data.replica_age_seconds);vaFallback=fallback;vaRouteSamples[region].push(lastRtt);if(vaRouteSamples[region].length>60)vaRouteSamples[region].shift();lastApiMode=region+" · "+(nativeRead?"Nativa · ":"")+(mode==="light"?"Ligera · sin cambios MT5":mode==="delta"?"Delta · cuentas modificadas":"Completa");
if(mode==="light"){lastFastRtt=lastRtt;fastHits++;}else if(mode==="delta"){lastDeltaRtt=lastRtt;deltaHits++;}else{lastFullRtt=lastRtt;fullHits++;lastFullAt=Date.now();}
apiKeys=nativeRead&&modern?data.keys:null;apiRevision=null;if(!(nativeRead&&modern&&mode==="light"))confirmedAccounts=data.accounts.map(a=>({...a}));
dbMs=num(data.database_ms);sampleMode(modeSamples,mode,lastRtt);sampleMode(modeDbSamples,mode,dbMs);if(dbMs!==null){dbSamples.push(dbMs);dbSamples=dbSamples.slice(-60)}if(recoveryAt){recoveryMs=Date.now()-recoveryAt;recoveryAt=0;watchdogReason="Conexión reconciliada"}const wallEnd=Date.now(),serverStart=time(data.server_at),serverEnd=time(data.server_finished_at);if(nativeRead&&serverStart&&serverEnd>=serverStart){const lower=serverEnd-wallEnd,upper=serverStart-wallStart,uncertainty=(upper-lower)/2;if(uncertainty>=0&&(clockUncertainty===null||uncertainty<=clockUncertainty*1.2)){clockOffset=(upper+lower)/2;clockUncertainty=uncertainty;}}if(region==="Virginia"&&vaRequestPhases&&Number.isFinite(vaRequestPhases.http))observeAdaptiveLatency(vaRequestPhases.http);samples.push(lastRtt);samples=samples.slice(-30);pollCount++;matrixLog("Consulta "+region+" "+mode+" OK · "+lastRtt+" ms · "+data.accounts.length+" cuentas"+(region==="Virginia"&&vaRequestPhases?" · auth "+vaRequestPhases.auth+" / HTTP "+vaRequestPhases.http+" / merge "+vaRequestPhases.merge+" ms":"")+(nativeRead&&fallback?" · Reconciliación Virginia: "+fallback:""),"ok");lastHttpAt=Date.now();lastHttpServerAt=time(data.server_at);const replayedVersions=new Map(liveVersions);liveVersions.clear();if(!nativeRead){if(initialVirginia)vaOriginRequired=dirty||liveStatus!=="SUBSCRIBED";for(const [key,row] of vaReplay){if(time(row.changed_at)>lastHttpServerAt){const queued=liveQueue.get(key);if(!queued||time(row.changed_at)>=time(queued.changed_at))liveQueue.set(key,row);}}}else{vaOriginRequired=dirty||liveStatus!=="SUBSCRIBED";vaReplayOverflow=false;}for(const [key,row] of vaReplay){if(time(row.changed_at)<=lastHttpServerAt)vaReplay.delete(key);}/* Replay newer live events into the authoritative HTTP base before painting; do not double-count already delivered events. */for(const [key,row] of liveDuringHttp){const queued=liveQueue.get(key);if(!queued||time(row.changed_at)>=time(queued.changed_at))liveQueue.set(key,row);}acceptSnapshot(flushLive(data,replayedVersions)||data,"http");
}catch(e){if((!requestController.signal.aborted||requestTimedOut)&&requestEpoch===networkEpoch&&!networkOffline&&!paused&&allowed()&&currentUser.id===owner&&visible()){httpFailures++;if(!failed)addEvent("No se pudo consultar el snapshot","error");matrixLog("Virginia · consulta fallida · "+String(e.message||"Sin datos nuevos").slice(0,120),"error");nxHasDelta=false;failed=true;state($("ocConnection"),"error").textContent=/sesión|sesion/i.test(String(e.message||""))?"● Virginia · vuelve a iniciar sesión":"● Error de consulta Virginia";$("ocUpdated").textContent=snapshot?"Datos anteriores: "+date(snapshot.server_at):"Sin datos verificados";changedAccounts.clear();heartbeatChanged=false;if(snapshot)paint();else flow()}}finally{if(phaseStarted&&(!requestController.signal.aborted||requestTimedOut)&&requestEpoch===networkEpoch&&allowed()&&currentUser.id===owner&&visible()&&!paused&&!networkOffline){recordSpike(phaseOutcome==="OK"?lastRtt:performance.now()-start,phaseVa,phaseOr,phaseRegion,phaseReason,phaseOutcome);}clearTimeout(timer);liveDuringHttp.clear();controller=null;pending=false;nextAt=networkOffline?0:requestEpoch!==networkEpoch||requestController.signal.aborted&&!requestTimedOut?Date.now():dirty&&!failed?Math.max(Date.now()+100,lastStarted+MIN_QUERY_MS):Date.now()+(initialVirginia&&apiRegion==="Virginia"&&!failed?Math.min(15000,backupDelay()):backupDelay());scheduleLive();$("ocRefresh").disabled=false;if(visible())paintMatrix();}}

/* Virginia shadow benchmark: direct REST, short-lived admin ticket, no production state mutation. */
const vaProbe=document.createElement("button");vaProbe.type="button";vaProbe.id="ocVirginiaProbe";vaProbe.textContent="Virginia · RTT";vaProbe.title="Medición directa de Virginia sin modificar los datos mostrados";$("nxProbes").append(vaProbe);
const vaStatus=el("span","","oc-va-probe-status");vaStatus.setAttribute("role","status");vaStatus.setAttribute("aria-live","polite");vaStatus.style.cssText="display:none;font-size:11px;max-width:280px;white-space:normal;line-height:1.4";vaProbe.after(vaStatus);
function compareDirectKeys(a,b){return a?.mode===b?.mode&&JSON.stringify(Object.entries(a?.keys||{}).sort())===JSON.stringify(Object.entries(b?.keys||{}).sort());}
const directButton=document.createElement("button");directButton.type="button";directButton.id="ocDirectAB";directButton.textContent="Direct V7 · comparar";directButton.title="Compara seis pares de lecturas firmadas; no cambia la ruta principal";vaProbe.after(directButton);
const directStatus=el("span","","oc-direct-ab-status");directStatus.setAttribute("role","status");directStatus.setAttribute("aria-live","polite");directStatus.style.cssText="font-size:11px;max-width:320px;white-space:normal";directButton.after(directStatus);
async function directABRead(kind,body,signal){
 const direct=kind==="direct",started=performance.now();
 const res=await fetch(direct?"https://ucmfiqvppsemplfarqme.supabase.co/functions/v1/olfx-direct-transport":"https://ucmfiqvppsemplfarqme.supabase.co/rest/v1/rpc/olfx_va_command_shadow",{method:"POST",headers:direct?{"Content-Type":"text/plain;charset=UTF-8"}:{"apikey":"sb_publishable_gZC8qPFG7IT99xU_kGRGlw_oO2410vE","Content-Type":"application/json"},body,signal,credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer"});
 if(!res.ok)throw Error(kind+" HTTP "+res.status);
 const data=await res.json();return {data,ms:Math.round(performance.now()-started)};
}
async function runDirectAB(){
 if(directAB.running||!visible()||!canPrewarmPortal()||!snapshot)return;
 const owner=currentUser.id,epoch=++directRun,abort=new AbortController();directAbort=abort;
 directAB={running:true,pairs:[],skipped:0,error:""};directButton.disabled=true;
 const active=()=>epoch===directRun&&!abort.signal.aborted&&visible()&&canPrewarmPortal()&&currentUser.id===owner;
 try{
  for(let i=0;i<6;i++){
   if(!active())return;
   directStatus.textContent="Comparando "+(i+1)+"/6 · ruta principal intacta";
   const ticket=await ensureVirginiaTicket(owner,true,Date.now()+10000);
   if(!active())return;
   const base=vaBase&&vaBase.owner===owner&&Date.now()-vaBase.fullAt<300000?vaBase:null;
   const body=JSON.stringify({p_payload:ticket.payload,p_signature:ticket.signature,p_known:base?.keys??null});
   const read=async kind=>{const c=new AbortController(),cancel=()=>c.abort(),timer=setTimeout(cancel,4000);abort.signal.addEventListener("abort",cancel,{once:true});try{if(!active())throw Error("Prueba cancelada");return await directABRead(kind,body,c.signal);}finally{clearTimeout(timer);abort.signal.removeEventListener("abort",cancel);}};
   const first=i%2?"direct":"rest",second=i%2?"rest":"direct";
   const a=await read(first),b=await read(second);if(!active())return;
   const rest=first==="rest"?a:b,direct=first==="direct"?a:b;
   for(const sample of [rest,direct]){
    const accounts=mergeVirginiaDelta(sample.data,base?.accounts,base?.keys);
    validateVirginia({...sample.data,mode:"full",accounts},ticket.labels,0,new Map());
   }
   if(compareDirectKeys(rest.data,direct.data))directAB.pairs.push({rest:rest.ms,direct:direct.ms});else directAB.skipped++;
   refreshHealth();
  }
  const pairs=directAB.pairs;
  directStatus.textContent=pairs.length?"REST "+percentile(pairs.map(p=>p.rest),.5)+" ms · Direct "+percentile(pairs.map(p=>p.direct),.5)+" ms · "+pairs.length+" pares":"Sin pares comparables";
 }catch(e){if(active()){directAB.error=String(e.message||"Error de prueba").slice(0,100);directStatus.textContent=directAB.error;}}
 finally{if(epoch===directRun){directAB.running=false;directAbort=null;refreshHealth();}directButton.disabled=false;}
}
directButton.addEventListener("click",()=>void runDirectAB());

async function probeVirginia(){
 if(!visible()||networkOffline||paused||vaProbe.disabled)return;
 const owner=currentUser.id,epoch=networkEpoch,abort=new AbortController(),timer=setTimeout(()=>abort.abort(),12000),reference=lastRtt;
 const stillValid=()=>visible()&&!paused&&!networkOffline&&currentUser.id===owner&&epoch===networkEpoch;
 vaProbe.disabled=true;vaStatus.style.display="";vaStatus.textContent="Midiendo Virginia…";
 try{
  const ticketStart=performance.now();const ticket=await requestVirginiaTicket(owner,abort.signal);const ticketMs=Math.round(performance.now()-ticketStart);
  if(!ticket?.payload||!ticket?.signature||!stillValid())throw Error("Autorización no disponible");
  let keys=null,fullMs=null,age=null;const lightTimes=[];
  for(let i=0;i<3;i++){
   if(!stillValid())throw Error("Prueba cancelada");
   const t=performance.now();
   const response=await fetch("https://ucmfiqvppsemplfarqme.supabase.co/rest/v1/rpc/olfx_va_command_shadow",{method:"POST",headers:{"apikey":"sb_publishable_gZC8qPFG7IT99xU_kGRGlw_oO2410vE","Content-Type":"application/json"},body:JSON.stringify({p_payload:ticket.payload,p_signature:ticket.signature,p_known:keys}),signal:abort.signal,cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer"});
   if(!response.ok)throw Error("Virginia HTTP "+response.status);
   const data=await response.json(),ms=Math.round(performance.now()-t);
   if(data.environment!=="virginia_staging"||!["full","light","delta"].includes(data.mode)||!data.keys||!Array.isArray(data.accounts)||!Array.isArray(data.agents))throw Error("Respuesta inválida");
   if(i===0){if(data.mode!=="full")throw Error("Snapshot incompleto");fullMs=ms;}else lightTimes.push(ms);
   age=Math.round(Number(data.replica_age_seconds));keys=data.keys;
  }
  if(!stillValid())return;
  vaStatus.textContent="VA: completa "+fullMs+" ms · siguientes "+lightTimes.join(" / ")+" ms · datos "+age+" s · OR último "+(reference===null?"—":reference+" ms")+" · autorización "+ticketMs+" ms";
  vaStatus.title="Mediciones reales del navegador. Virginia emite los tickets y es la ruta HTTP preferida; Realtime, tickets, consultas y reconciliación usan únicamente Virginia; sin respaldo regional.";
 }catch(e){if(stillValid())vaStatus.textContent="Virginia: prueba no disponible ("+(e.name==="AbortError"?"timeout":"verifica conexión")+")";}
 finally{clearTimeout(timer);vaProbe.disabled=false;if(!stillValid()){vaStatus.textContent="";vaStatus.style.display="none";}}
}
vaProbe.addEventListener("click",()=>void probeVirginia());

$("ocRefresh").addEventListener("click",()=>void refresh(true));$("ocFlow").addEventListener("click",e=>{const b=e.target.closest("[data-node]");if(b){activeNode=Number(b.dataset.node);flow();showNexusDetail("nxTrace")}});$("ocTrace").addEventListener("change",flow);$("ocSearch").addEventListener("input",accounts);$("ocFilter").addEventListener("change",accounts);$("ocRows").addEventListener("click",e=>{const manage=e.target.closest("[data-manage-mt5-student]");if(manage){if(allowed())window.olonAdminMt5?.openStudent?.(manage.dataset.manageMt5Student);return;}const group=e.target.closest("[data-mt5-student]");if(group){if(expandedMt5Students.has(group.dataset.mt5Student))expandedMt5Students.delete(group.dataset.mt5Student);else expandedMt5Students.add(group.dataset.mt5Student);accounts();return;}const b=e.target.closest("[data-account]");if(b){selectedAccount=b.dataset.account;$("ocTrace").value=selectedAccount;accounts();flow()}});function resumeVirginiaRead(){vaResumeUntil=Date.now()+400;nextAt=vaResumeUntil;renderAgentSummary();}
document.addEventListener("visibilitychange",()=>{if(visible()&&!paused&&!networkOffline){resumeVirginiaRead();}else{controller?.abort();stopLive(false,document.hidden);}});window.addEventListener("pagehide",()=>{pageLeaving=true;controller?.abort();stopLive();});window.addEventListener("pageshow",e=>{pageLeaving=false;if(e.persisted&&visible()&&!paused&&!networkOffline)resumeVirginiaRead();});window.addEventListener("offline",()=>networkChange("Red desconectada",true));window.addEventListener("online",()=>networkChange("Red recuperada",false));const net=navigator.connection;if(net?.addEventListener){let networkType=net.type;net.addEventListener("change",()=>{if(net.type&&networkType!==net.type){networkType=net.type;if(visible()&&!paused&&!networkOffline)networkChange("Cambio de conexión",false)}})}
const startupIntent=e=>{if(e.target instanceof Element&&e.target.closest('[data-admin-open="olfxCommandCenterBlock"]')&&canPrewarmPortal()){warmVirginiaSocket(currentUser.id,Date.now(),true);warmStartup(true);}};
document.addEventListener("pointerover",startupIntent,{passive:true});
document.addEventListener("pointerdown",startupIntent,{passive:true,capture:true});
document.addEventListener("focusin",startupIntent);
setInterval(()=>{if(!allowed()||accountOwner&&currentUser.id!==accountOwner||startupWarmOwner&&currentUser.id!==startupWarmOwner){if(accountOwner||liveChannel||startingLive||vaTicket||vaTicketFlight||startupWarmOwner){controller?.abort();clear()}return}if(!canPrewarmPortal()){if(vaTicket||vaTicketFlight||liveChannel||startingLive||vaHeartbeatFlight||pending||(vaHeartbeatOwner&&!canRetainHeartbeat(document.hidden))){controller?.abort();stopLive(false,document.hidden);}startupWarmOwner=null;startupWarmAt=0;return}if(!visible()||paused){if(liveChannel||startingLive){stopLive(!paused);controller?.abort();}if(!paused)warmStartup();return}if(!networkOffline){watchTransport();if(!pending&&Date.now()>=nextAt)void refresh();startLive();prewarmVirginiaTicket();void readVirginiaHeartbeat()}if((snapshot||vaHeartbeatReceivedAt||nxHeartbeatError)&&Date.now()-lastHealthTick>=(latencyProtection()?3000:1500)&&!secondaryPaintDeferred()){lastHealthTick=Date.now();renderAgentSummary();const healthState=[agentState(heartbeatAgents(),Date.now()).s,...(snapshot?.accounts||[]).map(accountState)];if(snapshot&&changedSection("health-states",healthState))paint();else{flow();if(snapshot)refreshHealth()}}tickMatrix()},250);
window.olfxCommandCenter={activate:()=>{if(!visible()||paused||networkOffline)return;if(!snapshot&&startupOpenedAt===null)startupOpenedAt=performance.now();if(!snapshot){const first=refresh();void first.then(()=>{if(visible()&&!paused&&!networkOffline)startLive();});return first;}warmStartup(true);startLive();if(!activateNeedsHttp({hasSnapshot:!!snapshot,sameOwner:accountOwner===currentUser.id,subscribed:liveStatus==="SUBSCRIBED",hasFailed:failed,recovering:!!recoveryAt,dirtyState:dirty,httpAge:Date.now()-lastHttpAt,eventAge:Date.now()-lastReceiveAt})){paint();return;}return refresh();}};
})();