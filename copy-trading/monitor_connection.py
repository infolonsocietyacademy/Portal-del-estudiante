#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Monitor OLFX para Windows. Solo consulta; no copia ni modifica operaciones.

py -3.12 OLFX_Monitor_Conexion.py
py -3.12 OLFX_Monitor_Conexion.py --install-task   (inicio automático al iniciar sesión)
py -3.12 OLFX_Monitor_Conexion.py --status         (último estado guardado)
El historial CSV queda en %LOCALAPPDATA%/OLFXMonitor/history (14 días).
"""
from __future__ import annotations
import argparse
import base64
from collections import deque
from contextlib import contextmanager
import csv
import ctypes
from datetime import datetime, timedelta
import http.client
import json
import math
import os
from pathlib import Path
import shutil
import ssl
import subprocess
import sys
import time

HOME=Path(os.environ.get('LOCALAPPDATA',str(Path.home())))
ROOT=HOME/'OLFXMonitor'
APP=HOME/'OLFXCopyEngineManaged'/'app'
RUNTIME=HOME/'OLFXCopyEngineManaged'/'venv'/'Scripts'/'python.exe'
DATA=HOME/'OLFXCopy'
TASK='OLFX Monitor Conexion'
FIELDS=('timestamp','ping_ms','quality','failures_total','samples_total','mean_ms','p95_ms','jitter_ms','service','workers','queued','cpu_pct','ram_pct','ram_used_gb','ram_total_gb','route','protocol')


def read_json(path):
    try:
        if path.stat().st_size>65536:return {}
        value=json.loads(path.read_text(encoding='utf-8-sig'))
        return value if isinstance(value,dict) else {}
    except (OSError,ValueError):return {}


def quality(ms):
    return 'Sin conexión' if ms is None else 'Excelente' if ms<100 else 'Buena' if ms<=250 else 'Mala'


class Stats:
    def __init__(self):
        self.values=deque(maxlen=300);self.samples=0;self.failures=0;self.current=None
        self.minimum=None;self.maximum=None;self.mean=0.0
    def add(self,value):
        self.samples+=1
        if value is None or not math.isfinite(value) or value<0:
            self.failures+=1;self.current=None;return
        self.current=round(value);self.values.append(value)
        successes=self.samples-self.failures
        self.mean+=(value-self.mean)/successes
        self.minimum=value if self.minimum is None else min(self.minimum,value)
        self.maximum=value if self.maximum is None else max(self.maximum,value)
    def summary(self):
        ordered=sorted(self.values)
        jitter=[abs(b-a) for a,b in zip(self.values,list(self.values)[1:])]
        return {'samples_total':self.samples,'failures_total':self.failures,
                'mean_ms':round(self.mean,1) if ordered else None,
                'p95_ms':round(ordered[max(0,math.ceil(len(ordered)*.95)-1)],1) if ordered else None,
                'jitter_ms':round(sum(jitter)/len(jitter),1) if jitter else None}


class WindowsResources:
    class FileTime(ctypes.Structure):
        _fields_=[('low',ctypes.c_uint32),('high',ctypes.c_uint32)]
    class Memory(ctypes.Structure):
        _fields_=[('length',ctypes.c_uint32),('load',ctypes.c_uint32),
                  *[(name,ctypes.c_uint64) for name in ('total','available','page_total','page_available','virtual_total','virtual_available','extended')]]
    def __init__(self):
        self.previous=None
        self.kernel=ctypes.WinDLL('kernel32',use_last_error=True) if sys.platform=='win32' else None
    def sample(self):
        result=dict(cpu_pct=None,ram_pct=None,ram_used_gb=None,ram_total_gb=None)
        if not self.kernel:return result
        idle,kernel,user=self.FileTime(),self.FileTime(),self.FileTime()
        if self.kernel.GetSystemTimes(ctypes.byref(idle),ctypes.byref(kernel),ctypes.byref(user)):
            number=lambda v:(v.high<<32)|v.low
            current=(number(idle),number(kernel)+number(user))
            if self.previous:
                di,dt=current[0]-self.previous[0],current[1]-self.previous[1]
                if dt>0:result['cpu_pct']=round(max(0,min(100,100*(1-di/dt))),1)
            self.previous=current
        memory=self.Memory();memory.length=ctypes.sizeof(memory)
        if self.kernel.GlobalMemoryStatusEx(ctypes.byref(memory)):
            result.update(ram_pct=memory.load,ram_used_gb=round((memory.total-memory.available)/2**30,2),ram_total_gb=round(memory.total/2**30,2))
        return result


class Probe:
    def __init__(self):
        self.transport=None;self.connection=None;self.protocol='HTTP/1.1';self.route='Automática'
        if (APP/'portal_transport.py').is_file():
            sys.path.insert(0,str(APP))
            try:
                import portal_transport
                self.transport=portal_transport
            except ImportError:pass
        self.context=ssl.create_default_context()
    def sample(self):
        # Pairing is read locally, never displayed or copied into history.
        token=read_json(HOME/'OLFXConnect'/'settings.json').get('agent_token')
        if not isinstance(token,str) or not 40<=len(token)<=200:
            return None,'No se encontró la vinculación en este usuario de Windows'
        region=read_json(DATA/'network-route.json').get('region')
        region=region if region in ('us-east-1','us-west-2') else None
        self.route={'us-east-1':'Virginia','us-west-2':'Oregón'}.get(region,'Automática')
        started=time.perf_counter()
        try:
            if self.transport:
                value=self.transport.request(token,{'action':'agent-ping'},timeout=5)
                # Report negotiated protocol, not merely the requested version.
                self.protocol=getattr(self.transport._local,'http_version','HTTPS')
            else:
                if self.connection is None:
                    self.connection=http.client.HTTPSConnection('xanhhfashgkyrvphprts.supabase.co',timeout=5,context=self.context)
                headers={'Content-Type':'application/json','x-olfx-agent-token':token,'User-Agent':'OLFXMonitor/1'}
                if region:headers['x-region']=region
                self.connection.request('POST','/functions/v1/olfx-copy-control',body=b'{"action":"agent-ping"}',headers=headers)
                response=self.connection.getresponse();raw=response.read(65537)
                if response.status!=200 or len(raw)>65536:raise ValueError('Invalid response')
                value=json.loads(raw)
            if not isinstance(value,dict) or value.get('ok') is not True:raise ValueError('Rejected')
            return (time.perf_counter()-started)*1000,''
        except Exception:
            if self.connection:self.connection.close();self.connection=None
            return None,'Sin respuesta válida del servidor'
    def close(self):
        if self.connection:self.connection.close()
        if self.transport:self.transport.close_clients()


def service_status(now=None):
    now=time.time() if now is None else now
    status=read_json(DATA/'service-status.json');stamp=status.get('last_contact')
    online=isinstance(stamp,(int,float)) and 0<=now-stamp<20
    integer=lambda key:max(0,min(100,int(status[key]))) if isinstance(status.get(key),int) else 0
    return {'service':'Activo' if online else 'Sin confirmación reciente','workers':integer('workers'),'queued':integer('queued')}


def write_history(row):
    ROOT.mkdir(parents=True,exist_ok=True);history=ROOT/'history';history.mkdir(exist_ok=True)
    filename=history/('conexion_'+datetime.now().strftime('%Y-%m-%d')+'.csv')
    new=not filename.exists()
    with filename.open('a',newline='',encoding='utf-8') as stream:
        writer=csv.DictWriter(stream,fieldnames=FIELDS);writer.writeheader() if new else None;writer.writerow(row)
    temp=ROOT/'latest.tmp';temp.write_text(json.dumps(row,ensure_ascii=False,allow_nan=False),encoding='utf-8');temp.replace(ROOT/'latest.json')
    cutoff=datetime.now().date()-timedelta(days=14)
    for old in history.glob('conexion_????-??-??.csv'):
        try:
            if datetime.strptime(old.stem[9:],'%Y-%m-%d').date()<cutoff:old.unlink()
        except (ValueError,OSError):pass


@contextmanager
def single_monitor():
    ROOT.mkdir(parents=True,exist_ok=True)
    stream=(ROOT/'monitor.lock').open('a+b')
    if stream.tell()==0:stream.write(b'0');stream.flush()
    stream.seek(0)
    import msvcrt
    try:msvcrt.locking(stream.fileno(),msvcrt.LK_NBLCK,1)
    except OSError:
        stream.close();raise RuntimeError('El monitor ya está activo. Usa --status para consultar el último estado.')
    try:yield
    finally:
        stream.seek(0);msvcrt.locking(stream.fileno(),msvcrt.LK_UNLCK,1);stream.close()


def enable_color():
    if not sys.stdout.isatty():return False
    try:
        kernel=ctypes.WinDLL('kernel32',use_last_error=True)
        kernel.GetStdHandle.restype=ctypes.c_void_p
        handle=kernel.GetStdHandle(-11);mode=ctypes.c_uint32()
        return bool(kernel.GetConsoleMode(ctypes.c_void_p(handle),ctypes.byref(mode)) and kernel.SetConsoleMode(ctypes.c_void_p(handle),mode.value|4))
    except (OSError,AttributeError):return False


def display(row,stats,error,color):
    fmt=lambda value:'—' if value is None else str(value)
    if not sys.stdout.isatty():print(json.dumps(row,ensure_ascii=False),flush=True);return
    if color:print('\033[2J\033[H',end='')
    label=row['quality']+' · '+(str(row['ping_ms'])+' ms' if row['ping_ms'] is not None else '—')
    if color:
        code={'Excelente':'32','Buena':'38;5;208','Mala':'31','Sin conexión':'90'}[row['quality']]
        label='\033['+code+'m'+label+'\033[0m'
    print('OLFX · MONITOR DE CONEXIÓN\n')
    print(row['timestamp']+'\n\nConexión: '+label)
    print('Servicio de copia: '+row['service']+'   Grupos: '+str(row['workers'])+'   En espera: '+str(row['queued']))
    print('Ruta: '+row['route']+'   Protocolo: '+row['protocol'])
    print('\nPromedio sesión: '+fmt(row['mean_ms'])+' ms   Mínimo: '+fmt(round(stats.minimum,1) if stats.minimum is not None else None)+' ms   Máximo: '+fmt(round(stats.maximum,1) if stats.maximum is not None else None)+' ms')
    print('P95 últimas 300 correctas: '+fmt(row['p95_ms'])+' ms   Variación: '+fmt(row['jitter_ms'])+' ms')
    print('Fallos de solicitud: '+str(stats.failures)+' / '+str(stats.samples)+'   '+str(round(stats.failures/max(1,stats.samples)*100,1))+' %')
    print('\nCPU: '+fmt(row['cpu_pct'])+' %   RAM: '+fmt(row['ram_pct'])+' %   '+fmt(row['ram_used_gb'])+' / '+fmt(row['ram_total_gb'])+' GB')
    print('\nHistorial: '+str(ROOT/'history'))
    print('Muestras HTTPS independientes cada 5 s; no mide Mbps ni ejecución del bróker.')
    print('Este monitor solo consulta. Ctrl+C lo detiene; el copiador mantiene su tarea propia.')
    if error:print('\nEstado: '+error)
    sys.stdout.flush()


def task_script(python,script):
    quote=lambda value:"'"+str(value).replace("'","''")+"'"
    return f"""$ErrorActionPreference='Stop'
try {{
 $name={quote(TASK)}
 $user=[System.Security.Principal.WindowsIdentity]::GetCurrent().Name
 $action=New-ScheduledTaskAction -Execute {quote(python)} -Argument {quote('"'+str(script)+'"')} -WorkingDirectory {quote(script.parent)}
 $logon=New-ScheduledTaskTrigger -AtLogOn -User $user
 $retry=New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 1)
 $principal=New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
 $settings=New-ScheduledTaskSettingsSet -StartWhenAvailable -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
 Register-ScheduledTask -TaskName $name -Action $action -Trigger @($logon,$retry) -Principal $principal -Settings $settings -Force | Out-Null
 Start-ScheduledTask -TaskName $name
 exit 0
}} catch {{ Write-Output ('OLFX_MONITOR_ERROR:'+ $_.Exception.HResult); exit 1 }}
"""


def install_task():
    ROOT.mkdir(parents=True,exist_ok=True)
    target=ROOT/'OLFX_Monitor_Conexion.py'
    if Path(__file__).resolve()!=target.resolve():shutil.copy2(__file__,target)
    python=RUNTIME if RUNTIME.is_file() else Path(sys.executable)
    encoded=base64.b64encode(task_script(python,target).encode('utf-16le')).decode('ascii')
    result=subprocess.run(['powershell.exe','-NoProfile','-NonInteractive','-EncodedCommand',encoded],capture_output=True,text=True,timeout=90)
    if result.returncode:raise RuntimeError('Windows no confirmó la tarea del monitor. Conserva la tarea existente del copiador.')
    print('Monitor registrado e inicio solicitado. Usa --status en unos segundos para confirmar las muestras.')
    print('Inicio automático al iniciar sesión en Windows. Conserva la sesión abierta al desconectar RDP.')


def main():
    parser=argparse.ArgumentParser(description='Monitor OLFX de conexión, recursos y disponibilidad. Sin órdenes.')
    parser.add_argument('--install-task',action='store_true');parser.add_argument('--status',action='store_true')
    parser.add_argument('--samples',type=int,default=0,help='Número de muestras; 0 continúa hasta Ctrl+C')
    args=parser.parse_args()
    if args.status:
        value=read_json(ROOT/'latest.json')
        if not value:print('Todavía no hay muestras del monitor.');return
        print(json.dumps(value,ensure_ascii=False,indent=2))
        try:
            age=(datetime.now().astimezone()-datetime.fromisoformat(value['timestamp'])).total_seconds()
            print('Muestra de hace '+str(max(0,round(age)))+' segundos.')
            if age>20:print('El monitor no ha actualizado esta muestra recientemente.')
        except (KeyError,ValueError,TypeError):pass
        return
    if sys.platform!='win32':raise RuntimeError('Ejecuta el monitor en la VPS Windows con Python 3.12.')
    if RUNTIME.is_file() and Path(sys.executable).resolve()!=RUNTIME.resolve():
        os.execv(str(RUNTIME),[str(RUNTIME),str(Path(__file__).resolve()),*sys.argv[1:]])
    if args.install_task:install_task();return
    color=enable_color();resources=WindowsResources();resources.sample();stats=Stats();probe=Probe()
    try:
        with single_monitor():
            while args.samples<=0 or stats.samples<args.samples:
                started=time.monotonic();ms,error=probe.sample();stats.add(ms)
                row=dict(timestamp=datetime.now().astimezone().isoformat(timespec='seconds'),ping_ms=stats.current,quality=quality(stats.current),
                         **stats.summary(),**service_status(),**resources.sample(),route=probe.route,protocol=probe.protocol)
                try:write_history(row)
                except OSError:error='No se pudo guardar el historial; comprueba el espacio y los permisos.'
                display(row,stats,error,color)
                if args.samples>0 and stats.samples>=args.samples:break
                time.sleep(max(.2,5-(time.monotonic()-started)))
    finally:probe.close()


if __name__=='__main__':
    try:main()
    except KeyboardInterrupt:print('\nMonitor detenido. El servicio de copia conserva su tarea propia.')
    except (RuntimeError,OSError,subprocess.SubprocessError) as exc:
        print(str(exc) if isinstance(exc,RuntimeError) else 'No se pudo iniciar el monitor. Revisa los permisos locales.')
        if sys.stdin.isatty():
            try:input('Pulsa Enter para cerrar...')
            except EOFError:pass
        sys.exit(1)
