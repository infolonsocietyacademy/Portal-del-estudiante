/* OLFX Charts: data-only parsing. Never executes pasted source. */
(function(root){
'use strict';
const assets=['XAUUSD','GC','MGC','NAS100','NQ','MNQ','US30','XAGUSD','EURUSD','USDJPY','BTCUSD'];
const definitions=[
 ['GEX Flip 0DTE',/^GEX Flip\s*0DTE$/i,'#f59e0b'],
 ['GEX Flip',/^GEX Flip(?: Point)?$/i,'#b77900'],
 ['Call Resistance',/^(?:Call Resistance|Call Wall)(?:\s*(?:0DTE|\d+))?$/i,'#df4565'],
 ['Put Support',/^(?:Put Support|Put Wall)(?:\s*(?:0DTE|\d+))?$/i,'#059669'],
 ['Net GEX',/^(?:(?:Resistance|Support)\s*\(Net GEX\)|Net GEX(?:\s+(?:Resistance|Support))?)$/i,'#6681ed'],
 ['HVL 0DTE',/^HVL\s*0DTE$/i,'#f59e0b'],['HVL',/^HVL$/i,'#9867d9'],
 ['HVN',/^HVN(?:\s*\d+)?$/i,'#008cba'],['LVN',/^LVN(?:\s*\d+)?$/i,'#bf8800'],
 ['DEX',/^DEX(?:\s*(?:D[+−-]|Flip|Resistance|Support|High|Low))?$/i,'#ae68d9'],
 ['Charm Magnet',/^Charm Magnet$/i,'#df5aab'],['Max Pain',/^Max Pain$/i,'#ac6e32'],
 ['Expected Move',/^(?:Expected Move(?:\s+(?:Daily|Weekly))?\s+(?:High|Low|Upper|Lower)|EM\s+(?:(?:Daily|Weekly)\s+)?(?:High|Low))$/i,'#718096'],
 ['Dealer Transition',/^(?:cTrans|pTrans|Vanna Flip|Pin Strike)$/i,'#3a93ba'],
 ['Volatility Trigger',/^(?:Volatility Trigger|Vol Trigger)$/i,'#e17d32'],['Risk Pivot',/^Risk Pivot$/i,'#3a93ba']
];
const number=n=>typeof n==='number'&&Number.isFinite(n);
function normalize(items){
 if(!Array.isArray(items))throw Error('Se requiere una lista de niveles.');
 const out=[];
 for(const item of items){
  const label=String(item.label||item.name||'').trim();
  const def=definitions.find(d=>d[1].test(label));
  if(!def)throw Error('Nivel no reconocido: '+label+'. Usa únicamente niveles de Market Data.');
  if(!number(item.price)||item.price<=0)throw Error('Precio inválido para '+label);
  if(!out.some(x=>x.label===label&&x.price===item.price))out.push({label,price:item.price,color:def[2]});
 }
 if(!out.length||out.length>250)throw Error('Incluye entre 1 y 250 niveles.');
 return out;
}
function parse(text,expectedSymbol){
 if(text.length>100000)throw Error('La actualización es demasiado extensa.');
 if(text.trim().startsWith('{')||text.trim().startsWith('[')){
  const data=JSON.parse(text),levels=normalize(Array.isArray(data)?data:data.levels);
  if(expectedSymbol&&data.symbol&&data.symbol!==expectedSymbol)throw Error('El activo del JSON no coincide con el seleccionado.');
  const heatmap=Array.isArray(data.heatmap)?data.heatmap:[];
  if(heatmap.length>1000||heatmap.some(r=>!number(r.price)||r.price<=0||!number(r.net_gex)))throw Error('Heatmap inválido: usa price y net_gex por strike.');
  return {levels,heatmap};
 }
 const levels=[];
 let period='';
 for(const line of text.split(/\r?\n/)){
  const csv=line.trim().replace(/;$/, '').split(',');
  if(csv.length>=6&&/^[A-Z0-9!]+$/.test(csv[0])&&/^(solid|dashed|dotted)$/.test(csv[2])){
   if(expectedSymbol&&csv[0].replace(/1!$/,'')!==expectedSymbol)throw Error('El activo copiado '+csv[0]+' no coincide con '+expectedSymbol+'.');
   const label=csv[4].replace('Call Res 0DTE','Call Resistance 0DTE').replace('Put Sup 0DTE','Put Support 0DTE').replace(/^(Resistance|Support) net GEX$/i,'$1 (Net GEX)');
   if(definitions.some(d=>d[1].test(label)))for(const value of csv.slice(5))levels.push({label,price:Number(value)});
   continue;
  }
  if(/^\s*Expected Move (Daily|Weekly)/i.test(line)){period=line.match(/Daily|Weekly/i)[0];continue;}
  const match=line.match(/^\s*(?:[🟣🟠🔵🟡🔴🟢]\s*)?([^:]+):\s*(.*?)\s*$/u);
  if(!match)continue;
  let label=match[1].replace(/[\p{Extended_Pictographic}\uFE0F]/gu,'').trim();
  if(period&&/^(High|Low)$/i.test(label))label='EM '+period+' '+label;
  if(!definitions.some(d=>d[1].test(label)))continue;
  const values=match[2].match(/-?\d+(?:,\d{3})*(?:\.\d+)?/g)||[];
  for(const val of values)levels.push({label,price:Number(val.replaceAll(',',''))});
 }
 return {levels:normalize(levels),heatmap:[]};
}
function candle(b){return b&&number(b.time)&&b.time>0&&b.time%1===0&&['open','high','low','close'].every(k=>number(b[k])&&b[k]>0)&&b.high>=Math.max(b.open,b.low,b.close)&&b.low<=Math.min(b.open,b.high,b.close);}
function bars(raw){const map=new Map();for(const b of Array.isArray(raw)?raw:[])if(candle(b))map.set(b.time,{time:b.time,open:b.open,high:b.high,low:b.low,close:b.close});return [...map.values()].sort((a,b)=>a.time-b.time).slice(-2000);}
const api={assets,definitions,normalize,parse,candle,bars};
if(typeof module==='object'&&module.exports)module.exports=api;else root.OLFXChartsCore=api;
})(typeof window!=='undefined'?window:globalThis);
