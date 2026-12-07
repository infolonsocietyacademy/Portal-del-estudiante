import "jsr:@supabase/functions-js/edge-runtime.d.ts";
const url=Deno.env.get("SUPABASE_URL")||"",secret=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"",anon=Deno.env.get("SUPABASE_ANON_KEY")||"";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Cache-Control":"no-store"};
const send=(data:unknown,status=200)=>Response.json(data,{status,headers:cors});
const id=(v:unknown)=>typeof v==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
async function db(path:string,method="GET",body?:unknown){
 const resp=await fetch(url+"/rest/v1/"+path,{method,headers:{apikey:secret,Authorization:"Bearer "+secret,"Content-Type":"application/json",Prefer:"return=representation"},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const data=await resp.json().catch(()=>null);
 if(!resp.ok)throw Object.assign(Error("Database operation failed"),{code:data?.code,status:resp.status});
 return data;
}
const rpc=(name:string,body:unknown={})=>db("rpc/"+name,"POST",body);
const nameOk=(n:unknown)=>typeof n==="string"&&n.trim().length>=3&&n.trim().length<=80;
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return send({error:"Método no permitido."},405);
 try{
  const token=(req.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"").trim();
  if(!token)return send({error:"Sesión requerida."},401);
  const res=await fetch(url+"/auth/v1/user",{headers:{apikey:anon,Authorization:"Bearer "+token}});
  if(!res.ok)return send({error:"Sesión inválida."},401);
  const user=await res.json();
  if(!id(user.id))return send({error:"Sesión inválida."},401);
  const profile=(await db("profiles?id=eq."+user.id+"&select=id,role,status"))[0];
  if(!profile||profile.status!=="active")return send({error:"Acceso no autorizado."},403);
  const admin=profile.role==="admin";
  if(!admin&&profile.role!=="student")return send({error:"Acceso no autorizado."},403);
  if(!admin){
   const terms=await db("olon_license_terms?student_id=eq."+user.id+"&select=expires_at");
   if(!terms.some((t:any)=>Date.parse(t.expires_at)>Date.now()))return send({groups:[],can_join:false,license_required:true,last_sync:null});
  }
  const raw=await req.text();
  if(raw.length>215000)return send({error:"Solicitud demasiado grande."},413);
  let body:any;try{body=JSON.parse(raw)}catch{return send({error:"Solicitud incorrecta."},400)}
  const action=body?.action;
  if(action==="join"){
   if(admin||typeof body.code!=="string"||!/^[a-z0-9]{1,60}@olfx$/i.test(body.code.trim()))return send({error:"Código de invitación inválido."},400);
   const result=await rpc("olfx_leadership_join",{p_student:user.id,p_code:body.code.trim().toLowerCase()});
   if(result?.error)return send(result,409);
   return send(result);
  }
  if(action==="create"||action==="assign"){
   if(!admin)return send({error:"Solo administración."},403);
   const parent=body.parent_id||null;
   if(parent&&!id(parent))return send({error:"Grupo superior inválido."},400);
   if(action==="create"&&(!id(body.leader_id)||!nameOk(body.name)))return send({error:"Selecciona líder y nombre válido."},400);
   if(action==="assign"&&!id(body.group_id))return send({error:"Grupo inválido."},400);
   await rpc("olfx_leadership_save_group",{p_actor:user.id,p_leader:action==="create"?body.leader_id:null,p_name:action==="create"?body.name.trim():null,p_parent:parent,p_group:action==="assign"?body.group_id:null});
   return send({ok:true});
  }
  if(action==="get_launch_calendar"){
   if(!admin)return send({error:"Solo administración."},403);
   const calendar=(await db("olfx_leadership_launch_calendar?id=eq.1&select=from_date,to_date"))[0];
   if(!calendar)return send({error:"Calendario no configurado."},404);
   return send({launch_calendar:{from:calendar.from_date,to:calendar.to_date}});
  }
  if(action==="launch_calendar"){
   if(!admin)return send({error:"Solo administración."},403);
   if(typeof body.from!=="string"||typeof body.to!=="string"||!/^2026-\d{2}-\d{2}$/.test(body.from)||!/^2026-\d{2}-\d{2}$/.test(body.to)||body.from>body.to)return send({error:"Selecciona fechas válidas de 2026."},400);
   await rpc("olfx_leadership_set_launch_calendar",{p_actor:user.id,p_from:body.from,p_to:body.to});
   return send({ok:true});
  }
  if(action==="calendar"||action==="link_customer"){
   if(!admin)return send({error:"Solo administración."},403);
   if(action==="calendar"){
    if(!id(body.group_id)||!Array.isArray(body.periods)||body.periods.length!==3||body.periods.some((x:any)=>!x||!/^\d{4}-\d{2}-\d{2}$/.test(x.from)||!/^\d{4}-\d{2}-\d{2}$/.test(x.to)))return send({error:"Selecciona las tres fechas desde/hasta."},400);
    for(let i=0;i<3;i++){const x=body.periods[i];if(x.from>x.to||(i>0&&x.from<=body.periods[i-1].to))return send({error:"Los períodos no pueden superponerse."},400);}
    await rpc("olfx_leadership_set_calendar",{p_actor:user.id,p_group:body.group_id,p_periods:body.periods});
   }else{
    if(typeof body.platform!=="string"||body.platform.length>30||typeof body.customer_id!=="string"||body.customer_id.length>100||(body.student_id!==null&&!id(body.student_id)))return send({error:"Cliente o estudiante inválido."},400);
    await rpc("olfx_leadership_link_customer",{p_actor:user.id,p_platform:body.platform,p_customer:body.customer_id,p_student:body.student_id});
   }
   return send({ok:true});
  }
  if(action==="customize"){
   if(admin||!id(body.group_id))return send({error:"Solo el líder del grupo."},403);
   const own=await db("olfx_leadership_groups?id=eq."+body.group_id+"&leader_id=eq."+user.id+"&select=id");
   if(!own.length)return send({error:"No autorizado."},403);
   const patch:Record<string,unknown>={};
   if("name" in body){if(!nameOk(body.name))return send({error:"Nombre inválido."},400);patch.name=body.name.trim();}
   if("cover" in body){if(body.cover!==null&&(typeof body.cover!=="string"||body.cover.length>200000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(body.cover)))return send({error:"Portada inválida."},400);patch.cover_data=body.cover;}
   if(!Object.keys(patch).length)return send({error:"No hay cambios."},400);
   await db("olfx_leadership_groups?id=eq."+body.group_id+"&leader_id=eq."+user.id,"PATCH",patch);
   return send({ok:true});
  }
  if(action!=="list")return send({error:"Acción desconocida."},400);
  const meta:any[]=[];for(let offset=0;;offset+=200){const rows=await db("olfx_leadership_groups?select=id,leader_id,parent_group_id&order=id.asc&limit=200&offset="+offset);meta.push(...rows);if(rows.length<200)break;}
  const roots=meta.filter(g=>g.leader_id===user.id).map(g=>g.id);
  const membership=admin?null:await rpc("olfx_leadership_my_membership",{p_student:user.id});
  if(!admin&&!roots.length)return send({groups:[],membership,can_join:!membership,last_sync:null});
  const allowed=new Set(roots);
  if(!admin){let changed=true;while(changed){changed=false;for(const g of meta)if(g.parent_group_id&&allowed.has(g.parent_group_id)&&!allowed.has(g.id)){allowed.add(g.id);changed=true;}}}
  const snapshot=await rpc("olfx_leadership_snapshot");
  const map=new Map(meta.map(g=>[g.id,g]));
  const groups=[];
  for(const g of snapshot.groups||[]){
   if(!admin&&!allowed.has(g.id))continue;
   const m=map.get(g.id);if(!m)continue;
   const own=roots.includes(g.id);
   const members=await rpc("olfx_leadership_member_progress",{p_group:g.id});
   const cover=(!admin&&own)?(await db("olfx_leadership_groups?id=eq."+g.id+"&select=cover_data"))[0]?.cover_data:null;
   groups.push({id:g.id,...(admin?{leader_id:m.leader_id}:{}),name:g.name,leader:g.full_name,own,parent_id:admin||allowed.has(m.parent_group_id)?m.parent_group_id:null,code:admin||own?g.code:null,cover,starts_at:g.starts_at,launch:{percent:g.launch_volume,start:g.launch_start,end:g.launch_end},leader_active:g.leader_active,direct_active:g.direct_active,network_active:g.network_active,rising_leaders:g.rising_leaders,elite_leaders:g.elite_leaders,stage:g.master_ready?"MASTER":g.elite_ready?"ELITE":g.rising_ready?"RISING":"EN FORMACIÓN",periods:[{rank:"RISING",percent:g.rising_volume,target:500,start:g.rising_start,end:g.rising_end,eligible:g.rising_ready},{rank:"ELITE",percent:g.elite_volume,target:1000,start:g.elite_start,end:g.elite_end,eligible:g.elite_ready},{rank:"MASTER",percent:g.master_volume,target:2000,start:g.master_start,end:g.master_end,eligible:g.master_ready}],members});
  }
  return send({groups,launch_calendar:snapshot.launch_calendar,membership,can_join:!admin&&!membership,students:admin?snapshot.students:undefined,customers:admin?await rpc("olfx_leadership_rebate_customers"):undefined,last_sync:snapshot.last_sync,as_of:snapshot.as_of});
 }catch(e){console.error("leadership",String((e as any)?.code||"error"));return send({error:"No se pudo completar. Comprueba nombre único, líder disponible, fechas sin solapamiento y jerarquía sin ciclos."},409);}
});
