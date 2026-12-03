import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createProbeDiagnostics} from '../supabase/functions/olfx-copy-control/connection-timing.mjs';
import {createAgentLookup} from '../supabase/functions/olfx-copy-control/agent-auth.mjs';

test('probe timings separate authorization from handler time and exclude private data',async()=>{
 let now=0;const logs=[];
 const diagnose=createProbeDiagnostics({clock:()=>now,log:value=>logs.push(value)});
 const lookup=createAgentLookup(async digest=>{now+=4;return {id:digest,password:'PRIVATE'};},null);
 const response=await diagnose(async timedLookup=>{
  now+=2;await timedLookup('SECRET');now+=3;return new Response('{}');
 },lookup);
 assert.equal(response.headers.get('Server-Timing'),'authorization;dur=4, handler;dur=9');
 assert.deepEqual(JSON.parse(logs[0].split(' ').slice(1).join(' ')),{authorization_ms:4,handler_ms:9,transport:'direct'});
 assert.doesNotMatch(logs[0],/SECRET|PRIVATE/);
});

test('diagnostics report fallback time, preserve revocation and throttle log volume',async()=>{
 let now=0,row={id:'paired'},directCalls=0;const logs=[];
 const diagnose=createProbeDiagnostics({clock:()=>now,log:value=>logs.push(value)});
 const lookup=createAgentLookup(async()=>{directCalls++;now+=20;throw Error('unreachable');},async()=>{now+=5;return row;},{clock:()=>now});
 const handle=async timedLookup=>new Response('{}',{status:await timedLookup('digest')?200:401});
 assert.equal((await diagnose(handle,lookup)).status,200);
 assert.match(logs[0],/"transport":"fallback"/);assert.match(logs[0],/"authorization_ms":25/);
 await diagnose(handle,lookup);assert.equal(logs.length,1);assert.equal(directCalls,1);
 row=null;
 const denied=await diagnose(handle,lookup);
 assert.equal(denied.status,401);assert.equal(denied.headers.get('Server-Timing'),null);assert.equal(logs.length,1);
 row={id:'paired'};now=30026;
 await diagnose(handle,lookup);assert.equal(logs.length,2);
});

test('diagnostics never convert a failed authorization lookup into success',async()=>{
 const diagnose=createProbeDiagnostics({clock:()=>0,log:()=>assert.fail('should not log a failed probe')});
 await assert.rejects(()=>diagnose(async lookup=>{await lookup('secret');return new Response('{}');},async()=>{throw Error('offline');}),/offline/);
});
