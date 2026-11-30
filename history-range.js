/* One date range for personal performance; raw account records remain intact. */
(() => {
  'use strict';
  const core=window.olonAnalyticsCore;
  let start=null,owner=null;
  function today(){
    const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Puerto_Rico',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
    return ['year','month','day'].map(k=>parts.find(p=>p.type===k).value).join('-');
  }
  function bounds(){return start===null?null:{valid:true,start,end:today()};}
  function includes(row){const b=bounds();return !b||core.validDate(row.date)&&(!b.start||row.date>=b.start)&&row.date<=b.end;}
  function sync(){
    for(const bar of document.querySelectorAll('.olHistoryRange')){
      const input=bar.querySelector('input');input.max=today();input.value=start||'';
      bar.querySelector('time').textContent=today();
      bar.querySelector('time').dateTime=today();
      bar.querySelector('[role=status]').textContent=start===null?'Elige una fecha para consultar tus resultados hasta hoy.':(start?'Desde '+start:'Todo el historial')+' hasta '+today()+'. Balance y equity muestran la última lectura de la cuenta.';
    }
  }
  function apply(value){
    if(value!==''&&(!core.validDate(value)||value>today()))return false;
    start=value;sync();
    window.dispatchEvent(new CustomEvent('olon:history-range'));
    window.renderRecordViews?.();
    return true;
  }
  function mount(){
    for(const id of ['dashboard','comparacion','historial']){
      const page=document.getElementById(id);if(!page||page.querySelector('.olHistoryRange'))continue;
      const form=document.createElement('form');form.className='olHistoryRange';form.setAttribute('aria-label','Historial desde una fecha hasta hoy');
      form.innerHTML='<label>Desde<input type="date" aria-label="Fecha inicial del historial" required></label><div class="olRangeEnd"><span>Hasta hoy</span><time></time></div><button type="submit" class="btn secondary">Aplicar</button><button type="button" class="btn secondary" data-range-all>Todo el historial</button><p role="status" aria-live="polite"></p>';
      form.addEventListener('submit',e=>{e.preventDefault();if(form.reportValidity())apply(form.querySelector('input').value);});
      form.querySelector('[data-range-all]').addEventListener('click',()=>apply(''));
      page.prepend(form);
    }
    sync();
  }
  window.olonHistoryRange={today,bounds,includes,apply,mount,resetForUser(id){if(owner!==id){owner=id;start=null;sync();}}};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>requestAnimationFrame(mount),{once:true});else mount();
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){sync();if(bounds())window.renderRecordViews?.();}});
})();
