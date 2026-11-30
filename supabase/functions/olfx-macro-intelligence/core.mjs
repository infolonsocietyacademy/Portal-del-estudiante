// Pure transforms shared by the Edge Function and regression tests.
export const BLS_SERIES = {
  cpi: 'CUUR0000SA0', core: 'CUUR0000SA0L1E', unemployment: 'LNS14000000', payrolls: 'CES0000000001'
};
export const FRED_SERIES = { fed: 'DFEDTARU', treasury: 'DGS10', real: 'DFII10', curve: 'T10Y2Y' };
export function blsPoints(series) {
  return (series?.data || []).filter(p => /^M(0[1-9]|1[0-2])$/.test(p.period) && p.value !== '' && Number.isFinite(Number(p.value)))
    .map(p => ({date: `${p.year}-${p.period.slice(1)}-01`, value: Number(p.value), preliminary: (p.footnotes || []).some(f => f.code === 'P')}))
    .sort((a,b) => a.date.localeCompare(b.date));
}
export function fredPoints(data) {
  return (data?.observations || []).filter(p => p.value !== '.' && p.value !== '' && Number.isFinite(Number(p.value)))
    .map(p => ({date:p.date, value:Number(p.value)})).sort((a,b) => a.date.localeCompare(b.date));
}
export function transform(points, kind = 'level') {
  const byDate = new Map(points.map(p => [p.date, p]));
  return points.flatMap(p => {
    if (kind === 'level') return [p];
    const d = new Date(p.date + 'T00:00:00Z');
    if (kind === 'yoy') d.setUTCFullYear(d.getUTCFullYear() - 1);
    else d.setUTCMonth(d.getUTCMonth() - 1);
    const prior = byDate.get(d.toISOString().slice(0,10));
    if (!prior || (kind === 'yoy' && prior.value === 0)) return [];
    return [{...p, value: kind === 'yoy' ? (p.value / prior.value - 1) * 100 : p.value - prior.value}];
  });
}
export function metric(id, points, source, sourceId, now = new Date()) {
  const last = points.at(-1), previous = points.at(-2);
  const daily = Object.hasOwn(FRED_SERIES,id);
  const age = last ? (now.getTime() - Date.parse(last.date + 'T00:00:00Z')) / 86400000 : Infinity;
  return {id, source, sourceId, value:last?.value ?? null, previous:previous?.value ?? null,
    delta:last && previous ? last.value - previous.value : null, date:last?.date ?? null,
    previousDate:previous?.date ?? null, stale:age > (daily ? 8 : 65), preliminary:!!last?.preliminary,
    frequency:daily?'daily':'monthly', history:points.slice(-1100)};
}
export function outlook(metrics) {
  const find = id => metrics.find(m => m.id === id && m.value !== null && !m.stale && m.delta !== null);
  const real=find('real'), cpi=find('cpi'), core=find('core'), un=find('unemployment'), jobs=find('payrolls');
  const inflation=cpi && core ? (cpi.delta > .05 && core.delta > .05 ? 1 : cpi.delta < -.05 && core.delta < -.05 ? -1 : 0) : null;
  const yieldDirection=real ? (real.delta > .015 ? 1 : real.delta < -.015 ? -1 : 0) : null;
  const labor=un && jobs ? (un.delta > .05 && jobs.value < 100 ? -1 : un.delta < -.05 && jobs.value > 200 ? 1 : 0) : null;
  const drivers=[
    {label:'Inflación', state:inflation, text:inflation===null?'Sin cobertura suficiente':inflation>0?'CPI y núcleo aceleran frente al mes anterior':inflation<0?'CPI y núcleo se moderan frente al mes anterior':'CPI y núcleo sin dirección conjunta'},
    {label:'Rendimiento real', state:yieldDirection, text:yieldDirection===null?'Sin dato reciente':yieldDirection>0?'El rendimiento real a 10 años sube':yieldDirection<0?'El rendimiento real a 10 años baja':'Rendimiento real estable en la última observación'},
    {label:'Empleo', state:labor, text:labor===null?'Sin cobertura suficiente':labor>0?'Desempleo baja y nóminas superan 200 mil':labor<0?'Desempleo sube y nóminas quedan bajo 100 mil':'El empleo presenta señales mixtas'}
  ];
  // Conservative descriptive heuristic: directions must agree. Never a forecast or probability.
  const coverage=[inflation,yieldDirection,labor].filter(v => v !== null).length;
  const votes=[inflation,yieldDirection,labor].filter(v => v !== null && v !== 0);
  const direction=coverage===3 && votes.length >= 2 && votes.every(v=>v===votes[0]) ? votes[0] : 0;
  return {direction,coverage,drivers,title:coverage<3?'Lectura incompleta':direction>0?'Presión de tasas al alza':direction<0?'Presión de tasas a la baja':'Entorno macro mixto',
    description:coverage<3?'Faltan datos recientes para combinar los tres pilares. Revisa la disponibilidad y el período de cada indicador.':direction>0?'Al menos dos pilares apuntan a condiciones financieras más exigentes. El precio puede reaccionar de otra forma según las expectativas.':direction<0?'Al menos dos pilares apuntan a menor presión de tasas. Confirma el contexto con la estructura y la reacción del precio.':'Los pilares no coinciden en una sola dirección. Conviene evaluar cada publicación y la reacción del mercado por separado.'};
}
