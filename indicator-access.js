/* TradingView permissions are granted by the author in TradingView. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const student = $('indicatorAccessCard'), admin = $('adminIndicatorBlock');
  if (!student || !admin) return;
  const table = 'olon_indicator_requests';
  const link = 'https://www.tradingview.com/script/eREVvTkW-OLFX-MARKET-ANALYZER-V1-7/';
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const date = v => v ? new Date(v).toLocaleString('es-PR', {timeZone:'America/Puerto_Rico',dateStyle:'medium',timeStyle:'short'}) + ' PR' : '—';
  const expired = r => r.status === 'active' && new Date(r.expires_at).getTime() <= Date.now();
  const label = r => expired(r) ? 'Vencido' : ({pending:'Solicitud pendiente',approved:'Aprobado · activación pendiente',active:'Acceso confirmado',rejected:'Solicitud rechazada',revoked:'Acceso revocado'}[r.status]);
  let revision = 0, rows = [], busy = false, owner = null;
  const isAdmin = () => typeof currentUser !== 'undefined' && currentUser?.status === 'active' && typeof isAdminUser === 'function' && isAdminUser(currentUser);
  const visible = el => !!el && !el.hidden && !el.closest('.hidden,[hidden]');
  function feedback(id, message, error=false) {
    const el=$(id); el.textContent=message; el.classList.toggle('error',error);
  }
  function reset() {
    revision++; owner=null; rows=[];
    $('indicatorRequestForm').hidden=true;
    $('indicatorRequestStatus').textContent='Inicia sesión para solicitar acceso.';
    $('indicatorRequestDetails').textContent='';
    $('indicatorAdminList').replaceChildren();
    feedback('indicatorAdminFeedback',''); feedback('indicatorRequestFeedback','');
  }
  async function identity() {
    const {data,error}=await supabaseClient.auth.getUser();
    if(error || !data?.user) throw new Error('Inicia sesión nuevamente.');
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
      const r=data.find(r=>r.status==='active'&&!expired(r)) || data.find(r=>r.status==='approved') || data[0];
      $('indicatorRequestStatus').textContent=r?label(r):'Solicita tu indicador';
      $('indicatorRequestDetails').textContent=r ? '@'+r.tradingview_username+(r.expires_at?' · Vence: '+date(r.expires_at):r.days?' · '+r.days+' días desde la activación':'') : 'Escribe tu usuario exacto de TradingView para que administración revise tu solicitud.';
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
  function renderAdmin() {
    const filter=$('indicatorAdminFilter').value, query=$('indicatorAdminSearch').value.trim().toLowerCase();
    const list=rows.filter(r=>(filter==='all' || (filter==='expired'?expired(r):r.status===filter&&!expired(r))) && [r.tradingview_username,r.profiles?.full_name,r.profiles?.email].some(v=>String(v||'').toLowerCase().includes(query)));
    $('indicatorAdminCount').textContent=rows.filter(r=>r.status==='pending').length+' pendientes';
    $('indicatorAdminList').innerHTML=list.length?list.map(r=>{
      const days=r.days||7;
      const actions=r.status==='pending'?'<label>Días de acceso<input type="number" data-days="'+r.id+'" min="1" max="3650" step="1" value="'+days+'"></label><button type="button" class="btn" data-action="approved" data-id="'+r.id+'">Aprobar solicitud</button><button type="button" class="btn secondary" data-action="rejected" data-id="'+r.id+'">Rechazar</button>':r.status==='approved'?'<label class="indicatorConfirmation"><input type="checkbox" data-confirm="'+r.id+'"> Ya concedí '+days+' días a este usuario en TradingView</label><button type="button" class="btn" data-action="active" data-id="'+r.id+'">Confirmar activación</button><button type="button" class="btn secondary" data-action="rejected" data-id="'+r.id+'">Cancelar aprobación</button>':r.status==='active'?'<label class="indicatorConfirmation"><input type="checkbox" data-confirm="'+r.id+'"> Retiré o verifiqué el vencimiento del permiso en TradingView</label><button type="button" class="btn secondary" data-action="revoked" data-id="'+r.id+'">Registrar cierre del acceso</button>':'';
      return '<article class="indicatorAdminRow"><div><h4>'+esc(r.profiles?.full_name||'Estudiante')+'</h4><p>'+esc(r.profiles?.email||'')+'</p><p class="indicatorUsername">@'+esc(r.tradingview_username)+'</p><button type="button" class="btn secondary" data-copy="'+r.id+'">Copiar usuario</button></div><div><strong class="indicatorBadge">'+esc(label(r))+'</strong><p>Solicitud: '+esc(date(r.created_at))+'</p>'+(r.days?'<p>Duración: '+r.days+' días</p>':'')+(r.expires_at?'<p>Vencimiento: '+esc(date(r.expires_at))+'</p>':'')+'</div><div class="indicatorAdminActions">'+actions+'</div></article>';
    }).join(''):'<p>No hay solicitudes para este filtro.</p>';
  }
  async function loadAdmin() {
    if(!isAdmin())return;
    const version=revision;
    feedback('indicatorAdminFeedback','Consultando solicitudes…');
    try {
      await identity();
      const {data,error}=await supabaseClient.from(table).select('*,profiles!olon_indicator_requests_user_id_fkey(full_name,email)').order('created_at',{ascending:false}).limit(1000);
      if(version!==revision || !isAdmin())return;
      if(error)throw error;
      rows=data;renderAdmin();feedback('indicatorAdminFeedback',data.length===1000?'Se muestran las 1,000 solicitudes más recientes.':'');
    }catch(e){if(version===revision)feedback('indicatorAdminFeedback',e.message,true);}
  }
  $('indicatorAdminList').addEventListener('click',async e=>{
    const button=e.target.closest('button'); if(!button || busy || !isAdmin())return;
    const r=rows.find(r=>r.id===(button.dataset.id||button.dataset.copy));if(!r)return;
    if(button.dataset.copy){try{await navigator.clipboard.writeText(r.tradingview_username);feedback('indicatorAdminFeedback','Usuario copiado: '+r.tradingview_username);}catch{feedback('indicatorAdminFeedback','Copia el usuario mostrado en la solicitud.',true);}return;}
    const status=button.dataset.action;
    if(['active','revoked'].includes(status) && !$('indicatorAdminList').querySelector('[data-confirm="'+r.id+'"]').checked){feedback('indicatorAdminFeedback','Confirma primero el permiso en TradingView y marca la casilla.',true);return;}
    const patch={status};
    if(status==='approved'){
      patch.days=Number($('indicatorAdminList').querySelector('[data-days="'+r.id+'"]').value);
      if(!Number.isInteger(patch.days)||patch.days<1||patch.days>3650){feedback('indicatorAdminFeedback','Elige entre 1 y 3,650 días completos.',true);return;}
    }
    busy=true;button.disabled=true;const version=revision;
    try {
      await identity();
      const {data,error}=await supabaseClient.from(table).update(patch).eq('id',r.id).eq('status',r.status).select('id');
      if(version!==revision)return;
      if(error)throw error;
      if(!data?.length)throw new Error('La solicitud cambió. Actualiza la lista.');
      await loadAdmin();
      feedback('indicatorAdminFeedback',status==='approved'?'Solicitud aprobada. Abre el indicador, concede los días en Manage access y confirma aquí la activación.':'Cambio guardado.');
    }catch(e){if(version===revision)feedback('indicatorAdminFeedback',e.message,true);}
    finally{busy=false;button.disabled=false;}
  });
  $('indicatorAdminRefresh').addEventListener('click',()=>void loadAdmin());
  $('indicatorAdminFilter').addEventListener('change',renderAdmin);
  $('indicatorAdminSearch').addEventListener('input',renderAdmin);
  document.querySelectorAll('[data-indicator-link]').forEach(a=>{a.href=link;});
  window.addEventListener('olon:pagechange',e=>{
    if(e.detail?.id==='propTraderzPage')void loadStudent();
    if(e.detail?.id==='admin')void loadAdmin();
  });
  new MutationObserver(()=>{if(visible(admin)&&isAdmin())void loadAdmin();}).observe(admin.parentElement,{attributes:true,attributeFilter:['hidden','class']});
  supabaseClient.auth.onAuthStateChange(()=>{reset();queueMicrotask(()=>{if(visible(student))void loadStudent();if(visible(admin))void loadAdmin();});});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(visible(student))void loadStudent();if(visible(admin))void loadAdmin();}});
  const timer=setInterval(()=>{if(!document.hidden&&!busy){if(visible(student))void loadStudent();if(visible(admin))void loadAdmin();}},60000);
  window.addEventListener('pagehide',reset);
  window.addEventListener('pageshow',()=>{if(visible(student))void loadStudent();if(visible(admin))void loadAdmin();});
  window.addEventListener('unload',()=>clearInterval(timer));
  reset();
  if(visible(student))void loadStudent();
  if(visible(admin))void loadAdmin();
})();
