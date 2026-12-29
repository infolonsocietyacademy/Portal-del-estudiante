const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('olfx-command-center.js','utf8');
const helpers=source.slice(source.indexOf('const mt5Search='),source.indexOf('function accounts(){',source.indexOf('const mt5Search=')));
const metric=source.slice(source.indexOf('const num='),source.indexOf('let snapshot=',source.indexOf('const num=')));
const accountState=source.split('\n').find(x=>x.startsWith('const accountState='));
const api=vm.runInNewContext(metric+'\n'+accountState+'\n'+helpers+'\n({mt5StudentGroups,mt5GroupMetric,mt5GroupState})');
const a={id:'1',student_id:'student-a',name:'Derek Miranda',login:'••••2307',broker:'Axi-US52-Live',status:'active',last_sync_at:'2026-12-29T21:30:00Z',balance:296.40,equity:293.55,currency:'USD',lots_total:2};
const b={...a,id:'2',login:'••••0366',broker:'Axi-US54-Live',balance:245.54,equity:241.59,lots_total:1};
const c={...a,id:'3',student_id:'student-b',balance:10};
test('same student groups both accounts, same names with different IDs stay separate',()=>{
 const g=api.mt5StudentGroups([a,c,b]);
 assert.equal(g.groups.length,2);assert.equal(g.groups[0].rows.length,2);
 assert.match(api.mt5GroupMetric(g.groups[0].rows,'balance',true),/541[.,]94 USD/);
 assert.equal(api.mt5GroupMetric(g.groups[0].rows,'lots_total'),'3');
});
test('search by masked number retains entire owner group and consolidated balance',()=>{
 const g=api.mt5StudentGroups([a,c,b],'0366','all');
 assert.equal(g.visible.length,1);assert.equal(g.visible[0].rows.length,2);
});
test('missing balances are flagged and mixed currencies are not added',()=>{
 assert.match(api.mt5GroupMetric([a,{...b,balance:null}],'balance',true),/parcial 1\/2/);
 assert.match(api.mt5GroupMetric([a,{...b,currency:'EUR'}],'balance',true),/USD · .*EUR/);
 assert.equal(api.mt5GroupMetric([{balance:null}],'balance',true),'—');
});
test('duplicate vault counted once and error state cannot hide behind healthy account',()=>{
 const g=api.mt5StudentGroups([{...a,vault_id:'v'}, {...b,vault_id:'v'},c]);
 assert.equal(g.groups[0].rows.length,1);
 assert.equal(api.mt5GroupState([a,{...b,has_error:true}]),'error');
 assert.equal(api.mt5GroupState([a,{...b,status:'waiting'}]),'warn');
 assert.equal(api.mt5GroupState([a,b]),'ok');
});
