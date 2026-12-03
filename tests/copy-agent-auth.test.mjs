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
