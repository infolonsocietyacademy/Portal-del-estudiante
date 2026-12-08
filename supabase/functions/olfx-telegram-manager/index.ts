import "jsr:@supabase/functions-js/edge-runtime.d.ts";
const url=Deno.env.get("SUPABASE_URL")||"", anon=Deno.env.get("SUPABASE_ANON_KEY")||"", service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Cache-Control":"no-store"};
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:cors});
class Failure extends Error { constructor(message:string,public status=400){super(message)} }
async function telegram(method:string,params:Record<string,unknown>={}){
 const token=Deno.env.get("TELEGRAM_BOT_TOKEN");
 if(!token)throw new Failure("Falta TELEGRAM_BOT_TOKEN en Supabase Secrets.",503);
 let res:Response;
 try{res=await fetch("https://api.telegram.org/bot"+token+"/"+method,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(params),signal:AbortSignal.timeout(10000)});}
 catch{throw new Failure("No se pudo conectar con Telegram.",502)}
 const data=await res.json().catch(()=>null);
 if(!res.ok||!data?.ok)throw new Failure(res.status===401?"Token de Telegram inválido.":res.status===409?"Telegram tiene otro receptor de actualizaciones activo.":res.status===429?"Telegram limitó temporalmente las solicitudes.": "Telegram rechazó la solicitud ("+res.status+").",502);
 return data.result;
}
async function verifyChat(chatId:string,botId:number){
 if(!/^-\d{1,16}$/.test(chatId))throw new Failure("Selecciona un ID de grupo válido.");
 const chat=await telegram("getChat",{chat_id:chatId});
 if(!["group","supergroup","channel"].includes(chat.type))throw new Failure("No es un grupo o canal.");
 const member=await telegram("getChatMember",{chat_id:chatId,user_id:botId});
 return {id:String(chat.id),title:chat.title||"Grupo",type:chat.type,status:member.status,can_invite_users:!!member.can_invite_users,can_restrict_members:!!member.can_restrict_members,can_delete_messages:!!member.can_delete_messages,can_pin_messages:!!member.can_pin_messages,can_post_messages:!!member.can_post_messages};
}
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return reply({error:"Método no permitido."},405);
 try{
  const authorization=req.headers.get("Authorization")||"";
  if(!/^Bearer\s+\S+$/i.test(authorization))return reply({error:"Sesión requerida."},401);
  const ar=await fetch(url+"/auth/v1/user",{headers:{apikey:anon,Authorization:authorization}});
  if(!ar.ok)return reply({error:"Sesión inválida."},401);
  const user=await ar.json();
  if(!/^[a-f0-9-]{36}$/i.test(user.id||""))return reply({error:"Sesión inválida."},401);
  const pr=await fetch(url+"/rest/v1/profiles?id=eq."+encodeURIComponent(user.id)+"&select=role,status",{headers:{apikey:service,Authorization:"Bearer "+service}});
  if(!pr.ok)return reply({error:"No se pudo validar el acceso."},503);
  const profile=(await pr.json())[0];
  if(profile?.role!=="admin"||profile?.status!=="active")return reply({error:"Solo administración."},403);
  const raw=await req.text();if(raw.length>4096)return reply({error:"Solicitud demasiado grande."},413);
  let b:any;try{b=JSON.parse(raw)}catch{return reply({error:"Solicitud incorrecta."},400)}
  if(!["status","discover","verify_group","test_message"].includes(b?.action))return reply({error:"Acción desconocida."},400);
  const me=await telegram("getMe");
  if(String(me.username||"").toLowerCase()!=="olfxintelligencebot")throw new Failure("El token pertenece a otro bot.",409);
  if(b.action==="status"){
   const w=await telegram("getWebhookInfo");
   return reply({connected:true,bot:{username:me.username,name:me.first_name,can_join_groups:me.can_join_groups},webhook_active:!!w.url,pending_updates:w.pending_update_count,checked_at:new Date().toISOString(),automations_enabled:false});
  }
  if(b.action==="discover"){
   const w=await telegram("getWebhookInfo");
   if(w.url)return reply({groups:[],note:"Webhook activo: usa el ID del grupo para verificarlo."});
   const updates=await telegram("getUpdates",{limit:100,timeout:0});
   const chats=new Map<string,any>();
   for(const u of updates){
    const c=u.my_chat_member?.chat||u.message?.chat||u.channel_post?.chat||u.chat_join_request?.chat;
    if(c&&["group","supergroup","channel"].includes(c.type))chats.set(String(c.id),c);
   }
   const groups=[];
   for(const c of [...chats.values()].slice(0,15)){
    try{const g=await verifyChat(String(c.id),me.id);if(["administrator","creator"].includes(g.status))groups.push(g);}catch{/* individual group inaccessible */}
   }
   return reply({groups,note:groups.length?"Grupos detectados en actualizaciones recientes.":"No hay grupos detectables en las actualizaciones recientes. Envía /olfx@OLFXIntelligenceBot en el grupo y vuelve a buscar."});
  }
  const group=await verifyChat(String(b.chat_id||""),me.id);
  if(b.action==="verify_group")return reply({group});
  if(!["administrator","creator"].includes(group.status))throw new Failure("El bot no es administrador del grupo.",403);
  if(b.confirm!==true)throw new Failure("Confirma el envío del mensaje de prueba.");
  const message=await telegram("sendMessage",{chat_id:group.id,text:"✅ OLFX Intelligence — prueba de conexión desde Portal del Trader. Las automatizaciones de membresía aún están desactivadas.",disable_notification:true});
  return reply({ok:true,message_id:message.message_id,group});
 }catch(e){return reply({error:e instanceof Failure?e.message:"No se pudo completar la solicitud."},e instanceof Failure?e.status:500)}
});
