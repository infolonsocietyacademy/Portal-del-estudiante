import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAgentLookup} from '../supabase/functions/olfx-copy-control/agent-auth.mjs';
test('direct lookups recheck current data and never cache a revoked authorization',async()=>{
 let row={id:'agent',principal:{role:'admin',status:'active'}},calls=0,fallbacks=0;
 const lookup=createAgentLookup(async digest=>{assert.equal(digest,'digest');calls++;return row;},async()=>{fallbacks++;});
 assert.equal((await lookup('digest')).id,'agent');row=null;
 assert.equal(await lookup('digest'),null);assert.equal(calls,2);assert.equal(fallbacks,0);
});
test('transport failures use authenticated fallback, back off, and recover after the cooldown',async()=>{
 let now=0,calls=0,fallbacks=0;
 const lookup=createAgentLookup(async()=>{calls++;if(calls===1)throw Error('connection unavailable');return {id:'direct'};},async()=>{fallbacks++;return {id:'fallback'};},{clock:()=>now});
 assert.equal((await lookup('hash')).id,'fallback');now=1000;
 assert.equal((await lookup('hash')).id,'fallback');assert.equal(calls,1);
 now=60000;assert.equal((await lookup('hash')).id,'direct');assert.equal(calls,2);assert.equal(fallbacks,2);
});
test('a rejected fallback propagates instead of authorizing a failed request',async()=>{
 const lookup=createAgentLookup(async()=>{throw Error('offline');},async()=>{throw Error('denied');});
 await assert.rejects(()=>lookup('hash'),/denied/);
});

function deferred(){
 let resolve,reject;
 const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
 return {promise,resolve,reject};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function timers(){
 const pending=new Map();let sequence=0;
 return {pending,schedule(fn,ms){assert.equal(ms,25);pending.set(++sequence,fn);return sequence;},cancel(id){pending.delete(id);},fire(){const callbacks=[...pending.values()];pending.clear();for(const fn of callbacks)fn();}};
}

test('warm direct authorization uses no extra database read and cancels its hedge timer',async()=>{
 const time=timers();let extra=0;
 const lookup=createAgentLookup(async()=>({id:'paired'}),async()=>{extra++;return null;},time);
 assert.equal((await lookup('hash')).id,'paired');assert.equal(extra,0);assert.equal(time.pending.size,0);
});

test('a slow connection can use one faster fresh read, then reuse the warmed direct connection',async()=>{
 const cold=deferred(),time=timers(),routes=[];let directCalls=0,fallbackCalls=0;
 const lookup=createAgentLookup(()=>++directCalls===1?cold.promise:Promise.resolve({id:'warm'}),async()=>{fallbackCalls++;return {id:'alternative'};},time);
 const first=lookup('hash',route=>routes.push(route));
 await tick();assert.equal(fallbackCalls,0);
 time.fire();assert.equal((await first).id,'alternative');assert.equal(fallbackCalls,1);
 cold.resolve({id:'cold'});await tick();
 assert.equal((await lookup('hash',route=>routes.push(route))).id,'warm');
 assert.deepEqual(routes,['fallback','direct']);assert.equal(fallbackCalls,1);assert.equal(time.pending.size,0);
});

test('a direct read can still win after a slow alternate read starts',async()=>{
 const primary=deferred(),alternate=deferred(),time=timers();let calls=0;
 const lookup=createAgentLookup(()=>primary.promise,()=>{calls++;return alternate.promise;},time);
 const result=lookup('hash');await tick();time.fire();await tick();
 primary.resolve({id:'current'});assert.equal((await result).id,'current');assert.equal(calls,1);
 // A late transport error is handled even after the direct result was returned.
 alternate.reject(Error('late network error'));await tick();assert.equal(time.pending.size,0);
});

test('revocation returned by the alternative rejects access even while the direct read is pending',async()=>{
 const primary=deferred(),time=timers();
 const lookup=createAgentLookup(()=>primary.promise,async()=>null,time);
 const result=lookup('revoked');await tick();time.fire();
 assert.equal(await result,null);primary.resolve({id:'older snapshot'});await tick();
});

test('revocation from the direct read never triggers a fallback that could bypass the denial',async()=>{
 const time=timers();let calls=0;
 const lookup=createAgentLookup(async()=>null,async()=>{calls++;return {id:'paired'};},time);
 assert.equal(await lookup('revoked'),null);assert.equal(calls,0);assert.equal(time.pending.size,0);
});

test('an alternate transport error does not mask a successful direct read',async()=>{
 const primary=deferred(),time=timers();
 const lookup=createAgentLookup(()=>primary.promise,async()=>{throw Error('REST unavailable');},time);
 const result=lookup('hash');await tick();time.fire();await tick();
 primary.resolve({id:'paired'});assert.equal((await result).id,'paired');
});

test('direct failure after the alternate started does not duplicate the alternate read',async()=>{
 const primary=deferred(),alternate=deferred(),time=timers();let calls=0,failures=0;
 const lookup=createAgentLookup(()=>primary.promise,()=>{calls++;return alternate.promise;},{...time,onFallback:()=>{failures++;}});
 const result=lookup('hash');await tick();time.fire();await tick();
 primary.reject(Error('connection failed'));await tick();
 alternate.resolve(null);assert.equal(await result,null);assert.equal(calls,1);assert.equal(failures,1);
});
