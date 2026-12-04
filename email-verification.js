/* Email ownership verification is independent of membership approval. */
(function(){
 'use strict';
 const el=id=>document.getElementById(id);
 let enabled=false,proof='',verifiedEmail='',challenge='',challengeEmail='',retryAt=0,expiresAt=0,busy=false;
 const panel=document.createElement('section');
 panel.id='olfxEmailVerification';panel.hidden=true;panel.setAttribute('aria-label','Verificación de correo');
 panel.innerHTML='<p>Verifica tu correo para continuar. El PIN vence en 5 minutos.</p><button type="button" class="btn secondary full" id="olfxSendPIN">Enviar código</button><div class="field"><label for="olfxEmailPIN">PIN de 6 dígitos</label><input id="olfxEmailPIN" type="text" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" placeholder="000000"></div><button type="button" class="btn secondary full" id="olfxVerifyPIN">Verificar código</button><p id="olfxPINMessage" role="status" aria-live="polite"></p>';
 el('signupSubmitBtn')?.before(panel);
 const message=text=>{el('olfxPINMessage').textContent=text;};
 const email=()=>String(el('signupEmail')?.value||'').trim().toLowerCase();
 async function request(body){
  const response=await fetch(SUPABASE_URL+'/functions/v1/olfx-email-pin',{method:'POST',headers:{'Content-Type':'application/json',apikey:SUPABASE_KEY},body:JSON.stringify(body),signal:AbortSignal.timeout(8000)});
  const data=await response.json().catch(()=>({}));
  if(!response.ok){if(data.retry_after)retryAt=Date.now()+data.retry_after*1000;throw Error(data.error||'No se pudo completar la verificación.');}
  return data;
 }
 function reset(){proof='';verifiedEmail='';challenge='';challengeEmail='';expiresAt=0;el('olfxEmailPIN').value='';if(enabled)message('Verifica tu correo con un código nuevo.');}
 for(const id of ['signupEmail','signupEmailConfirm'])el(id)?.addEventListener('input',reset);
 el('olfxSendPIN').addEventListener('click',async()=>{
  if(busy||Date.now()<retryAt)return;
  const address=email();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)||address!==String(el('signupEmailConfirm')?.value||'').trim().toLowerCase()){message('Escribe el mismo correo válido en ambos campos.');return;}
  busy=true;el('olfxSendPIN').disabled=true;
  try{
   reset();const data=await request({action:'send',email:address,website:el('signupWebsite')?.value||''});
   // Ignore a response for an email edited while the request was in flight.
   if(email()!==address)return;
   challenge=data.challenge_id;challengeEmail=address;retryAt=Date.now()+data.resend_after*1000;expiresAt=Date.now()+data.expires_in*1000;
   message('Código enviado. Revisa tu correo y la carpeta de spam.');el('olfxEmailPIN').focus();
  }catch(error){message(error.message);}finally{busy=false;el('olfxSendPIN').disabled=Date.now()<retryAt;}
 });
 el('olfxVerifyPIN').addEventListener('click',async()=>{
  if(busy)return;
  if(!challenge||challengeEmail!==email()||Date.now()>=expiresAt){message('Solicita un código nuevo; el anterior no está disponible o venció.');return;}
  const pin=el('olfxEmailPIN').value.trim();if(!/^\d{6}$/.test(pin)){message('Introduce los 6 dígitos.');return;}
  busy=true;el('olfxVerifyPIN').disabled=true;
  const address=email();
  try{const data=await request({action:'verify',email:address,challenge_id:challenge,pin});if(email()!==address)return;proof=data.proof;verifiedEmail=address;message('Correo verificado. Ya puedes enviar tu solicitud.');}
  catch(error){message(error.message);}finally{busy=false;el('olfxVerifyPIN').disabled=false;}
 });
 setInterval(()=>{
  if(!enabled)return;
  const seconds=Math.max(0,Math.ceil((retryAt-Date.now())/1000));
  el('olfxSendPIN').disabled=busy||seconds>0;
  el('olfxSendPIN').textContent=seconds?'Reenviar en '+seconds+' s':challenge?'Reenviar código':'Enviar código';
 },1000);
 const ready=request({action:'status'}).then(data=>{
  enabled=data.enabled===true;panel.hidden=!enabled;
  if(enabled){const old=el('signupEmailConfirm')?.parentElement?.querySelector('.verifyBtn');if(old)old.hidden=true;}
 }).catch(()=>{});
 window.olfxEmailVerification={
  async prepare(){await ready;if(enabled&&(!proof||verifiedEmail!==email())){panel.hidden=false;message('Envía y verifica el PIN antes de enviar tu solicitud.');panel.scrollIntoView({behavior:'smooth',block:'center'});return false;}return true;},
  getProof:()=>enabled&&verifiedEmail===email()?proof:'',
  consumed:()=>{proof='';verifiedEmail='';}
 };
})();
