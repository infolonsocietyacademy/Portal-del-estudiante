import {createClient} from "npm:@supabase/supabase-js@2.49.4";
const cors={"Access-Control-Allow-Origin":"https://portal.olonsocietyacademy.com","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS"};
const reply=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status,headers:{...cors,"Content-Type":"application/json","Cache-Control":"private, no-store"}});
import "./olfx-email-template.js";
const renderEmail=(subject:string,message:string):string=>(globalThis as any).olfxRenderEmail(subject,message);

// Route only to the known issuer; decoded claims are NOT authorization.
function authIssuer(token:string):string{
 try{
  const parts=token.split(".");
  if(parts.length!==3||!parts[1]||parts[1].length>16384)return "";
  const s=parts[1].replace(/-/g,"+").replace(/_/g,"/");
  const claims=JSON.parse(atob(s.padEnd(Math.ceil(s.length/4)*4,"=")));
  return typeof claims.iss==="string"?claims.iss:"";
 }catch{return "";}
}
Deno.serve(async req=>{
if(req.method==="OPTIONS")return new Response(null,{headers:cors});
if(req.method!=="POST")return reply({error:"Method"},405);
try{
const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const token=req.headers.get("Authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1]||"";
if(!token)return reply({error:"Sesión de administrador requerida"},401);
const authOpts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const originClient=createClient("https://xanhhfashgkyrvphprts.supabase.co","__LEGACY_PUBLISHABLE_KEY__",{...authOpts,global:{headers:{Authorization:"Bearer "+token}}});
const issuer=authIssuer(token);
const legacy=issuer==="https://xanhhfashgkyrvphprts.supabase.co/auth/v1";
if(!legacy&&issuer!=="https://ucmfiqvppsemplfarqme.supabase.co/auth/v1")return reply({error:"Sesión inválida o expirada"},401);
const verified=await (legacy?originClient:db).auth.getUser(token);
const user=verified.data.user;
if(verified.error||!user)return reply({error:"Sesión inválida o expirada"},401);
if(legacy){
  const {data:sourceAdmin,error:sourceError}=await originClient.from("profiles").select("role,status").eq("id",user.id).single();
  if(sourceError||sourceAdmin?.role!=="admin"||sourceAdmin.status!=="active")return reply({error:"Acceso denegado en el origen"},403);
}
const {data:admin,error:adminError}=await db.from("profiles").select("role,status").eq("id",user.id).single();
if(adminError||admin?.role!=="admin"||admin.status!=="active")return reply({error:"Acceso denegado en Virginia"},403);
const b=await req.json();
const key=Deno.env.get("OLFX_COMMUNICATION_RESEND_KEY");
const certTable="olfx_communication_certificate_parts";
if(b.action==="certificates"){
  const {data:rows,error:err}=await db.from(certTable).select("filename,student_id,display_name").eq("part_no",0).order("display_name");
  if(err||!rows)return reply({error:"No se pudo consultar los certificados"},503);
  const ids=rows.map(x=>x.student_id);
  if(!ids.length)return reply({certificates:[]});
  const {data:profiles,error:pe}=await db.from("profiles").select("id,full_name,email").eq("role","student").neq("status","archived").in("id",ids);
  if(pe)return reply({error:"No se pudo validar el directorio"},503);
  const byId=new Map((profiles||[]).map(x=>[x.id,x]));
  return reply({certificates:rows.filter(x=>byId.get(x.student_id)?.email).map(x=>({filename:x.filename,student_id:x.student_id,display_name:x.display_name,profile_name:byId.get(x.student_id)?.full_name}))});
}
let certificate:{filename:string,content:string,student_id:string,display_name:string,hash:string}|null=null;
if(b.certificate!=null&&b.certificate!==""){
  if(typeof b.certificate!=="string"||!/^Certificado_[A-Za-z_]+[.]png$/.test(b.certificate)||b.audience!=="individual")return reply({error:"El certificado solo admite su destinatario individual"},400);
  const {data:rows,error:err}=await db.from(certTable).select("filename,student_id,display_name,part_no,content_b64").eq("filename",b.certificate).order("part_no");
  if(err||!rows||!rows.length||rows.length>20)return reply({error:"Certificado no disponible"},404);
  const first=rows[0];
  if(String(b.student)!==first.student_id||rows.some((x,i)=>x.part_no!==i||x.student_id!==first.student_id||x.display_name!==first.display_name))return reply({error:"El destinatario no corresponde al certificado"},409);
  const content=rows.map(x=>x.content_b64).join("");
  if(content.length>8000000||!/^iVBORw0KGgo[A-Za-z0-9+/=]+$/.test(content))return reply({error:"Archivo de certificado inválido"},500);
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(content)))).map(x=>x.toString(16).padStart(2,"0")).join("");
  certificate={filename:first.filename,content,student_id:first.student_id,display_name:first.display_name,hash};
}
if(b.action==="certificate_image"){
  if(!certificate)return reply({error:"Certificado requerido"},400);
  const {data:recipient,error:recipientError}=await db.from("profiles").select("id,email").eq("id",certificate.student_id).eq("role","student").neq("status","archived").single();
  if(recipientError||!recipient?.email)return reply({error:"Destinatario no disponible"},409);
  return reply({filename:certificate.filename,student_id:certificate.student_id,hash:certificate.hash,content_b64:certificate.content});
}
if(b.action==="status")return reply({configured:!!key});
if(!key)return reply({error:"Resend no configurado"},503);
if(!["all","active","expired","individual","suspended"].includes(b.audience))return reply({error:"Destinatarios inválidos"},400);
// For suspended-student notices, use the same verified profile source as the administrator directory.
const audienceDb=b.audience==="suspended"&&legacy?originClient:db;
let q=audienceDb.from("profiles").select("id,email").eq("role","student").neq("status","archived").not("email","is",null);
if(b.audience==="active")q=q.eq("status","active");
if(b.audience==="expired")q=q.eq("status","expired");
if(b.audience==="suspended")q=q.eq("status","suspended");
if(b.audience==="individual")q=q.eq("id",String(b.student||""));
const {data,error}=await q.limit(501);
if(error||!data||data.length>500)return reply({error:"No se pudo resolver la audiencia o supera 500"},400);
const ids=data.map(x=>x.id);
 const {data:canonical,error:canonicalError}=ids.length?await db.from("profiles").select("id,email,status").in("id",ids).eq("role","student").neq("status","archived"):{data:[],error:null};
 if(canonicalError||!canonical)return reply({error:"No se pudo validar la audiencia en Virginia"},503);
 const allowed=new Map(canonical.map(x=>[x.id,String(x.email||"").trim().toLowerCase()]));
 const emails=[...new Set(data.filter(x=>allowed.get(x.id)===String(x.email).trim().toLowerCase()).map(x=>String(x.email).trim().toLowerCase()).filter(x=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)))].sort();
if(certificate&&(emails.length!==1||data.length!==1||data[0].id!==certificate.student_id))return reply({error:"No se pudo verificar el destinatario único del certificado"},409);
const subject=String(b.subject||"").trim(),message=String(b.message||"").trim();
if(!subject||subject.length>180||!message||message.length>12000)return reply({error:"Asunto y mensaje requeridos"},400);
if(!emails.length)return reply({error:b.audience==="suspended"?"No hay estudiantes suspendidos con correo válido en el directorio de esta sesión.":"No hay destinatarios con correo válido"},400);
const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(certificate?[user.id,subject,message,emails,certificate.filename,certificate.hash,certificate.student_id]:[user.id,subject,message,emails]))))).map(x=>x.toString(16).padStart(2,"0")).join("");
const originalHtml=renderEmail(subject,message);
const certBlock='<div style="margin:24px 0;text-align:center"><div style="font-size:12px;font-weight:bold;color:#475569;margin-bottom:10px">CERTIFICADO OFICIAL</div><img src="cid:olfx-certificate" alt="Certificado de Consistencia del Mercado" width="536" style="display:block;width:100%;max-width:536px;height:auto;margin:0 auto;border:0"></div>';
const certAnchor='<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:24px 0;">';
if(certificate&&!originalHtml.includes(certAnchor))return reply({error:"No se pudo insertar la imagen del certificado"},500);
const html=certificate?originalHtml.replace(certAnchor,certBlock+certAnchor):originalHtml;
if(b.action==="preview")return reply({count:emails.length,digest,html,...(certificate?{attachment:{filename:certificate.filename,recipient:certificate.display_name,email:emails[0],hash:certificate.hash}}:{})});
if(b.action!=="send"||b.confirm!==true||b.digest!==digest)return reply({error:"Confirma la vista previa actual"},409);
if(emails.length>50)return reply({error:"Máximo 50 por campaña en esta versión"},400);
let sent=0,failed=0;
for(const [i,email] of emails.entries()){
 const recipientIds=data.filter(x=>String(x.email).trim().toLowerCase()===email).map(x=>x.id);
 const {data:current,error:currentError}=await db.from("profiles").select("id,status,email").in("id",recipientIds).eq("role","student");
 if(currentError||!current?.length||current.some(x=>x.status==="archived")||!current.some(x=>String(x.email||"").trim().toLowerCase()===email)){failed++;continue;}
try{const r=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json","Idempotency-Key":"olfx-"+digest+"-"+i},body:JSON.stringify({from:"OLFX Communication <"+(Deno.env.get("OLFX_COMMUNICATION_FROM")||"notificaciones@olonsocietyacademy.com")+">",to:[email],subject,text:message+"\n\nOLON Society Academy\nhttps://portal.olonsocietyacademy.com",html,...(certificate?{attachments:[{filename:"Vista_"+certificate.filename,content:certificate.content,content_type:"image/png",content_id:"olfx-certificate"},{filename:certificate.filename,content:certificate.content,content_type:"image/png"}]}:{})})});if(r.ok)sent++;else {failed++; console.warn("OLFX Resend rejected request",r.status);}}catch{failed++;console.warn("OLFX Resend transport error");}
await new Promise(r=>setTimeout(r,600));
}
return reply({sent,failed,total:emails.length});
}catch{return reply({error:"Error interno"},500);}
});