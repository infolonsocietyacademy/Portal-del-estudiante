/* Follow completed MT5 snapshots without changing the student's open page. */
(()=>{
  'use strict';
  const pages=new Set(['dashboard','comparacion','historial','metaapiAccountsPage']);
  let timer=null,inFlight=false,rendering=false,renderingKey='',pending=null,applied='';
  let entryOwner=null,entryGeneration=0,pendingUntil=0,rankingRevision=null,rerun=false;
  let liveOwner=null,liveOwn=null,liveRank=null,liveBusy=false;
  const account=()=>typeof currentUser!=='undefined'?currentUser:null;
  function portalOwner(){
    const u=account(),portal=document.getElementById('portal');
    return u?.role==='student'&&u.status==='active'&&portal&&!portal.classList.contains('hidden')?u.id:null;
  }
  function visible(){
    return Boolean(portalOwner())&&!document.hidden&&pages.has(document.querySelector('#portal .page:not(.hidden)')?.id);
  }
  function schedule(delay=5000){
    clearTimeout(timer);timer=null;
    if(!document.hidden&&portalOwner())timer=setTimeout(()=>{timer=null;void tick();},delay);
  }
  async function updateLedger(){
    if(rendering)return;
    rendering=true;
    try{
      while(pending){
        const next=pending;pending=null;
        if(account()?.id!==next.owner||!visible())continue;
        renderingKey=next.key;
        window.olonMtRecords?.invalidate?.();
        await window.render?.();
        if(account()?.id===next.owner){
          if(!window.olonMtRecords?.linked?.()||(!window.olonMtRecords?.snapshot?.()?.mixed_currencies&&Date.parse(window.olonMtRecords?.snapshot?.()?.last_success_at||'')<Date.parse(next.lastSuccess||''))){if(pendingUntil>Date.now())schedule(2000);continue;}
          applied=next.key;
          window.dispatchEvent(new CustomEvent('olon:mt5-updated',{detail:{accountId:next.accountId}}));
        }
      }
    }catch(error){
      console.warn('[OLFX] No se pudo actualizar la vista MT5',error?.name||'error');
    }finally{rendering=false;renderingKey='';}
  }
  function received(result){
    if(!portalOwner()||!Array.isArray(result?.accounts))return;
    const rankKey=JSON.stringify(result.accounts.filter(a=>a.last_sync_at).map(a=>[a.id,a.total_deals,a.closed_trades,a.net_profit,a.history_revision]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
    if(rankingRevision!==null&&rankingRevision!==rankKey)window.olonLeaderboardRefresh?.();
    rankingRevision=rankKey;
    if(!visible())return;
    // Receiving snapshots does not enqueue another broker sync.
    const primary=result.accounts.find(a=>a.is_primary)||result.accounts[0];
    if(!primary||!['active','waiting','error'].includes(primary.status)||!primary.last_sync_at)return;
    const legacyRevision=JSON.stringify([primary.total_deals,primary.balance,primary.closed_trades,primary.wins,primary.losses,
      primary.net_profit,primary.today_net,primary.week_net,primary.month_net,primary.deposits,primary.withdrawals,
      primary.transfer_in,primary.transfer_out,primary.balance_adjustments,primary.fees,primary.last_closed_trade_at]);
    // Include every completed account, so a secondary account can update the consolidated ledger.
    const verified=result.accounts.filter(a=>['active','waiting','error'].includes(a.status)&&a.last_sync_at&&a.backfill_done===true);
    const key=[account().id,primary.id,primary.history_revision||legacyRevision,primary.source_version||1,
      JSON.stringify(verified.map(a=>[a.id,a.history_revision||[a.total_deals,a.closed_trades,a.net_profit],a.source_version,a.balance,a.equity,a.currency]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))),
      window.olonMtRecords?.today?.()||''].join('|');
    if(key===applied&&window.olonMtRecords?.linked?.()){window.olonMtRecords?.updateSnapshot?.(primary);return;}
    if(key===pending?.key||key===renderingKey)return;
    pending={owner:account().id,key,accountId:primary.id,lastSuccess:verified.length?verified.reduce((latest,a)=>a.last_sync_at>latest?a.last_sync_at:latest,primary.last_sync_at):primary.last_sync_at};
    void updateLedger();
  }
  function resetEntry(){
    entryOwner=null;++entryGeneration;pendingUntil=0;rankingRevision=null;liveOwner=liveOwn=liveRank=null;rerun=false;applied='';pending=null;clearTimeout(timer);timer=null;
  }
  async function checkEntry(){
    const owner=portalOwner();
    if(!owner){if(entryOwner!==null)resetEntry();return;}
    if(owner===entryOwner||document.hidden)return;
    if(typeof window.olonRequestPortalEntrySync!=='function')return;
    entryOwner=owner;
    const generation=++entryGeneration;
    try{
      const response=await window.olonRequestPortalEntrySync();
      if(generation!==entryGeneration||portalOwner()!==owner)return;
      pendingUntil=(Number(response?.queued||0)+Number(response?.alreadyWaiting||0)>0)?Date.now()+10*60*1000:0;
      schedule(0);
    }catch(error){
      console.warn('[OLFX] Actualización de entrada no solicitada',error?.name||'error');
      if(generation===entryGeneration)schedule(0);
    }
  }
  async function tick(force=false){
    if(document.hidden||!portalOwner())return;
    if(inFlight){rerun=true;return;}
    if(typeof window.olonOwnAccountStatus!=='function')return;
    inFlight=true;
    const owner=account().id;
    let delay=0;
    try{
      const state=await window.olonOwnAccountStatus();
      if(account()?.id!==owner||!portalOwner()||document.hidden)return;
      received(state);
      if(force){
        const primary=state.accounts?.find(a=>a.is_primary)||state.accounts?.[0];
        if(state.accounts?.length>1&&typeof window.olonRequestPortalEntrySync==='function')await window.olonRequestPortalEntrySync();
        else if(primary?.id&&primary.status!=='waiting')await window.olonRequestMt5Sync(primary.id);
        pendingUntil=Date.now()+10*60*1000;
        delay=2000;
      }else if(state.accounts?.some(a=>a.status==='waiting')){
        if(!pendingUntil)pendingUntil=Date.now()+10*60*1000;
        if(Date.now()<pendingUntil)delay=2500;
      }else pendingUntil=0;
    }catch(error){
      if(pendingUntil>Date.now())delay=10000;
      console.warn('[OLFX] Lectura MT5 pendiente',error?.name||'error');
    }finally{
      inFlight=false;
      if(account()?.id===owner&&(rerun||delay)){const next=rerun?0:delay;rerun=false;schedule(next);}
    }
  }
  // Read only opaque revisions; do not enqueue MT5 work from this browser loop.
  async function checkLiveRevision(){
    const owner=portalOwner();
    if(!owner||!visible()||liveBusy||rendering||typeof window.render!=='function')return;
    if(liveOwner!==owner){liveOwner=owner;liveOwn=liveRank=null;}
    liveBusy=true;
    try{
      const {data,error}=await (window.olfxVirginiaMt5?.readStudentRpc?window.olfxVirginiaMt5.readStudentRpc('olfx_live_calendar_revision'):supabaseClient.rpc('olfx_live_calendar_revision'));
      if(error)throw error;
      if(!data||portalOwner()!==owner||!visible())return;
      const changedOwn=typeof data.own==='string'&&data.own!==liveOwn;
      const changedRank=typeof data.ranking==='string'&&data.ranking!==liveRank;
      if(changedOwn){
        if(rendering)return; // retry on next tick, never acknowledge a skipped read.
        rendering=true;
        try{
          window.olonMtRecords?.invalidate?.();
          await window.render();
          if(portalOwner()!==owner)return;
          liveOwn=data.own;
          window.dispatchEvent(new CustomEvent('olon:mt5-updated',{detail:{source:'live-revision'}}));
        }finally{rendering=false;if(pending)void updateLedger();}
      }
      if(changedRank&&!changedOwn)window.olonLeaderboardRefresh?.();
      if(changedRank)liveRank=data.ranking;
    }catch(error){console.warn('[OLFX] Revisión Live pendiente',error?.code||error?.name||'error');}
    finally{liveBusy=false;}
  }
  window.olonMt5Live={refresh:()=>tick(true)};
  setInterval(()=>{void checkLiveRevision();},5000);
  window.addEventListener('olon:pagechange',()=>void checkLiveRevision());
  document.addEventListener('visibilitychange',()=>void checkLiveRevision());
  window.addEventListener('olon:mt5-status',event=>received(event.detail));
  window.addEventListener('olon:pagechange',()=>{void checkEntry();schedule(0);});
  window.addEventListener('pagehide',resetEntry);
  window.addEventListener('pageshow',()=>{void checkEntry();schedule(0);});
  document.addEventListener('visibilitychange',()=>{void checkEntry();schedule(0);});
  function init(){
    const portal=document.getElementById('portal');
    if(portal)new MutationObserver(()=>{void checkEntry();}).observe(portal,{attributes:true,attributeFilter:['class']});
    void checkEntry();schedule(0);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});
  else init();
})();
