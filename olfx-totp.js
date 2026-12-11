/* OLFX TOTP — manual setup for Google Authenticator.
 * Pilot only: keep false until AAL policies, alternative entrypoints and recovery are verified.
 */
(function(root){
  "use strict";
  const enabled = false;
  const unwrap = result => { if(result.error) throw result.error; return result.data; };
  const validCode = code => typeof code === "string" && /^\d{6}$/.test(code);
  const totpFactors = data => (data?.all || []).filter(f => f.factor_type === "totp" && f.status === "verified");
  async function enroll(api){
    const data = unwrap(await api.mfa.enroll({factorType:"totp",issuer:"OLFX",friendlyName:"OLFX " + new Date().toISOString()}));
    if(!data?.id || !data.totp?.secret) throw new Error("No se pudo generar la clave.");
    return {factorId:data.id,secret:data.totp.secret};
  }
  async function verify(api,factorId,code){
    if(!validCode(code)) throw new Error("Introduce un código de seis dígitos.");
    unwrap(await api.mfa.challengeAndVerify({factorId,code}));
    const level = unwrap(await api.mfa.getAuthenticatorAssuranceLevel());
    if(level.currentLevel !== "aal2") throw new Error("No se confirmó el segundo factor.");
    return true;
  }
  async function requireSecondFactor(api,ask){
    const level = unwrap(await api.mfa.getAuthenticatorAssuranceLevel());
    if(level.currentLevel === "aal2") return true;
    if(level.currentLevel === "aal1" && level.nextLevel === "aal1") return true;
    if(level.nextLevel !== "aal2") throw new Error("No se pudo determinar el nivel de seguridad.");
    const factors = totpFactors(unwrap(await api.mfa.listFactors()));
    if(!factors.length) throw new Error("No se encontró un factor TOTP compatible.");
    const answer = await ask(factors);
    if(!answer || !factors.some(f=>f.id===answer.factorId) || !validCode(answer.code)) return false;
    return verify(api,answer.factorId,answer.code);
  }
  const core={validCode,totpFactors,enroll,verify,requireSecondFactor};
  if(typeof module==="object"&&module.exports) module.exports=core;
  if(!root.document)return;
  const doc=root.document;
  const auth=()=>supabaseClient.auth;
  function dialog(title){
    const d=doc.createElement("dialog");d.style.cssText="background:#111820;color:white;border:1px solid #476078;border-radius:16px;padding:22px;width:min(420px,calc(100% - 32px));box-sizing:border-box";
    const h=doc.createElement("h2");h.textContent=title;d.append(h);doc.body.append(d);return d;
  }
  function paragraph(d,text){const p=doc.createElement("p");p.textContent=text;d.append(p);return p;}
  function btn(d,text){const b=doc.createElement("button");b.type="button";b.textContent=text;b.style.cssText="padding:10px 14px;margin:8px 8px 0 0";d.append(b);return b;}
  function codeInput(d){const label=doc.createElement("label");label.textContent="Código de seis dígitos";const i=doc.createElement("input");i.type="text";i.inputMode="numeric";i.autocomplete="one-time-code";i.maxLength=6;i.style.cssText="display:block;width:100%;box-sizing:border-box;padding:12px;margin:8px 0";label.append(i);d.append(label);return i;}
  function close(d){if(d.open)d.close();d.replaceChildren();d.remove();}
  function ask(factors){
    return new Promise(resolve=>{
      const d=dialog("Verificación de seguridad OLFX");paragraph(d,"Abre Google Authenticator e introduce el código de OLFX.");
      const select=doc.createElement("select");select.setAttribute("aria-label","Autenticador");
      factors.forEach((f,index)=>{const o=doc.createElement("option");o.value=f.id;o.textContent=f.friendly_name||"Autenticador "+(index+1);select.append(o);});d.append(select);
      const i=codeInput(d),submit=btn(d,"Verificar"),cancel=btn(d,"Cancelar");
      const finish=answer=>{close(d);resolve(answer);};
      submit.onclick=()=>{if(validCode(i.value))finish({factorId:select.value,code:i.value});else i.reportValidity();};
      i.pattern="[0-9]{6}";i.required=true;
      cancel.onclick=()=>finish(null);d.oncancel=e=>{e.preventDefault();finish(null);};d.showModal();i.focus();
    });
  }
  let running=false;
  async function setup(){
    if(!enabled||running)return;
    running=true;
    let pending=null,d=null,completed=false;
    try{
      const api=auth(),user=unwrap(await api.getUser())?.user;
      if(!user?.id)throw new Error("Inicia sesión primero.");
      const factors=unwrap(await api.mfa.listFactors());
      if(totpFactors(factors).length)throw new Error("Ya tienes un autenticador verificado.");
      pending=await enroll(api);
      d=dialog("Activar 2FA · Google Authenticator");
      paragraph(d,"1. Copia la clave. 2. Abre Google Authenticator, pulsa + y selecciona Introducir clave de configuración. 3. Escribe OLFX como nombre y selecciona el tipo basado en tiempo. 4. Regresa aquí e introduce el código.");
      const secret=doc.createElement("input");secret.type="text";secret.readOnly=true;secret.autocomplete="off";secret.spellcheck=false;secret.value=pending.secret;secret.setAttribute("aria-label","Clave de configuración secreta");secret.style.cssText="width:100%;box-sizing:border-box;padding:12px";d.append(secret);
      const copy=btn(d,"Copiar clave"),i=codeInput(d),status=paragraph(d,"No compartas esta clave con nadie."),save=btn(d,"Confirmar activación"),cancel=btn(d,"Cancelar");status.setAttribute("role","status");
      copy.onclick=async()=>{try{await navigator.clipboard.writeText(secret.value);status.textContent="Clave copiada. Bórrala del portapapeles al terminar.";}catch{secret.select();status.textContent="Selecciona y copia la clave manualmente.";}};
      await new Promise(resolve=>{
        let verifying=false;
        cancel.onclick=()=>{if(!verifying)resolve();};
        d.oncancel=e=>{e.preventDefault();if(!verifying)resolve();};
        save.onclick=async()=>{
          if(verifying||!validCode(i.value)){status.textContent="Introduce seis dígitos.";return;}
          verifying=true;save.disabled=true;cancel.disabled=true;
          try{
            const current=unwrap(await api.getUser())?.user;
            if(current?.id!==user.id)throw new Error("La sesión cambió.");
            await verify(api,pending.factorId,i.value);
            completed=true;secret.value="";i.value="";resolve();
          }catch{status.textContent="No se pudo confirmar el código. Comprueba la hora de tu teléfono e inténtalo de nuevo.";i.value="";}
          finally{verifying=false;save.disabled=false;cancel.disabled=false;}
        };
        d.showModal();
      });
      if(!completed){
        const current=unwrap(await api.getUser())?.user;
        if(current?.id===user.id){
          const fresh=unwrap(await api.mfa.listFactors());
          if((fresh.all||[]).some(f=>f.id===pending.factorId&&f.status==="unverified")) unwrap(await api.mfa.unenroll({factorId:pending.factorId}));
        }
      }
      if(completed)root.alert("Autenticador verificado.");
    }catch{root.alert("No se pudo completar la configuración. Verifica tu sesión o vuelve a intentarlo.");}
    finally{if(d)close(d);if(pending)pending.secret="";running=false;doc.querySelector('[data-security-action="refresh"]')?.click();}
  }
  root.olfxTotp={enabled,requireLogin:()=>enabled?requireSecondFactor(auth(),ask):Promise.resolve(true)};
  const trigger=doc.getElementById("olfxTotpSetup");
  if(trigger){trigger.disabled=!enabled;trigger.addEventListener("click",setup);}
})(typeof window==="undefined"?globalThis:window);
