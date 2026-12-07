/* No Axi credentials. bridge-config.js is generated inside the protected VPS folder. */
importScripts('bridge-config.js');
const LOCAL='http://127.0.0.1:18865';
let serial=Promise.resolve(),notice='';
async function local(kind,body={}){
 const r=await fetch(LOCAL+'/'+kind,{method:'POST',headers:{'Content-Type':'application/json','X-OLFX-Bridge':OLFX_BRIDGE_TOKEN},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error('bridge_unavailable');return r.json();
}
async function flush(){
 let {captureQueue=[]}=await chrome.storage.local.get('captureQueue');
 while(captureQueue.length){await local('capture',captureQueue[0]);captureQueue.shift();await chrome.storage.local.set({captureQueue});}
}
async function capture(body){
 if(!Array.isArray(body.rows)||body.rows.length>5000)throw Error('invalid_capture');
 const {captureQueue=[]}=await chrome.storage.local.get('captureQueue');
 const key=JSON.stringify(body.rows);
 if(!captureQueue.some(x=>JSON.stringify(x.rows)===key))captureQueue.push({rows:body.rows});
 // Refuse overflowing durable storage; never silently discard captured records.
 if(JSON.stringify(captureQueue).length>8_000_000){notice='La cola local está llena. Restablece el servicio y vuelve a consultar la página en Axi.';throw Error('capture_queue_full');}
 await chrome.storage.local.set({captureQueue});
 await flush().catch(()=>{});return {ok:true};
}
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
 if(sender.id!==chrome.runtime.id)return;
 const trustedPage=['devtools.html','capture-panel.html'].some(p=>sender.url===chrome.runtime.getURL(p));
 if(trustedPage&&['capture','capture_status','capture_notice'].includes(message.kind)){
  serial=serial.catch(()=>{}).then(async()=>{
   if(message.kind==='capture')return capture(message.body||{});
   if(message.kind==='capture_notice'){notice='El reporte requiere revisión: '+String(message.body?.error||'schema_changed');return {ok:true};}
   const {captureQueue=[]}=await chrome.storage.local.get('captureQueue');const status=await local('capture-status');return {...status,browser_queued:captureQueue.length,notice};
  });serial.then(respond).catch(()=>respond({error:'bridge_unavailable'}));return true;
 }
 if(!sender.tab?.url?.startsWith('https://partner.axi.com/')||!['poll','result','continue'].includes(message.kind))return;
 local(message.kind,message.body||{}).then(respond).catch(()=>respond({error:'bridge_unavailable'}));return true;
});
chrome.alarms.create('olfx-browser-poll',{periodInMinutes:1});
chrome.alarms.onAlarm.addListener(async alarm=>{
 if(alarm.name!=='olfx-browser-poll')return;
 serial=serial.catch(()=>{}).then(()=>flush()).catch(()=>{});
 // Legacy scheduled jobs are issued only by the service in Axi-authorized mode.
 const tabs=await chrome.tabs.query({url:'https://partner.axi.com/*'});
 const target=tabs.find(t=>/Settled|RebateReport/i.test(t.url))||tabs[0];
 if(target)chrome.tabs.sendMessage(target.id,{kind:'tick'}).catch(()=>{});
});
