const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM}=require('jsdom');
const tick=()=>new Promise(r=>setImmediate(r));
async function fixture(enabled){
 const dom=new JSDOM('<div id="signupForm"><div><input id="signupEmail" value="trader@example.test"></div><div><input id="signupEmailConfirm" value="trader@example.test"><button class="verifyBtn">Comprobar</button></div><input id="signupWebsite"><button id="signupSubmitBtn">Enviar</button></div>',{runScripts:'outside-only',url:'https://portal.example.test'});
 const w=dom.window,calls=[];w.AbortSignal=AbortSignal;w.HTMLElement.prototype.scrollIntoView=function(){};
 w.fetch=async(_,opts)=>{const b=JSON.parse(opts.body);calls.push(b);return {ok:true,json:async()=>b.action==='status'?{enabled}:b.action==='send'?{challenge_id:'challenge',expires_in:300,resend_after:60}:{proof:'proof'}};};
 w.eval('var SUPABASE_URL="https://db.example.test",SUPABASE_KEY="publishable-test";');w.eval(fs.readFileSync('email-verification.js','utf8'));await tick();
 return {w,calls,el:id=>w.document.getElementById(id),close:()=>w.close()};
}
test('disabled provider preserves current request flow',async()=>{
 const f=await fixture(false);try{assert.equal(f.el('olfxEmailVerification').hidden,true);assert.equal(await f.w.olfxEmailVerification.prepare(),true);assert.equal(f.w.olfxEmailVerification.getProof(),'');}finally{f.close();}
});
test('enabled PIN requires verification, locks resend and invalidates proof after email changes',async()=>{
 const f=await fixture(true);try{
  assert.equal(await f.w.olfxEmailVerification.prepare(),false);assert.equal(f.el('olfxEmailVerification').hidden,false);
  f.el('olfxSendPIN').click();await tick();assert.equal(f.el('olfxSendPIN').disabled,true);
  f.el('olfxEmailPIN').value='123456';f.el('olfxVerifyPIN').click();await tick();
  assert.equal(await f.w.olfxEmailVerification.prepare(),true);assert.equal(f.w.olfxEmailVerification.getProof(),'proof');
  f.el('signupEmail').value='other@example.test';f.el('signupEmail').dispatchEvent(new f.w.Event('input'));
  assert.equal(f.w.olfxEmailVerification.getProof(),'');assert.equal(await f.w.olfxEmailVerification.prepare(),false);
 }finally{f.close();}
});
