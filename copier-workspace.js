/* Full-screen copier route, retaining the portal's authenticated navigation. */
(() => {
 'use strict';
 function init(){
  const portal=document.getElementById('portal'), page=document.getElementById('copyTradePage'), back=document.getElementById('ctReturnPortal');
  if(!portal||!page||!back)return;
  const dedicated=new URL(location.href).searchParams.get('workspace')==='copy-trade';
  const flags=['olonLicenseChecking','olonLicenseRenewalRequired','olonMaintenancePending','olonMaintenanceBlocked','olonMaintenanceOffline'];
  const user=()=>typeof currentUser!=='undefined'?currentUser:null;
  const blocked=()=>flags.some(flag=>document.body.classList.contains(flag));
  const allowed=()=>!!user()?.id&&!portal.classList.contains('hidden')&&!blocked()&&window.olonAcademy?.allows?.('copyTradePage')!==false;
  let opened=false,requested=false,active=false;
  let marked=[];
  function isolate(on){
   marked.forEach(el=>el.classList.remove('ctWorkspacePath'));marked=[];
   if(on){let el=page.parentElement;while(el&&portal.contains(el)){el.classList.add('ctWorkspacePath');marked.push(el);if(el===portal)break;el=el.parentElement;}}
  }
  const returnRoute=()=>String(user()?.role).toLowerCase()==='admin'?'admin':'dashboard';
  function navigate(id){window.showPage?.(id,document.querySelector('#sidebar [data-page="'+id+'"]'));}
  function sync(){
   const eligible=allowed();
   if(dedicated&&eligible&&!requested){requested=true; navigate('copyTradePage');}
   const next=eligible&&!page.classList.contains('hidden');
   if(next!==active){
    active=next;isolate(active);document.body.classList.toggle('olfxCopierStandalone',active);
    page.setAttribute('aria-label','OLFX Copier Terminal');
    if(active){opened=true;document.title='OLFX Copier Terminal | Portal del Trader';}
    else if(opened)document.title=originalTitle;
   }
   if(active&&page.parentElement&&!marked.includes(page.parentElement))isolate(true);
   if(!eligible&&!page.classList.contains('hidden')&&user()?.id&&!portal.classList.contains('hidden')&&blocked()){
    navigate(returnRoute());
   }
  }
  const originalTitle=document.title;
  // Both student and admin navigation open a separate address in the same tab.
  document.addEventListener('click',event=>{
   const trigger=event.target.closest?.('[data-page="copyTradePage"],[data-admin-route="copyTradePage"],[data-dock-page="copyTradePage"]');
   if(!trigger||dedicated||!allowed())return;
   event.preventDefault();event.stopImmediatePropagation();
   const url=new URL('./index.html',location.href);url.searchParams.set('workspace','copy-trade');
   window.location.assign(url.href);
  },true);
  back.addEventListener('click',event=>{
   if(dedicated){try{if(user()?.id)sessionStorage.setItem('olon_open_page_'+user().id,returnRoute());}catch{}return;}
   event.preventDefault();navigate(returnRoute());
  });
  const observer=new MutationObserver(sync);
  for(const element of [portal,page,document.body])observer.observe(element,{attributes:true,attributeFilter:['class']});
  observer.observe(portal,{childList:true,subtree:true});
  window.addEventListener('olon:pagechange',sync);
  document.addEventListener('visibilitychange',sync);
  sync();
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
