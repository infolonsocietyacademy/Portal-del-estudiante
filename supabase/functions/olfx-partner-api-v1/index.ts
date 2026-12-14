import {createClient} from "npm:@supabase/supabase-js@2.49.8";
const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});
const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
const digest=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,"0")).join("");
const numberPattern=/^\d{1,15}(?:\.\d{1,12})?$/;
const scaled=(s:string)=>{const [a,b=""]=s.split(".");return BigInt(a)*1000000000000n+BigInt(b.padEnd(12,"0"));};
const decimal=(n:bigint)=>String(n/1000000000000n)+"."+String(n%1000000000000n).padStart(12,"0");
Deno.serve(async req=>{
 try{
 if(req.method!=="POST")return reply({error:"method"},405);
 const token=req.headers.get("X-OLFX-Partner-Token")||"";
 if(!/^[0-9a-f]{64}$/.test(token))return reply({error:"unauthorized"},401);
 const hash=await digest(token);
 const {data:c,error:ce}=await db.from("olfx_partner_config").select("*").eq("id",1).eq("token_hash",hash).maybeSingle();
 if(ce||!c)return reply({error:"unauthorized"},401);
 if(Number(req.headers.get("content-length")||0)>8000000)return reply({error:"too_large"},413);
 const raw=await req.text();if(raw.length>8000000)return reply({error:"too_large"},413);
 const b=JSON.parse(raw),now=new Date().toISOString();
 if(b.action==="poll"){
 const {data:s,error:se}=await db.from("olfx_partner_snapshot").select("request_id,last_success").eq("id",1).single();
 if(se)return reply({error:"database"},500);
 const idle=!!(c.request_id&&s?.last_success&&s.request_id===c.request_id);
 return reply({enabled:c.enabled&&!idle,idle:c.enabled&&idle,from_date:c.from_date,to_date:c.to_date,source_timezone:c.source_timezone,request_id:c.request_id});
 }
 if(!c.enabled)return reply({error:"disabled"},409);
 if(b.action==="status"){
 const states=["waiting_login","checking","session_expired","blocked","rate_limited","schema_error","network_error","paused","ready"];
 if(!states.includes(b.state))return reply({error:"state"},400);
 const {error}=await db.from("olfx_partner_snapshot").update({agent_state:b.state,agent_at:now,error_code:b.state==="ready"||b.state==="checking"?null:b.state}).eq("id",1);
 return error?reply({error:"database"},500):reply({ok:true});
 }
 if(b.action!=="snapshot"||b.complete!==true||!c.from_date||!c.to_date||!c.source_timezone||b.from_date!==c.from_date||b.to_date!==c.to_date||b.source_timezone!==c.source_timezone||b.request_id!==c.request_id||!Array.isArray(b.rows)||b.rows.length>20000)return reply({error:"invalid_snapshot"},400);
 const rows=[],seen=new Set<string>(),accounts=new Set<string>();let total=0n,volume=0n;
 for(const r of b.rows){
 if(!r||!/^\d{1,40}$/.test(r.account_number)||!/^\d{1,40}$/.test(r.order_id)||!["MT4","MT5","AXI"].includes(r.platform)||typeof r.symbol!=="string"||!r.symbol.length||r.symbol.length>40||r.settlement_status!=="Paid"||r.currency!=="USD"||typeof r.amount!=="string"||typeof r.volume!=="string"||!numberPattern.test(r.amount)||!numberPattern.test(r.volume)||typeof r.closed_at!=="string"||!/^\d{4}-\d{2}-\d{2}T/.test(r.closed_at)||!Number.isFinite(Date.parse(r.closed_at)))return reply({error:"invalid_row"},400);
 const key=[r.platform,r.account_number,r.order_id].join(":");if(seen.has(key))return reply({error:"duplicate_row"},400);seen.add(key);accounts.add(r.platform+":"+r.account_number);total+=scaled(r.amount);volume+=scaled(r.volume);
 rows.push({account_number:r.account_number,order_id:r.order_id,platform:r.platform,symbol:r.symbol,volume:r.volume,closed_at:r.closed_at,settlement_status:"Paid",amount:r.amount,currency:"USD"});
 }
 const {error}=await db.from("olfx_partner_snapshot").update({agent_state:"ready",agent_at:now,last_success:now,request_id:c.request_id,report_from:c.from_date,report_to:c.to_date,report_timezone:c.source_timezone,rows,row_count:rows.length,total_usd:decimal(total),volume:decimal(volume),accounts:accounts.size,error_code:null}).eq("id",1);
 return error?reply({error:"database"},500):reply({ok:true,rows:rows.length});
 }catch{return reply({error:"invalid_request"},400);}
});