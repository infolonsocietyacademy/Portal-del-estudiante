/* Browser network events, not page messages: no replay, polling or Axi credential export. */
(()=>{
 'use strict';
 const ORIGIN='https://partner.axi.com', PATH='/Report/GetIBCustomerSettledRebateReportIB';
 chrome.devtools.panels.create('OLFX Rebates','','capture-panel.html',()=>{});
 chrome.devtools.network.onRequestFinished.addListener(request=>{
  let url;try{url=new URL(request.request.url);}catch{return;}
  if(url.origin!==ORIGIN||url.pathname!==PATH||request.request.method!=='POST'||request.response.status!==200)return;
  request.getContent((body,encoding)=>{
   try{
    if(!body||body.length>8_000_000)throw Error('report_schema_changed');
    const html=encoding==='base64'?new TextDecoder().decode(Uint8Array.from(atob(body),c=>c.charCodeAt(0))):body;
    const parsed=OLFXAxiReport.parse(html,null);
    if(parsed.rows.length>5000)throw Error('report_schema_changed');
    chrome.runtime.sendMessage({kind:'capture',body:{rows:parsed.rows}}).catch(()=>{});
   }catch(error){chrome.runtime.sendMessage({kind:'capture_notice',body:{error:['session_expired','report_schema_changed','invalid_report_value'].includes(error.message)?error.message:'report_schema_changed'}}).catch(()=>{});}
  });
 });
})();
