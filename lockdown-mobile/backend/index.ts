// OLFX Lockdown enrollment API. All device operations require possession of a random credential.
const url=Deno.env.get("SUPABASE_URL")!;
const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const origins=new Set(["https://portal.olonsocietyacademy.com","https://infolonsocietyacademy.github.io"]);
const fields="id,platform,claimed_at,last_seen_at,permission_granted,active_until,revoked_at,created_at,pair_expires_at";
const validSecret=(x:unknown):x is string=>typeof x==="string"&&/^[0-9a-f]{64}$/.test(x);
const validId=(x:unknown):x is string=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const hex=(a:Uint8Array)=>Array.from(a,x=>x.toString(16).padStart(2,"0")).join("");
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const hash=async(s:string)=>hex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))));
const iso=()=>new Date().toISOString();
async function db(method:string,params:Record<string,string>,body?:unknown){
 const res=await fetch(url+"/rest/v1/olfx_lockdown_devices?"+new URLSearchParams(params),{method,headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json",Prefer:"return=representation"},body:body===undefined?undefined:JSON.stringify(body)});
 if(!res.ok)throw Error("database");
 return await res.json();
}
Deno.serve(async(req)=>{
 const origin=req.headers.get("origin");
 const headers:Record<string,string>={"Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS"};
 if(origin&&origins.has(origin))headers["Access-Control-Allow-Origin"]=origin;
 const out=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers});
 if(origin&&!origins.has(origin))return out(403,{error:"origin"});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return out(405,{error:"method"});
 try{
  const raw=await req.text();if(raw.length>4096)return out(413,{error:"payload"});
  const b=JSON.parse(raw);
  if(b.action==="claim"){
   if(!validSecret(b.code)||!["ios","android"].includes(b.platform))return out(400,{error:"invalid"});
   const token=random(),now=iso();
   const rows=await db("PATCH",{pair_hash:"eq."+await hash(b.code),pair_expires_at:"gt."+now,claimed_at:"is.null",revoked_at:"is.null",select:"id"},{pair_hash:null,device_hash:await hash(token),claimed_at:now,platform:b.platform,last_seen_at:now});
   if(rows.length!==1)return out(401,{error:"invalid_or_expired"});
   return out(200,{device_id:rows[0].id,device_token:token});
  }
  if(b.action==="report"){
   if(!validSecret(b.device_token)||typeof b.permission_granted!=="boolean")return out(400,{error:"invalid"});
   const deadline=typeof b.active_until==="number"&&Number.isFinite(b.active_until)&&b.active_until>Date.now()&&b.active_until<=Date.now()+8*3600000+60000?new Date(b.active_until).toISOString():null;
   const rows=await db("PATCH",{device_hash:"eq."+await hash(b.device_token),revoked_at:"is.null",claimed_at:"not.is.null",select:"id"},{last_seen_at:iso(),permission_granted:b.permission_granted,active_until:b.permission_granted?deadline:null});
   return rows.length===1?out(200,{ok:true}):out(401,{error:"revoked_or_invalid"});
  }
  if(!["create","list","revoke"].includes(b.action))return out(400,{error:"invalid_action"});
  const bearer=req.headers.get("authorization")||"";
  if(!bearer.startsWith("Bearer "))return out(401,{error:"auth"});
  const response=await fetch(url+"/auth/v1/user",{headers:{apikey:key,Authorization:bearer}});
  if(!response.ok)return out(401,{error:"auth"});
  const user=await response.json();if(!validId(user.id))return out(401,{error:"auth"});
  const owner="eq."+user.id;
  if(b.action==="list"){
   const devices=await db("GET",{owner_id:owner,revoked_at:"is.null",or:"(claimed_at.not.is.null,pair_expires_at.gt."+iso()+")",select:fields,order:"created_at.desc",limit:"50"});
   return out(200,{devices});
  }
  if(b.action==="revoke"){
   if(!validId(b.id))return out(400,{error:"invalid"});
   const rows=await db("PATCH",{owner_id:owner,id:"eq."+b.id,revoked_at:"is.null",select:"id"},{revoked_at:iso(),pair_hash:null,device_hash:null});
   return rows.length===1?out(200,{ok:true}):out(404,{error:"not_found"});
  }
  const recent=await db("GET",{owner_id:owner,created_at:"gt."+new Date(Date.now()-3600000).toISOString(),select:"id",limit:"6"});
  if(recent.length>=6)return out(429,{error:"rate_limit"});
  const code=random(),expires=new Date(Date.now()+5*60000).toISOString();
  const rows=await db("POST",{select:"id"},{owner_id:user.id,pair_hash:await hash(code),pair_expires_at:expires});
  return out(200,{id:rows[0].id,code,expires_at:expires});
 }catch{return out(500,{error:"operation_failed"});}
});