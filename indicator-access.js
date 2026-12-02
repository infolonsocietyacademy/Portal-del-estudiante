/* Access is confirmed manually or by the installed browser companion after verification. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const student = $('indicatorAccessCard'), admin = $('adminIndicatorBlock');
  if (!student || !admin) return;
  const table = 'olon_indicator_requests';
  const link = 'https://www.tradingview.com/script/eREVvTkW-OLFX-MARKET-ANALYZER-V1-7/';
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const date = v => v ? new Date(v).toLocaleString('es-PR', {timeZone:'America/Puerto_Rico',dateStyle:'medium',timeStyle:'short'}) + ' PR' : '—';
  const calendarDay = (offset=0) => {
    const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Puerto_Rico',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
    const part=name=>parts.find(p=>p.type===name).value;
    const day=new Date(part('year')+'-'+part('month')+'-'+part('day')+'T12:00:00Z');
    day.setUTCDate(day.getUTCDate()+offset);return day.toISOString().slice(0,10);
  };
  const calendarDate = value => new Date(value+'T12:00:00-04:00').toLocaleDateString('es-PR',{timeZone:'America/Puerto_Rico',dateStyle:'long'});
  const expiryText = r => r.expires_on ? calendarDate(r.expires_on)+' · hasta las 11:59 p. m. PR' : date(r.expires_at);
  const expired = r => ['active','approved'].includes(r.status) && !!r.expires_at && new Date(r.expires_at).getTime() <= Date.now();
  const label = r => expired(r) ? 'Vencido' : ({pending:'Solicitud pendiente',approved:'Aprobado · activación pendiente',active:'Activo · verificado',rejected:'Solicitud rechazada',revoked:'Acceso revocado'}[r.status]);
  let revision = 0, rows = [], busy = false, owner = null, authIdentity=null, recovering=false, lastRecovery=0;
  const syncStates=new Map(),removeConfirmations=new Set();
  const currentConnector=info=>Number(info?.version?.split('.')[0])>1 || (Number(info?.version?.split('.')[0])===1&&Number(info?.version?.split('.')[1])>=2);
  const phases={connecting:'Validando conexión',opening:'Abriendo TradingView',locating:'Buscando usuario',saving:'Guardando vencimiento',removing:'Eliminando acceso en TradingView',verifying:'Verificando permiso guardado',confirming:'Confirmando en el portal'};
  const isAdmin = () => typeof currentUser !== 'undefined' && currentUser?.status === 'active' && typeof isAdminUser === 'function' && isAdminUser(currentUser);
  const visible = el => !!el && !el.hidden && !el.closest('.hidden,[hidden]');
  function feedback(id, message, error=false) {
    const el=$(id); el.textContent=message; el.classList.toggle('error',error);
  }
  function reset() {
    revision++; owner=null; rows=[];syncStates.clear();removeConfirmations.clear();lastRecovery=0;
    $('indicatorRequestForm').hidden=true;
    $('indicatorRequestStatus').textContent='Inicia sesión para solicitar acceso.';
    $('indicatorRequestDetails').textContent='';
    $('indicatorAdminList').replaceChildren();
    feedback('indicatorAdminFeedback',''); feedback('indicatorRequestFeedback','');
  }
  async function identity() {
    const {data,error}=await supabaseClient.auth.getUser();
    if(error || !data?.user) throw new Error('Inicia sesión nuevamente.');
    if(!authIdentity)authIdentity=data.user.id;
    return data.user.id;
  }
  async function loadStudent() {
    const version=++revision;
    $('indicatorRequestForm').hidden=true;
    $('indicatorRequestStatus').textContent='Consultando solicitud…';
    try {
      const id=await identity();
      const {data,error}=await supabaseClient.from(table).select('*').eq('user_id',id).order('created_at',{ascending:false});
      if(version!==revision)return;
      if(error)throw error;
      owner=id;
      // A pending renewal must not hide an existing valid or approved request.
      const r=data.find(r=>r.status==='active'&&!expired(r)) || data.find(r=>r.status==='approved'&&!expired(r)) || data[0];
      $('indicatorRequestStatus').textContent=r?label(r):'Solicita tu indicador';
      $('indicatorRequestDetails').textContent=r ? '@'+r.tradingview_username+(r.expires_at?' · Vence: '+expiryText(r):'') : 'Escribe tu usuario exacto de TradingView para que administración revise tu solicitud.';
      $('indicatorRequestForm').hidden=!!r && ['pending','approved','active'].includes(r.status) && !expired(r);
      $('indicatorUsername').value=r?.tradingview_username||'';
    } catch(e) {
      if(version===revision){owner=null; $('indicatorRequestStatus').textContent='No se pudo consultar el acceso';feedback('indicatorRequestFeedback',e.message,true);}
    }
  }
  $('indicatorRequestForm').addEventListener('submit',async e=>{
    e.preventDefault(); if(busy || !owner)return;
    const username=$('indicatorUsername').value.trim().replace(/^@/,'');
    if(!/^[A-Za-z0-9_-]{3,30}$/.test(username)){feedback('indicatorRequestFeedback','Escribe solo tu usuario de TradingView, sin enlaces ni espacios.',true);return;}
    busy=true; $('indicatorSubmit').disabled=true;
    const version=revision;
    try {
      const id=await identity(); if(id!==owner || version!==revision)return;
      const {error}=await supabaseClient.from(table).insert({user_id:id,tradingview_username:username});
      if(error)throw error;
      if(version!==revision)return;
      feedback('indicatorRequestFeedback','Solicitud enviada. Puedes consultar aquí su estado.');
      await loadStudent();
    } catch(e) {if(version===revision)feedback('indicatorRequestFeedback',e.code==='23505'?'Ya tienes una solicitud pendiente. Actualiza el estado.':e.message,true);}
    finally {busy=false;$('indicatorSubmit').disabled=false;}
  });
  $('indicatorRefresh').addEventListener('click',()=>void loadStudent());
  const searchKey=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'').replace(/(.)\1+/g,'$1');
  function renderAdmin() {
    const filter=$('indicatorAdminFilter').value, query=searchKey($('indicatorAdminSearch').value);
    const list=rows.filter(r=>(filter==='all' || (filter==='expired'?expired(r):r.status===filter&&!expired(r))) && [r.tradingview_username,r.profiles?.full_name,r.profiles?.email].some(v=>searchKey(v).includes(query)));
    const pendingCount=rows.filter(r=>r.status==='pending').length;
    const approvedCount=rows.filter(r=>r.status==='approved'&&!expired(r)).length;
    const activeCount=rows.filter(r=>r.status==='active'&&!expired(r)).length;
    const totalText=rows.length+' '+(rows.length===1?'solicitud':'solicitudes');
    $('indicatorAdminCount').textContent=totalText+' · '+pendingCount+' pendientes · '+approvedCount+' por activar';
    if($('indicatorShowApproved'))$('indicatorShowApproved').textContent='Por activar ('+approvedCount+')';
    if($('indicatorShowActive'))$('indicatorShowActive').textContent='Activos ('+activeCount+')';
    $('indicatorAdminList').innerHTML=list.length?list.map(r=>{
      const sync=syncStates.get(r.id),running=sync&&sync.phase!=='error';
      const selectedDate=sync?.expiresOn||r.expires_on||calendarDay(r.days||7);
      const editor='<label>Fecha de vencimiento<input type="date" data-expiry="'+r.id+'" min="'+calendarDay()+'" max="'+calendarDay(3650)+'" value="'+selectedDate+'" required></label>';
      const connect='<button type="button" class="btn" data-action="grant" data-id="'+r.id+'">'+(running?'Sincronizando…':'Guardar y sincronizar con TradingView')+'</button>';
      let manual='';
      if(r.status==='pending')manual='<button type="button" class="btn secondary" data-action="approved" data-id="'+r.id+'">Solo aprobar en el portal</button><button type="button" class="btn secondary" data-action="rejected" data-id="'+r.id+'">Rechazar</button>';
      if(r.status==='approved')manual='<button type="button" class="btn secondary" data-action="expiry" data-id="'+r.id+'">Guardar solo en el portal</button><label class="indicatorConfirmation"><input type="checkbox" data-confirm="'+r.id+'"> Ya configuré el acceso en TradingView hasta '+esc(calendarDate(selectedDate))+' inclusive</label><button type="button" class="btn secondary" data-action="active" data-id="'+r.id+'">Confirmar activación manual</button><button type="button" class="btn secondary" data-action="rejected" data-id="'+r.id+'">Cancelar aprobación</button>';
      if(r.status==='active')manual='<label class="indicatorConfirmation"><input type="checkbox" data-confirm="'+r.id+'"> Retiré o verifiqué el vencimiento del permiso en TradingView</label><button type="button" class="btn secondary" data-action="revoked" data-id="'+r.id+'">Registrar cierre del acceso</button>';
      const removal=['active','approved'].includes(r.status)?(removeConfirmations.has(r.id)?'<div class="indicatorRemoveConfirm" role="group" aria-label="Confirmar eliminación de acceso"><p>¿Eliminar el acceso al indicador de <strong>@'+esc(r.tradingview_username)+'</strong>? Se retirará de TradingView. Su cuenta de estudiante y el historial se conservan.</p><button type="button" class="btn indicatorRemoveButton" data-action="remove-confirm" data-id="'+r.id+'">Sí, eliminar acceso</button><button type="button" class="btn secondary" data-action="remove-cancel" data-id="'+r.id+'">Cancelar</button></div>':'<button type="button" class="btn secondary indicatorRemoveButton" data-action="remove" data-id="'+r.id+'">Eliminar acceso</button>'):'';
      const actions=['pending','approved','active'].includes(r.status)?editor+connect+'<details class="indicatorManualActions"><summary>Gestión manual</summary>'+manual+'</details>'+removal:'';
      return '<article class="indicatorAdminRow" aria-busy="'+!!running+'"><div><h4>'+esc(r.profiles?.full_name||'Estudiante')+'</h4><p>'+esc(r.profiles?.email||'')+'</p><p class="indicatorUsername">@'+esc(r.tradingview_username)+'</p><button type="button" class="btn secondary" data-copy="'+r.id+'">Copiar usuario</button></div><div><strong class="indicatorBadge '+(running?'isSyncing':r.status==='active'?'isVerified':sync?.phase==='error'?'isError':'isWaiting')+'">'+esc(running?'Sincronizando con TradingView':r.status==='active'?label(r):sync?.phase==='error'?'Requiere revisión':label(r))+'</strong>'+(running||sync?.phase==='error'?'<p class="indicatorSyncDetail" role="status">'+esc(sync.message||phases[sync.phase]||'')+'</p>':'')+(r.status==='active'&&r.activated_at?'<p class="indicatorVerifiedAt">Verificado: '+esc(date(r.activated_at))+'</p>':'')+'<p>Solicitud: '+esc(date(r.created_at))+'</p>'+(r.expires_at?'<p>Vencimiento: '+esc(expiryText(r))+'</p>':'')+'</div><div class="indicatorAdminActions">'+actions+'</div></article>';
    }).join(''):'<p>'+(rows.length?'No hay coincidencias con esta búsqueda o filtro. Hay '+totalText+' registrada'+(rows.length===1?'':'s')+'.':'Todavía no hay solicitudes registradas.')+'</p>'+(rows.length?'<button type="button" class="btn secondary" data-reset-indicator-filters>Mostrar todas las solicitudes</button>':'');
    if(busy)$('indicatorAdminList').querySelectorAll('button,input').forEach(el=>{el.disabled=true;});
  }
  async function loadAdmin(force=false) {
    if(!isAdmin()||(busy&&!force))return;
    const version=revision;
    feedback('indicatorAdminFeedback','Consultando solicitudes…');
    try {
      await identity();
      const {data,error}=await supabaseClient.from(table).select('*,profiles!olon_indicator_requests_user_id_fkey(full_name,email)').order('created_at',{ascending:false}).limit(1000);
      if(version!==revision || !isAdmin())return;
      if(error)throw error;
      rows=data;renderAdmin();void checkBridge();feedback('indicatorAdminFeedback',data.length===1000?'Se muestran las 1,000 solicitudes más recientes.':'');
    }catch(e){if(version===revision)feedback('indicatorAdminFeedback',e.message,true);}
  }
  async function checkBridge(forceRecovery=false){
    const status=$('indicatorBridgeStatus');if(!status||!isAdmin())return;
    try{
      if(!window.olfxTradingViewBridge)throw new Error('not installed');
      const info=await window.olfxTradingViewBridge.ping();
      if(!currentConnector(info)){status.textContent='Actualiza OLFX TradingView Connect a 1.2 · descarga, reemplaza los archivos y pulsa Reload en la extensión';return;}
      status.textContent='Conector 1.2 listo · activar, actualizar y eliminar accesos verificados';
      void recoverCompletedRequests(forceRecovery);
    }catch{status.textContent='Conector sin instalar · descarga la extensión y recarga el portal';}
  }
  $('indicatorBridgeCheck')?.addEventListener('click',()=>void checkBridge(true));
  async function recoverCompletedRequests(force=false){
    if(busy||recovering||(!force&&Date.now()-lastRecovery<30000)||!window.olfxTradingViewBridge?.recover)return;
    const candidates=rows.filter(r=>['active','approved'].includes(r.status)).slice(0,20);
    if(!candidates.length)return;
    recovering=true;lastRecovery=Date.now();const version=revision;let recovered=false;
    try{
      const actor=await identity();const {data}=await supabaseClient.auth.getSession();
      const token=data?.session?.access_token;if(!token)return;
      for(const r of candidates){
        if(busy||version!==revision||!isAdmin())break;
        const removal=await window.olfxTradingViewBridge.recoverRemoval?.(r.id,token);
        if(removal?.verified===true&&removal.removed===true&&removal.action==='revoke'&&removal.requestId===r.id&&removal.username===r.tradingview_username){
          if(busy||version!==revision||await identity()!==actor)break;
          const {error}=await finalizeRemoval(r,removal);if(error)throw error;
          recovered=true;syncStates.delete(r.id);continue;
        }
        if(r.status!=='approved'||!r.expires_on||expired(r))continue;
        const receipt=await window.olfxTradingViewBridge.recover(r.id,token);
        if(receipt.verified!==true||receipt.requestId!==r.id||receipt.username!==r.tradingview_username||receipt.expiresOn!==r.expires_on)continue;
        if(busy||version!==revision||await identity()!==actor)break;
        const {data:saved,error}=await supabaseClient.from(table).update({status:'active'}).eq('id',r.id).eq('status','approved').eq('expires_on',r.expires_on).select('id');
        if(!error&&saved?.length){recovered=true;syncStates.delete(r.id);}
      }
      if(recovered&&version===revision){await loadAdmin();feedback('indicatorAdminFeedback','Confirmación recuperada de TradingView. Los accesos ya muestran el estado verificado.');}
    }catch{/* A failed recovery never invents a grant or blocks normal administration. */}
    finally{recovering=false;}
  }
  function setSync(id,phase,message,expiresOn){
    if(syncStates.get(id)?.phase===phase)return;
    syncStates.set(id,{phase,message:message||phases[phase],expiresOn});renderAdmin();
  }

  async function activateInTradingView(r,button){
    const input=$('indicatorAdminList').querySelector('[data-expiry="'+r.id+'"]');
    const selected=input?.value;
    if(!input?.checkValidity()||!selected||selected<calendarDay()||selected>calendarDay(3650)){
      feedback('indicatorAdminFeedback','Selecciona una fecha de vencimiento válida, desde hoy.',true);return;
    }
    busy=true;button.disabled=true;const version=revision;setSync(r.id,'connecting',null,selected);
    let note='',failure=false;
    try{
      if(!window.olfxTradingViewBridge)throw new Error('Instala OLFX TradingView Connect y recarga el portal para activar desde este botón.');
      const connector=await window.olfxTradingViewBridge.ping();
      if(!currentConnector(connector))throw new Error('Actualiza la extensión a 1.2 para sincronizar los accesos. Reemplaza sus archivos y pulsa Reload.');
      const actor=await identity();
      const {data:session,error:sessionError}=await supabaseClient.auth.getSession();
      if(sessionError||!session?.session?.access_token)throw new Error('Inicia sesión nuevamente en el portal.');
      if(version!==revision||!isAdmin())return;
      if(r.status!=='approved'||r.expires_on!==selected){
        const {data,error}=await supabaseClient.from(table).update({status:'approved',expires_on:selected}).eq('id',r.id).eq('status',r.status).select('id');
        if(error)throw error;if(!data?.length)throw new Error('La solicitud cambió. Actualiza la lista.');
      }
      if(version!==revision||!isAdmin())return;
      feedback('indicatorAdminFeedback','Sincronizando en TradingView el usuario @'+r.tradingview_username+' hasta '+calendarDate(selected)+'. Mantén abiertas ambas pestañas.');
      setSync(r.id,'opening',null,selected);
      const verified=await window.olfxTradingViewBridge.grant(r.id,session.session.access_token,phase=>{if(version===revision&&phases[phase])setSync(r.id,phase,null,selected);});
      if(version!==revision||!isAdmin()||await identity()!==actor)return;
      if(verified.verified!==true||verified.requestId!==r.id||verified.username!==r.tradingview_username||verified.expiresOn!==selected)throw new Error('TradingView no confirmó el usuario y el vencimiento exactos. El acceso sigue pendiente de activación.');
      setSync(r.id,'confirming',null,selected);
      const {data,error}=await supabaseClient.from(table).update({status:'active'}).eq('id',r.id).eq('status','approved').eq('expires_on',selected).select('id');
      if(error)throw error;if(!data?.length)throw new Error('El permiso se verificó en TradingView, pero la solicitud cambió en el portal. Actualiza y revisa su estado.');
      syncStates.delete(r.id);
      note='Sincronizado y verificado en Manage access de TradingView: @'+r.tradingview_username+' hasta '+calendarDate(selected)+'.';
    }catch(e){note=e.message||'No se pudo verificar el acceso. Revisa la pestaña de TradingView.';failure=true;syncStates.set(r.id,{phase:'error',message:note,expiresOn:selected});}
    finally{
      busy=false;button.disabled=false;
      if(version===revision&&isAdmin()){await loadAdmin();feedback('indicatorAdminFeedback',note,failure);}
    }
  }
  async function finalizeRemoval(r,proof){
    return supabaseClient.rpc('olon_finalize_indicator_revocation',{p_request_id:r.id,p_reviewed_at:proof.reviewedAt??null});
  }
  async function removeInTradingView(r){
    busy=true;const version=revision;let note='',failure=false;
    removeConfirmations.delete(r.id);setSync(r.id,'connecting');
    try{
      const bridge=window.olfxTradingViewBridge;
      if(!bridge?.remove||!currentConnector(await bridge.ping()))throw new Error('Actualiza OLFX TradingView Connect a 1.2, pulsa Reload en la extensión y recarga el portal.');
      const actor=await identity();
      const {data,error:sessionError}=await supabaseClient.auth.getSession();
      if(sessionError||!data?.session?.access_token)throw new Error('Inicia sesión nuevamente.');
      if(version!==revision||!isAdmin())return;
      feedback('indicatorAdminFeedback','Eliminando el acceso de @'+r.tradingview_username+'. Mantén abiertas ambas pestañas.');
      const proof=await bridge.remove(r.id,data.session.access_token,phase=>{if(version===revision&&phases[phase])setSync(r.id,phase);});
      if(version!==revision||!isAdmin()||await identity()!==actor)return;
      if(proof.verified!==true||proof.removed!==true||proof.action!=='revoke'||proof.requestId!==r.id||proof.username!==r.tradingview_username)throw new Error('TradingView no confirmó la eliminación del usuario exacto. Revisa Manage access.');
      setSync(r.id,'confirming');
      const {data:saved,error}=await finalizeRemoval(r,proof);
      if(error)throw error;if(!saved?.length)throw new Error('La eliminación se verificó en TradingView, pero falta actualizar el portal. Pulsa Comprobar conexión para recuperar la confirmación.');
      syncStates.delete(r.id);note='Acceso eliminado y verificado en TradingView: @'+r.tradingview_username+'. Su cuenta de estudiante se conserva.';
    }catch(e){failure=true;note=e.message||'No se pudo verificar la eliminación.';syncStates.set(r.id,{phase:'error',message:note});}
    finally{busy=false;if(version===revision&&isAdmin()){await loadAdmin();feedback('indicatorAdminFeedback',note,failure);}}
  }
  $('indicatorAdminList').addEventListener('click',async e=>{
    if(e.target.closest('[data-reset-indicator-filters]')){
      $('indicatorAdminSearch').value='';$('indicatorAdminFilter').value='all';renderAdmin();return;
    }
    const button=e.target.closest('button'); if(!button || busy || !isAdmin())return;
    const r=rows.find(r=>r.id===(button.dataset.id||button.dataset.copy));if(!r)return;
    if(button.dataset.copy){try{await navigator.clipboard.writeText(r.tradingview_username);feedback('indicatorAdminFeedback','Usuario copiado: '+r.tradingview_username);}catch{feedback('indicatorAdminFeedback','Copia el usuario mostrado en la solicitud.',true);}return;}
    const action=button.dataset.action;
    if(action==='remove'){removeConfirmations.clear();removeConfirmations.add(r.id);renderAdmin();$('indicatorAdminList').querySelector('[data-action="remove-cancel"]').focus();return;}
    if(action==='remove-cancel'){removeConfirmations.delete(r.id);renderAdmin();return;}
    if(action==='remove-confirm'){if(removeConfirmations.has(r.id))await removeInTradingView(r);return;}
    if(action==='grant'){await activateInTradingView(r,button);return;}
    const status=action==='expiry'?'approved':action;
    const dateInput=$('indicatorAdminList').querySelector('[data-expiry="'+r.id+'"]');
    if(status==='active' && (!r.expires_on || dateInput.value!==r.expires_on)){
      feedback('indicatorAdminFeedback','Guarda primero la fecha de vencimiento seleccionada.',true);return;
    }
    if(['active','revoked'].includes(status) && !$('indicatorAdminList').querySelector('[data-confirm="'+r.id+'"]').checked){feedback('indicatorAdminFeedback','Confirma primero el permiso en TradingView y marca la casilla.',true);return;}
    const patch={status};
    if(status==='approved'){
      patch.expires_on=dateInput.value;
      if(!dateInput.checkValidity()||!patch.expires_on||patch.expires_on<calendarDay()||patch.expires_on>calendarDay(3650)){
        feedback('indicatorAdminFeedback','Selecciona una fecha de vencimiento válida, desde hoy.',true);return;
      }
      if(action==='expiry' && patch.expires_on===r.expires_on){feedback('indicatorAdminFeedback','Esta fecha ya está guardada.');return;}
    }
    busy=true;button.disabled=true;const version=revision;
    try {
      await identity();
      const {data,error}=await supabaseClient.from(table).update(patch).eq('id',r.id).eq('status',r.status).select('id');
      if(version!==revision)return;
      if(error)throw error;
      if(!data?.length)throw new Error('La solicitud cambió. Actualiza la lista.');
      await loadAdmin(true);
      feedback('indicatorAdminFeedback',status==='approved'?'Fecha guardada: '+calendarDate(patch.expires_on)+'. Configura esa fecha en Manage access de TradingView y confirma aquí la activación.':'Cambio guardado.');
    }catch(e){if(version===revision)feedback('indicatorAdminFeedback',e.message,true);}
    finally{busy=false;button.disabled=false;if(isAdmin())renderAdmin();}
  });
  $('indicatorShowActive')?.addEventListener('click',()=>{
    $('indicatorAdminSearch').value='';$('indicatorAdminFilter').value='active';renderAdmin();void loadAdmin();
  });
  $('indicatorShowApproved')?.addEventListener('click',()=>{
    $('indicatorAdminSearch').value='';$('indicatorAdminFilter').value='approved';renderAdmin();void loadAdmin();
  });
  $('indicatorAdminRefresh').addEventListener('click',()=>void loadAdmin());
  $('indicatorAdminFilter').addEventListener('change',renderAdmin);
  $('indicatorAdminSearch').addEventListener('input',renderAdmin);
  document.querySelectorAll('[data-indicator-link]').forEach(a=>{a.href=link;});
  window.addEventListener('olon:pagechange',e=>{
    if(e.detail?.id==='propTraderzPage')void loadStudent();
    if(e.detail?.id==='admin')void loadAdmin();
  });
  // The admin shell moves each module into its own view at DOMContentLoaded.
  // Observe the final view so opening this section always loads current requests.
  function observeAdminView(){
    new MutationObserver(()=>{if(visible(admin)&&isAdmin())void loadAdmin();}).observe(admin.parentElement,{attributes:true,attributeFilter:['hidden','class']});
    if(visible(admin)&&isAdmin())void loadAdmin();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',observeAdminView,{once:true});
  else observeAdminView();
  supabaseClient.auth.onAuthStateChange((event,session)=>{
    const next=session?.user?.id;
    if(event==='SIGNED_OUT'||(next&&authIdentity&&next!==authIdentity)){reset();authIdentity=next||null;}
    else if(next)authIdentity=next;
    // Token refresh and a same-user SIGNED_IN must not discard an in-flight confirmation.
    queueMicrotask(()=>{if(busy)return;if(visible(student))void loadStudent();if(visible(admin))void loadAdmin();});
  });
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(visible(student))void loadStudent();if(visible(admin))void loadAdmin();}});
  const timer=setInterval(()=>{if(!document.hidden&&!busy){if(visible(student))void loadStudent();if(visible(admin)&&!admin.contains(document.activeElement))void loadAdmin();}},60000);
  window.addEventListener('pagehide',reset);
  window.addEventListener('pageshow',()=>{if(visible(student))void loadStudent();if(visible(admin))void loadAdmin();});
  window.addEventListener('unload',()=>clearInterval(timer));
  reset();
  if(visible(student))void loadStudent();
  if(visible(admin))void loadAdmin();
})();
