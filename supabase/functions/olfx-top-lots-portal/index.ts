const OR="https://xanhhfashgkyrvphprts.supabase.co";
const VA="https://ucmfiqvppsemplfarqme.supabase.co";
const OR_KEY="sb_publishable_JQ9TWOn3GvY2nTth0JLHIQ_AtTgwz8B";
const VA_KEY="sb_publishable_gZC8qPFG7IT99xU_kGRGlw_oO2410vE";
const cors={"Access-Control-Allow-Origin":"https://portal.olonsocietyacademy.com","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Cache-Control":"no-store","Vary":"Origin"};
const reply=(payload,status=200)=>new Response(JSON.stringify(payload),{status,headers:{...cors,"Content-Type":"application/json"}});
const rpc=(url,key,authorization,name,body)=>fetch(url+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:key,Authorization:authorization,"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(4500)});
const uuid=v=>typeof v==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const denied=()=>reply({error:"Sesión o autorización del portal no disponible"},403);
async function handle(req){
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return reply({error:"Método no permitido"},405);
 const auth=req.headers.get("authorization")||"";
 const token=auth.match(/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i)?.[1];
 if(!token||token.length>12000)return denied();
 try{
  // The decoded issuer only selects a fixed verification endpoint; it never authenticates the caller.
  let issuer;try{const s=token.split(".")[1];issuer=JSON.parse(atob(s.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(s.length/4)*4,"="))).iss;}catch{return denied();}
  let result;
  if(issuer===VA+"/auth/v1"){
   result=await rpc(VA,VA_KEY,auth,"olfx_top_lots_bundle",{});
  }else if(issuer===OR+"/auth/v1"){
   const checked=await rpc(OR,OR_KEY,auth,"olfx_verify_top_lots_portal_session",{});
   if(!checked.ok)return [401,403].includes(checked.status)?denied():reply({error:"Servicio no disponible"},503);
   const member=await checked.json();
   if(!uuid(member?.id)||typeof member.email!=="string"||!member.email||!["student","admin"].includes(member.role))return denied();
   const secret=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
   if(!secret)return reply({error:"Servicio no disponible"},503);
   // Only after Oregon confirmed the live session, Virginia checks the matching active identity.
   // No token is minted and no access to other Virginia endpoints is granted.
   result=await rpc(VA,secret,"Bearer "+secret,"olfx_top_lots_verified_portal",{p_viewer:member.id,p_email:member.email,p_role:member.role});
  }else{return denied();}
  if(!result.ok)return [401,403].includes(result.status)?denied():reply({error:"Virginia no disponible"},503);
  const payload=await result.json();
  if(payload?.region!=="Virginia"||typeof payload.admin!=="boolean"||!payload.periods)return reply({error:"Virginia no disponible"},503);
  return reply(payload);
 }catch{return reply({error:"Servicio no disponible"},503);}
}
Deno.serve(handle);
