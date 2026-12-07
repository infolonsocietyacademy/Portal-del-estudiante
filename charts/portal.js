/* Charts lives inside the existing authorized Market Data workspace. */
(() => {
 'use strict';
 const page=document.getElementById('propTraderzPage'),portal=document.getElementById('portal'),panel=document.getElementById('olfxChartsPanel'),frame=document.getElementById('olfxChartsFrame');
 if(!page||!portal||!panel||!frame)return;
 let selected=false,opened=false,lastHeight=0;
 const requested=new URLSearchParams(location.search).get('market')==='charts';
 const isAdmin=()=>portal.classList.contains('admin-mode');
 const allowed=()=>!isAdmin()&&window.olfxMarketAccess?.allowed()===true;
 function stop(){if(frame.hasAttribute('src'))frame.removeAttribute('src');lastHeight=0;frame.style.removeProperty('height');panel.classList.remove('chartsExpanded');document.body.classList.remove('chartsPortalFullscreen');}
 function sync(){
  if(isAdmin()&&selected){selected=false;document.querySelector('[data-gex-view="levels"]')?.click();}
  const visible=selected&&allowed()&&!portal.classList.contains('hidden')&&!page.classList.contains('hidden');
  panel.hidden=!visible;
  if(!visible){stop();return;}
  if(!frame.hasAttribute('src'))frame.src='./charts.html?embedded=1';
 }
 function openRequested(){
  if(!requested||opened||isAdmin()||portal.classList.contains('hidden')||typeof window.showPage!=='function')return;
  opened=true;window.showPage(page.id,document.querySelector('[data-page="propTraderzPage"]'));
  document.querySelector('[data-gex-view="charts"]')?.click();
 }
 window.addEventListener('olfx:market-view',e=>{selected=e.detail?.view==='charts';sync();});
 window.addEventListener('olfx:market-access',sync);
 window.addEventListener('olon:pagechange',sync);
 new MutationObserver(()=>{sync();openRequested();}).observe(portal,{attributes:true,attributeFilter:['class']});
 window.addEventListener('message',e=>{
  if(e.origin!==location.origin||e.source!==frame.contentWindow||panel.hidden)return;
  if(e.data?.type==='olfx:charts-size'&&Number.isFinite(e.data.height)&&!panel.classList.contains('chartsExpanded')){
   const height=Math.min(12000,Math.max(600,Math.ceil(e.data.height)));
   if(Math.abs(height-lastHeight)>2){lastHeight=height;frame.style.height=height+'px';}
  }
  if(e.data?.type==='olfx:charts-fullscreen'&&typeof e.data.active==='boolean'){
   panel.classList.toggle('chartsExpanded',e.data.active);document.body.classList.toggle('chartsPortalFullscreen',e.data.active);
  }
 });
 window.addEventListener('pagehide',stop);openRequested();
})();
