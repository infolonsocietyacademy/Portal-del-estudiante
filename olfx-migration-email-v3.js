/* OLFX: passwordless Virginia pilot. No production cutover or session revocation. */
(()=>{
"use strict";
const origin="https://xanhhfashgkyrvphprts.supabase.co", target="https://ucmfiqvppsemplfarqme.supabase.co", publicKey="sb_publishable_gZC8qPFG7IT99xU_kGRGlw_oO2410vE";

const configURL="./olfx-migration-config.json?v=20261213-email-3";
const owner=()=>typeof currentUser!=="undefined"?currentUser:null;
const originClient=()=>typeof supabaseClient!=="undefined"?supabaseClient:null;
const norm=v=>String(v||"").trim().toLowerCase();
let modal=null,busy=false,lastRead=0,lastOwner="",cfg=null;
const cooldowns=new Map();
function eligible(c,p){return c?.phase==="pilot"&&c.scope==="pilot"&&c.target==="Virginia"&&p?.id&&["active","approved"].includes(norm(p.status))&&Array.isArray(c.pilotEmails)&&c.pilotEmails.includes(norm(p.email));}
function key(c,p){return "olfx_migration_email_verified_"+c.release+"_"+p.id;}
function seen(c,p){try{return localStorage.getItem(key(c,p))==="1"||sessionStorage.getItem(key(c,p)+"_later")==="1";}catch{return false;}}
function record(c,p,verified){try{if(verified)localStorage.setItem(key(c,p),"1");else sessionStorage.setItem(key(c,p)+"_later","1");}catch{}}
async function config(){const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),5000);try{const r=await fetch(configURL,{cache:"no-store",signal:ctl.signal});if(!r.ok)throw Error("Config unavailable");const c=await r.json();return typeof c?.release==="string"&&/^[a-zA-Z0-9_-]{1,80}$/.test(c.release)?c:null;}finally{clearTimeout(timer);}}
function style(){
 if(document.getElementById("olfxMigrationStyles"))return;
 const s=document.createElement("style");s.id="olfxMigrationStyles";
 s.textContent="#olfxMigrationDialog{box-sizing:border-box;width:min(500px,calc(100% - 32px));max-height:calc(100% - 36px);overflow:auto;background:#080d15;color:#edf4ff;border:1px solid #28415e;border-radius:22px;padding:26px;font:14px/1.6 system-ui,sans-serif;box-shadow:0 20px 90px #0009;text-align:left}#olfxMigrationDialog::backdrop{background:#03070ddd}#olfxMigrationDialog h2{font-size:24px;color:#fff;margin:12px 0 6px;line-height:1.25}#olfxMigrationDialog p{color:#aebfd3;margin:9px 0}#olfxMigrationDialog .om-head{display:flex;align-items:center;gap:12px;color:#9cacc3;letter-spacing:1px;font-size:11px}#olfxMigrationDialog img{width:48px;height:48px;object-fit:contain}#olfxMigrationDialog .om-route{margin:20px 0;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:14px;border-radius:12px;background:#111d2b;color:#98a9be}#olfxMigrationDialog .om-route b{color:#7ce4b1}#olfxMigrationDialog .om-info{padding:13px;border:1px solid #28415e;border-radius:12px;margin:16px 0;color:#c5d9ef}#olfxMigrationDialog .om-buttons{display:grid;gap:9px;margin-top:18px}#olfxMigrationDialog button,#olfxMigrationDialog a{font:inherit;border-radius:10px;padding:12px;text-align:center;text-decoration:none;cursor:pointer;border:1px solid #34577e;color:#ecf6ff;background:#163e70}#olfxMigrationDialog button.om-secondary{background:transparent;border-color:#26374d;color:#b6c5d8}#olfxMigrationDialog button:disabled{opacity:.55;cursor:wait}#olfxMigrationDialog .om-foot{font-size:11px;color:#879aaf;text-align:center;margin-top:15px}";
 s.textContent+=" #olfxMigrationDialog input{box-sizing:border-box;width:100%;padding:13px;background:#0c1725;border:1px solid #34577e;border-radius:10px;color:#eef5ff;font:inherit}#olfxMigrationDialog label{display:block;margin:12px 0 6px;color:#c5d9ef}#olfxMigrationDialog input[inputmode=numeric]{font-size:24px;letter-spacing:8px;text-align:center}";document.head.append(s);
}

function el(tag,text,cls){const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;}
function show(c,p){
 if(modal||owner()?.id!==p.id||document.querySelector("dialog[open]")||document.getElementById("portal")?.classList.contains("hidden"))return;
 style();const d=el("dialog");d.id="olfxMigrationDialog";d.setAttribute("aria-labelledby","olfxMigrationTitle");modal=d;
 const head=el("div","","om-head"),logo=el("img");logo.src="./assets/icon-192.png";logo.alt="OLON";head.append(logo,el("span","OLON SOCIETY ACADEMY · OLFX"));d.append(head);
 const title=el("h2","Actualización de infraestructura");title.id="olfxMigrationTitle";d.append(title);
 d.append(el("p","Confirma tu correo para verificar tu acceso al nuevo servidor de Virginia. No necesitas escribir tu contraseña."));
 const route=el("div","","om-route");route.append(el("span","Oregón"),el("span","→"),el("b","Virginia · US-EAST-1"));d.append(route);
 const label=el("label","Correo electrónico");label.htmlFor="olfxMigrationEmail";const email=el("input");email.id="olfxMigrationEmail";email.type="email";email.readOnly=true;email.value=norm(p.email);d.append(label,email);
 const codeBox=el("div"),codeLabel=el("label","Código de seguridad");codeLabel.htmlFor="olfxMigrationCode";const code=el("input");code.id="olfxMigrationCode";code.type="text";code.inputMode="numeric";code.autocomplete="one-time-code";code.maxLength=6;code.placeholder="000000";codeBox.append(codeLabel,code);codeBox.hidden=true;d.append(codeBox);
 const status=el("p","Tu cuenta y tus datos no se modificarán durante esta prueba.");status.setAttribute("role","status");status.setAttribute("aria-live","polite");d.append(status);
 const buttons=el("div","","om-buttons"),send=el("button","Enviar código de seguridad"),verify=el("button","Confirmar código"),later=el("button","Continuar por ahora","om-secondary");for(const b of [send,verify,later])b.type="button";verify.hidden=true;buttons.append(send,verify,later);d.append(buttons,el("div","OLFX INFRASTRUCTURE · EMAIL V3","om-foot"));
 let working=false,finished=false,client=null,timer=null,disposed=false,sent=false;
 function live(){return !disposed&&modal===d&&owner()?.id===p.id;}
 function refresh(){const left=Math.max(0,Math.ceil(((cooldowns.get(p.id)||0)-Date.now())/1000));send.disabled=working||finished||left>0;send.textContent=left>0?"Reenviar en "+left+" s":sent?"Reenviar código":"Enviar código de seguridad";verify.disabled=working||finished;later.disabled=working;}
 function cleanup(){disposed=true;clearInterval(timer);code.value="";if(client)client.auth.stopAutoRefresh();try{d.close();}catch{}d.remove();if(modal===d)modal=null;}
 function safeClient(){if(!client)client=window.supabase.createClient(target,publicKey,{auth:{storageKey:"olfx-va-otp-pilot-memory",persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});return client;}
 async function checkOwner(){const latest=await config();if(!live()||latest?.release!==c.release||!eligible(latest,owner()))throw Error("La prueba ya no está habilitada.");const result=await originClient().auth.getUser();if(!live()||result.error||result.data?.user?.id!==p.id||norm(result.data.user.email)!==email.value)throw Error("La sesión actual no coincide.");}
 send.addEventListener("click",async()=>{
  if(working||finished||!live()||Date.now()<(cooldowns.get(p.id)||0))return;
  working=true;refresh();status.textContent="Solicitando el código a Virginia…";
  try{await checkOwner();const {error}=await safeClient().auth.signInWithOtp({email:email.value,options:{shouldCreateUser:false}});if(error)throw error;if(!live())return;sent=true;cooldowns.set(p.id,Date.now()+60000);codeBox.hidden=false;verify.hidden=false;status.textContent="Revisa tu correo y escribe el código de seis dígitos. Si recibes un enlace en vez de un código, avisa al administrador.";code.focus();}
  catch(e){if(live()){cooldowns.set(p.id,Date.now()+60000);status.textContent=Number(e?.status)===429?"Límite de envíos alcanzado. Inténtalo más tarde.":"No se pudo solicitar el código. Comprueba el servicio de correo de Virginia. Tu sesión actual sigue activa.";}}
  finally{working=false;if(live())refresh();}
 });
 code.addEventListener("input",()=>{code.value=code.value.replace(/[^0-9]/g,"").slice(0,6);});
 verify.addEventListener("click",async()=>{
  if(working||finished||!sent||!live())return;
  if(!/^\d{6}$/.test(code.value)){status.textContent="Introduce los seis dígitos.";return;}
  working=true;refresh();status.textContent="Validando el código directamente en Virginia…";
  let opened=false;
  try{await checkOwner();const db=safeClient(),token=code.value;code.value="";const r=await db.auth.verifyOtp({email:email.value,token,type:"email"});if(r.error)throw r.error;opened=!!r.data?.session;if(!opened||!live()||r.data?.user?.id!==p.id)throw Error("Identity mismatch");
   const verified=await db.auth.getUser();if(verified.error||verified.data?.user?.id!==p.id||norm(verified.data.user.email)!==email.value)throw Error("Identity mismatch");
   const profile=await db.from("profiles").select("id,role,status").eq("id",p.id).single();if(profile.error||profile.data?.id!==p.id||norm(profile.data.role)!==norm(p.role)||!["active","approved"].includes(norm(profile.data.status))||!live())throw Error("Profile mismatch");
   finished=true;record(c,p,true);status.textContent="Correo y cuenta verificados en Virginia. Tu acceso actual sigue activo mientras completamos el traslado definitivo.";title.textContent="Verificación completada";codeBox.hidden=true;send.hidden=true;verify.hidden=true;later.textContent="Continuar al portal";
  }catch(e){if(live())status.textContent=opened?"No se pudo confirmar el perfil de Virginia. Tu sesión habitual sigue activa.":"Código incorrecto o vencido. Comprueba el correo o solicita otro código.";}
  finally{if(opened&&client){try{await client.auth.signOut({scope:"local"});}catch{} }working=false;if(live())refresh();}
 });
 later.addEventListener("click",()=>{if(!working){if(!finished)record(c,p,false);cleanup();}});
 d.addEventListener("cancel",e=>{e.preventDefault();if(!working){if(!finished)record(c,p,false);cleanup();}});
 d._olfxCleanup=cleanup;d._olfxOwner=p.id;
 document.body.append(d);try{d.showModal();timer=setInterval(refresh,1000);}catch{cleanup();}
}
async function check(){
 if(busy||document.hidden)return;const p=owner(),portal=document.getElementById("portal");
 if(modal&&(!p||modal._olfxOwner!==p.id))modal._olfxCleanup();
 if(!p||!portal||portal.classList.contains("hidden")){lastOwner="";return;}
 const now=Date.now();if(p.id===lastOwner&&now-lastRead<60000){if(eligible(cfg,p)&&!seen(cfg,p)&&!modal)show(cfg,p);return;}
 lastOwner=p.id;lastRead=now;busy=true;
 try{cfg=await config();if(eligible(cfg,p)&&!seen(cfg,p)&&!modal)show(cfg,p);}catch{}finally{busy=false;}
}
function init(){void check();setInterval(()=>void check(),5000);document.addEventListener("visibilitychange",()=>{if(!document.hidden)void check();});}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
})();
