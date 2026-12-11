import { createClient } from "npm:@supabase/supabase-js@2.57.0";
import { ed25519 } from "npm:@noble/curves@1.9.7/ed25519";
const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});
const enc=new TextEncoder();
const hex=(b:Uint8Array)=>Array.from(b,x=>x.toString(16).padStart(2,"0")).join("");
const res=(x:unknown,status=200)=>new Response(JSON.stringify(x),{status,headers:{"content-type":"application/json","cache-control":"no-store"}});
Deno.serve(async req=>{
 if(req.method!=="POST")return res({error:"method"},405);
 try{
 if(Number(req.headers.get("content-length")||0)>4096)return res({error:"size"},413);
 const body=await req.json(),keyOnly=body.action==="public-key";
 if(!keyOnly){
  if(body.action!=="check"||!Number.isSafeInteger(body.sequence)||body.sequence<0)return res({error:"request"},400);
  const token=req.headers.get("x-olfx-agent-token")||"";
  if(token.length<40||token.length>200)return res({error:"unauthorized"},401);
  const hash=hex(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(token))));
  const {data,error}=await db.from("olon_own_agents").select("id").eq("token_hash",hash).eq("status","paired").maybeSingle();
  if(error)return res({error:"unavailable"},503);
  if(!data)return res({error:"unauthorized"},401);
 }
 const {data,error}=await db.rpc("olfx_connect_release_envelope",{p_sequence:keyOnly?0:body.sequence,p_key_only:keyOnly});
 if(error||!data||!/^[a-f0-9]{64}$/.test(data.seed))return res({error:"unavailable"},503);
 const seed=Uint8Array.from(data.seed.match(/../g).map((x:string)=>parseInt(x,16)));
 const publicKey=hex(ed25519.getPublicKey(seed));
 if(keyOnly){
  const msg="OLFX-RELEASE-CHANNEL-V1";
  return res({public_key:publicKey,message:msg,signature:hex(ed25519.sign(enc.encode(msg),seed))});
 }
 const release=data.release;
 if(!release)return res({available:false});
 const manifest=JSON.stringify({channel:"olfx-axi-reader-v1",sequence:release.sequence,version:release.version,payload:release.payload});
 return res({available:true,manifest,signature:hex(ed25519.sign(enc.encode(manifest),seed))});
 }catch{return res({error:"unavailable"},503)}
});