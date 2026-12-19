/* OLON Society Academy | Access-request administration.
   A request is not a Supabase Auth account until an admin approves it. */
(function(){
"use strict";
const $=id=>document.getElementById(id);
const API=SUPABASE_URL+"/functions/v1/registration-gateway";
let busy=false;
let loading=false;
let last=[];
let automaticOwner=null,automaticAt=0,requestSectionWasOpen=false;
function autoRefresh(force=false){
 if(!isAdmin()||document.hidden||$("admin")?.classList.contains("hidden")||$("portal")?.classList.contains("hidden")||$("portal")?.inert||$("portal")?.classList.contains("olfxPinLocked"))return;
 const owner=currentUser.id,section=window.olonAdminSections?.current?.(),open=section==="adminRequestsBlock";
 if(automaticOwner!==owner){automaticOwner=owner;automaticAt=0;requestSectionWasOpen=false;}
 // The Command Center has priority: never start background Oregon registration
 // requests while its real network measurements are running.
 if(section==="olfxCommandCenterBlock"){requestSectionWasOpen=false;return;}
 const entering=open&&!requestSectionWasOpen;requestSectionWasOpen=open;
 if(busy||loading)return;
 const period=open?15000:120000;
 if(!force&&!entering&&automaticAt&&Date.now()-automaticAt<period)return;
 automaticAt=Date.now();void refresh();
}
const safe=t=>String(t==null?"":t).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function isAdmin(){
 try{return !!currentUser&&String(currentUser.role).toLowerCase()==="admin"&&String(currentUser.status).toLowerCase()==="active";}
 catch{return false;}
}
function status(text,isError=false){
 const node=$("adminRequestsFeedback");if(!node)return;
 node.hidden=false;node.className="adminActionFeedback "+(isError?"error":"success");node.textContent=text;
}
async function call(action,data={}){
 let token="";
 if(action!=="apply"){
  const {data:session,error}=await supabaseClient.auth.getSession();
  if(error||!session?.session?.access_token)throw new Error("Tu sesión expiró. Vuelve a iniciar sesión como administrador.");
  token=session.session.access_token;
 }
 const response=await fetch(API,{method:"POST",
  headers:{"Content-Type":"application/json","apikey":SUPABASE_KEY,...(token?{Authorization:"Bearer "+token}:{})},
  body:JSON.stringify({action,...data})});
 const payload=await response.json().catch(()=>({}));
 if(!response.ok)throw Object.assign(new Error(String(payload.error||"No se pudo conectar con el servidor.")),{pending:payload.pending===true});
 return payload;
}
function date(v){
 const d=new Date(String(v||""));
 return Number.isFinite(d.getTime())?d.toLocaleString("es-PR",{dateStyle:"medium",timeStyle:"short"}):"—";
}
function requestCard(r){
 const name=safe(r.full_name||"Sin nombre"),email=safe(r.email||"");
 const id=safe(r.id||"");
 if(r.status!=="pending")return '<article class="adminRequestRow processed"><div><b>'+name+'</b><small>'+email+'</small><span>'+date(r.created_at)+'</span></div><span class="adminRequestStatus">Procesada</span></article>';
 return '<article class="adminRequestRow"><div class="adminRequestIdentity"><b>'+name+'</b><small>'+email+'</small><span>Solicitó acceso: '+date(r.created_at)+'</span></div><div class="adminRequestActions">'+
  '<span class="adminRequestStatus">Membresía VIP</span>'+
  '<button type="button" class="adminSmallButton approve" data-approve="'+id+'">✓ Crear cuenta</button>'+
  '<button type="button" class="adminSmallButton" data-reject="'+id+'">Rechazar</button></div></article>';
}
function render(){
 const list=$("adminRequestsList");
 if(!list)return;
 const pending=last.filter(r=>r.status==="pending");
 const old=last.filter(r=>r.status==="processed").slice(0,10);
 $("adminRequestCount") && ($("adminRequestCount").textContent=String(pending.length));
 $("adminRequestsNavCount") && ($("adminRequestsNavCount").textContent=String(pending.length));
 $("adminPendingUsers") && ($("adminPendingUsers").textContent=String(pending.length));
 $("adminPendingCountInline") && ($("adminPendingCountInline").textContent=String(pending.length));
 window.olonAccessPendingCount=pending.length;
 if(typeof window.renderAdminAlerts==="function")window.renderAdminAlerts();
 list.innerHTML=pending.length||old.length?pending.map(requestCard).join("")+old.map(requestCard).join(""):
  '<p class="adminRequestEmpty">No hay solicitudes registradas. Cuando alguien complete “Solicita tu acceso”, aparecerá aquí sin necesidad de enviar un correo.</p>';
 list.querySelectorAll("[data-approve]").forEach(btn=>btn.addEventListener("click",()=>approve(btn.dataset.approve)));
 list.querySelectorAll("[data-reject]").forEach(btn=>btn.addEventListener("click",()=>reject(btn.dataset.reject)));
}
function showCredentials(data, isReset=false){
 const dialog=document.createElement("dialog");
 dialog.className="profileDialog traderDialog adminCredentialDialog";
 dialog.setAttribute("aria-label",isReset?"Contraseña asignada":"Credenciales temporales");
 const heading=document.createElement("h3");
 heading.textContent=isReset?"Contraseña asignada":"Cuenta creada";
 const info=document.createElement("p");
 info.textContent=isReset
  ?"Copia esta contraseña para compartirla por privado. El estudiante puede cambiarla desde su cuenta."
  :"Comparte estas credenciales por privado y solicita al estudiante que cambie la contraseña.";
 const email=document.createElement("div");email.className="adminTempField";
 const emailLabel=document.createElement("small");emailLabel.textContent="Correo de acceso";
 const emailText=document.createElement("strong");emailText.textContent=data.email;
 email.append(emailLabel,emailText);
 const pass=document.createElement("div");pass.className="adminTempField";
 const passLabel=document.createElement("small");passLabel.textContent=isReset?"Contraseña nueva":"Contraseña temporal";
 const passText=document.createElement("strong");passText.textContent=data.password;
 pass.append(passLabel,passText);
 const copy=document.createElement("button");copy.type="button";copy.className="btn";copy.textContent=isReset?"Copiar contraseña":"Copiar credenciales";
 copy.addEventListener("click",async()=>{
  const text=isReset?passText.textContent:
    ["OLON Society Academy","Portal del Trader","Correo: "+emailText.textContent,"Contraseña temporal: "+passText.textContent].join("\\n");
  try{await navigator.clipboard.writeText(text);copy.textContent="Copiado";}
  catch{copy.textContent="Selecciona el texto para copiar";}
 });
 const close=document.createElement("button");close.type="button";close.className="btn secondary";
 close.textContent="Cerrar y ocultar contraseña";
 close.addEventListener("click",()=>dialog.close());
 const actions=document.createElement("div");actions.className="profileDialogActions";actions.append(copy,close);
 dialog.addEventListener("close",()=>{passText.textContent="";dialog.remove();},{once:true});
 dialog.append(heading,info,email,pass,actions);
 document.body.append(dialog);
 dialog.showModal();
 close.focus();
}

const accountDialog=$("adminAccountDialog");
const resetForm=$("adminResetForm");
const deleteForm=$("adminDeleteForm");
const confirmation=deleteForm.elements.namedItem("confirmation");
const deleteButton=deleteForm.querySelector("button[type=submit]");
let account=null, accountBusy=false;

function accountNote(text="",error=false){
 const feedback=$("adminAccountFeedback");
 feedback.textContent=text;
 feedback.hidden=!text;
 feedback.dataset.error=String(error);
}

function syncDelete(){
 deleteButton.disabled=accountBusy||!account||confirmation.value.trim().toLowerCase()!==account.confirmation;
}

function manageAccount(student,mode){
 if(!isAdmin()||accountDialog.open||accountBusy||!["delete","reset"].includes(mode))return;
 const email=String(student.email||"").trim().toLowerCase();
 const hasEmail=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)&&email.length<=254;
 if(mode==="reset"&&student.status==="deleting")return;
 account={id:student.id,name:student.full_name||"Estudiante",email,confirmation:hasEmail?email:student.id};
 resetForm.reset();
 deleteForm.reset();
 resetForm.hidden=mode!=="reset";
 deleteForm.hidden=mode!=="delete";
 $("adminAccountTitle").textContent=mode==="reset"?"Cambiar contraseña":"Eliminar estudiante";
 $("adminAccountIdentity").textContent=account.name+" · "+account.confirmation;
 $("adminDeleteConfirmationLabel").textContent=hasEmail?"Escribe el correo del estudiante para confirmar":"Escribe el ID del estudiante para confirmar";
 confirmation.inputMode=hasEmail?"email":"text";
 syncDelete();
 accountNote();
 accountDialog.showModal();
}

async function runAccountAction(event,mode){
 event.preventDefault();
 if(!isAdmin()||!account||accountBusy)return;
 const target=account;
 const password=resetForm.elements.namedItem("password").value;
 if(mode==="delete"&&confirmation.value.trim().toLowerCase()!==target.confirmation)return;
 if(mode==="reset"&&(!password.trim()||Array.from(password).length<12||new TextEncoder().encode(password).length>72)){
  accountNote("Usa al menos 12 caracteres y un máximo de 72 bytes.",true);
  return;
 }
 const controls=accountDialog.querySelectorAll("button,input");
 accountBusy=true;
 controls.forEach(control=>{control.disabled=true;});
 accountNote(mode==="delete"?"Eliminando cuenta y archivos…":"Asignando contraseña…");
 try{
  if(mode==="reset"){
   await call("reset_student_password",{id:target.id,password});
   resetForm.reset();
   accountDialog.close();
   showCredentials({email:target.email||target.id,password},true);
   window.olonAdmin?.notify("Contraseña asignada a "+target.name+".");
  }else{
   await call("delete_student",{id:target.id,confirmation:target.confirmation});
   accountDialog.close();
   await window.olonAdmin?.refresh().catch(()=>{});
   window.olonAdmin?.notify("Se eliminó la cuenta de "+target.name+".");
  }
 }catch(error){
  accountNote(error.message||"No se pudo completar la operación.",true);
  if(mode==="delete"&&error.pending)void window.olonAdmin?.refresh().catch(()=>{});
 }finally{
  accountBusy=false;
  controls.forEach(control=>{control.disabled=false;});
  syncDelete();
 }
}

confirmation.addEventListener("input",syncDelete);
resetForm.addEventListener("submit",event=>void runAccountAction(event,"reset"));
deleteForm.addEventListener("submit",event=>void runAccountAction(event,"delete"));
accountDialog.addEventListener("click",event=>{
 if(event.target.closest("[data-close-admin-account]")&&!accountBusy)accountDialog.close();
});
accountDialog.addEventListener("cancel",event=>{if(accountBusy)event.preventDefault();});
accountDialog.addEventListener("close",()=>{
 if(accountDialog.open)return;
 resetForm.reset();
 deleteForm.reset();
 account=null;
 accountNote();
});
async function refresh(){
 if(!isAdmin()||busy||loading)return;
 loading=true;
 try{
  const owner=currentUser.id;
  const result=await call("list");
  if(!isAdmin()||currentUser.id!==owner)return;
  automaticOwner=owner;automaticAt=Date.now();
  last=Array.isArray(result.requests)?result.requests:[];
  render();

 }catch(e){status("No fue posible consultar las solicitudes: "+String(e.message||e),true);}
 finally{loading=false;}
}
async function approve(id){
 if(!isAdmin()||busy)return;
 const target=last.find(r=>r.id===id&&r.status==="pending");
 if(!target)return;
 if(!window.confirm("¿Crear y activar una cuenta para "+target.full_name+" ("+target.email+")?\nConfirma que el solicitante controla ese correo. Se generará una contraseña temporal visible solo ahora."))return;
 busy=true;
 try{
  const result=await call("approve",{id});
  status("Cuenta de "+target.full_name+" creada y activada. Guarda sus credenciales temporales antes de cerrar.");
  showCredentials(result);
 }catch(e){status("No se pudo crear esta cuenta: "+String(e.message||e),true);}
 finally{busy=false;await refresh();if(window.olonAdmin?.refresh)void window.olonAdmin.refresh().catch(()=>{});}
}
async function reject(id){
 if(!isAdmin()||busy)return;
 const target=last.find(r=>r.id===id&&r.status==="pending");
 if(!target||!window.confirm("¿Rechazar la solicitud de "+target.full_name+"?"))return;
 busy=true;
 try{await call("reject",{id});status("Solicitud rechazada.");}
 catch(e){status("No se pudo rechazar: "+String(e.message||e),true);}
 finally{busy=false;await refresh();}
}
function createStudent(){
 if(!isAdmin()||document.getElementById("licenseStudentCreateDialog"))return;
 const dialog=document.createElement("dialog");dialog.id="licenseStudentCreateDialog";dialog.className="olonLicenseCalendarDialog";
 dialog.setAttribute("aria-labelledby","licenseStudentCreateTitle");
 dialog.innerHTML='<div class="olonLicenseCalendarInner"><div class="olonLicenseCalendarHead"><div><small>OLON / ESTUDIANTES</small><h3 id="licenseStudentCreateTitle">Agregar estudiante</h3></div><button type="button" class="olonLicenseCalendarClose" data-create-close aria-label="Cerrar">×</button></div><p class="olonLicenseCalendarIntro">Crea la cuenta y luego asígnale una licencia VIP. La contraseña temporal aparecerá al terminar.</p><form class="licenseStudentCreateForm"><label>Nombre completo<input name="name" autocomplete="name" minlength="2" maxlength="120" required></label><label>Correo electrónico<input name="email" type="email" autocomplete="email" maxlength="254" required></label><label class="licenseStudentConfirm"><input type="checkbox" name="verified" required><span>Confirmo que este correo pertenece al estudiante.</span></label><p role="status" class="olonLicenseCalendarError" hidden></p><div class="olonLicenseCalendarActions"><button type="button" class="adminSmallButton" data-create-close>Cancelar</button><button type="submit" class="btn">Crear estudiante</button></div></form></div>';
 document.body.append(dialog);let saving=false;
 const form=dialog.querySelector("form"),feedback=form.querySelector('[role="status"]');
 dialog.querySelectorAll("[data-create-close]").forEach(button=>button.addEventListener("click",()=>{if(!saving)dialog.close();}));
 dialog.addEventListener("cancel",event=>{if(saving)event.preventDefault();});
 dialog.addEventListener("close",()=>{form.reset();dialog.remove();},{once:true});
 form.addEventListener("submit",async event=>{
  event.preventDefault();if(saving||!isAdmin()||!form.reportValidity())return;
  const name=form.elements.namedItem("name").value.trim().replace(/\s+/g," ");
  const email=form.elements.namedItem("email").value.trim().toLowerCase();
  if(window.olonAdmin?.students?.().some(u=>String(u.email).toLowerCase()===email)){
   feedback.hidden=false;feedback.textContent="Ya existe un estudiante con ese correo. Puedes seleccionarlo al crear la licencia.";return;
  }
  saving=true;feedback.hidden=false;feedback.textContent="Creando estudiante…";
  const controls=dialog.querySelectorAll("button,input");controls.forEach(c=>c.disabled=true);
  try{
   // Reuse the registration gateway; never create Auth users from the browser.
   await call("apply",{name,email});
   const result=await call("list");
   const request=(result.requests||[]).find(r=>r.status==="pending"&&String(r.email).toLowerCase()===email);
   if(!request)throw Error("No se encontró una solicitud pendiente. Si la cuenta ya existe, actualiza la lista de estudiantes.");
   const account=await call("approve",{id:request.id});
   dialog.close();showCredentials(account);
   document.dispatchEvent(new CustomEvent("olon:student-created",{detail:{email}}));
   void refresh();void window.olonAdmin?.refresh().catch(()=>{});
  }catch(error){feedback.hidden=false;feedback.textContent=error.message||"No se pudo crear el estudiante.";}
  finally{saving=false;controls.forEach(c=>c.disabled=false);}
 });
 if(typeof dialog.showModal==="function")dialog.showModal();else dialog.setAttribute("open","");
 form.elements.namedItem("name").focus();
}

function go(){
 if(!isAdmin())return;
 const target=$("adminRequestsBlock");if(!target)return;
 if($("admin")?.classList.contains("hidden")&&window.showPage)window.showPage("admin",document.querySelector(".adminNav[data-page='admin']"));
 if(!window.olonAdminSections?.open?.("adminRequestsBlock"))target.scrollIntoView({behavior:"smooth",block:"start"});
 void refresh();
}
let referralBusy=false,referralGroups=[],referralOwner=null,referralLoadedAt=0;
function renderReferrals(){
 const report=$("olfxReferralReport");
 if(!report||!isAdmin()||referralOwner!==currentUser.id)return;
 const term=String($("olfxReferralSearch")?.value||"").trim().toLocaleLowerCase("es");
 report.replaceChildren();
 for(const group of referralGroups){
  const searchable=[group.full_name,group.code,...group.invites.map(x=>x.full_name)].join(" ").toLocaleLowerCase("es");
  if(term&&!searchable.includes(term))continue;
  const card=document.createElement("article");card.className="adminRequestNotice";
  const heading=document.createElement("h4");heading.textContent=group.full_name||"Sin nombre";
  const info=document.createElement("p");info.textContent=(group.code||"Sin código")+" · "+(group.historical?"Estudiante ya no registrado":({active:"Activo",suspended:"Suspendido",pending:"Pendiente"}[group.status]||group.status||"—"));
  const stats=document.createElement("p");stats.textContent=group.invites.length+" solicitudes · "+group.invites.filter(x=>x.status==="processed").length+" aprobadas · "+group.invites.filter(x=>x.status==="pending").length+" pendientes · "+group.invites.filter(x=>x.status==="rejected").length+" rechazadas";
  card.append(heading,info,stats);
  if(group.invites.length){
   const list=document.createElement("ul");
   for(const invite of group.invites){
    const row=document.createElement("li");
    row.textContent=(invite.full_name||"Sin nombre")+" · "+({pending:"Pendiente",processed:"Aprobado",rejected:"Rechazado"}[invite.status]||invite.status)+" · "+date(invite.created_at);
    list.append(row);
   }
   card.append(list);
  }else{const empty=document.createElement("p");empty.textContent="Todavía no tiene invitados.";card.append(empty);}
  report.append(card);
 }
 if(!report.childNodes.length)report.textContent=term?"No se encontraron coincidencias.":"No hay estudiantes registrados.";
}
async function allReferralPages(action,key,owner){
 let offset=0;const rows=[];
 for(;;){
  if(!isAdmin()||currentUser.id!==owner)throw Error("La sesión cambió.");
  const data=await call(action,{offset});
  if(!Array.isArray(data[key]))throw Error("Respuesta incompleta.");
  rows.push(...data[key]);
  if(data.next==null)return rows;
  if(!Number.isSafeInteger(data.next)||data.next<=offset)throw Error("Paginación inválida.");
  offset=data.next;
 }
}
async function loadReferrals(){
 if(!isAdmin()||referralBusy)return;
 const report=$("olfxReferralReport"),summary=$("olfxReferralSummary"),button=$("olfxReferralRefresh");
 if(!report||!summary||!button)return;
 const owner=currentUser.id;
 referralBusy=true;button.disabled=true;summary.textContent="Consultando estudiantes y referidos…";
 report.replaceChildren();
 try{
  const [students,requests]=await Promise.all([allReferralPages("referral_students","students",owner),allReferralPages("referrals","requests",owner)]);
  if(!isAdmin()||currentUser.id!==owner)return;
  const groups=new Map(students.map(s=>[s.id,{...s,invites:[]}]));
  const seen=new Set();
  for(const item of requests){
   if(seen.has(item.id))continue;seen.add(item.id);
   if(!groups.has(item.referrer_id))groups.set(item.referrer_id,{full_name:item.referrer_name,code:item.referral_code,historical:true,invites:[]});
   groups.get(item.referrer_id).invites.push(item);
  }
  referralGroups=[...groups.values()].sort((a,b)=>Number(!!a.historical)-Number(!!b.historical)||b.invites.filter(x=>x.status==="processed").length-a.invites.filter(x=>x.status==="processed").length||String(a.full_name).localeCompare(String(b.full_name),"es"));
  referralOwner=owner;referralLoadedAt=Date.now();
  summary.textContent=students.length+" estudiantes registrados · "+seen.size+" solicitudes referidas · "+requests.filter(x=>x.status==="processed").length+" aprobadas";
  renderReferrals();
 }catch(e){if(isAdmin()&&currentUser.id===owner){summary.textContent="No se pudo consultar el directorio: "+e.message;report.replaceChildren();}}
 finally{referralBusy=false;button.disabled=false;}
}
function install(){
 $("olfxReferralRefresh")?.addEventListener("click",()=>void loadReferrals());
 $("olfxReferralSearch")?.addEventListener("input",renderReferrals);
 const section=$("admin");
 if(!section)return;
 const observer=new MutationObserver(()=>{if(!section.classList.contains("hidden")&&isAdmin())autoRefresh();});
 observer.observe(section,{attributes:true,attributeFilter:["class"]});
 if(!section.classList.contains("hidden"))autoRefresh();
 document.addEventListener("visibilitychange",()=>{if(!document.hidden&&!section.classList.contains("hidden"))autoRefresh();});
 // Keep new access requests visible without requiring an admin page reload.
 setInterval(()=>{if(!isAdmin()||referralOwner!==currentUser.id){referralGroups=[];referralOwner=null;$("olfxReferralReport")?.replaceChildren();if($("olfxReferralSummary"))$("olfxReferralSummary").textContent="";}if(!document.hidden&&!section.classList.contains("hidden")&&isAdmin()){autoRefresh();if(window.olonAdminSections?.current?.()==="olfxReferralAdminBlock"&&Date.now()-referralLoadedAt>30000)void loadReferrals();}},6000);
}
window.olonRequests={refresh,go,manageAccount,createStudent,loadReferrals};
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",install);else install();
})();
