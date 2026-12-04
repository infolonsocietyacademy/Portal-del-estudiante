export const PORTAL_URL='https://infolonsocietyacademy.github.io/Portal-del-estudiante/';
const LOGO=PORTAL_URL+'assets/logo.png';
export const escapeHTML=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export async function digest(value){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');}
export function makePIN(){const a=new Uint32Array(1);do{crypto.getRandomValues(a);}while(a[0]>=4294000000);return String(a[0]%1000000).padStart(6,'0');}
export function template(kind,data={}){
 let title,body,text;
 const name=escapeHTML(data.name||'Trader');
 if(kind==='pin'){
  title='Verifica tu correo';text=`Tu código OLFX es ${data.pin}. Expira en 5 minutos. No lo compartas.`;
  body=`<p>Confirma tu correo para solicitar acceso al Portal del Trader.</p><p style="font-size:36px;font-weight:700;letter-spacing:9px;color:#2459e8">${escapeHTML(data.pin)}</p><p>El código expira en <b>5 minutos</b>. Puedes solicitar otro después de 60 segundos.</p>`;
 }else if(kind==='recovery'){
  title='Recupera tu acceso';text='Recibimos una solicitud para cambiar tu contraseña. Abre {{ .ConfirmationURL }}. Si no lo solicitaste, ignora este mensaje.';
  body='<p>Recibimos una solicitud para cambiar tu contraseña del Portal del Trader.</p>';
 }else if(kind==='welcome'){
  title='Bienvenido a OLON Society Academy';text=`Hola ${data.name||'Trader'}, tu cuenta está habilitada. Entra al Portal del Trader: ${PORTAL_URL}`;
  body=`<p>Hola, ${name}.</p><p>Tu cuenta está habilitada. Ya puedes entrar al Portal del Trader con tus credenciales.</p><p>Tu membresía y sus permisos se muestran dentro del portal.</p>`;
 }else if(kind==='payment_license'){
  title='Pago VIP confirmado · Tu licencia OLFX';text=`Hola ${data.name||'Trader'}, confirmamos tu pago VIP. Licencia: ${data.code}. Duración: ${data.days} días desde su activación. Actívala dentro del portal. Si tienes una licencia vigente, conserva este código para tu renovación. ${PORTAL_URL}`;
  body=`<p>Hola, ${name}.</p><p>Administración confirmó tu pago VIP.</p><p>Tu licencia personal:</p><p style="padding:18px;background:#eff5ff;border:1px solid #2459e8;border-radius:8px;font-family:monospace;word-break:break-all;color:#2459e8">${escapeHTML(data.code)}</p><p><b>${escapeHTML(data.days)} días desde su activación.</b> Actívala en la sección de licencias del portal. Si ya tienes una licencia vigente, conserva este código para tu renovación.</p><p>No compartas tu licencia.</p>`;
 }else if(kind==='expiry'){
  title=Number(data.days)===0?'Tu membresía VIP vence hoy':'Recordatorio de renovación VIP';text=`Tu membresía VIP vence el ${data.due}. Revisa tu renovación en ${PORTAL_URL}`;
  body=`<p>Hola, ${name}.</p><p>Tu membresía VIP vence el <b>${escapeHTML(data.due)}</b> (Puerto Rico).</p><p>Revisa tu membresía y coordina la renovación desde el portal.</p>`;
 }else throw new Error('Unknown email template');
 const html=`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"></head><body style="margin:0;background:#f2f6fc;font-family:Arial,Helvetica,sans-serif;color:#132348"><div style="display:none;max-height:0;overflow:hidden">${escapeHTML(title)}</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f6fc"><tr><td align="center" style="padding:32px 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #dce6f5;border-radius:20px"><tr><td align="center" style="padding:24px 28px 12px"><img src="${LOGO}" width="220" alt="OLON Society Academy" style="display:block;width:220px;max-width:100%;height:auto;border:0"></td></tr><tr><td align="center" style="padding:0 28px 32px"><div style="height:1px;background:#d4e2fb;margin-bottom:28px"></div><h1 style="margin:0 0 20px;font-size:30px;line-height:1.2;letter-spacing:-.5px;color:#132348">${escapeHTML(title)}</h1><div style="font-size:16px;line-height:1.7;color:#4b5d7a">${body}</div>${kind==='pin'?'':`<p style="margin:28px 0"><a href="${kind==='recovery'?'{{ .ConfirmationURL }}':PORTAL_URL}" style="display:inline-block;max-width:100%;box-sizing:border-box;background:#2459e8;color:#ffffff;padding:16px 24px;border-radius:10px;text-decoration:none;font-size:16px;line-height:1.5;font-weight:bold">${kind==='recovery'?'Crear nueva contraseña':'Abrir Portal del Trader'}</a></p>`}${kind==='recovery'?'<p style="font-size:14px;line-height:1.7;color:#61718b">Si no lo solicitaste, puedes ignorar este correo.</p>':''}<div style="height:1px;background:#d4e2fb;margin:28px 0 22px"></div><p style="margin:0;font-size:15px;font-weight:bold;color:#132348">OLON Society Academy</p><p style="margin:8px 0 0;font-size:14px;color:#2459e8">olonsocietyacademy.com</p><p style="margin:16px 0 0;font-size:12px;line-height:1.6;color:#61718b">Nunca te pediremos tu contraseña por correo.</p></td></tr></table></td></tr></table></body></html>`;
 return {subject:title,html,text};
}
export async function rpc(name,args={}){
 const base=Deno.env.get('SUPABASE_URL'),key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
 const response=await fetch(base+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw new Error('Database operation failed');
 return response.json();
}
export async function sendEmail(to,message,id){
 const key=Deno.env.get('RESEND_API_KEY');
 if(!key)throw new Error('Email provider not configured');
 const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','Idempotency-Key':'olfx-email/'+id},body:JSON.stringify({from:'OLON Society Academy <no-reply@olonsocietyacademy.com>',to:[to],...message}),signal:AbortSignal.timeout(15000)});
 const data=await response.json().catch(()=>({}));
 if(!response.ok||!data.id){const error=new Error('Email provider rejected request');error.status=response.status;error.providerCode=String(data.name||'provider_error').slice(0,80);throw error;}
 return data.id;
}
export async function pinHash(email,id,pin){
 // HMAC prevents offline brute force of six-digit PINs even after a database leak.
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(Deno.env.get('OLFX_EMAIL_PIN_SECRET')), {name:'HMAC',hash:'SHA-256'},false,['sign']);
 return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(email+'|'+id+'|'+pin))),x=>x.toString(16).padStart(2,'0')).join('');
}
export async function recipientEligible(job){
 const base=Deno.env.get('SUPABASE_URL'),key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
 const auth=await fetch(base+'/auth/v1/admin/users/'+encodeURIComponent(job.student_id),{headers:{apikey:key,Authorization:'Bearer '+key},signal:AbortSignal.timeout(15000)});
 if(auth.status===404)return false;
 if(!auth.ok)throw new Error('Recipient validation unavailable');
 const result=await auth.json(),user=result.user||result;
 return !!user.email_confirmed_at&&String(user.email||'').toLowerCase()===job.recipient.toLowerCase();
}
