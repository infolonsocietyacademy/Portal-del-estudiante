/* Access comes from the authenticated account's server-stored permission. */
(() => {
  'use strict';
  const page=document.getElementById('propTraderzPage'),portal=document.getElementById('portal');
  const content=document.getElementById('olfxMarketContent'),soon=document.getElementById('olfxMarketSoon');
  if(!page||!portal||!content||!soon)return;
  let allowed=false,revision=0;
  const visible=()=>!portal.classList.contains('hidden')&&!page.classList.contains('hidden');
  function set(value){
    const changed=allowed!==value;
    allowed=value;content.hidden=!value;soon.hidden=value;
    page.setAttribute('aria-labelledby',value?'ptzTitle':'olfxMarketSoonTitle');
    if(changed)window.dispatchEvent(new CustomEvent('olfx:market-access',{detail:{allowed:value}}));
  }
  function revoke(){revision++;set(false);}
  async function check(background=false){
    const version=++revision;
    if(!background)set(false);
    if(!visible())return;
    try{
      if(typeof supabaseClient==='undefined'){set(false);return;}
      const {data,error}=await supabaseClient.auth.getUser();
      if(version!==revision||!visible())return;
      if(error||!data?.user?.id){set(false);return;}
      const {data:profile,error:profileError}=await supabaseClient.from('profiles')
        .select('market_data_enabled,status,role').eq('id',data.user.id).maybeSingle();
      if(version!==revision||!visible())return;
      set(!profileError&&((profile?.role==='admin'&&profile.status==='active')||(profile?.market_data_enabled===true&&['active','approved'].includes(profile.status))));
    }catch{if(version===revision)set(false);}
  }
  window.olfxMarketAccess={allowed:()=>allowed};
  set(false);
  window.addEventListener('olon:pagechange',e=>{if(e.detail?.id===page.id)void check();else revoke();});
  new MutationObserver(()=>{if(visible())void check();else revoke();}).observe(portal,{attributes:true,attributeFilter:['class']});
  if(typeof supabaseClient!=='undefined')supabaseClient.auth.onAuthStateChange(()=>{
    revoke();queueMicrotask(()=>{if(visible())void check();});
  });
  // Recheck open sessions so administrator changes take effect without sign-out.
  const timer=setInterval(()=>{if(visible()&&!document.hidden)void check(true);},60000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&visible())void check(true);});
  window.addEventListener('focus',()=>{if(visible())void check(true);});
  window.addEventListener('pagehide',revoke);
  window.addEventListener('pageshow',()=>{if(visible())void check();});
  window.addEventListener('unload',()=>clearInterval(timer));
  if(visible())void check();
})();
