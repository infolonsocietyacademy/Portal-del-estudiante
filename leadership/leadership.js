(()=>{"use strict";
const $=id=>document.getElementById(id),el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
let owner=null,data=null,busy=false,last=0,epoch=0;
const user=()=>typeof currentUser==="undefined"?null:currentUser;
const admin=()=>user()?.role==="admin";
const fmt=n=>Number(n||0).toLocaleString("es-PR",{maximumFractionDigits:2})+"%";
const date=n=>n?new Date(n).toLocaleDateString("es-PR",{timeZone:"America/Puerto_Rico"}):"Sin sincronizar";
const dateInput=n=>n?new Intl.DateTimeFormat("en-CA",{timeZone:"America/Puerto_Rico",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(n)).filter(x=>["year","month","day"].includes(x.type)).reduce((a,x)=>(a[x.type]=x.value,a),{}):null;
function iso(n){const d=dateInput(n);return d?d.year+"-"+d.month+"-"+d.day:"";}
const inclusiveEnd=n=>n?new Date(Date.parse(n)-1):null;
async function api(action,body={}){
 const {data:s,error}=await supabaseClient.auth.getSession();if(error||!s?.session?.access_token)throw Error("Inicia sesión nuevamente.");
 const res=await fetch(SUPABASE_URL+"/functions/v1/olfx-leadership",{method:"POST",headers:{"Content-Type":"application/json",apikey:SUPABASE_KEY,Authorization:"Bearer "+s.session.access_token},body:JSON.stringify({action,...body})});
 const d=await res.json();if(!res.ok)throw Error(d.error||"No se pudo consultar.");return d;
}
function status(s){for(const id of ["olLeadershipStatus","olLeadershipAdminStatus"])if($(id))$(id).textContent=s;}
function option(value,label){const n=el("option",label);n.value=value;return n;}
function selectGroups(select,groups,exclude=null,value=""){select.replaceChildren(option("","Sin grupo superior"));for(const g of groups)if(g.id!==exclude)select.append(option(g.id,g.name));select.value=value||"";}
function metric(parent,label,value,target){
 const box=el("div",null,"olLeadMetric"),row=el("div",null,"olLeadRow");
 row.append(el("span",label),el("strong",value+" / "+target));const bar=el("progress");bar.max=target;bar.value=Math.min(target,Math.max(0,Number(value)||0));box.append(row,bar);parent.append(box);
}
function stage(g){return g.stage==="MASTER"?2:g.stage==="ELITE"?2:g.stage==="RISING"?1:0;}
async function change(action,payload){if(busy)return;busy=true;const identity=user()?.id;try{await api(action,payload);if(user()?.id!==identity)return;status("Cambios guardados.");}catch(e){status(e.message);return;}finally{busy=false;}await refresh(true);}
function card(g,isAdmin,groups){
 const root=el("article",null,"olLeadCard"),head=el("header",null,"olLeadCover");
 if(g.cover&&/^data:image\/jpeg;base64,/.test(g.cover)){const image=el("img");image.src=g.cover;image.alt="";head.append(image);}
 const title=el("div",null,"olLeadTitle");title.append(el("small","OLFX LEADERSHIP"),el("h3",g.name),el("b",g.stage),el("span","Líder: "+(g.leader||"—")));head.append(title);root.append(head);
 const body=el("div",null,"olLeadBody");
 const parent=groups.find(x=>x.id===g.parent_id);if(parent)body.append(el("p","Grupo superior: "+parent.name));
 const kids=groups.filter(x=>x.parent_id===g.id);if(kids.length)body.append(el("p","Subgrupos: "+kids.map(x=>x.name).join(" · ")));
 if(g.code)body.append(el("p","Código: "+g.code));
 body.append(el("p",g.network_active+" miembros activos en red · "+g.direct_active+" directos"));
 if(!g.leader_active)body.append(el("p","Licencia del líder no vigente."));
 if(g.launch?.start){const launch=el("section",null,"olLeadPeriod"),line=el("div",null,"olLeadRow");line.append(el("b","ETAPA INICIAL · DICIEMBRE 2026"),el("strong",fmt(g.launch.percent)));launch.append(line,el("small",date(g.launch.start)+" — "+date(inclusiveEnd(g.launch.end))),el("p","Registro independiente; no se acumula para los rangos de 2027."));body.append(launch);}
 for(const [i,p] of g.periods.entries()){
  const box=el("section",null,"olLeadPeriod");const row=el("div",null,"olLeadRow");row.append(el("b",p.rank),el("span",fmt(p.percent)+" / "+fmt(p.target)));const bar=el("progress");bar.max=p.target;bar.value=Math.min(p.target,Math.max(0,Number(p.percent)||0));box.append(row,bar,el("small",date(p.start)+" — "+date(inclusiveEnd(p.end))+(p.eligible?" · Requisitos alcanzados":"")));
  metric(box,"Directos activos",g.direct_active,[3,3,5][i]);metric(box,"Red activa",g.network_active,[3,8,21][i]);
  if(i===1)metric(box,"Líderes Rising directos",g.rising_leaders,1);if(i===2)metric(box,"Líderes Elite directos",g.elite_leaders,2);
  body.append(box);
 }
 const members=el("details");members.open=g.own||isAdmin;members.append(el("summary","Miembros activos · porcentaje individual"));
 const idx=g.launch?.end&&Date.now()<Date.parse(g.launch.end)?0:stage(g)+1;
 for(const m of g.members||[]){const row=el("div",null,"olLeadRow");row.append(el("span",m.name+(m.depth===0?" (líder)":m.depth===1?" · Directo":" · Red")),el("strong",m.linked?fmt(m.percent?.[idx]):"Pendiente de cuenta"));members.append(row);}
 if(!g.members?.length)members.append(el("p","No hay miembros activos."));
 body.append(members);
 if(isAdmin){
  const dates=el("details",null,"olLeadCalendar");dates.append(el("summary","Calendario de clasificación · Desde / Hasta"));
  const fields=g.periods.map(p=>{const row=el("div",null,"olLeadForm"),a=el("label",p.rank+" · Desde"),b=el("label","Hasta (inclusive)"),from=el("input"),to=el("input");from.type=to.type="date";from.required=to.required=true;from.value=iso(p.start);to.value=iso(inclusiveEnd(p.end));a.append(from);b.append(to);row.append(a,b);dates.append(row);return {from,to};});
  const save=el("button","Guardar calendario y recalcular","btn secondary");save.type="button";save.onclick=()=>{const periods=fields.map(x=>({from:x.from.value,to:x.to.value}));if(periods.some((x,i)=>!x.from||!x.to||x.from>x.to||(i>0&&x.from<=periods[i-1].to))){status("Selecciona fechas válidas sin períodos superpuestos.");return;}void change("calendar",{group_id:g.id,periods});};dates.append(save);body.append(dates);
 }
 if(isAdmin){const label=el("label","Asignar grupo superior"),select=el("select");selectGroups(select,groups,g.id,g.parent_id);label.append(select);const button=el("button","Guardar asignación","adminSmallButton");button.type="button";button.onclick=()=>change("assign",{group_id:g.id,parent_id:select.value||null});body.append(label,button);}
 if(g.own&&!isAdmin){
  const label=el("label","Nombre de mi grupo"),input=el("input");input.value=g.name;input.maxLength=80;label.append(input);const save=el("button","Guardar nombre","btn secondary");save.type="button";save.onclick=()=>change("customize",{group_id:g.id,name:input.value});
  const cover=el("label","Cambiar foto de portada"),file=el("input");file.type="file";file.accept="image/jpeg,image/png,image/webp";cover.append(file);file.onchange=async()=>{try{const f=file.files?.[0];if(!f||f.size>12000000)throw Error("Selecciona una imagen de hasta 12 MB.");const bitmap=await createImageBitmap(f);const canvas=document.createElement("canvas");const scale=Math.min(1,1000/bitmap.width,500/bitmap.height);canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));canvas.getContext("2d").drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();let jpg=canvas.toDataURL("image/jpeg",.72);if(jpg.length>200000)jpg=canvas.toDataURL("image/jpeg",.4);if(jpg.length>200000)throw Error("La portada es demasiado grande.");await change("customize",{group_id:g.id,cover:jpg});}catch(e){status(e.message);}finally{file.value="";}};
  const remove=el("button","Quitar portada","btn secondary");remove.type="button";remove.onclick=()=>change("customize",{group_id:g.id,cover:null});body.append(label,save,cover,remove);
 }
 root.append(body);return root;
}
let calendarOwner=null,calendarBusy=false,calendarDirty=false;
function calendarStatus(message){const node=$("olLeadershipLaunchFeedback");if(node)node.textContent=message;}
function calendarEnabled(enabled){for(const id of ["olLeadershipLaunchFrom","olLeadershipLaunchTo","olLeadershipLaunchSave"]){const n=$(id);if(n)n.disabled=!enabled;}}
function renderLaunchCalendar(calendar=data?.launch_calendar,force=false){if(!admin()||!calendar?.from||!calendar?.to||calendarBusy||(!force&&calendarDirty))return;const from=$("olLeadershipLaunchFrom"),to=$("olLeadershipLaunchTo");if(!from||!to)return;from.value=calendar.from;to.value=calendar.to;calendarOwner=user()?.id;calendarEnabled(true);calendarStatus("Calendario guardado: "+calendar.from+" al "+calendar.to+".");}
async function loadLaunchCalendar(){if(!admin()||calendarBusy)return;const identity=user()?.id;calendarBusy=true;calendarStatus("Consultando calendario guardado…");try{const response=await api("get_launch_calendar");if(user()?.id!==identity||!admin())return;calendarBusy=false;calendarDirty=false;renderLaunchCalendar(response.launch_calendar,true);}catch(e){if(user()?.id===identity){calendarStatus("No se pudo consultar: "+e.message+". Pulsa Consultar calendario guardado.");}}finally{calendarBusy=false;}}
async function saveLaunchCalendar(event){event.preventDefault();if(!admin()||calendarBusy||calendarOwner!==user()?.id)return;const from=$("olLeadershipLaunchFrom").value,to=$("olLeadershipLaunchTo").value;if(!from||!to||from>to){calendarStatus("Selecciona fechas válidas.");return;}const identity=user()?.id;calendarBusy=true;calendarEnabled(false);try{await api("launch_calendar",{from,to});if(user()?.id!==identity||!admin())return;calendarBusy=false;calendarDirty=false;await loadLaunchCalendar();void refresh(true);}catch(e){if(user()?.id===identity)calendarStatus("No se pudo guardar: "+e.message);}finally{calendarBusy=false;if(user()?.id===identity&&calendarOwner===identity)calendarEnabled(true);}}
function renderCustomerLinks(){const target=$("olLeadershipRebateLinks");if(!target)return;target.replaceChildren();const title=el("h4","Vincular clientes de Volumen y Rebates");const clients=data.customers||[],students=data.students||[];target.append(title,el("p","Las cuentas Axi sincronizadas con coincidencia exacta se detectan automáticamente. Solo utiliza este ajuste para resolver identidades pendientes con evidencia; los clientes no identificados no se contabilizan."),el("p",clients.filter(x=>x.student_id).length+" / "+clients.length+" clientes vinculados"));const client=el("select"),student=el("select"),button=el("button","Guardar vinculación","btn secondary");client.append(option("","Selecciona cliente Axi"));for(const [i,x] of clients.entries())client.append(option(String(i),x.customer_name+" · "+x.platform+" · "+x.customer_id+(x.source==="auto"?" · Automático":x.student_id?" · Confirmado":" · Pendiente")));student.append(option("","Sin vincular / quitar vínculo"));for(const s of students)student.append(option(s.id,s.name));client.onchange=()=>{student.value=client.value===""?"":clients[Number(client.value)].student_id||"";};button.type="button";button.onclick=()=>{if(client.value===""){status("Selecciona un cliente.");return;}const x=clients[Number(client.value)];void change("link_customer",{platform:x.platform,customer_id:x.customer_id,student_id:student.value||null});};const a=el("label","Cliente del reporte"),b=el("label","Estudiante del portal");a.append(client);b.append(student);const form=el("div",null,"olLeadForm");form.append(a,b,button);target.append(form);}
function clear(){calendarOwner=null;calendarDirty=false;calendarEnabled(false);calendarStatus("Consultando configuración guardada…");data=null;owner=null;last=0;epoch++;for(const id of ["olLeadershipCards","olLeadershipAdminCards","olLeadershipWelcome","olLeadershipRebateLinks","olLeadershipMembership"])$(id)?.replaceChildren();if($("olLeadershipJoin"))$("olLeadershipJoin").hidden=true;if($("olLeadershipJoinCode"))$("olLeadershipJoinCode").value="";if($("olLeadershipNav"))$("olLeadershipNav").style.display="none";if($("olLeadershipWelcome"))$("olLeadershipWelcome").hidden=true;status("");}
function render(){
 if(!data||owner!==user()?.id)return;
 const groups=data.groups||[],isAdmin=admin(),target=$(isAdmin?"olLeadershipAdminCards":"olLeadershipCards");
 if(!target)return;
 target.replaceChildren();for(const g of groups)target.append(card(g,isAdmin,groups));
 if(!groups.length&&isAdmin)target.append(el("p","No hay grupos. Crea el primero."));
 if(isAdmin){renderLaunchCalendar();renderCustomerLinks();const leader=$("olLeadershipLeader"),parent=$("olLeadershipParent"),old=leader.value,p=parent.value;leader.replaceChildren(option("","Selecciona un estudiante"));const used=new Set(groups.map(g=>g.leader_id));for(const s of data.students||[])if(s.active&&!used.has(s.id))leader.append(option(s.id,s.name));leader.value=old;selectGroups(parent,groups,null,p);}
 else{
 const own=groups.find(g=>g.own),nav=$("olLeadershipNav"),welcome=$("olLeadershipWelcome");
 nav.style.display="";welcome.hidden=false;welcome.replaceChildren();const join=$("olLeadershipJoin"),membership=$("olLeadershipMembership");join.hidden=!data.can_join;membership.replaceChildren();if(data.license_required)membership.append(el("p","Necesitas una licencia vigente para participar."));else if(data.membership){membership.append(el("h3","Mi grupo: "+data.membership.name),el("p","Líder: "+data.membership.leader),el("p",data.membership.linked?"Cuenta identificada automáticamente o confirmada.":"Cuenta Axi pendiente de identificación. Sincroniza tu cuenta en el portal."));}else if(!own)membership.append(el("p","Introduce el código de tu líder para unirte."));
 {const button=el("button",own?own.name+" · "+own.stage+" — Ver mi grupo":data.membership?"Mi grupo: "+data.membership.name:"OLFX Leadership — Unirme a un grupo","btn secondary");button.type="button";button.onclick=()=>window.showPage("olLeadershipPage",nav);welcome.append(button);}
 }
 status("Última importación o actualización de Volumen y Rebates: "+date(data.last_sync)+". Métrica interna; no es rentabilidad.");
}
async function refresh(force=false){
 const u=user();if(!u||$("portal")?.classList.contains("hidden")){if(owner)clear();return;}
 if(owner!==u.id){clear();owner=u.id;}
 if(busy||(!force&&(Date.now()-last<60000||document.activeElement?.closest(".olLeadPage")||document.querySelector(".olLeadCalendar[open]"))))return;
 busy=true;const generation=epoch;last=Date.now();try{const d=await api("list");if(generation!==epoch||user()?.id!==u.id)return;data=d;render();}catch(e){if(generation===epoch){status(e.message);}}finally{busy=false;}
}
function init(){
 $("olLeadershipLaunchForm")?.addEventListener("submit",saveLaunchCalendar);
 $("olLeadershipLaunchReload")?.addEventListener("click",()=>{void loadLaunchCalendar();});
 for(const id of ["olLeadershipLaunchFrom","olLeadershipLaunchTo"])$(id)?.addEventListener("input",()=>{calendarDirty=true;});
 $("olLeadershipJoin")?.addEventListener("submit",e=>{e.preventDefault();if(admin())return;const code=$("olLeadershipJoinCode").value.trim().toLowerCase();if(!code)return;void change("join",{code});});
 $("olLeadershipForm")?.addEventListener("submit",e=>{e.preventDefault();if(!admin())return;const form=e.currentTarget;void change("create",{name:$("olLeadershipName").value,leader_id:$("olLeadershipLeader").value,parent_id:$("olLeadershipParent").value||null});});
 for(const id of ["olLeadershipRefresh","olLeadershipAdminRefresh"])$(id)?.addEventListener("click",()=>refresh(true));
 window.olfxLeadership={refresh:()=>{if(admin()&&!calendarDirty)void loadLaunchCalendar();return refresh(true);}};
 window.addEventListener("olon:pagechange",e=>{if(e.detail?.id==="olLeadershipPage")void refresh(true);});
 const portal=$("portal");if(portal)new MutationObserver(()=>{if(portal.classList.contains("hidden"))clear();else if(!admin())void refresh();}).observe(portal,{attributes:true,attributeFilter:["class"]});
 setInterval(()=>{if(!user()||portal?.classList.contains("hidden")){if(owner)clear();return;}if(admin()&&window.olonAdminSections?.current?.()==="olLeadershipAdminBlock"&&calendarOwner!==user()?.id&&!calendarBusy)void loadLaunchCalendar();if(!admin()||window.olonAdminSections?.current?.()==="olLeadershipAdminBlock")void refresh();},15000);
 if(!admin())void refresh();
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();
