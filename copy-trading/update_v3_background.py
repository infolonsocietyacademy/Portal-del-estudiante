"""Upgrade an installed V3 from the ZIP, preserving pairing and SQLite journals."""
from __future__ import annotations
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys
from copy_bot import Blocked, atomic_json, exclusive
from install_vps import quote_ps
from windows_control_v3 import BASE, HOME, configure_background, start_service, write_launchers, powershell


def sha(path):
    return hashlib.sha256(path.read_text(encoding='utf-8-sig').encode('utf-8')).hexdigest()


def validate_package(source):
    manifest=json.loads((source.parent/'MANIFIESTO.json').read_text(encoding='utf-8'))
    files=manifest['runtime']
    if not isinstance(files,dict) or not files or len(files)>40:
        raise Blocked('Manifiesto de actualización inválido')
    for name,digest in files.items():
        if Path(name).name!=name or '/' in name or '\\' in name or not isinstance(digest,str):
            raise Blocked('Nombre de archivo inválido en el paquete')
        path=source/name
        if not path.is_file() or sha(path)!=digest:
            raise Blocked('El paquete está incompleto o fue modificado. Extrae de nuevo el ZIP completo.')
        if path.suffix=='.py':
            compile(path.read_text(encoding='utf-8-sig'),str(path),'exec')
    return manifest


def task_stop_script(backup):
    scripts=[BASE/'app'/'local_runtime.py',BASE/'app'/'background_v3.py',
             HOME/'OLFXCopyEngineManaged'/'app'/'copy_vps.py',HOME/'OLFXFastBackend'/'app'/'fast_backend.py']
    known=','.join(quote_ps(str(p)) for p in scripts)
    return f'''
$names=@('OLFX Copy VPS','OLFX Fast Backend')
foreach ($name in $names) {{
 $task=Get-ScheduledTask -ErrorAction Stop | Where-Object {{ $_.TaskName -eq $name -and $_.TaskPath -eq '\\' }}
 if ($task) {{
  $file=Join-Path {quote_ps(backup)} ($name.Replace(' ','_')+'.xml')
  Export-ScheduledTask -InputObject $task | Set-Content -LiteralPath $file -Encoding Unicode
  Disable-ScheduledTask -InputObject $task | Out-Null
  Stop-ScheduledTask -InputObject $task
 }}
}}
Start-Sleep -Seconds 2
$known=@({known})
Get-CimInstance Win32_Process | Where-Object {{ $_.Name -in @('python.exe','pythonw.exe') }} | ForEach-Object {{
 $p=$_
 foreach ($script in $known) {{
  if ($p.CommandLine -and $p.CommandLine.IndexOf($script,[StringComparison]::OrdinalIgnoreCase) -ge 0) {{
   Stop-Process -Id $p.ProcessId -Force -ErrorAction Stop
   break
  }}
 }}
}}
Start-Sleep -Seconds 1
'''


def write_manual_tools():
    python=BASE/'venv'/'Scripts'/'python.exe'
    app=BASE/'app'
    commands={'MONITOR_V3.py':[str(app/'local_runtime.py'),'--inspect'],
              'AUTORIZAR_DEMO_V3.py':[str(app/'local_runtime.py'),'--authorize-demo'],
              'SIMULAR_V3.py':[str(app/'validate_local_v3.py'),'--simulation','--output',str(BASE/'simulation-v3.json')],
              'VALIDAR_DEMO_V3.py':[str(app/'validate_local_v3.py'),'--demo-verify','--output',str(BASE/'demo-validation.json')]}
    for name,args in commands.items():
        code='import subprocess\ntry:\n    subprocess.run('+repr([str(python),*args])+',check=True)\nexcept Exception as exc:\n    print("ERROR:",type(exc).__name__)\nfinally:\n    try:input("Pulsa Enter para cerrar...")\n    except EOFError:pass\n'
        (BASE/name).write_text(code,encoding='utf-8')


def update(source=None):
    if sys.platform!='win32':
        raise Blocked('Ejecuta esta preparación en la VPS Windows con el mismo usuario de OLFX Connect.')
    source=Path(source or Path(__file__).resolve().parent)
    manifest=validate_package(source)
    runtime=BASE/'app'/'local_runtime.py'
    if not runtime.is_file():
        raise Blocked('V3 todavía no está instalado. Ejecuta INSTALAR_V3.py, incluido en el ZIP.')
    if sha(runtime) not in manifest['upgrade_from_runtime_sha256']:
        raise Blocked('La instalación contiene una versión no reconocida. Se conserva intacta; no se detuvieron tareas.')
    if not (BASE/'venv'/'Scripts'/'pythonw.exe').is_file():
        raise Blocked('Falta pythonw.exe en el entorno V3. Usa INSTALAR_V3.py para repararlo.')
    connect=HOME/'OLFXConnect'
    pairing={name:hashlib.sha256((connect/name).read_bytes()).hexdigest() for name in ('settings.json','private_key.pem')}
    data=HOME/'OLFXCopy'
    atomic_json(data/'v3'/'PAUSA_TOTAL.txt',{'time':datetime.now(timezone.utc).timestamp(),'reason':'actualización V3 sin ventanas'})
    backup=data/'backups'/datetime.now(timezone.utc).strftime('v3-background-%Y%m%dT%H%M%S%fZ')
    backup.mkdir(parents=True,exist_ok=False)
    print('Guardando la tarea anterior y deteniendo únicamente los copiadores OLFX conocidos...')
    powershell(task_stop_script(backup),'preparar el cambio a segundo plano')
    with exclusive(data/'managed-service.lock'):
        shutil.copytree(BASE/'app',backup/'app',ignore=shutil.ignore_patterns('__pycache__'))
        if (data/'states').exists():
            shutil.copytree(data/'states',backup/'states')
        for original in (data/'v3').glob('*/*.sqlite'):
            destination=backup/'v3'/original.parent.name/original.name
            destination.parent.mkdir(parents=True,exist_ok=True)
            with sqlite3.connect(original) as incoming,sqlite3.connect(destination) as outgoing:
                incoming.backup(outgoing)
        for name in manifest['runtime']:
            shutil.copy2(source/name,BASE/'app'/name)
        configure_background()
        write_launchers();write_manual_tools()
        if pairing!={name:hashlib.sha256((connect/name).read_bytes()).hexdigest() for name in pairing}:
            raise Blocked('El emparejamiento cambió durante la actualización. V3 permanece pausado.')
    start_service()
    print('V3 actualizado: inicio y reinicios automáticos SIN ventana de consola.')
    print('Pausa local conservada. Retírala cuando estés preparado para la simulación.')
    print('Respaldo:',backup)
    print('Estado y errores: VER_ESTADO_V3.py. Detener y desactivar reinicios: DETENER_V3.py.')
    print('Los errores se guardan en archivos; las herramientas abiertas manualmente conservan la consola.')
