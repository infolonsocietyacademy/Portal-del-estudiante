"""Install V3 alongside the preserved legacy files. Never writes OLFXConnect settings."""
from __future__ import annotations
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time
import venv
from copy_bot import Blocked, atomic_json, exclusive
from local_runtime import request
from install_vps import powershell, quote_ps, registration_script, stop_script
from local_store import backup_sqlite
from managed_accounts import DATA, CONNECT, local_config

RUNTIME=('copy_bot.py','portal_agent.py','managed_accounts.py','copy_vps.py','windows_job.py',
         'connection_ping.py','portal_transport.py','install_vps.py','local_store.py','local_execution.py',
         'local_runtime.py','requirements.txt','scenario.py','config.example.json','validate_local_v3.py',
         'README_LOCAL_V3.md')
TASKS=('OLFX Copy VPS','OLFX Fast Backend')


def fingerprint_pairing():
    return {name:hashlib.sha256((CONNECT/name).read_bytes()).hexdigest() for name in ('settings.json','private_key.pem')}


def save_backup(destination):
    destination.mkdir(parents=True,exist_ok=False)
    for folder in ('states','demo_authorizations'):
        if (DATA/folder).exists():
            shutil.copytree(DATA/folder,destination/folder)
    for folder in ('OLFXCopyEngineManaged','OLFXFastBackend','OLFXCopyEngineV3'):
        source=DATA.parent/folder/'app'
        if source.exists():
            shutil.copytree(source,destination/folder/'app',ignore=shutil.ignore_patterns('__pycache__'))
    for source in (DATA/'v3').glob('*/*.sqlite'):
        target=destination/'v3'/source.parent.name/source.name
        target.parent.mkdir(parents=True,exist_ok=True)
        backup_sqlite(source,target)
    # Pairing is left in its original location; verify byte-for-byte preservation after install.
    atomic_json(destination/'pairing-sha256.json',fingerprint_pairing())


def old_processes_stopped():
    # Exact known application scripts only. The OLFX Connect statistics reader is excluded.
    scripts=[DATA.parent/'OLFXCopyEngineManaged'/'app'/'copy_vps.py',
             DATA.parent/'OLFXFastBackend'/'app'/'fast_backend.py',
             DATA.parent/'OLFXCopyEngineV3'/'app'/'local_runtime.py']
    literals=','.join(quote_ps(str(p)) for p in scripts)
    powershell(f'''
$known=@({literals})
$running=Get-CimInstance Win32_Process | Where-Object {{ $_.Name -in @('python.exe','pythonw.exe') }}
foreach ($p in $running) {{
 foreach ($script in $known) {{
  if ($p.CommandLine -and $p.CommandLine.IndexOf($script,[StringComparison]::OrdinalIgnoreCase) -ge 0) {{
   throw 'Existe un copiador anterior abierto. Ciérralo antes de instalar V3.'
  }}
 }}
}}
''','verificar que el copiador anterior terminó')


def install():
    if sys.platform!='win32' or sys.version_info[:2]!=(3,12) or sys.maxsize<2**32:
        raise Blocked('Ejecuta con Python 3.12 de 64 bits en tu VPS Windows actual')
    local=local_config();before=fingerprint_pairing();token=local['agent_token']
    roster=request(token,{'action':'agent-roster'})['groups']
    for item in roster:
        result=request(token,{'action':'agent-group','group_id':item['id']})
        if not result['group']['paused']:
            raise Blocked('Pausa todos los grupos en el portal antes de instalar V3')
    atomic_json(DATA/'v3'/'PAUSA_TOTAL.txt',{'reason':'instalación V3','time':time.time()})
    destination=DATA/'backups'/datetime.now(timezone.utc).strftime('v3-%Y%m%dT%H%M%S%fZ')
    destination.mkdir(parents=True,exist_ok=False)
    for task in TASKS:
        xml=destination/(task.replace(' ','_')+'.xml')
        powershell(f'''
$task=Get-ScheduledTask -ErrorAction Stop | Where-Object {{ $_.TaskName -eq {quote_ps(task)} -and $_.TaskPath -eq '\\' }}
if ($task) {{ Export-ScheduledTask -InputObject $task | Set-Content -LiteralPath {quote_ps(xml)} -Encoding Unicode }}
''','guardar la tarea anterior')
        powershell(stop_script(task),'detener la tarea de copia')
    # Locks are released by the OS after a crash. Never delete a lock or running state.
    old_processes_stopped()
    with exclusive(DATA/'managed-service.lock'),exclusive(DATA/'fast-backend.lock'):
        saved=destination/'data';save_backup(saved)
        base=DATA.parent/'OLFXCopyEngineV3';app=base/'app';app.mkdir(parents=True,exist_ok=True)
        for name in RUNTIME:
            shutil.copy2(Path(__file__).resolve().parent/name,app/name)
        python=base/'venv'/'Scripts'/'python.exe'
        if not python.is_file():
            venv.EnvBuilder(with_pip=True).create(base/'venv')
        subprocess.run([str(python),'-m','pip','install','--disable-pip-version-check','-r',str(app/'requirements.txt')],check=True)
        subprocess.run([str(python),str(app/'validate_local_v3.py'),'--simulation'],check=True)
        request(token,{'action':'agent-presence','worker_count':0})
        # Require the deployed V3 control-plane version, including before the first group exists.
        probe=request(token,{'action':'agent-local-capabilities'})
        if probe.get('version')!=3:
            raise Blocked('El backend todavía no confirma V3; no se habilita la tarea')
        if fingerprint_pairing()!=before:
            raise Blocked('La vinculación cambió durante la instalación; no se inicia V3')
        # Register as the existing Copy task; keep the old task XML available for rollback.
        # python.exe preserves the service console and useful error messages.
        script=registration_script(python,app/'local_runtime.py')
        # Keep initial installation paused locally and remotely, even when Windows restarts.
        powershell(script.replace('Start-ScheduledTask -TaskName $name',''), 'registrar V3 sin activarlo')
        for name,args in [('INICIAR_V3.py',[]),('PAUSAR_V3.py',['--pause']),('REANUDAR_LOCAL_V3.py',['--resume-local']),
                          ('MONITOR_V3.py',['--inspect']),('AUTORIZAR_DEMO_V3.py',['--authorize-demo'])]:
            code='import subprocess\nimport sys\ntry:\n    subprocess.run('+repr([str(python),str(app/'local_runtime.py'),*args])+',check=True)\nexcept Exception as exc:\n    print("ERROR:",type(exc).__name__)\nfinally:\n    input("Pulsa Enter para cerrar...")\n'
            (base/name).write_text(code,encoding='utf-8')
        print('V3 instalado y PAUSADO. Ejecución real bloqueada.')
        print('Copia de seguridad:',destination)
        print('Accesos Python:',base)
        print('Abre INICIAR_V3.py. Guarda un grupo en SIMULACIÓN en el portal y luego retira la pausa local con REANUDAR_LOCAL_V3.py.')
        print('Antes de DEMO: autoriza la receptora y ejecuta la lista de pruebas de README_LOCAL_V3.md.')
        print('La latencia inferior a 100 ms solo se confirmará con mediciones de esta VPS.')


if __name__=='__main__':
    try:
        install()
    except Exception as exc:
        print('ERROR:',str(exc) if isinstance(exc,Blocked) else type(exc).__name__)
        print('V3 queda pausado. No borres claves, estados ni terminales. Revisa la copia de seguridad.')
        sys.exit(1)
