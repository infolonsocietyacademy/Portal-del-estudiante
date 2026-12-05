const {test}=require('node:test');
const assert=require('node:assert/strict');
const core=require('../charts/core.js');
test('pasted portal exports retain all prices including 0DTE, DEX and expected bounds',()=>{
 const data=core.parse('GC,yellow,dashed,-2,GEX Flip,3710.36;\nGC,red,dotted,-2,Call Res 0DTE,3720,3730;\nGC,aqua,dashed,-2,DEX D−,3700;\nGC,white,dashed,-2,EM Daily High,3740;','GC');
 assert.equal(data.levels.length,5);assert.equal(data.levels[1].label,'Call Resistance 0DTE');assert.equal(data.levels[4].price,3740);
 assert.throws(()=>core.parse('GC,yellow,dashed,-2,GEX Flip,3710;','XAUUSD'),/no coincide/);
});
test('plain paste parses levels, thousands, multiple prices and separates price ranges from scalar exposure',()=>{
 const data=core.parse('GEX Flip: 3,710.36\nHVL 0DTE: 3700\nCall Resistance: 3720, 3730\nExpected Move Daily\nHigh: 3740\nLow: 3680\nNet Gamma: -900000');
 assert.equal(data.levels.length,6);assert.equal(data.levels[0].price,3710.36);assert.equal(data.levels[1].label,'HVL 0DTE');
 assert.throws(()=>core.parse('GEX Flip: -10'),/Precio inválido/);
 assert.throws(()=>core.parse('Expected Move: 25'),/entre 1 y 250/);
});
test('no SMC, executable source, invalid numbers or fabricated heatmap accepted',()=>{
 for(const label of ['OB','FVG','IFVG','<script>alert(1)</script>'])assert.throws(()=>core.normalize([{label,price:1}]),/no reconocido/);
 assert.throws(()=>core.normalize([{label:'HVL',price:Infinity}]),/inválido/);
 assert.throws(()=>core.parse('{"levels":[{"label":"HVL","price":1}],"heatmap":[{"price":1}]}'),/Heatmap inválido/);
 const x=core.parse('{"symbol":"GC","levels":[{"label":"HVL","price":3710}],"heatmap":[{"price":3710,"net_gex":-20}]}','GC');assert.equal(x.heatmap[0].net_gex,-20);
});
test('history discards invalid OHLC, sorts and deduplicates',()=>{
 const good={time:100,open:10,high:12,low:9,close:11};const bad={...good,time:200,high:8};
 assert.deepEqual(core.bars([bad,good,good]),[good]);assert.equal(core.candle(bad),false);
});
