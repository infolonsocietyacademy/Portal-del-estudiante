// Read current authorization every time; only transport failure opens the fallback circuit.
export function createAgentLookup(direct, fallback, {clock=Date.now,onFallback=()=>{}}={}) {
 let retryAfter=0;
 return async (digest,report=()=>{})=>{
  if(direct&&clock()>=retryAfter){
   try{const result=await direct(digest);report('direct');return result;}
   catch{
    retryAfter=clock()+60000;
    onFallback();
   }
  }
  const result=await fallback(digest);report('fallback');return result;
 };
}
