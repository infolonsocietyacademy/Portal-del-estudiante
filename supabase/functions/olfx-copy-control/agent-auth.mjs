// Read current authorization every time; only transport failure opens the fallback circuit.
export function createAgentLookup(direct, fallback, {clock=Date.now,onFallback=()=>{}}={}) {
 let retryAfter=0;
 return async digest=>{
  if(direct&&clock()>=retryAfter){
   try{return await direct(digest);}
   catch{
    retryAfter=clock()+60000;
    onFallback();
   }
  }
  return await fallback(digest);
 };
}
