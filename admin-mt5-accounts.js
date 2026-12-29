/* Administrator directory: masked identities only, using authenticated server actions. */
(() => {
  "use strict";
  const $=id=>document.getElementById(id), root=$("adminMt5AccountsBlock");
  if(!root)return;
  const allowed=()=>typeof currentUser!=="undefined"&&currentUser?.status==="active"&&typeof isAdminUser==="function"&&isAdminUser(currentUser);
  const owner=()=>allowed()?currentUser.id:null;
  const text=(tag,value,cls)=>{const e=document.createElement(tag);e.textContent=String(value??"—");if(cls)e.className=cls;return e;};
  const norm=v=>String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  const date=v=>v&&Number.isFinite(Date.parse(v))?new Date(v).toLocaleString("es-PR",{timeZone:"America/Puerto_Rico",dateStyle:"short",timeStyle:"short"}):"Sin sincronizar";
  let accounts=[],selected=null,loading=false,working=false,generation=0,historyGeneration=0,historyPage=0,historyTotal=0,historyLoading=false;
  let lastAttempt=-Infinity,refreshFailures=0;
  const expandedStudents=new Set();
  const refreshDelay=()=>refreshFailures?Math.min(60000,15000*2**Math.min(2,refreshFailures)):accounts.some(a=>["registered","waiting"].includes(a.status))?5000:15000;
  const labels={active:"Conectada",waiting:"En espera / sincronizando",registered:"Sin verificar",error:"Error de conexión",revoked:"Desconectada"};
  const visible=()=>allowed()&&!document.hidden&&!root.closest("[hidden],.hidden")&&root.getClientRects().length>0;
  const linked=a=>a.status!=="revoked";
  const attention=a=>!!a.last_error||["registered","error"].includes(a.status);
  const state=a=>a.last_error&&a.status==="active"?"Conectada · con aviso":labels[a.status]||"Sin verificar";
  function feedback(message,error=false){$("amtFeedback").textContent=message;$("amtFeedback").dataset.error=String(error);}
  async function invoke(body){
    if(!allowed())throw Error("Solo el administrador puede consultar estas cuentas.");
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),22000);
    try{
      const {data,error}=await supabaseClient.functions.invoke("olon-own-connect",{body,signal:controller.signal});
      if(error){let detail=data?.error;try{detail=detail||(await error.context?.clone?.().json())?.error;}catch{}throw Error(detail||"No se pudo completar la solicitud. Actualiza e intenta nuevamente.");}
      if(data?.error)throw Error(data.error);
      return data;
    }finally{clearTimeout(timer);}
  }
  function empty(body,message,cols){const tr=text("tr",""),td=text("td",message);td.colSpan=cols;tr.append(td);body.replaceChildren(tr);}
  function paint(){
    if(!allowed())return;
    const connected=accounts.filter(linked);
    $("amtStudents").textContent=new Set(connected.map(a=>a.student_id)).size;
    $("amtAccounts").textContent=connected.length;
    $("amtActive").textContent=connected.filter(a=>a.status==="active"&&!a.last_error).length;
    $("amtPending").textContent=connected.filter(a=>a.status!=="active"||!!a.last_error).length;
    const query=norm($("amtSearch").value),filter=$("amtFilter").value;
    const list=accounts.filter(a=>(filter==="all"||(filter==="linked"?linked(a):filter==="attention"?linked(a)&&(attention(a)||a.status==="waiting"):a.status===filter))&&norm([a.student?.full_name,a.student?.email,a.login_masked,a.broker_server,a.student_id].join(" ")).includes(query));
    list.sort((a,b)=>(Date.parse(b.created_at)||0)-(Date.parse(a.created_at)||0)||String(a.id).localeCompare(String(b.id)));
    const body=$("amtRows");body.replaceChildren();
    const grouped=new Map();
    for(const a of list){const key=a.student_id||a.id;if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(a);}
    const sorted=[...grouped.entries()].sort(([,a],[,b])=>(a[0].student?.full_name||"").localeCompare(b[0].student?.full_name||"","es",{sensitivity:"base"}));
    for(const [key,matches] of sorted){
      const all=accounts.filter(a=>(a.student_id||a.id)===key),multi=all.length>1;
      if(multi){
        const tr=document.createElement("tr"),a=matches[0],open=expandedStudents.has(key)||!!query||filter!=="linked"&&filter!=="all";
        tr.dataset.studentGroup=key;
        const student=text("td",""),toggle=text("button",(open?"▾ ":"▸ ")+(a.student?.full_name||"Estudiante"),"btn secondary");
        toggle.type="button";toggle.dataset.expandStudent=key;toggle.setAttribute("aria-expanded",String(open));toggle.disabled=!!query||filter!=="linked"&&filter!=="all";
        student.append(toggle,text("small",a.student?.email||""));
        const ready=all.filter(a=>a.status==="active"&&!a.last_error).length;
        const action=text("td",""),sync=text("button","Sincronizar todas","btn secondary");
        sync.type="button";sync.dataset.syncStudent=key;sync.disabled=working||!all.some(a=>!["waiting","revoked"].includes(a.status));action.append(sync);
        tr.append(student,text("td",all.length+" cuentas MT5"),text("td","Varios / ver detalle"),text("td",ready+"/"+all.length+" conectadas"),text("td","Ver cuentas"),action);body.append(tr);
        if(!open)continue;
      }
      for(const a of matches){
      const tr=document.createElement("tr");tr.dataset.selected=String(a.id===selected);
      const student=text("td","");student.append(text("strong",multi?"↳ Cuenta individual":a.student?.full_name||"Estudiante no disponible"),text("small",multi?"":a.student?.email||"Correo no disponible"));
      const account=text("td","");account.append(text("strong",a.login_masked));if(a.is_primary)account.append(text("small","Principal","amtPrimary"));
      if(a.created_at)account.append(text("small","Registro · "+date(a.created_at)));
      const status=text("td","");status.append(text("span",state(a),"amtBadge "+(attention(a)?"warning":a.status)));
      const action=text("td","");const button=text("button","Ver detalle","btn");button.type="button";button.dataset.accountId=a.id;button.setAttribute("aria-label","Ver detalle de "+(a.student?.full_name||"estudiante")+" · "+a.login_masked);button.setAttribute("aria-expanded",String(a.id===selected));action.append(button);
      const remove=text("button","Eliminar","btn secondary amtDelete");remove.type="button";remove.dataset.deleteAccountId=a.id;remove.disabled=working;remove.setAttribute("aria-label","Eliminar cuenta "+a.login_masked+" de "+(a.student?.full_name||"estudiante"));action.append(remove);
      tr.append(student,account,text("td",a.broker_server),status,text("td",date(a.last_sync_at)),action);body.append(tr);
      }
    }
    if(!list.length)empty(body,accounts.length?"No hay cuentas que coincidan con estos filtros.":"Todavía no hay cuentas MT5 registradas.",6);
  }
  function detail(id,focus=false,preserveHistory=false){
    const a=accounts.find(x=>x.id===id),keepHistory=preserveHistory&&!!a&&selected===a.id;
    selected=a?.id||null;
    if(!keepHistory){historyGeneration++;historyLoading=false;$("amtHistoryPanel").hidden=true;$("amtHistoryRows").replaceChildren();}
    $("amtDetail").hidden=!a;
    if(!a)return;
    $("amtDetailTitle").textContent="Detalle de la cuenta · "+a.login_masked;
    const dl=$("amtDetails");dl.replaceChildren();
    for(const [key,value] of [["Estudiante",a.student?.full_name],["Correo",a.student?.email],["Plataforma","MetaTrader 5"],["Servidor",a.broker_server],["Estado",state(a)],["Cuenta principal",a.is_primary?"Sí":"No"],["Registro (PR)",a.created_at?date(a.created_at):"No disponible"],["Última sincronización (PR)",date(a.last_sync_at)]]){const pair=document.createElement("div");pair.append(text("dt",key),text("dd",value));dl.append(pair);}
    $("amtError").textContent=a.last_error?"Último aviso: "+a.last_error:"";
    $("amtRetry").disabled=working||a.status==="revoked"||a.status==="waiting";
    $("amtRetry").textContent=a.status==="waiting"?"Sincronización solicitada":"Reintentar conexión";
    $("amtDelete").disabled=working;
    $("amtStudent").disabled=!a.student;
    paint();if(focus)$("amtDetailTitle").focus();
  }
  async function refresh({automatic=false}={}){
    if(!allowed()||loading||(automatic&&(!visible()||working||historyLoading)))return;
    const user=owner(),ticket=++generation;loading=true;lastAttempt=performance.now();$("amtRefresh").disabled=true;
    if(!automatic)feedback("Consultando cuentas MT5…");
    try{
      const all=[];let page=0,total=0;
      do{
        const data=await invoke({action:"admin-accounts",page});
        if(ticket!==generation||owner()!==user)return;
        if(!Array.isArray(data?.accounts)||!Number.isFinite(data.total))throw Error("La respuesta no contiene una lista válida de cuentas.");
        all.push(...data.accounts);total=data.total;page++;
        if(!data.accounts.length&&all.length<total)throw Error("El listado cambió durante la consulta. Actualiza nuevamente.");
      }while(all.length<total);
      const next=[...new Map(all.filter(a=>a.platform==="mt5"&&a.status!=="revoked"&&!a.admin_deleted_at).map(a=>[a.id,a])).values()];
      const changed=JSON.stringify(next)!==JSON.stringify(accounts);
      accounts=next;refreshFailures=0;
      if(changed||!automatic){
        const focused=document.activeElement;
        const focusedId=focused?.dataset?.accountId||focused?.dataset?.deleteAccountId;
        const focusedDelete=!!focused?.dataset?.deleteAccountId;
        detail(selected,false,true);if(!selected)paint();
        if(automatic&&focusedId){
          const field=focusedDelete?"deleteAccountId":"accountId";
          [...$("amtRows").querySelectorAll("button")].find(b=>b.dataset[field]===focusedId)?.focus({preventScroll:true});
        }
      }
      const count=accounts.filter(linked).length;
      feedback(count+" vinculadas · "+(accounts.length-count)+" desconectadas · actualizado "+date(new Date().toISOString())+" (PR)");
    }catch(e){if(ticket===generation&&owner()===user){refreshFailures=Math.min(2,refreshFailures+1);lastAttempt=performance.now();feedback((accounts.length?"Mostrando última consulta. ":"")+e.message,true);}}
    finally{if(ticket===generation){loading=false;$("amtRefresh").disabled=false;}}
  }
  async function history(page=0){
    const a=accounts.find(x=>x.id===selected);if(!a||!allowed()||historyLoading)return;
    const user=owner(),ticket=++historyGeneration,id=a.id;
    historyLoading=true;$("amtHistoryPanel").hidden=false;
    $("amtPrev").disabled=true;$("amtNext").disabled=true;$("amtHistoryCount").textContent="Consultando historial…";
    empty($("amtHistoryRows"),"Consultando operaciones de esta cuenta…",6);
    try{
      const data=await invoke({action:"admin-account-history",accountId:id,page});
      if(ticket!==historyGeneration||selected!==id||owner()!==user)return;
      if(!Array.isArray(data?.deals))throw Error("Historial no disponible.");
      historyPage=data.page;historyTotal=data.total;const rows=$("amtHistoryRows");rows.replaceChildren();
      for(const d of data.deals){
        const tr=document.createElement("tr"),net=[d.profit,d.commission,d.swap,d.fee].reduce((n,v)=>n+Number(v||0),0);
        tr.append(text("td",date(d.occurred_at)),text("td",d.deal_id),text("td",String(d.deal_type).replace("DEAL_TYPE_","")),text("td",d.symbol||"—"),text("td",d.volume),text("td",net.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})));rows.append(tr);
      }
      if(!data.deals.length)empty(rows,"Esta cuenta todavía no tiene movimientos sincronizados.",6);
      $("amtHistoryCount").textContent=historyTotal?"Página "+(historyPage+1)+" · "+historyTotal+" movimientos":"Sin movimientos";
      $("amtPrev").disabled=historyPage===0;$("amtNext").disabled=(historyPage+1)*data.pageSize>=historyTotal;
    }catch(e){if(ticket===historyGeneration&&owner()===user){empty($("amtHistoryRows"),e.message,6);$("amtHistoryCount").textContent="No se pudo cargar el historial";}}
    finally{if(ticket===historyGeneration)historyLoading=false;}
  }
  $("amtSearch").addEventListener("input",paint);$("amtFilter").addEventListener("change",paint);
  $("amtRefresh").addEventListener("click",()=>void refresh());
  async function syncStudent(key){
    if(!allowed()||working)return;
    const targets=accounts.filter(a=>(a.student_id||a.id)===key&&!["waiting","revoked"].includes(a.status));
    if(!targets.length)return;
    const user=owner();working=true;paint();
    let sent=0;const failures=[];
    try{
      for(const a of targets){
        if(owner()!==user)break;
        try{await invoke({action:"admin-retry-sync",accountId:a.id});if(owner()!==user)break;a.status="waiting";sent++;}
        catch(e){failures.push(a.login_masked+": "+e.message);}
      }
      if(owner()===user)feedback(sent+" de "+targets.length+" solicitudes aceptadas."+ (failures.length?" "+failures.join(" · "):" El agente debe confirmar cada sincronización."),failures.length>0);
    }finally{working=false;if(owner()===user){detail(selected,false,true);paint();}}
  }
  $("amtRows").addEventListener("click",e=>{const toggle=e.target.closest("[data-expand-student]");if(toggle&&allowed()){const key=toggle.dataset.expandStudent;if(expandedStudents.has(key))expandedStudents.delete(key);else expandedStudents.add(key);paint();return;}const sync=e.target.closest("[data-sync-student]");if(sync&&allowed()){void syncStudent(sync.dataset.syncStudent);return;}const remove=e.target.closest("[data-delete-account-id]");if(remove&&allowed()&&!working){detail(remove.dataset.deleteAccountId);$("amtDelete").click();return;}const button=e.target.closest("[data-account-id]");if(button&&allowed())detail(button.dataset.accountId,true);});
  $("amtHistory").addEventListener("click",()=>void history());
  $("amtPrev").addEventListener("click",()=>void history(Math.max(0,historyPage-1)));
  $("amtNext").addEventListener("click",()=>void history(historyPage+1));
  $("amtStudent").addEventListener("click",()=>{
    if(!allowed())return;const a=accounts.find(x=>x.id===selected);if(!a)return;
    $("adminSearch").value=a.student?.email||a.student?.full_name||"";$("adminStatusFilter").value="all";
    window.olonAdmin?.render?.();window.olonAdminSections?.open?.("adminStudentsBlock",{focus:true});
  });
  $("amtRetry").addEventListener("click",async()=>{
    if(!allowed()||working)return;const a=accounts.find(x=>x.id===selected);if(!a||["revoked","waiting"].includes(a.status))return;
    const user=owner();working=true;detail(selected);
    try{await invoke({action:"admin-retry-sync",accountId:a.id});if(owner()!==user)return;a.status="waiting";a.last_error=null;detail(selected);feedback("Solicitud enviada al agente Windows para "+a.login_masked+". Actualiza estados para comprobar el resultado.");}
    catch(e){if(owner()===user)feedback(e.message,true);}
    finally{working=false;if(owner()===user)detail(selected);}
  });
  $("amtDelete").addEventListener("click",async()=>{
    if(!allowed()||working)return;
    const a=accounts.find(x=>x.id===selected);if(!a)return;
    if(!window.confirm("¿Eliminar la conexión MT5 "+a.login_masked+" · "+a.broker_server+" de "+(a.student?.full_name||"este estudiante")+"? El estudiante podrá conectarla nuevamente. Su historial se conservará."))return;
    const user=owner();working=true;detail(selected);
    try{
      await invoke({action:"admin-delete-account",accountId:a.id});
      if(owner()!==user)return;
      accounts=accounts.filter(x=>x.id!==a.id);
      detail(null);paint();window.olonMtRecords?.invalidate?.();
      await refresh();
      if(owner()===user)feedback("Cuenta eliminada. El estudiante ya puede conectarla nuevamente. Su historial se conserva.");
    }catch(e){if(owner()===user)feedback(e.message,true);}
    finally{working=false;if(owner()===user)detail(selected);}
  });
  // The server action validates admin privileges; refresh only the visible directory.
  window.olonAdminMt5={activate:()=>refresh(),openStudent:(studentId)=>{if(!allowed())return;expandedStudents.add(studentId);$("amtSearch").value=studentId;$("amtFilter").value="linked";paint();window.olonAdminSections?.open?.("adminMt5AccountsBlock",{focus:true});void refresh();}};
  const pollIfDue=()=>{if(visible()&&performance.now()-lastAttempt>=refreshDelay())void refresh({automatic:true});};
  // Fast feedback for registrations; back off on errors and never poll hidden views.
  setInterval(pollIfDue,5000);
  document.addEventListener("visibilitychange",pollIfDue);
  new MutationObserver(()=>{
    if(allowed())return;
    generation++;historyGeneration++;loading=false;historyLoading=false;accounts=[];selected=null;expandedStudents.clear();lastAttempt=-Infinity;refreshFailures=0;
    $("amtRows").replaceChildren();$("amtDetails").replaceChildren();$("amtHistoryRows").replaceChildren();$("amtDetail").hidden=true;
    $("amtRefresh").disabled=false;for(const id of ["amtStudents","amtAccounts","amtActive","amtPending"])$(id).textContent="—";
    $("amtFilter").value="linked";$("amtSearch").value="";
    feedback("Abre esta sección para consultar las cuentas.");
  }).observe($("portal"),{attributes:true,attributeFilter:["class"]});
})();
