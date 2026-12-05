/* One private master and up to 20 followers; credentials stay in Windows MT5. */
(() => {
 'use strict';
 const $=id=>document.getElementById(id),page=$('copyTradePage');
 if(!page)return;
 const standalone=page.dataset.standalone==='true';
 let owner=null,group=null,busy=false,dirty=false,seq=0,timer=null,started=false,loaded=false;
 let selectedFollower=null,editorKind='master',activityKey='',activity=[],invalidTarget=null,connectedAccounts=[],managed=false,serviceState=null;
 let connectionReadAt=0;
 const text=(tag,value)=>{const e=document.createElement(tag);e.textContent=value;return e;};
 const notice=(s,bad=false)=>{const e=$('ctFeedback');e.textContent=s;e.dataset.error=String(bad);};
 const userId=()=>typeof currentUser!=='undefined'?currentUser?.id:null;
 const blankAccount=()=>managed?{account_id:''}:{terminal_path:'',login:'',server:''};
 const accountMeta=a=>connectedAccounts.find(c=>c.id===a?.account_id);
 const accountName=a=>a?.account_id?(accountMeta(a)?.login_masked||'Cuenta no disponible'):(a?.login?'Cuenta '+a.login:'Sin configurar');
 const accountServer=a=>a?.account_id?(accountMeta(a)?.broker_server||'—'):(a?.server||'—');
 const follower=()=>({...blankAccount(),id:'CTA_'+crypto.randomUUID().slice(0,8),enabled:false,lot_multiplier:1,max_lots:.6,max_risk_pct:1,max_daily_loss_pct:2,max_positions:5,max_spread_points:40,max_entry_drift_points:50,symbols:{XAUUSD:'XAUUSD',NAS100:'NAS100'}});
 function field(parent,name,label,value,type='text',options={}){
  const l=text('label',label),i=document.createElement('input');
  i.type=type;i.name=name;i.value=value??'';i.required=true;
  if(type==='number'){i.step=options.step||'any';i.min=options.min||'0.001';i.max=options.max||'100000';}
  else i.maxLength=options.maxLength||260;
  if(options.placeholder)i.placeholder=options.placeholder;
  l.append(i);parent.append(l);return i;
 }
 function accountFields(parent,a){
  if(managed){
   const label=text('label','Cuenta MT5 conectada'),select=document.createElement('select');select.name='account_id';select.required=true;select.setAttribute('aria-label','Cuenta MT5 conectada');
   const empty=text('option',connectedAccounts.length?'Selecciona una cuenta':'Todavía no tienes cuentas conectadas');empty.value='';select.append(empty);
   for(const c of connectedAccounts){const option=text('option',c.login_masked+' · '+c.broker_server);option.value=c.id;select.append(option);}
   select.value=a?.account_id||'';label.append(select);parent.append(label);
   return;
  }
  field(parent,'login','Número de cuenta',a.login,'number',{step:'1',min:'1',max:String(Number.MAX_SAFE_INTEGER)});
  field(parent,'server','Servidor exacto',a.server,'text',{maxLength:100,placeholder:'Axi-US51-Live'});
  field(parent,'terminal_path','Ruta del terminal en Windows',a.terminal_path,'text',{placeholder:'C:\\OLFX_COPY\\MAESTRA\\terminal64.exe'});
 }
 function selectEditor(kind,id,scroll=false){
  if(!standalone)return;
  editorKind=kind;
  const boxes=[...$('ctFollowers').children];
  if(id)selectedFollower=id;
  if(!boxes.some(box=>box.dataset.id===selectedFollower))selectedFollower=boxes[0]?.dataset.id||null;
  $('ctMasterPanel').hidden=kind!=='master';
  $('ctFollowerPanel').hidden=kind!=='follower';
  for(const box of boxes)box.hidden=box.dataset.id!==selectedFollower;
  const picker=$('ctSelectedFollower');picker.replaceChildren();
  for(const [index,box] of boxes.entries()){
   const login=managed?accountName({account_id:box.querySelector('[name=account_id]').value}):box.querySelector('[name=login]').value;
   const option=text('option',login?'Cuenta '+login:'Nueva receptora '+(index+1));
   option.value=box.dataset.id;picker.append(option);
  }
  if(selectedFollower)picker.value=selectedFollower;
  picker.disabled=!boxes.length;
  $('ctMasterTab').classList.toggle('active',kind==='master');
  $('ctFollowerTab').classList.toggle('active',kind==='follower');
  $('ctMasterTab').setAttribute('aria-pressed',String(kind==='master'));
  $('ctFollowerTab').setAttribute('aria-pressed',String(kind==='follower'));
  $('ctInspectorDescription').textContent=kind==='master'?'Configura la cuenta que origina tus operaciones.':'Ajusta el lotaje y los límites de cada receptora.';
  if(scroll&&typeof $('ctSettings').scrollIntoView==='function')$('ctSettings').scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
 }
 function recordActivity(message){
  if(!standalone)return;
  activity.unshift({message,at:new Date()});activity=activity.slice(0,15);
  const list=$('ctActivityList');list.replaceChildren();
  for(const item of activity){const li=document.createElement('li'),mark=text('span','•'),time=text('time',item.at.toLocaleTimeString('es-PR',{hour:'2-digit',minute:'2-digit'}));mark.className='ctActivityMark';time.dateTime=item.at.toISOString();li.append(mark,text('span',item.message),time);list.append(li);}
 }
 function addFollower(f){
  const box=document.createElement('fieldset');box.className='ctFollower';box.dataset.id=f.id;
  const legend=text('legend','FOLLOWER ACCOUNT');box.append(legend);
  const heading=document.createElement('div');heading.className='ctFollowerCardHead';const marker=text('span','F');marker.className='ctRoleIcon';const title=text('strong',f.account_id?accountName(f):f.login?'Cuenta '+f.login:'Nueva cuenta receptora');heading.append(marker,title);box.append(heading);
  const fields=document.createElement('div');fields.className='ctGrid';box.append(fields);accountFields(fields,f);
  let lotFields;
  if(standalone){
   const sizing=document.createElement('div');sizing.className='ctSizing';box.append(sizing);sizing.append(text('p','Ajustes de lotaje'));
   const label=text('label','Cómo copiará esta cuenta'),select=document.createElement('select');select.name='lot_mode';select.setAttribute('aria-label','Cómo copiará esta cuenta');
   for(const [value,name] of [['same','Mismo lote que la maestra'],['multiplier','Multiplicador personalizado']]){const option=text('option',name);option.value=value;select.append(option);}
   select.value=Number(f.lot_multiplier)===1?'same':'multiplier';label.append(select);sizing.append(label);
   lotFields=document.createElement('div');lotFields.className='ctGrid ctRiskGrid';lotFields.style.marginTop='16px';sizing.append(lotFields);
   const multiplier=field(lotFields,'lot_multiplier','Multiplicador de lotaje',f.lot_multiplier,'number',{max:'100'});
   const sync=()=>{multiplier.parentElement.hidden=select.value==='same';if(select.value==='same')multiplier.value='1';};
   select.addEventListener('change',sync);sync();
   field(lotFields,'max_lots','Límite de lotes por entrada',f.max_lots,'number',{max:'1000'});
  }
  const advanced=document.createElement('details');advanced.className='ctAdvanced';advanced.append(text('summary',standalone?'Límites de riesgo y símbolos':'Risk & Symbol Settings · Ajustes avanzados'));box.append(advanced);const risk=document.createElement('div');risk.className='ctGrid ctRiskGrid';advanced.append(risk);
  if(!standalone){field(risk,'lot_multiplier','Multiplicador de lotaje',f.lot_multiplier,'number',{max:'100'});field(risk,'max_lots','Máximo de lotes por entrada',f.max_lots,'number',{max:'1000'});}
  field(risk,'max_risk_pct','Riesgo máximo por entrada (%)',f.max_risk_pct,'number',{max:'100'});
  field(risk,'max_daily_loss_pct','Límite de pérdida diaria (%)',f.max_daily_loss_pct,'number',{max:'100'});
  field(risk,'max_positions','Máximo de posiciones copiadas',f.max_positions,'number',{min:'1',max:'100',step:'1'});
  field(risk,'max_spread_points','Spread máximo (puntos MT5)',f.max_spread_points,'number');
  field(risk,'max_entry_drift_points','Desviación máxima (puntos MT5)',f.max_entry_drift_points,'number');
  field(risk,'symbols','Símbolos: maestra=receptora, separados por coma',Object.entries(f.symbols).map(([k,v])=>k+'='+v).join(', '),'text',{maxLength:3000});
  const control=text('label','Incluir esta receptora');control.className='ctCheck';
  const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.name='enabled';checkbox.checked=f.enabled;control.prepend(checkbox);box.append(control);
  const remove=text('button','Eliminar receptora');remove.type='button';remove.className='btn secondary';
  remove.addEventListener('click',()=>{box.remove();dirty=true;selectEditor('follower');controls();});const footer=document.createElement('div');footer.className='ctFollowerFooter';footer.append(control,remove);box.append(footer);$('ctFollowers').append(box);
 }
 function controls(){
  const running=group&&!group.paused;
  $('ctEditor').disabled=busy||running;
  $('ctSave').disabled=busy||running;
  $('ctPause').disabled=busy||!group||group.paused;
  $('ctResume').disabled=busy||!group||running||dirty;
  $('ctRefresh').disabled=busy;
  if(standalone){
   $('ctQuickAdd').disabled=busy||running;
   for(const button of document.querySelectorAll('[data-ct-toggle]'))button.disabled=busy||running||dirty;
   $('ctSaveHint').textContent=running?'Pausa el grupo para cambiar su configuración.':dirty?'Tienes cambios pendientes. Guarda para aplicarlos.':'Guarda con el grupo pausado. El guardado no inicia la copia.';
  }
 }
 function draw(result){
  group=result.group;dirty=false;
  if(Array.isArray(result.accounts)){connectedAccounts=result.accounts;managed=true;}
  if(result.service!==undefined)serviceState=result.service;
  const settings=group?.settings||{master:blankAccount(),followers:[follower()]};
  $('ctMaster').replaceChildren();accountFields($('ctMaster'),settings.master);
  $('ctFollowers').replaceChildren();settings.followers.forEach(addFollower);
  $('ctMode').value=group?.mode||'paper';
  selectEditor(editorKind,selectedFollower);
  runtime(result);controls();
 }
 function renderConnection(){
  const badge=$('ctConnectionQuality');if(!badge)return;
  const now=Date.now(),fresh=stamp=>{const age=now-Date.parse(stamp);return Number.isFinite(age)&&age>=-5000&&age<15000;};
  const online=managed&&serviceState&&fresh(serviceState.last_seen_at)&&now-connectionReadAt<15000;
  const valid=online&&Number.isSafeInteger(serviceState.ping_ms)&&serviceState.ping_ms>=0&&serviceState.ping_ms<=60000&&fresh(serviceState.ping_at);
  const ms=valid?serviceState.ping_ms:null;
  const quality=ms===null?'offline':ms<100?'excellent':ms<=250?'good':'poor';
  const label=ms===null?(online?'Medición pendiente':'Sin conexión'):(quality==='excellent'?'Excelente':quality==='good'?'Buena':'Mala')+' · '+ms+' ms';
  badge.dataset.quality=quality;
  if(badge.textContent!==label)badge.textContent=label;
  badge.setAttribute('aria-label','Conexión VPS a portal: '+label);
  badge.title='Latencia HTTPS de ida y vuelta entre el servicio de copia y el servidor. Actualización cada 5 s.';
 }
 setInterval(renderConnection,1000);
 function runtime(result){
  document.dispatchEvent(new CustomEvent('olfx-copy-runtime',{detail:{group,result}}));
  if(Array.isArray(result.accounts))connectedAccounts=result.accounts;
  if(result.service!==undefined){serviceState=result.service;connectionReadAt=Date.now();}
  renderConnection();
  const r=result.runtime,online=r&&Date.now()-Date.parse(r.last_seen_at)<20000;
  const applied=r&&group&&r.revision===group.revision;
  const followers=group?.settings?.followers||[],master=group?.settings?.master;
  $('ctCount').textContent=group?String(followers.length):'0';
  $('ctEnabledCount').textContent=group?String(followers.filter(f=>f.enabled).length):'0';
  $('ctMasterName').textContent=master?accountName(master):'Sin configurar';
  $('ctMasterServer').textContent=master?accountServer(master):'—';
  $('ctMasterMode').textContent=group?(group.mode==='demo'?'DEMO':'SIMULACIÓN'):'Sin modo configurado';
  $('ctState').dataset.tone=online&&applied&&r.state==='error'?'error':online&&applied&&!group.paused&&r.state===group.mode?'active':'waiting';
  $('ctAgent').dataset.tone=online?'active':'waiting';
  $('ctState').textContent=!group?'Sin configurar':group.paused?(online&&applied&&r.state==='paused'?'Pausa confirmada':'Pausa solicitada'):(online&&applied?(r.state==='error'?'Error · revisar VPS':r.state===group.mode?(group.mode==='demo'?'Demo activa':'Simulación activa'):'Esperando inicio del agente'):'Esperando confirmación de VPS');
  const serviceOnline=managed?!!serviceState&&Date.now()-Date.parse(serviceState.last_seen_at)<30000:online;
  $('ctAgent').dataset.tone=serviceOnline?'active':'waiting';
  $('ctAgent').textContent=managed?(serviceOnline?'Servicio de copia conectado':result.agentPaired?'Servicio pendiente de conexión':'Servicio en preparación'):(online?'Agente Copy Trade conectado':result.agentPaired?'Equipo emparejado · agente Copy Trade sin conexión':'Sin equipo propio emparejado');
  $('ctUpdated').textContent=(managed?serviceState:r)?'Último contacto: '+new Date((managed?serviceState:r).last_seen_at).toLocaleString('es-PR',{timeZone:'America/Puerto_Rico'}):managed?'La conexión se confirmará cuando el servicio de la VPS esté activo.':'Todavía no hay contacto del agente Copy Trade.';
  if($('ctConnectedEmpty'))$('ctConnectedEmpty').hidden=!managed||connectedAccounts.length>0;
  const rows=$('ctStatusRows');rows.replaceChildren();
  for(const f of group?.settings.followers||[]){
   const tr=document.createElement('tr');
   const labels={ok:'Correcta',paused:'Pausada',blocked:'Bloqueada · revisar VPS',error:'Error · revisar VPS',preparing:'Preparando conexión',authorization_required:'Autoriza ejecución demo'};
   const state=f.enabled?(online&&applied?labels[r.followers?.[f.id]]||'Pendiente':'Sin confirmar'):'Desactivada';
   const first=text('td','');const icon=text('span',standalone?String(accountName(f)).slice(-2):'F');icon.className=standalone?'ctAccountAvatar':'ctMiniRole';
   if(standalone){const account=document.createElement('div'),identity=document.createElement('div');account.className='ctAccountCell';identity.append(text('strong',accountName(f)),text('small','MT5 · '+accountServer(f)));account.append(icon,identity);first.append(account);tr.append(first);[Number(f.lot_multiplier)===1?'Mismo lote':f.lot_multiplier+'×',String(f.max_lots)+' lotes'].forEach(v=>tr.append(text('td',v)));}
   else{first.append(icon,document.createTextNode(' '+String(f.login)));tr.append(first);[f.server,f.lot_multiplier+'×',String(f.max_lots)].forEach(v=>tr.append(text('td',v)));}
   const td=document.createElement('td'),pill=text('span',state);pill.className='ctPill';pill.dataset.tone=state==='Correcta'?'active':state.startsWith('Error')||state.startsWith('Bloqueada')?'error':'waiting';td.append(pill);tr.append(td);
   if(standalone){
    const cell=document.createElement('td'),buttons=document.createElement('div'),edit=text('button','Ajustar'),toggle=text('button',f.enabled?'Deshabilitar':'Habilitar');buttons.className='ctRowControls';
    edit.type='button';edit.setAttribute('aria-label','Ajustar '+accountName(f));edit.addEventListener('click',()=>selectEditor('follower',f.id,true));
    toggle.type='button';toggle.dataset.ctToggle=f.id;toggle.disabled=busy||!group.paused||dirty;toggle.setAttribute('aria-label',(f.enabled?'Deshabilitar':'Habilitar')+' '+accountName(f));
    toggle.addEventListener('click',()=>{if(busy||!group.paused||dirty)return;selectEditor('follower',f.id,true);const checkbox=[...$('ctFollowers').children].find(box=>box.dataset.id===f.id)?.querySelector('[name=enabled]');if(checkbox){checkbox.checked=!f.enabled;dirty=true;controls();notice('Cambio pendiente. Guarda los ajustes para aplicarlo.');}});
    buttons.append(edit,toggle);cell.append(buttons);tr.append(cell);
   }
   rows.append(tr);
  }
  if(!followers.length){const row=document.createElement('tr'),cell=text('td','Todavía no hay receptoras guardadas. Configura tus cuentas para comenzar.');cell.colSpan=5;cell.className='ctEmpty';row.append(cell);rows.append(row);
  }
  if(standalone){const key=JSON.stringify([group?.revision,group?.paused,online,serviceOnline,applied,r?.state,r?.followers]);if(key!==activityKey){activityKey=key;if(group)recordActivity($('ctState').textContent+' · '+(online?'Grupo conectado':'Grupo sin confirmar'));else if(managed)recordActivity(serviceOnline?'Servicio de copia conectado. Selecciona tus cuentas para configurar el grupo.':'Esperando la conexión del servicio de copia.');}}
 }
 async function invoke(body){
  if(typeof supabaseClient==='undefined')throw Error('Inicia sesión en el portal');
  const {data,error}=await supabaseClient.functions.invoke('olfx-copy-control',{body});
  if(error){let failure;try{failure=await error.context?.clone().json();}catch{}if(failure?.code==='COPY_ACCESS_REQUIRED')window.dispatchEvent(new Event('olfx-copy-access-revoked'));throw Error(failure?.error||'No se pudo completar la solicitud');}
  if(data?.code==='COPY_ACCESS_REQUIRED')window.dispatchEvent(new Event('olfx-copy-access-revoked'));
  if(data?.error)throw Error(data.error);return data;
 }
 function collect(){
  const account=box=>managed?{account_id:box.querySelector('[name=account_id]').value}:({login:Number(box.querySelector('[name=login]').value),server:box.querySelector('[name=server]').value.trim(),terminal_path:box.querySelector('[name=terminal_path]').value.trim()});
  return {version:managed?2:1,master:account($('ctMaster')),followers:[...$('ctFollowers').children].map(box=>{
   const f={...account(box),id:box.dataset.id,enabled:box.querySelector('[name=enabled]').checked};
   for(const k of ['lot_multiplier','max_lots','max_risk_pct','max_daily_loss_pct','max_positions','max_spread_points','max_entry_drift_points'])f[k]=Number(box.querySelector('[name='+k+']').value);
   const pairs=box.querySelector('[name=symbols]').value.split(',').map(p=>p.trim().split('=').map(s=>s.trim()));
   if(pairs.some(p=>p.length!==2||!p[0]||!p[1])||new Set(pairs.map(p=>p[0])).size!==pairs.length)throw Error('Usa símbolos como XAUUSD=XAUUSD, NAS100=NAS100 sin repetirlos');
   f.symbols=Object.fromEntries(pairs);return f;
  })};
 }
 async function load(replace=true){
  if(busy||!userId())return;
  const stamp=++seq,actor=userId();
  try{const result=await invoke({action:'read',...(standalone?{managed:true}:{})});if(seq!==stamp||actor!==userId())return;loaded=true;
   if(replace)draw(result);else{
    if((group?.revision!==result.group?.revision||(!dirty&&Array.isArray(result.accounts)&&JSON.stringify(connectedAccounts)!==JSON.stringify(result.accounts)))&&!dirty){draw(result);}
    else if(group?.revision===result.group?.revision)runtime(result);
   }
  }catch(e){if(actor===userId()){connectionReadAt=0;renderConnection();notice(e.message,true);}}
 }
 async function mutate(action){
  if(busy)return;
  const actor=userId();busy=true;controls();
  try{
   const body={action,revision:group?.revision??null};
   if(action==='save'){body.settings=collect();body.mode=$('ctMode').value;}
   const result=await invoke(body);if(actor!==userId())return;
   group=result.group;draw({group,agentPaired:false});
   recordActivity(action==='save'?'Configuración guardada; grupo pausado.':action==='pause'?'Pausa del grupo solicitada.':'Inicio del grupo solicitado.');
   notice(action==='save'?'Ajustes guardados. El grupo quedó pausado.':action==='pause'?'Pausa solicitada. Espera la confirmación del agente.':'Inicio solicitado. Espera la confirmación del agente.');
  }catch(e){if(actor===userId()){connectionReadAt=0;renderConnection();notice(e.message,true);}}
  finally{busy=false;controls();if(actor===userId())await load(false);}
 }
 function init(){
  if(started)return;started=true;
  $('ctAdd').addEventListener('click',()=>{if(busy||(group&&!group.paused))return;if($('ctFollowers').children.length>=20){notice('Máximo de 20 receptoras',true);return;}const f=follower();addFollower(f);dirty=true;selectEditor('follower',f.id,true);controls();});
  $('ctForm').addEventListener('input',()=>{dirty=true;controls();});
  $('ctForm').addEventListener('change',()=>{dirty=true;controls();});
  $('ctForm').addEventListener('invalid',e=>{
   if(standalone){
    e.preventDefault();if(invalidTarget)return;invalidTarget=e.target;
    queueMicrotask(()=>{const target=invalidTarget,box=target.closest('.ctFollower');selectEditor(box?'follower':'master',box?.dataset.id,true);let el=target.parentElement;while(el&&el!==page){if(el.tagName==='DETAILS')el.open=true;el=el.parentElement;}target.focus();notice('Completa o corrige «'+target.parentElement.firstChild.textContent+'» antes de guardar.',true);invalidTarget=null;});
   }else{let el=e.target.parentElement;while(el&&el!==page){if(el.tagName==='DETAILS')el.open=true;el=el.parentElement;}}
  },true);
  $('ctForm').addEventListener('submit',e=>{e.preventDefault();mutate('save');});
  $('ctPause').addEventListener('click',()=>mutate('pause'));
  $('ctResume').addEventListener('click',()=>mutate('resume'));
  $('ctRefresh').addEventListener('click',()=>{if(dirty){notice('Guarda tus cambios antes de actualizar',true);return;}load();});
  if(standalone){
   $('ctConfigureMaster').addEventListener('click',()=>selectEditor('master',null,true));
   $('ctEditMaster').addEventListener('click',()=>selectEditor('master',null,true));
   $('ctQuickAdd').addEventListener('click',()=>$('ctAdd').click());
   $('ctMasterTab').addEventListener('click',()=>selectEditor('master'));
   $('ctFollowerTab').addEventListener('click',()=>selectEditor('follower'));
   $('ctSelectedFollower').addEventListener('change',e=>selectEditor('follower',e.target.value));
   for(const link of document.querySelectorAll('[data-ct-nav]'))link.addEventListener('click',()=>{for(const item of document.querySelectorAll('[data-ct-nav]')){const active=item===link;item.classList.toggle('active',active);if(active)item.setAttribute('aria-current','page');else item.removeAttribute('aria-current');}});
  }
 }
 function visibility(){
  const id=userId(),visible=!page.classList.contains('hidden')&&!$('portal')?.classList.contains('hidden')&&!document.hidden;
  if(id!==owner)document.dispatchEvent(new CustomEvent('olfx-copy-runtime',{detail:{group:null,result:{}}}));
  if(id!==owner){owner=id;seq++;group=null;dirty=false;loaded=false;$('ctMaster').replaceChildren();$('ctFollowers').replaceChildren();$('ctStatusRows').replaceChildren();notice('');$('ctState').textContent='Sin cargar';$('ctAgent').textContent='';$('ctUpdated').textContent='';$('ctCount').textContent='—';$('ctEnabledCount').textContent='—';$('ctMasterName').textContent='Sin configurar';$('ctMasterServer').textContent='—';$('ctMasterMode').textContent='Sin modo configurado';delete $('ctState').dataset.tone;delete $('ctAgent').dataset.tone;if(standalone){connectionReadAt=0;renderConnection();selectedFollower=null;editorKind='master';activityKey='';activity=[];connectedAccounts=[];managed=false;serviceState=null;$('ctActivityList').replaceChildren(text('li','La actividad aparecerá al conectar tu grupo.'));$('ctSelectedFollower').replaceChildren();}}
  if(timer){clearTimeout(timer);timer=null;}
  if(!visible||!id)return;
  init();if(!loaded&&!busy)load();
  timer=setTimeout(async()=>{await load(false);visibility();},5000);
 }
 new MutationObserver(visibility).observe(page,{attributes:true,attributeFilter:['class']});
 if($('portal'))new MutationObserver(visibility).observe($('portal'),{attributes:true,attributeFilter:['class']});
 document.addEventListener('visibilitychange',visibility);
 window.addEventListener('olfx-copy-auth',visibility);
 window.olonCopyTrade={load};visibility();
})();
