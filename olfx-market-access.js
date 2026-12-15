/* Access comes from the authenticated account's server-stored permission. */
(() => {
  'use strict';
  const page=document.getElementById('propTraderzPage'),portal=document.getElementById('portal');
  const content=document.getElementById('olfxMarketContent'),soon=document.getElementById('olfxMarketSoon');
  if(!page||!portal||!content||!soon)return;
  let allowed=false,revision=0,pending=null,owner=null;
  const visible=()=>!portal.classList.contains('hidden')&&!page.classList.contains('hidden');
  function set(value){
    const changed=allowed!==value;
    allowed=value;content.hidden=!value;soon.hidden=value;
    page.setAttribute('aria-labelledby',value?'ptzTitle':'olfxMarketSoonTitle');
    if(changed)window.dispatchEvent(new CustomEvent('olfx:market-access',{detail:{allowed:value}}));
  }
  function revoke(){revision++;pending=null;owner=null;set(false);}
  function check(background=false){
    if(!visible())return Promise.resolve();
    if(pending)return pending;
    const version=++revision;
    if(!background)set(false);
    const request=(async()=>{
      try{
        if(typeof supabaseClient==='undefined'){set(false);return;}
        const {data,error}=await supabaseClient.auth.getUser();
        if(version!==revision||!visible())return;
        if(error||!data?.user?.id){owner=null;set(false);return;}
        if(owner&&owner!==data.user.id)set(false);
        const {data:profile,error:profileError}=await supabaseClient.from('profiles')
          .select('market_data_enabled,status,role').eq('id',data.user.id).maybeSingle();
        if(version!==revision||!visible())return;
        owner=data.user.id;
        set(!profileError&&((profile?.role==='admin'&&profile.status==='active')||(profile?.market_data_enabled===true&&['active','approved'].includes(profile.status))));
      }catch{if(version===revision)set(false);}
    })();
    pending=request;
    void request.finally(()=>{if(pending===request)pending=null;});
    return request;
  }
  window.olfxMarketAccess={allowed:()=>allowed};
  set(false);
  window.addEventListener('olon:pagechange',e=>{if(e.detail?.id===page.id)void check(allowed);else revoke();});
  // Opening a drawer changes portal classes, but must not unload an authorized chart.
  let wasVisible=visible();
  const visibilityObserver=new MutationObserver(()=>{
    const nowVisible=visible();if(nowVisible===wasVisible)return;wasVisible=nowVisible;
    if(nowVisible)void check(allowed);else revoke();
  });
  for(const root of [portal,page])visibilityObserver.observe(root,{attributes:true,attributeFilter:['class']});
  if(typeof supabaseClient!=='undefined')supabaseClient.auth.onAuthStateChange((event,session)=>{
    if(session?.user?.id===owner&&['TOKEN_REFRESHED','SIGNED_IN','INITIAL_SESSION'].includes(event)){
      queueMicrotask(()=>{if(visible())void check(true);});return;
    }
    revoke();queueMicrotask(()=>{if(visible())void check();});
  });
  // Recheck open sessions so administrator changes take effect without sign-out.
  const timer=setInterval(()=>{if(visible()&&!document.hidden)void check(true);},60000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&visible())void check(true);});
  window.addEventListener('focus',()=>{if(visible())void check(true);});
  window.addEventListener('pagehide',revoke);
  window.addEventListener('pageshow',()=>{if(visible())void check(allowed);});
  window.addEventListener('pagehide',event=>{if(!event.persisted)clearInterval(timer);});
  if(visible())void check();
})();
