// Chat page hook
document.addEventListener("DOMContentLoaded", function(){
  const originalShowPageForChat = typeof showPage === "function" ? showPage : null;
  if(originalShowPageForChat){
    window.showPage = function(id, btn){
      originalShowPageForChat(id, btn);
      if(id === "adminChat" && typeof loadAdminChatInbox === "function") loadAdminChatInbox();
    };
  }
});

// ===== OLON AUDIO ENGINE — REAL KEYBOARD SAMPLE (November 2026) =====
(function(){
  "use strict";
  // Temporarily disabled globally until administration requests reactivation.
  const KEYBOARD_SOUND_ENABLED = false;
  const KEYBOARD_URL = "./assets/keyboard-click.mp3?v=20261107-keyboard-fix-2";
  let audioContext = null;
  let lastClick = 0;
  let lastKey = 0;
  let lastMessage = 0;
  let keyIndex = 0;
  const keyboardPool = [];

  function soundEnabled(){
    try { return localStorage.getItem("olon_sound_enabled") !== "false"; }
    catch { return true; }
  }

  function getCtx(){
    if(!audioContext){
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if(!AudioContextClass) return null;
      audioContext = new AudioContextClass();
    }
    return audioContext;
  }

  function unlockAudio(){
    try {
      const context = getCtx();
      if(context && context.state === "suspended"){
        context.resume().catch(() => {});
      }
    } catch(error){ /* Audio cannot prevent interaction. */ }
  }

  function tone(freq=520,duration=.05,volume=.025,type="sine",delay=0){
    if(!soundEnabled()) return;
    try{
      const ctx = getCtx();
      if(!ctx) return;
      if(ctx.state === "suspended") ctx.resume().catch(() => {});
      const when = ctx.currentTime + delay;
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type=type;
      oscillator.frequency.setValueAtTime(freq,when);
      gain.gain.setValueAtTime(.0001,when);
      gain.gain.exponentialRampToValueAtTime(volume,when+.005);
      gain.gain.exponentialRampToValueAtTime(.0001,when+Math.max(.016,duration));
      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.start(when);
      oscillator.stop(when+duration+.025);
    }catch(error){ /* Unsupported audio device. */ }
  }

  function createKeyboardSamples(){
    if(!KEYBOARD_SOUND_ENABLED || keyboardPool.length) return;
    if(typeof window.Audio !== "function") return;
    for(let i=0;i<5;i++){
      const audio = new Audio(KEYBOARD_URL);
      audio.preload="auto";
      keyboardPool.push(audio);
    }
    // Preload early so the first real user gesture can play immediately.
    keyboardPool[0].load();
  }

  function playKeyboardSample(volume=.80){
    if(!KEYBOARD_SOUND_ENABLED || !soundEnabled()) return false;
    try{
      createKeyboardSamples();
      if(!keyboardPool.length){
        tone(960,.035,.055,"triangle");
        return true;
      }
      const audio = keyboardPool[keyIndex++ % keyboardPool.length];
      audio.pause();
      try { audio.currentTime=0; } catch(error) {}
      audio.playbackRate=1;
      audio.volume=Math.max(0,Math.min(1,volume));
      // play() is called synchronously during click/keydown, before any await,
      // as required by iOS Safari and other gesture-restricted browsers.
      const promise = audio.play();
      if(promise && typeof promise.catch === "function"){
        promise.catch(() => tone(960,.035,.06,"triangle"));
      }
      return true;
    }catch(error){
      tone(960,.035,.06,"triangle");
      return true;
    }
  }

  function playMechanicalKeySound(){
    const now=Date.now();
    if(now-lastKey<38) return;
    lastKey=now;
    playKeyboardSample(.48);
  }

  function playBackspaceSound(){ playKeyboardSample(.50); }
  function playPasteSound(){ playKeyboardSample(.65); }
  function playHoverSound(){ /* Hover intentionally silent. */ }

  function playClickSound(){
    const now=Date.now();
    if(now-lastClick<75) return;
    lastClick=now;
    playKeyboardSample(.85);
  }

  function playPortalLoadingSound(){
    tone(250,.075,.016,"sine");
    tone(500,.075,.014,"triangle",.09);
  }

  function playNewMessageSound(){
    const now=Date.now();
    if(now-lastMessage<1200) return;
    lastMessage=now;
    tone(720,.075,.024,"sine");
    tone(980,.085,.021,"triangle",.09);
  }

  function testKeyboardSound(){
    if(!soundEnabled()) return false;
    // Explicit button interaction, no extra throttling.
    return playKeyboardSample(.95);
  }

  function setupAudioEvents(){
    createKeyboardSamples();
    // Only unlock once; no async unlock operation before the actual click sound.
    document.addEventListener("pointerdown",unlockAudio,{once:true,passive:true});
    document.addEventListener("touchstart",unlockAudio,{once:true,passive:true});

    document.addEventListener("click",function(e){
      if(e.target?.closest?.("#soundTestBtn")) return;
      if(e.target?.closest?.("button,a,[role='button'],.nav button,.calDay:not(.empty),.adminChatUser")){
        playClickSound();
      }
    },true);

    document.addEventListener("keydown",function(e){
      if(e.ctrlKey||e.metaKey||e.altKey||e.repeat) return;
      const target=e.target;
      const typing=target && (target.matches?.("input,textarea,[contenteditable='true']") || target.isContentEditable);
      if(typing){
        if(e.key.length===1) playMechanicalKeySound();
        else if(e.key==="Backspace"||e.key==="Delete") playBackspaceSound();
        else if(e.key==="Enter") playClickSound();
      } else if((e.key==="Enter"||e.key===" ") && target?.closest?.("button,a,[role='button']")){
        playClickSound();
      }
    });

    document.addEventListener("paste",function(e){
      const target=e.target;
      if(target?.matches?.("input,textarea,[contenteditable='true']")||target?.isContentEditable) playPasteSound();
    });
  }

  window.getOlonAudio=getCtx;
  window.unlockOlonAudio=unlockAudio;
  window.isSoundEnabled=soundEnabled;
  window.playOlonTone=tone;
  window.playMechanicalKeySound=playMechanicalKeySound;
  window.playBackspaceSound=playBackspaceSound;
  window.playPasteSound=playPasteSound;
  window.playHoverSound=playHoverSound;
  window.playClickSound=playClickSound;
  window.playPortalLoadingSound=playPortalLoadingSound;
  window.playNewMessageSound=playNewMessageSound;
  window.testOlonKeyboardSound=testKeyboardSound;

  if(document.readyState==="loading") document.addEventListener("DOMContentLoaded",setupAudioEvents,{once:true});
  else setupAudioEvents();
})();

const SUPABASE_URL = "https://xanhhfashgkyrvphprts.supabase.co";
const SUPABASE_KEY = "sb_publishable_JQ9TWOn3GvY2nTth0JLHIQ_AtTgwz8B";
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

let olonLoaderTimeout=null;
let olonStartupLoaderShown=false;
function showPortalLoader(message,{signIn=false}={}){
  // Only initial document startup or an explicit sign-in may open the splash.
  // Background recovery, scroll, focus and data refresh must stay unobtrusive.
  const portal=document.getElementById("portal");
  if(portal&&!portal.classList.contains("hidden"))return;
  if(!signIn&&olonStartupLoaderShown)return;
  olonStartupLoaderShown=true;
  const loader=$("olonLoader");
  if(!loader)return;
  loader.dataset.managed="true";
  const status=$("portalLoaderStatus");if(status)status.textContent=message;
  loader.hidden=false;
  const auth=$("auth");if(auth)auth.inert=true;
  clearTimeout(olonLoaderTimeout);
  // The splash screen must never mask the portal indefinitely on an unresponsive network.
  olonLoaderTimeout=setTimeout(()=>{
    loader.hidden=true;
    if(auth)auth.inert=false;
    if(!document.body.classList.contains("olonMaintenanceBlocked")){
      const notice=document.getElementById("olonMaintenanceConnectionNotice");
      if(notice)notice.hidden=false;
    }
  },12000);
}
function hidePortalLoader(){
  clearTimeout(olonLoaderTimeout);
  const loader=$("olonLoader");
  if(loader){loader.hidden=true;delete loader.dataset.managed;}
  const auth=$("auth");if(auth)auth.inert=false;
}

// Totales públicos agregados por el servidor (sin exponer perfiles ni resultados privados).
let olonMetricsRequest=null;
async function olonFetchPublicMetrics(){
 if(!olonMetricsRequest) olonMetricsRequest=supabaseClient.rpc("olon_public_portal_metrics")
  .then(({data,error})=>{if(error)throw error;return Array.isArray(data)?data[0]:data;})
  .catch(e=>{olonMetricsRequest=null;throw e;});
 return olonMetricsRequest;
}
async function updateAuthStudentCount(){
 const el=document.getElementById("authActiveStudents");
 if(!el)return;
 try{
  const data=await olonFetchPublicMetrics();
  el.textContent=Number(data?.active_students||0).toLocaleString("en-US");
 }catch(e){console.warn("No se pudo cargar total de estudiantes",e);el.textContent="—";}
}
async function updateAuthTradeCount(){
 const el=document.getElementById("authTradesRegistered");
 if(!el)return;
 try{
  const data=await olonFetchPublicMetrics();
  el.textContent=Number(data?.registered_trades||0).toLocaleString("en-US");
 }catch(e){console.warn("No se pudo cargar total de registros",e);el.textContent="—";}
}
async function loadTop3LoginStudents(){
 const box=document.getElementById("top3LoginList");
 if(box)box.innerHTML='<div class="top3Empty">El rendimiento de los estudiantes es privado. Inicia sesión para ver tu posición en el ranking.</div>';
}
function updateAuthRealStats(){
 updateAuthStudentCount();
 updateAuthTradeCount();
}

// ===== LIVE CHAT OLON SUPABASE =====
let selectedChatStudentId = null;
let chatRefreshTimer = null;


let lastStudentUnreadCount = Number(localStorage.getItem("olon_last_student_unread") || 0);
let lastAdminUnreadCount = Number(localStorage.getItem("olon_last_admin_unread") || 0);




function chatTime(value){
  try{
    return new Date(value).toLocaleString("es-PR", {month:"short", day:"numeric", hour:"numeric", minute:"2-digit"});
  }catch(e){ return ""; }
}

function escapeHTML(str){
  return String(str || "").replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[m]));
}

// ===== OLFX ASSISTANT — VIRGINIA / READ ONLY =====
let assistantOwner=null, assistantInboxFlight=null, assistantUnreadFlight=null, assistantAdminFlight=null;
let assistantStudents=[], assistantLastSend=null, assistantSending=false;
const ASSISTANT_URL="https://ucmfiqvppsemplfarqme.supabase.co/functions/v1/olfx-assistant";
const ASSISTANT_KEY="sb_publishable_gZC8qPFG7IT99xU_kGRGlw_oO2410vE";
async function assistantRequest(action,params={}){
  const owner=currentUser?.id;
  if(!owner)throw Error("session");
  const {data,error}=await supabaseClient.auth.getSession();
  if(error||data?.session?.user?.id!==owner||!data.session.access_token)throw Error("session");
  const response=await fetch(ASSISTANT_URL,{method:"POST",headers:{Authorization:"Bearer "+data.session.access_token,apikey:ASSISTANT_KEY,"Content-Type":"application/json"},body:JSON.stringify({action,...params}),signal:AbortSignal.timeout(18000)});
  if(currentUser?.id!==owner)throw Error("session changed");
  if(!response.ok)throw Error("assistant:"+response.status);
  return response.json();
}
function assistantBadge(n,notify=false){
  const badge=document.getElementById("studentChatBadge");
  const fab=document.getElementById("chatFab");
  if(!badge)return;
  n=Math.max(0,Number(n)||0);
  if(notify&&n>lastStudentUnreadCount&&typeof playNewMessageSound==="function")playNewMessageSound();
  lastStudentUnreadCount=n;
  badge.textContent=n>=100?"99+":String(n);
  badge.classList.toggle("show",n>0);
  badge.hidden=n===0;
  fab?.classList.toggle("olfx-assistant-unread",n>0);
  fab?.setAttribute("aria-label","OLFX Assistant, "+n+" mensajes sin leer");
}
function updateStudentUnreadBadge(messages){
  assistantBadge((messages||[]).filter(m=>!m.is_read).length);
}
function assistantRender(messages){
  const rows=[...(messages||[])].reverse();
  return rows.map(m=>'<div class="chatBubble admin olfxAssistantBubble"><span class="olfxAssistantKind">'+escapeHTML(({membership:"MEMBRESÍA",reminder:"RECORDATORIO",overdue:"RENOVACIÓN",suspended:"ACCESO",class:"CLASE",payment:"PAGO",announcement:"COMUNICADO"})[m.kind]||"AVISO")+'</span><div>'+escapeHTML(m.message)+'</div><small>'+ (m.source==="admin"?"Administración":"OLFX Assistant")+' · '+escapeHTML(chatTime(m.created_at))+'</small></div>').join("")||'<div class="top3Empty">No tienes mensajes todavía. Los avisos aparecerán aquí automáticamente.</div>';
}
let ociMessages=[],ociFilter="all",ociExpanded=new Set(),ociInitialized=false,ociMarking=false,ociRenderKey="";
const ociKinds={
 membership:["MEMBRESÍA","Estado de tu membresía","calendar"],
 reminder:["MEMBRESÍA","Recordatorio de renovación","calendar"],
 overdue:["RENOVACIÓN","Fecha de renovación vencida","alert"],
 suspended:["ACCESO","Estado de tu acceso","lock"],
 class:["ACADEMIA","Próxima clase","class"],
 payment:["ADMINISTRACIÓN","Pago registrado","check"],
 announcement:["ADMINISTRACIÓN","Comunicado","message"]
};
const ociIcons={
 calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-13 5h3m3 0h3"/>',
 alert:'<path d="M12 3 2 20h20L12 3Z"/><path d="M12 9v4m0 3h.01"/>',
 lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
 class:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3Z"/>',
 check:'<path d="m5 12 4 4 10-10"/>',
 message:'<path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H5l1.5-4A8.5 8.5 0 1 1 21 11.5Z"/>'
};
function ociText(id,value){const e=document.getElementById(id);if(e)e.textContent=value;}
function ociFeedback(value=""){const el=document.getElementById("ociFeedback");if(el){el.textContent=value;el.hidden=!value;}}
function assistantMembership(profile){
  const el=document.getElementById("olfxAssistantMembership");if(!el)return;
  const d=String(profile?.next_payment_date||"");
  const status=String(profile?.status||"");
  const known=/^\d{4}-\d{2}-\d{2}$/.test(d);
  const today=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Puerto_Rico",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
  const part=t=>today.find(p=>p.type===t)?.value;
  const days=known?Math.round((Date.parse(d+"T00:00:00Z")-Date.parse(part("year")+"-"+part("month")+"-"+part("day")+"T00:00:00Z"))/86400000):NaN;
  const daysEl=document.getElementById("ociDays");
  if(daysEl){daysEl.textContent=Number.isFinite(days)?String(Math.max(0,days)):"—";if(Number.isFinite(days)){const unit=document.createElement("span");unit.textContent=" días";daysEl.append(unit);}}
  ociText("ociRenew",known?new Intl.DateTimeFormat("es-PR",{day:"2-digit",month:"short",year:"numeric",timeZone:"UTC"}).format(new Date(d+"T00:00:00Z")).toUpperCase():"—");
  ociText("ociDaysLabel",days<0?"Fecha de renovación vencida":"Hasta tu próxima renovación");
  let label="NO DISPONIBLE",caption="Fecha de renovación no disponible",tone="neutral";
  if(status==="review"){label="EN REVISIÓN";caption="Administración debe validar tu información de membresía.";}
  else if(status==="suspended"){label="SUSPENDIDA";caption="Contacta a Administración para reactivar tu acceso.";tone="late";}
  else if(Number.isFinite(days)&&["active","approved"].includes(status)){
    if(days<0){label="VENCIDA";caption="Fecha registrada vencida hace "+Math.abs(days)+" día(s).";tone="late";}
    else if(days===0){label="VENCE HOY";caption="Recuerda renovar tu membresía hoy.";tone="soon";}
    else{label="● ACTIVA";caption=days<=3?"Tu renovación está próxima.":"Membresía vigente según el registro.";tone=days<=3?"soon":"good";}
  }
  el.dataset.tone=tone;ociText("ociMemberStatus",label);ociText("ociMemberCaption",caption);
}
function assistantSetFilter(filter){
  if(!["all","unread"].includes(filter))return;
  ociFilter=filter;ociRenderKey="";ociRender();
}
function ociRender(){
  const box=document.getElementById("studentChatMessages");if(!box)return;
  const unread=ociMessages.filter(m=>!m.is_read).length;
  ociText("ociTotal",ociMessages.length+" AVISOS");ociText("ociUnread","("+unread+")");
  const mark=document.getElementById("ociMarkAll");if(mark){mark.disabled=!unread||ociMarking;mark.textContent=ociMessages.length>=100?"✓ Leer visibles":"✓ Leer todos";}
  document.querySelectorAll("#studentChatPanel [data-oci-filter]").forEach(e=>e.setAttribute("aria-pressed",String(e.dataset.ociFilter===ociFilter)));
  const visible=ociMessages.filter(m=>ociFilter==="all"||!m.is_read);
  const key=JSON.stringify([ociFilter,visible,Array.from(ociExpanded),ociMarking]);
  if(key===ociRenderKey)return;ociRenderKey=key;
  const old=box.scrollTop,active=document.activeElement;
  const focused=active&&box.contains(active)?[active.dataset?.ociToggle,active.dataset?.ociRead]:null;
  box.innerHTML=visible.map(m=>{
    const id=String(m.id||"");if(!/^[a-f0-9-]{36}$/i.test(id))return "";
    const [kind,title,icon]=ociKinds[m.kind]||["AVISO","Nuevo aviso","message"];
    const expanded=ociExpanded.has(id),fresh=!m.is_read;
    return '<article class="oci-notice'+(fresh?' new':'')+'"><button type="button" class="oci-toggle" data-oci-toggle="'+id+'" aria-controls="oci-detail-'+id+'" aria-expanded="'+expanded+'"><span class="oci-ni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+ociIcons[icon]+'</svg></span><span class="oci-summary"><span class="oci-kind">'+kind+'</span><strong>'+title+'</strong><small>'+escapeHTML(chatTime(m.created_at))+'</small></span><span class="oci-rowend">'+(fresh?'<i class="oci-dot" aria-label="Sin leer"></i>':'')+'<span class="oci-chevron" aria-hidden="true">⌄</span></span></button><div id="oci-detail-'+id+'" class="oci-detail"'+(expanded?'':' hidden')+'><p>'+escapeHTML(m.message)+'</p><div class="oci-detailfoot"><span>'+(m.source==="admin"?"Administración":"OLFX Assistant")+'</span>'+(fresh?'<button type="button" data-oci-read="'+id+'"'+(ociMarking?' disabled':'')+'>✓ Marcar leído</button>':'<span>✓ Leído</span>')+'</div></div></article>';
  }).join("")||'<div class="oci-empty">'+(ociFilter==="unread"?"Estás al día. No tienes avisos sin leer.":"No tienes avisos todavía. Los mensajes aparecerán aquí automáticamente.")+'</div>';
  box.scrollTop=old;
  box.querySelectorAll("[data-oci-toggle]").forEach(btn=>btn.addEventListener("click",()=>{
    const id=btn.dataset.ociToggle;
    if(ociExpanded.has(id))ociExpanded.delete(id);else ociExpanded.add(id);
    ociRenderKey="";ociRender();
  }));
  box.querySelectorAll("[data-oci-read]").forEach(btn=>btn.addEventListener("click",()=>void assistantMarkRead([btn.dataset.ociRead])));
  if(focused){const next=[...box.querySelectorAll("button")].find(e=>(focused[0]&&e.dataset.ociToggle===focused[0])||(focused[1]&&e.dataset.ociRead===focused[1]));next?.focus({preventScroll:true});}
}
async function assistantMarkRead(ids){
  if(ociMarking||!currentUser||isAdminUser(currentUser))return;
  const owner=currentUser.id,selected=new Set(ids);
  const targets=ociMessages.filter(m=>!m.is_read&&selected.has(m.id)).map(m=>m.id);
  if(!targets.length)return;
  ociMarking=true;ociFeedback();ociRender();
  try{
    await assistantRequest("read",{ids:targets});
    if(currentUser?.id!==owner)return;
    ociMessages=ociMessages.map(m=>selected.has(m.id)?{...m,is_read:true}:m);
    assistantBadge(ociMessages.filter(m=>!m.is_read).length);
  }catch(e){if(currentUser?.id===owner)ociFeedback("No se pudo marcar como leído. Intenta de nuevo.");}
  finally{ociMarking=false;if(currentUser?.id===owner){ociRenderKey="";ociRender();void loadStudentChatMessages();}}
}
function assistantMarkVisibleRead(){return assistantMarkRead(ociMessages.filter(m=>!m.is_read).map(m=>m.id));}
function toggleStudentChat(){
  const panel=document.getElementById("studentChatPanel"),fab=document.getElementById("chatFab"),back=document.getElementById("olfxCommandBackdrop");
  if(!panel||!currentUser||isAdminUser(currentUser))return;
  const open=!panel.classList.contains("show");
  panel.classList.toggle("show",open);if(back)back.hidden=!open;
  fab?.setAttribute("aria-expanded",String(open));
  if(open){ociFeedback();if(!ociInitialized){const box=document.getElementById("studentChatMessages");if(box)box.textContent="Cargando avisos…";}void loadStudentChatMessages();}
  else fab?.focus({preventScroll:true});
  if(typeof playClickSound==="function")playClickSound();
}
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&document.getElementById("studentChatPanel")?.classList.contains("show"))toggleStudentChat();});
async function loadStudentChatMessages(){
  if(!currentUser||isAdminUser(currentUser)||ociMarking)return;
  const panel=document.getElementById("studentChatPanel");
  if(!panel?.classList.contains("show"))return;
  if(assistantInboxFlight)return assistantInboxFlight;
  const owner=currentUser.id;
  assistantInboxFlight=(async()=>{
    try{
      const {messages,profile}=await assistantRequest("inbox");
      if(currentUser?.id!==owner||!panel.classList.contains("show")||ociMarking)return;
      assistantMembership(profile);ociText("ociConnection","ONLINE");
      ociMessages=Array.isArray(messages)?messages:[];
      if(!ociInitialized){ociInitialized=true;if(ociMessages[0]?.id)ociExpanded.add(ociMessages[0].id);}
      assistantBadge(ociMessages.filter(m=>!m.is_read).length);
      ociRender();
    }catch(e){if(currentUser?.id===owner){ociText("ociConnection","SIN CONEXIÓN");ociFeedback("No se pudieron actualizar los avisos. Vuelve a abrir el asistente.");}}
  })();
  try{await assistantInboxFlight;}finally{assistantInboxFlight=null;}
}
async function sendStudentChatMessage(){return false;}
async function markStudentMessagesRead(){return assistantMarkVisibleRead();}
async function updateStudentUnreadCount(){
  if(!currentUser||isAdminUser(currentUser)||document.hidden)return;
  if(document.getElementById("studentChatPanel")?.classList.contains("show"))return loadStudentChatMessages();
  if(assistantUnreadFlight)return assistantUnreadFlight;
  const owner=currentUser.id;
  assistantUnreadFlight=(async()=>{
    try{const {unread}=await assistantRequest("unread");if(currentUser?.id===owner)assistantBadge(unread,true);}
    catch(e){/* Retain the previous confirmed badge on temporary failure. */}
  })();
  try{await assistantUnreadFlight;}finally{assistantUnreadFlight=null;}
}
function updateAdminChatBadge(n){
  for(const id of ["adminChatBadge","adminNavUnread"]){const el=document.getElementById(id);if(el){el.textContent="0";if(id==="adminChatBadge")el.style.display="none";}}
}
async function loadAdminChatInbox(){
  if(!currentUser||!isAdminUser(currentUser))return;
  const list=document.getElementById("adminChatList");if(!list)return;
  if(assistantAdminFlight)return assistantAdminFlight;
  assistantAdminFlight=(async()=>{
    try{
      const {students}=await assistantRequest("students");assistantStudents=students||[];
      const metric=document.getElementById("adminChatMetric");if(metric)metric.textContent=String(assistantStudents.length);
      updateAdminChatBadge(0);
      list.replaceChildren();
      function add(id,name,status){
        const btn=document.createElement("button");btn.type="button";btn.dataset.assistantStudentId=id;btn.className="adminChatUser"+(selectedChatStudentId===id?" active":"");btn.setAttribute("aria-pressed",String(selectedChatStudentId===id));
        const b=document.createElement("b");b.textContent=name;const small=document.createElement("small");small.textContent=status;btn.append(b,small);
        btn.addEventListener("click",()=>void selectAdminChatStudent(id));list.append(btn);
      }
      add("all","Todos los estudiantes activos","Comunicado general");
      assistantStudents.forEach(p=>add(p.id,p.full_name||"Estudiante",p.status||""));
    }catch(e){list.textContent="No se pudo cargar la lista de estudiantes de Virginia.";}
  })();
  try{await assistantAdminFlight;}finally{assistantAdminFlight=null;}
}
async function selectAdminChatStudent(studentId){
  if(!currentUser||!isAdminUser(currentUser))return;
  const changed=selectedChatStudentId!==studentId;
  selectedChatStudentId=studentId;
  // The list is already loaded. Highlight the selection immediately instead of refetching the roster before the actual inbox.
  document.querySelectorAll("#adminChatList [data-assistant-student-id]").forEach(btn=>{
    const selected=btn.dataset.assistantStudentId===studentId;
    btn.classList.toggle("active",selected);
    btn.setAttribute("aria-pressed",String(selected));
  });
  if(changed&&studentId!=="all"){const box=document.getElementById("adminChatMessages");if(box)box.textContent="Cargando avisos…";}
  await loadAdminChatMessages();
}
async function loadAdminChatMessages(){
  const target=selectedChatStudentId,box=document.getElementById("adminChatMessages"),title=document.getElementById("adminChatTitle");
  if(!currentUser||!isAdminUser(currentUser)||!target||!box)return;
  if(title)title.textContent=target==="all"?"Comunicado general":"Avisos para "+(assistantStudents.find(p=>p.id===target)?.full_name||"Estudiante");
  if(target==="all"){box.textContent="El mensaje se enviará a todos los estudiantes activos de Virginia.";return;}
  try{const {messages}=await assistantRequest("admin_inbox",{student_id:target});if(selectedChatStudentId!==target)return;box.innerHTML=assistantRender(messages);box.scrollTop=box.scrollHeight;}
  catch(e){if(selectedChatStudentId===target)box.textContent="No se pudo cargar el historial.";}
}
async function sendAdminChatMessage(){
  if(!currentUser||!isAdminUser(currentUser)||!selectedChatStudentId){alert("Selecciona un destinatario primero.");return;}
  if(assistantSending)return;
  const input=document.getElementById("adminChatInput"),message=input?.value.trim(),target=selectedChatStudentId;
  if(!message)return;
  if(message.length>3000){alert("El mensaje no puede exceder 3,000 caracteres.");return;}
  if(target==="all"&&!confirm("¿Enviar este comunicado a todos los estudiantes activos?"))return;
  if(!assistantLastSend||assistantLastSend.message!==message||assistantLastSend.target!==target)assistantLastSend={message,target,id:crypto.randomUUID()};
  assistantSending=true;
  try{const result=await assistantRequest("send",{message,student_id:target,request_id:assistantLastSend.id});assistantLastSend=null;if(input.value.trim()===message)input.value="";alert("Aviso enviado a "+result.recipients+" estudiante(s).");await loadAdminChatMessages();}
  catch(e){alert("No se confirmó el envío. Puedes reintentar sin duplicarlo.");}
  finally{assistantSending=false;}
}
async function deleteSelectedConversation(){return false;}
function startChatRefresh(){
  if(chatRefreshTimer)clearInterval(chatRefreshTimer);
  if(assistantOwner!==currentUser?.id){
    assistantOwner=currentUser?.id;selectedChatStudentId=null;assistantStudents=[];assistantLastSend=null;
    document.getElementById("studentChatPanel")?.classList.remove("show");
    const box=document.getElementById("studentChatMessages");if(box)box.textContent="";
    ociMessages=[];ociExpanded.clear();ociFilter="all";ociInitialized=false;ociRenderKey="";ociMarking=false;
    const backdrop=document.getElementById("olfxCommandBackdrop");if(backdrop)backdrop.hidden=true;
    document.getElementById("chatFab")?.setAttribute("aria-expanded","false");
    assistantMembership(null);ociText("ociMemberStatus","CONSULTANDO");ociText("ociMemberCaption","Consultando membresía…");ociText("ociConnection","CONECTANDO");ociFeedback();ociRender();
    const adminBox=document.getElementById("adminChatMessages");if(adminBox)adminBox.textContent="";
    const adminInput=document.getElementById("adminChatInput");if(adminInput)adminInput.value="";
    assistantBadge(0);
  }
  chatRefreshTimer=setInterval(()=>{
    if(!currentUser||document.hidden)return;
    if(isAdminUser(currentUser)){
      const page=document.getElementById("adminChat");
      if(page&&!page.classList.contains("hidden")&&page.getClientRects().length&&selectedChatStudentId)void loadAdminChatMessages();
    }else void updateStudentUnreadCount();
  },60000);
}

// La sesión válida viene exclusivamente de Supabase Auth.
localStorage.removeItem("olon_current_user");
let currentUser = null;
let chart;
let cachedRecords = [];
let cachedUsers = [];


function money(n){return "$" + Number(n||0).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})}
function pct(n){return n===null||n===undefined||!Number.isFinite(Number(n))?"—":Number(n).toFixed(2)+"%"}
function showError(msg, error){ console.error(msg, error || ""); alert(msg + (error?.message ? "\n" + error.message : "")); }

// ===== LOGIN / ROLE SAFE HELPERS =====
function cleanText(value){ return String(value || "").trim(); }
function normalizeRole(value){ const role = cleanText(value).toLowerCase(); return role === "admin" ? "admin" : "student"; }
function normalizeStatus(value){ const status = cleanText(value).toLowerCase(); return status || "active"; }
function isAdminUser(user){ const role = normalizeRole(user?.role); const code = cleanText(user?.access_code).toLowerCase(); return role === "admin"; }
function isActiveUser(user){ const status = normalizeStatus(user?.status); return status === "active" || status === "approved"; }
function $(id){ return document.getElementById(id); }
function setTextSafe(id, value){ const el = $(id); if(el) el.innerText = value; }
function showSafe(id){ const el = $(id); if(el) el.classList.remove("hidden"); }
function hideSafe(id){ const el = $(id); if(el) el.classList.add("hidden"); }

let signupEmailVerified = false;
let signupVerifiedEmail = "";

function normalizeEmail(value){
  return String(value || "").trim().toLowerCase();
}

function isValidEmailFormat(email){
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function setEmailStatus(type, message){
  const box = document.getElementById("emailVerifyStatus");
  if(!box) return;
  box.className = "emailStatus " + type;
  box.innerText = message;
}

function resetEmailVerification(){
  signupEmailVerified = false;
  signupVerifiedEmail = "";
  const email = normalizeEmail(document.getElementById("signupEmail")?.value);
  const confirm = normalizeEmail(document.getElementById("signupEmailConfirm")?.value);
  if(!email && !confirm){ setEmailStatus("neutral", "Escribe y confirma tu email."); return; }
  if(email && !isValidEmailFormat(email)){ setEmailStatus("invalid", "Email no válido. Revisa que tenga @ y dominio correcto."); return; }
  if(confirm && email !== confirm){ setEmailStatus("invalid", "Los emails no coinciden."); return; }
  if(email && confirm && email === confirm){ setEmailStatus("neutral", "Correos coinciden. Pulsa Comprobar correo."); return; }
  setEmailStatus("neutral", "Confirma tu email para verificarlo.");
}

async function verifySignupEmail(){
  const email = normalizeEmail(document.getElementById("signupEmail")?.value);
  const confirm = normalizeEmail(document.getElementById("signupEmailConfirm")?.value);
  signupEmailVerified = false;
  signupVerifiedEmail = "";
  if(!email || !confirm){ setEmailStatus("invalid", "Debes escribir y confirmar tu correo."); return false; }
  if(!isValidEmailFormat(email)){ setEmailStatus("invalid", "Escribe un correo válido."); return false; }
  if(email !== confirm){ setEmailStatus("invalid", "Los correos no coinciden."); return false; }
  signupEmailVerified = true;
  signupVerifiedEmail = email;
  setEmailStatus("valid", "Los correos coinciden. Esto no comprueba todavía que seas propietario de ese correo; el administrador revisará la solicitud.");
  return true;
}

function setupEmailVerificationListeners(){
  const email = document.getElementById("signupEmail");
  const confirm = document.getElementById("signupEmailConfirm");
  if(email) email.addEventListener("input", resetEmailVerification);
  if(confirm) confirm.addEventListener("input", resetEmailVerification);
}

function getStudentFirstName(user){
  const fullName = (user?.full_name || "Estudiante").trim();
  return fullName.split(" ")[0] || "Estudiante";
}

const puertoRicoBillingDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Puerto_Rico", year: "numeric", month: "2-digit", day: "2-digit"
});
const vipPaymentDateLabel = new Intl.DateTimeFormat("es-PR", {dateStyle: "long", timeZone: "UTC"});

function getVipPayment(value, now = new Date()){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return null;
  const date = new Date(value + "T00:00:00Z");
  if(!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null;

  const {year, month, day} = Object.fromEntries(
    puertoRicoBillingDate.formatToParts(now).map(({type, value}) => [type, value])
  );
  const today = Date.parse(year + "-" + month + "-" + day + "T00:00:00Z");
  return {date, days: (date.getTime() - today) / 86400000};
}

function renderVipPayment(profile){
  if(!profile || isAdminUser(profile)) return;
  const card = $("vipPayment");
  if(!card || !$("vipPaymentDate")) return;
  const payment = getVipPayment(profile.next_payment_date);
  if(!payment){
    card.dataset.state = "unassigned";
    setTextSafe("vipPaymentBadge", "Fecha pendiente");
    setTextSafe("vipPaymentDate", "Sin fecha asignada");
    setTextSafe("vipPaymentDays", "—");
    return;
  }

  const remaining = Math.max(0, payment.days);
  card.dataset.state = payment.days < 0 ? "overdue" : payment.days <= 5 ? "upcoming" : "current";
  setTextSafe("vipPaymentBadge", payment.days < 0 ? "Pago vencido" : payment.days === 0 ? "Vence hoy" : payment.days <= 5 ? "Pago próximo" : "Al día");
  setTextSafe("vipPaymentDate", vipPaymentDateLabel.format(payment.date));
  setTextSafe("vipPaymentDays", remaining + (remaining === 1 ? " día" : " días"));
}

function updatePortalWelcome(){
  if(!currentUser) return;

  renderVipPayment(currentUser);
  const adminView = isAdminUser(currentUser);

  // Topbar principal: evita duplicar el saludo.
  const pageTitle = document.getElementById("pageTitle");
  if(pageTitle){
    pageTitle.innerText = adminView ? "Administración" : "Resumen de rendimiento";
  }

  const pageSubtitle = document.getElementById("pageSubtitle");
  if(pageSubtitle){
    pageSubtitle.innerText = adminView
      ? "Gestión de miembros, solicitudes y mensajes."
      : "Control privado de rendimiento, disciplina, reportes y progreso del trader.";
  }

  const welcomeCard = document.getElementById("portalWelcomeCard");
  if(welcomeCard){ welcomeCard.classList.toggle("hidden", adminView); }
}


function toggleAuth(mode){
  document.getElementById("tabLogin").classList.toggle("active", mode==="login");
  document.getElementById("tabSignup").classList.toggle("active", mode==="signup");
  document.getElementById("loginForm").classList.toggle("active", mode==="login");
  document.getElementById("signupForm").classList.toggle("active", mode==="signup");
}

async function login(){ return window.olonSecureLogin(); }

function generateAccessCode(){
  const random = Math.floor(10000 + Math.random() * 90000);
  return "OLON-" + random;
}

async function createUniqueAccessCode(){
  for(let i = 0; i < 10; i++){
    const code = generateAccessCode();
    const { data, error } = await supabaseClient
      .from("profiles")
      .select("id")
      .eq("access_code", code)
      .maybeSingle();

    if(error){ console.error(error); }
    if(!data) return code;
  }
  return "OLON-" + Date.now().toString().slice(-5);
}

async function signup(){ return window.olonSecureSignup(); }

function copyGeneratedCode(){
  const code = document.getElementById("generatedCodeText").innerText;
  navigator.clipboard.writeText(code).then(() => {
    alert("Código copiado: " + code);
  }).catch(() => {
    alert("Tu código es: " + code);
  });
}

function backToLogin(){
  document.getElementById("codeResult").classList.add("hidden");
  document.getElementById("auth").classList.remove("hidden");
  toggleAuth("login");
}

async function enterPortal(){
  if(!currentUser) return;

  const admin = isAdminUser(currentUser);
  document.getElementById("portal")?.classList.toggle("admin-mode",admin);
  currentUser.role = admin ? "admin" : "student";
  currentUser.status = admin ? "active" : normalizeStatus(currentUser.status);
  localStorage.setItem("olon_current_user", JSON.stringify(currentUser));

  setTextSafe("studentName", currentUser.full_name || "Estudiante");
  setTextSafe("avatarText", currentUser.full_name?.[0]?.toUpperCase() || "O");
  setTextSafe("userCodeText", "Código: " + (currentUser.access_code || "OLON"));
  setTextSafe("planBadge", admin ? "ADMIN" : "VIP");
  setTextSafe("accessStatus", admin ? "Administrador activo" : "Membresía VIP");

  hideSafe("auth");
  hideSafe("codeResult");
  showSafe("portal");
  const portal = $("portal");
  if(portal) portal.classList.add("portalReady");

  setTextSafe("portalMode", admin ? "Administración" : "Portal del Trader");
  document.querySelectorAll(".studentNav").forEach(el => el.classList.toggle("hidden", admin));
  document.querySelectorAll(".adminNav").forEach(el => el.classList.toggle("hidden", !admin));
  document.querySelectorAll(".studentOnly").forEach(el => el.classList.toggle("hidden", admin));

  showPageById(admin ? "admin" : "dashboard");
  updatePortalWelcome();

  try{ await render(); }
  catch(err){ console.error("Render error después del login", err); }

  try{
    startChatRefresh();
    if(admin) loadAdminChatInbox(); else updateStudentUnreadCount();
  }catch(err){ console.warn("Chat refresh no iniciado", err); }
}

function logout(){
  localStorage.removeItem("olon_current_user");
  currentUser = null; cachedRecords = []; cachedUsers = [];

  document.getElementById("portal").classList.add("hidden");
  document.getElementById("auth").classList.remove("hidden");
}
function showPage(id,btn){

  document.querySelectorAll(".page").forEach(p=>p.classList.add("hidden"));
  const targetPage = document.getElementById(id);
  if(targetPage) targetPage.classList.remove("hidden");

  const title = document.getElementById("pageTitle");
  if(title){
    title.innerText = btn ? btn.textContent.replace(/[^\wÁÉÍÓÚáéíóúñÑ ]/g,"").trim() : id;
  }

  if(id === "dashboard" && currentUser){ updatePortalWelcome(); }

  document.querySelectorAll(".nav button").forEach(b=>b.classList.remove("active"));
  if(btn) btn.classList.add("active");


  if(id === "adminChat" && typeof loadAdminChatInbox === "function"){
    setTimeout(loadAdminChatInbox, 150);
  }
}
function showPageById(id){
  const buttons = [...document.querySelectorAll(".nav button")];
  const btn = buttons.find(b=>b.getAttribute("onclick") && b.getAttribute("onclick").includes("'" + id + "'"));
  showPage(id,btn);
}

let recordsRequest = 0;
let recordsLoadedFor = null;

async function fetchRecords(){
  if(!currentUser || isAdminUser(currentUser)) return [];
  const studentId=currentUser.id;
  const request=++recordsRequest;
  // The visible performance is sourced ONLY from the student's connected MT account.
  // All old student_records stay untouched in Supabase as an archival backup.
  if(!window.olonMtRecords){
    cachedRecords=[];
    return cachedRecords;
  }
  const real=await window.olonMtRecords.fetch(studentId);
  if(currentUser?.id !== studentId || request !== recordsRequest) return [];
  cachedRecords=Array.isArray(real)?real:[];
  recordsLoadedFor=studentId;
  return cachedRecords;
}

async function delRecord(id){
  if(window.olonMtRecords)return;
  const owner = currentUser?.id;
  if(!owner) return;
  const { error } = await supabaseClient.from("student_records").delete().eq("id", id).eq("student_id", owner);
  if(error){ showError("No se pudo eliminar el registro.", error); return; }
  void window.olonAcademy?.cleanupJournalFiles(id, owner);
  if(currentUser?.id === owner){ await fetchRecords(); await render(); }
}

function isTradingRecord(record){
  return record.kind ? record.kind === "trading" : !record.deposit || Boolean(record.gain || record.loss);
}

function signedTradeMoney(value){
  return (value > 0 ? "+" : value < 0 ? "−" : "") + money(Math.abs(value));
}

function netAmount(gain, loss){
  return Math.round((gain - loss) * 100) / 100;
}

function summarizeTradingDays(records){
  const days = new Map();
  for(const record of window.olonAnalyticsCore.accountingRows(records)){
    const day = days.get(record.date) || {deposit:0, withdrawal:0, transferIn:0, transferOut:0, adjustment:0, credit:0, gain:0, loss:0, tradeCount:0};
    day.deposit += Number(record.deposit)||0;
    day.withdrawal += Number(record.withdrawal)||0;
    day.transferIn += Number(record.transfer_in)||0;
    day.transferOut += Number(record.transfer_out)||0;
    day.adjustment += Number(record.balance_adjustment)||0;
    day.credit += Number(record.credit)||0;
    day.gain += Number(record.gain)||0;
    day.loss += Number(record.loss)||0;
    if(isTradingRecord(record)) day.tradeCount++;
    days.set(record.date, day);
  }
  return days;
}

function totals(records=cachedRecords){
  let deposit = 0, withdrawal = 0, transferIn = 0, transferOut = 0, adjustment = 0, gain = 0, loss = 0;
  let positiveDays = 0, negativeDays = 0, days = 0;
  for(const day of summarizeTradingDays(records).values()){
    deposit += day.deposit;
    withdrawal += day.withdrawal;
    transferIn += day.transferIn;
    transferOut += day.transferOut;
    adjustment += day.adjustment;
    gain += day.gain;
    loss += day.loss;
    if(!day.tradeCount) continue;
    days++;
    const dayNet = netAmount(day.gain, day.loss);
    if(dayNet > 0) positiveDays++;
    if(dayNet < 0) negativeDays++;
  }
  const net = netAmount(gain, loss);
  const balance = deposit - withdrawal + transferIn - transferOut + adjustment + net;
  // Multiple external deposits and internal transfers do not establish a reliable
  // investment-return denominator; never show net / cumulative deposits as ROI.
  const growth = null;
  return {deposit, withdrawal, transferIn, transferOut, adjustment, gain, loss,
    net, balance, growth, positiveDays, negativeDays,
    avgDaily:days ? net / days : 0, days};
}

function monthRecords(offset){
  const today = window.olonAnalyticsCore.today();
  const target = new Date(today.slice(0,7)+"-01T12:00:00Z");
  target.setUTCMonth(target.getUTCMonth()+offset);
  const key = target.toISOString().slice(0,7);
  return cachedRecords.filter(r=>String(r.date||"").startsWith(key+"-"));
}


function getMonthlyGoal(){
  const stored=Number(localStorage.getItem("olon_monthly_goal"));
  return Number.isFinite(stored)&&stored>0?stored:2000;
}

function saveMonthlyGoal(){
  const input = document.getElementById("monthlyGoalInput");
  const value = Number(input?.value);
  if(!Number.isFinite(value)||value<=0){alert("Escribe una meta mensual válida mayor que 0.");return;}
  localStorage.setItem("olon_monthly_goal", String(value));
  renderProDashboard();
}



function getYearlyGoal(){
  const stored = Number(localStorage.getItem("olon_yearly_goal"));
  return Number.isFinite(stored) && stored > 0 ? stored : 20000;
}

function saveYearlyGoal(){
  const input = document.getElementById("yearlyGoalInput");
  const raw = Number(input?.value || 0);

  if(!Number.isFinite(raw) || raw <= 0){
    alert("Escribe una meta anual válida mayor que 0.");
    return;
  }

  localStorage.setItem("olon_yearly_goal", String(raw));
  if(typeof playClickSound === "function") playClickSound();
  renderProDashboard();
}

function renderGoalPro(prefix, net, target, percent){
  const remaining=document.getElementById(prefix+"GoalRemaining");
  const days=document.getElementById(prefix+"GoalDays");
  const bar=document.getElementById(prefix+"GoalBar");
  if(remaining)remaining.textContent="Restante: "+money(Math.max(0,target-net));
  if(bar?.parentElement)bar.parentElement.setAttribute("aria-valuenow",String(percent));
  if(days){
    const today=window.olonAnalyticsCore.today();
    const date=new Date(today.slice(0,10)+"T00:00:00Z");
    if(!Number.isFinite(date.getTime())){days.textContent="— días restantes";return;}
    const end=prefix==="monthly"?Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0):Date.UTC(date.getUTCFullYear(),11,31);
    const n=Math.max(0,Math.round((end-date.getTime())/86400000));
    days.textContent=n+" "+(n===1?"día restante":"días restantes");
  }
}
function updateYearlyGoalUI(){
  const currentYear = yearRecords();
  const ytdTotals = totals(currentYear);
  const yearlyGoal = getYearlyGoal();
  const yearlyGoalPct = clamp(Math.round((Math.max(0, ytdTotals.net) / yearlyGoal) * 100), 0, 100);

  const yearlyGoalBar = document.getElementById("yearlyGoalBar");
  if(yearlyGoalBar) yearlyGoalBar.style.width = yearlyGoalPct + "%";

  const yearlyGoalText = document.getElementById("yearlyGoalText");
  if(yearlyGoalText) yearlyGoalText.innerText = money(ytdTotals.net) + " / " + money(yearlyGoal);

  const yearlyGoalPctEl = document.getElementById("yearlyGoalPct");
  if(yearlyGoalPctEl) yearlyGoalPctEl.innerText = yearlyGoalPct + "%";
  renderGoalPro("yearly",ytdTotals.net,yearlyGoal,yearlyGoalPct);

  const yearlyGoalInput = document.getElementById("yearlyGoalInput");
  if(yearlyGoalInput && document.activeElement !== yearlyGoalInput){
    yearlyGoalInput.value = yearlyGoal;
  }
}



function buildJournalNote(){
  const pair = document.getElementById("pair")?.value.trim();
  const type = document.getElementById("tradeType")?.value.trim();
  const emotion = document.getElementById("emotion")?.value.trim();
  const mistake = document.getElementById("mistake")?.value.trim();
  const note = document.getElementById("note")?.value.trim();
  const parts = [];
  if(pair) parts.push("Par: " + pair);
  if(type) parts.push("Tipo: " + type);
  if(emotion) parts.push("Emoción: " + emotion);
  if(mistake) parts.push("Error: " + mistake);
  if(note) parts.push("Nota: " + note);
  return parts.join(" | ");
}

function clamp(n,min,max){ return Math.max(min, Math.min(max, n)); }


function recordsBetween(start, end){
  const first=typeof start==="string"?start:new Date(start).toISOString().slice(0,10);
  const last=typeof end==="string"?end:new Date(end).toISOString().slice(0,10);
  return (cachedRecords||[]).filter(r=>r.date>=first && r.date<=last);
}

function yearRecords(){
  const now = window.olonAnalyticsCore.today();
  return recordsBetween(now.slice(0,4)+"-01-01",now);
}

function weekRecords(){
  const bounds=window.olonAnalyticsCore.range("week");
  return recordsBetween(bounds.start,bounds.end);
}

function winRateFromRecords(records){
  return window.olonAnalyticsCore.stats(records);
}

function maxDrawdownFromRecords(records){
  let equity = 0;
  let peak = 0;
  let maxDD = 0;
  window.olonAnalyticsCore.accountingRows(records).forEach(r=>{
    equity += netAmount(r.gain, r.loss);
    peak = Math.max(peak, equity);
    maxDD = Math.max(maxDD, peak - equity);
  });
  return maxDD;
}

function bestWorst(records){
  const results = [...summarizeTradingDays(records).values()].filter(day => day.tradeCount)
    .map(day => netAmount(day.gain, day.loss));
  return {best:results.length ? Math.max(...results) : 0, worst:results.length ? Math.min(...results) : 0};
}

function rankingLabelFromPosition(position){
  if(!position) return {label:"Sin ranking", note:"Cuenta sin clasificación en el ranking histórico"};
  return {label:"#"+position, note:"Ranking histórico por rendimiento sobre capital ingresado"};
}

function reportHTML(records, label){
  const t = totals(records);
  const wr = winRateFromRecords(records);
  const bw = bestWorst(records);
  return `
    <div class="reportRow"><span>Neto ${label}</span><b class="${t.net >= 0 ? 'good':'bad'}">${signedTradeMoney(t.net)}</b></div>
    <div class="reportRow"><span>Depósitos del período</span><b>${money(t.deposit)}</b></div>
    <div class="reportRow"><span>Retiros del período</span><b>${money(t.withdrawal)}</b></div>
    <div class="reportRow"><span>Win Rate por operación</span><b>${wr.winrate === null ? '—' : pct(wr.winrate)}</b></div>
    <div class="reportRow"><span>Operaciones ganadas / perdidas / BE</span><b>${wr.wins} / ${wr.losses} / ${wr.flat}</b></div>
    <div class="reportRow"><span>Mejor día</span><b>${signedTradeMoney(bw.best)}</b></div>
    <div class="reportRow"><span>Peor día</span><b>${signedTradeMoney(bw.worst)}</b></div>
    <div class="reportRow"><span>Días de trading</span><b>${t.days}</b></div>
  `;
}


async function renderStudentRanking(){
  if(!currentUser || isAdminUser(currentUser)) return;
  const rankEl=document.getElementById("topRanking");
  const noteEl=document.getElementById("topRankingNote");
  try{
    // Server returns only the caller's rank and the number of ranked members.
    // Do not read other students' private student_records from the browser.
    const { data, error }=await (window.olfxVirginiaMt5?.readStudentRpc?window.olfxVirginiaMt5.readStudentRpc("olon_student_rank"):supabaseClient.rpc("olon_student_rank"));
    if(error) throw error;
    const row=Array.isArray(data)?data[0]:data;
    const position=row?.rank_position ? Number(row.rank_position) : null;
    const measured=Number(row?.measured_count||0);
    const result=rankingLabelFromPosition(position);
    if(rankEl)rankEl.textContent=result.label;
    if(noteEl)noteEl.textContent=result.note+(measured?" · "+measured+" estudiantes medidos":"");
  }catch(e){
    console.warn("Ranking privado no disponible",e);
    if(rankEl)rankEl.textContent="Sin ranking";
    if(noteEl)noteEl.textContent="No fue posible verificar tu posición. Reintenta la consulta.";
  }
}

let currentReportView = "weekly";
const reportViewConfig = {
  weekly:{title:"Reporte Semanal Premium", subtitle:"Resumen ejecutivo de tu rendimiento de esta semana.", badge:"Vista Semanal", label:"semanal"},
  monthly:{title:"Reporte Mensual Premium", subtitle:"Resumen ejecutivo de tu rendimiento del mes actual.", badge:"Vista Mensual", label:"mensual"},
  ytd:{title:"Reporte YTD Premium", subtitle:"Resumen acumulado profesional desde el inicio del año.", badge:"Year To Date", label:"YTD"}
};

function getSelectedReportRecords(){
  if(currentReportView === "monthly") return monthRecords(0);
  if(currentReportView === "ytd") return yearRecords();
  return weekRecords();
}

function setReportView(view){
  currentReportView = reportViewConfig[view] ? view : "weekly";
  [["weekly","reportBtnWeekly"],["monthly","reportBtnMonthly"],["ytd","reportBtnYtd"]].forEach(([v,id])=>{
    const btn = document.getElementById(id);
    if(btn) btn.classList.toggle("active", v === currentReportView);
  });
  renderSelectedReport();
}

function renderSelectedReport(){
  const cfg = reportViewConfig[currentReportView] || reportViewConfig.weekly;
  const records = getSelectedReportRecords();
  const title = document.getElementById("selectedReportTitle");
  const sub = document.getElementById("selectedReportSubtitle");
  const badge = document.getElementById("selectedReportBadge");
  const box = document.getElementById("selectedReport");

  if(title) title.innerText = cfg.title;
  if(sub) sub.innerText = cfg.subtitle;
  if(badge) badge.innerText = cfg.badge;
  if(box) box.innerHTML = reportHTML(records, cfg.label);
  window.clearPreparedReportPDF?.();
}

function renderV3Performance(){
  renderStudentRanking();
  if(!currentUser || isAdminUser(currentUser)) return;
  const records = cachedRecords || [];
  const all = totals(records);
  const returnPct = null; // Accurate ROI needs time-weighted account capital, not gross deposits.

  const depositReturn = document.getElementById("depositReturn");
  if(depositReturn){
    depositReturn.innerText = pct(returnPct);
    depositReturn.className = "";
  }

  const dd = maxDrawdownFromRecords(records);
  const maxDD = document.getElementById("maxDrawdown");
  if(maxDD) maxDD.innerText = money(dd);
  const ddPct = null; // Do not divide P&L drawdown by cumulative deposits.
  const drawdownPct = document.getElementById("drawdownPct");
  if(drawdownPct) drawdownPct.innerText = "Solo caída histórica de P&L (no drawdown de equity)";

  const ytd = yearRecords();
  const ywr = window.olonAnalyticsCore.days(ytd);
  const ytdWinrate = document.getElementById("ytdWinrate");
  if(ytdWinrate) ytdWinrate.innerText = ywr.winrate === null ? "—" : pct(ywr.winrate);
  const ytdStats = document.getElementById("ytdStats");
  if(ytdStats) ytdStats.innerText = ywr.wins + " días positivos / " + ywr.losses + " negativos";

  renderSelectedReport();
}

function renderProDashboard(){
  if(!currentUser || isAdminUser(currentUser)) return;
  const records = cachedRecords || [];
  const t = totals(records);
  const currentMonth = monthRecords(0);
  const cur = totals(currentMonth);
  const currentYear = yearRecords();
  const ytdTotals = totals(currentYear);

  const positiveDays = t.positiveDays || 0;
  const totalDays = Math.max(1, t.days || 0);
  const discipline = clamp(Math.round((positiveDays / totalDays) * 100), 0, 100);
  const consistency = clamp(Math.round((Math.min(totalDays, 20) / 20) * 100), 0, 100);
  const risk = clamp(Math.round(100 - (t.loss > 0 && t.gain > 0 ? (t.loss / Math.max(t.gain,1))*55 : t.loss > 0 ? 35 : 0)), 0, 100);
  const traderScore = Math.round((discipline * .40) + (consistency * .25) + (risk * .35));

  const scoreRing = document.getElementById("scoreRing");
  if(scoreRing) scoreRing.style.setProperty("--score", traderScore);
  const scoreEl = document.getElementById("traderScore");
  if(scoreEl) scoreEl.innerText = traderScore + "%";

  const level = traderScore >= 90 ? "Master Trader" : traderScore >= 75 ? "Elite Consistente" : traderScore >= 60 ? "Trader en Crecimiento" : "En desarrollo";
  const levelEl = document.getElementById("traderLevel");
  if(levelEl) levelEl.innerText = "Nivel: " + level;

  [["discipline",discipline],["consistency",consistency],["risk",risk]].forEach(([id,val])=>{
    const score = document.getElementById(id+"Score");
    const bar = document.getElementById(id+"Bar");
    if(score) score.innerText = val + "%";
    if(bar) bar.style.width = val + "%";
  });

  const goal = getMonthlyGoal();
  const goalPct = clamp(Math.round((Math.max(0, cur.net) / goal) * 100), 0, 100);
  const goalBar = document.getElementById("monthlyGoalBar");
  if(goalBar) goalBar.style.width = goalPct + "%";
  const goalText = document.getElementById("monthlyGoalText");
  if(goalText) goalText.innerText = money(cur.net) + " / " + money(goal);
  const goalPctEl = document.getElementById("monthlyGoalPct");
  if(goalPctEl) goalPctEl.innerText = goalPct + "%";
  renderGoalPro("monthly",cur.net,goal,goalPct);
  const goalInput = document.getElementById("monthlyGoalInput");
  if(goalInput && document.activeElement !== goalInput) goalInput.value = goal;
  updateYearlyGoalUI();
  const ai = [];
  if(t.days === 0){
    ai.push("📌 Todavía no hay registros. Comienza registrando tu primer día.");
  }else{
    ai.push(traderScore >= 75 ? "🔥 Buen progreso: tu score muestra consistencia y control." : "⚠️ Tu score puede mejorar si registras más días y reduces pérdidas.");
    ai.push(t.net >= 0 ? "✅ Tu balance neto está positivo. Mantén la misma disciplina." : "🔴 Tu balance neto está negativo. Baja el riesgo y enfócate en calidad.");
    ai.push(t.loss > t.gain ? "⚠️ Las pérdidas superan las ganancias. Revisa entradas impulsivas o sobreoperación." : "🛡️ El control de riesgo se mantiene saludable.");
    ai.push(currentMonth.length >= 8 ? "📈 Buen hábito: tienes varios registros este mes." : "🗓️ Registra más días para que el análisis sea más preciso.");
  }
  const aiBox = document.getElementById("aiAnalysisList");
  if(aiBox) aiBox.innerHTML = ai.map(x=>`<div class="aiItem">${x}</div>`).join("");

  renderDailyQuote();
  renderV3Performance();
}

function renderDailyQuote(){
  const quotes = [
    "🔥 La disciplina te paga lo que la emoción te quita.",
    "📈 Un buen trader no persigue el mercado; espera su oportunidad.",
    "🛡️ Proteger capital también es ganar.",
    "💎 La consistencia se construye registro por registro.",
    "⚡ No necesitas operar más, necesitas operar mejor."
  ];
  const el = document.getElementById("dailyQuote");
  if(el){
    const day = new Date().getDate();
    el.innerText = quotes[day % quotes.length];
  }
}

function renderTradingCalendar(records){
  window.olonTradingCalendar?.render(records);
}

async function render(){
  if(!currentUser) return;
  if(isAdminUser(currentUser)){ if(window.olonAdmin?.refresh) await window.olonAdmin.refresh(); return; }
  const studentId = currentUser.id;
  await fetchRecords();
  if(currentUser?.id !== studentId) return;
  // Defensive guard: even if a historical cache persists, disconnected accounts
  // must never populate the live Resumen or its graphs.
  const mtConnected=Boolean(window.olonMtRecords?.linked?.());
  if(!mtConnected) cachedRecords=[];
  window.olonHistoryRange?.resetForUser(studentId);
  renderRecordViews();
}

function renderRecordViews(){
  if(!currentUser||isAdminUser(currentUser))return;
  const studentId=currentUser.id;
  const mtConnected=Boolean(window.olonMtRecords?.linked?.());
  const records = cachedRecords;
  const sectionErrors=[];
  const draw=(name,fn)=>{try{fn();}catch(error){sectionErrors.push(name);console.error("[OLFX] Vista "+name+" no pudo actualizarse",error);}};
  // Paint critical views first, independently from charts and optional reports.
  draw("Resumen conexión",()=>window.olonStudentSummary?.setConnectionState?.(mtConnected));
  draw("Resumen WinRate",()=>window.olonStudentSummary?.setPeriodRecords?.(records));
  draw("Calendario",()=>renderTradingCalendar(records));
  draw("Capital",()=>{
  const period=document.getElementById("mtLedgerPeriod")?.value||"month";
  const bounds=window.olonHistoryRange?.bounds()||window.olonAnalyticsCore.range(period);
  const periodRecords=records.filter(r=>(!bounds.start||r.date>=bounds.start)&&r.date<=bounds.end);
  const t = totals(periodRecords);
  const periodLabel=document.getElementById("mtLedgerPeriodLabel");
  if(periodLabel)periodLabel.textContent=(bounds.start||"Inicio del historial MT5")+" → "+bounds.end+" · Servidor MT5. Balance: última lectura de la cuenta.";
  if(document.getElementById("mDeposited"))document.getElementById("mDeposited").innerText = money(t.deposit);
  if(document.getElementById("mWithdrawn"))document.getElementById("mWithdrawn").innerText = money(t.withdrawal);
  for(const [id,value] of [["mTransferIn",t.transferIn],["mTransferOut",t.transferOut],["mAdjustments",t.adjustment]]){
    const cell=document.getElementById(id);if(cell)cell.innerText=money(value);
  }
  if(document.getElementById("mBalance"))document.getElementById("mBalance").innerText = money(t.balance);
  if(document.getElementById("mNet"))document.getElementById("mNet").innerText = money(t.net);
  const netLabel = document.getElementById("mNetLabel");
  if(netLabel){
    netLabel.className = t.net >= 0 ? "good" : "bad";
    netLabel.innerText = t.net > 0 ? "Ganancia neta del período" : t.net < 0 ? "Pérdida neta del período" : "Ganancias menos pérdidas del período";
  }
  if(document.getElementById("mLoss"))document.getElementById("mLoss").innerText = money(t.loss);
  if(document.getElementById("mGrowth"))document.getElementById("mGrowth").innerText = pct(t.growth);
  const growthHint=document.getElementById("mGrowth")?.nextElementSibling;
  if(growthHint)growthHint.textContent="No calcular ROI sobre depósitos acumulados";
  });
  draw("Balance MT5",()=>window.olonMtRecords?.afterRender());
  draw("Resumen balance",()=>window.olonStudentSummary?.refresh?.());
  draw("Historial",()=>window.olonHistory?.render(records));
  draw("Analytics",()=>window.olonAnalytics?.render(records, studentId));
  draw("Comparación",()=>renderCompare());
  draw("Gráfica",()=>renderChart());
  draw("Metas y reportes",()=>renderProDashboard());
  window.dispatchEvent(new CustomEvent("olon:student-views-rendered",{detail:{linked:mtConnected,records:records.length,failedSections:sectionErrors}}));
}

function recordHistoryActions(record){
  if(record?.mt_record)return '<span class="mtHistoryReadOnly" aria-label="Dato automático verificado">MT · Automático</span>';
  const safeId = escapeHTML(record.id);
  const journal = isTradingRecord(record)
    ? `<button type="button" class="btn secondary" data-record-journal="${safeId}">Diario visual</button>` : "";
  return `<div class="ledgerButtons ledgerHistoryActions">
    ${journal}
    <button type="button" class="btn secondary" data-record-edit="${safeId}">Editar</button>
    <button type="button" class="btn secondary" data-record-delete="${safeId}">Eliminar</button>
  </div>`;
}

function changeBadge(value, inverse=false){
  const good = inverse ? value < 0 : value > 0, bad = inverse ? value > 0 : value < 0;
  const cls = good ? "green" : bad ? "red" : "blue", sign = value > 0 ? "+" : "";
  return `<span class="badge ${cls}">${sign}${typeof value === "number" ? value.toFixed(2) : value}</span>`;
}
function renderCompare(){
  const cur = totals(monthRecords(0)), prev = totals(monthRecords(-1));
  const rows = [["Profit Neto", money(cur.net), money(prev.net), changeBadge(cur.net-prev.net)], ["Ganancias", money(cur.gain), money(prev.gain), changeBadge(cur.gain-prev.gain)], ["Pérdidas", money(cur.loss), money(prev.loss), changeBadge(cur.loss-prev.loss, true)], ["Crecimiento %", "—", "—", "No calculable con depósitos"], ["Días positivos", cur.positiveDays, prev.positiveDays, changeBadge(cur.positiveDays-prev.positiveDays)], ["Días negativos", cur.negativeDays, prev.negativeDays, changeBadge(cur.negativeDays-prev.negativeDays, true)], ["Promedio diario", money(cur.avgDaily), money(prev.avgDaily), changeBadge(cur.avgDaily-prev.avgDaily)]];
  document.getElementById("compareBody").innerHTML = rows.map(r=>`<tr><td><b>${r[0]}</b></td><td>${r[1]}</td><td>${r[2]}</td><td>${r[3]}</td></tr>`).join("");
}
function renderChart(){
  const ctx = document.getElementById("balanceChart");
  if(!ctx || !window.Chart) return;
  const hintId="olonDisconnectedChart";
  const showEmpty=message=>{
    if(chart){chart.destroy();chart=null;}
    let hint=document.getElementById(hintId);
    if(!hint){hint=document.createElement("p");hint.id=hintId;hint.className="metaapi-muted";hint.setAttribute("role","status");ctx.parentElement?.append(hint);}
    hint.textContent=message;ctx.hidden=true;
  };
  if(!window.olonMtRecords?.linked?.()){
    showEmpty("Vincula tu cuenta MT4/MT5 para ver la evolución de tu balance.");
    const hero=document.getElementById("olonGrowthBalance");if(hero)hero.textContent="—";
    return;
  }
  const core=window.olonAnalyticsCore;
  let running=0;
  const sorted=core.accountingRows(cachedRecords).filter(r=>core.validDate(r.date)).sort(core.compare);
  // Accumulate the complete ledger BEFORE selecting a period: filters never reset capital.
  const points=sorted.map(r=>{
    running+=(Number(r.deposit)||0)-(Number(r.withdrawal)||0)+(Number(r.transfer_in)||0)-(Number(r.transfer_out)||0)+(Number(r.balance_adjustment)||0)+(Number(r.gain)||0)-(Number(r.loss)||0);
    return {date:r.date,balance:running};
  });
  const period=window.olonGrowthPeriod||"all";
  const periods={week:[7,"Últimos 7 días"],month:[30,"Últimos 30 días"],quarter:[90,"Últimos 90 días"],year:[365,"Últimos 365 días"]};
  const today=core.today();
  const from=new Date(today+"T00:00:00Z");
  if(periods[period])from.setUTCDate(from.getUTCDate()-periods[period][0]+1);
  const selectedRange=window.olonHistoryRange?.bounds();
  const start=selectedRange?.start??(periods[period]?from.toISOString().slice(0,10):"");
  const end=selectedRange?.end||today;
  const visible=points.filter(p=>(!start||p.date>=start)&&p.date<=end);
  const caption=document.getElementById("olonGrowthCaption");
  if(caption)caption.textContent=(selectedRange?((start||"Inicio del historial")+" → "+end):(periods[period]?.[1]||"Todo el historial"))+" · Fechas originales de MT4/MT5";
  if(!visible.length){showEmpty("No hay movimientos registrados en este período.");return;}
  ctx.hidden=false;document.getElementById(hintId)?.remove();
  if(chart)chart.destroy();
  const dark=document.body.classList.contains("atlas-dark");
  const ink=dark?"#a8b4c4":"#596778";
  const lineColor=dark?"#40c99b":"#168261";
  const currencyLabel=value=>new Intl.NumberFormat("es-PR",{minimumFractionDigits:2,maximumFractionDigits:2}).format(value);
  const shortDate=value=>new Date(value+"T12:00:00Z").toLocaleDateString("es-PR",{day:"numeric",month:"short",timeZone:"UTC"});
  chart=new Chart(ctx,{
    type:"line",
    data:{labels:visible.map(p=>p.date),datasets:[{
      label:"Balance registrado",data:visible.map(p=>p.balance),tension:0,fill:true,borderWidth:2,
      pointRadius:visible.length===1?3:0,pointHoverRadius:4,pointHitRadius:16,borderColor:lineColor,
      backgroundColor:context=>{
        const area=context.chart.chartArea;
        if(!area)return lineColor+"18";
        const fill=context.chart.ctx.createLinearGradient(0,area.top,0,area.bottom);
        fill.addColorStop(0,lineColor+"35");fill.addColorStop(1,lineColor+"00");return fill;
      }
    }]},
    options:{responsive:true,maintainAspectRatio:false,animation:false,
      interaction:{mode:"index",intersect:false},
      plugins:{legend:{display:false},tooltip:{displayColors:false,padding:12,
        callbacks:{title:items=>items[0]?.label||"",label:item=>"Balance: "+currencyLabel(item.parsed.y)}}},
      scales:{x:{grid:{display:false},border:{display:false},ticks:{color:ink,maxRotation:0,minRotation:0,autoSkip:true,maxTicksLimit:4,font:{family:"Inter, system-ui, sans-serif",size:12},callback:function(value){return shortDate(this.getLabelForValue(value));}}},
        y:{border:{display:false},grid:{color:dark?"#ffffff0d":"#1826380d"},ticks:{color:ink,maxTicksLimit:5,padding:8,font:{family:"Inter, system-ui, sans-serif",size:12},callback:value=>new Intl.NumberFormat("es-PR",{notation:"compact",maximumFractionDigits:1}).format(value)}}}
    }
  });
}

async function clearData(){
  alert("Los registros manuales históricos están protegidos en Supabase. Los resultados visibles provienen únicamente de la cuenta MT conectada.");
}

setupEmailVerificationListeners();
updateAuthRealStats();
/* ===== BIENVENIDO ANIMADO PRO ===== */
(function(){
  function startWelcomeAnimation(){
    const el = document.getElementById("welcomeText");
    if(!el) return;

    const finalText = el.getAttribute("data-text") || "Bienvenido";
    el.textContent = "";

    let i = 0;
    function type(){
      if(i <= finalText.length){
        el.textContent = finalText.slice(0, i);
        i++;
        setTimeout(type, 42);
      }else{
        setTimeout(function(){
          el.style.setProperty("--cursor", "none");
        }, 900);
      }
    }
    setTimeout(type, 220);
  }

  if(document.readyState === "loading"){
    document.addEventListener("DOMContentLoaded", startWelcomeAnimation);
  }else{
    startWelcomeAnimation();
  }
})();

function showWelcome(user){
  const name = user.full_name || "Estudiante";
  const welcome = document.getElementById("welcomeText");
  if(!welcome) return;

  let text = `BIENVENIDO, ${name.toUpperCase()}`;
  let i = 0;
  welcome.innerHTML = "";

  const typing = setInterval(()=>{
    welcome.innerHTML += text[i];
    i++;
    if(i >= text.length) clearInterval(typing);
  }, 30);
}

/* ===== ULTRA FORCE LOGIN VISIBLE FIX - FINAL =====
   Este parche evita que el loader, render, chart, chat o cualquier error visual bloquee el portal.
*/
(function(){
  function el(id){ return document.getElementById(id); }
  function val(id){ return String(el(id)?.value || '').trim(); }
  function txt(id, value){ const x = el(id); if(x) x.innerText = value; }
  function hide(id){ const x = el(id); if(x){ x.classList.add('hidden'); x.style.display = 'none'; } }
  function showPortal(){
    const p = el('portal');
    if(!p) return;
    p.classList.remove('hidden');
    p.classList.add('portalReady');
    p.style.display = window.innerWidth <= 980 ? 'block' : 'grid';
    p.style.visibility = 'visible';
    p.style.opacity = '1';
  }
  function clean(s){ return String(s || '').trim(); }
  function roleOf(u){
    const r = clean(u?.role).toLowerCase();
    const c = clean(u?.access_code).toLowerCase();
    return r === 'admin' ? 'admin' : 'student';
  }
  function statusOf(u){ return clean(u?.status).toLowerCase() || 'active'; }
  function activatePage(id){

    document.querySelectorAll('.page').forEach(p=>{p.classList.add('hidden'); p.classList.remove('forceActive'); p.style.display='none';});
    const page = el(id);
    if(page){ page.classList.remove('hidden'); page.classList.add('forceActive'); page.style.display='block'; }
    syncPortalNavigation(id);
  }
  async function safeBackgroundRender(isAdmin){
    setTimeout(async function(){
      try{ if(typeof render === 'function') await render(); }catch(e){ console.error('Render falló pero el portal queda abierto:', e); }
      try{ if(typeof startChatRefresh === 'function') startChatRefresh(); }catch(e){ console.warn(e); }
      try{ if(isAdmin && typeof loadAdminChatInbox === 'function') loadAdminChatInbox(); }catch(e){ console.warn(e); }
      try{ if(!isAdmin && typeof updateStudentUnreadCount === 'function') updateStudentUnreadCount(); }catch(e){ console.warn(e); }
    }, 200);
  }
  async function openPortal(user){
    currentUser = user;
    const role = roleOf(user);
    currentUser.role = role;
    if(role === 'admin') currentUser.status = 'active';
    localStorage.setItem('olon_current_user', JSON.stringify(currentUser));

    const isAdmin = role === 'admin';
    el('portal')?.classList.toggle('admin-mode', isAdmin);
    txt('studentName', currentUser.full_name || (isAdmin ? 'Admin' : 'Estudiante'));
    txt('avatarText', (currentUser.full_name || 'O').charAt(0).toUpperCase());
    txt('userCodeText', 'Código: ' + (currentUser.access_code || 'OLON'));
    txt('planBadge', isAdmin ? 'ADMIN' : 'VIP');
    txt('accessStatus', isAdmin ? 'Administrador activo' : 'Membresía VIP');
    txt('portalMode', isAdmin ? 'Administración' : 'Portal del Trader');
    renderVipPayment(currentUser);
    txt('pageTitle', isAdmin ? 'Administración' : 'Resumen de rendimiento');
    txt('pageSubtitle', isAdmin ? 'Gestión de miembros, solicitudes y mensajes.' : 'Control privado de rendimiento, disciplina, reportes y progreso del trader.');
    txt('portalWelcomeText', 'Hola, ' + (currentUser.full_name || 'Estudiante'));

    hide('auth');
    hide('codeResult');
    showPortal();

    document.querySelectorAll('.studentNav').forEach(x=>x.classList.toggle('hidden', isAdmin));
    document.querySelectorAll('.adminNav').forEach(x=>x.classList.toggle('hidden', !isAdmin));
    document.querySelectorAll('.studentOnly').forEach(x=>x.classList.toggle('hidden', isAdmin));

    // Reopen the last verified section after a Safari refresh. Never trust
    // sessionStorage for authorization: it is only an optional navigation hint.
    let landingPage=isAdmin?'admin':'dashboard';
    let rememberedPage=null;
    try{
      const saved=sessionStorage.getItem('olon_open_page_'+currentUser.id);
      const page=saved?document.getElementById(saved):null;
      const link=[...document.querySelectorAll('#sidebar .portalNavLink[data-page]')]
        .find(item=>item.dataset.page===saved &&
          !item.classList.contains(isAdmin?'studentNav':'adminNav'));
      if(page?.classList.contains('page')&&link&&window.olonAcademy?.allows?.(saved)!==false)
        rememberedPage=saved;
    }catch(error){console.warn('[OLON] No se pudo restaurar la sección anterior',error);}
    if(isAdmin){
      landingPage=rememberedPage||'admin';
      window.olonPendingLandingPage=null;
    }else{
      // Students remain on the gated dashboard until License Manager confirms
      // VIP access. Restoring private pages before that check would be unsafe.
      window.olonPendingLandingPage=rememberedPage&&rememberedPage!=='dashboard'
        ? {userId:currentUser.id,page:rememberedPage} : null;
    }
    // Optional UI modules must NEVER cancel a verified login.
    try{activatePage(landingPage);}
    catch(error){console.error('[OLON] Navegación inicial falló; se conserva la sesión',error);}
    try{window.olonProfile?.start();}
    catch(error){console.error('[OLON] Perfil no inició; se conserva la sesión',error);}
    try{window.olonAcademy?.startClassNotifications();}
    catch(error){console.error('[OLON] Clases no iniciaron; se conserva la sesión',error);}
    try{await safeBackgroundRender(isAdmin);}
    catch(error){console.error('[OLON] Render secundario no inició; se conserva la sesión',error);}
  }

  window.enterPortal = async function(){
    if(currentUser) await openPortal(currentUser);
  };

  window.login = function(){ return window.olonSecureLogin(); };

    document.addEventListener('DOMContentLoaded', function(){
    const btn = [...document.querySelectorAll('button')].find(b => (b.getAttribute('onclick') || '').includes('login()'));
    if(btn){ btn.onclick = function(ev){ ev.preventDefault(); window.login(); }; }
  });
})();


/* ===== LOGIN MOVIL: un solo evento click, sin doble submit ===== */
(function(){
  function bindMobileLogin(){
    for(const id of ["loginSubmitBtn", "signupSubmitBtn"]){
      const btn=document.getElementById(id);
      if(!btn) continue;
      btn.type="button";
      btn.style.touchAction="manipulation";
    }
    // Los onclick existentes disparan el método seguro con bloqueo authBusy.
    // No añadir touchend/pointerup: algunos navegadores generan ambos y un click.
  }
  if(document.readyState === "loading") document.addEventListener("DOMContentLoaded",bindMobileLogin);
  else bindMobileLogin();
})();


/* ===== OLON RESCUE FIX: MENU INTERACTIVO ===== */
(function(){
  function $(id){ return document.getElementById(id); }
  function clean(t){ return String(t||"").replace(/[^\wÁÉÍÓÚáéíóúñÑ# ]/g,"").replace(/\s+/g," ").trim(); }

  const subtitles = {
    dashboard:"Tu actividad y progreso en la academia.",

    registro:"Registra depósito, ganancia, pérdida y notas del día.",
    historial:"Revisa tus resultados y movimientos de capital.",
    comparacion:"Compara tu mes actual con el mes anterior.",


    newsProPage:"Titulares y calendario económico.",
    academyClassesPage:"Próximas sesiones y material de repaso.",
    academyChecklistPage:"Tus reglas y la revisión de cada día.",
    academyJournalPage:"Captura y notas privadas de tu operación.",
    notificationsPage:"Avisos de clases y acceso en tus dispositivos.",
    academyAdminClassesPage:"Agenda, acceso y grabaciones de la academia.",
    academyAdminVipPage:"Revisión de comprobantes de membresía.",
    admin:"Panel administrativo profesional.",
    adminChat:"Centro de mensajes privados."
  };

  window.showPage = function(id, btn){

    try{
      const page = $(id);
      if(!page){
        console.warn("No existe page:", id);
        return;
      }

      document.querySelectorAll(".page").forEach(p => p.classList.add("hidden"));
      page.classList.remove("hidden");

      document.querySelectorAll("#sidebar .portalNavLink").forEach(b => b.classList.remove("active"));
      if(btn) btn.classList.add("active");

      const title = $("pageTitle");
      if(title) title.innerText = id === "dashboard" ? "Resumen de rendimiento" : btn ? clean(btn.querySelector(".portalNavText")?.textContent || btn.textContent) : id === "academyJournalPage" ? "Diario visual" : clean(id);

      const sub = $("pageSubtitle");
      if(sub && subtitles[id]) sub.innerText = subtitles[id];

      if(id === "newsProPage") void marketNews.load();
      if(id === "adminChat" && typeof window.loadAdminChatInbox === "function") setTimeout(window.loadAdminChatInbox, 80);
      if(id === "admin" && typeof window.renderUsers === "function") setTimeout(window.renderUsers, 80);
      if(id === "dashboard" && typeof window.updatePortalWelcome === "function") setTimeout(window.updatePortalWelcome, 80);
    }catch(err){
      console.error("RESCUE showPage error", err);
    }
  };

  window.showPageById = function(id){
    const btn = document.querySelector(`[data-page="${id}"], .nav button[onclick*="'${id}'"]`);
    window.showPage(id, btn);
  };

})();

/* =====================================================
   FIX FINAL YTD MOBILE - JS SAFE
   ===================================================== */
(function(){
  window.setReportViewSafe = function(view){
    view = String(view || "weekly").toLowerCase();
    if(!["weekly","monthly","ytd"].includes(view)) view = "weekly";

    try{
      if(typeof window.setReportView === "function"){
        window.setReportView(view);
      }else{
        window.currentReportView = view;
        if(typeof window.renderSelectedReport === "function") window.renderSelectedReport();
      }

      ["weekly","monthly","ytd"].forEach(function(v){
        const btn = document.querySelector('[data-report="'+v+'"]');
        if(btn) btn.classList.toggle("active", v === view);
      });

      const select = document.getElementById("mobileReportSelect");
      if(select && select.value !== view) select.value = view;

      const card = document.querySelector(".selectedReportCard");
      if(card && window.innerWidth <= 700){
        setTimeout(() => {
          card.scrollIntoView({behavior:"smooth", block:"nearest"});
        }, 80);
      }
    }catch(err){
      console.error("setReportViewSafe error:", err);
    }
  };

  function handleReportTap(e){
    const btn = e.target.closest("[data-report]");
    if(!btn) return;

    const view = btn.getAttribute("data-report");
    if(!view) return;

    e.preventDefault();
    e.stopPropagation();
    if(e.stopImmediatePropagation) e.stopImmediatePropagation();

    window.setReportViewSafe(view);
    return false;
  }

  // A native click follows a stationary tap or keyboard activation.
  // Starting a scroll on a report button must never cancel the gesture.
  document.addEventListener("click", handleReportTap, {capture:true});

  document.addEventListener("DOMContentLoaded", function(){
    const active = document.querySelector(".reportTapBtn.active,[data-report].active");
    const view = active?.getAttribute("data-report") || window.currentReportView || "weekly";
    window.setReportViewSafe(view);
  });
})();

/* =====================================================
   META ANUAL INPUT FIX
   ===================================================== */
(function(){
  document.addEventListener("keydown", function(e){
    const input = e.target && e.target.id === "yearlyGoalInput" ? e.target : null;
    if(!input) return;

    if(e.key === "Enter"){
      e.preventDefault();
      if(typeof saveYearlyGoal === "function") saveYearlyGoal();
      input.blur();
    }
  });

  document.addEventListener("blur", function(e){
    const input = e.target && e.target.id === "yearlyGoalInput" ? e.target : null;
    if(!input) return;
    if(input.value && Number(input.value) > 0 && typeof saveYearlyGoal === "function"){
      saveYearlyGoal();
    }
  }, true);
})();

const marketNews = (() => {
  const filters = Array.from($("newsProPage").querySelectorAll("[data-news-category]"));
  const categories = new Map(filters.map(button => [button.dataset.newsCategory, button.textContent.trim()]));
  const search = $("newsSearchInput");
  const refresh = $("newsRefresh");
  const container = $("newsContainer");
  const template = $("newsArticleTemplate");
  const cache = new Map();
  const cacheDuration = 4 * 60_000;
  const dateLabel = new Intl.DateTimeFormat("es-PR", {
    timeZone: "America/Puerto_Rico", month: "short", day: "numeric", hour: "numeric", minute: "2-digit"
  });
  let category = "general";
  let request = null;
  let failed = false;

  function plainText(value){
    if(typeof value !== "string") return "";
    const text = document.createElement("template");
    text.innerHTML = value;
    return text.content.textContent.replace(/\s+/g, " ").trim();
  }

  function searchText(value){
    return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  }

  function articleUrl(value){
    try{
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password ? url : null;
    }catch{
      return null;
    }
  }

  function parseArticles(data){
    const articles = [];
    for(const item of data){
      const rawHeadline = plainText(item?.headline);
      const url = articleUrl(item?.url);
      if(!rawHeadline || !url) continue;

      const isGoogleNews = url.hostname === "news.google.com";
      const separator = isGoogleNews ? rawHeadline.lastIndexOf(" - ") : -1;
      const suffix = separator > 0 ? rawHeadline.slice(separator + 3) : "";
      const hasPublisher = suffix.length > 0 && suffix.length <= 75;
      const headline = hasPublisher ? rawHeadline.slice(0, separator) : rawHeadline;
      const source = plainText(item.source) || (hasPublisher ? suffix : isGoogleNews ? "Google News" : url.hostname.replace(/^www\./, ""));
      const headlineKey = searchText(headline);

      let summary = plainText(item.summary);
      if(summary.endsWith(source)) summary = summary.slice(0, -source.length).replace(/\s*-\s*$/, "").trim();
      if(headlineKey.startsWith(searchText(summary))) summary = "";

      const seconds = Number(item.datetime);
      const datetime = seconds > 0 && Number.isFinite(new Date(seconds * 1000).getTime()) ? seconds : 0;
      articles.push({headline, source, summary, url: url.href, datetime, headlineKey, searchable: searchText([headline, source, summary].join(" "))});
    }

    articles.sort((first, second) => second.datetime - first.datetime);
    const headlines = new Set();
    const urls = new Set();
    return articles.filter(article => {
      if(headlines.has(article.headlineKey) || urls.has(article.url)) return false;
      headlines.add(article.headlineKey);
      urls.add(article.url);
      return true;
    }).slice(0, 24);
  }

  function articleCard(article, index, featured){
    const card = template.content.cloneNode(true);
    card.firstElementChild.classList.toggle("newsCardLead", featured);
    card.querySelector(".newsLeadLabel").hidden = !featured || !article.datetime;

    const title = card.querySelector(".newsHeadline");
    title.id = "newsHeadline-" + index;
    title.textContent = article.headline;
    const link = card.querySelector(".newsCardLink");
    link.href = article.url;
    link.setAttribute("aria-labelledby", title.id);
    card.querySelector(".newsSource").textContent = article.source;

    if(article.datetime){
      const time = card.querySelector(".newsArticleTime");
      const published = new Date(article.datetime * 1000);
      time.dateTime = published.toISOString();
      time.textContent = dateLabel.format(published);
      time.hidden = false;
    }
    if(article.summary){
      const summary = card.querySelector(".newsSummary");
      summary.textContent = article.summary;
      summary.hidden = false;
    }
    return card;
  }

  function render(){
    const entry = cache.get(category);
    const articles = entry?.articles || [];
    const words = searchText(search.value.trim()).split(/\s+/).filter(Boolean);
    const visible = articles.filter(article => words.every(word => article.searchable.includes(word)));
    filters.forEach(button => button.setAttribute("aria-pressed", String(button.dataset.newsCategory === category)));
    refresh.disabled = Boolean(request);
    container.setAttribute("aria-busy", String(Boolean(request)));

    const status = $("newsStatus");
    status.textContent = request ? "Consultando titulares…" :
      failed ? (entry ? "Actualización interrumpida · Mostrando la última consulta" : "Conexión con noticias interrumpida") :
      visible.length + (visible.length === 1 ? " titular" : " titulares") + " · " + categories.get(category);
    status.dataset.error = String(failed);

    $("newsUpdated").hidden = !entry;
    if(entry){
      const time = $("newsUpdatedAt");
      time.dateTime = entry.loadedAt.toISOString();
      time.textContent = dateLabel.format(entry.loadedAt);
    }

    $("newsEmptyState").hidden = Boolean(request || visible.length);
    if(!request && !visible.length){
      const unavailable = failed && !entry;
      $("newsEmptyTitle").textContent = unavailable ? "Noticias no disponibles" : words.length ? "Sin coincidencias" : "Sin publicaciones recientes";
      $("newsEmptyText").textContent = unavailable ? "Pulsa Actualizar para volver a consultar." : words.length ? "Prueba con otro titular o fuente." : "Explora otra categoría o actualiza la consulta.";
    }

    if(request && !articles.length){
      const placeholders = Array.from({length: 3}, () => {
        const placeholder = document.createElement("div");
        placeholder.className = "newsSkeleton";
        placeholder.setAttribute("aria-hidden", "true");
        return placeholder;
      });
      container.replaceChildren(...placeholders);
      return;
    }
    container.replaceChildren(...visible.map((article, index) => articleCard(article, index, index === 0 && !words.length)));
  }

  async function load(next = category, force = false){
    if(!categories.has(next) || request?.category === next) return;
    request?.controller.abort();
    request = null;
    category = next;
    failed = false;

    const entry = cache.get(category);
    if(entry && !force && Date.now() - entry.loadedAt.getTime() < cacheDuration){
      window.olonLatestNewsList = entry.articles;
      render();
      return;
    }

    const controller = new AbortController();
    const pending = {category, controller};
    request = pending;
    render();
    const timeout = setTimeout(() => controller.abort(), 12_000);
    try{
      const endpoint = SUPABASE_URL + "/functions/v1/quick-worker?category=" + encodeURIComponent(next);
      const response = await fetch(endpoint, {signal: controller.signal, cache: force ? "reload" : "default"});
      if(!response.ok) throw new Error("HTTP " + response.status);
      const data = await response.json();
      if(!Array.isArray(data)) throw new Error("Respuesta de noticias inválida");
      if(request !== pending) return;

      const articles = parseArticles(data);
      cache.set(next, {articles, loadedAt: new Date()});
      window.olonLatestNewsList = articles;
    }catch(error){
      if(request !== pending) return;
      failed = true;
      console.warn("Error consultando noticias:", error);
    }finally{
      clearTimeout(timeout);
      if(request === pending){
        request = null;
        render();
      }
    }
  }

  filters.forEach(button => button.addEventListener("click", () => void load(button.dataset.newsCategory)));
  search.addEventListener("input", render);
  refresh.addEventListener("click", () => void load(category, true));
  return {load};
})();

/* =====================================================
   OLON SOCIETY ACADEMY — LOGIN NIVEL DIOS JS
   Pega este JS AL FINAL de tu script.js
   ===================================================== */

function olonGodAnimateNumber(id, target, options = {}){
  const el = document.getElementById(id);
  if(!el) return;

  const prefix = options.prefix || "";
  const suffix = options.suffix || "";
  const duration = options.duration || 1500;
  const start = Number(options.start || 0);
  const startTime = performance.now();

  function frame(now){
    const progress = Math.min((now - startTime) / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    const value = Math.floor(start + (Number(target || 0) - start) * eased);
    el.innerText = prefix + value.toLocaleString("en-US") + suffix;

    if(progress < 1){
      requestAnimationFrame(frame);
    }
  }

  requestAnimationFrame(frame);
}

function olonGodDailyVerse(){
  const verses = [
    "Filipenses 4:13 — Todo lo puedo en Cristo que me fortalece.",
    "Salmo 23:1 — El Señor es mi pastor; nada me faltará.",
    "Proverbios 3:5 — Confía en el Señor con todo tu corazón.",
    "Josué 1:9 — Sé fuerte y valiente; Dios está contigo.",
    "Romanos 8:28 — Dios obra para bien en quienes le aman.",
    "Isaías 41:10 — No temas, porque Dios está contigo.",
    "Mateo 6:33 — Busca primero el reino de Dios.",
    "Jeremías 29:11 — Yo sé los planes que tengo para ustedes, planes de bienestar.",
    "Salmo 37:5 — Encomienda al Señor tu camino; confía en él.",
    "2 Timoteo 1:7 — Dios no nos ha dado espíritu de cobardía, sino de poder."
  ];

  const dayIndex = new Date().getDate() % verses.length;
  const verseText = verses[dayIndex];

  const targets = [
    document.getElementById("loginDailyVerse"),
    document.getElementById("dailyBibleVerse")
  ].filter(Boolean);

  targets.forEach(el => {
    el.innerText = verseText;
  });
}

function olonGodLoginCounters(){
  const activeStudents = document.getElementById("authActiveStudents");
  const trades = document.getElementById("authTradesRegistered");

  // Las cifras reales se consultan en Supabase; nunca se inventan totales.
  // La portada pública no tiene permiso para consultar datos privados con RLS.
  if(!activeStudents?.textContent?.trim()) activeStudents.textContent="0";
  if(!trades?.textContent?.trim()) trades.textContent="+0";
  const discipline=document.getElementById("authDisciplinePercent");
  if(discipline) discipline.textContent="—";
}

function olonGodInputMicroInteractions(){
  document.querySelectorAll(".authPanel input, .authPanel select").forEach(el => {
    el.addEventListener("focus", () => {
      const field = el.closest(".field");
      if(field) field.classList.add("fieldActive");
    });
    el.addEventListener("blur", () => {
      const field = el.closest(".field");
      if(field) field.classList.remove("fieldActive");
    });
  });
}

document.addEventListener("DOMContentLoaded", function(){
  olonGodDailyVerse();
  olonGodInputMicroInteractions();

  setTimeout(() => {
    olonGodLoginCounters();
  }, 700);
});



/* ============================================================
   OLON SOCIETY | CONEXION SEGURA SUPABASE AUTH (2026-11-04)
   - Inicio de sesión por EMAIL + contraseña de Supabase Auth.
   - El código OLON sigue siendo un identificador, no una contraseña.
   - La identidad, el rol y el estado se leen del servidor (RLS).
   - Nunca se consulta ni se muestra profiles.password.
   - Requiere el SQL de reconstrucción y Auth Email activado.
   ============================================================ */
(function(){
  "use strict";
  let authBusy = false;
  const $auth = id => document.getElementById(id);
  const PROFILE_FIELDS = "id,email,full_name,access_code,role,plan,status,next_payment_date,created_at";

  function showAuthError(error, fallback){
    console.error("OLON Auth:", error);
    const msg = String(error?.message || "").toLowerCase();
    if(msg.includes("invalid login credentials")) return "Correo o contraseña incorrectos.";
    if(msg.includes("jwt") || msg.includes("session expired")) return "Tu sesión expiró. Inicia sesión de nuevo.";
    if(msg.includes("row-level security") || msg.includes("permission denied") || msg.includes("42501")) return "Supabase bloqueó la operación por permisos RLS. Verifica el SQL y la aprobación de la cuenta.";
    if(msg.includes("email not confirmed")) return "Confirma tu correo electrónico antes de iniciar sesión.";
    if(msg.includes("failed to fetch") || msg.includes("network")) return "No se pudo conectar con Supabase. Comprueba internet y la URL del proyecto.";
    if(msg.includes("user already registered")) return "Este correo ya tiene una cuenta. Inicia sesión o recupera tu contraseña.";
    if(msg.includes("email rate limit exceeded") || msg.includes("over_email_send_rate_limit") || Number(error?.status)===429)
      return "El servicio de correo de OLON alcanzó temporalmente su límite de envíos. No vuelvas a crear la cuenta repetidamente: espera a que se restablezca el servicio o contacta soporte. El administrador debe configurar correo SMTP propio para permitir más registros.";
    if(msg.includes("email address not authorized") || msg.includes("email_address_not_authorized"))
      return "El servicio de correo aún no está configurado para enviar mensajes a este destinatario. Contacta soporte para activar el correo oficial de OLON Society Academy.";
    return fallback + (error?.message ? "\n" + error.message : "");
  }
  async function profileForAuthenticatedUser(user){
    if(!user?.id) throw new Error("No hay sesión autenticada.");
    const {data,error} = await supabaseClient.from("profiles")
      .select(PROFILE_FIELDS).eq("id",user.id).maybeSingle();
    if(error) throw error;
    if(!data) throw new Error("Tu usuario existe en Auth, pero falta su perfil. Revisa el trigger olon_auth_user_created en SQL Editor.");
    return data;
  }
  function membershipExpired(profile, now = new Date()){
    if(!profile || String(profile.role||"").toLowerCase()==="admin") return false;
    const due=String(profile.next_payment_date||"");
    if(!/^\d{4}-\d{2}-\d{2}$/.test(due))return false;
    const valid=new Date(due+"T00:00:00Z");
    if(!Number.isFinite(valid.getTime())||valid.toISOString().slice(0,10)!==due)return false;
    const fmt=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Puerto_Rico",year:"numeric",month:"2-digit",day:"2-digit"});
    const pr=Object.fromEntries(fmt.formatToParts(now).map(part=>[part.type,part.value]));
    const today=pr.year+"-"+pr.month+"-"+pr.day;
    return due<=today;
  }
  function showMembershipExpiredNotice(){
    const notice=$auth("membershipExpiredNotice");
    if(notice)notice.hidden=false;
    $auth("homeAccess")?.scrollIntoView({behavior:"smooth",block:"center"});
  }
  function canUsePortal(profile){
    return !!profile && ["active","approved"].includes(String(profile.status||"").toLowerCase()); // VIP expiry is handled by OLFX License Manager while data are retained.
  }
  async function openVerifiedProfile(profile,user){
    if(await window.olfxMigrationGate?.beforePortal(profile,user))return;
    recoveryNotice(false);
    if(window.olfxSmartPin?.enabled){hidePortalLoader();if(!(await window.olfxSmartPin.requireAccount(user,profile)))return;}
    currentUser = profile;

    window.olonAppearance?.setAccount(user);
    // Aislar la distribución del administrador de la interfaz del estudiante.
    const portalElement = document.getElementById("portal");
    if(portalElement) portalElement.classList.toggle("admin-mode", String(profile?.role||"").trim().toLowerCase()==="admin");
    localStorage.setItem("olon_current_user", JSON.stringify(profile));
    // A non-authorizing hint only: if Safari temporarily reports no session
    // during reload, retry instead of immediately discarding a verified login.
    try{sessionStorage.setItem("olon_verified_session","1");}catch{}
    // Keep private VIP content gated during license verification, without a loading overlay.
    if(String(profile.role).toLowerCase()!=="admin")document.body.classList.add("olonLicenseChecking");
    else document.body.classList.remove("olonLicenseChecking","olonLicenseRenewalRequired");
    await window.enterPortal();
  }
  function setBusy(busy){
    authBusy = busy;
    for(const id of ["loginSubmitBtn","signupSubmitBtn"]){
      const btn = $auth(id); if(btn) btn.disabled = busy;
    }
  }
  window.olonSecureLogin = async function(){
    await window.olonMaintenance.waitReady();
    if(authBusy) return;
    const identifier = String($auth("loginCode")?.value||"").trim().toLowerCase();
    // Alias de comodidad, no es un privilegio ni evita la autenticación real.
    // Supabase Auth sigue verificando la contraseña y el perfil del servidor.
    const email = identifier === "admin" ? "erickinventus@gmail.com" : identifier;
    const password = String($auth("loginPass")?.value||"");
    if(!identifier || !password){ alert("Escribe tu usuario o correo y contraseña."); return; }
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){
      alert("Usa tu correo electrónico o el usuario admin. El acceso se verifica con Supabase Auth.");
      return;
    }
    setBusy(true);
    let serverAuthorized=false;
    showPortalLoader("Verificando tu acceso…",{signIn:true});
    if(typeof window.playPortalLoadingSound === "function") window.playPortalLoadingSound();
    try{
      const {data,error} = await supabaseClient.auth.signInWithPassword({email,password});
      if(error) throw error;
      window.olfxSmartPin?.clearAccount(data.user);
      const profile = await profileForAuthenticatedUser(data.user);
      const expiredNotice=$auth("membershipExpiredNotice");
      if(expiredNotice)expiredNotice.hidden=true;
      if(!canUsePortal(profile)){
        await supabaseClient.auth.signOut();
        const status = String(profile.status||"").toLowerCase();
        if(membershipExpired(profile)){
          showMembershipExpiredNotice();
        }else{
          alert(status === "pending"
            ? "Tu cuenta está pendiente de aprobación por el administrador. Tu código de referencia es: " + (profile.access_code||"pendiente")
            : "Tu cuenta no está activa. Contacta al administrador.");
        }
        return;
      }
      if(!(await window.olonMaintenance.guard(profile,data.user)))return;
      if(window.olfxDeviceIntelligence?.confirmLogin){
        hidePortalLoader();
        if(!(await window.olfxDeviceIntelligence.confirmLogin())){
          const {error:exitError}=await supabaseClient.auth.signOut({scope:'local'});
          if(exitError)throw exitError;
          return;
        }
      }
      serverAuthorized=true;
      await openVerifiedProfile(profile,data.user);
      // Establish the native Virginia session only after the original portal authorization.
      // Existing sessions remain usable while the migration is validated.
      if(["admin","student"].includes(String(profile.role||"").toLowerCase())&&profile.status==="active"&&currentUser?.id===data.user.id){
        const owner=data.user.id;
        void window.olfxVirginiaRealtime?.signIn(email,password,owner).then(ok=>{
          if(!ok||currentUser?.id!==owner||currentUser?.role!=="student")return;
          window.olonMtRecords?.invalidate?.();
          void window.render?.();
          void renderStudentRanking();
        }).catch(()=>{});
      }
    }catch(error){
      if(serverAuthorized){
        // Authentication and maintenance already succeeded. A UI error is NOT
        // a reason to revoke the user's authenticated Supabase session.
        console.error("[OLON] Error de interfaz después del acceso confirmado",error);
        const portal=$auth("portal");
        if(portal&&currentUser){
          $auth("auth")?.classList.add("hidden");
          portal.classList.remove("hidden");
          portal.classList.add("portalReady");
        }
        // Any failed optional module can be retried without losing the login.
      }else{
        alert(showAuthError(error,"No se pudo iniciar sesión."));
        // Do not log out a previously valid Supabase session because of a
        // transient network/auth transport error. Authorization was NOT granted.
      }
    }finally{
      setBusy(false);
      hidePortalLoader();
    }
  };

  window.olonSecureSignup = async function(){
    if(authBusy)return;
    const name=String($auth("signupName")?.value||"").trim();
    const email=String($auth("signupEmail")?.value||"").trim().toLowerCase();
    const confirm=String($auth("signupEmailConfirm")?.value||"").trim().toLowerCase();
    const website=String($auth("signupWebsite")?.value||"");
    if(name.length<2 || name.length>120){alert("Escribe tu nombre completo.");return;}
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length>254){alert("Escribe un correo electrónico válido.");return;}
    if(email!==confirm){alert("Los correos electrónicos no coinciden.");return;}
    setBusy(true);
    try{
      // Una solicitud no es una cuenta de acceso. El administrador verificará
      // la petición y generará credenciales temporales por un canal privado.
      const response=await fetch(SUPABASE_URL+"/functions/v1/registration-gateway",{
        method:"POST",
        headers:{"Content-Type":"application/json","apikey":SUPABASE_KEY},
        body:JSON.stringify({action:"apply",name,email,website,referral_code:String($auth("signupReferralCode")?.value||"").trim().toLowerCase()})
      });
      const result=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(result.error||"No se pudo enviar la solicitud.");
      const card=$auth("signupRequestResult");
      if(card){
        card.hidden=false;
        card.textContent="✓ "+(result.message||"Solicitud recibida. Un administrador revisará tu acceso.");
      }
      const send=$auth("signupSubmitBtn");
      if(send)send.textContent="✓ Solicitud recibida";
      alert("Solicitud enviada a OLON Society Academy. El administrador la revisará y te comunicará los datos de acceso. Este proceso NO requiere un correo automático.");
    }catch(error){
      alert(showAuthError(error,"No se pudo enviar la solicitud."));
    }finally{
      setBusy(false);
    }
  };
  // Anular todos los logins heredados y delegar al sistema seguro.
  window.login = window.olonSecureLogin;
  window.signup = window.olonSecureSignup;
  let logoutInProgress=false;
  // iPadOS occasionally synthesizes a click while a sticky toolbar is moving
  // beneath the user's finger. Only an actual stationary tap on the same
  // logout button is accepted; scrolling or dragging never triggers sign-out.
  let logoutTouch=null,lastTouchDragAt=0,lastTouchEndAt=0,touchOrigin=null;
  document.addEventListener("touchstart",event=>{
    const touch=event.touches?.[0];
    const button=event.target?.closest?.("[data-olon-logout]");
    touchOrigin=touch&&event.touches.length===1
      ? {x:touch.clientX,y:touch.clientY,dragged:false}:null;
    logoutTouch=touchOrigin&&button
      ? {button,x:touch.clientX,y:touch.clientY,moved:false,endedAt:0}
      : null;
  },{passive:true,capture:true});
  document.addEventListener("touchmove",event=>{
    const touch=event.touches?.[0];
    if(touchOrigin&&(!touch||Math.abs(touch.clientX-touchOrigin.x)>10||
       Math.abs(touch.clientY-touchOrigin.y)>10)){
      touchOrigin.dragged=true;
      lastTouchDragAt=Date.now();
    }
    if(!logoutTouch)return;
    if(!touch||Math.abs(touch.clientX-logoutTouch.x)>10||
       Math.abs(touch.clientY-logoutTouch.y)>10)logoutTouch.moved=true;
  },{passive:true,capture:true});
  document.addEventListener("touchend",event=>{
    lastTouchEndAt=Date.now();
    if(touchOrigin?.dragged)lastTouchDragAt=lastTouchEndAt;
    touchOrigin=null;
    if(!logoutTouch)return;
    const touch=event.changedTouches?.[0];
    if(!touch||Math.abs(touch.clientX-logoutTouch.x)>10||
       Math.abs(touch.clientY-logoutTouch.y)>10)logoutTouch.moved=true;
    logoutTouch.endedAt=lastTouchEndAt;
  },{passive:true,capture:true});
  document.addEventListener("touchcancel",()=>{logoutTouch=null;touchOrigin=null;lastTouchDragAt=Date.now();},{passive:true,capture:true});
  let globalLogoutDialog=null;
  function showGlobalLogoutDialog(){
    if(logoutInProgress||!currentUser||!["admin","student"].includes(String(currentUser.role||"").toLowerCase()))return;
    if(globalLogoutDialog?.open)return;
    const dialog=document.createElement("dialog");
    globalLogoutDialog=dialog;
    dialog.setAttribute("aria-label","Cerrar todas mis sesiones");
    dialog.style.cssText="position:fixed;inset:0;margin:auto;z-index:2147483647;width:min(90vw,420px);max-height:90vh;overflow:auto;background:#10151d;color:#f1f5f9;border:1px solid #944957;border-radius:12px;padding:20px;box-sizing:border-box;box-shadow:0 0 0 100vmax #000a;font:14px/1.5 system-ui,sans-serif";
    const title=document.createElement("h3");title.textContent="Cerrar todas mis sesiones";
    const description=document.createElement("p");description.textContent="Revocarás tus sesiones en Virginia y Oregón, incluida la actual. Tendrás que iniciar sesión nuevamente. Las cuentas de otros usuarios no se verán afectadas.";
    const status=document.createElement("p");status.setAttribute("role","status");status.style.color="#ffb8c2";
    const actions=document.createElement("div");actions.style.cssText="display:flex;flex-wrap:wrap;gap:10px;margin-top:16px";
    const cancel=document.createElement("button"),accept=document.createElement("button");
    cancel.type=accept.type="button";cancel.textContent="Cancelar";accept.textContent="Confirmar cierre global";
    for(const b of [cancel,accept])b.style.cssText="min-height:44px;padding:10px 14px;border-radius:6px;border:1px solid #64748b;background:#253041;color:white;font:600 13px system-ui;cursor:pointer";
    accept.style.background="#8a2537";accept.style.borderColor="#ff879a";
    actions.append(cancel,accept);dialog.append(title,description,status,actions);document.body.append(dialog);
    const close=()=>{if(dialog.open)dialog.close();dialog.remove();if(globalLogoutDialog===dialog)globalLogoutDialog=null;};
    cancel.addEventListener("click",close);
    dialog.addEventListener("cancel",event=>{event.preventDefault();if(!logoutInProgress)close();});
    accept.addEventListener("click",async event=>{
      if(!event.isTrusted||logoutInProgress||accept.disabled)return;
      accept.disabled=cancel.disabled=true;
      status.textContent="Revocando sesiones de Virginia y Oregón…";
      const ok=await executeLogout(true,status);
      if(ok){close();return;}
      accept.disabled=cancel.disabled=false;
    });
    dialog.showModal();cancel.focus();
  }
  window.olfxGlobalLogout = function(event){
    if(event?.type==="click"&&event.isTrusted&&event.currentTarget?.dataset.olonLogoutScope==="global")showGlobalLogoutDialog();
  };
  window.logout = async function(event){
    // A logout requires a trusted click on an actual logout control, not a
    // synthetic click produced by scrolling an iPad.
    if(!event || event.type!=='click' || !event.isTrusted ||
       !event.currentTarget?.matches?.('[data-olon-logout]'))return;
    // Opening a confirmation is harmless; the second explicit trusted click
    // performs the global operation. Do not silently discard taps after scroll.
    if(event.currentTarget.dataset.olonLogoutScope==='global'){showGlobalLogoutDialog();return;}
    if(Date.now()-lastTouchDragAt<1200)return;
    // A click emitted after a recent touch must be tied to the same button's
    // stationary touchstart AND touchend; otherwise it is a ghost click.
    if(Date.now()-lastTouchEndAt<1200){
      const valid=logoutTouch&&!logoutTouch.moved &&
        logoutTouch.button===event.currentTarget &&
        logoutTouch.endedAt===lastTouchEndAt;
      logoutTouch=null;
      if(!valid)return;
    }
    if(logoutInProgress)return;
    // El administrador solo bloquea o sale después de confirmarlo expresamente.
    const adminExit=!!currentUser&&isAdminUser(currentUser);
    if(adminExit&&!confirm('¿Deseas salir de OLFX Administrator? Se detendrá el monitor en esta pantalla.'))return;
    // Salir del portal bloquea la interfaz sin revocar la sesión.
    if(window.olfxSmartPin?.enabled){
      setPortalMenu(false);
      if(window.olfxSmartPin.lockNow())return;
      alert('No se pudo activar el bloqueo. Vuelve a intentar.');
      return;
    }
    if(!adminExit&&!confirm('¿Cerrar tu sesión del Portal del Trader?'))return;
    await executeLogout(false);
  };
  async function executeLogout(globalExit,status){
    if(logoutInProgress||globalExit&&(!currentUser||!["admin","student"].includes(String(currentUser.role||"").toLowerCase())))return false;
    logoutInProgress=true;
    recoveryNotice(false);
    const buttons=document.querySelectorAll("[data-olon-logout]");
    buttons.forEach(button=>{button.disabled=true;button.setAttribute("aria-busy","true");});
    try{
      if(globalExit){
        if(typeof window.olfxVirginiaRealtime?.signOutAll!=='function')throw Error('Actualiza el portal para cerrar todas las sesiones.');
        const origin=await supabaseClient.auth.getSession();
        if(origin.error||origin.data?.session?.user?.id!==currentUser.id)throw Error('La sesión de Oregón no está confirmada. Inicia sesión nuevamente.');
        await window.olfxVirginiaRealtime.signOutAll(currentUser.id);
        if(status)status.textContent="Virginia confirmada. Revocando sesiones de Oregón…";
      }
      if(globalExit){
        await Promise.race([Promise.resolve().then(()=>window.olonPush?.beforeLogout()).catch(()=>{}),new Promise(resolve=>setTimeout(resolve,1200))]);
      }else await window.olonPush?.beforeLogout();
      const {error}=await supabaseClient.auth.signOut({scope:globalExit?'global':'local'});
      if(error)throw error;
      window.olfxSmartPin?.stop();
      window.olonInstitutionalFlow?.stop();
      if(currentUser?.id){
        try{
          sessionStorage.removeItem('olon_open_page_'+currentUser.id);
          sessionStorage.removeItem('olon_admin_view_'+currentUser.id);
        }catch{}
      }
      window.olonPendingLandingPage=null;
      try{sessionStorage.removeItem("olon_verified_session");}catch{}
      localStorage.removeItem("olon_current_user");
      currentUser=null;cachedRecords=[];cachedUsers=[];

      window.olonCommunity?.clear();
      window.olonProfile?.clear();
      window.olfxDeviceIntelligence?.close();
      const profileDialog=document.getElementById("profileDialog");if(profileDialog?.open)profileDialog.close();
      window.olonAppearance?.setAccount(null);
      window.olonAcademy?.stopClassNotifications();
      setPortalMenu(false);
      document.getElementById("portal")?.classList.add("hidden");
      document.getElementById("auth")?.classList.remove("hidden");
      window.scrollTo(0,0);
      // Do not reload the entire application on logout or leave a persistent
      // ?logout=1 marker in Safari's navigation history.
      try{
        const next=new URL(window.location.href);
        next.searchParams.delete("logout");
        window.history.replaceState(window.history.state,"",next.pathname+next.search+next.hash);
      }catch(error){console.warn("[OLON] No se pudo limpiar la URL de salida",error);}
      return true;
    }catch(error){
      console.error("Error cerrando sesión:",error);
      if(globalExit&&status)status.textContent="No se pudo confirmar el cierre global. "+(error?.message||"Comprueba tu conexión.")+" Puede haberse cerrado una región; vuelve a iniciar sesión si es necesario.";
      else alert("No se pudo cerrar sesión. Comprueba tu conexión e inténtalo nuevamente.");
      return false;
    }finally{
      logoutInProgress=false;
      buttons.forEach(button=>{button.disabled=false;button.removeAttribute("aria-busy");});
    }
  }

  let restoreInFlight=null,restoreRetryTimer=null,restoreRetryCount=0,restorePending=false;
  function recoveryNotice(pending){
    restorePending=pending;
    let notice=$auth("olonSessionRecoveryNotice");
    if(pending&&!notice){
      notice=document.createElement("p");
      notice.id="olonSessionRecoveryNotice";
      notice.setAttribute("role","status");
      $auth("loginSubmitBtn")?.parentNode?.appendChild(notice);
    }
    if(notice){
      notice.hidden=!pending;
      notice.textContent="Estamos recuperando tu sesión. Al volver la conexión, el portal intentará abrirse automáticamente.";
    }
    if(!pending){clearTimeout(restoreRetryTimer);restoreRetryTimer=null;restoreRetryCount=0;}
  }
  function retrySessionRecovery(){
    if(restoreRetryTimer||currentUser||logoutInProgress)return;
    recoveryNotice(true);
    // Bounded backoff: avoid a request loop while offline or the service is down.
    if(restoreRetryCount>=4)return;
    const delay=Math.min(30000,2000*2**restoreRetryCount++);
    restoreRetryTimer=setTimeout(()=>{
      restoreRetryTimer=null;
      if(!authBusy&&!document.hidden)void restoreSupabaseSession();
    },delay);
  }
  window.addEventListener("online",()=>{
    if(!restorePending||currentUser||authBusy||logoutInProgress)return;
    clearTimeout(restoreRetryTimer);restoreRetryTimer=null;restoreRetryCount=0;
    void restoreSupabaseSession();
  });
  // Safari restores tabs from its back-forward cache without DOMContentLoaded.
  // Revalidate the Supabase session on return instead of leaving the login
  // screen visible despite a surviving server session.
  window.addEventListener("pageshow",event=>{
    if(event.persisted&&!currentUser&&!authBusy&&!logoutInProgress)
      void restoreSupabaseSession();
  });
  document.addEventListener("visibilitychange",()=>{
    // Only resume an interrupted restoration. Never reinitialize an open portal.
    if(!document.hidden&&restorePending&&!currentUser&&!authBusy&&!logoutInProgress){
      clearTimeout(restoreRetryTimer);restoreRetryTimer=null;
      void restoreSupabaseSession();
    }
  });
  async function restoreSupabaseSession(){
    if(await window.olfxMigrationGate?.startup())return;
    // A background or repeated request must never restart an active session.
    if(currentUser || authBusy || logoutInProgress || !document.getElementById("portal")?.classList.contains("hidden"))return;
    if(restoreInFlight)return restoreInFlight;
    restoreInFlight=restoreOnce().finally(()=>{restoreInFlight=null;});
    return restoreInFlight;
  }
  async function restoreOnce(){
    // Mark the initial loader as managed BEFORE waiting for maintenance.
    // Otherwise its startup cleanup can expose the login page during refresh.
    if(!restorePending)showPortalLoader("Recuperando tu sesión del Portal del Trader…");
    try{
      await window.olonMaintenance.waitReady();
      if(currentUser || authBusy || logoutInProgress ||
         !document.getElementById("portal")?.classList.contains("hidden"))return;
      if(window.olonMaintenance.needsConnection?.()){
        retrySessionRecovery();
        return;
      }
      // A stored session survives a Safari refresh; a transient getUser timeout
      // does not mean the user logged out or should lose the connected MT5 page.
      const snapshot=await window.olonMaintenance.withDeadline(supabaseClient.auth.getSession(),10000);
      if(snapshot.error)throw snapshot.error;
      if(!snapshot?.data?.session){
        // On Safari, a delayed auth-store initialization during page reload
        // can briefly return null. Recheck a bounded number of times when
        // this tab previously completed server-side authentication.
        let wasVerified=false;
        try{wasVerified=sessionStorage.getItem("olon_verified_session")==="1";}catch{}
        if(wasVerified){retrySessionRecovery();return;}
        recoveryNotice(false);
        return;
      }
      let verifiedUser=null,failed=null;
      for(let attempt=0;attempt<3&&!currentUser;attempt++){
        try{
          const {data,error}=await window.olonMaintenance.withDeadline(supabaseClient.auth.getUser(),9000);
          if(error)throw error;
          if(data?.user){verifiedUser=data.user;break;}
        }catch(error){failed=error;}
        if(attempt<2)await new Promise(resolve=>setTimeout(resolve,900));
      }
      if(!verifiedUser){
        console.warn("OLON: sesión almacenada, pendiente de verificación",failed);
        retrySessionRecovery();
        return;
      }
      const profile=await window.olonMaintenance.withDeadline(profileForAuthenticatedUser(verifiedUser),10000);
      if(currentUser||authBusy||logoutInProgress)return;
      if(!canUsePortal(profile)){
        recoveryNotice(false);
        // Verified account restrictions are authoritative; network errors are not.
        await supabaseClient.auth.signOut({scope:"local"});
        if(membershipExpired(profile))showMembershipExpiredNotice();
        return;
      }
      if(!(await window.olonMaintenance.withDeadline(window.olonMaintenance.guard(profile,verifiedUser),12000))){
        // Confirmed maintenance is a deliberate access gate, not a network retry.
        if(!document.body.classList.contains("olonMaintenanceBlocked"))retrySessionRecovery();
        else recoveryNotice(false);
        return;
      }
      if(currentUser||authBusy||logoutInProgress)return;
      recoveryNotice(false);
      await openVerifiedProfile(profile,verifiedUser);
    }catch(error){
      console.warn("OLON: recuperación de sesión interrumpida sin cerrar la sesión",error);
      retrySessionRecovery();
    }finally{
      hidePortalLoader();
    }
  }
  window.olonRestoreSession=restoreSupabaseSession;
  // Periodic membership checks run without changing routes on browser focus/scroll.
  // License Manager remains the authority for VIP expiration and renewal.
  let lastMembershipCheck=0,membershipInFlight=false;
  async function recheckMembership(){
    const user=currentUser;
    if(!user || membershipInFlight || String(user.role||"").toLowerCase()==="admin" ||
       document.getElementById("portal")?.classList.contains("hidden"))return;
    if(Date.now()-lastMembershipCheck<120000)return;
    lastMembershipCheck=Date.now();
    membershipInFlight=true;
    try{
      const {data,error}=await window.olonMaintenance.withDeadline(supabaseClient.auth.getUser());
      if(error||!data?.user||data.user.id!==user.id)return;
      const profile=await window.olonMaintenance.withDeadline(profileForAuthenticatedUser(data.user));
      if(currentUser?.id!==user.id)return;
      if(canUsePortal(profile)){
        currentUser.next_payment_date=profile.next_payment_date;
        renderVipPayment(currentUser);
        return;
      }
      // Never sign out on a transient or stale profile read. A confirmed
      // account restriction should be handled by the authoritative auth/access flow.
      console.warn("OLON: el estado de cuenta requiere comprobación administrativa.");
    }catch(error){
      console.warn("OLON: comprobación periódica omitida; se conserva la sesión",error);
    }finally{membershipInFlight=false;}
  }
  setInterval(()=>{if(!document.hidden)void recheckMembership();},120000);
  // DOMContentLoaded se dispara después de los módulos del portal cargados con defer.
  if(document.readyState === "complete") void restoreSupabaseSession();
  else document.addEventListener("DOMContentLoaded",restoreSupabaseSession,{once:true});
})();

const portalMenuBreakpoint = window.matchMedia("(max-width: 980px)");
let portalMenuReturnFocus = null;
let portalMenuFocusFrame = null;

function positionPortalTools(){
  const portal = $("portal");
  const nav = $("portalDock");
  const toggle = $("portalMoreToggle");
  if(!portal || !nav || !toggle) return;
  const edge = nav.getBoundingClientRect();
  const trigger = toggle.getBoundingClientRect();
  const top = Math.max(8, Math.min(window.innerHeight - 120, edge.bottom + 8));
  const menuWidth = Math.min(460, window.innerWidth - 28);
  const left = Math.max(14, Math.min(trigger.left, window.innerWidth - menuWidth - 14));
  portal.style.setProperty("--terminal-menu-top", `${Math.round(top)}px`);
  portal.style.setProperty("--terminal-menu-right", `${Math.round(window.innerWidth - left - menuWidth)}px`);
}

function setPortalMenu(open, restoreFocus = false){
  const portal = $("portal");
  const sidebar = $("sidebar");
  const dock = $("portalDock");
  const wasOpen = sidebar.classList.contains("open");
  const persistentStudentNav = window.innerWidth > 980 && !portal.classList.contains("admin-mode");
  const expanded = Boolean(open && !persistentStudentNav && !portal.classList.contains("hidden"));

  if(portalMenuFocusFrame !== null){
    window.cancelAnimationFrame(portalMenuFocusFrame);
    portalMenuFocusFrame = null;
  }
  if(expanded && !wasOpen) portalMenuReturnFocus = document.activeElement;
  if(expanded) positionPortalTools();
  sidebar.classList.toggle("open", expanded);
  sidebar.inert = !expanded && !persistentStudentNav;
  sidebar.setAttribute("aria-hidden", String(!expanded && !persistentStudentNav));
  if(expanded) sidebar.setAttribute("aria-modal", "true");
  else sidebar.removeAttribute("aria-modal");
  portal.querySelector("main.main").inert = expanded;
  dock.inert = expanded;
  [$("mobileMenuToggle"), $("portalMoreToggle")].forEach(toggle => {
    toggle?.setAttribute("aria-expanded", String(expanded));
  });
  $("portalMenuBackdrop").hidden = !expanded;
  portal.classList.toggle("portalMenuOpen", expanded);

  if(expanded && !wasOpen){
    // Visibility can remain hidden during its CSS transition. Wait for the
    // actual visible state rather than assuming a single frame is sufficient.
    const focusWhenVisible = () => {
      portalMenuFocusFrame = null;
      if(!sidebar.classList.contains("open") || portal.classList.contains("hidden")) return;
      const close = $("portalMenuClose");
      if(close.getClientRects().length && getComputedStyle(close).visibility === "visible"){
        close.focus({preventScroll: true});
      }else portalMenuFocusFrame = window.requestAnimationFrame(focusWhenVisible);
    };
    portalMenuFocusFrame = window.requestAnimationFrame(focusWhenVisible);
  }
  if(!expanded && wasOpen && restoreFocus && !portal.classList.contains("hidden")){
    const previous = portalMenuReturnFocus;
    const target = previous?.isConnected && previous.getClientRects().length && !previous.closest("[inert]")
      ? previous : $("portalMoreToggle");
    target.focus({preventScroll: true});
  }
  if(!expanded) portalMenuReturnFocus = null;
}

function syncPortalNavigation(pageId){
  document.querySelectorAll("#sidebar .portalNavLink").forEach(link => {
    const active = link.dataset.page === pageId;
    link.classList.toggle("active", active);
    if(active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  let primaryPage = false;
  document.querySelectorAll("#portalDock [data-dock-page]").forEach(link => {
    const pages = (link.dataset.dockPages || link.dataset.dockPage).split(" ");
    const active = !link.classList.contains("hidden") && pages.includes(pageId);
    link.classList.toggle("active", active);
    if(active){
      primaryPage = true;
      link.setAttribute("aria-current", "page");
    }else link.removeAttribute("aria-current");
  });
  const more = $("portalMoreToggle");
  more.classList.toggle("active", Boolean(pageId && !primaryPage));
  if(pageId && !primaryPage) more.setAttribute("aria-current", "page");
  else more.removeAttribute("aria-current");
}

function installPortalNavigation(){
  const portal = $("portal");
  const sidebar = $("sidebar");
  const dock = $("portalDock");
  const more = $("portalMoreToggle");
  const closeMenu = () => setPortalMenu(false, true);
  $("mobileMenuToggle").addEventListener("click", () => setPortalMenu(true));
  more.addEventListener("click", () => setPortalMenu(!sidebar.classList.contains("open"), true));
  $("portalMenuClose").addEventListener("click", closeMenu);
  $("portalMenuBackdrop").addEventListener("click", closeMenu);
  const repositionTools = () => {
    if(sidebar.classList.contains("open")) positionPortalTools();
  };
  let navViewportWidth=window.innerWidth;
  window.addEventListener("resize", () => {
    // Safari scrolls its browser chrome by changing viewport HEIGHT.
    // Do not rebuild the navigation for those vertical scroll changes.
    if(window.innerWidth===navViewportWidth)return;
    navViewportWidth=window.innerWidth;
    repositionTools();
    if(!sidebar.classList.contains("open")||window.innerWidth>980)setPortalMenu(false);
  }, {passive:true});
  window.addEventListener("scroll", repositionTools, {passive:true});
  dock.addEventListener("click", event => {
    const button = event.target.closest("[data-dock-page]");
    if(!button || button.classList.contains("hidden")) return;
    const id = button.dataset.dockPage;
    const canonical = [...sidebar.querySelectorAll(".portalNavLink")].find(link => link.dataset.page === id);
    window.showPage(id, canonical || button);
  });
  // Profile editing opens its own dialog; release this panel first.
  sidebar.addEventListener("click", event => {
    if(event.target.closest("[data-edit-profile]")) setPortalMenu(false);
  }, true);
  document.addEventListener("keydown", event => {
    if(!sidebar.classList.contains("open")) return;
    if(event.key === "Escape"){
      event.preventDefault();
      closeMenu();
    }else if(event.key === "Tab"){
      const focusable = [...sidebar.querySelectorAll('button, a[href], input, select, textarea, [tabindex]')]
        .filter(element => !element.disabled && element.tabIndex >= 0 && !element.closest("[inert]") && element.getClientRects().length);
      const first = focusable[0] || sidebar;
      const last = focusable[focusable.length - 1] || sidebar;
      if(event.shiftKey && (document.activeElement === first || !sidebar.contains(document.activeElement))){
        event.preventDefault(); last.focus();
      }else if(!event.shiftKey && (document.activeElement === last || !sidebar.contains(document.activeElement))){
        event.preventDefault(); first.focus();
      }
    }
  });
  setPortalMenu(false);

  const showPage = window.showPage;
  window.showPage = function(id, button){
    if(window.olonAcademy?.allows(id) === false) return;
    const previous = document.querySelector("#portal .page:not(.hidden)")?.id;
    const result = showPage.call(this, id, button);
    const current = document.querySelector("#portal .page:not(.hidden)")?.id;
    if(current !== id) return result;

    syncPortalNavigation(id);
    if(currentUser?.id){
      try{
        // Keep each user's active section across reloads, not just MT5.
        sessionStorage.setItem('olon_open_page_'+currentUser.id,id);
      }catch{}
    }
    closeMenu();
    if(portalMenuBreakpoint.matches && previous !== id) window.scrollTo({top: 0, behavior: "instant"});
    window.olonAcademy?.openPage(id);
    window.dispatchEvent(new CustomEvent("olon:pagechange", {detail:{id, previous}}));
    return result;
  };

  function syncDockBadges(){
    [["classUnreadBadge", "classes"], ["adminChatBadge", "messages"]].forEach(([sourceId, kind]) => {
      const source = $(sourceId);
      const badge = dock.querySelector(`[data-dock-badge="${kind}"]`);
      if(!source || !badge) return;
      const count = source.textContent.trim();
      const visible = !source.hidden && source.style.display !== "none" && Boolean(count && count !== "0");
      badge.textContent = count;
      badge.hidden = !visible;
      const button = badge.closest("button");
      const label = button.querySelector(".portalDockLabel").textContent;
      button.setAttribute("aria-label", visible ? `${label}: ${count} sin leer` : label);
    });
  }
  const badgeObserver = new MutationObserver(syncDockBadges);
  [$("classUnreadBadge"), $("adminChatBadge")].forEach(source => {
    if(source) badgeObserver.observe(source, {attributes:true, childList:true, characterData:true, subtree:true});
  });
  syncDockBadges();
  let previousRole = portal.classList.contains("admin-mode");
  new MutationObserver(() => {
    const admin = portal.classList.contains("admin-mode");
    if(portal.classList.contains("hidden") || previousRole !== admin) setPortalMenu(false);
    previousRole = admin;
    syncPortalNavigation(portal.querySelector(".page:not(.hidden)")?.id);
  }).observe(portal, {attributes:true, attributeFilter:["class"]});
  syncPortalNavigation(portal.querySelector(".page:not(.hidden)")?.id);
}

if(document.readyState === "loading") document.addEventListener("DOMContentLoaded", installPortalNavigation);
else installPortalNavigation();

document.addEventListener("visibilitychange", () => {
  if(!document.hidden) renderVipPayment(currentUser);
});

/* Institutional Flow bootstrap: no module, styles, data, timers or feed at startup. */
(function(){
  const pageId = 'institutionalFlowPage';
  let modulePromise = null, mounted = null, opening = false, epoch = 0, preparing = null;
  const root = () => document.getElementById(pageId);
  const visible = () => root() && !root().classList.contains('hidden') &&
    !document.getElementById('portal')?.classList.contains('hidden') && !document.hidden;
  function stop(){
    epoch++; opening = false;
    preparing?.abort(); preparing = null;
    mounted?.destroy(); mounted = null;
    root()?.replaceChildren(); root()?.removeAttribute('aria-busy');
  }
  async function open(){
    if(!visible() || mounted || opening) return;
    opening = true;
    preparing = new AbortController();
    const signal = preparing.signal;
    const version = ++epoch, target = root();
    const status = document.createElement('p');
    status.setAttribute('role','status'); status.textContent = 'Cargando Institutional Flow…';
    target.replaceChildren(status); target.setAttribute('aria-busy','true');
    try{
      modulePromise ||= import('./institutional-flow/entry.mjs?v=1').catch(error => {modulePromise = null; throw error;});
      const module = await modulePromise;
      if(version !== epoch || !visible()) return;
      await module.prepare(signal);
      if(version !== epoch || !visible()) return;
      mounted = module.mount(target);
    }catch(error){
      if(version !== epoch || !visible()) return;
      status.textContent = 'No se pudo cargar Institutional Flow. Comprueba tu conexión.';
      const retry = document.createElement('button'); retry.type = 'button'; retry.textContent = 'Reintentar';
      retry.addEventListener('click', () => {opening = false; void open();}, {once:true});
      target.replaceChildren(status, retry); target.removeAttribute('aria-busy');
    }finally{ if(version === epoch) opening = false; }
  }
  window.olonInstitutionalFlow = Object.freeze({stop});
  window.addEventListener('olon:pagechange', event => {
    if(event.detail.id === pageId) void open();
    else if(mounted || opening) stop();
  });
  document.addEventListener('visibilitychange', () => {
    if(document.hidden) { if(mounted || opening) stop(); }
    else if(visible()) void open();
  });
  window.addEventListener('pagehide', stop);
  window.addEventListener('pageshow', event => {if(event.persisted && visible()) void open();});
})();

