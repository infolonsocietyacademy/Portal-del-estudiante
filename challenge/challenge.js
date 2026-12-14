(() => {
'use strict';
const $=id=>document.getElementById(id), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pct=v=>Number(v||0).toLocaleString('es-PR',{maximumFractionDigits:4})+'%', money=v=>Number(v||0).toLocaleString('en-US',{style:'currency',currency:'USD'});
const date=v=>v?new Date(v).toLocaleString('es-PR',{timeZone:'America/Puerto_Rico',dateStyle:'medium',timeStyle:'short'}):'Pendiente';
const observerPanel=document.createElement('article');observerPanel.id='ch-observer';observerPanel.className='ch-card ch-observer';observerPanel.hidden=true;
$('ch-empty').insertAdjacentElement('beforebegin',observerPanel);
let coverObjectUrl=null,preparingCover=false;
const calendar=window.OLFXChallengeCalendar;
let owner=null,epoch=0,selected=null,data=null,channel=null,loading=false,adminView=false,formId=null,pending=null,busy=false;
let autoTimer=null,lastAutoRead=0;const AUTO_READ_MS=60000;
function cancelAutoRead(){if(autoTimer!==null)clearTimeout(autoTimer);autoTimer=null;}
function queueAutoRead(){if(!challengeVisible()||autoTimer!==null)return;const e=epoch;autoTimer=setTimeout(()=>{autoTimer=null;if(e!==epoch||!challengeVisible())return;if(loading||busy){queueAutoRead();return;}void load();},Math.max(1000,AUTO_READ_MS-(Date.now()-lastAutoRead)));}
const pages=()=>!$('olfxChallengePage').classList.contains('hidden')||!$('olfxChallengeAdminPage').classList.contains('hidden');
const user=()=>typeof currentUser!=='undefined'?currentUser:null;
const isAdmin=()=>!!user()&&typeof isAdminUser==='function'&&isAdminUser(user());
function msg(text,error=false){const n=$(adminView?'ch-admin-message':'ch-message');n.textContent=text;n.classList.toggle('ch-error',error);}
async function api(body){const {data:{session}}=await supabaseClient.auth.getSession();if(!session)throw Error('Inicia sesión para continuar.');const {data,error}=await supabaseClient.functions.invoke('olfx-challenge',{body});if(error){let reason;try{reason=(await error.context.json()).error;}catch{}throw Error(reason||error.message);}if(data?.error)throw Error(data.error);return data;}
function closeChallengeChannel(){cancelAutoRead();const ch=channel;channel=null;if(ch)void supabaseClient.removeChannel(ch).catch(()=>{});}
function challengeVisible(){const p=$('portal');return !!user()&&pages()&&!document.hidden&&!!p&&!p.classList.contains('hidden')&&!p.inert&&!p.classList.contains('olfxPinLocked');}
function clear(){coverPreview('');$('olfxChallengePage').querySelector('.ch-hero').style.backgroundImage='';if(coverObjectUrl){URL.revokeObjectURL(coverObjectUrl);coverObjectUrl=null;}$('ch-delete').hidden=true;$('ch-restore').hidden=true;document.querySelectorAll('.ch-page button').forEach(b=>b.disabled=false);observerPanel.hidden=true;observerPanel.replaceChildren();epoch++;lastAutoRead=0;owner=null;data=null;selected=null;pending=null;formId=null;loading=false;busy=false;closeChallengeChannel();for(const id of ['ch-ranking','ch-history','ch-accounts','ch-admin-accounts','ch-admin-participants','ch-admin-imports','ch-link-student','ch-admin-ledger','ch-admin-totals','ch-connector','ch-chart','ch-select','ch-admin-select'])$(id).replaceChildren();$('ch-content').hidden=true;$('ch-empty').hidden=false;$('ch-name').textContent='';$('ch-account').textContent='';$('ch-percent').textContent='—';$('ch-import-preview').hidden=true;$('ch-import-confirm').hidden=true;$('ch-import').reset();$('ch-config').reset();}
async function load(){
 if(!challengeVisible()||loading||busy)return;
 const requestedAdmin=!$('olfxChallengeAdminPage').classList.contains('hidden');
 if(requestedAdmin&&!isAdmin()){msg('Acceso exclusivo de administración.',true);return;}
 if(owner!==user().id||requestedAdmin!==adminView){clear();owner=user().id;adminView=requestedAdmin;}
 const ticket=epoch;cancelAutoRead();lastAutoRead=Date.now();loading=true;
 try{
  const result=await api({action:adminView?'admin':'dashboard',challenge_id:selected,include_deleted:adminView&&$('ch-show-deleted').checked});
  if(ticket!==epoch||owner!==user()?.id)return;
  data=result;selected=result.selected||null;render();msg('Datos confirmados actualizados.');
  if(!channel&&challengeVisible()){const ch=supabaseClient.channel('olfx-challenge-'+owner);channel=ch;ch.on('postgres_changes',{event:'UPDATE',schema:'public',table:'olfx_challenge_updates'},()=>{if(channel===ch&&challengeVisible())queueAutoRead();}).subscribe(window.olfxRegionMonitor?.observeJoin('Oregon','Christmas Challenge',()=>{})||(()=>{}));}
 }catch(e){if(ticket===epoch)msg(e.message,true);}finally{if(ticket===epoch)loading=false;}
}
function table(head,rows){return '<table><thead><tr>'+head.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table>'+(rows.length?'':'<p>Sin registros confirmados.</p>');}
function select(id){$(id).innerHTML=data.competitions.map(c=>'<option value="'+esc(c.id)+'">'+esc(c.name)+(c.deleted_at?' · Eliminado':c.active?'':' · Borrador')+'</option>').join('');$(id).value=selected||'';}
function coverPreview(url){$('ch-cover-preview').hidden=!url;$('ch-cover-placeholder').hidden=!!url;if(url)$('ch-cover-preview').src=url;else $('ch-cover-preview').removeAttribute('src');}
function config(c){
 const f=$('ch-config');f.reset();if(coverObjectUrl){URL.revokeObjectURL(coverObjectUrl);coverObjectUrl=null;}
 formId=c?.id||'new';const fields=c||{name:'',tiers:[{percent:250,prize:85},{percent:500,prize:150},{percent:1000,prize:300}],prize_mode:'highest',gold:'#d6b66d',emerald:'#20b88a'};
 for(const key of ['name','cover_url','cover_path','gold','emerald','prize_mode','rules','approval_reference'])f.elements[key].value=fields[key]||'';
 const range=c?calendar.displayRange(c):{from:'',to:''};f.elements.from_date.value=range.from;f.elements.to_date.value=range.to;
 f.elements.active.checked=!!fields.active;f.elements.tiers.value=fields.tiers.map(t=>t.percent+', '+t.prize).join('\n');
 const removed=!!c?.deleted_at;for(const element of f.elements)element.disabled=removed;
 $('ch-save').hidden=removed;$('ch-delete').hidden=!c||removed;$('ch-restore').hidden=!removed;
 $('ch-editor-title').textContent=removed?'Challenge eliminado':c?'Editar Challenge':'Crear Challenge';
 coverPreview(fields.cover_display_url||fields.cover_url||'');
}
async function uploadCover(file){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||!file.size||file.size>20*1024*1024)throw Error('Escoge una imagen JPG, PNG o WebP de hasta 20 MB.');
 const url=URL.createObjectURL(file),img=new Image();
 try{await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('No se pudo leer la imagen.'));img.src=url;});
  const scale=Math.min(1,2400/Math.max(img.naturalWidth,img.naturalHeight));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
  canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.9));if(!blob||blob.size>5*1024*1024)throw Error('La foto optimizada supera 5 MB; escoge una más pequeña.');
  const path=user().id+'/'+crypto.randomUUID()+'.webp';const {error}=await supabaseClient.storage.from('olfx-challenge-covers').upload(path,blob,{contentType:'image/webp',upsert:false});if(error)throw error;return path;
 }finally{URL.revokeObjectURL(url);}
}
function render(){
 select(adminView?'ch-admin-select':'ch-select');
 const c=data.competitions.find(x=>x.id===selected);
 if(adminView){renderAdmin(c);return;}
 $('ch-content').hidden=!c||!!data.observer_access;$('ch-empty').hidden=!!c;observerPanel.hidden=!data.observer_access;$('ch-link').closest('article').hidden=!!data.observer_access;
 if(!data.observer_access)observerPanel.replaceChildren();
 $('ch-title').textContent=c?.name||'OLFX Christmas Challenge';
 $('ch-name').textContent=data.profile.full_name||'Trader';
 $('ch-accounts').innerHTML=data.accounts.map(a=>'<p>'+esc(a.platform)+' · '+esc(a.account_number)+' · '+'Vinculada al portal'+'</p>').join('')||'<p>Sin cuentas vinculadas.</p>';
 $('ch-sync').textContent='Última importación confirmada: '+date(data.connector.last_success);
 if(c){$('olfxChallengePage').style.setProperty('--ch-gold',c.gold||'#d6b66d');$('olfxChallengePage').style.setProperty('--ch-emerald',c.emerald||'#20b88a');const hero=$('olfxChallengePage').querySelector('.ch-hero');const photo=c.cover_display_url||c.cover_url;hero.style.backgroundImage=photo?'linear-gradient(90deg,rgba(6,22,42,.97),rgba(6,22,42,.78)),url('+JSON.stringify(photo)+')':'';}
 if(!c)$('olfxChallengePage').querySelector('.ch-hero').style.backgroundImage='';
 if(data.observer_access){renderObserver(c);return;}
 if(!c)return;
 const page=$('olfxChallengePage');page.querySelector('.ch-hero p').textContent=/Christmas/i.test(c.name)?'Cuatro semanas. Nuevas metas. Una comunidad que avanza contigo.':'Nuevas metas. Una comunidad que avanza contigo.';page.querySelector('.ch-trophy span').textContent=/Christmas/i.test(c.name)?'EDICIÓN NAVIDAD 2026':'OLFX CHALLENGE';page.style.setProperty('--ch-gold',c.gold);page.style.setProperty('--ch-emerald',c.emerald);
 const hero=page.querySelector('.ch-hero');
 const m=data.me||{percent:0,daily:0,prize:0,chart:[]},next=c.tiers.find(t=>t.percent>Number(m.percent));
 $('ch-percent').textContent=pct(m.percent);$('ch-daily').textContent=pct(m.daily);$('ch-prize').textContent=money(m.prize);
 $('ch-account').textContent=data.accounts.map(a=>a.platform+' · '+a.account_number).join(' / ')||'Sin cuentas vinculadas al portal';
 const target=next?.percent||c.tiers.at(-1).percent, progress=Math.min(100,Number(m.percent)/target*100);
 $('ch-meter').style.width=progress+'%';page.querySelector('[role=progressbar]').setAttribute('aria-valuenow',String(Math.round(progress)));
 $('ch-next').textContent=next?'Próximo premio: '+money(next.prize)+' · Te faltan '+pct(next.percent-Number(m.percent)):'Alcanzaste todas las metas de esta semana.';
 $('ch-tiers').innerHTML=c.tiers.map((t,i)=>'<div class="ch-tier '+(Number(m.percent)>=t.percent?'unlocked':'')+'"><span class="ch-gift" aria-hidden="true">'+(i===2?'♛':'◇')+'</span><div><strong>'+pct(t.percent)+'</strong><small>'+ (Number(m.percent)>=t.percent?'Meta desbloqueada':'Tu próximo hito')+'</small></div><b>'+money(t.prize)+'</b></div>').join('');
 $('ch-rules').textContent=c.rules;
 const join=$('ch-join');join.elements.alias.value=data.participation?.alias||'';join.elements.ranking_consent.checked=!!data.participation?.ranking_consent;
 $('ch-ranking').innerHTML=data.ranking.map((r,i)=>'<li class="ch-rank-'+(i+1)+'"><span class="ch-medal">'+(i+1)+'</span><strong>'+esc(r.alias)+'</strong><div><b>'+pct(r.percent)+'</b><small>'+money(r.prize)+'</small></div></li>').join('')||'<p>Todavía no hay participantes con alias autorizados.</p>';
 $('ch-history').innerHTML=data.history.map(h=>'<div class="ch-history-row"><span>'+esc(h.name)+'</span><b>'+pct(h.percent)+'</b><small>'+money(h.prize)+' potencial</small></div>').join('')||'<p>Tu historial aparecerá al participar.</p>';
 let cumulative=0;const bars=m.chart.map(d=>({day:d.day,percent:cumulative+=Number(d.percent)}));
 $('ch-chart').innerHTML=bars.length?'<div class="ch-bars">'+bars.map(d=>'<div><b>'+pct(d.percent)+'</b><i style="height:'+Math.max(3,d.percent/Math.max(cumulative,1)*120)+'px"></i><small>'+esc(d.day.slice(5))+'</small></div>').join('')+'</div>':'<p>Esperando operaciones con rebates Paid confirmados. Las liquidaciones pueden llegar después del cierre de la operación.</p>';
 const celebrationKey='olfx-challenge-hito:'+owner+':'+c.id, level=c.tiers.filter(t=>Number(m.percent)>=t.percent).length;
 let prior=null;try{prior=sessionStorage.getItem(celebrationKey);sessionStorage.setItem(celebrationKey,String(level));}catch{}
 if(prior!==null&&level>Number(prior)&&!matchMedia('(prefers-reduced-motion: reduce)').matches){const confetti=document.createElement('div');confetti.className='ch-confetti';confetti.setAttribute('aria-hidden','true');confetti.innerHTML=Array.from({length:32},(_,i)=>'<i style="--i:'+i+'"></i>').join('');page.append(confetti);setTimeout(()=>confetti.remove(),2500);}
 countdown();
}
function renderObserver(c){
 const f=data.followup||{participant_count:0,public_alias_count:0,pending_rows:0,milestones:[],rows:[]};
 $('ch-empty').hidden=true;$('ch-content').hidden=true;
 observerPanel.innerHTML='<span class="ch-eyebrow">VISTA DE SEGUIMIENTO</span><h3>Quiénes van llegando a las metas</h3><p>Puedes seguir el Challenge sin vincular una cuenta Axi propia.</p>'+
 (!c||f.preview?'<p class="ch-observer-note">Vista previa: la competencia y los premios todavía están desactivados.</p>':'')+
 '<div class="ch-mini-grid"><div><small>Participantes inscritos</small><b>'+Number(f.participant_count)+'</b></div><div><small>Alias autorizados</small><b>'+Number(f.public_alias_count)+'</b></div><div><small>Filas pendientes de zona horaria</small><b>'+Number(f.pending_rows)+'</b></div></div>'+
 '<div class="ch-observer-milestones">'+f.milestones.map(t=>'<span><b>'+Number(t.reached)+'</b> llegaron a '+pct(t.percent)+'</span>').join('')+'</div>'+
 (f.rows.length?'<div class="ch-follow-list">'+f.rows.map(r=>{const target=r.next_percent||c?.tiers?.at(-1)?.percent||1000,width=Math.min(100,Number(r.percent)/target*100);return '<article class="ch-follow-row"><div><strong>'+esc(r.alias)+'</strong><small>'+ (r.next_percent?'En camino a '+pct(r.next_percent):'Todas las metas alcanzadas')+'</small></div><div><small>Progreso confirmado</small><b>'+pct(r.percent)+'</b><div class="ch-meter" role="progressbar" aria-label="Progreso de '+esc(r.alias)+'" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+Math.round(width)+'"><i style="width:'+width+'%"></i></div></div><div><small>Falta para la siguiente meta</small><b>'+pct(r.remaining_percent)+'</b></div><div><small>Premio potencial</small><b>'+money(r.prize)+'</b></div></article>';}).join('')+'</div>':'<p class="ch-observer-empty">Todavía no hay participantes con alias autorizados ni progreso para mostrar. La lista aparecerá aquí al inscribirse y llegar datos confirmados.</p>')+
 '<p class="ch-caption">Solo se muestran alias autorizados. Los importes de comisión y las cuentas de otros estudiantes permanecen privados. Las capturas con fecha pendiente no suman al progreso.</p>';
 $('ch-sync').textContent='Última importación confirmada: '+date(data.connector.last_success);
 countdown();
}
function renderAdmin(c){
 if(formId===null||(formId!=='new'&&formId!==selected))config(c);
 const conn=data.connector;
 const statuses={read_complete_pending_timezone:'Reporte leído; cálculo por fechas pendiente de zona horaria',automatic_paused:'Automático desactivado; listo para solicitudes manuales',waiting_verified_accounts:'Procesando cuentas vinculadas al portal',waiting_dates:'Configura las fechas en Admin',synchronized_empty:'Consulta completada sin filas Paid',sync_requested:'Solicitud recibida en la VPS',ready:'Servicio listo',observing_posts:'Monitor de respuestas POST activo',captured_pending_timezone:'Capturas recibidas; zona horaria pendiente',waiting_browser:'Esperando el navegador de la VPS',waiting_source_timezone:'Falta confirmar la zona horaria de Axi',axi_session_expired:'Sesión de Axi vencida',axi_report_schema_changed:'El formato del reporte requiere revisión',axi_pagination_repeated:'Axi repitió una página; consulta detenida',axi_pagination_limit:'El reporte excede el límite de consulta',axi_invalid_report_value:'Dato o moneda del reporte no compatible',axi_axi_rate_limited:'Axi limitó las consultas; esperando',synchronized:'Sincronización completada',waiting_excel:'Importación Excel disponible',waiting_competition:'Esperando una competencia configurada'};
 const fresh=conn.last_contact&&Date.now()-Date.parse(conn.last_contact)<60000;
 const browserFresh=fresh&&conn.browser_contact&&Date.now()-Date.parse(conn.browser_contact)<60000;
 const metrics=conn.last_metrics||{};
 $('ch-connector').innerHTML='<p><a href="./downloads/OLFX_Rebates_Bridge_V4.py" download>Descargar Bridge V4 (.py)</a></p>'+table(['Conexión','Estado'],[['VPS / Servicio',fresh?'Conectado':'Sin contacto reciente'],['Axi',browserFresh?({connected:'Sesión activa',session_expired:'Inicia sesión en Axi',unknown:'Pendiente de comprobar',network_error:'Error de conexión'}[conn.axi_status]||'Pendiente'):'Sin contacto del Bridge'],['Supabase',fresh?'Servicio comunicado':'Portal disponible; VPS sin confirmar']])+'<p>Estado: '+esc(statuses[conn.status]||conn.status||'Pendiente')+'</p><p>Último contacto VPS: '+date(conn.last_contact)+'</p><p>Última sincronización con importación: '+date(conn.last_success)+'</p>'+table(['Recibidos','Aceptados','Excluidos','Duplicados'],[[metrics.received??'—',metrics.accepted??'—',metrics.excluded??'—',metrics.duplicates??'—']])+'<p class="ch-caption">Conteos del último lote procesado. $1 pagado = 1% de progreso.</p>'+(conn.last_error?'<p class="ch-error">'+esc(conn.last_error)+'</p>':'')+'<p>Capturas pendientes: '+(data.captures||[]).filter(c=>!c.imported_at).reduce((n,c)=>n+Number(c.row_count),0)+' filas. El bot lee todas las páginas del rango con tu sesión de Axi. La zona pendiente retiene el cálculo de progreso.</p>';
 const f=$('ch-connector-config');
 if(!f.contains(document.activeElement)){for(const key of ['mode','authorization_reference','from_date','to_date','source_timezone','timezone_evidence'])f.elements[key].value=conn[key]||'';f.elements.auto_sync.checked=!!conn.auto_sync;f.elements.frequency_seconds.value=String(conn.frequency_seconds||300);}
 const studentControl=$('ch-link-student'),savedStudent=studentControl.value;studentControl.innerHTML='<option value="">Seleccionar estudiante…</option>'+(data.users||[]).map(u=>'<option value="'+esc(u.id)+'">'+esc(u.full_name)+'</option>').join('');studentControl.value=savedStudent;
 const names=new Map((data.users||[]).map(u=>[u.id,u.full_name]));
 $('ch-admin-accounts').innerHTML=table(['Estudiante','Cuenta','Estado'],data.accounts.map(a=>[esc(names.get(a.user_id)||a.user_id),esc(a.platform+' · '+a.account_number),'Vinculada al portal']));
 $('ch-admin-participants').innerHTML=table(['Participante','Progreso','Premio','Estado','Acciones'],(data.participants||[]).map(p=>{const s=data.scores.find(s=>s.user_id===p.user_id),pay=data.payments.find(x=>x.user_id===p.user_id);return [esc(p.alias),pct(s?.percent),money(s?.prize),esc(p.excluded?'Excluido':pay?.status||'Participando'),'<button data-ch-exclude="'+p.user_id+'" data-excluded="'+p.excluded+'">'+(p.excluded?'Reincluir':'Excluir')+'</button> <button data-ch-approve="'+p.user_id+'">Aprobar premio</button> <button data-ch-paid="'+p.user_id+'">Registrar pago</button>'];}));
 $('ch-admin-imports').innerHTML=table(['Archivo','Fecha PR','Nuevos','Repetidos','No Paid'],(data.imports||[]).map(i=>[esc(i.file_name),date(i.created_at),esc(i.inserted),esc(i.duplicates),esc(i.ignored)]));
}
function countdown(){if(!data||adminView)return;const c=data.competitions.find(c=>c.id===selected);if(!c)return;if(data.observer_access&&!c.active){$('ch-countdown').textContent='Vista previa · Competencia desactivada';return;}const now=Date.now(),start=Date.parse(c.starts_at),end=Date.parse(c.ends_at),diff=Math.max(0,(now<start?start:end)-now),sec=Math.floor(diff/1000);$('ch-countdown').textContent=now>=end?'Semana cerrada · Pendiente de liquidaciones tardías':(now<start?'Comienza en ':'Cierra en ')+Math.floor(sec/86400)+'d '+Math.floor(sec%86400/3600)+'h '+Math.floor(sec%3600/60)+'m '+sec%60+'s · PR';}
async function mutate(body){
 if(busy)return;const ticket=++epoch;loading=false;busy=true;document.querySelectorAll('.ch-page button').forEach(b=>b.disabled=true);
 try{const r=await api(body);if(ticket!==epoch)return;
  if(body.action==='save'){selected=r.challenge_id;formId=null;$('ch-show-deleted').checked=false;}
  if(body.action==='delete'){selected=null;formId=null;}
  if(body.action==='restore'){selected=r.challenge_id;formId=null;$('ch-show-deleted').checked=false;}
  msg('Cambios guardados.');busy=false;await load();return r;
 }catch(e){if(ticket===epoch)msg(e.message,true);}finally{if(ticket===epoch){busy=false;document.querySelectorAll('.ch-page button').forEach(b=>b.disabled=false);}}
}
for(const id of ['ch-select','ch-admin-select'])$(id).addEventListener('change',e=>{selected=e.target.value;formId=null;void load();});
for(const id of ['ch-refresh','ch-admin-refresh'])$(id).addEventListener('click',()=>void load());
$('ch-new').addEventListener('click',()=>{$('ch-show-deleted').checked=false;$('ch-admin-select').value='';config(null);});
$('ch-show-deleted').addEventListener('change',()=>{selected=null;formId=null;void load();});
$('ch-delete').addEventListener('click',()=>{if(formId==='new'||!formId)return;const c=data.competitions.find(x=>x.id===formId);if(confirm('¿Eliminar "'+(c?.name||'este Challenge')+'" del portal? Podrás restaurarlo desde Eliminados; el historial y los pagos se conservarán.'))void mutate({action:'delete',challenge_id:formId});});
$('ch-restore').addEventListener('click',()=>void mutate({action:'restore',challenge_id:formId}));
$('ch-cover-file').addEventListener('change',e=>{const file=e.target.files[0];if(coverObjectUrl)URL.revokeObjectURL(coverObjectUrl);coverObjectUrl=file?URL.createObjectURL(file):null;if(coverObjectUrl)coverPreview(coverObjectUrl);else {const c=data?.competitions.find(x=>x.id===formId);coverPreview(c?.cover_display_url||c?.cover_url||'');}});
$('ch-cover-remove').addEventListener('click',()=>{if(coverObjectUrl){URL.revokeObjectURL(coverObjectUrl);coverObjectUrl=null;}$('ch-cover-file').value='';$('ch-config').elements.cover_path.value='';$('ch-config').elements.cover_url.value='';coverPreview('');});
$('ch-config').elements.cover_url.addEventListener('change',e=>{if(e.target.value){$('ch-config').elements.cover_path.value='';$('ch-cover-file').value='';coverPreview(e.target.value);}});
$('ch-config').addEventListener('submit',async e=>{
 e.preventDefault();if(preparingCover||busy)return;const f=e.target,ticket=epoch,editing=formId;preparingCover=true;$('ch-save').disabled=true;
 try{const c=Object.fromEntries(new FormData(f));c.id=editing==='new'?undefined:editing;c.active=f.elements.active.checked;
  Object.assign(c,calendar.buildRange(c.from_date,c.to_date,data?.competitions.find(x=>x.id===editing)));delete c.from_date;delete c.to_date;
  c.tiers=c.tiers.split('\n').filter(x=>x.trim()).map(x=>{const [percent,prize]=x.split(',').map(Number);return {percent,prize};});
  const file=$('ch-cover-file').files[0];if(file){msg('Subiendo foto…');c.cover_path=await uploadCover(file);c.cover_url='';}
  if(ticket!==epoch||editing!==formId)return;preparingCover=false;await mutate({action:'save',competition:c});
 }catch(err){if(ticket===epoch)msg(err.message,true);}finally{preparingCover=false;$('ch-save').disabled=false;}
});
$('ch-admin-link').addEventListener('submit',e=>{e.preventDefault();void mutate({action:'link',...Object.fromEntries(new FormData(e.target))});});
$('ch-link').addEventListener('submit',e=>{e.preventDefault();void mutate({action:'link',...Object.fromEntries(new FormData(e.target))});});
$('ch-join').addEventListener('submit',e=>{e.preventDefault();const f=e.target;void mutate({action:'join',challenge_id:selected,alias:f.elements.alias.value,ranking_consent:f.elements.ranking_consent.checked,accept_rules:f.elements.accept_rules.checked});});
$('ch-sync-now').addEventListener('click',async()=>{const r=await mutate({action:'sync'});if(r)msg(r.message||'Solicitud enviada a la VPS.');});
$('ch-reuse-accounts').addEventListener('click',async()=>{const r=await mutate({action:'reuse_accounts'});if(r)msg(r.linked+' cuentas del portal vinculadas al Challenge.');});
$('ch-connector-config').elements.mode.add(new Option('Monitor de respuestas POST','browser_observed'));
$('ch-connector-config').addEventListener('submit',e=>{e.preventDefault();void mutate({action:'connector',...Object.fromEntries(new FormData(e.target)),auto_sync:e.target.elements.auto_sync.checked,frequency_seconds:Number(e.target.elements.frequency_seconds.value)});});
$('olfxChallengeAdminPage').addEventListener('click',e=>{const b=e.target.closest('button');if(!b||busy)return;if(b.dataset.chExclude){const reason=prompt('Motivo de cambio de elegibilidad:');if(reason)void mutate({action:'exclude',challenge_id:selected,user_id:b.dataset.chExclude,excluded:b.dataset.excluded!=='true',reason});}if(b.dataset.chApprove)void mutate({action:'payment',challenge_id:selected,user_id:b.dataset.chApprove,payment_action:'approve'});if(b.dataset.chPaid){const reference=prompt('Referencia del pago realizado (mínimo 5 caracteres). Esto solo registra el pago:');if(reference)void mutate({action:'payment',challenge_id:selected,user_id:b.dataset.chPaid,payment_action:'paid',reference});}});
$('ch-import').addEventListener('change',()=>{pending=null;$('ch-import-confirm').hidden=true;$('ch-import-preview').hidden=true;});
$('ch-import').addEventListener('submit',async e=>{e.preventDefault();const ticket=epoch,f=e.target;pending=null;try{msg('Leyendo Excel…');const parsed=await window.olfxChallengeReader.read(f.elements.file.files[0],f.elements.offset.value);if(ticket!==epoch)return;pending={action:'import',file_hash:parsed.hash,file_name:parsed.name,source:'excel',source_timezone:f.elements.offset.value,confirm_settled:f.elements.settled.checked,confirm_usd:f.elements.usd.checked,rows:parsed.rows};$('ch-import-preview').hidden=false;$('ch-import-preview').innerHTML='<p>'+parsed.rows.length+' registros Paid · '+parsed.ignored+' filas ignoradas. Revisa la zona horaria antes de confirmar.</p>'+table(['Cuenta','Orden','Cierre PR','Rebate USD'],parsed.rows.slice(0,5).map(r=>[esc(r.account_number),esc(r.order_id),date(r.closed_at),esc(r.amount)]));$('ch-import-confirm').hidden=false;msg('Archivo listo para revisar.');}catch(err){if(ticket===epoch)msg(err.message,true);}});
$('ch-import-confirm').addEventListener('click',async()=>{if(!pending)return;const r=await mutate(pending);if(r){msg(r.already_imported?'Archivo ya importado; no se duplicó.':r.inserted+' nuevos · '+r.duplicates+' repetidos · '+r.ignored+' ignorados');pending=null;$('ch-import-confirm').hidden=true;}});
new MutationObserver(()=>{if(!user()||$('portal').classList.contains('hidden')){if(owner)clear();return;}syncChallengeVisibility();}).observe($('portal'),{attributes:true,attributeFilter:['class','inert']});
function syncChallengeVisibility(){if(!challengeVisible()){closeChallengeChannel();return;}const nextAdmin=!$('olfxChallengeAdminPage').classList.contains('hidden');if(owner!==user().id||nextAdmin!==adminView||!channel||!data)void load();else queueAutoRead();}
for(const id of ['olfxChallengePage','olfxChallengeAdminPage'])new MutationObserver(syncChallengeVisibility).observe($(id),{attributes:true,attributeFilter:['class']});
document.addEventListener('visibilitychange',syncChallengeVisibility);
window.addEventListener('pagehide',closeChallengeChannel);
setInterval(()=>{if(owner&&owner!==user()?.id)clear();countdown();},1000);
if(user()&&pages())void load();
})();
