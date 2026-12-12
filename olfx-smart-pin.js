/* OLFX Smart PIN — account enrollment and inactivity privacy lock.
 * PIN validation is server-side. This UI lock does not enforce RLS on other APIs.
 */
(function(root){
 "use strict";
 const TIMEOUT=300000;
 const expired=(last,now)=>!Number.isFinite(last)||last<=0||now<last||now-last>=TIMEOUT;
 const manualOnly=role=>String(role||"").trim().toLowerCase()==="admin";
 const validPin=p=>typeof p==="string"&&/^\d{6}$/.test(p);
 const weakPin=p=>/^(\d)\1{5}$/.test(p)||["123456","654321","012345","987654","123123","121212","112233"].includes(p);
 if(typeof module==="object"&&module.exports)module.exports={TIMEOUT,expired,validPin,weakPin,manualOnly};
 if(!root.document)return;
 const enabled=true;
 const doc=root.document;
 const api=()=>supabaseClient;
 let owner=null,last=0,locked=false,dialog=null,flight=null,timer=null;
 const portal=()=>doc.getElementById("portal");
 const stampKey=()=>owner?"olfx_pin_activity_"+owner.id:null;
 const manualKey=()=>owner?"olfx_pin_manual_lock_"+owner.id:null;
 function manualPending(){try{return !!manualKey()&&sessionStorage.getItem(manualKey())==="1";}catch{return false;}}
 function markManual(on){try{if(manualKey()){if(on)sessionStorage.setItem(manualKey(),"1");else sessionStorage.removeItem(manualKey());}}catch{}}
 function stamp(){if(!owner||locked||doc.hidden)return;last=Date.now();try{sessionStorage.setItem(stampKey(),String(last));}catch{}}
 function restoreStamp(){try{return Number(sessionStorage.getItem(stampKey()));}catch{return 0;}}
 function clearStamp(){try{if(stampKey())sessionStorage.removeItem(stampKey());}catch{}}
 function protect(){locked=true;clearStamp();const p=portal();if(p){p.inert=true;p.classList.add("olfxPinLocked");}}
 function release(){markManual(false);locked=false;const p=portal();if(p){p.inert=false;p.classList.remove("olfxPinLocked");}stamp();}
 async function rpc(action,pin){const {data,error}=await api().rpc("olfx_smart_pin",{p_action:action,p_pin:pin||null});if(error)throw error;return data;}
 function node(tag,text,parent){const el=doc.createElement(tag);if(text)el.textContent=text;if(parent)parent.append(el);return el;}
 function input(parent,label,type="password"){const l=node("label",label,parent),i=node("input","",l);i.type=type;i.required=true;i.autocomplete="off";if(type==="password"&&label!=="Contraseña de tu cuenta"){i.inputMode="numeric";i.maxLength=6;i.pattern="[0-9]{6}";}return i;}
 function button(parent,label,fn){const b=node("button",label,parent);b.type="button";b.onclick=fn;return b;}
 function message(result){switch(result?.reason){case"weak_pin":return"Escoge un PIN menos predecible.";case"locked":return"Demasiados intentos. Vuelve a intentar después de "+new Date(result.locked_until).toLocaleTimeString("es-PR")+".";case"reauth_required":return"Necesitas verificar tu contraseña para restablecer el PIN.";case"already_configured":return"Este PIN ya fue configurado. Vuelve a consultar el estado.";default:return"PIN incorrecto o no disponible.";}}
 function close(){if(dialog){dialog.close();dialog.replaceChildren();dialog.remove();dialog=null;}}
 let quitting=false;
 async function quit(){
  if(quitting||!root.confirm("¿Cerrar la sesión completamente? Para volver necesitarás tu correo y contraseña."))return;
  quitting=true;
  try{
   await root.olonPush?.beforeLogout();
   const {error}=await api().auth.signOut({scope:"local"});
   if(error)throw error;
   clearStamp();markManual(false);
   try{sessionStorage.removeItem("olon_verified_session");localStorage.removeItem("olon_current_user");}catch{}
   root.location.reload();
  }catch{root.alert("No se pudo cerrar la sesión. Comprueba tu conexión e inténtalo de nuevo.");}
  finally{quitting=false;}
 }
 function prompt(mode){
  return new Promise(resolve=>{
   close();protect();dialog=node("dialog","",doc.body);dialog.className="olfxPinDialog";dialog.setAttribute("aria-labelledby","olfxPinTitle");
   const focus=mode==="unlock";
   const desktop=focus&&!!root.matchMedia?.("(any-pointer: fine)").matches;
   const activeDialog=dialog;
   if(focus)dialog.classList.add("olfxPinFocus");
   const panel=focus?node("div","",dialog):dialog;
   if(focus){
    panel.className="olfxFocusShell";
    const brand=node("div","",panel);brand.className="olfxFocusBrand";
    node("b","OLFX",brand);const words=node("span","TRADER PORTAL",brand);node("small","OLON SOCIETY ACADEMY",words);
   }
   const stage=focus?node("section","",panel):panel;
   if(focus){
    stage.className="olfxFocusStage";
    const icon=node("div","",stage);icon.className="olfxFocusSymbol";icon.setAttribute("aria-hidden","true");
    icon.innerHTML='<svg viewBox="0 0 48 48" fill="none"><path d="M24 4 41 11v13c0 10-7 17-17 21C14 41 7 34 7 24V11L24 4Z" stroke="currentColor" stroke-width="2"/><rect x="17" y="22" width="14" height="11" rx="2" stroke="currentColor" stroke-width="2"/><path d="M20 22v-4a4 4 0 0 1 8 0v4M24 26v3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
   }
   const head=node("p","OLFX SECURITY CENTER",stage);head.className="olfxPinEyebrow";
   const title=node("h2",mode==="enroll"?"Configura tu PIN":mode==="reset"?"Restablecer PIN":owner?.firstName?"Hola de nuevo,":"Hola de nuevo",stage);title.id="olfxPinTitle";if(focus){title.tabIndex=-1;if(owner?.firstName){const name=node("span",owner.firstName,title);name.className="olfxFocusName";}}
   node("p",mode==="enroll"?"Crea tu PIN de seis dígitos. Se guarda de forma segura en tu cuenta.":mode==="reset"?"Confirma tu contraseña y crea un nuevo PIN.":(desktop?"Escribe tu PIN de seis dígitos para ingresar automáticamente.":"Introduce tu PIN de seis dígitos para continuar."),stage);
   const password=mode==="reset"?input(dialog,"Contraseña de tu cuenta"):null;if(password)password.autocomplete="current-password";
   const pin=input(stage,focus?"PIN de seguridad":"Nuevo PIN");
   function focusPin(){if(dialog===activeDialog&&activeDialog.open)pin.focus({preventScroll:true});}
   let dots=[],progress=null,keypad=null;
   if(focus){
    const label=pin.parentElement;label.className="olfxFocusDigits";
    label.firstChild.textContent="";
    pin.setAttribute("aria-label","PIN de seguridad de seis dígitos");
    pin.className="olfxFocusNative";
    for(let i=0;i<6;i++){const dot=node("span","",label);dot.className="olfxFocusDot";dot.setAttribute("aria-hidden","true");dots.push(dot);}
    progress=node("p","0 / 6 dígitos",stage);progress.className="olfxFocusProgress";
    keypad=node("div","",stage);keypad.className="olfxFocusKeypad";keypad.setAttribute("aria-label","Teclado numérico");
   }
   const confirm=mode==="unlock"?null:input(dialog,"Confirmar PIN");
   const feedback=node("p","",stage);feedback.setAttribute("role","status");feedback.setAttribute("aria-live","polite");
   let busy=false;
   const finish=result=>{close();resolve(result);};
   const submit=button(stage,focus?"Desbloquear portal":"Guardar PIN",async()=>{
    if(busy||quitting)return;
    if(!validPin(pin.value)||confirm&&pin.value!==confirm.value){feedback.textContent="Introduce seis dígitos y confirma el PIN correctamente.";return;}
    if(confirm&&weakPin(pin.value)){feedback.textContent="Escoge un PIN menos predecible.";return;}
    busy=true;submit.disabled=true;if(focus)draw();feedback.textContent="Verificando…";
    try{
     if(mode==="reset"){
      const result=await api().auth.signInWithPassword({email:owner.email,password:password.value});
      password.value="";
      if(result.error||result.data?.user?.id!==owner.id)throw new Error("No se pudo verificar tu contraseña.");
      if(root.olfxTotp?.enabled&&!(await root.olfxTotp.requireLogin()))throw new Error("Verificación adicional pendiente.");
     }
     const result=await rpc(mode,pin.value);pin.value="";if(confirm)confirm.value="";
     if(result?.ok){finish(true);return;}
     feedback.textContent=result?.reason==="invalid_pin"&&Number.isInteger(result.attempts)?"PIN incorrecto. Te quedan "+Math.max(0,5-result.attempts)+" intentos antes del bloqueo temporal.":message(result);
     if(result?.reason==="already_configured"||result?.reason==="not_configured")finish("retry");
    }catch{feedback.textContent="No se pudo confirmar la operación. Revisa tu conexión y vuelve a intentar.";if(password)password.value="";}
    finally{busy=false;submit.disabled=false;if(focus){draw();if(desktop)focusPin();}}
   });
   function draw(){
    if(!focus)return;
    pin.value=pin.value.replace(/[^0-9]/g,"").slice(0,6);
    dots.forEach((dot,i)=>dot.classList.toggle("filled",i<pin.value.length));
    progress.textContent=pin.value.length+" / 6 dígitos";
    submit.disabled=busy||!validPin(pin.value);
    pin.readOnly=busy;
    keypad.querySelectorAll("button").forEach(b=>b.disabled=busy);
   }
   let links=stage;
   if(focus){
    submit.className="olfxFocusPrimary";submit.hidden=true;submit.style.display="none";
    for(const key of ["1","2","3","4","5","6","7","8","9","clear","0","delete"]){
     const b=button(keypad,key==="clear"?"C":key==="delete"?"⌫":key,()=>{
      if(busy)return;
      pin.value=key==="clear"?"":key==="delete"?pin.value.slice(0,-1):pin.value.length<6?pin.value+key:pin.value;
      feedback.textContent="";draw();if(validPin(pin.value))submit.click();if(desktop)focusPin();
     });
     b.className="olfxFocusKey"+(key==="clear"||key==="delete"?" special":"");
     b.setAttribute("aria-label",key==="clear"?"Borrar todo":key==="delete"?"Borrar último dígito":key);
    }
    pin.addEventListener("input",()=>{if(!busy){feedback.textContent="";draw();if(validPin(pin.value))submit.click();}});
    links=node("div","",stage);links.className="olfxFocusLinks";
    draw();
   }
   if(focus)button(links,"¿Olvidaste tu PIN?",()=>{if(!busy&&!quitting)finish("reset");});
   if(mode==="reset")button(dialog,"Volver al PIN",()=>{if(!busy&&!quitting)finish("retry");});
   dialog.addEventListener("keydown",e=>{
    if(e.isComposing||e.ctrlKey||e.metaKey||e.altKey)return;
    const inInput=e.target.tagName==="INPUT";
    if(!focus){if(e.key==="Enter"&&inInput){e.preventDefault();if(!busy&&!quitting)submit.click();}return;}
    // Native input handles typing, selection, paste and deletion. When focus
    // is on the heading or keypad, accept physical digits without a mouse.
    if(e.key==="Enter"&&(inInput||e.target===title||e.target===activeDialog)){
     e.preventDefault();if(!busy&&!quitting&&!e.repeat&&validPin(pin.value))submit.click();return;
    }
    if(inInput||busy||quitting)return;
    if(/^\d$/.test(e.key)||e.key==="Backspace"||e.key==="Delete"){
     e.preventDefault();
     if(/^\d$/.test(e.key)){if(pin.value.length<6)pin.value+=e.key;}
     else if(e.key==="Backspace")pin.value=pin.value.slice(0,-1);
     else pin.value="";
     feedback.textContent="";draw();if(validPin(pin.value))submit.click();if(desktop)focusPin();
    }
   });
   button(links,"Cerrar sesión",()=>{if(!busy)void quit();});
   if(focus){const footer=node("footer","PROTECTED BY OLFX · FOCUS ACCESS",panel);footer.className="olfxFocusFooter";}
   dialog.addEventListener("cancel",e=>e.preventDefault());
   dialog.showModal();if(desktop)focusPin();else if(focus)title.focus({preventScroll:true});else pin.focus();
  });
 }
 async function gate(force=false){
  if(flight)return flight;
  const previousStamp=restoreStamp();
  flight=(async()=>{
   protect();
   while(true){
    let data;
    try{data=await rpc("status");if(typeof data?.configured!=="boolean")throw Error("Invalid status");}
    catch{
     const retry=await new Promise(resolve=>{
      close();dialog=node("dialog","",doc.body);dialog.className="olfxPinDialog";node("h2","Verificación de seguridad",dialog);node("p","No se pudo verificar el PIN. Revisa tu conexión.",dialog);
      button(dialog,"Reintentar",()=>{close();resolve(true);});button(dialog,"Cerrar sesión",()=>void quit());dialog.addEventListener("cancel",e=>e.preventDefault());dialog.showModal();
     });if(retry)continue;return false;
    }
    if(data.configured&&!force&&!expired(previousStamp,Date.now())&&!data.reauth_required&&(!data.locked_until||Date.parse(data.locked_until)<=Date.now())){release();return true;}
    const result=await prompt(data.configured?"unlock":"enroll");
    if(result==="retry")continue;
    if(result==="reset"){if(await prompt("reset")===true){release();return true;}continue;}
    if(result===true){release();return true;}
   }
  })();
  try{return await flight;}finally{flight=null;}
 }
 function lockNow(){
  if(!enabled||!owner)return false;
  if(locked||flight)return true;
  if(owner.manual)markManual(true);
  clearStamp();last=0;void gate(true);return true;
 }
 function check(){if(!enabled||!owner||owner.manual||locked||doc.hidden)return;if(expired(last,Date.now()))void gate(true);}
 function activity(){if(!enabled||!owner||owner.manual||locked||doc.hidden)return;if(expired(last,Date.now())){void gate(true);return;}stamp();}
 function stop(){clearStamp();owner=null;last=0;clearInterval(timer);timer=null;close();locked=false;const p=portal();if(p){p.inert=false;p.classList.remove("olfxPinLocked");}}
 async function requireAccount(user,verifiedProfile){
  if(!enabled)return true;
  if(!user?.id||!user?.email)return false;
  if(owner&&owner.id!==user.id)stop();
  const firstName=verifiedProfile?.id===user.id&&typeof verifiedProfile.full_name==="string"?verifiedProfile.full_name.trim().split(/\s+/)[0].slice(0,80):"";
  owner={id:user.id,email:user.email,firstName,manual:verifiedProfile?.id===user.id&&manualOnly(verifiedProfile.role)};
  if(owner.manual){clearInterval(timer);timer=null;if(manualPending())return gate(true);release();return true;}
  last=restoreStamp();
  const ok=await gate(false);
  if(ok&&!timer)timer=setInterval(check,1000);
  return ok;
 }
 // Date-based checks work even if iOS suspends timers while in another app.
 doc.addEventListener("visibilitychange",()=>{if(!doc.hidden)check();});
 root.addEventListener("pageshow",check);
 root.addEventListener("focus",check);
 for(const name of ["pointerdown","keydown","touchstart","scroll"])doc.addEventListener(name,activity,{capture:true,passive:true});
 root.olfxSmartPin={enabled,requireAccount,stop,lockNow,clearAccount(user){try{if(user?.id){sessionStorage.removeItem("olfx_pin_activity_"+user.id);sessionStorage.removeItem("olfx_pin_manual_lock_"+user.id);}}catch{}}};
})(typeof window==="undefined"?globalThis:window);
