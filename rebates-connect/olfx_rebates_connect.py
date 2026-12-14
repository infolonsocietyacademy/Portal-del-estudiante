"""Independent Windows agent. Browser retains Axi session; no trading execution."""
from __future__ import annotations
import ctypes
from ctypes import wintypes
import getpass
from datetime import datetime, timedelta, timezone
import secrets
import browser_bridge
import hashlib
import json
import logging
from logging.handlers import RotatingFileHandler
import os
from pathlib import Path
import sqlite3
import sys
import time
import urllib.request
import urllib.error

ROOT = Path(os.environ.get('PROGRAMDATA', r'C:\ProgramData')) / 'OLFXRebatesConnect'
URL = 'https://xanhhfashgkyrvphprts.supabase.co'
INTERVAL = 300
class Blob(ctypes.Structure):
    _fields_ = [('cbData', wintypes.DWORD), ('pbData', ctypes.POINTER(ctypes.c_ubyte))]

def protect(value: bytes, decrypt: bool = False) -> bytes:
    if os.name != 'nt':
        raise RuntimeError('DPAPI requiere Windows')
    buf = ctypes.create_string_buffer(value)
    source = Blob(len(value), ctypes.cast(buf, ctypes.POINTER(ctypes.c_ubyte)))
    target = Blob()
    crypt32 = ctypes.WinDLL('crypt32', use_last_error=True)
    kernel32 = ctypes.WinDLL('kernel32', use_last_error=True)
    crypt32.CryptProtectData.argtypes = [ctypes.POINTER(Blob), wintypes.LPCWSTR, ctypes.POINTER(Blob), ctypes.c_void_p, ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(Blob)]
    crypt32.CryptUnprotectData.argtypes = [ctypes.POINTER(Blob), ctypes.c_void_p, ctypes.POINTER(Blob), ctypes.c_void_p, ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(Blob)]
    kernel32.LocalFree.argtypes = [ctypes.c_void_p]
    kernel32.LocalFree.restype = ctypes.c_void_p
    # Machine scope with ACL restricted to Administrators + SYSTEM; Task runs as SYSTEM.
    if decrypt:
        ok = crypt32.CryptUnprotectData(ctypes.byref(source), None, None, None, None, 0, ctypes.byref(target))
    else:
        ok = crypt32.CryptProtectData(ctypes.byref(source), 'OLFX Rebates Connect', None, None, None, 4, ctypes.byref(target))
    if not ok:
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        return ctypes.string_at(target.pbData, target.cbData)
    finally:
        kernel32.LocalFree(target.pbData)

def request(path, payload, api_key, token=None):
    headers = {'Content-Type':'application/json','apikey':api_key}
    if token:
        headers['Authorization'] = 'Bearer ' + token
    req = urllib.request.Request(URL + path, data=json.dumps(payload).encode(), headers=headers, method='POST')
    try:
        with urllib.request.urlopen(req, timeout=40) as response:
            return json.load(response)
    except urllib.error.HTTPError as exc:
        # Never log response bodies that could include credentials or account details.
        raise RuntimeError(f'HTTP {exc.code}: solicitud rechazada; revisar sesión o configuración') from None

class Agent:
    def __init__(self):
        self.vault_path = ROOT / 'session.dpapi'
        self.vault = json.loads(protect(self.vault_path.read_bytes(), True))
        self.token = None
        self.expiry = 0
        self.store = sqlite3.connect(ROOT / 'outbox.sqlite')
        self.store.execute('create table if not exists outbox(hash text primary key,payload text not null,attempts integer not null default 0)')

    def save(self):
        temporary = self.vault_path.with_suffix('.tmp')
        temporary.write_bytes(protect(json.dumps(self.vault).encode()))
        os.replace(temporary, self.vault_path)

    def access(self):
        if not self.token or self.expiry < time.time() + 120:
            auth = request('/auth/v1/token?grant_type=refresh_token', {'refresh_token':self.vault['refresh_token']}, self.vault['public_key'])
            self.vault['refresh_token'] = auth['refresh_token']
            self.token = auth['access_token']
            self.expiry = time.time() + auth['expires_in']
            self.save()
        return self.token

    def call(self, action, **fields):
        result = request('/functions/v1/olfx-challenge', {'action':action, **fields}, self.vault['public_key'], self.access())
        if result.get('error'):
            raise RuntimeError('El portal rechazó la operación; revisar configuración desde administración')
        return result

    def drain(self, observed_only=False):
        for digest, payload in self.store.execute('select hash,payload from outbox order by rowid').fetchall():
            try:
                body = json.loads(payload)
                action = body.pop('action')
                if observed_only and action != 'capture':
                    continue
                result=self.call(action, **body)
                logging.info('Entrega: recibidas=%s aceptadas=%s excluidas=%s duplicadas=%s pendientes=%s',result.get('received','—'),result.get('accepted','—'),result.get('excluded','—'),result.get('duplicates','—'),result.get('pending_accounts','—'))
            except Exception:
                self.store.execute('update outbox set attempts=attempts+1 where hash=?', (digest,))
                self.store.commit()
                raise
            else:
                self.store.execute('delete from outbox where hash=?', (digest,))
                self.store.commit()

    def heartbeat(self,status,error=None,**fields):
        browser=browser_bridge.get_runtime(ROOT,'browser',max_age=60)
        state={'axi_status':browser.get('axi_status','unknown')}
        if browser.get('browser_contact'):
            state['browser_contact']=datetime.fromtimestamp(browser['browser_contact'],timezone.utc).isoformat()
        self.call('heartbeat',status=status,error=error,**state,**fields)
        logging.info('V4 | Supabase: conectado | Axi: %s | Estado: %s',state['axi_status'],status)

    def observed_cycle(self,settings=None):
        browser_bridge.cancel(ROOT)
        local=json.loads(protect((ROOT / 'local-bridge.dpapi').read_bytes(),True))
        for key, rows in browser_bridge.capture_pending(ROOT):
            batch={'action':'capture','file_hash':key,'rows':rows}
            self.store.execute('insert or ignore into outbox(hash,payload) values(?,?)',(key,json.dumps(batch)))
            self.store.commit()
            browser_bridge.capture_ack(ROOT,key)
        self.drain(observed_only=True)
        if settings and settings.get('source_timezone'):
            self.call('process_captures',source_timezone=settings['source_timezone'])
        status=self.call('capture_status')
        pending=int(status.get('pending_rows',0))
        self.heartbeat('captured_pending_timezone' if pending and not (settings or {}).get('source_timezone') else ('waiting_verified_accounts' if pending else 'observing_posts'),error='Confirma la zona del reporte con evidencia en Admin.' if pending and not (settings or {}).get('source_timezone') else None)

    def cycle(self):
        connector_state=self.call('connector_state')
        settings=connector_state['connector']
        browser_bridge.set_mode(ROOT,settings['mode'])
        browser_bridge.put_runtime(ROOT,'service',{'mode':settings['mode'],'last_success':settings.get('last_success'),'metrics':settings.get('last_metrics',{}),'accounts':connector_state.get('accounts',[])})
        if settings['mode']=='browser_observed':
            self.observed_cycle(settings)
            return
        if settings['mode']!='axi_authorized':
            browser_bridge.cancel(ROOT)
            self.heartbeat('waiting_excel')
            return
        startup=browser_bridge.get_runtime(ROOT,'startup-request',max_age=300)
        acknowledged=browser_bridge.get_runtime(ROOT,'startup-ack',max_age=86400)
        if startup.get('request_id') and startup.get('request_id')!=acknowledged.get('request_id'):
            # The server validates the authenticated administrator and date range.
            self.call('sync')
            browser_bridge.put_runtime(ROOT,'startup-ack',{'request_id':startup['request_id']})
            settings=self.call('connector_state')['connector']
            logging.info('Inicio V4: solicitud de lectura completa registrada en Portal Admin.')
        self.drain()
        for job_id,rows in browser_bridge.completed(ROOT):
            for offset in range(0,len(rows),5000):
                batch={'action':'capture','rows':rows[offset:offset+5000]} if 'closed_at_raw' in rows[0] else {'action':'import','source':'axi_authorized','confirm_settled':True,'confirm_usd':True,'file_name':'Axi Settled · Bridge V4','source_timezone':settings.get('source_timezone'),'rows':rows[offset:offset+5000]}
                digest=hashlib.sha256(json.dumps(batch,sort_keys=True,separators=(',',':')).encode()).hexdigest()
                batch['file_hash']=digest
                self.store.execute('insert or ignore into outbox(hash,payload) values(?,?)',(digest,json.dumps(batch)))
            self.store.commit()
            browser_bridge.acknowledge(ROOT,job_id)
            if not rows:
                self.heartbeat('synchronized_empty')
        self.drain()
        if settings.get('source_timezone'):
            self.call('process_captures',source_timezone=settings['source_timezone'])
        requested=settings.get('sync_requested_at')
        manual=bool(requested and (not settings.get('sync_acknowledged_at') or requested>settings['sync_acknowledged_at']))
        if not manual and not settings.get('auto_sync'):
            db=browser_bridge.database(ROOT)
            try: active=db.execute("select config from jobs where status in ('pending','running') order by created desc limit 1").fetchone()
            finally: db.close()
            if not active or not json.loads(active[0]).get('manual'):
                browser_bridge.cancel(ROOT)
                self.heartbeat('automatic_paused')
                return
        if not settings.get('from_date') or not settings.get('to_date'):
            self.heartbeat('waiting_dates')
            return
        latest=browser_bridge.state(ROOT)
        # Failed queries respect frequency and never retry aggressively.
        db=browser_bridge.database(ROOT)
        try: previous=db.execute('select created,config from jobs order by created desc limit 1').fetchone()
        finally: db.close()
        due=manual or not previous or time.time()-previous[0]>=settings.get('frequency_seconds',300)
        if due:
            config={'manual':manual,'from_date':datetime.strptime(settings['from_date'],'%Y-%m-%d').strftime('%d/%m/%Y'),'to_date':datetime.strptime(settings['to_date'],'%Y-%m-%d').strftime('%d/%m/%Y'),'source_timezone':settings.get('source_timezone')}
            if browser_bridge.schedule(ROOT,config,force=manual) and manual:
                self.heartbeat('sync_requested',sync_acknowledged_at=requested)
        state,error=browser_bridge.state(ROOT)
        self.heartbeat('axi_'+error if error else ('waiting_browser' if state in ('pending','running') else ('read_complete_pending_timezone' if state=='imported' and not settings.get('source_timezone') else ('synchronized' if state=='imported' else 'ready'))),error='La consulta Axi requiere revisión: '+error if error else None)


def setup():
    ROOT.mkdir(parents=True, exist_ok=True)
    public_key = json.loads((ROOT / 'portal-public.json').read_text(encoding='utf-8'))['public_key']
    email = input('Email de una cuenta administrativa dedicada del portal: ').strip()
    password = getpass.getpass('Contraseña (no se guardará): ')
    result = request('/auth/v1/token?grant_type=password', {'email':email,'password':password}, public_key)
    # Verify administrative access before persisting the refresh token.
    request('/functions/v1/olfx-challenge', {'action':'heartbeat','status':'installed'}, public_key, result['access_token'])
    vault = {'public_key':public_key,'refresh_token':result['refresh_token']}
    (ROOT / 'session.dpapi').write_bytes(protect(json.dumps(vault).encode()))
    source_timezone = input('Zona UTC confirmada de Closed Time (ej. +02:00; Enter si aún no la sabes): ').strip()
    import re
    if source_timezone and not re.fullmatch(r'[+-](?:0[0-9]|1[0-4]):[0-5][0-9]',source_timezone):
        raise ValueError('Debes confirmar la zona de Closed Time con Axi.')
    if input('¿Confirmaste que RebateAmount es USD? Escribe USD: ').strip().upper() != 'USD':
        raise ValueError('Solo se admite USD confirmado')
    local = {'token':secrets.token_urlsafe(32),'source_timezone':source_timezone}
    (ROOT / 'local-bridge.dpapi').write_bytes(protect(json.dumps(local).encode()))
    extension = ROOT / 'browser-extension'
    extension.mkdir(exist_ok=True)
    (extension / 'bridge-config.js').write_text('const OLFX_BRIDGE_TOKEN = '+json.dumps(local['token'])+';\n',encoding='utf-8')
    print('Sesión del portal cifrada. La contraseña no se guardó. Configuración local del navegador preparada.')


def configure_timezone():
    import re
    path=ROOT / 'local-bridge.dpapi'
    local=json.loads(protect(path.read_bytes(),True))
    value=input('Zona UTC confirmada de Closed Time (ej. +02:00): ').strip()
    if not re.fullmatch(r'[+-](?:0[0-9]|1[0-4]):[0-5][0-9]',value):
        raise ValueError('Zona inválida')
    browser_bridge.cancel(ROOT)
    local['source_timezone']=value
    path.write_bytes(protect(json.dumps(local).encode()))
    print('Zona guardada. No se han modificado operaciones ya importadas.')


def main():
    if '--verify-setup' in sys.argv:
        instance=Agent()
        instance.call('connector_state')
        json.loads(protect((ROOT / 'local-bridge.dpapi').read_bytes(),True))
        print('Sesion del conector existente verificada.')
        return
    if '--timezone' in sys.argv:
        configure_timezone()
        return
    if '--setup' in sys.argv:
        setup()
        return
    ROOT.mkdir(parents=True, exist_ok=True)
    handler = RotatingFileHandler(ROOT / 'agent.log', maxBytes=1_000_000, backupCount=3, encoding='utf-8')
    logging.basicConfig(level=logging.INFO, handlers=[handler,logging.StreamHandler()], format='%(asctime)s %(levelname)s %(message)s')
    # Windows named mutex prevents a manual launch duplicating the scheduled task.
    kernel = ctypes.WinDLL('kernel32', use_last_error=True)
    kernel.CreateMutexW.argtypes = [ctypes.c_void_p, wintypes.BOOL, wintypes.LPCWSTR]
    kernel.CreateMutexW.restype = wintypes.HANDLE
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    mutex = kernel.CreateMutexW(None, False, 'Global\\OLFXRebatesConnect')
    if not mutex:
        raise ctypes.WinError(ctypes.get_last_error())
    if ctypes.get_last_error() == 183:
        return
    local = json.loads(protect((ROOT / 'local-bridge.dpapi').read_bytes(), True))
    bridge_server = browser_bridge.start(ROOT, local['token'])
    agent = None
    failures = 0
    try:
        while True:
            started = time.monotonic()
            try:
                agent = agent or Agent()
                agent.cycle()
                failures = 0
                logging.info('Ciclo completado')
            except Exception as exc:
                failures += 1
                logging.error('Fallo de ciclo: %s', type(exc).__name__)
                if agent:
                    try:
                        agent.call('heartbeat', status='error', error='Fallo de conexión o configuración. Revisar agent.log y sesión del agente.')
                    except Exception:
                        pass
            # Quota guard: cloud state checks every 120 s; local capture wakeups
            # may accelerate a cycle, but never more than once per 60 s.
            delay = min(900, 120 * 2 ** min(failures, 3)) if failures else 120
            browser_bridge.WAKE.wait(max(0, delay - (time.monotonic()-started)))
            browser_bridge.WAKE.clear()
            remaining = (delay if failures else 60) - (time.monotonic()-started)
            if remaining > 0:
                time.sleep(remaining)
    finally:
        bridge_server.shutdown()
        kernel.CloseHandle(mutex)

if __name__ == '__main__':
    main()
