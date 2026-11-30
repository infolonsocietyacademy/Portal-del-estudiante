export const calendars=[['BLS','https://www.bls.gov/schedule/news_release/bls.ics'],['BEA','https://www.bea.gov/news/schedule/ics/online-calendar-subscription.ics']];
export function easternTime(raw){
 const m=raw.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/);if(!m)return null;
 const wall=Date.UTC(+m[1],+m[2]-1,+m[3],+m[4],+m[5],+m[6]);if(m[7])return new Date(wall).toISOString();
 const fmt=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
 let guess=wall;for(let i=0;i<2;i++){const p=Object.fromEntries(fmt.formatToParts(new Date(guess)).map(p=>[p.type,p.value]));const displayed=Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second);guess+=wall-displayed;}
 return new Date(guess).toISOString();
}
export function describeEvent(title){
 if(/consumer price/i.test(title))return {title:'Inflación CPI',metric:'cpi',importance:'Alto',why:'La inflación puede modificar las expectativas de tasas y los rendimientos reales.'};
 if(/employment situation/i.test(title))return {title:'NFP y desempleo',metric:'payrolls',importance:'Alto',why:'El empleo y los salarios ayudan a evaluar la fortaleza económica y la política de la Fed.'};
 if(/personal income.*outlays/i.test(title))return {title:'PCE · ingresos y consumo',metric:null,importance:'Alto',why:'Incluye el índice de precios PCE y la evolución del consumo de los hogares.'};
 if((/^GDP\b/i.test(title)||/gross domestic product/i.test(title))&& !/county/i.test(title))return {title:'Producto interno bruto · PIB',metric:null,importance:'Alto',why:'El crecimiento puede mover las expectativas de tasas y beneficios empresariales.'};
 if(/FOMC/i.test(title))return {title:'Fed · decisión FOMC',metric:'fed',importance:'Alto',why:'La decisión y el comunicado pueden cambiar las expectativas de política monetaria.'};
 if(/producer price/i.test(title))return {title:'Precios al productor · PPI',metric:null,importance:'Medio',why:'Permite observar presiones de precios antes de llegar al consumidor.'};
 if(/job openings/i.test(title))return {title:'Vacantes laborales · JOLTS',metric:null,importance:'Medio',why:'Las vacantes aportan contexto sobre demanda de trabajadores y presión salarial.'};
 return null;
}
export function parseICS(text,source,sourceUrl,now=new Date()){
 if(!text.includes('BEGIN:VCALENDAR'))throw new Error('invalid_calendar');
 const events=[];for(const block of text.replace(/\r?\n[ \t]/g,'').split('BEGIN:VEVENT').slice(1)){
  const fields={};for(const line of block.split(/\r?\n/)){const pos=line.indexOf(':');if(pos<0)continue;fields[line.slice(0,pos).split(';')[0]]=line.slice(pos+1);}
  if(fields.STATUS==='CANCELLED')continue;
  const rawTitle=(fields.SUMMARY||'').replace(/\\n/g,' ').replace(/\\([,;\\])/g,'$1');const info=describeEvent(rawTitle);if(!info)continue;
  const raw=fields.DTSTART||'',at=easternTime(raw),day=raw.slice(0,8).replace(/(\d{4})(\d{2})(\d{2})/,'$1-$2-$3');
  const sortDate=at||day+'T23:59:59Z',time=Date.parse(sortDate);if(!Number.isFinite(time)||time<now.getTime()-86400000*7||time>now.getTime()+86400000*90)continue;
  events.push({id:source+'-'+(fields.UID||raw+info.title),...info,originalTitle:rawTitle,at,day:at?new Intl.DateTimeFormat('en-CA',{timeZone:'America/Puerto_Rico'}).format(new Date(at)):day,source,sourceUrl,sortDate});
 }return events;
}
export function parseFed(text,now=new Date()){
 const months=['January','February','March','April','May','June','July','August','September','October','November','December'];
 const events=[],sections=text.split(/(\d{4}) FOMC Meetings/);
 for(let i=1;i<sections.length;i+=2){const year=sections[i],body=sections[i+1];
  const re=/fomc-meeting__month[^>]*>[\s\S]*?<strong>([^<]+)<\/strong>[\s\S]*?fomc-meeting__date[^>]*>([^<]+)</g;
  for(const match of body.matchAll(re)){const month=months.indexOf(match[1].trim().split('/').at(-1));const days=match[2].match(/\d+/g);if(month<0||!days)continue;const day=year+'-'+String(month+1).padStart(2,'0')+'-'+String(days.at(-1)).padStart(2,'0');const time=Date.parse(day+'T23:59:59Z');if(time<now.getTime()-86400000*7||time>now.getTime()+86400000*90)continue;
   events.push({id:'FED-'+day,...describeEvent('FOMC'),title:'Fed · cierre de reunión FOMC',originalTitle:'FOMC: '+match[1]+' '+match[2].trim()+' '+year+'. Fechas sujetas a confirmación de la Reserva Federal.',at:null,day,source:'Fed',sourceUrl:'https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm',sortDate:day+'T23:59:59Z'});
  }
 }if(!sections[1])throw new Error('invalid_fed_calendar');return events;
}
export async function loadCalendar(fredKey,now=new Date()){
 const events=[],errors=[],sources={};
 await Promise.all(calendars.map(async([source,url])=>{
  try{const r=await fetch(url,{signal:AbortSignal.timeout(12000)});if(!r.ok)throw new Error('http');const parsed=parseICS(await r.text(),source,url,now);events.push(...parsed);sources[source]='ok';}catch{sources[source]='error';errors.push(source+': calendario temporalmente no disponible.');}
 }));
 if(fredKey)try{
  const start=new Date(now.getTime()-86400000*7).toISOString().slice(0,10),end=new Date(now.getTime()+86400000*90).toISOString().slice(0,10);
  const q=new URLSearchParams({api_key:fredKey,file_type:'json',realtime_start:start,realtime_end:end,include_release_dates_with_no_data:'true',sort_order:'asc',limit:'1000'});
  const r=await fetch('https://api.stlouisfed.org/fred/releases/dates?'+q,{signal:AbortSignal.timeout(12000)});if(!r.ok)throw new Error('http');const d=await r.json();if(!Array.isArray(d.release_dates))throw new Error('format');
  for(const e of d.release_dates){const info=describeEvent(e.release_name||'');if(!info||/FOMC/i.test(e.release_name||'')||!/^\d{4}-\d{2}-\d{2}$/.test(e.date))continue;
   const primary=/GDP|gross domestic product|personal income/i.test(e.release_name)?'BEA':'BLS';
   if(sources[primary]==='ok'||events.some(x=>x.title===info.title&&x.day===e.date))continue;
   events.push({id:'FRED-'+e.release_id+'-'+e.date,...info,originalTitle:e.release_name,at:null,day:e.date,source:'FRED',sourceUrl:'https://fred.stlouisfed.org/releases/calendar',sortDate:e.date+'T23:59:59Z'});
  }sources.FRED='ok';
 }catch{sources.FRED='error';errors.push('FRED: calendario temporalmente no disponible.');}
 try{const r=await fetch('https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm',{headers:{'User-Agent':'Mozilla/5.0'},signal:AbortSignal.timeout(12000)});if(!r.ok)throw new Error('http');events.push(...parseFed(await r.text(),now));sources.Fed='ok';}catch{sources.Fed='error';errors.push('Fed: no se pudo confirmar la agenda de reuniones. Consulta el calendario oficial.');}
 return {events:events.sort((a,b)=>a.sortDate.localeCompare(b.sortDate)),sources,errors,checkedAt:now.toISOString()};
}
