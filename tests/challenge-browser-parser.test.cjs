const {test}=require('node:test');const assert=require('node:assert/strict');const {JSDOM}=require('jsdom');const fs=require('node:fs');
function run(fn){const dom=new JSDOM('',{runScripts:'outside-only'});try{dom.window.eval(fs.readFileSync('rebates-connect/browser-extension/report-parser.js','utf8'));return fn(dom.window.OLFXAxiReport);}finally{dom.window.close();}}
const headers=['Client Name','Account Number','Email Address','Platform','Order ID','Symbol','Volume','Closed time','Commission Earned','Settlement Status','RebateAmount'];
const table=rows=>'<table><tr>'+headers.map(v=>'<th>'+v+'</th>').join('')+'</tr>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</table>';
const row=(status='Paid',amount='USD 0.18000')=>['PRIVATE NAME','12345','private@example.test','MT5','999','XAUUSD','0.01','04-Dec 2026 05:37 PM','99999',status,amount];
test('Axi HTML uses RebateAmount, preserves decimals, strips personal fields and ignores non-Paid',()=>run(p=>{const result=p.parse(table([row(),row('Pending')]),'+02:00');assert.equal(result.count,2);assert.equal(result.rows.length,1);assert.equal(result.rows[0].amount,'0.18000');assert.equal(result.rows[0].closed_at,'2026-12-04T15:37:00.000Z');assert.doesNotMatch(JSON.stringify(result.rows),/PRIVATE|example|99999/);}));
test('login pages and missing financial schema stop extraction',()=>run(p=>{assert.throws(()=>p.parse('<input type=password>','+00:00'),/session_expired/);assert.throws(()=>p.parse('<table><tr><td>0</td></tr></table>','+00:00'),/report_schema_changed/);}));
test('zero-row report is valid only with the expected headers',()=>run(p=>{assert.equal(p.parse(table([]),'+00:00').count,0);assert.throws(()=>p.parse(table([row('Paid','EUR 0.18')]),'+00:00'),/invalid_report_value/);}));
test('midnight, noon and invalid source dates are handled explicitly',()=>run(p=>{assert.equal(p.time('04-Dec 2026 12:00 AM','-04:00'),'2026-12-04T04:00:00.000Z');assert.equal(p.time('04-Dec 2026 12:00 PM','-04:00'),'2026-12-04T16:00:00.000Z');assert.throws(()=>p.time('31-Feb 2026 12:00 PM','-04:00'),/invalid_report_value/);}));
async function extract(responses){
 const dom=new JSDOM('',{runScripts:'outside-only',url:'https://partner.axi.com/Report/SettledRebateReport'});let finish,fail;const completed=new Promise((resolve,reject)=>{finish=resolve;fail=reject;});const pages=[];
 dom.window.AbortSignal=AbortSignal;dom.window.setInterval=()=>0;
 dom.window.chrome={runtime:{onMessage:{addListener(){}},sendMessage:async m=>{if(m.kind==='continue')return {active:true};if(m.kind==='poll')return {job:{id:'a'.repeat(64),from_date:'01/12/2026',to_date:'07/12/2026',source_timezone:'+02:00'}};finish(m.body);return {ok:true};}}};
 dom.window.fetch=async(url,options)=>{assert.equal(url,'https://partner.axi.com/Report/GetIBCustomerSettledRebateReportIB');assert.equal(options.credentials,'same-origin');const p=Number(new URLSearchParams(options.body).get('PageNumber'));pages.push(p);return {ok:true,status:200,text:async()=>responses[p-1]};};
 try{dom.window.eval(fs.readFileSync('rebates-connect/browser-extension/report-parser.js','utf8'));dom.window.eval(fs.readFileSync('rebates-connect/browser-extension/content.js','utf8'));return {result:await completed,pages};}finally{dom.window.close();}
}
test('browser queries successive pages and delivers only after full traversal',{timeout:5000},async()=>{const first=Array.from({length:10},(_,i)=>{const r=row();r[4]=String(100+i);return r;});const last=row();last[4]='200';const {result,pages}=await extract([table(first),table([last])]);assert.deepEqual(pages,[1,2]);assert.equal(result.complete,true);assert.equal(result.rows.length,11);assert.equal(result.error,undefined);});
test('repeated pagination reports error and never delivers a partial financial result',{timeout:5000},async()=>{const html=table(Array.from({length:10},(_,i)=>{const r=row();r[4]=String(100+i);return r;}));const {result}=await extract([html,html]);assert.equal(result.error,'pagination_repeated');assert.equal(result.rows,undefined);});

test('passive capture preserves wall time without inventing a UTC instant',()=>run(p=>{const data=p.parse(table([row()]),null);assert.equal(data.rows[0].closed_at_raw,'2026-12-04T17:37:00.000');assert.equal(data.rows[0].closed_at,undefined);}));
test('POST observer reads only the exact successful report and emits no Axi requests',()=>{
 const dom=new JSDOM('',{runScripts:'outside-only'});let listener;const sent=[];
 try{
  dom.window.chrome={devtools:{panels:{create(){}},network:{onRequestFinished:{addListener:fn=>listener=fn}}},runtime:{sendMessage:message=>{sent.push(message);return Promise.resolve({ok:true});}}};
  dom.window.eval(fs.readFileSync('rebates-connect/browser-extension/report-parser.js','utf8'));
  dom.window.eval(fs.readFileSync('rebates-connect/browser-extension/observed-post.js','utf8'));
  const url='https://partner.axi.com/Report/GetIBCustomerSettledRebateReportIB';let reads=0;
  const event=(url,method='POST',status=200)=>({request:{url,method},response:{status},getContent:cb=>{reads++;cb(table([row()]),'');}});
  listener(event(url,'GET'));listener(event(url,'POST',403));listener(event('https://evil.example/Report/GetIBCustomerSettledRebateReportIB'));listener(event(url+'/other'));
  assert.equal(reads,0);listener(event(url));assert.equal(reads,1);assert.equal(sent[0].kind,'capture');assert.equal(sent[0].body.rows[0].closed_at,undefined);assert.equal(sent[0].body.rows[0].closed_at_raw,'2026-12-04T17:37:00.000');assert.doesNotMatch(JSON.stringify(sent),/private@example|PRIVATE NAME/);
 }finally{dom.window.close();}
});
