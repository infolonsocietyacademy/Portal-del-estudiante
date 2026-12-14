(function(root){
 'use strict';
 const norm=v=>String(v||'').replace(/[^a-z0-9]/gi,'').toLowerCase();
 const labels={account_number:'accountnumber',order_id:'orderid',platform:'platform',symbol:'symbol',volume:'volume',closed_at:'closedtime',settlement_status:'settlementstatus',amount:'rebateamount'};
 const fail=code=>{throw Error(code);};
 function decimal(raw){const text=String(raw).replace(/^USD\s*/i,'').trim();if(!/^\d{1,15}(?:\.\d{1,12})?$/.test(text))fail('invalid_report_value');return text;}
 function time(raw,offset){
  let text=String(raw).replace(/\s+/g,' ').trim();
  if(!/^[+-](?:0\d|1[0-4]):[0-5]\d$/.test(offset))fail('invalid_report_value');
  const named=text.match(/^(\d{1,2})[- ]([A-Za-z]{3})[- ](\d{4}) (\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if(named){const months=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];const month=months.indexOf(named[2].toLowerCase());let hour=Number(named[4]);if(month<0||hour>23)fail('invalid_report_value');if(named[7]){if(hour<1||hour>12)fail('invalid_report_value');hour=hour%12+(/pm/i.test(named[7])?12:0);}text=named[3]+'-'+String(month+1).padStart(2,'0')+'-'+named[1].padStart(2,'0')+'T'+String(hour).padStart(2,'0')+':'+named[5]+':'+(named[6]||'00');}
  text=text.replace(' ','T');
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?$/.test(text))fail('invalid_report_value');
  const date=text.slice(0,10),d=new Date(text+(/(?:Z|[+-]\d{2}:\d{2})$/.test(text)?'':offset));
  if(!Number.isFinite(+d)||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date)fail('invalid_report_value');
  return d.toISOString();
 }
 function parse(html,offset,verifiedHeaders=null){
  const raw=String(html||'').trim();
  const fragment=/^<(?:tbody|tr)\b/i.test(raw);
  const doc=new DOMParser().parseFromString(fragment?'<table>'+raw+'</table>':raw,'text/html');
  if(doc.querySelector('input[type=password]'))fail('session_expired');
  let table,header,mapping;
  for(const candidate of doc.querySelectorAll('table')){
   for(const row of candidate.querySelectorAll('tr')){
    const cells=[...row.children].filter(c=>['TH','TD'].includes(c.tagName));const names=cells.map(c=>norm(c.textContent));
    const map=Object.fromEntries(Object.entries(labels).map(([k,v])=>[k,names.indexOf(v)]));
    if(Object.values(map).every(i=>i>=0)){table=candidate;header=row;mapping=map;break;}
   }
   if(table)break;
  }
  if(!table&&Array.isArray(verifiedHeaders)&&verifiedHeaders.length>=8){
   const names=verifiedHeaders.map(norm);
   const map=Object.fromEntries(Object.entries(labels).map(([k,v])=>[k,names.indexOf(v)]));
   const tables=[...doc.querySelectorAll('table')];
   if(Object.values(map).every(i=>i>=0)&&new Set(names.filter(Boolean)).size===names.filter(Boolean).length&&tables.length===1){
    const candidate=tables[0],candidateRows=[...candidate.querySelectorAll('tr')];
    if(candidateRows.length&&candidateRows.every(row=>{
     const cells=[...row.children].filter(c=>['TH','TD'].includes(c.tagName));
     return cells.every(c=>c.tagName==='TD')&&(cells.length===names.length|| (cells.length===1&&cells[0].colSpan===names.length&&/no\s+(records|data)|sin\s+(datos|registros)|no se encontraron/i.test(cells[0].textContent)));
    })){table=candidate;header=null;mapping=map;}
   }
  }
  if(!table)fail('report_schema_changed');
  const rows=[];let count=0;const fingerprint=[];
  const all=[...table.querySelectorAll('tr')],start=header?all.indexOf(header)+1:0;
  for(const row of all.slice(start)){
   const cells=[...row.children].filter(c=>['TH','TD'].includes(c.tagName));
   if(cells.length===1&&cells[0].colSpan>1){if(/no\s+(records|data)|sin\s+(datos|registros)|no se encontraron/i.test(cells[0].textContent))continue;fail('report_schema_changed');}
   if(!cells.length)continue;
   if(cells.length<=Math.max(...Object.values(mapping)))fail('report_schema_changed');
   const get=k=>cells[mapping[k]].textContent.replace(/\s+/g,' ').trim();
   if(Object.entries(labels).every(([k,v])=>norm(get(k))===v))continue;
   count++;fingerprint.push(Object.keys(labels).map(get));
   if(get('settlement_status').toLowerCase()!=='paid')continue;
   if(!/^USD\s*\d/i.test(get('amount')))fail('invalid_report_value');
   const account=get('account_number'),order=get('order_id'),platform=get('platform').toUpperCase();
   if(!/^\d{1,40}$/.test(account)||!/^\d{1,40}$/.test(order)||!['MT4','MT5','AXI'].includes(platform)||!get('symbol')||get('symbol').length>40)fail('invalid_report_value');
   rows.push({account_number:account,order_id:order,platform,symbol:get('symbol'),volume:decimal(get('volume')),...(offset===null?{closed_at_raw:time(get('closed_at'),'+00:00').slice(0,-1)}:{closed_at:time(get('closed_at'),offset)}),settlement_status:'Paid',amount:decimal(get('amount')),currency:'USD'});
  }
  return {rows,count,fingerprint:JSON.stringify(fingerprint)};
 }
 root.OLFXAxiReport={parse,time};
})(globalThis);
