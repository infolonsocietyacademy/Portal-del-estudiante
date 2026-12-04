import {digest,rpc,sendEmail,template,recipientEligible} from '../_shared/email.mjs';
const b64=(bytes:Uint8Array)=>btoa(Array.from(bytes,n=>String.fromCharCode(n)).join(''));
const unb64=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function licenseKey(){
 const secret=Deno.env.get('OLON_LICENSE_ENCRYPTION_KEY')||Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
 return crypto.subtle.importKey('raw',new Uint8Array((await crypto.subtle.digest('SHA-256',new TextEncoder().encode('OLFX-VIP-LICENSE-REVEAL-V1:'+secret)))),'AES-GCM',false,['encrypt','decrypt']);
}
export async function processJob(job:any){
 if(!await rpc('olfx_email_recipient_current',{p_job:job.id,p_lease:job.lease_token})||!await recipientEligible(job))return {cancelled:true};
 let data:any={name:job.full_name,...job.payload};
 if(job.kind==='payment_license'){
  // Read the paid duration through a protected RPC; the browser cannot choose it.
  const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const random=Array.from(crypto.getRandomValues(new Uint8Array(20)),n=>alphabet[n%32]).join('').match(/.{5}/g)!.join('-');
  const details=await rpc('olfx_paid_license_details',{p_job:job.id,p_lease:job.lease_token});
  const code='OLFX-'+details.days+'D-'+random;
  const nonce=crypto.getRandomValues(new Uint8Array(12));
  const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv:nonce},await licenseKey(),new TextEncoder().encode(code));
  const license=await rpc('olfx_issue_paid_license',{p_job:job.id,p_lease:job.lease_token,p_hash:await digest(code),p_hint:code.slice(-5),p_ciphertext:b64(new Uint8Array(ciphertext)),p_nonce:b64(nonce),p_days:details.days});
  if(license.status==='revoked'||!license.code_ciphertext)throw Object.assign(new Error('Invalid license'),{permanent:true});
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(license.code_nonce)},await licenseKey(),unb64(license.code_ciphertext));
  data={...data,code:new TextDecoder().decode(plain),days:license.duration_days};
 }
 if(job.kind==='expiry'){
  const current=await rpc('olfx_email_reminder_current',{p_job:job.id,p_lease:job.lease_token});
  if(!current)return {cancelled:true};
 }
 return {providerId:await sendEmail(job.recipient,template(job.kind,data),job.id)};
}
Deno.serve(async(req:Request)=>{
 if(req.method!=='POST')return new Response('Method not allowed',{status:405});
 const secret=Deno.env.get('OLFX_EMAIL_WORKER_SECRET');
 if(!secret||req.headers.get('Authorization')!=='Bearer '+secret)return new Response('Unauthorized',{status:401});
 if(!Deno.env.get('RESEND_API_KEY'))return Response.json({error:'Provider not configured'},{status:503});
 try{
  await rpc('olfx_email_reminders');
  let processed=0;
  // One message per invocation stays below Resend's default request rate.
  const job=await rpc('olfx_email_claim');
  if(job){
   try{
    const result=await processJob(job);
    await rpc('olfx_email_finish',{p_id:job.id,p_lease:job.lease_token,p_provider_id:result.providerId||null,p_error:result.cancelled?'Superseded reminder':null,p_review:!!result.cancelled});
    processed=1;
   }catch(error){
    const e=error as any;
    await rpc('olfx_email_finish',{p_id:job.id,p_lease:job.lease_token,p_provider_id:null,p_error:e.providerCode||'Processing failed',p_review:!!e.permanent||!!e.status&&![429,500,502,503,504].includes(e.status)});
   }
  }
  return Response.json({ok:true,processed});
 }catch{return Response.json({error:'Processing unavailable'},{status:503});}
});
