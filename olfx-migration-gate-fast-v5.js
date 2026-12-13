/* OLFX mandatory email pilot transition. Browser hints are not authentication. */
(()=>{
"use strict";
const pilotEmails=new Set(["erickinventus@gmail.com","nolotraderfx@gmail.com"]);
const pendingKey="olfx_va_gate_pending_v4", release="olfx-va-20261213-gate-4", url="./olfx-migration-config.json?v=gate-4";
const norm=v=>String(v||"").trim().toLowerCase();
let flight=null, configFlight=null, lastRead=0, cached=null, checking=false, redirected=false;
const owner=()=>typeof currentUser!=="undefined"?currentUser:null;
const api=()=>typeof supabaseClient!=="undefined"?supabaseClient:null;
function completed(p){try{return localStorage.getItem("olfx_va_gate_done_"+release+"_"+p.id)==="1";}catch{return false;}}
async function configuration(){
 if(cached&&Date.now()-lastRead<30000)return cached;
 if(configFlight)return configFlight;
 configFlight=(async()=>{const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),5000);try{const r=await fetch(url,{cache:"no-store",signal:controller.signal});if(!r.ok)return null;cached=await r.json();lastRead=Date.now();return cached;}catch{return null;}finally{clearTimeout(timer);configFlight=null;}})();
 return configFlight;
}
function enabled(c,email){return c?.release===release&&c.phase==="pilot"&&c.scope==="pilot"&&c.requiredPilot===true&&c.target==="Virginia"&&c.pilotEmails?.includes(email)&&pilotEmails.has(email);}
function redirect(){if(redirected)return;redirected=true;location.replace("./olfx-virginia-email-access.html?v=fast-5");}
async function beforePortal(p,u){
 if(!p?.id||!u?.id||u.id!==p.id||!pilotEmails.has(norm(u.email))||!["active","approved"].includes(norm(p.status))||completed(p))return false;
 if(flight)return flight;
 flight=(async()=>{
  const c=await configuration(),email=norm(u.email),db=api();
  if(!enabled(c,email)||!db||db.supabaseUrl!=="https://xanhhfashgkyrvphprts.supabase.co")return false;
  // The login and restore hooks already supplied a server-verified user.
  // Recheck the local session identity before signing out; no duplicate network auth request.
  const snapshot=await db.auth.getSession();
  if(snapshot.error||snapshot.data?.session?.user?.id!==p.id||norm(snapshot.data.session.user.email)!==email)return false;
  try{sessionStorage.setItem(pendingKey,JSON.stringify({release,email,id:p.id}));}catch{return false;}
  const notice=document.createElement("div");notice.id="olfxMigrationOpening";notice.setAttribute("role","status");notice.style.cssText="position:fixed;inset:0;z-index:2147483647;background:#080d15;color:#edf4ff;display:grid;place-content:center;text-align:center;padding:24px;font:16px system-ui";notice.textContent="OLFX · Preparando tu acceso a Virginia…";document.body.append(notice);
  try{
   const {error}=await db.auth.signOut({scope:"local"});if(error)throw error;
   try{sessionStorage.removeItem("olon_verified_session");localStorage.removeItem("olon_current_user");}catch{}
   redirect();return true;
  }catch{notice.remove();try{sessionStorage.removeItem(pendingKey);}catch{}return false;}
 })().catch(()=>false).finally(()=>{flight=null;});
 return flight;
}
async function startup(){
 let pending;try{pending=JSON.parse(sessionStorage.getItem(pendingKey)||"null");}catch{}
 if(pending?.release===release&&pilotEmails.has(norm(pending.email))){
  const c=await configuration();if(enabled(c,norm(pending.email))){redirect();return true;}
  if(c)try{sessionStorage.removeItem(pendingKey);}catch{}
 }
 return false;
}
async function check(){
 if(document.hidden||flight||checking||redirected)return;
 const p=owner(),db=api();if(!p?.id||!pilotEmails.has(norm(p.email))||completed(p)||!db)return;
 checking=true;
 try{if(!enabled(await configuration(),norm(p.email)))return;
 const r=await db.auth.getUser();if(!r.error&&r.data?.user?.id===p.id&&owner()?.id===p.id)await beforePortal(p,r.data.user);
 }finally{checking=false;}
}
window.olfxMigrationGate={beforePortal,startup};
function init(){
 void configuration();
 void startup().then(redirected=>{if(!redirected)void check().catch(()=>{});});
 const portal=document.getElementById("portal");
 if(portal)new MutationObserver(()=>{if(!portal.classList.contains("hidden"))void check().catch(()=>{});}).observe(portal,{attributes:true,attributeFilter:["class"]});
 document.addEventListener("visibilitychange",()=>{if(!document.hidden)void check().catch(()=>{});});
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
})();
