(()=>{"use strict";
const $=id=>document.getElementById(id);
const admin=()=>typeof currentUser!=="undefined"&&currentUser?.role==="admin";
const identity=()=>typeof currentUser!=="undefined"?currentUser?.id:null;
const set=(id,value)=>{const n=$(id);if(n)n.textContent=value};
let busy=false,verified=null,owner=null;
async function api(action,body={}){
 const {data,error}=await supabaseClient.auth.getSession();if(error||!data?.session?.access_token)throw Error("Inicia sesión nuevamente.");
 const res=await fetch(SUPABASE_URL+"/functions/v1/olfx-telegram-manager",{method:"POST",headers:{"Content-Type":"application/json",apikey:SUPABASE_KEY,Authorization:"Bearer "+data.session.access_token},body:JSON.stringify({action,...body})});
 const d=await res.json().catch(()=>({}));if(!res.ok)throw Error(d.error||"No se pudo consultar Telegram.");return d;
}
function reset(){verified=null;set("olfxTgPermissions","Sin grupo verificado.");if($("olfxTgTest"))$("olfxTgTest").disabled=true;}
function renderGroup(g){verified=g;set("olfxTgPermissions",g.title+" · "+g.status+" · Invitaciones: "+(g.can_invite_users?"Sí":"No")+" · Expulsiones: "+(g.can_restrict_members?"Sí":"No")+" · Fijar: "+(g.can_pin_messages?"Sí":"No"));$("olfxTgId").value=g.id;$("olfxTgTest").disabled=!["administrator","creator"].includes(g.status);}
async function run(action,body={},render=()=>{}){if(!admin()||busy)return;const id=identity();if(owner!==id){owner=id;reset();}busy=true;set("olfxTgFeedback","Consultando Telegram…");try{const d=await api(action,body);if(!admin()||identity()!==id)return;render(d);set("olfxTgFeedback",d.note||"Consulta completada.");}catch(e){if(identity()===id)set("olfxTgFeedback",e.message);}finally{busy=false;}}
function refresh(){if(!admin())return;set("olfxTgState","Verificando…");return run("status",{},d=>{set("olfxTgState","🟢 Conectado · @"+d.bot.username);set("olfxTgWebhook",d.webhook_active?"Webhook activo":"Webhook sin configurar");set("olfxTgChecked",new Date(d.checked_at).toLocaleString("es-PR",{timeZone:"America/Puerto_Rico"}));});}
function boot(){if(!$("olfxTgRefresh"))return;
 $("olfxTgRefresh").addEventListener("click",refresh);
 $("olfxTgDiscover").addEventListener("click",()=>run("discover",{},d=>{const list=$("olfxTgGroups");list.replaceChildren();for(const g of d.groups||[]){const b=document.createElement("button");b.type="button";b.className="btn secondary";b.textContent=g.title+" · "+g.id;b.addEventListener("click",()=>{if(admin())renderGroup(g);});list.append(b);}if(!d.groups?.length)list.textContent="Ningún grupo detectado.";}));
 $("olfxTgId").addEventListener("input",reset);
 $("olfxTgVerify").addEventListener("click",()=>{const chat_id=$("olfxTgId").value.trim();reset();run("verify_group",{chat_id},d=>renderGroup(d.group));});
 $("olfxTgTest").addEventListener("click",()=>{if(!verified||!admin())return;const chat_id=verified.id;if(!confirm("¿Enviar un mensaje de prueba al grupo "+verified.title+"?"))return;run("test_message",{chat_id,confirm:true},d=>set("olfxTgPermissions",d.group.title+" · Mensaje de prueba enviado #"+d.message_id));});
}
window.olfxTelegramManager={refresh};
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot,{once:true});else boot();
})();