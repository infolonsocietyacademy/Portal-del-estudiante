(function(){
'use strict';
const $=id=>document.getElementById(id);
const tab=crypto.randomUUID();let uid=null,channel=null,busy=false,pending=false,rosterBusy=false,lastState='',lastPulse=0,refreshTimer=null,rows=[],gamePlaying=false;
const labels={available:'Disponible',playing:'En partida',portal:'En el portal',offline:'Desconectado'};
const visible=()=>!!$('portal')&&!$('portal').classList.contains('hidden')&&!document.body.classList.contains('olonLicenseChecking')&&!document.body.classList.contains('olonLicenseRenewalRequired');
const inGames=()=>visible()&&!$('olfxGamesPage')?.classList.contains('hidden');
function state(){return document.hidden?'offline':inGames()?(gamePlaying?'playing':'available'):'portal';}
function status(t){if($('olfxLobbyStatus'))$('olfxLobbyStatus').textContent=t;}
function render(){const list=$('olfxLobbyList');if(!list)return;list.replaceChildren();const sorted=[...rows].sort((a,b)=>['available','playing','portal','offline'].indexOf(a.state)-['available','playing','portal','offline'].indexOf(b.state)||a.display_name.localeCompare(b.display_name));$('olfxLobbyCount').textContent=String(rows.filter(r=>r.state!=='offline').length)+' conectados';for(const r of sorted){const line=document.createElement('div');line.className='olfxLobbyRow';const avatar=document.createElement('span');avatar.className='olfxLobbyAvatar';avatar.textContent=r.display_name.trim().slice(0,2).toUpperCase();const info=document.createElement('div');const name=document.createElement('strong');name.textContent=r.display_name+(r.user_id===uid?' (Tú)':'');const detail=document.createElement('small');detail.textContent=labels[r.state]||labels.offline;detail.dataset.state=r.state;info.append(name,detail);line.append(avatar,info);list.append(line);}if(!sorted.length)list.textContent='No hay miembros disponibles.';}
async function refresh(){if(!uid||!visible()||!inGames()||rosterBusy)return;rosterBusy=true;const who=uid;try{const {data,error}=await supabaseClient.rpc('olfx_games_roster');if(error)throw error;if(uid!==who)return;rows=data||[];render();status('Presencia actualizada automáticamente');}catch(e){if(uid===who)status('No se pudo actualizar la sala. Reintentando…');}finally{rosterBusy=false;}}
function queueRefresh(){if(refreshTimer)return;refreshTimer=setTimeout(()=>{refreshTimer=null;refresh();},350);}
function disconnect(){if(channel){supabaseClient.removeChannel(channel);channel=null;}uid=null;lastState='';lastPulse=0;rows=[];gamePlaying=false;render();}
async function pulse(force=false){if(busy){pending=true;return;}busy=true;try{if(!visible()){if(uid){await supabaseClient.rpc('olfx_games_pulse',{p_tab:tab,p_state:'offline'});disconnect();}return;}const {data:{session},error}=await supabaseClient.auth.getSession();if(error||!session){disconnect();return;}if(uid!==session.user.id){disconnect();uid=session.user.id;channel=supabaseClient.channel('olfx-lobby-'+tab).on('postgres_changes',{event:'*',schema:'public',table:'olfx_game_presence'},queueRefresh).subscribe(s=>{if(s==='SUBSCRIBED')queueRefresh();});}const next=state();if(force||next!==lastState||Date.now()-lastPulse>=15000){const {error:e}=await supabaseClient.rpc('olfx_games_pulse',{p_tab:tab,p_state:next});if(e)throw e;lastState=next;lastPulse=Date.now();}if(inGames())queueRefresh();}catch(e){status('Conexión de sala pendiente. Reintentando…');}finally{busy=false;if(pending){pending=false;setTimeout(()=>pulse(),0);}}}
window.addEventListener('olon:pagechange',()=>{if(!inGames())gamePlaying=false;pulse(true);});
document.addEventListener('visibilitychange',()=>pulse(true));
window.addEventListener('online',()=>pulse(true));
window.addEventListener('pagehide',()=>{if(uid)supabaseClient.rpc('olfx_games_pulse',{p_tab:tab,p_state:'offline'});});
window.addEventListener('message',e=>{const f=$('olfxPoolFrame');if(!f||f.hidden||e.source!==f.contentWindow||e.data?.type!=='OLFX_POOL_ACTIVITY'||typeof e.data.playing!=='boolean')return;gamePlaying=e.data.playing;pulse(true);});
new MutationObserver(()=>{if($('olfxPoolFrame')?.hidden&&gamePlaying){gamePlaying=false;pulse(true);}if(!visible()&&uid)pulse(true);else if(visible()&&!uid)pulse(true);}).observe($('portal'),{attributes:true,attributeFilter:['class']});
new MutationObserver(()=>{if($('olfxPoolFrame').hidden){gamePlaying=false;pulse(true);}}).observe($('olfxPoolFrame'),{attributes:true,attributeFilter:['hidden']});
$('olfxLobbyRefresh').addEventListener('click',()=>pulse(true));
setInterval(()=>pulse(),15000);setInterval(()=>{if(inGames())refresh();},10000);
pulse();
})();