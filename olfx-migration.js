/* OLFX Migration Center: staged notification, fail-closed cutover.
 * A rollout configuration is not authorization or evidence of backend readiness.
 * Never revoke other devices or change accounts/credentials here.
 */
(()=>{
"use strict";
const origin="https://xanhhfashgkyrvphprts.supabase.co", target="https://ucmfiqvppsemplfarqme.supabase.co", publicKey="sb_publishable_gZC8qPFG7IT99xU_kGRGlw_oO2410vE";
const configuration="./olfx-migration-config.json";
let busy=false,modal=null,activeRelease="",activeOwner="",countdown=null,lastRead=0,lastOwner="",cfg=null;
const owner=()=>typeof currentUser!=="undefined"?currentUser:null;
const api=()=>typeof supabaseClient!=="undefined"?supabaseClient:null;
const normalized=v=>String(v||"").trim().toLowerCase();
function eligible(c,p){
 if(!c||!p?.id||!["active","approved"].includes(normalized(p.status)))return false;
 if(c.scope==="pilot")return Array.isArray(c.pilotEmails)&&c.pilotEmails.includes(normalized(p.email));
 if(c.scope==="students")return normalized(p.role)==="student";
 return c.scope==="all"&&["admin","student"].includes(normalized(p.role));
}
function cutoverAllowed(c,p,base,health){
 return eligible(c,p)&&c.phase==="cutover"&&c.primaryReady===true&&c.target==="Virginia"&&base===origin&&health?.cutover_ready===true&&health?.production_queue_enabled===true&&health?.region==="us-east-1";
}
function marker(c,p){return "olfx_migration_notice_"+c.release+"_"+p.id;}
function seen(c,p){try{return localStorage.getItem(marker(c,p))==="1";}catch{return false;}}
function mark(c,p){try{localStorage.setItem(marker(c,p),"1");}catch{}}
async function json(url,opts={}){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),5000);
 try{
  const r=await fetch(url,{...opts,cache:"no-store",signal:controller.signal});
  if(!r.ok)throw Error("HTTP "+r.status);
  return await r.json();
 }finally{clearTimeout(timer);}
}
async function readConfig(){
 const c=await json(configuration);
 if(typeof c?.release!=="string"||!/^[a-zA-Z0-9_-]{1,80}$/.test(c.release)||c.target!=="Virginia"||!["off","pilot","cutover"].includes(c.phase)||!["pilot","students","all"].includes(c.scope))return null;
 return c;
}
async function readyHealth(){
 return json(target+"/functions/v1/olon-own-connect",{method:"POST",headers:{"apikey":publicKey,"content-type":"application/json"},body:JSON.stringify({action:"region-health"})});
}
function style(){
 if(document.getElementById("olfxMigrationStyles"))return;
 const s=document.createElement("style");s.id="olfxMigrationStyles";
 s.textContent="#olfxMigrationDialog{box-sizing:border-box;width:min(500px,calc(100% - 32px));max-height:calc(100% - 36px);overflow:auto;background:#080d15;color:#edf4ff;border:1px solid #28415e;border-radius:22px;padding:26px;font:14px/1.6 system-ui,sans-serif;box-shadow:0 20px 90px #0009;text-align:left}#olfxMigrationDialog::backdrop{background:#03070ddd}#olfxMigrationDialog h2{font-size:24px;color:#fff;margin:12px 0 6px;line-height:1.25}#olfxMigrationDialog p{color:#aebfd3;margin:9px 0}#olfxMigrationDialog .om-head{display:flex;align-items:center;gap:12px;color:#9cacc3;letter-spacing:1px;font-size:11px}#olfxMigrationDialog img{width:48px;height:48px;object-fit:contain}#olfxMigrationDialog .om-route{margin:20px 0;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:14px;border-radius:12px;background:#111d2b;color:#98a9be}#olfxMigrationDialog .om-route b{color:#7ce4b1}#olfxMigrationDialog .om-info{padding:13px;border:1px solid #28415e;border-radius:12px;margin:16px 0;color:#c5d9ef}#olfxMigrationDialog .om-buttons{display:grid;gap:9px;margin-top:18px}#olfxMigrationDialog button,#olfxMigrationDialog a{font:inherit;border-radius:10px;padding:12px;text-align:center;text-decoration:none;cursor:pointer;border:1px solid #34577e;color:#ecf6ff;background:#163e70}#olfxMigrationDialog button.om-secondary{background:transparent;border-color:#26374d;color:#b6c5d8}#olfxMigrationDialog button:disabled{opacity:.55;cursor:wait}#olfxMigrationDialog .om-foot{font-size:11px;color:#879aaf;text-align:center;margin-top:15px}";
 document.head.append(s);
}
function close(){
 clearInterval(countdown);countdown=null;
 if(modal){try{modal.close();}catch{}modal.remove();modal=null;}
 activeRelease="";activeOwner="";
}
function el(tag,text,cls){
 const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;
}
function show(c,p,forced){
 if(owner()?.id!==p.id||modal||!document.getElementById("portal")||document.getElementById("portal").classList.contains("hidden")||document.querySelector("dialog[open]"))return;
 style();const d=el("dialog");d.id="olfxMigrationDialog";d.setAttribute("aria-labelledby","olfxMigrationTitle");
 const head=el("div","","om-head"),logo=el("img");logo.src="./assets/icon-192.png";logo.alt="OLON";head.append(logo,el("span","OLON SOCIETY ACADEMY · OLFX"));d.append(head);
 const title=el("h2",forced?"Traslado de infraestructura":"Prueba de traslado a Virginia");title.id="olfxMigrationTitle";d.append(title);
 d.append(el("p",forced?"El nuevo servidor está habilitado. Por seguridad, se cerrará esta sesión y deberás iniciar sesión nuevamente.":"Estamos verificando el nuevo servidor de Virginia con cuentas piloto. Tu sesión habitual sigue funcionando en el servidor actual."));
 const route=el("div","","om-route");route.append(el("span","Oregón"),el("span","→"),el("b","Virginia · US-EAST-1"));d.append(route);
 d.append(el("div",forced?"Usa tu mismo correo y contraseña. No necesitas registrarte ni volver a vincular tus cuentas.":"Tu cuenta y tus datos no se modifican durante esta prueba. No necesitas cambiar tu contraseña.","om-info"));
 const status=el("p",forced?"Cierre de sesión en 15 segundos.":"El acceso nativo se puede comprobar de forma independiente.");status.setAttribute("role","status");d.append(status);
 const buttons=el("div","","om-buttons");d.append(buttons);
 const main=el("button",forced?"Continuar ahora":"Verificar acceso en Virginia");main.type="button";buttons.append(main);
 if(!forced){
  const later=el("button","Continuar en el portal actual","om-secondary");later.type="button";buttons.append(later);
  later.addEventListener("click",()=>{mark(c,p);close();});
  main.addEventListener("click",()=>{mark(c,p);close();location.assign("./olfx-virginia-pilot.html");});
 }else{
  let remaining=15,working=false;
  const complete=async()=>{
   if(working)return;working=true;clearInterval(countdown);countdown=null;main.disabled=true;status.textContent="Confirmando el destino antes de cerrar la sesión…";
   try{
    const latest=await readConfig(),health=await readyHealth(),now=owner(),client=api();
    if(latest?.release!==c.release||now?.id!==p.id||!cutoverAllowed(latest,now,client?.supabaseUrl,health))throw Error("El destino todavía no está confirmado. Se conserva tu sesión.");
    const verified=await client.auth.getUser();
    if(verified.error||verified.data?.user?.id!==p.id)throw Error("La sesión cambió. Se conserva el acceso actual.");
    const {error}=await client.auth.signOut({scope:"local"});if(error)throw error;
    try{sessionStorage.removeItem("olon_verified_session");localStorage.removeItem("olon_current_user");}catch{}
    const next=new URL("./",location.href);next.searchParams.set("olfx_migration",c.release);location.replace(next.href);
   }catch{status.textContent="No se confirmó el traslado. Tu sesión actual se conserva si no se cerró correctamente. Puedes continuar en el portal.";main.disabled=false;main.textContent="Volver a intentar";working=false;const cancel=el("button","Continuar en el portal","om-secondary");cancel.type="button";cancel.addEventListener("click",close,{once:true});buttons.append(cancel);}
  };
  main.addEventListener("click",()=>void complete());
  countdown=setInterval(()=>{remaining--;if(remaining<=0)void complete();else status.textContent="Cierre de sesión en "+remaining+" segundos.";},1000);
 }
 d.append(el("div","OLFX INFRASTRUCTURE · "+c.release,"om-foot"));
 d.addEventListener("cancel",e=>{e.preventDefault();if(!forced){mark(c,p);close();}});
 document.body.append(d);modal=d;activeRelease=c.release;activeOwner=p.id;
 try{d.showModal();}catch{close();}
}
async function check(){
 if(busy||document.hidden)return;const p=owner(),client=api();
 if(!p||!client){if(modal)close();lastOwner="";return;}
 if(modal&&activeOwner!==p.id)close();
 const portal=document.getElementById("portal");if(!portal||portal.classList.contains("hidden"))return;
 const now=Date.now();
 if(p.id===lastOwner&&now-lastRead<60000){if(cfg?.phase==="pilot"&&eligible(cfg,p)&&!seen(cfg,p)&&!modal)show(cfg,p,false);return;}
 lastOwner=p.id;lastRead=now;busy=true;
 try{
  cfg=await readConfig();if(!cfg||!eligible(cfg,p)||cfg.phase==="off")return;
  if(cfg.phase==="pilot"){if(!seen(cfg,p))show(cfg,p,false);return;}
  if(cfg.phase==="cutover"&&cfg.primaryReady===true&&client.supabaseUrl===origin&&new URL(location.href).searchParams.get("olfx_migration")!==cfg.release){
   const health=await readyHealth();if(owner()?.id===p.id&&cutoverAllowed(cfg,p,client.supabaseUrl,health))show(cfg,p,true);
  }
 }catch{/* Network or unavailable config must never close a session. */}
 finally{busy=false;}
}
function init(){void check();setInterval(()=>void check(),5000);document.addEventListener("visibilitychange",()=>{if(!document.hidden)void check();});}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
})();
