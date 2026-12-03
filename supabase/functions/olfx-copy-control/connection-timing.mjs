// Request-local timings: never retain credentials, authorization results or account data.
export function createProbeDiagnostics({clock=()=>performance.now(),log=message=>console.info(message),interval=30000}={}) {
 let nextLog=0;
 return async (handle,lookup)=>{
  const start=clock();
  let authMs=0,transport='unknown';
  const response=await handle(async digest=>{
   const authStart=clock();
   try{return await lookup(digest,value=>{if(value==='direct'||value==='fallback')transport=value;});}
   finally{authMs=clock()-authStart;}
  });
  if(response.status!==200)return response;
  const totalMs=clock()-start;
  const rounded=value=>Math.max(0,Math.round(value*10)/10);
  response.headers.set('Server-Timing',`authorization;dur=${rounded(authMs)}, handler;dur=${rounded(totalMs)}`);
  if(clock()>=nextLog){
   nextLog=clock()+interval;
   log('OLFX_CONNECTION_TIMING '+JSON.stringify({authorization_ms:rounded(authMs),handler_ms:rounded(totalMs),transport}));
  }
  return response;
 };
}
