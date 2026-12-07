/* Generated bridge-config.js stays in the ACL-protected VPS directory. No Axi credentials. */
importScripts('bridge-config.js');
const LOCAL='http://127.0.0.1:18865';
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
 if(sender.id!==chrome.runtime.id||!sender.tab?.url?.startsWith('https://partner.axi.com/')||!['poll','result','continue'].includes(message.kind))return;
 fetch(LOCAL+'/'+message.kind,{method:'POST',headers:{'Content-Type':'application/json','X-OLFX-Bridge':OLFX_BRIDGE_TOKEN},body:JSON.stringify(message.body||{}),signal:AbortSignal.timeout(15000)})
 .then(async r=>{if(!r.ok)throw Error('bridge_unavailable');return r.json();}).then(respond).catch(()=>respond({error:'bridge_unavailable'}));
 return true;
});
chrome.alarms.create('olfx-browser-poll',{periodInMinutes:1});
chrome.alarms.onAlarm.addListener(async alarm=>{
 if(alarm.name!=='olfx-browser-poll')return;
 const tabs=await chrome.tabs.query({url:'https://partner.axi.com/*'});
 const target=tabs.find(t=>/Settled|RebateReport/i.test(t.url))||tabs[0];
 if(target)chrome.tabs.sendMessage(target.id,{kind:'tick'}).catch(()=>{});
});
