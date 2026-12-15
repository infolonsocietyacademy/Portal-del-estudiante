/* OLFX Device Intelligence V5 — on-demand, own sessions only. */
(function(){
"use strict";
const labels={self_report_yes:"Acceso reconocido (declarado)",self_report_no:"Acceso rechazado",revoke_one:"Sesión revocada",revoke_others:"Otras sesiones revocadas"};
const stamp=v=>v?new Date(v).toLocaleString("es-PR",{timeZone:"America/Puerto_Rico"}):"No disponible";
function device(ua){
 const s=String(ua||"");
 const os=/iPad/.test(s)?"iPad":/iPhone/.test(s)?"iPhone":/Android/.test(s)?"Android":/Windows/.test(s)?"Windows":/Macintosh/.test(s)?"macOS / iPad posible":/Linux/.test(s)?"Linux":"Dispositivo no identificado";
 const browser=/Edg|EdgiOS|EdgA/.test(s)?"Edge":/CriOS|Chrome/.test(s)?"Chrome":/FxiOS|Firefox/.test(s)?"Firefox":/Safari/.test(s)?"Safari":"Navegador no identificado";
 return os+" · "+browser;
}
const make=(tag,value)=>{const e=document.createElement(tag);if(value!==undefined)e.textContent=value;return e;};
function button(value,fn,danger=false){const b=make("button",value);b.type="button";b.className="olfx-di-button"+(danger?" danger":"");b.addEventListener("click",fn);return b;}
const css=make("style");css.textContent=`
.olfx-di-dialog{position:fixed;inset:0;margin:auto;width:min(92vw,560px);max-height:88dvh;overflow:auto;box-sizing:border-box;background:#090f15;color:#e5f3fb;border:1px solid #284858;border-radius:12px;padding:18px;font:13px/1.55 system-ui,sans-serif;box-shadow:0 16px 70px #0009}
.olfx-di-dialog::backdrop{background:#000b}.olfx-di-dialog h2{font-size:18px;margin:5px 0;color:#d8faff}.olfx-di-dialog h3{font-size:13px;color:#59d8f5;margin:14px 0 6px}.olfx-di-dialog p{margin:8px 0;color:#a7bac6;overflow-wrap:anywhere}
.olfx-di-dialog .olfx-di-kicker{font:700 10px ui-monospace,monospace;color:#4fdbef;letter-spacing:.12em}.olfx-di-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.olfx-di-button{min-height:42px;padding:8px 12px;border:1px solid #345b70;border-radius:6px;background:#122635;color:#d7f6ff;font:600 12px system-ui,sans-serif;cursor:pointer}.olfx-di-button.danger{border-color:#a04756;background:#30131b;color:#ffb8c4}.olfx-di-button:disabled{opacity:.5;cursor:wait}.olfx-di-card{border:1px solid #263c48;padding:10px;margin:7px 0;border-radius:7px;overflow-wrap:anywhere}.olfx-di-card strong{color:#e2f7ff}.olfx-di-card small{display:block;color:#a7bac6}.olfx-di-status{min-height:1.3em;color:#70e6ba!important}.olfx-di-dialog button:focus-visible{outline:2px solid #6bdefb;outline-offset:2px}`;document.head.append(css);
function modal(title){
 const d=make("dialog");d.className="olfx-di-dialog";d.setAttribute("aria-label",title);
 d.append(make("div","OLFX / DEVICE INTELLIGENCE V5"),make("h2",title));d.firstChild.className="olfx-di-kicker";document.body.append(d);return d;
}
function remove(d){if(d.open)d.close();d.remove();}
async function request(client,action,target){
 const {data,error}=await client.functions.invoke("olfx-device-intelligence-v5",{body:{action,target}});
 if(error||!data)throw Error("No se pudo confirmar la operación con el servidor.");
 return data;
}
async function regionRequest(region,action,target){
 if(region==="Oregón")return request(supabaseClient,action,target);
 if(!window.olfxVirginiaRealtime?.deviceAction)throw Error("Sesión Virginia no disponible.");
 return window.olfxVirginiaRealtime.deviceAction(action,target);
}

// Admin enrollment pilot: Supabase Auth owns the factor and session assurance.
async function adminMfa(){
 if(String(currentUser?.role||"").toLowerCase()!=="admin")return;
 const d=modal("Google Authenticator · Administrador"),status=make("p","Consultando autenticación…"),body=make("div");
 d.append(status,body,button("Cerrar",()=>remove(d)));d.addEventListener("close",()=>d.remove(),{once:true});d.showModal();
 try{
  const m=supabaseClient.auth.mfa;
  const assurance=await m.getAuthenticatorAssuranceLevel();if(assurance.error)throw assurance.error;
  if(assurance.data.currentLevel==="aal2"){status.textContent="AAL2 confirmado en la sesión principal. Se conserva mientras la sesión siga válida.";return;}
  const list=await m.listFactors();if(list.error)throw list.error;
  let factor=list.data.totp.find(f=>f.status==="verified");
  if(!factor){
   const start=button("Configurar Google Authenticator",async()=>{
    start.disabled=true;
    try{const e=await m.enroll({factorType:"totp"});if(e.error)throw e.error;
     if(!d.open)return;body.replaceChildren();body.append(make("p","Añade una cuenta manualmente en Google Authenticator, tipo basado en tiempo. No compartas esta clave."),make("p",e.data.totp.secret));showCode(e.data.id);
    }catch{status.textContent="No se pudo registrar el factor. Revisa la configuración de Auth.";start.disabled=false;}
   });body.append(start);
  }else showCode(factor.id);
  function showCode(id){
   const input=make("input");input.type="text";input.inputMode="numeric";input.autocomplete="one-time-code";input.maxLength=6;input.placeholder="Código de 6 dígitos";input.setAttribute("aria-label","Código de Google Authenticator");
   const verify=button("Verificar",async()=>{if(!/^\d{6}$/.test(input.value))return;verify.disabled=true;try{const v=await m.challengeAndVerify({factorId:id,code:input.value});if(v.error)throw v.error;const a=await m.getAuthenticatorAssuranceLevel();if(a.error||a.data.currentLevel!=="aal2")throw Error("AAL2");body.replaceChildren();status.textContent="AAL2 confirmado en la sesión principal. No necesitas repetir el código al recargar mientras siga válida.";}catch{status.textContent="No se confirmó el código. Intenta nuevamente.";verify.disabled=false;}});
   body.append(input,verify);status.textContent="Verifica tu segundo factor.";
  }
 }catch{status.textContent="No se pudo consultar MFA. No se modificaron los permisos.";}
}
let panel=null;
function open(){
 if(panel?.open)return;
 const d=panel=modal("Dispositivos y sesiones");
 const intro=make("p","Sesiones registradas en Supabase; no equivalen necesariamente a dispositivos físicos distintos. La última actividad corresponde a la renovación de la sesión.");
 const status=make("p","");status.className="olfx-di-status";status.setAttribute("role","status");
 const body=make("div");const controls=make("div");controls.className="olfx-di-actions";
 const close=button("Cerrar",()=>remove(d)),refresh=button("Actualizar",()=>void load());
 const all=button("Cerrar todas mis sesiones",e=>{if(typeof window.olfxGlobalLogout==="function")window.olfxGlobalLogout(e);},true);all.dataset.olonLogoutScope="global";all.disabled=true;
 controls.append(close,refresh,all);if(String(currentUser?.role||'').toLowerCase()==='admin')controls.append(button('Google Authenticator',()=>{remove(d);void adminMfa();}));d.append(intro,status,body,controls);
 d.addEventListener("close",()=>{d.remove();if(panel===d)panel=null;},{once:true});
 let busy=false;
 async function run(region,action,target){
  if(busy||!confirm(action==="revoke_one"?"¿Revocar esta sesión?":"¿Cerrar las otras sesiones de "+region+" conservando la actual?"))return;
  busy=true;d.querySelectorAll("button").forEach(b=>b.disabled=true);status.textContent="Revocando…";
  try{const r=await regionRequest(region,action,target);status.textContent="Sesiones revocadas: "+Number(r.affected||0)+". Los tokens de acceso existentes pueden durar hasta su vencimiento."; }
  catch(e){status.textContent=e.message;}
  finally{busy=false;await load(true);}
 }
 async function load(keep=false){
  if(busy||!d.open)return;busy=true;refresh.disabled=true;if(!keep)status.textContent="Consultando sesiones…";body.replaceChildren();
  const results=await Promise.allSettled(["Oregón","Virginia"].map(async region=>({region,data:await regionRequest(region,"list")})));
  if(!d.open){busy=false;return;}
  let confirmed=0;
  results.forEach((r,i)=>{
   const region=["Oregón","Virginia"][i];body.append(make("h3",region+" · región del servidor"));
   if(r.status!=="fulfilled"){body.append(make("p","No se pudo confirmar esta región. No se contabiliza como cero."));return;}
   confirmed++;const data=r.value.data;body.append(make("p",String(data.total)+" sesiones registradas"));
   for(const row of data.sessions||[]){
    const card=make("div");card.className="olfx-di-card";
    card.append(make("strong",device(row.user_agent)+(row.current_session?" · SESIÓN ACTUAL":"")),make("small","Inicio: "+stamp(row.created_at)),make("small","Última renovación: "+stamp(row.last_activity)),make("small","Red aproximada: "+(row.network_prefix||"No disponible")+" · "+(row.aal==="aal2"?"AAL2":"AAL2 no confirmado")));
    if(!row.current_session)card.append(button("Cerrar sesión",()=>void run(region,"revoke_one",row.id),true));body.append(card);
   }
   if(Number(data.total)>1)body.append(button("Cerrar otras sesiones · "+region,()=>void run(region,"revoke_others"),true));
   if(data.history?.length){const h=make("details");h.append(make("summary","Historial de controles"));for(const e of data.history)h.append(make("p",(labels[e.action]||"Evento")+" · "+stamp(e.occurred_at)));body.append(h);}
  });
  if(!keep)status.textContent=confirmed===2?"Ambas regiones confirmadas.":"Consulta parcial: "+confirmed+"/2 regiones.";
  busy=false;refresh.disabled=false;d.querySelectorAll("button").forEach(b=>b.disabled=false);all.disabled=confirmed!==2;
 }
 d.showModal();void load();
}
async function confirmLogin(){
 let info=null;
 try{const data=await Promise.race([regionRequest("Oregón","list"),new Promise((_,reject)=>setTimeout(()=>reject(Error("timeout")),3500))]);info=data.sessions?.find(s=>s.current_session)||null;}catch{}
 const d=modal("¿Estás iniciando sesión?");
 const desc=make("p","Revisa los datos de este acceso. Si no lo reconoces, cancelaremos esta sesión.");
 d.append(desc,make("p","Dispositivo: "+device(info?.user_agent||navigator.userAgent)),make("p","Red aproximada: "+(info?.network_prefix||"No disponible")),make("p","Hora: "+stamp(info?.created_at||new Date())),make("p","Ubicación geográfica: no verificada. Confirmación local, no sustituye MFA ni aprobación por correo."));
 const controls=make("div");controls.className="olfx-di-actions";d.append(controls);
 return new Promise(resolve=>{
  let finished=false;const finish=async value=>{if(finished)return;finished=true;controls.querySelectorAll("button").forEach(b=>b.disabled=true);desc.textContent="Registrando tu respuesta…";try{await Promise.race([regionRequest("Oregón",value?"self_report_yes":"self_report_no"),new Promise(resolve=>setTimeout(resolve,1200))]);}catch{}remove(d);resolve(value);};
  controls.append(button("Sí, soy yo",e=>{if(e.isTrusted)finish(true);}),button("No, cerrar sesión",e=>{if(e.isTrusted)finish(false);},true));
  d.addEventListener("cancel",e=>{e.preventDefault();finish(false);});d.showModal();
 });
}
document.addEventListener("click",e=>{if(e.target.closest?.("[data-olfx-devices]"))open();});
window.olfxDeviceIntelligence={open,confirmLogin,close:()=>{if(panel?.open)remove(panel);}};
})();