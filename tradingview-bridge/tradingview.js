/* UI automation against controls observed on the author's TradingView page.
   It never uses undocumented endpoints, passwords, or cookies. */
(() => {
 'use strict';
 const visible=el=>!!el&&el.getClientRects().length>0;
 const one=(selector,root=document)=>Array.from(root.querySelectorAll(selector)).find(visible);
 const text=(selector,value,root=document)=>Array.from(root.querySelectorAll(selector)).find(el=>visible(el)&&el.textContent.trim()===value);
 const wait=async(fn,what,timeout=20000)=>{
  const until=Date.now()+timeout;
  while(Date.now()<until){const value=fn();if(value)return value;await new Promise(r=>setTimeout(r,100));}
  throw new Error(what);
 };
 function fill(input,value){
  if(input.disabled||input.readOnly)throw new Error('El campo de TradingView no permite editarse.');
  input.focus();Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);
  input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));input.blur();
 }
 const manage=()=>one('[role="dialog"][data-name="manage-access-dialog"]');
 const expiration=()=>one('[role="dialog"][data-name="set-date-dialog"]');
 const inlineCalendar=()=>{
  const toggle=one('input[role="switch"]');
  for(let parent=toggle?.parentElement;parent;parent=parent.parentElement){
   if(one('button[aria-label^="Next month,"]',parent))return parent;
  }
  return null;
 };
 const dateValue=value=>new Date(value+'T12:00:00Z');
 const normalize=value=>String(value||'').replace(/\s+/g,' ').trim().toLowerCase();
 const dateMatches=(row,value)=>normalize(one('span[class*="expiration-"]',row)?.textContent)===normalize(new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'short',day:'numeric',year:'numeric'}).format(dateValue(value)));
 const progress=async(job,phase)=>{await chrome.runtime.sendMessage({type:'PROGRESS',id:job.id,phase});};
 async function validJob(job){const valid=await chrome.runtime.sendMessage({type:'JOB',id:job.id});if(!valid?.ok)throw new Error('La conexión expiró antes de conceder el acceso.');}
 async function setInlineDate(job){
  const target=new Intl.DateTimeFormat('en-GB',{timeZone:'UTC',weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(dateValue(job.expiresOn)).replace(',','');
  const targetMonth=Number(job.expiresOn.slice(0,4))*12+Number(job.expiresOn.slice(5,7))-1;
  const months=['January','February','March','April','May','June','July','August','September','October','November','December'];
  for(let step=0;step<=121;step++){
   const calendar=await wait(inlineCalendar,'No se pudo abrir el calendario de TradingView.');
   const day=Array.from(calendar.querySelectorAll('button[role="cell"]')).find(el=>el.getAttribute('aria-label')===target&&visible(el));
   if(day){
    if(day.disabled||day.getAttribute('aria-disabled')==='true')throw new Error('TradingView no permite seleccionar esa fecha.');
    await validJob(job);
    const toggle=one('input[role="switch"]',calendar);if(toggle?.checked)toggle.click();
    const current=inlineCalendar();
    const confirmedDay=Array.from(current.querySelectorAll('button[role="cell"]')).find(el=>el.getAttribute('aria-label')===target);
    if(!confirmedDay)throw new Error('El calendario cambió. Vuelve a sincronizar.');
    confirmedDay.click();return;
   }
   const next=one('button[aria-label^="Next month,"]',calendar);
   const label=next?.getAttribute('aria-label')||'';
   const parsed=label.match(/^Next month, ([A-Za-z]+) (\d{4})$/);
   if(!parsed||!months.includes(parsed[1]))throw new Error('No se identificó el mes del calendario de TradingView.');
   const currentMonth=Number(parsed[2])*12+months.indexOf(parsed[1])-1;
   const navigation=one(targetMonth<currentMonth?'button[aria-label^="Previous month,"]':'button[aria-label^="Next month,"]',calendar);
   if(!navigation||navigation.disabled)throw new Error('TradingView no permite navegar hasta esa fecha.');
   navigation.click();
   await wait(()=>{const c=inlineCalendar();return c&&one('button[aria-label^="Next month,"]',c)?.getAttribute('aria-label')!==label;},'No se pudo cambiar de mes en TradingView.');
  }
  throw new Error('La fecha está fuera del calendario admitido.');
 }
 async function openManage(){
  if(manage())return manage();
  const button=await wait(()=>text('button','Manage access'),'Inicia sesión en TradingView con la cuenta autora del indicador. Si hay un anuncio, ciérralo y vuelve a intentarlo.');
  button.click();return wait(manage,'No se pudo abrir Manage access.');
 }
 async function findUser(dialog,username,optional=false,absenceDelay=500){
  const search=await wait(()=>one('input[role="searchbox"]',dialog),'TradingView cambió su búsqueda de usuarios.');
  fill(search,username);
  const started=Date.now();
  const result=await wait(()=>{
   const row=Array.from(dialog.querySelectorAll('[data-username]')).find(el=>visible(el)&&el.dataset.username.toLowerCase()===username.toLowerCase());
   if(row)return row;
   if(optional&&Date.now()-started>=absenceDelay&&search.value===username&&!one('[role="progressbar"],[aria-busy="true"]',dialog)&&dialog.textContent.includes('No users here yet.'))return {missing:true};
   return null;
  },'No se encontró el usuario exacto en TradingView.');
  return result.missing?null:result;
 }
 async function openDate(row){
  const date=one('span[class*="expiration-"]',row);
  if(!date)throw new Error('TradingView cambió el control de permisos. El acceso no fue confirmado.');
  date.click();return wait(()=>expiration()||inlineCalendar(),'No se pudo abrir el control de vencimiento de TradingView.');
 }
 async function grant(job){
  if(!/^[A-Za-z0-9_-]{3,30}$/.test(job.username)||!/^\d{4}-\d{2}-\d{2}$/.test(job.expiresOn))throw new Error('Usuario o fecha inválidos.');
  await progress(job,'locating');
  let dialog=await openManage();
  const existingTab=text('[role="tab"]','Access granted',dialog);if(!existingTab)throw new Error('TradingView cambió el formulario de accesos.');
  existingTab.click();dialog=await wait(manage,'No se pudo abrir la búsqueda de accesos.');
  let user=await findUser(dialog,job.username,true);
  if(!user){
   const add=text('[role="tab"]','Add new users',dialog);if(!add)throw new Error('TradingView cambió el formulario de accesos.');
   add.click();dialog=await wait(manage,'No se pudo abrir la búsqueda de usuarios.');
   user=await findUser(dialog,job.username);
  }
  if(!dateMatches(user,job.expiresOn)){
   await progress(job,'saving');
   const form=await openDate(user);
   if(form.getAttribute('data-name')==='set-date-dialog'){
    const noExpiry=one('input[type="checkbox"]',form),input=one('input[placeholder="YYYY-MM-DD"]',form);
    if(!noExpiry||!input)throw new Error('No se identificó el calendario de TradingView.');
    if(noExpiry.checked)noExpiry.click();
    await wait(()=>!input.disabled,'No se pudo habilitar la fecha.');
    fill(input,job.expiresOn);
    await wait(()=>input.value===job.expiresOn&&input.getAttribute('aria-invalid')!=='true'&&!noExpiry.checked,'TradingView rechazó la fecha de vencimiento.');
    await validJob(job);
    const apply=one('button[data-qa-id="submit-button"]',form);
    if(!apply||apply.disabled)throw new Error('TradingView no permite aplicar este permiso.');
    apply.click();
   }else await setInlineDate(job);
  }
  await progress(job,'verifying');
  dialog=await wait(manage,'TradingView no confirmó el cambio. Revisa el permiso antes de reintentar.');
  // Reopen to verify the saved permission, rather than trusting the Apply click.
  const close=one('button[data-qa-id="close"]',dialog);if(!close)throw new Error('No se pudo verificar el permiso guardado.');close.click();
  await wait(()=>!manage(),'No se pudo cerrar el diálogo de acceso.');
  dialog=await openManage();
  const granted=text('[role="tab"]','Access granted',dialog);if(!granted)throw new Error('No se pudo consultar Access granted.');granted.click();dialog=await wait(manage,'No se pudo consultar el permiso guardado.');
  const saved=await findUser(dialog,job.username);
  if(!one('[data-name="manage-access-dialog-item-remove-button"]',saved))throw new Error('El usuario todavía no figura en Access granted.');
  // Existing grants use an inline calendar, not the new-user Set expiration date dialog.
  // The server-refreshed Access granted row is the authoritative saved value.
  if(!dateMatches(saved,job.expiresOn))throw new Error('La fecha guardada en TradingView no coincide. Revisa Manage access.');
  return {verified:true,username:job.username,expiresOn:job.expiresOn};
 }
 async function revoke(job){
  if(!/^[A-Za-z0-9_-]{3,30}$/.test(job.username))throw new Error('Usuario inválido.');
  await progress(job,'locating');
  let dialog=await openManage();
  const granted=text('[role="tab"]','Access granted',dialog);
  if(!granted)throw new Error('No se pudo consultar Access granted.');
  granted.click();dialog=await wait(manage,'No se pudo consultar el acceso.');
  const user=await findUser(dialog,job.username,true,2000);
  if(user){
   const remove=one('[data-name="manage-access-dialog-item-remove-button"]',user);
   if(!remove)throw new Error('No se identificó el botón para eliminar el acceso de este usuario.');
   await validJob(job);await progress(job,'removing');remove.click();
   // Require the exact row to disappear; a blocked click or changed UI is a failure.
   await wait(()=>!Array.from(manage()?.querySelectorAll('[data-username]')||[]).some(el=>visible(el)&&el.dataset.username.toLowerCase()===job.username.toLowerCase()),'TradingView no confirmó la eliminación. Revisa Manage access.');
  }
  await progress(job,'verifying');
  dialog=await wait(manage,'No se pudo verificar la eliminación.');
  const close=one('button[data-qa-id="close"]',dialog);
  if(!close)throw new Error('No se pudo volver a consultar el acceso.');
  close.click();await wait(()=>!manage(),'No se pudo cerrar Manage access.');
  dialog=await openManage();
  const tab=text('[role="tab"]','Access granted',dialog);
  if(!tab)throw new Error('No se pudo verificar Access granted.');tab.click();
  dialog=await wait(manage,'No se pudo consultar el permiso guardado.');
  if(await findUser(dialog,job.username,true,2000))throw new Error('El usuario todavía tiene acceso en TradingView.');
  return {verified:true,removed:true,action:'revoke',username:job.username,expiresOn:job.expiresOn};
 }
 const run=job=>job.action==='revoke'?revoke(job):grant(job);
 // Exposed only inside the extension's isolated world, to exercise the DOM workflow in tests.
 globalThis.olfxTvDom={run};
 const id=new URLSearchParams(location.hash.slice(1)).get('olfx-job');
 if(!id)return;
 void(async()=>{
  let job;
  for(let attempt=0;attempt<10;attempt++){
   job=await chrome.runtime.sendMessage({type:'JOB',id});if(job?.ok)break;
   await new Promise(resolve=>setTimeout(resolve,200));
  }
  if(!job?.ok)return;
  const status=document.createElement('div');status.setAttribute('role','status');
  status.style.cssText='position:fixed;left:16px;bottom:16px;z-index:2147483647;background:#171c25;color:#fff;padding:16px;border:1px solid #b39754;border-radius:10px;font:15px/1.5 sans-serif;max-width:400px';
  status.textContent='OLFX: '+(job.action==='revoke'?'eliminando':'configurando')+' el acceso de @'+job.username+'. No cambies esta pestaña hasta terminar.';document.body.append(status);
  try{
   const result=await run(job);
   const reply=await chrome.runtime.sendMessage({type:'COMPLETE',id,...result});
   status.textContent=reply?.ok&&job.action==='revoke'?'OLFX: acceso eliminado y verificado. Puedes volver al portal.':reply?.ok?'OLFX: usuario y vencimiento verificados en Manage access. Puedes volver al portal.':'OLFX: permiso verificado; vuelve al portal para revisar el estado.';
  }catch(e){
   await chrome.runtime.sendMessage({type:'COMPLETE',id,verified:false,error:e.message});status.textContent='OLFX: '+e.message;
  }
 })();
})();
