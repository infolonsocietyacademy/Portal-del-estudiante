(()=>{"use strict";
const release="olfx-va-20261213-gate-4",pendingKey="olfx_va_gate_pending_v4",target="https://ucmfiqvppsemplfarqme.supabase.co",publicKey="sb_publishable_gZC8qPFG7IT99xU_kGRGlw_oO2410vE";
const $=id=>document.getElementById(id),norm=v=>String(v||"").trim().toLowerCase();
let pending=null,db=null,working=false,finished=false,sent=false,cooldown=0,permitted=false,cfgCheckedAt=0,cfgValue=null;
const allowed=new Set(["erickinventus@gmail.com","nolotraderfx@gmail.com"]);
function status(t,ok=false){$("status").textContent=t;$("status").className=ok?"ok":"status";}
function refresh(){const n=Math.max(0,Math.ceil((cooldown-Date.now())/1000));$("send").disabled=!permitted||working||finished||n>0;$("send").textContent=n?"Reenviar en "+n+" s":sent?"Reenviar código":"Enviar código de seguridad";$("verify").disabled=!permitted||working||finished;}
async function config(){if(cfgValue&&Date.now()-cfgCheckedAt<15000)return cfgValue;const ctrl=new AbortController(),t=setTimeout(()=>ctrl.abort(),5000);try{const r=await fetch("./olfx-migration-config.json?v=gate-4",{cache:"no-store",signal:ctrl.signal});if(!r.ok)throw Error("config");cfgValue=await r.json();cfgCheckedAt=Date.now();return cfgValue;}finally{clearTimeout(t);}}
function eligible(c){return c?.release===release&&c.phase==="pilot"&&c.requiredPilot===true&&c.scope==="pilot"&&c.target==="Virginia"&&allowed.has(norm(pending?.email))&&c.pilotEmails?.includes(norm(pending.email));}
function row(label,value){const a=document.createElement("dt"),b=document.createElement("dd");a.textContent=label;b.textContent=String(value);$("details").append(a,b);}
async function init(){
 try{pending=JSON.parse(sessionStorage.getItem(pendingKey)||"null");}catch{}
 const fromPortal=!!pending?.id&&pending.release===release&&allowed.has(norm(pending.email));
 if(!fromPortal)pending={release,email:"",id:null};
 $("email").value=norm(pending.email);$("email").readOnly=fromPortal;
 try{const c=await config();
 if(c?.release!==release||c.phase!=="pilot"||c.requiredPilot!==true||c.scope!=="pilot"||c.target!=="Virginia"){status("La prueba de traslado no está activa.");$("return").hidden=false;return;}
 if(!window.supabase)throw Error("SDK");
 db=window.supabase.createClient(target,publicKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:"olfx-va-direct-pilot-memory-v6"}});
 permitted=true;
 status(fromPortal?"Solicitando el código de seguridad…":"Escribe el correo de una de tus dos cuentas piloto y solicita el código.");
 if(fromPortal){const requestKey="olfx_va_otp_requested_"+release+"_"+pending.id;
 let previous=0;try{previous=Number(sessionStorage.getItem(requestKey)||0);}catch{}
 if(previous){cooldown=previous+60000;sent=true;$("codeWrap").hidden=false;$("verify").hidden=false;status("Si ya recibiste el código, escríbelo aquí. También puedes solicitar otro cuando termine la espera.");}
 else{refresh();void sendCode();}}else $("return").hidden=false;
 }
 catch{status("No se pudo conectar. Recarga esta pantalla para reintentar. La cuenta no ha sido modificada.");}
 refresh();
}
async function sendCode(){
 if(!permitted||working||finished||Date.now()<cooldown)return;
 if(!pending.id&&!sent)pending.email=norm($("email").value);
 if(!allowed.has(norm(pending.email))){status("Utiliza una de las dos cuentas piloto registradas.");return;}
 $("email").readOnly=true;working=true;refresh();$("codeWrap").hidden=false;$("verify").hidden=false;status("Solicitando código a Virginia…");
 try{if(!eligible(await config()))throw Error("disabled");try{sessionStorage.setItem("olfx_va_otp_requested_"+release+"_"+pending.id,String(Date.now()));}catch{}const {error}=await db.auth.signInWithOtp({email:norm(pending.email),options:{shouldCreateUser:false}});if(error)throw error;sent=true;cooldown=Date.now()+60000;$("codeWrap").hidden=false;$("verify").hidden=false;status("Virginia aceptó la solicitud. Revisa tu correo y escribe los seis dígitos.");$("code").focus();}
 catch(e){cooldown=Date.now()+60000;if(!pending.id&&!sent)$("email").readOnly=false;status(Number(e?.status)===429?"Límite de envíos alcanzado. Intenta nuevamente cuando termine la espera.":"No se pudo solicitar el código. Verifica la configuración de correo de Virginia.");}
 finally{working=false;refresh();}
}
$("send").addEventListener("click",()=>void sendCode());
$("code").addEventListener("input",()=>{$("code").value=$("code").value.replace(/[^0-9]/g,"").slice(0,6);});
async function verify(){
 if(!permitted||!sent||working||finished)return;const token=$("code").value;if(!/^\d{6}$/.test(token)){status("Introduce los seis dígitos.");return;}working=true;refresh();$("code").value="";status("Verificando identidad directamente en Virginia…");
 let hasSession=false;
 try{if(!eligible(await config()))throw Error("disabled");const {data,error}=await db.auth.verifyOtp({email:norm(pending.email),token,type:"email"});if(error)throw error;hasSession=!!data?.session;
  if(!hasSession||!data?.user?.id||(pending.id&&data.user.id!==pending.id))throw Error("identity");const user=await db.auth.getUser();
  if(user.error||user.data?.user?.id!==data.user.id||norm(user.data.user.email)!==norm(pending.email))throw Error("identity");pending.id=user.data.user.id;
  const p=await db.from("profiles").select("id,role,status").eq("id",pending.id).single();
  if(p.error||p.data?.id!==pending.id||!["active","approved"].includes(norm(p.data.status)))throw Error("profile");
  if((norm(pending.email)==="erickinventus@gmail.com"&&p.data.role!=="admin")||(norm(pending.email)==="nolotraderfx@gmail.com"&&p.data.role!=="student"))throw Error("role");
  if(p.data.role==="admin"){const t=await db.rpc("olfx_va_native_command_ticket");if(t.error||t.data?.issuer_region!=="Virginia"||t.data?.auth_region!=="Virginia")throw Error("admin");row("Permisos","Administrador confirmado");}
  else{if(p.data.role!=="student")throw Error("role");const h=await db.from("olon_mt_deals").select("id",{count:"exact",head:true}).eq("student_id",pending.id);if(h.error)throw Error("history");row("Historial accesible en Virginia",h.count??0);}
  row("Servidor de autenticación","Virginia · US-EAST-1");row("Perfil",p.data.status);
  try{localStorage.setItem("olfx_va_gate_done_"+release+"_"+pending.id,"1");sessionStorage.removeItem(pendingKey);}catch{}
  finished=true;$("title").textContent="Verificación completada";$("codeWrap").hidden=true;$("send").hidden=true;$("verify").hidden=true;$("return").hidden=false;$("details").hidden=false;status("Tu acceso nativo está confirmado. El portal completo aún está en migración; puedes regresar al acceso habitual.",true);
 }catch{status(hasSession?"No se pudo confirmar el perfil o sus permisos en Virginia. Solicita otro código para volver a probar.":"Código incorrecto, vencido o servicio no disponible. Intenta otra vez.");}
 finally{if(hasSession&&!finished)try{await db.auth.signOut({scope:"local"});}catch{}working=false;refresh();}
}
$("verify").addEventListener("click",()=>void verify());$("code").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();void verify();}});
$("return").addEventListener("click",async()=>{if(working)return;working=true;if(db&&finished)try{await db.auth.signOut({scope:"local"});}catch{}location.replace("./");});
setInterval(refresh,1000);void init();
})();