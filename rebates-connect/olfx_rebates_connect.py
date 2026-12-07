"""Independent Windows agent. No Axi scraping, MT5 access or trading execution."""
from __future__ import annotations
import ctypes
from ctypes import wintypes
import getpass
import hashlib
import importlib.util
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

    def drain(self):
        for digest, payload in self.store.execute('select hash,payload from outbox order by rowid').fetchall():
            try:
                body = json.loads(payload)
                action = body.pop('action')
                self.call(action, **body)
            except Exception:
                self.store.execute('update outbox set attempts=attempts+1 where hash=?', (digest,))
                self.store.commit()
                raise
            else:
                self.store.execute('delete from outbox where hash=?', (digest,))
                self.store.commit()

    def cycle(self):
        # Admin response is read transiently; only the connector settings are needed.
        settings = self.call('connector_state')['connector']
        self.call('heartbeat', status='waiting_excel' if settings['mode']=='excel' else 'checking_authorized_adapter')
        if settings['mode'] != 'axi_authorized' or len(settings['authorization_reference'].strip()) < 10:
            return
        self.drain()
        adapter_path = ROOT / 'axi_authorized_adapter.py'
        if not adapter_path.is_file():
            self.call('heartbeat', status='adapter_pending', error='Falta implementar el adaptador del método oficialmente autorizado por Axi.')
            return
        spec = importlib.util.spec_from_file_location('axi_authorized_adapter', adapter_path)
        adapter = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(adapter)
        # The adapter must retrieve ALL pages and backfill closed trades settled later.
        # No guessed endpoints, copied sessions, CAPTCHA bypass or passwords in the portal.
        batches = adapter.fetch_settled_batches()
        for batch in batches:
            if batch.get('source') != 'axi_authorized' or batch.get('confirm_settled') is not True or batch.get('confirm_usd') is not True:
                raise RuntimeError('El adaptador no confirmó origen Settled y moneda USD')
            batch['action'] = 'import'
            canonical = json.dumps(batch, sort_keys=True, separators=(',', ':'))
            digest = hashlib.sha256(canonical.encode()).hexdigest()
            batch['file_hash'] = digest
            self.store.execute('insert or ignore into outbox(hash,payload) values(?,?)', (digest, json.dumps(batch)))
            self.store.commit()
        self.drain()
        self.call('heartbeat', status='synchronized')


def setup():
    ROOT.mkdir(parents=True, exist_ok=True)
    public_key = input('Clave pública anon/publishable del proyecto (NO service_role): ').strip()
    email = input('Email de una cuenta administrativa dedicada del portal: ').strip()
    password = getpass.getpass('Contraseña (no se guardará): ')
    result = request('/auth/v1/token?grant_type=password', {'email':email,'password':password}, public_key)
    # Verify administrative access before persisting the refresh token.
    request('/functions/v1/olfx-challenge', {'action':'heartbeat','status':'installed'}, public_key, result['access_token'])
    vault = {'public_key':public_key,'refresh_token':result['refresh_token']}
    (ROOT / 'session.dpapi').write_bytes(protect(json.dumps(vault).encode()))
    print('Credencial protegida. La contraseña no se guardó.')


def main():
    if '--setup' in sys.argv:
        setup()
        return
    ROOT.mkdir(parents=True, exist_ok=True)
    handler = RotatingFileHandler(ROOT / 'agent.log', maxBytes=1_000_000, backupCount=3, encoding='utf-8')
    logging.basicConfig(level=logging.INFO, handlers=[handler], format='%(asctime)s %(levelname)s %(message)s')
    # Windows named mutex prevents a manual launch duplicating the scheduled task.
    kernel = ctypes.WinDLL('kernel32', use_last_error=True)
    kernel.CreateMutexW.argtypes = [ctypes.c_void_p, wintypes.BOOL, wintypes.LPCWSTR]
    kernel.CreateMutexW.restype = wintypes.HANDLE
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    mutex = kernel.CreateMutexW(None, False, 'Global\\OLFXRebatesConnect')
    if ctypes.get_last_error() == 183:
        return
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
            # Five-minute polling; failures retry with bounded exponential backoff.
            delay = min(300, 15 * 2 ** min(failures, 5)) if failures else INTERVAL
            time.sleep(max(5, delay - (time.monotonic()-started)))
    finally:
        kernel.CloseHandle(mutex)

if __name__ == '__main__':
    main()
