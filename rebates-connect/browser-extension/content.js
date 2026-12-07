(()=>{
 'use strict';
 const ENDPOINT='https://partner.axi.com/Report/GetIBCustomerSettledRebateReportIB';
 let busy=false;
 const bridge=(kind,body={})=>chrome.runtime.sendMessage({kind,body});
 async function run(){
  if(busy||location.origin!=='https://partner.axi.com')return;
  busy=true;let job;
  try{
   const response=await bridge('poll');job=response?.job;if(!job)return;
   if(document.querySelector('input[type=password]'))throw Error('session_expired');
   let rows=[];const seen=new Set();let complete=false;
   for(let page=1;page<=2000;page++){
    const lease=await bridge('continue',{job_id:job.id});if(!lease?.active)return;
    const form=new URLSearchParams({FromDate:job.from_date,ToDate:job.to_date,OpenFromDate:'01/01/2000',OpenToDate:job.to_date,UserId:'',WithHeader:'false',PageNumber:String(page),PageSize:'10',SortColumn:'OrderID',SortOrder:'DESC',username:'',CustomerSearch:'',AccountNo:'',IBSearch:'',StrategyID:'',Mt4GroupID:'',CustomerID:'',Platform:''});
    const csrf=document.querySelector('input[name=__RequestVerificationToken]');
    if(csrf)form.set('__RequestVerificationToken',csrf.value);
    const result=await fetch(ENDPOINT,{method:'POST',credentials:'same-origin',redirect:'error',headers:{'Content-Type':'application/x-www-form-urlencoded; charset=UTF-8','X-Requested-With':'XMLHttpRequest'},body:form,signal:AbortSignal.timeout(40000)});
    if(result.status===401||result.status===403)throw Error('session_expired');
    if(result.status===429)throw Error('axi_rate_limited');
    if(!result.ok)throw Error('axi_http_error');
    const html=await result.text();if(html.length>8_000_000)throw Error('report_schema_changed');
    const parsed=OLFXAxiReport.parse(html,job.source_timezone);
    if(parsed.count&&seen.has(parsed.fingerprint))throw Error('pagination_repeated');
    seen.add(parsed.fingerprint);rows.push(...parsed.rows);
    if(rows.length>20000)throw Error('pagination_limit');
    if(parsed.count<10){complete=true;break;}
    await new Promise(resolve=>setTimeout(resolve,500));
   }
   if(!complete)throw Error('pagination_limit');
   const ack=await bridge('result',{job_id:job.id,rows,complete:true});
   if(!ack?.ok)throw Error('network_error');
  }catch(e){
   if(job){const known=['session_expired','report_schema_changed','pagination_repeated','pagination_limit','invalid_report_value','axi_http_error','axi_rate_limited','network_error'];await bridge('result',{job_id:job.id,error:known.includes(e.message)?e.message:'network_error'}).catch(()=>{});}
  }finally{busy=false;}
 }
 chrome.runtime.onMessage.addListener(message=>{if(message.kind==='tick')void run();});
 setInterval(()=>void run(),15000);void run();
})();
