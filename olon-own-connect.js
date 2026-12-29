/* OLFX CONNECT: native MT5 onboarding. MetaApi is NOT called. */
(() => {
"use strict";
const $=id=>document.getElementById(id);
const PAGE="metaapiAccountsPage";
const ENDPOINT="olon-own-connect";
const qs=s=>document.querySelector(s);
let busy=false, currentAccount=null, lastStatus=0, agentReady=false, agentOnline=null;
let pageWasVisible=false;
const clean=s=>String(s??"").trim();
const b64=buf=>{const bytes=new Uint8Array(buf);let s="";for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);};
function notice(msg,type="info"){const box=$("metaapiFeedback");if(!box)return;box.hidden=false;box.textContent=msg;box.dataset.type=type;}
async function invoke(body){
 const client=typeof supabaseClient!=="undefined"?supabaseClient:null;
 if(!client)throw Error("No se encontró la sesión del Portal del Trader. Inicia sesión otra vez.");
 const {data:sessionData,error:sessionErr}=await client.auth.getSession();
 if(sessionErr||!sessionData?.session?.access_token)throw Error("Tu sesión del portal expiró. Cierra sesión y vuelve a entrar antes de conectar MT5.");
 let session=sessionData.session;
 async function request(){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),22000);
  try{
   return await client.functions.invoke(ENDPOINT,{body,headers:{Authorization:"Bearer "+session.access_token},signal:controller.signal});
  }finally{clearTimeout(timer);}
 }
 let data,error;
 try{
  ({data,error}=await request());
  const code=error?.context?.status;
  if(error&&(code===401||code===403)){
   const refreshed=await client.auth.refreshSession();
   if(refreshed.error||!refreshed.data?.session?.access_token)throw Error("Tu sesión expiró. Sal del Portal del Trader y entra de nuevo.");
   session=refreshed.data.session;
   ({data,error}=await request());
  }
 }catch(e){
  if(e?.name==="AbortError")throw Error("El servidor tardó demasiado. Revisa tu conexión y presiona Actualizar estadísticas antes de intentar nuevamente.");
  throw e;
 }
 if(error){
  let detail=data?.error;
  if(!detail&&error.context?.clone){try{detail=(await error.context.clone().json())?.error;}catch{}}
  if(error.context?.status===401)throw Error("La sesión del portal no está autorizada. Cierra sesión y vuelve a entrar con tu cuenta de estudiante.");
  throw Error(detail||"OLFX CONNECT no pudo completar la solicitud. "+(error.message||"").slice(0,120));
 }
 if(data?.error)throw Error(data.error);
 return data;
}
let sharedStatus=null,sharedStatusOwner=null;
async function readStatus(){
 const owner=typeof currentUser!=="undefined"?currentUser?.id:null;
 if(sharedStatusOwner!==owner){
  sharedStatus=null;sharedStatusOwner=owner;currentAccounts=[];currentAccount=null;cpTarget=null;cpRequest=false;cpError=false;renderConnectMonitor();
  $("metaapiAccountsList")?.replaceChildren();
 }
 if(!sharedStatus){
 const request=(async()=>{
   const {data,error}=await supabaseClient.auth.getSession();
   if(error||!owner||data?.session?.user?.id!==owner||!data.session.access_token||currentUser?.id!==owner)throw Error("Sesión del portal no confirmada");
   return invoke({action:"status"});
 })().then(result=>{
  if(typeof currentUser==="undefined"||currentUser?.id!==owner)return {accounts:[]};
  if(Array.isArray(result?.accounts)&&!busy&&!$(PAGE)?.classList.contains("hidden")&&
     !document.querySelector(".olfxAccessUpdate")&&
     JSON.stringify(result.accounts)!==JSON.stringify(currentAccounts))renderAccounts(result.accounts);
  window.dispatchEvent(new CustomEvent("olon:mt5-status",{detail:result}));
  return result;
 }).finally(()=>{if(sharedStatus===request)sharedStatus=null;});
 sharedStatus=request;
 }
 return sharedStatus;
}
async function securePayload(pem,payload){
 if(!window.crypto?.subtle)throw Error("Para conectar la cuenta necesitas HTTPS.");
 const stripped=pem.replace(/-----BEGIN PUBLIC KEY-----|-----END PUBLIC KEY-----|\s/g,"");
 const binary=atob(stripped);
 const raw=Uint8Array.from(binary,c=>c.charCodeAt(0));
 const pub=await crypto.subtle.importKey("spki",raw,{name:"RSA-OAEP",hash:"SHA-256"},false,["wrapKey"]);
 const aes=await crypto.subtle.generateKey({name:"AES-GCM",length:256},true,["encrypt"]);
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv},aes,new TextEncoder().encode(JSON.stringify(payload)));
 const wrapped=await crypto.subtle.wrapKey("raw",aes,pub,{name:"RSA-OAEP"});
 return {wrappedKey:b64(wrapped),iv:b64(iv),ciphertext:b64(cipher)};
}

async function readiness(){
 const el=$("olonOwnStudentReadiness");
 const retry=$("metaapiRetryConnection");
 if(!el)return false;
 try{
  const result=await invoke({action:"agent-ready"});
  agentReady=!!result.publicKeyPem;
  agentOnline=agentReady?Number.isFinite(Date.parse(result.lastSeenAt||""))&&Date.now()-Date.parse(result.lastSeenAt)<120000:null;
  el.textContent=agentReady
   ?(agentOnline?"OLFX CONNECT en línea.":"OLFX CONNECT sin comunicación reciente. Las solicitudes quedan pendientes; no cambies tus credenciales.")
   :"OLFX CONNECT no tiene equipo emparejado todavía.";
 }catch(e){
  agentReady=false;
  el.textContent="No se pudo comprobar OLFX: "+e.message;
 }
 if(retry)retry.hidden=agentReady&&agentOnline===true;
 const btn=$("metaapiConnect");
 if(btn&&!busy){btn.disabled=clean($("metaapiPlatform")?.value)!=="mt5";btn.removeAttribute("aria-busy");}
 return agentReady;
}

let currentAccounts=[], addingAccount=false;
let manageRequest=0;
function ensureAccountManager(){
 const host=$("metaapiAccountsList");if(!host)return;
 let panel=$("olfxQuickUnlink");
 if(panel)return panel;
 panel=document.createElement("section");panel.id="olfxQuickUnlink";
 panel.className="metaapi-panel";panel.setAttribute("aria-labelledby","olfxQuickUnlinkTitle");
 panel.style.cssText="margin:0 0 16px;padding:14px;border:1px solid #32465b;border-radius:12px;scroll-margin-top:100px";
 const title=txt("h4","Gestionar cuentas vinculadas");title.id="olfxQuickUnlinkTitle";
 const hint=txt("p","Desvincula cualquier cuenta registrada, incluso si todavía no tiene estadísticas. Tu historial se conserva.","metaapi-muted");
 const refresh=txt("button","Ver / actualizar mis cuentas","btn secondary");refresh.type="button";
 refresh.style.cssText="min-height:44px;margin:8px 0";
 refresh.addEventListener("click",()=>void loadAccountManager());
 const state=txt("p","Consulta tus conexiones registradas.","metaapi-muted");state.id="olfxQuickUnlinkState";state.setAttribute("role","status");
 const list=document.createElement("div");list.id="olfxQuickUnlinkList";
 list.style.cssText="display:grid;gap:8px";
 panel.append(title,hint,refresh,state,list);host.before(panel);
 return panel;
}
async function loadAccountManager(){
 const panel=ensureAccountManager();if(!panel)return;
 const list=$("olfxQuickUnlinkList"),state=$("olfxQuickUnlinkState");
 const seq=++manageRequest,owner=typeof currentUser!=="undefined"?currentUser?.id:null;
 list.replaceChildren();state.textContent="Buscando tus cuentas registradas…";
 try{
  const client=typeof supabaseClient!=="undefined"?supabaseClient:null;
  if(!client||!owner)throw Error("Inicia sesión para consultar tus cuentas.");
  const {data:session,error:sessionError}=await client.auth.getSession();
  if(sessionError||session?.session?.user?.id!==owner)throw Error("Tu sesión no está disponible. Vuelve a entrar.");
  // Independent of the statistics endpoint. The existing SELECT RLS restricts
  // rows to auth.uid(); only non-sensitive metadata is requested.
  const {data,error}=await client.from("olon_own_accounts")
   .select("id,login_masked,broker_server,status,is_primary")
   .eq("student_id",owner).is("admin_deleted_at",null).neq("status","revoked").order("created_at",{ascending:false}).limit(20);
  if(seq!==manageRequest||typeof currentUser==="undefined"||currentUser?.id!==owner)return;
  if(error)throw Error("No se pudo consultar la lista. Intenta actualizar nuevamente.");
  const rows=data||[];
  state.textContent=rows.length?rows.length+" cuenta(s) disponibles para desvincular.":"No hay conexiones activas en tu perfil. Si el registro dice que una cuenta ya existe, solicita a administración que revise la vinculación anterior.";
  for(const account of rows){
   const row=document.createElement("div");row.style.cssText="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding:12px;border:1px solid #32465b;border-radius:10px";
   const name=document.createElement("div");name.style.cssText="min-width:0;flex:1";
   const label=txt("strong","MT5 · "+account.login_masked);
   const detail=txt("p",account.broker_server+(account.is_primary?" · Principal":""),"metaapi-muted");detail.style.margin="4px 0 0";
   name.append(label,detail);
   const remove=txt("button","Desvincular cuenta","btn secondary");remove.type="button";
   remove.style.cssText="min-height:44px;color:#ff9b9b;border:1px solid #b65b5b;white-space:normal";
   remove.addEventListener("click",()=>void unlink(account.id,remove,account.login_masked));
   row.append(name,remove);list.append(row);
  }
 }catch(e){
  if(seq===manageRequest&&typeof currentUser!=="undefined"&&currentUser?.id===owner)state.textContent=e.message;
 }
}
function showDuplicateAccountManager(){
 const feedback=$("metaapiFeedback");if(!feedback)return;
 let button=$("olfxDuplicateManage");
 if(!button){
  button=txt("button","Gestionar / desvincular cuenta","btn secondary");button.id="olfxDuplicateManage";button.type="button";
  button.style.cssText="min-height:48px;width:100%;margin-top:10px;color:#ff9b9b;border:1px solid #b65b5b";
  button.addEventListener("click",()=>{ensureAccountManager()?.scrollIntoView({block:"start",behavior:"smooth"});void loadAccountManager();});
  feedback.after(button);
 }
 button.hidden=false;
}
let cpTarget=null,cpRequest=false,cpError=false;
let pendingStatusTimer=null,pendingStatusOwner=null,pendingStatusDeadline=0;
function schedulePendingStatus(){
 if(pendingStatusTimer)clearTimeout(pendingStatusTimer);
 pendingStatusTimer=null;
 const owner=typeof currentUser!=="undefined"?currentUser?.id:null;
 const pending=currentAccounts.some(a=>a.status==="waiting"||initialHistoryPending(a));
 if(!owner||!pending){pendingStatusOwner=null;pendingStatusDeadline=0;return;}
 if(pendingStatusOwner!==owner||!pendingStatusDeadline){pendingStatusOwner=owner;pendingStatusDeadline=Date.now()+15*60*1000;}
 if(document.hidden||$(PAGE)?.classList.contains("hidden")||Date.now()>=pendingStatusDeadline)return;
 pendingStatusTimer=setTimeout(async()=>{
  pendingStatusTimer=null;
  if(typeof currentUser==="undefined"||currentUser?.id!==owner)return;
  try{if(!document.activeElement?.closest?.(".olfxAccessUpdate"))await status(true);}finally{schedulePendingStatus();}
 },5000);
}
function money(value,currency="USD"){
 if(value==null)return "—";
 const amount=Number(value);if(!Number.isFinite(amount))return "—";
 return new Intl.NumberFormat("es-PR",{style:"currency",currency:currency==="USD"?"USD":"USD",maximumFractionDigits:2}).format(amount)+(currency!=="USD"?" "+currency:"");
}
function txt(tag,content,className){
 const el=document.createElement(tag);el.textContent=String(content??"");if(className)el.className=className;return el;
}
function metric(name,value){
 const cell=document.createElement("div");cell.className="olfxAccountMetric";
 cell.append(txt("span",name),txt("strong",value));return cell;
}
let currentDealsRequest=0;
function accountDate(value){
 if(!value)return "Sin sincronizar";
 const d=new Date(value);
 return Number.isFinite(d.getTime())?d.toLocaleString("es-PR",{timeZone:"America/Puerto_Rico"}):"Sin sincronizar";
}
function accountValue(value,active,unit="money",currency="USD"){
 if(!active)return "—";
 if(unit==="money")return money(value,currency);
 if(unit==="pct")return value==null?"—":Number(value).toFixed(2)+"%";
 return String(value??"—");
}
function initialHistoryPending(account){
 return Boolean(account&&!account.last_sync_at&&account.status!=="revoked"&&/^AXI oficial: historial completo no disponible tras espera/i.test(String(account.last_error||"")));
}
function connectProgress(account,request=false,error=false){
 const historyPending=initialHistoryPending(account);
 const verified=(Boolean(account?.last_sync_at)||historyPending)&&account.status!=="revoked";
 const imported=verified&&Boolean(account.backfill_done);
 const available=imported&&!account.last_error&&account.status==="active";
 const failure=error||(!historyPending&&(Boolean(account?.last_error)||account?.status==="error"));
 const stage=available?4:imported?3:verified?2:account?1:0;
 return {stage,failure,running:!failure&&(request||account?.status==="waiting"),available,imported,historyPending};
}
function renderConnectMonitor(){
 const host=$("olfxConnectMonitor");if(!host)return;
 const account=currentAccounts.find(a=>a.id===cpTarget)||(!addingAccount&&!cpRequest&&!cpError?currentAccounts.find(a=>a.is_primary)||currentAccounts[0]:null);
 const result=connectProgress(account,cpRequest,cpError);
 host.classList.toggle("running",Boolean(result.running));
 $("cpStatus").textContent=result.failure?"Revisar conexión":result.available?"Sincronizada":result.historyPending?"Historial pendiente":result.imported?"Historial importado":result.running?"Procesando":account?"Registrada":"En espera";
 host.querySelectorAll("#cpTrack>div").forEach((row,i)=>{
  row.classList.toggle("done",i<result.stage);
  row.classList.toggle("active",i===result.stage&&Boolean(result.running));
  row.querySelector("i").textContent=i<result.stage?"✓":String(i+1);
 });
 $("cpMonitorNote").textContent=result.failure?"La conexión requiere revisión. Consulta el aviso de la cuenta.":result.available?"Cuenta sincronizada. Sus resultados ya forman parte de tu perfil único.":result.historyPending?"MT5 respondió, pero falta verificar su historial. El sistema hará reintentos limitados sin que tengas que volver a registrar la cuenta.":result.imported?"Historial importado. Forma parte de tu perfil consolidado.":account?"Cuenta registrada. Puedes salir del portal; OLFX Connect continuará el proceso.":cpRequest?"Preparando la solicitud segura.":"Los pasos avanzan únicamente con confirmaciones reales del conector.";
}
function setupConnectSearch(){
 const search=$("cpSearch"),host=$("cpServers"),selector=$("metaapiServer"),broker=$("metaapiBroker"),manual=$("metaapiServerCustom"),toggle=$("cpManual");
 if(!search||!host||!selector||!broker||!manual||!toggle)return;
 const catalog=[...selector.options].filter(o=>o.value&&o.value!=="__manual__").map(o=>o.value);
 if(!broker.value){broker.value="AXICORP";configureMt5ServerOptions();}
 function draw(){
  const q=clean(search.value).toLowerCase();
  host.replaceChildren();
  for(const server of catalog.filter(v=>("axi axicorp "+v).toLowerCase().includes(q)).slice(0,q?8:4)){
   const button=txt("button","");button.type="button";button.setAttribute("aria-pressed",String(selector.value===server&&["AXI","AXICORP"].includes(broker.value)));
   const label=txt("span","");label.append(txt("strong",server),txt("small","AXI · MT5 · "+(server.includes("Demo")?"Demo":"Live")));
   button.append(label,txt("b",button.getAttribute("aria-pressed")==="true"?"✓":"›"));
   button.addEventListener("click",()=>{
    broker.value="AXICORP";broker.dispatchEvent(new Event("change"));selector.value=server;selector.dispatchEvent(new Event("change"));
    $("cpSelected").textContent=server+" · MetaTrader 5";toggle.setAttribute("aria-expanded","false");draw();
   });host.append(button);
  }
  if(!host.children.length)host.append(txt("p","No hay coincidencias. Escribe el servidor exacto manualmente.","metaapi-muted"));
 }
 toggle.addEventListener("click",()=>{
  broker.value="OTHER";broker.dispatchEvent(new Event("change"));toggle.setAttribute("aria-expanded","true");
  $("cpSelected").textContent="Servidor manual · MetaTrader 5";draw();manual.focus();
 });
 manual.addEventListener("input",()=>{$("cpSelected").textContent=clean(manual.value)||"Servidor manual · MetaTrader 5";});
 search.addEventListener("input",draw);
 draw();
}
function renderAccounts(accounts){
 if(!Array.isArray(accounts))throw Error("La respuesta de cuentas MT5 no es válida.");
 accounts=(Array.isArray(accounts)?accounts:[]).filter(a=>a&&a.status!=="revoked"&&!a.admin_deleted_at);
 currentAccounts=accounts;
 schedulePendingStatus();
 currentAccount=currentAccounts.find(a=>a.is_primary)||currentAccounts[0]||null;
 const host=$("metaapiAccountsList"),form=$("metaapiConnectForm"),legacy=$("metaapiConnected");
 const add=$("metaapiAddAccount"),badge=$("metaapiConnectionBadge"),steps=qs("#metaapiAccountsPage .metaapi-steps");
 if(!host||!form||!legacy||!badge)return;
 renderConnectMonitor();
 const expanded=new Map();
 const expandedTotals=new Set();
 host.querySelectorAll(".olfxAccountCard[data-account-id]").forEach(card=>{
  const details=card.querySelector(".olfxRecentDeals");
  if(details?.open)expanded.set(card.dataset.accountId,Number(details.dataset.page||0));
  if(card.querySelector(".olfxHistoricalTotals")?.open)expandedTotals.add(card.dataset.accountId);
 });
 currentDealsRequest++;
 host.replaceChildren();
 legacy.hidden=true;
 const hasAccounts=currentAccounts.length>0;
 form.hidden=hasAccounts&&!addingAccount;
 if(steps)steps.hidden=form.hidden;
 if(add){add.hidden=!hasAccounts;add.textContent=addingAccount?"Cancelar nueva conexión":"+ Registrar otra cuenta MT5";}
 const active=currentAccounts.filter(a=>a.status==="active"&&a.last_sync_at&&a.backfill_done&&!a.last_error).length;
 const pending=currentAccounts.filter(a=>a.status==="waiting"||initialHistoryPending(a)).length;
 badge.dataset.status=active?"on":pending?"wait":"off";
 const errors=currentAccounts.filter(a=>!initialHistoryPending(a)&&(a.last_error||a.status==="error")).length;
 badge.textContent=!hasAccounts?"Sin registrar":active?active+" verificada(s) de "+currentAccounts.length+(pending?" · "+pending+" pendiente(s)":"")+(errors?" · "+errors+" con error":""):pending?"Verificando historial MT5":errors?"Acceso sin verificar · revisar error":"Pendiente de verificación MT5";
 if(!hasAccounts){
  const callout=document.createElement("div");callout.className="olfxConnectFirst";
  callout.append(txt("strong","Conecta tu propia cuenta MetaTrader 5"));
  callout.append(txt("p","No hay una cuenta predefinida. Escribe el servidor, número de cuenta y contraseña de inversor. La información y las estadísticas aparecerán cuando Windows sincronice el historial.","metaapi-muted"));
  host.append(callout);
  return;
 }
 host.append(txt("h4","Mis cuentas de MetaTrader · "+currentAccounts.length,"olfxAccountListTitle"));
 for(const account of currentAccounts){
  const card=document.createElement("article");card.className="olfxAccountCard";
  card.dataset.accountId=account.id;
  if(account.is_primary)card.classList.add("olfxAccountPrimary");
  const heading=document.createElement("div");heading.className="olfxAccountHeader";
  const name=document.createElement("div");
  name.append(txt("strong","MT5 · "+account.login_masked));
  name.append(txt("small",account.broker_server,"metaapi-muted"));
  const ready=Boolean(account.last_sync_at)&&account.status!=="revoked";
  const historyPending=initialHistoryPending(account);
  const snapshot=account.balance_snapshot;
  const balanceReady=Boolean(snapshot?.sampled_at)||ready;
  const state=txt("span",historyPending?"Historial pendiente · cuenta conservada":ready?(account.last_error?"Vinculada · última actualización falló":account.status==="waiting"?"Vinculada · actualizando desde MT5":"Datos sincronizados"):account.status==="waiting"?"Verificación solicitada · esperando VPS":account.status==="registered"?"Registrada · acceso MT5 sin verificar":account.status==="error"?"Acceso MT5 sin verificar · revisar servidor y contraseña":"Esperando solicitud","olfxAccountState");
  state.dataset.status=historyPending?"waiting":account.status;
  heading.append(name,state);card.append(heading);
  if(account.is_primary)card.append(txt("p","★ Cuenta principal · los resultados reúnen las cuentas verificadas","olfxPrimaryCaption"));
  if(historyPending)card.append(txt("p","MT5 confirmó la identidad, pero todavía no entregó un historial estable. Se reintentará de forma limitada; puedes seguir usando tus demás cuentas.","metaapi-muted"));
  else if(account.last_error)card.append(txt("p",(ready?"Aviso de actualización: ":"Error de conexión: ")+account.last_error+" La cuenta sigue registrada.","olfxAccountError"));
  if(!ready&&!historyPending){
   card.append(txt("p",account.status==="waiting"?"Verificando el acceso e importando el historial automáticamente. Puedes agregar otra cuenta o salir del portal.":"El acceso todavía no está verificado. Revisa los datos de conexión y pulsa «Actualizar estadísticas» para reintentar.","metaapi-muted"));
  }
  const grid=document.createElement("div");grid.className="olfxAccountMetrics";
  grid.append(
   metric("Balance actual",accountValue(snapshot?.balance??account.balance,balanceReady,"money",snapshot?.currency??account.currency)),
   metric("Equity actual",accountValue(snapshot?.equity??account.equity,balanceReady,"money",snapshot?.currency??account.currency)),
   metric("WinRate",accountValue(account.win_rate,ready,"pct")),
   metric("Movimientos totales (historial completo)",accountValue(account.total_deals,ready,"count")),
   metric("Operaciones cerradas",accountValue(account.closed_trades,ready,"count")),
   metric("Ganancia de hoy",accountValue(account.today_net,ready,"money",account.currency)),
   metric("Resultado semanal",accountValue(account.week_net,ready,"money",account.currency)),
   metric("Resultado mensual",accountValue(account.month_net,ready,"money",account.currency)),
   metric("P&L histórico importado",accountValue(account.net_profit,ready,"money",account.currency)),
   metric("Profit factor",ready&&account.profit_factor!=null?String(account.profit_factor):"—"),
   metric("Operaciones ganadoras",accountValue(account.wins,ready,"count")),
   metric("Operaciones perdedoras",accountValue(account.losses,ready,"count")),
   metric("Empates / breakeven",accountValue(account.breakeven_trades,ready,"count"))
  );card.append(grid);
  const historical=document.createElement("details");historical.className="olfxHistoricalTotals metaapi-panel";
  historical.open=expandedTotals.has(account.id);
  historical.append(txt("summary","Ver depósitos y movimientos de todo el historial"));
  historical.append(txt("p","Estos importes suman todo el historial guardado. No representan el saldo actual ni los depósitos de este mes. Para consultar un período, abre Resultados o Historial.","metaapi-muted"));
  const historicalGrid=document.createElement("div");historicalGrid.className="olfxAccountMetrics";
  historicalGrid.append(
   metric("Depósitos externos históricos (DEP)",accountValue(account.deposits,ready,"money",account.currency)),
   metric("Retiros externos históricos",accountValue(account.withdrawals,ready,"money",account.currency)),
   metric("Transferencias recibidas",accountValue(account.transfer_in,ready,"money",account.currency)),
   metric("Transferencias enviadas",accountValue(account.transfer_out,ready,"money",account.currency)),
   metric("Otros ajustes de balance",accountValue(account.balance_adjustments,ready,"money",account.currency)),
   metric("Comisiones, swaps y tasas",accountValue(account.fees,ready,"money",account.currency))
  );historical.append(historicalGrid);card.append(historical);
  card.append(txt("p",ready?"Última actualización: "+accountDate(account.last_sync_at)+(account.backfill_done?" · Historial importado":" · Importación en curso"):"Sin datos sincronizados todavía","olfxAccountSync"));
  if(ready){
   const recent=document.createElement("details");recent.className="olfxRecentDeals";
   const summary=txt("summary","Ver TODOS mis movimientos MT5 (historial completo)");recent.append(summary);
   const detail=txt("p","Historial completo en páginas de 50 movimientos, incluyendo depósitos y retiros.","metaapi-muted");
   recent.append(detail);
   let loaded=false;
   recent.addEventListener("toggle",()=>{
    if(recent.open&&!loaded){loaded=true;void loadRecentDeals(account.id,recent,detail);}
   });
   card.append(recent);
   if(expanded.has(account.id)){
    loaded=true;recent.open=true;
    void loadRecentDeals(account.id,recent,detail,expanded.get(account.id));
   }
  }
  const actions=document.createElement("div");actions.className="metaapi-actions olfxAccountActions";
  const primary=txt("button",account.is_primary?"Cuenta principal":"Hacer principal","btn "+(account.is_primary?"secondary":"metaapi-primary"));
  primary.type="button";primary.disabled=account.is_primary;
  primary.addEventListener("click",()=>void changePrimary(account.id,primary));
  const remove=txt("button","Desvincular cuenta","btn secondary");
  remove.type="button";remove.style.cssText="min-height:44px;color:#ff9b9b;border:1px solid #b65b5b";remove.addEventListener("click",()=>void unlink(account.id,remove,account.login_masked));
  const retry=txt("button",account.status==="waiting"?"Sincronización pendiente":"Reintentar sincronización","btn secondary");retry.type="button";retry.disabled=account.status==="waiting";retry.addEventListener("click",()=>void retrySync(account.id,retry));
  const access=txt("button","Actualizar acceso de inversor","btn secondary");access.type="button";access.addEventListener("click",()=>showAccessUpdate(account,card));
  actions.append(primary,retry,access,remove);card.append(actions);host.append(card);
 }
}
async function loadRecentDeals(accountId,container,label,page=0){
 container.dataset.page=String(page);
 const seq=currentDealsRequest;
 const old=container.querySelector(".olfxRecentTableWrap");
 if(old)old.remove();
 label.textContent="Cargando el historial completo de MetaTrader…";
 try{
  const result=await invoke({action:"recent-deals",accountId,page});
  if(seq!==currentDealsRequest||!container.isConnected)return;
  const deals=result.deals||[];
  const total=Number(result.total||0),size=Number(result.pageSize||50);
  if(!deals.length){label.textContent="No hay más movimientos guardados para esta cuenta.";return;}
  label.textContent="Movimientos "+(page*size+1)+"–"+(page*size+deals.length)+" de "+total.toLocaleString("es-PR")+" · historial completo de esta cuenta";
  const wrapper=document.createElement("div");wrapper.className="olfxRecentTableWrap";
  const table=document.createElement("table");table.className="olfxRecentTable";
  const header=document.createElement("tr");
  ["Fecha PR","Tipo","Símbolo","Volumen","Resultado neto"].forEach(c=>header.append(txt("th",c)));
  const thead=document.createElement("thead");thead.append(header);table.append(thead);
  const tbody=document.createElement("tbody");
  deals.forEach(d=>{
   const tr=document.createElement("tr");
   const net=Number(d.profit||0)+Number(d.commission||0)+Number(d.swap||0)+Number(d.fee||0);
   const type=String(d.deal_type||"").replace("DEAL_TYPE_","");
   const entry=String(d.entry_type||"").replace("DEAL_ENTRY_","");
   const date=new Date(d.occurred_at);
   [Number.isFinite(date.getTime())?accountDate(d.occurred_at):"—",type+(entry?" / "+entry:""),d.symbol||"—",String(d.volume??"—"),money(net)].forEach(v=>tr.append(txt("td",v)));
   if(net<0)tr.classList.add("olfxLoss");
   tbody.append(tr);
  });
  table.append(tbody);wrapper.append(table);
  const nav=document.createElement("div");nav.className="metaapi-actions olfxAccountActions";
  const prev=txt("button","← Anterior","btn secondary"),next=txt("button","Siguiente →","btn secondary");
  prev.type="button";next.type="button";prev.disabled=page<=0;next.disabled=(page+1)*size>=total;
  prev.addEventListener("click",()=>void loadRecentDeals(accountId,container,label,page-1));
  next.addEventListener("click",()=>void loadRecentDeals(accountId,container,label,page+1));
  nav.append(prev,txt("span","Página "+(page+1)+" de "+Math.ceil(total/size)),next);
  wrapper.append(nav);container.append(wrapper);
 }catch(e){if(seq===currentDealsRequest&&label.isConnected)label.textContent="No se pudo cargar el historial: "+e.message;}
}
let statusInFlight=false;
async function status(force=false){
 if(busy||statusInFlight||(!force&&Date.now()-lastStatus<12000))return;
 lastStatus=Date.now();
 statusInFlight=true;
 const previous=currentAccounts.map(a=>({id:a.id,status:a.status,last_sync_at:a.last_sync_at}));
 try{
  const result=await readStatus();
  if(!Array.isArray(result?.accounts))throw Error("Respuesta de cuentas no válida. Se mantiene la lista anterior.");
  const next=result.accounts;
  if(currentAccounts.length>0&&!next.length){
   // An empty status reply must not send an already-linked student back to onboarding.
   // Explicit disconnect handles actual removal.
   notice("No se pudo confirmar la lista MT5. Se conservan las cuentas mostradas; pulsa Actualizar estadísticas para reintentar.","info");
   return;
  }
  const newlySynced=next.some(a=>a.status==="active"&&a.last_sync_at
   &&!previous.some(p=>p.id===a.id&&p.last_sync_at===a.last_sync_at));
  if(JSON.stringify(next)!==JSON.stringify(currentAccounts))renderAccounts(next);
  if(newlySynced){
   window.olonMtRecords?.invalidate?.();
   notice("OLFX CONNECT: tus datos MT5 se sincronizaron.","success");
  }
 }catch(err){notice(err.message,"error");}
 finally{statusInFlight=false;}
}
async function changePrimary(id,button){
 if(busy)return;
 busy=true;if(button)button.disabled=true;
 try{
  await invoke({action:"select-primary",accountId:id});
  cpTarget=id;cpError=false;
  const result=await readStatus();
  renderAccounts(result.accounts||[]);
  window.olonMtRecords?.invalidate?.();
  await window.render?.();
  window.olonStudentSummary?.refresh?.();
  notice("Esta cuenta MT5 ahora alimenta tu Resumen, calendario y estadísticas.","success");
 }catch(e){notice(e.message,"error");}
 finally{busy=false;if(button)button.disabled=false;}
}
async function connect(){
 if(busy)return;
 const btn=$("metaapiConnect"),passwordEl=$("metaapiInvestorPassword");
 const platform=clean($("metaapiPlatform")?.value).toLowerCase();
 const selected=clean($("metaapiServer")?.value);
 const isAxi=["AXICORP","AXI"].includes($("metaapiBroker")?.value);
 const server=clean(isAxi&&selected!=="__manual__"?selected:$("metaapiServerCustom")?.value);
 const login=clean($("metaapiLogin")?.value);
 const password=passwordEl?.value||"";
 if(platform!=="mt5")return notice("Por ahora solamente está disponible MetaTrader 5.","error");
 if(isAxi&&!selected)return notice("Escoge el servidor MT5 de Axi en la lista.","error");
 if(!/^[a-zA-Z0-9_. /+\\-]{2,120}$/.test(server))return notice("Escribe el servidor MT5 exacto de tu cuenta.","error");
 if(!/^[0-9]{4,20}$/.test(login))return notice("Escribe el número completo de tu cuenta MT5.","error");
 if(!password||password.length>256||!$("metaapiInvestorConfirm")?.checked)return notice("Escribe la contraseña de inversor (solo lectura) y marca la confirmación.","error");
 busy=true;cpRequest=true;cpError=false;cpTarget=null;renderConnectMonitor();
 if($("olfxDuplicateManage"))$("olfxDuplicateManage").hidden=true;
 if(btn){btn.disabled=true;btn.setAttribute("aria-busy","true");btn.textContent="Verificando y conectando…";}
 notice("Verificando la sesión y la conexión segura. No cierres esta página.","info");
 try{
  const ready=await invoke({action:"agent-ready"});
  agentReady=Boolean(ready.publicKeyPem);
  if(!agentReady)throw Error("No se encontró el equipo Windows emparejado. Comprueba OLFX CONNECT en Admin.");
  notice("Cifrando las credenciales de inversor en este navegador…","info");
  const encryptedPayload=await securePayload(ready.publicKeyPem,{login,investorPassword:password,platform:"mt5",brokerServer:server});
  if(passwordEl)passwordEl.value="";
  notice("Registrando la cuenta MT5 en Supabase…","info");
  const saved=await invoke({action:"connect",platform:"mt5",brokerServer:server,login,encryptedPayload});
  if(saved?.ok!==true||!saved.accountId)throw Error("El servidor no confirmó el registro MT5.");
  addingAccount=false;cpTarget=saved.accountId;cpRequest=false;
  // Server confirmed persistence. Display this linked account immediately, even
  // if the subsequent statistics read is unavailable or delayed.
  const linked={
   id:saved.accountId,platform:"mt5",broker_server:server,login_masked:"••••"+login.slice(-4),
   status:saved.queued?"waiting":"registered",is_primary:currentAccounts.length===0,last_sync_at:null,last_error:null
  };
  renderAccounts([...currentAccounts.filter(a=>a.id!==saved.accountId),linked]);
  void loadAccountManager();
  notice(saved.queued?"Cuenta guardada. No tienes que esperar aquí: OLFX Connect importará el historial y sumará los resultados a tu perfil cuando lo verifique.":"Cuenta registrada. Pulsa «Actualizar estadísticas» para verificar e importar.","success");
  window.olonMtRecords?.invalidate?.();
  try{
   const result=await readStatus();
   if(Array.isArray(result?.accounts)&&result.accounts.some(a=>a.id===saved.accountId))
    renderAccounts(result.accounts);
   else notice("La cuenta quedó guardada. No se pudo confirmar su información actualizada todavía.","info");
  }catch(e){
   notice("Tu cuenta está guardada. No se pudieron leer las estadísticas: "+e.message,"info");
  }
  // No redibujar toda la aplicación al conectar; la sección permanece abierta.
 }catch(e){
  cpError=true;notice("No se pudo registrar la cuenta: "+(e?.message||"Error desconocido")+". Revisa el mensaje y vuelve a intentarlo.","error");
  if(/ya est[áa] registrada|MT5_ACCOUNT_EXISTS/i.test(e?.message||""))showDuplicateAccountManager();
 }finally{
  if(passwordEl)passwordEl.value="";
  busy=false;cpRequest=false;renderConnectMonitor();
  if(btn){btn.textContent="Guardar cuenta →";btn.disabled=false;btn.removeAttribute("aria-busy");}
 }
}
async function requestStudentRefresh(){
 if(busy)return;
 const button=$("metaapiRefreshAccounts");
 busy=true;if(button){button.disabled=true;button.textContent="Solicitando actualización…";}
 try{
  const result=await invoke({action:"refresh-my-accounts"});
  lastStatus=0;
  const state=await readStatus();
  renderAccounts(state.accounts||[]);
  const queued=Number(result.queued||0),waiting=Number(result.alreadyWaiting||0);
  notice(queued?("Actualización solicitada para "+queued+" cuenta(s). La VPS procesará solamente estas solicitudes."):waiting?"Ya hay una actualización pendiente en la VPS.":"No hay cuentas nuevas para actualizar.","success");
 }catch(e){notice("No se pudo solicitar la actualización: "+e.message,"error");}
 finally{busy=false;if(button){button.disabled=false;button.textContent="Actualizar estadísticas";}}
}
async function retrySync(accountId,button){
 if(busy)return;
 cpTarget=accountId;cpError=false;renderConnectMonitor();
 busy=true;button.disabled=true;
 try{
  const result=await invoke({action:"retry-sync",accountId,force:true});
  const response=await readStatus();renderAccounts(response.accounts||[]);
  await readiness();
  notice(agentOnline===false?"Solicitud pendiente: OLFX CONNECT no tiene comunicación reciente. No cambies tus credenciales.":result.alreadyWaiting?"La sincronización ya está pendiente.":"Cuenta conservada: la VPS volverá a intentar la sincronización.","info");
 }catch(e){notice(e.message,"error");}
 finally{busy=false;if(button.isConnected)button.disabled=false;}
}
function showAccessUpdate(account,card){
 const old=card.querySelector(".olfxAccessUpdate");if(old){old.remove();return;}
 const form=document.createElement("form");form.className="olfxAccessUpdate metaapi-panel";form.autocomplete="off";
 const title=txt("strong","Actualizar credenciales de "+account.login_masked);
 const desc=txt("p","Usa esta opción solo si cambiaste la contraseña de inversor o MT5 rechazó el acceso. No soluciona una desconexión de la VPS. No se borrará el historial.","metaapi-muted");
 const login=document.createElement("input");login.type="text";login.inputMode="numeric";login.maxLength=20;login.required=true;login.placeholder="Número completo de cuenta MT5";
 const pass=document.createElement("input");pass.type="password";pass.maxLength=256;pass.required=true;pass.placeholder="Contraseña de inversor (solo lectura)";pass.autocomplete="new-password";
 const label=document.createElement("label"),check=document.createElement("input");check.type="checkbox";check.required=true;label.append(check,document.createTextNode(" Confirmo que es la contraseña de inversor, no la contraseña principal."));
 const send=txt("button","Guardar y reintentar","btn metaapi-primary");send.type="submit";
 const cancel=txt("button","Cancelar","btn secondary");cancel.type="button";cancel.addEventListener("click",()=>form.remove());
 form.append(title,desc,login,pass,label,send,cancel);
 form.addEventListener("submit",async event=>{
  event.preventDefault();if(busy||!check.checked)return;
  const number=clean(login.value),secret=pass.value;
  if(!/^[0-9]{4,20}$/.test(number)||!account.login_masked.endsWith(number.slice(-4)))return notice("El número no coincide con la cuenta registrada.","error");
  busy=true;send.disabled=true;
  try{
   const ready=await invoke({action:"agent-ready"});if(!ready.publicKeyPem)throw Error("Agente OLFX no disponible.");
   const encryptedPayload=await securePayload(ready.publicKeyPem,{login:number,investorPassword:secret,platform:"mt5",brokerServer:account.broker_server});
   const saved=await invoke({action:"update-credentials",accountId:account.id,brokerServer:account.broker_server,login:number,encryptedPayload});
   const result=await readStatus();renderAccounts(result.accounts||[]);
   notice(saved.queued?"Credenciales guardadas. La primera sincronización se solicitó automáticamente.":"Credenciales guardadas de forma segura. Cuenta conservada; pulsa «Actualizar estadísticas» cuando quieras sincronizar.","success");
  }catch(e){notice(e.message,"error");}finally{pass.value="";busy=false;send.disabled=false;}
 });
 card.append(form);login.focus();
}
async function unlink(accountId,button,masked){
 if(busy||!accountId||!confirm("¿Desvincular la cuenta MT5"+(masked?" "+masked:"")+"? Podrás conectarla nuevamente. Su historial sincronizado se conservará."))return;
 busy=true;if(button){button.disabled=true;button.textContent="Desvinculando…";}
 const owner=typeof currentUser!=="undefined"?currentUser?.id:null;
 const state=$("olfxQuickUnlinkState");
 if(state)state.textContent="Desvinculando cuenta…";
 try{
  const removed=await invoke({action:"disconnect",accountId});
  if(removed?.ok!==true)throw Error("El servidor no confirmó la desvinculación.");
  if(typeof currentUser==="undefined"||currentUser?.id!==owner)return;
  // Disconnect succeeded; refresh failures must not turn it into a false error.
  sharedStatus=null;lastStatus=0;addingAccount=false;
  renderAccounts(currentAccounts.filter(a=>a.id!==accountId));
  window.olonMtRecords?.invalidate?.();
  if($("olfxDuplicateManage"))$("olfxDuplicateManage").hidden=true;
  try{const result=await readStatus();if(Array.isArray(result?.accounts))renderAccounts(result.accounts);}catch{}
  try{await window.render?.();}catch{}
  await loadAccountManager();
  void loadVault();
  const message="Cuenta desvinculada. Su historial se conserva y las demás conexiones siguen intactas.";
  notice(message,"success");
  if(state)state.textContent=message+" "+state.textContent;
 }catch(e){notice(e.message,"error");if(state)state.textContent=e.message;}
 finally{busy=false;if(button?.isConnected){button.disabled=false;button.textContent="Desvincular cuenta";}}
}

let vaultPreviewRequest=0, vaultPreviewItems=[];
async function showVaultPreview(item,page=0){
 const client=typeof supabaseClient!=="undefined"?supabaseClient:null,host=$("mtVaultSection");
 if(!client||!host)return;
 const seq=++vaultPreviewRequest;
 let panel=$("mtVaultPreview");
 if(!panel){panel=document.createElement("section");panel.id="mtVaultPreview";panel.className="metaapi-panel";host.append(panel);}
 panel.replaceChildren();panel.hidden=false;
 const h=document.createElement("h4");h.textContent="Historial archivado · "+item.platform.toUpperCase()+" · "+item.login_masked;
 const status=document.createElement("p");status.className="metaapi-muted";status.textContent="Cargando historial (no afecta Resumen)…";
 const close=document.createElement("button");close.type="button";close.className="btn secondary";close.textContent="Cerrar";
 close.addEventListener("click",()=>{vaultPreviewRequest++;panel.replaceChildren();panel.hidden=true;});
 panel.append(h,status,close);
 try{
  const size=50;
  const {data,count,error}=await client.from("olon_mt_deals")
    .select("occurred_at,symbol,deal_type,profit,commission,swap,fee",{count:"exact"})
    .eq("vault_account_id",item.id).order("occurred_at",{ascending:false}).range(page*size,(page+1)*size-1);
  if(seq!==vaultPreviewRequest)return;
  if(error)throw error;
  const total=count??(data||[]).length;
  status.textContent="Archivo de solo lectura · "+total+" movimientos · página "+(page+1);
  const list=document.createElement("div");list.style.overflowX="auto";
  const table=document.createElement("table");table.style.width="100%";
  const head=document.createElement("tr");
  for(const name of ["Fecha PR","Símbolo","Tipo","Importe neto"]){const th=document.createElement("th");th.textContent=name;th.style.textAlign="left";th.style.padding="8px";head.append(th);}
  table.append(head);
  const money=new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"});
  for(const d of data||[]){
   const tr=document.createElement("tr");
   const net=Number(d.profit||0)+Number(d.commission||0)+Number(d.swap||0)+Number(d.fee||0);
   const date=new Date(d.occurred_at).toLocaleString("es-PR",{timeZone:"America/Puerto_Rico"});
   for(const value of [date,String(d.symbol||"—"),String(d.deal_type||"—").replace("DEAL_TYPE_",""),money.format(net)]){
    const td=document.createElement("td");td.textContent=value;td.style.padding="8px";tr.append(td);
   }table.append(tr);
  }
  list.append(table);panel.append(list);
  const nav=document.createElement("div");nav.className="metaapi-actions";
  const add=(label,num)=>{const btn=document.createElement("button");btn.type="button";btn.className="btn secondary";btn.textContent=label;btn.addEventListener("click",()=>void showVaultPreview(item,num));nav.append(btn);};
  if(page>0)add("Anterior",page-1);
  if((page+1)*size<total)add("Siguiente",page+1);
  panel.append(nav);
 }catch{if(seq===vaultPreviewRequest)status.textContent="No se pudo consultar el historial guardado.";}
}
window.olonOwnVaultOpen=id=>{const item=vaultPreviewItems.find(x=>x.id===id);if(item)void showVaultPreview(item,0);};

async function loadVault(){
 const target=$("mtVaultList"),message=$("mtVaultMessage"),client=typeof supabaseClient!=="undefined"?supabaseClient:null;
 if(!target||!message||!client)return;
 vaultPreviewRequest++;vaultPreviewItems=[];const old=$("mtVaultPreview");if(old){old.hidden=true;old.replaceChildren();}
 target.replaceChildren();
 try{
  const {data:{user}}=await client.auth.getUser();if(!user)return;
  const {data,error}=await client.from("olon_mt_vault_accounts")
   .select("id,platform,broker_server,login_masked,last_connected_at,active_provider_account_id")
   .eq("student_id",user.id).order("last_connected_at",{ascending:false}).limit(30);
  if(error)throw error;
  vaultPreviewItems=data||[];
  message.textContent=(data||[]).length+" cuenta(s) con historial guardado. Estas operaciones no se incluyen en Resumen sin conexión activa.";
  for(const item of data||[]){
   const card=document.createElement("article");card.className="metaapi-vault-card";
   const title=document.createElement("strong");
   title.textContent=item.platform.toUpperCase()+" · "+item.broker_server+" · "+item.login_masked;
   const button=document.createElement("button");button.type="button";button.className="btn secondary";
   button.textContent="Ver historial guardado";button.addEventListener("click",()=>void showVaultPreview(item,0));
   card.append(title,button);target.append(card);
  }
 }catch{message.textContent="No se pudo consultar el historial de cuentas.";}
}
function configureMt5ServerOptions(){
 const broker=$("metaapiBroker"),selector=$("metaapiServer"),wrap=$("metaapiServerSelectWrap");
 const manualWrap=$("metaapiServerManualWrap"),manual=$("metaapiServerCustom");
 const hint=$("metaapiServerHint"),other=$("metaapiOtherBrokerWrap");
 if(!broker||!selector||!wrap||!manual||!manualWrap)return;
 const axi=broker.value==="AXICORP"||broker.value==="AXI";
 if(other)other.hidden=broker.value!=="OTHER";
 wrap.hidden=!axi;selector.disabled=!axi;selector.required=axi&&!$("cpSearch");
 manualWrap.hidden=axi&&selector.value!=="__manual__";
 manual.required=!manualWrap.hidden;
 if(hint)hint.textContent=axi
  ?(selector.value==="__manual__"?"Escribe el servidor exacto de tu cuenta MT5.":"Escoge el servidor que aparece en tu MT5; si falta, selecciona Otro servidor.")
  :"Escribe el servidor exacto que te asignó tu bróker.";
}
function selectPlatform(platform){
 // MT4 is not released: reject attempts from scripts, obsolete clicks or stale UI.
 if(platform!=="mt5")return;
 $("metaapiPlatform").value="mt5";
 document.querySelectorAll("[data-metaapi-platform]").forEach(btn=>{
  const selected=btn.dataset.metaapiPlatform===platform;
  btn.classList.toggle("selected",selected);btn.setAttribute("aria-pressed",String(selected));
 });
 const hint=$("metaapiServerHint");
 if(hint)hint.textContent=platform==="mt5"?"Escribe manualmente el servidor exacto que muestra tu cuenta MT5.":"Las cuentas MT4 todavía no se admiten en OLFX CONNECT V1.";
 if($("metaapiConnect"))$("metaapiConnect").disabled=platform!=="mt5";
}
async function adminStatus(){
 const el=$("olonOwnAdminStatus");if(!el)return;
 try{
  if(!window.olfxVirginiaMt5?.readAdminStatus)throw Error("Lectura Virginia no disponible. Actualiza el portal.");
  const data=await window.olfxVirginiaMt5.readAdminStatus(),region="Virginia · lectura administrativa";
  const agent=data.agents?.find(x=>x.status==="paired");
  const accounts=data.accounts||[];
  const active=accounts.filter(x=>x.status==="active").length;
  const waiting=accounts.filter(x=>x.status==="waiting").length;
  const errors=accounts.filter(x=>x.status==="error").length;
  const counters=$("olonOwnAdminCounters");
  if(counters)counters.textContent="Cuentas sincronizadas: "+active+" · pendientes: "+waiting+" · con error: "+errors;
  el.textContent=agent?("Equipo emparejado · "+region+" · última comunicación: "+(agent.last_seen_at?new Date(agent.last_seen_at).toLocaleString("es-PR"):"sin comunicación todavía")):"Equipo sin emparejar. Puedes realizar la prueba local sin VPS.";
 }catch(e){el.textContent=e.message;}
}
async function adminRotateToken(){
 const out=$("olonOwnAdminToken"),btn=$("olonOwnAdminRotate"),pem=clean($("olonOwnAdminKey")?.value);
 const hint=$("olonOwnAdminPairHint");
 if(!out||!btn||!hint)return;
 if(!pem.includes("-----BEGIN PUBLIC KEY-----")||!pem.includes("-----END PUBLIC KEY-----")){
  hint.textContent="Para recuperar acceso pega la clave PUBLICA de tu equipo ya emparejado.";
  return;
 }
 if(!confirm("Renovar el token anterior? El token viejo dejara de funcionar; las cuentas y claves locales se conservaran."))return;
 btn.disabled=true;
 try{
  const result=await invoke({action:"admin-rotate-token",publicKeyPem:pem});
  if(!result.agentToken)throw Error("El servidor no devolvio token.");
  out.hidden=false;out.value=result.agentToken;
  $("olonOwnAdminKey").value="";
  hint.textContent="Token renovado. Copialo AHORA a la computadora Windows. Solo aparece una vez.";
  await adminStatus();
 }catch(e){hint.textContent=e.message;}finally{btn.disabled=false;}
}
async function adminPair(){
 const out=$("olonOwnAdminToken"),btn=$("olonOwnAdminPair"),pem=clean($("olonOwnAdminKey")?.value);
 if(!out||!btn)return;
 btn.disabled=true;
 try{
  const result=await invoke({action:"admin-pair",publicKeyPem:pem});
  out.hidden=false;out.value=result.agentToken;
  $("olonOwnAdminKey").value="";
  $("olonOwnAdminPairHint").textContent="Copia el token ahora: por seguridad solo se muestra una vez. Pégalo en la configuración del programa Windows.";
  await adminStatus();
 }catch(e){$("olonOwnAdminPairHint").textContent=e.message;}finally{btn.disabled=false;}
}
function init(){
 const form=$("metaapiConnectForm");if(!form||form.dataset.olfxNativeInit)return;
 form.dataset.olfxNativeInit="1";
 const broker=$("metaapiBroker"),selector=$("metaapiServer");
 broker?.addEventListener("change",()=>{
  if(selector)selector.value="";
  if($("metaapiServerCustom"))$("metaapiServerCustom").value="";
  configureMt5ServerOptions();
 });
 selector?.addEventListener("change",()=>configureMt5ServerOptions());
 configureMt5ServerOptions();
  form.addEventListener("submit",e=>{e.preventDefault();void connect();});
 document.querySelectorAll("[data-metaapi-platform]").forEach(btn=>{if(btn.dataset.metaapiPlatform==="mt4"){btn.disabled=true;btn.setAttribute("aria-disabled","true");return;}btn.addEventListener("click",()=>selectPlatform(btn.dataset.metaapiPlatform));});
 $("metaapiPlatform")?.addEventListener("change",()=>selectPlatform("mt5"));
 $("metaapiRefresh")?.addEventListener("click",()=>void status(true));
 $("metaapiDisconnect")?.addEventListener("click",()=>void unlink(currentAccount?.id));
 $("metaapiAddAccount")?.addEventListener("click",()=>{addingAccount=!addingAccount;cpTarget=null;cpError=false;renderAccounts(currentAccounts);});
 $("metaapiRefreshAccounts")?.addEventListener("click",()=>void requestStudentRefresh());
 $("metaapiRetryConnection")?.addEventListener("click",()=>void readiness());
 $("metaapiCancelPending")?.addEventListener("click",()=>{addingAccount=false;cpTarget=null;cpError=false;renderAccounts(currentAccounts);});
 $("mtVaultRefresh")?.addEventListener("click",()=>void loadVault());
 $("metaapiTogglePassword")?.addEventListener("click",()=>{
  const field=$("metaapiInvestorPassword");field.type=field.type==="password"?"text":"password";
  $("metaapiTogglePassword").textContent=field.type==="password"?"Mostrar":"Ocultar";
 });
 $("olonOwnAdminPair")?.addEventListener("click",()=>void adminPair());
 $("olonOwnAdminRotate")?.addEventListener("click",()=>void adminRotateToken());
 $("olonOwnAdminRefresh")?.addEventListener("click",()=>void adminStatus());
 const page=$(PAGE),adminPage=$("olonOwnAdminPage");
 const onPageVisibility=()=>{
  const visible=!page?.classList.contains("hidden");
  if(visible===pageWasVisible)return; // Ignore visual class changes while scrolling.
  pageWasVisible=visible;
  schedulePendingStatus();
  if(visible){void status(true);void loadVault();void readiness();void loadAccountManager();}
  else {manageRequest++;$("olfxQuickUnlinkList")?.replaceChildren();if($("olfxQuickUnlinkState"))$("olfxQuickUnlinkState").textContent="Consulta tus conexiones registradas."; }
 };
 if(page)new MutationObserver(onPageVisibility).observe(page,{attributes:true,attributeFilter:["class"]});
 if(adminPage){
  let adminWasVisible=!adminPage.classList.contains("hidden");
  new MutationObserver(()=>{
   const visible=!adminPage.classList.contains("hidden");
   if(visible===adminWasVisible)return;
   adminWasVisible=visible;
   if(visible)void adminStatus();
  }).observe(adminPage,{attributes:true,attributeFilter:["class"]});
 }
 document.addEventListener("visibilitychange",schedulePendingStatus);
 // MT5 account cards are stable while scrolling. No background 12-second rerender.
 window.addEventListener("pagehide",()=>{if(pendingStatusTimer)clearTimeout(pendingStatusTimer);pendingStatusTimer=null;if($("metaapiInvestorPassword"))$("metaapiInvestorPassword").value="";});
 selectPlatform("mt5");
 setupConnectSearch();renderConnectMonitor();ensureAccountManager();
 onPageVisibility();
}
// Open the genuine onboarding form from the student summary without loading cached account data.
window.olonOpenMt5Registration=()=>{
 const page=$(PAGE),form=$("metaapiConnectForm");
 if(!page||page.classList.contains("hidden")||!form||busy)return false;
 addingAccount=true;cpTarget=null;cpError=false;
 form.hidden=false;
 const steps=qs("#metaapiAccountsPage .metaapi-steps");if(steps)steps.hidden=false;
 const add=$("metaapiAddAccount");if(add&&!add.hidden)add.textContent="Cancelar nueva conexión";
 renderConnectMonitor();
 if(typeof form.scrollIntoView==="function")form.scrollIntoView({block:"start",behavior:"smooth"});
 return true;
};
// Read-only, authenticated status for the lightweight Portal Resumen. Never exposes investor passwords.
window.olonOwnAccountStatus=readStatus;
window.olonRequestPortalEntrySync=()=>invoke({action:"portal-entry-sync"});
window.olonRequestMt5Sync=accountId=>invoke({action:"retry-sync",accountId,force:true});
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
})();
