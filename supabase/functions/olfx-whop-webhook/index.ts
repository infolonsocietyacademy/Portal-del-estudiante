import "jsr:@supabase/functions-js/edge-runtime.d.ts";
const encoder=new TextEncoder();
const response=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
const val=(x:unknown)=>typeof x==="string"&&x.length>0&&x.length<=200?x:null;
const objId=(x:any)=>val(typeof x==="string"?x:x?.id);
const allowed=new Set(["payment.succeeded","payment.failed","membership.activated","membership.updated","membership.deactivated","refund.created","refund.updated","dispute.created","dispute.updated"]);
Deno.serve(async req=>{
 if(req.method!=="POST")return response({error:"method_not_allowed"},405);
 try{
  const secret=Deno.env.get("WHOP_WEBHOOK_SECRET");
  if(!secret||!secret.startsWith("ws_"))return response({error:"webhook_not_configured"},503);
  const id=req.headers.get("webhook-id")||"", ts=req.headers.get("webhook-timestamp")||"", sig=req.headers.get("webhook-signature")||"";
  if(!/^[A-Za-z0-9_-]{1,200}$/.test(id)||!/^\d{1,12}$/.test(ts)||!sig||sig.length>4096||Math.abs(Date.now()/1000-Number(ts))>300)return response({error:"invalid_signature"},401);
  if(Number(req.headers.get("content-length")||0)>512000)return response({error:"payload_too_large"},413);
  const raw=await req.text();if(encoder.encode(raw).length>512000)return response({error:"payload_too_large"},413);
  const key=await crypto.subtle.importKey("raw",encoder.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
  const message=encoder.encode(id+"."+ts+"."+raw);
  let valid=false;
  for(const part of sig.split(/\s+/).slice(0,20)){
   if(!part.startsWith("v1,"))continue;
   try{const bytes=Uint8Array.from(atob(part.slice(3)),c=>c.charCodeAt(0));if(bytes.length===32&&await crypto.subtle.verify("HMAC",key,bytes,message)){valid=true;break;}}catch{/* malformed signature */}
  }
  if(!valid)return response({error:"invalid_signature"},401);
  let e:any;try{e=JSON.parse(raw)}catch{return response({error:"invalid_payload"},400)}
  if(e?.id!==id||typeof e?.type!=="string"||!e?.data||typeof e.data!=="object")return response({error:"invalid_event"},400);
  if(!allowed.has(e.type))return response({received:true,ignored:true});
  const d=e.data, account=val(e.account_id)||val(e.company_id)||val(d.account_id)||val(d.company_id);
  const expected=Deno.env.get("WHOP_COMPANY_ID");
  if(expected&&account!==expected)return response({error:"unexpected_account"},403);
  const date=typeof e.timestamp==="string"&&Number.isFinite(Date.parse(e.timestamp))?new Date(e.timestamp).toISOString():null;
  const row={delivery_id:id,event_type:e.type,account_id:account,object_id:val(d.id),whop_user_id:val(d.user_id)||objId(d.user)||val(d.member?.user_id)||objId(d.member?.user),membership_id:e.type.startsWith("membership.")?val(d.id):val(d.membership_id)||objId(d.membership),product_id:val(d.product_id)||objId(d.product),plan_id:val(d.plan_id)||objId(d.plan),event_status:val(d.status),event_at:date};
  const url=Deno.env.get("SUPABASE_URL"), role=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!url||!role)return response({error:"storage_unavailable"},503);
  const res=await fetch(url+"/rest/v1/olfx_whop_events?on_conflict=delivery_id",{method:"POST",headers:{apikey:role,Authorization:"Bearer "+role,"Content-Type":"application/json",Prefer:"resolution=ignore-duplicates,return=minimal"},body:JSON.stringify(row),signal:AbortSignal.timeout(3500)});
  if(!res.ok)return response({error:"storage_unavailable"},503);
  return response({received:true,mode:"observe_only"});
 }catch{return response({error:"temporary_error"},503)}
});