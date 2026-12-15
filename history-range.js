/* One date range for personal performance; raw account records remain intact. */
(() => {
  'use strict';
  const core=window.olonAnalyticsCore;
  let start=null,owner=null,quick=null,selectedMonth=null;
  let drafts=new WeakMap();
  const storageKey=id=>'olon_history_range_v1_'+id;
  function save(){
    if(!owner||start===null)return;
    try{localStorage.setItem(storageKey(owner),JSON.stringify({start,quick,selectedMonth}));}catch{}
  }
  function restore(id){
    owner=id;start=null;quick=null;selectedMonth=null;drafts=new WeakMap();
    if(!id)return;
    try{
      const state=JSON.parse(localStorage.getItem(storageKey(id))||'null');
      if(!state||typeof state.start!=='string')return;
      const now=today();
      if(state.start!==''&&(!core.validDate(state.start)||state.start>now))return;
      start=state.start;
      if(['today','week','month'].includes(state.quick)){
        quick=state.quick;start=quickStart(quick);
      }else if(typeof state.selectedMonth==='string'&&/^\d{4}-\d{2}$/.test(state.selectedMonth)&&state.selectedMonth+'-01'===start){
        selectedMonth=state.selectedMonth;
      }
    }catch{}
  }
  function ensureOwner(){
    let id=null;
    try{id=currentUser?.id||null;}catch{}
    if(id&&id!==owner)restore(id);
  }
  function quickStart(period){
    const value=today();
    if(period==='today')return value;
    if(period==='month')return value.slice(0,7)+'-01';
    const date=new Date(value+'T12:00:00Z');date.setUTCDate(date.getUTCDate()-6);
    return date.toISOString().slice(0,10);
  }
  function today(){
    const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Puerto_Rico',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
    return ['year','month','day'].map(k=>parts.find(p=>p.type===k).value).join('-');
  }
  function bounds(){
    if(start===null)return null;
    const now=today();
    const monthEnd=selectedMonth?new Date(Date.UTC(Number(selectedMonth.slice(0,4)),Number(selectedMonth.slice(5,7)),0)).toISOString().slice(0,10):now;
    return {valid:true,start,end:monthEnd<now?monthEnd:now};
  }
  function summaryBounds(){return bounds()||core.range('month',core.today());}
  function includes(row){const b=bounds();return !b||core.validDate(row.date)&&(!b.start||row.date>=b.start)&&row.date<=b.end;}
  function sync(){
    for(const bar of document.querySelectorAll('.olHistoryRange')){
      const input=bar.querySelector('input'),max=today(),value=drafts.has(input)?drafts.get(input):start||'';
      if(input.max!==max)input.max=max;
      if(input.value!==value)input.value=value;
      const display=bar.querySelector('.olfxDateDisplay');if(display&&display.textContent!==(input.value||'Elegir fecha'))display.textContent=input.value||'Elegir fecha';
      for(const button of bar.querySelectorAll('[data-range-quick]'))button.setAttribute('aria-pressed',String(button.dataset.rangeQuick===quick));
      const end=bounds()?.end||today();
      bar.querySelector('time').textContent=end;
      bar.querySelector('time').dateTime=end;
      bar.querySelector('.olRangeEnd span').textContent=end===today()?'Hasta hoy':'Hasta';
      bar.querySelector('[role=status]').textContent=start===null?'Elige una fecha para consultar tus resultados hasta hoy.':(start?'Desde '+start:'Todo el historial')+' hasta '+end+'. Balance y equity muestran la última lectura de la cuenta.';
    }
  }
  function apply(value,period=null){
    if(value!==''&&(!core.validDate(value)||value>today()))return false;
    ensureOwner();start=value;quick=period;selectedMonth=null;drafts=new WeakMap();save();sync();
    window.dispatchEvent(new CustomEvent('olon:history-range'));
    window.renderRecordViews?.();
    return true;
  }
  function applyMonth(value){
    if(value==='')return apply('');
    if(!/^\d{4}-\d{2}$/.test(value)||!core.validDate(value+'-01')||value>today().slice(0,7))return false;
    ensureOwner();selectedMonth=value;start=value+'-01';quick=null;drafts=new WeakMap();save();sync();
    window.dispatchEvent(new CustomEvent('olon:history-range'));
    window.renderRecordViews?.();
    return true;
  }
  function mount(){
    for(const id of ['dashboard','comparacion','historial']){
      const page=document.getElementById(id);if(!page||page.querySelector('.olHistoryRange'))continue;
      const form=document.createElement('form');form.className='olHistoryRange';form.setAttribute('aria-label','Historial desde una fecha hasta hoy');
      form.innerHTML='<label class="dateStart"><span>Desde</span><span class="dateSurface"><span class="olfxDateDisplay">Elegir fecha</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v5m10-5v5M3 11h18"/></svg><input type="date" aria-label="Fecha inicial del historial" required></span></label><div class="olRangeEnd"><span>Hasta hoy</span><time></time></div><button type="submit" class="btn secondary">Aplicar</button><button type="button" class="btn secondary" data-range-all>Todo el historial</button><p role="status" aria-live="polite"></p>';
      if(id==='historial'){
        const presets=document.createElement('div');presets.className='historyQuickPeriods';presets.setAttribute('role','group');presets.setAttribute('aria-label','Períodos rápidos');
        for(const [period,label] of [['today','Hoy'],['week','7 días'],['month','Este mes']]){
          const button=document.createElement('button');button.type='button';button.dataset.rangeQuick=period;button.textContent=label;button.setAttribute('aria-pressed','false');
          button.addEventListener('click',()=>apply(quickStart(period),period));presets.append(button);
        }
        form.prepend(presets);
        form.querySelector('[type=submit]').classList.remove('secondary');
      }
      const dateInput=form.querySelector('input');
      const dateDisplay=form.querySelector('.olfxDateDisplay');
      dateInput.addEventListener('input',()=>{
        drafts.set(dateInput,dateInput.value);
        dateDisplay.textContent=dateInput.value||'Elegir fecha';
      });
      // Save a completed native date selection immediately; Apply remains available.
      dateInput.addEventListener('change',()=>{
        drafts.set(dateInput,dateInput.value);
        dateDisplay.textContent=dateInput.value||'Elegir fecha';
        if(dateInput.value&&dateInput.validity.valid)apply(dateInput.value);
      });
      form.addEventListener('submit',e=>{e.preventDefault();if(form.reportValidity())apply(form.querySelector('input').value);});
      form.querySelector('[data-range-all]').addEventListener('click',()=>apply(''));
      page.prepend(form);
    }
    ensureOwner();sync();
  }
  window.olonHistoryRange={today,bounds,summaryBounds,includes,apply,applyMonth,selectedMonth:()=>selectedMonth,mount,resetForUser(id){if(owner!==id){restore(id);sync();}}};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>requestAnimationFrame(mount),{once:true});else mount();
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){ensureOwner();if(quick){start=quickStart(quick);save();}sync();if(bounds())window.renderRecordViews?.();}});
})();
