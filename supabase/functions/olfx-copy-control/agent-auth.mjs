// Race only fresh authorization reads. Never replay writes or cache an authorization.
export function createAgentLookup(direct, fallback, {
 clock=Date.now,onFallback=()=>{},hedgeAfterMs=25,schedule=setTimeout,cancel=clearTimeout
}={}) {
 let retryAfter=0;
 return async (digest,report=()=>{})=>{
  if(!direct||clock()<retryAfter){
   const result=await fallback(digest);report('fallback');return result;
  }
  let fallbackAttempt,timer;
  const readFallback=()=>fallbackAttempt??=(Promise.resolve().then(()=>fallback(digest))
   .then(value=>({value,transport:'fallback'})));
  const directAttempt=Promise.resolve().then(()=>direct(digest))
   .then(value=>({value,transport:'direct'}),()=>{
    // Actual transport errors retain the existing cooldown. A slow read alone does not.
    retryAfter=clock()+60000;onFallback();
    return readFallback();
   });
  const alternative=new Promise((resolve,reject)=>{
   timer=schedule(()=>readFallback().then(resolve,reject),hedgeAfterMs);
  });
  try{
   // Null is a completed denial, not an error: a revoked pairing is never bypassed.
   const result=await Promise.any([directAttempt,alternative]);
   report(result.transport);return result.value;
  }catch(error){
   // Both transports failed. Preserve a concrete error and fail closed.
   throw error instanceof AggregateError?error.errors.at(-1):error;
  }finally{
   cancel(timer);
  }
 };
}
