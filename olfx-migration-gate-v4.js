/* OLFX mandatory email pilot transition. Browser hints are not authentication. */
(()=>{
"use strict";
const pilotEmails=new Set(["erickinventus@gmail.com","nolotraderfx@gmail.com"]);
const pendingKey="olfx_va_gate_pending_v4", release="olfx-va-20261213-gate-4", url="./olfx-migration-config.json?v=gate-4";
const norm=v=>String(v||"").trim().toLowerCase();
let flight=null, configFlight=null, lastRead=0, cached=null;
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
function redirect(){location.replace("./olfx-virginia-email-access.html");}
async function beforePortal(p,u){
 if(!p?.id||!u?.id||u.id!==p.id||!pilotEmails.has(norm(u.email))||!["active","approved"].includes(norm(p.status))||completed(p))return false;
 if(flight)return flight;
 flight=(async()=>{
  const c=await configuration(),email=norm(u.email),db=api();
  if(!enabled(c,email)||!db||db.supabaseUrl!=="https://xanhhfashgkyrvphprts.supabase.co")return false;
  const verified=await db.auth.getUser();
  if(verified.error||verified.data?.user?.id!==p.id||norm(verified.data.user.email)!==email)return false;
  try{sessionStorage.setItem(pendingKey,JSON.stringify({release,email,id:p.id}));}catch{return false;}
  try{
   const {error}=await db.auth.signOut({scope:"local"});if(error)throw error;
   try{sessionStorage.removeItem("olon_verified_session");localStorage.removeItem("olon_current_user");}catch{}
   redirect();return true;
  }catch{try{sessionStorage.removeItem(pendingKey);}catch{}return false;}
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
 if(document.hidden||flight)return;
 const p=owner(),db=api();if(!p?.id||!pilotEmails.has(norm(p.email))||completed(p)||!db)return;
 if(!enabled(await configuration(),norm(p.email)))return;
 const r=await db.auth.getUser();if(!r.error&&r.data?.user?.id===p.id)await beforePortal(p,r.data.user);
}
window.olfxMigrationGate={beforePortal,startup};
function init(){void startup().then(redirected=>{if(!redirected)void check();});setInterval(()=>void check().catch(()=>{}),10000);}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
})();
