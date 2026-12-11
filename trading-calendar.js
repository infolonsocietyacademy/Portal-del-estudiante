/* Trading calendar 2.0 using the original portal's live ledger. */
(()=>{
'use strict';
const {summarize,dateKey,monthKey,shiftMonth,monthCells,rowsForMonth,money}=window.olonCalendarModel;
let records=[];
const activeTrades=()=>records;
const root=document.getElementById('trader-calendar');
if(root){
 const $=id=>document.getElementById(id);const marketToday=()=>window.olonMtRecords?.calendarToday?.()||window.olonAnalyticsCore.today();let today=marketToday();const months=['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
 const byDate=new Map();function rebuild(){today=marketToday();byDate.clear();for(const trade of activeTrades()){if(!byDate.has(trade.date))byDate.set(trade.date,[]);byDate.get(trade.date).push(trade);}}rebuild();
 let year=Number(today.slice(0,4)),month=Number(today.slice(5,7))-1,selected=today,scope=null,followMarket=true;
 const selectLatest=()=>{const current=marketToday();const latest=records.filter(r=>window.olonAnalyticsCore.trade(r)&&r.date<=current).reduce((d,r)=>r.date>d?r.date:d,'');selected=latest||current;year=Number(selected.slice(0,4));month=Number(selected.slice(5,7))-1;};
 const describe=key=>new Intl.DateTimeFormat('es-PR',{timeZone:'UTC',weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(new Date(key+'T12:00:00Z'));
 const tone=s=>!s.count?'empty':s.netCents>0?'positive':s.netCents<0?'negative':'flat';
 function selectDate(key,focus=false){
  followMarket=false;
  const parsed=new Date(key+'T12:00:00Z');if(parsed.getUTCFullYear()<2000||parsed.getUTCFullYear()>2100)return;
  year=parsed.getUTCFullYear();month=parsed.getUTCMonth();selected=key;render(focus);
 }
 function renderSession(){
  const dayRows=byDate.get(selected)||[],trades=dayRows.filter(window.olonAnalyticsCore.trade),s=summarize(dayRows);
  $('calendar-session-date').textContent=describe(selected);
  $('calendar-session-net').textContent=money(s.netCents,true);$('calendar-session-net').dataset.tone=tone(s);
  $('calendar-session-count').textContent=s.count+' '+(s.count===1?'operación':'operaciones');
  $('calendar-session-winrate').textContent=s.winRate==null?'—':s.winRate.toFixed(1)+'%';
  $('calendar-session-wins').textContent=s.wins;$('calendar-session-losses').textContent=s.losses;$('calendar-session-be').textContent=s.breakeven;
  $('calendar-session-empty').hidden=!!s.count;$('calendar-trades').hidden=!s.count;$('calendar-session-stats').hidden=!s.count;
  const list=$('calendar-trades');list.replaceChildren();
  for(const trade of trades){
   const row=document.createElement('li');row.className='calendar-trade';
   const info=document.createElement('div'),symbol=document.createElement('strong'),detail=document.createElement('small'),net=document.createElement('b');
   symbol.textContent=trade.trade_instrument||'MT4/MT5';detail.textContent=(trade.trade_side==='buy'?'Compra':trade.trade_side==='sell'?'Venta':'Cierre')+' · '+(trade.trade_time||'—')+' MT5';net.textContent=money(trade.netCents,true);net.dataset.tone=trade.netCents>0?'positive':trade.netCents<0?'negative':'flat';info.append(symbol,detail);row.append(info,net);list.append(row);
  }
  const cash=$('calendar-cashflows');cash.replaceChildren();
  const labels={deposit:'Depósitos',withdrawal:'Retiros',transfer_in:'Transferencias recibidas',transfer_out:'Transferencias enviadas',balance_adjustment:'Ajustes de balance',credit:'Créditos MT5'};
  for(const [field,value] of Object.entries(window.olonCalendarModel.cashTotals(dayRows))){
   if(!value)continue;
   const row=document.createElement('div'),label=document.createElement('span'),amount=document.createElement('b');
   label.textContent=labels[field];amount.textContent=money(field==='withdrawal'||field==='transfer_out'?-value:value,true);row.append(label,amount);cash.append(row);
  }
  $('calendar-session-empty').querySelector('h4').textContent=dayRows.length?'Movimientos de capital.':'Un día sin registros.';
  $('calendar-empty-message').textContent=dayRows.length?'Este día solo tiene movimientos de capital.':'No hay operaciones registradas para este día.';
 }
 function render(focus=false){
  const rows=rowsForMonth(activeTrades(),year,month),summary=summarize(rows),cells=monthCells(year,month);
  $('calendarMonthLabel').textContent=months[month]+' '+year;
  $('calendar-month-picker').value=monthKey(year,month);
  $('calendarMonthNet').textContent=money(summary.netCents,true);$('calendarMonthNet').dataset.tone=tone(summary);
  $('calendar-total-count').textContent=summary.count;
  $('calendar-total-winrate').textContent=summary.winRate==null?'—':summary.winRate.toFixed(1)+'%';
  $('calendar-total-wins').textContent=summary.count?summary.wins+' de '+summary.count+' ganadoras':'Sin operaciones';
  $('calendar-total-days').textContent=summary.positiveDays;
  $('calendar-active-days').textContent=summary.activeDays+' '+(summary.activeDays===1?'día con actividad':'días con actividad');
  $('calendar-negative-days').textContent=summary.negativeDays+' '+(summary.negativeDays===1?'día negativo':'días negativos');
  $('calendar-month-empty').hidden=!!summary.count;
  $('calendar-best-day').textContent=summary.bestDay&&summary.bestDay.netCents>0?'Mejor día: '+new Intl.DateTimeFormat('es-PR',{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(summary.bestDay.date+'T12:00:00Z'))+' · '+money(summary.bestDay.netCents):'Sin resultados en este mes';
  $('calendar-prev').disabled=year===2000&&month===0;$('calendar-next').disabled=year===2100&&month===11;
  const grid=$('calendar-grid');grid.replaceChildren();grid.setAttribute('aria-label','Calendario de trading de '+months[month]+' '+year);
  for(let index=0;index<cells.length;index+=7){
   const row=document.createElement('div');row.className='calendar-week-row';row.setAttribute('role','row');
   const weekCells=cells.slice(index,index+7),weekTrades=[];
   for(const cell of weekCells){
    const trades=byDate.get(cell.date)||[],s=summarize(trades),holder=document.createElement('div'),button=document.createElement('button');
    if(cell.inMonth)weekTrades.push(...trades);
    holder.className='calendar-gridcell';holder.setAttribute('role','gridcell');
    button.type='button';button.className='calendar-day-cell';button.dataset.date=cell.date;button.dataset.tone=tone(s);
    if(!cell.inMonth)button.classList.add('outside-month');
    if(cell.date===today){button.classList.add('is-today');button.setAttribute('aria-current','date');}
    button.setAttribute('aria-pressed',String(cell.date===selected));button.tabIndex=cell.date===selected?0:-1;
    button.setAttribute('aria-label',describe(cell.date)+(s.count?': '+money(s.netCents,true)+', '+s.count+' '+(s.count===1?'operación':'operaciones'):(trades.length?': movimientos de capital':': sin operaciones')));
    const number=document.createElement('span');number.className='calendar-day-number';number.textContent=cell.day;button.append(number);
    if(s.count){
     const amount=document.createElement('strong'),wide=document.createElement('span'),compact=document.createElement('span'),count=document.createElement('small');
     amount.className='calendar-day-amount';wide.className='calendar-wide-amount';wide.textContent=money(s.netCents);compact.className='calendar-compact-amount';compact.textContent=money(s.netCents).replace('$','');amount.append(wide,compact);count.className='calendar-day-count';count.textContent=s.count+' '+(s.count===1?'op.':'ops.');button.append(amount,count);
    }else{const empty=document.createElement('span');empty.className=trades.length?'calendar-day-count':'calendar-day-dash';empty.textContent=trades.length?'Capital':'—';button.append(empty);}
    button.addEventListener('click',()=>selectDate(cell.date));holder.append(button);row.append(holder);
   }
   const total=summarize(weekTrades),week=document.createElement('div'),label=document.createElement('span'),net=document.createElement('strong'),count=document.createElement('small');
   week.className='calendar-week-total';week.setAttribute('role','gridcell');week.dataset.tone=tone(total);label.textContent='SEM. '+(index/7+1);net.textContent=total.count?money(total.netCents):'—';count.textContent=total.count+' ops.';week.append(label,net,count);row.append(week);grid.append(row);
  }
  renderSession();
  if(focus)grid.querySelector('button[data-date="'+selected+'"]')?.focus({preventScroll:true});
 }
 function changeMonth(delta){
  followMarket=false;
  const target=shiftMonth(year,month,delta);if(target.year<2000||target.year>2100)return;
  year=target.year;month=target.month;
  const rows=rowsForMonth(activeTrades(),year,month);selected=rows.at(-1)?.date||monthKey(year,month)+'-01';render();
 }
 $('calendar-prev').addEventListener('click',()=>changeMonth(-1));$('calendar-next').addEventListener('click',()=>changeMonth(1));
 $('calendar-today').textContent='Hoy mercado';$('calendar-today').addEventListener('click',()=>{selectDate(marketToday());followMarket=true;});
 $('calendar-month-picker').addEventListener('change',event=>{followMarket=false;const value=event.target.value;if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(value))return;const [y,m]=value.split('-').map(Number);if(y<2000||y>2100)return;year=y;month=m-1;selected=rowsForMonth(activeTrades(),year,month).at(-1)?.date||value+'-01';render();});
 
 $('calendar-grid').addEventListener('keydown',event=>{
  const button=event.target.closest('button[data-date]');if(!button)return;
  const date=new Date(button.dataset.date+'T12:00:00Z'),weekday=(date.getUTCDay()+6)%7;
  const offsets={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7,Home:-weekday,End:6-weekday};
  if(Object.hasOwn(offsets,event.key)){event.preventDefault();date.setUTCDate(date.getUTCDate()+offsets[event.key]);selectDate(dateKey(date),true);}
  else if(event.key==='PageUp'||event.key==='PageDown'){event.preventDefault();changeMonth(event.key==='PageUp'?-1:1);$('calendar-grid').querySelector('button[data-date="'+selected+'"]')?.focus({preventScroll:true});}
 });
 window.olonTradingCalendar={render(nextRecords){
  const linked=Boolean(window.olonMtRecords?.linked?.());
  const owner=typeof currentUser!=='undefined'?currentUser?.id||'':'';
  const nextScope=owner+'|'+(window.olonMtRecords?.selectedAccount?.()||window.olonMtRecords?.snapshot?.()?.provider_account_id||'')+'|'+linked;
  const incoming=linked?(window.olonMtRecords?.calendarRows?.(nextRecords)||nextRecords):[];
  records=window.olonCalendarModel.normalize(incoming);
  if(nextScope!==scope){scope=nextScope;followMarket=true;}
  if(followMarket)selectLatest();
  rebuild();render();
 }};
 function checkMarketDay(){if(document.hidden||!window.olonMtRecords?.linked?.()||marketToday()===today)return;if(followMarket)selectLatest();rebuild();render();}
 document.addEventListener('visibilitychange',checkMarketDay);
 setInterval(checkMarketDay,30000);
 render();
}


})();
