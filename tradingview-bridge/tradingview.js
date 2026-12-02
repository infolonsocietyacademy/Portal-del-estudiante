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
 async function openManage(){
  if(manage())return manage();
  const button=await wait(()=>text('button','Manage access'),'Inicia sesión en TradingView con la cuenta autora del indicador. Si hay un anuncio, ciérralo y vuelve a intentarlo.');
  button.click();return wait(manage,'No se pudo abrir Manage access.');
 }
 async function findUser(dialog,username){
  const search=await wait(()=>one('input[role="searchbox"]',dialog),'TradingView cambió su búsqueda de usuarios.');
  fill(search,username);
  return wait(()=>Array.from(dialog.querySelectorAll('[data-username]')).find(el=>visible(el)&&el.dataset.username.toLowerCase()===username.toLowerCase()),'No se encontró el usuario exacto en TradingView.');
 }
 async function openDate(row){
  const date=one('span[class*="expiration-"]',row);
  if(!date)throw new Error('TradingView cambió el control de permisos. El acceso no fue confirmado.');
  date.click();return wait(expiration,'No se pudo abrir Set expiration date.');
 }
 async function run(job){
  if(!/^[A-Za-z0-9_-]{3,30}$/.test(job.username)||!/^\d{4}-\d{2}-\d{2}$/.test(job.expiresOn))throw new Error('Usuario o fecha inválidos.');
  let dialog=await openManage();
  const add=text('[role="tab"]','Add new users',dialog);if(!add)throw new Error('TradingView cambió el formulario de accesos.');
  add.click();dialog=await wait(manage,'No se pudo abrir la búsqueda de usuarios.');
  const user=await findUser(dialog,job.username);
  let form=await openDate(user);
  const noExpiry=one('input[type="checkbox"]',form),input=one('input[placeholder="YYYY-MM-DD"]',form);
  if(!noExpiry||!input)throw new Error('No se identificó el calendario de TradingView.');
  if(noExpiry.checked||input.value!==job.expiresOn){
   if(noExpiry.checked)noExpiry.click();
   await wait(()=>!input.disabled,'No se pudo habilitar la fecha.');
   fill(input,job.expiresOn);
   await wait(()=>input.value===job.expiresOn&&input.getAttribute('aria-invalid')!=='true'&&!noExpiry.checked,'TradingView rechazó la fecha de vencimiento.');
   const valid=await chrome.runtime.sendMessage({type:'JOB',id:job.id});
   if(!valid?.ok)throw new Error('La conexión expiró antes de conceder el acceso.');
   const apply=one('button[data-qa-id="submit-button"]',form);
   if(!apply||apply.disabled)throw new Error('TradingView no permite aplicar este permiso.');
   apply.click();
  }else{
   const cancel=one('button[name="cancel"]',form);if(!cancel)throw new Error('No se pudo cerrar el calendario.');cancel.click();
  }
  dialog=await wait(manage,'TradingView no confirmó el cambio. Revisa el permiso antes de reintentar.');
  // Reopen to verify the saved permission, rather than trusting the Apply click.
  const close=one('button[data-qa-id="close"]',dialog);if(!close)throw new Error('No se pudo verificar el permiso guardado.');close.click();
  await wait(()=>!manage(),'No se pudo cerrar el diálogo de acceso.');
  dialog=await openManage();
  const granted=text('[role="tab"]','Access granted',dialog);if(!granted)throw new Error('No se pudo consultar Access granted.');granted.click();dialog=await wait(manage,'No se pudo consultar el permiso guardado.');
  const saved=await findUser(dialog,job.username);
  if(!one('[data-name="manage-access-dialog-item-remove-button"]',saved))throw new Error('El usuario todavía no figura en Access granted.');
  form=await openDate(saved);
  const savedInput=one('input[placeholder="YYYY-MM-DD"]',form),savedNoExpiry=one('input[type="checkbox"]',form);
  const verified=!!savedInput&&!!savedNoExpiry&&!savedNoExpiry.checked&&savedInput.value===job.expiresOn;
  const cancel=one('button[name="cancel"]',form);if(cancel)cancel.click();
  if(!verified)throw new Error('La fecha guardada en TradingView no coincide. Revisa Manage access.');
  return {verified:true,username:job.username,expiresOn:job.expiresOn};
 }
 // Exposed only inside the extension's isolated world, to exercise the DOM workflow in tests.
 globalThis.olfxTvDom={run};
 const id=new URLSearchParams(location.hash.slice(1)).get('olfx-job');
 if(!id)return;
 void(async()=>{
  const job=await chrome.runtime.sendMessage({type:'JOB',id});
  if(!job?.ok)return;
  const status=document.createElement('div');status.setAttribute('role','status');
  status.style.cssText='position:fixed;left:16px;bottom:16px;z-index:2147483647;background:#171c25;color:#fff;padding:16px;border:1px solid #b39754;border-radius:10px;font:15px/1.5 sans-serif;max-width:400px';
  status.textContent='OLFX: configurando el acceso de @'+job.username+'. No cambies esta pestaña hasta terminar.';document.body.append(status);
  try{
   const result=await run(job);
   const reply=await chrome.runtime.sendMessage({type:'COMPLETE',id,...result});
   status.textContent=reply?.ok?'OLFX: usuario y vencimiento verificados en Manage access. Puedes volver al portal.':'OLFX: permiso verificado; vuelve al portal para revisar el estado.';
  }catch(e){
   await chrome.runtime.sendMessage({type:'COMPLETE',id,verified:false,error:e.message});status.textContent='OLFX: '+e.message;
  }
 })();
})();
