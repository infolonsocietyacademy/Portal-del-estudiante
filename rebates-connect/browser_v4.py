"""OLFX Rebates Bridge V4. Single Edge owner; service owns Portal authentication.
No Portal passwords, F12, extensions, cookie exports or trading APIs.
"""
import argparse
import asyncio
import ctypes
import json
import logging
from logging.handlers import RotatingFileHandler
import os
from pathlib import Path
import sys
import time
import urllib.request
from urllib.parse import urlsplit

from olfx_rebates_connect import ROOT, protect

HOME=ROOT/'bridge-v2'  # Preserve the user's existing Axi profile.
AXI='https://partner.axi.com'
START=AXI+'/IB/DashboardNew'
ENDPOINT=AXI+'/Report/GetIBCustomerSettledRebateReportIB'
ERRORS={'session_expired','report_schema_changed','pagination_repeated','pagination_limit','invalid_report_value','axi_http_error','axi_rate_limited','network_error'}


def axi_session_state(url,has_password,report_age=None):
    """A report route is authenticated too; unknown routes are not expired sessions."""
    location=urlsplit(url)
    if location.scheme!='https' or location.netloc!='partner.axi.com':return 'unknown'
    path=location.path.lower()
    if has_password or path.rstrip('/').endswith(('/login','/logon','/signin')):
        return 'session_expired'
    if path.startswith(('/ib/','/report/')) or (report_age is not None and 0<=report_age<=60):
        return 'connected'
    return 'unknown'


def settled_report_link(links):
    for link in links:
        label=' '.join(str(link.get('label','')).lower().split())
        target=str(link.get('href',''))
        parsed=urlsplit(target)
        if 'settled' in label and 'rebate' in label and parsed.scheme=='https' and parsed.netloc=='partner.axi.com' and parsed.path.lower().startswith('/report/'):
            return target
    return None

async def open_settled_report(page):
    links=await page.locator('a[href]').evaluate_all("nodes=>nodes.map(a=>({label:a.textContent||a.getAttribute('title')||'',href:a.href}))")
    target=settled_report_link(links)
    if not target:
        logging.warning('No se encontró el enlace Settled Rebate Report en el menú de Axi; no se adivinará una dirección.')
        return False
    await page.goto(target,wait_until='domcontentloaded',timeout=60000)
    logging.info('Settled Rebate Report abierto automáticamente.')
    return True

async def prepare_startup(token,state,page):
    if not state.get('available') or state.get('mode')!='axi_authorized':
        return False
    if not await open_settled_report(page):
        return False
    await local(token,'request-sync')
    logging.info('Lectura al iniciar solicitada: todas las páginas del rango configurado en Admin.')
    return True


def local_sync(token,route,body=None):
    req=urllib.request.Request('http://127.0.0.1:18865/'+route,data=json.dumps(body or {}).encode(),headers={'Content-Type':'application/json','X-OLFX-Bridge':token},method='POST')
    with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(req,timeout=20) as response:
        result=json.load(response)
    if result.get('error'): raise RuntimeError('local_service_error')
    return result

async def local(token,route,body=None):
    return await asyncio.to_thread(local_sync,token,route,body)

FETCH='''async ({job,n,endpoint})=>{
 if(location.origin!=='https://partner.axi.com'||document.querySelector('input[type=password]'))throw Error('session_expired');
 const form=new URLSearchParams({FromDate:job.from_date,ToDate:job.to_date,OpenFromDate:'01/01/2000',OpenToDate:job.to_date,UserId:'',WithHeader:'false',PageNumber:String(n),PageSize:'10',SortColumn:'OrderID',SortOrder:'DESC',username:'',CustomerSearch:'',AccountNo:'',IBSearch:'',StrategyID:'',Mt4GroupID:'',CustomerID:'',Platform:''});
 const csrf=document.querySelector('input[name=__RequestVerificationToken]');if(csrf)form.set('__RequestVerificationToken',csrf.value);
 const r=await fetch(endpoint,{method:'POST',credentials:'same-origin',redirect:'error',headers:{'Content-Type':'application/x-www-form-urlencoded; charset=UTF-8','X-Requested-With':'XMLHttpRequest'},body:form,signal:AbortSignal.timeout(40000)});
 if(r.status===401||r.status===403)throw Error('session_expired');if(r.status===429)throw Error('axi_rate_limited');if(!r.ok)throw Error('axi_http_error');return await r.text();
}'''

async def parse(page,source,html,offset):
    if not html or len(html.encode())>8_000_000: raise RuntimeError('report_schema_changed')
    return await page.evaluate('({source,html,offset})=>{(0,eval)(source);return OLFXAxiReport.parse(html,offset)}',{'source':source,'html':html,'offset':offset})

async def authorized_job(token,job,page,parser_page,parser):
    rows=[];seen=set()
    try:
        for n in range(1,2002):
            if n>2000: raise RuntimeError('pagination_limit')
            await local(token,'telemetry',{'axi_status':'connected'})
            state=await local(token,'service-state')
            if not state.get('available') or state.get('mode')!='axi_authorized':
                raise RuntimeError('network_error')
            if not (await local(token,'continue',{'job_id':job['id']})).get('active'): return
            html=await page.evaluate(FETCH,{'job':job,'n':n,'endpoint':ENDPOINT})
            result=await parse(parser_page,parser,html,job['source_timezone'])
            if result['count'] and result['fingerprint'] in seen: raise RuntimeError('pagination_repeated')
            seen.add(result['fingerprint']);rows.extend(result['rows'])
            if len(rows)>20000: raise RuntimeError('pagination_limit')
            if result['count']<10: break
            await asyncio.sleep(.5)
        if not (await local(token,'continue',{'job_id':job['id']})).get('active'): return
        await local(token,'result',{'job_id':job['id'],'rows':rows,'complete':True})
        logging.info('Consulta Axi completa: %d Paid recibidas. El servicio valida estudiantes, IB y duplicados.',len(rows))
    except Exception as exc:
        code=next((code for code in ERRORS if code in str(exc)),'network_error')
        logging.warning('Consulta detenida: %s',code)
        await local(token,'result',{'job_id':job['id'],'error':code})

async def run(token,login=False):
    from playwright.async_api import async_playwright
    source=(ROOT/'browser-extension'/'report-parser.js').read_text(encoding='utf-8')
    async with async_playwright() as pw:
        ctx=await pw.chromium.launch_persistent_context(str(HOME/'edge-profile'),channel='msedge',headless=not login,accept_downloads=False)
        analyzer=await pw.chromium.launch(channel='msedge',headless=True)
        parser_page=await analyzer.new_page()
        await parser_page.route('**/*',lambda route:route.abort())
        page=ctx.pages[0] if ctx.pages else await ctx.new_page()
        pending=asyncio.Queue(maxsize=100)
        mode=None
        def observed(response):
            if mode=='browser_observed' and response.url==ENDPOINT and response.request.method=='POST' and response.status==200:
                try: pending.put_nowait(response)
                except asyncio.QueueFull: logging.error('Cola llena; repite la consulta manual cuando se recupere el servicio.')
        ctx.on('response',observed)
        try:
            if login:
                await page.goto(START,wait_until='domcontentloaded',timeout=60000)
                logging.info('Entra a Axi en Edge. No se solicita correo ni contraseña del Portal del Trader.')
            last_status=None;last_log=None;last_navigation=0;last_report=None;startup_requested=False
            while not page.is_closed():
                try:
                    state=await local(token,'service-state')
                    mode=state.get('mode') if state.get('available') else None
                    axi=axi_session_state(page.url,await page.locator('input[type=password]:visible').count()>0,None if last_report is None else time.monotonic()-last_report)
                    connected=axi=='connected'
                    await local(token,'telemetry',{'axi_status':axi})
                    status=(mode,axi,json.dumps(state.get('metrics',{}),sort_keys=True))
                    if status!=last_status:
                        logging.info('Servicio: %s | Axi: %s | Modo: %s | Última importación: %s | Conteos: %s','conectado' if mode else 'sin conexión',axi,mode,state.get('last_success') or 'pendiente',state.get('metrics',{}))
                        last_status=status
                    if login and connected:
                        # Keep the interactive window available for passive manual reports.
                        logging.info('Sesión Axi conservada. Puedes consultar Settled aquí; cierra Edge para regresar al segundo plano.') if not last_log else None
                        last_log=True
                    if mode=='axi_authorized':
                        if connected and not startup_requested:
                            startup_requested=await prepare_startup(token,state,page)
                        if not connected and time.monotonic()-last_navigation>=300:
                            last_navigation=time.monotonic()
                            # Navigation to Axi for a scheduled task only after Axi authorization.
                            await page.goto(START,wait_until='domcontentloaded',timeout=60000)
                        if connected:
                            job=(await local(token,'poll')).get('job')
                            if job: await authorized_job(token,job,page,parser_page,source)
                    while not pending.empty():
                        response=pending.get_nowait()
                        result=await parse(parser_page,source,await response.text(),None)
                        await local(token,'capture',{'rows':result['rows']})
                        last_report=time.monotonic()
                        await local(token,'telemetry',{'axi_status':'connected'})
                        logging.info('Captura manual: %d Paid recibidas; validación de estudiantes en el servicio.',len(result['rows']))
                except Exception as exc:
                    logging.warning('Estado requiere revisión: %s. Reintento en 10 s.',type(exc).__name__)
                await asyncio.sleep(10)
        finally:
            await analyzer.close()
            await ctx.close()


def main():
    cli=argparse.ArgumentParser(description='OLFX Bridge V4. --login abre Axi; --monitor muestra el estado real.')
    cli.add_argument('--login',action='store_true');cli.add_argument('--monitor',action='store_true')
    args=cli.parse_args()
    HOME.mkdir(parents=True,exist_ok=True)
    handler=RotatingFileHandler(ROOT/'bridge-v4.log',maxBytes=1_000_000,backupCount=3,encoding='utf-8')
    logging.basicConfig(level=logging.INFO,handlers=[handler,logging.StreamHandler()],format='%(asctime)s %(levelname)s %(message)s')
    if args.monitor:
        positions={}
        try:
            while True:
                for name in ('agent.log','bridge-v4.log'):
                    path=ROOT/name
                    if path.exists():
                        size=path.stat().st_size;pos=positions.get(name,max(0,size-8000))
                        if size<pos:pos=0
                        with path.open('rb') as stream:
                            stream.seek(pos);chunk=stream.read();positions[name]=stream.tell()
                        if chunk:print(chunk.decode('utf-8',errors='replace'),end='',flush=True)
                time.sleep(1)
        except KeyboardInterrupt: return 0
    if os.name!='nt':raise RuntimeError('Este Bridge se ejecuta en la VPS Windows.')
    from ctypes import wintypes
    kernel=ctypes.WinDLL('kernel32',use_last_error=True)
    kernel.CreateMutexW.argtypes=[ctypes.c_void_p,wintypes.BOOL,wintypes.LPCWSTR];kernel.CreateMutexW.restype=wintypes.HANDLE
    kernel.CloseHandle.argtypes=[wintypes.HANDLE]
    mutex=kernel.CreateMutexW(None,False,'Global\\OLFXRebatesBrowserV4')
    if not mutex:raise ctypes.WinError(ctypes.get_last_error())
    if ctypes.get_last_error()==183:
        logging.info('V4 ya está activo. Usa --monitor para ver los registros.');return 0
    try:
        config=json.loads(protect((ROOT/'local-bridge.dpapi').read_bytes(),True))
        asyncio.run(run(config['token'],args.login))
    finally:kernel.CloseHandle(mutex)
    return 0

if __name__=='__main__':sys.exit(main())
