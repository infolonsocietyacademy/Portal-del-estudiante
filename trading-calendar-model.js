/* Calendar 2.0 layout, backed exclusively by the original portal's selected ledger. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./analytics-core.js'));
  else root.olonCalendarModel=factory(root.olonAnalyticsCore);
})(typeof window!=='undefined'?window:globalThis,function(core){
  'use strict';
  const cents=value=>Math.round((Number(value)||0)*100);
  const dateKey=date=>date.toISOString().slice(0,10);
  const monthKey=(year,month)=>`${year}-${String(month+1).padStart(2,'0')}`;
  function shiftMonth(year,month,delta){const date=new Date(Date.UTC(year,month+delta,1));return {year:date.getUTCFullYear(),month:date.getUTCMonth()};}
  function monthCells(year,month){
    const first=new Date(Date.UTC(year,month,1)),offset=(first.getUTCDay()+6)%7;
    const days=new Date(Date.UTC(year,month+1,0)).getUTCDate(),length=Math.ceil((offset+days)/7)*7;
    return Array.from({length},(_,index)=>{const date=new Date(Date.UTC(year,month,index-offset+1));return {date:dateKey(date),day:date.getUTCDate(),inMonth:date.getUTCMonth()===month&&date.getUTCFullYear()===year};});
  }
  // Axi's documented server clock is New York + 7 hours, including DST.
  const axiFormatter=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  function axiWall(instant=new Date()){
    const d=new Date(instant);if(!Number.isFinite(d.valueOf()))return null;
    const p=Object.fromEntries(axiFormatter.formatToParts(d).map(v=>[v.type,v.value]));
    return new Date(Date.UTC(+p.year,+p.month-1,+p.day,+p.hour+7,+p.minute,+p.second));
  }
  function axiOperatingDate(instant=new Date()){
    const d=axiWall(instant);if(!d)return null;
    // During the normal weekend closure retain Friday until the Monday session.
    if(d.getUTCDay()===6)d.setUTCDate(d.getUTCDate()-1);
    else if(d.getUTCDay()===0)d.setUTCDate(d.getUTCDate()-2);
    return dateKey(d);
  }
  function brokerRows(records,deals,broker){
    const dealKey=(scope,id)=>JSON.stringify([String(scope||''),String(id)]);
    const byDeal=new Map();
    for(const d of deals||[]){const id=dealKey(d.account_scope||d.vault_account_id||d.provider_account_id,d.deal_id),prev=byDeal.get(id);if(!prev||String(d.imported_at||'')>=String(prev.imported_at||''))byDeal.set(id,d);}
    return records.map(r=>{
      const d=byDeal.get(dealKey(r.source_account_scope,r.source_deal_id));if(!d||!/^Axi-/i.test(String(d.broker_server||broker||'')))return r;
      const original=String(d.broker_time||'').replace('T',' ');
      const m=/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})/.exec(original);
      if(m&&core.validDate(m[1]))return {...r,date:m[1],trade_time:m[2]};
      const wall=axiWall(d.occurred_at);return wall?{...r,date:dateKey(wall),trade_time:wall.toISOString().slice(11,16)}:r;
    });
  }
  function normalize(records){
    const seen=new Set();
    return core.accountingRows(Array.isArray(records)?records:[]).filter(record=>{
      if(!core.validDate(core.date(record)))return false;
      const id=record.source_deal_id!=null?'deal:'+JSON.stringify([record.source_account_scope||'',String(record.source_deal_id)]):record.id!=null?'row:'+record.id:null;
      if(id&&seen.has(id))return false;if(id)seen.add(id);return true;
    }).map(record=>({...record,date:core.date(record),netCents:core.trade(record)?cents(record.gain)-cents(record.loss):0}));
  }
  function summarize(records){
    const trades=records.filter(core.trade),days=new Map();
    const result={netCents:0,count:trades.length,wins:0,losses:0,breakeven:0,winRate:null,activeDays:0,positiveDays:0,negativeDays:0,bestDay:null};
    for(const row of trades){
      result.netCents+=row.netCents;
      if(row.netCents>0)result.wins++;else if(row.netCents<0)result.losses++;else result.breakeven++;
      days.set(row.date,(days.get(row.date)||0)+row.netCents);
    }
    result.winRate=result.wins+result.losses?result.wins/(result.wins+result.losses)*100:null;result.activeDays=days.size;
    for(const [date,netCents] of days){
      if(netCents>0)result.positiveDays++;else if(netCents<0)result.negativeDays++;
      if(!result.bestDay||netCents>result.bestDay.netCents)result.bestDay={date,netCents};
    }
    return result;
  }
  function cashTotals(records){
    const result={deposit:0,withdrawal:0,transfer_in:0,transfer_out:0,balance_adjustment:0,credit:0};
    for(const row of records)for(const field of Object.keys(result))result[field]+=cents(row[field]);
    return result;
  }
  const rowsForMonth=(records,year,month)=>records.filter(row=>row.date.startsWith(monthKey(year,month)+'-'));
  function money(value,decimals=false){return (value>0?'+':value<0?'−':'')+'$'+(Math.abs(value)/100).toLocaleString('en-US',{minimumFractionDigits:decimals?2:0,maximumFractionDigits:2});}
  return {normalize,summarize,cashTotals,dateKey,monthKey,shiftMonth,monthCells,rowsForMonth,money,axiWall,axiOperatingDate,brokerRows};
});
