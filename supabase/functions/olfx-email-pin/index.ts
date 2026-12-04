import {digest,makePIN,pinHash,rpc,sendEmail,template} from '../_shared/email.mjs';
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Access-Control-Allow-Methods':'POST,OPTIONS','Cache-Control':'no-store'};
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers});
Deno.serve(async(req:Request)=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST')return reply({error:'Método no permitido'},405);
 try{
  const config=await rpc('olfx_email_config');
  const ready=!!config.enabled&&!!config.pin_enabled&&!!Deno.env.get('RESEND_API_KEY')&&!!Deno.env.get('OLFX_EMAIL_PIN_SECRET');
  const body=await req.json().catch(()=>({}));
  if(body.action==='status')return reply({enabled:ready,expires_in:300,resend_after:60});
  if(!ready)return reply({error:'La verificación por correo aún no está disponible.'},503);
  const email=String(body.email||'').trim().toLowerCase();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)return reply({error:'Correo inválido'},400);
  if(body.action==='send'){
   if(body.website)return reply({error:'Solicitud inválida'},400);
   const id=crypto.randomUUID(),pin=makePIN();
   const ip=(req.headers.get('x-forwarded-for')||'unknown').split(',')[0].trim();
   const ipHash=await pinHash('ip','',ip);
   const result=await rpc('olfx_pin_start',{p_email:email,p_id:id,p_hash:await pinHash(email,id,pin),p_ip_hash:ipHash});
   if(result.disabled)return reply({error:'Servicio pendiente de activación'},503);
   if(result.quota)return reply({error:'Límite de correo alcanzado. Intenta más tarde.'},429);
   if(!result.ok)return reply({error:'Espera antes de solicitar otro código.',retry_after:result.retry_after},429);
   await sendEmail(email,template('pin',{pin}),id);
   return reply({ok:true,challenge_id:id,expires_in:300,resend_after:60});
  }
  if(body.action==='verify'){
   const id=String(body.challenge_id||''),pin=String(body.pin||'');
   if(!/^[a-f0-9-]{36}$/i.test(id)||!/^\d{6}$/.test(pin))return reply({error:'Introduce el PIN de 6 dígitos.'},400);
   const proof=crypto.randomUUID()+crypto.randomUUID();
   const result=await rpc('olfx_pin_verify',{p_email:email,p_id:id,p_hash:await pinHash(email,id,pin),p_proof_hash:await digest(proof)});
   return result.ok?reply({ok:true,proof}):reply({error:'Código inválido, utilizado o vencido. Solicita otro si es necesario.'},400);
  }
  return reply({error:'Acción inválida'},400);
 }catch{return reply({error:'No se pudo completar la verificación. Intenta de nuevo más tarde.'},503);}
});
