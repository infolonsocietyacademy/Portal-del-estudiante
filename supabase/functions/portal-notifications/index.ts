/* Retired: no database, web-push, timers or outbound requests. */
Deno.serve((req: Request) => {
  const headers = {'Content-Type':'application/json','Cache-Control':'no-store'};
  return new Response(JSON.stringify({ok:false,retired:true}),{status:410,headers});
});
