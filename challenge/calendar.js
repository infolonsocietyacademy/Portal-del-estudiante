(function(root){
 'use strict';
 const DAY=86400000,PR=4*3600000;
 function valid(day){return typeof day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day+'T00:00:00Z'))&&new Date(day+'T00:00:00Z').toISOString().slice(0,10)===day;}
 function displayRange(c){return {from:new Date(Date.parse(c.starts_at)-PR).toISOString().slice(0,10),to:new Date(Date.parse(c.ends_at)-PR-1).toISOString().slice(0,10)};}
 function buildRange(from,to,original){
  if(!valid(from)||!valid(to)||to<from)throw Error('Escoge fechas válidas: Hasta debe ser igual o posterior a Desde.');
  if(original){const saved=displayRange(original);if(saved.from===from&&saved.to===to)return {starts_at:original.starts_at,ends_at:original.ends_at};}
  const next=new Date(Date.parse(to+'T00:00:00Z')+DAY).toISOString().slice(0,10);
  return {starts_at:new Date(from+'T00:00:00-04:00').toISOString(),ends_at:new Date(next+'T00:00:00-04:00').toISOString()};
 }
 const api={displayRange,buildRange};if(typeof module==='object'&&module.exports)module.exports=api;else root.OLFXChallengeCalendar=api;
})(typeof globalThis!=='undefined'?globalThis:this);
