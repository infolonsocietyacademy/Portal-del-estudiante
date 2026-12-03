"""One-time Windows installer; reuses the existing OLFX Connect pairing."""
from __future__ import annotations
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time
import venv
from managed_accounts import DATA, local_config
from copy_bot import Blocked

TASK='OLFX Copy VPS'
RUNTIME=('copy_bot.py','portal_agent.py','managed_accounts.py','copy_vps.py','windows_job.py','requirements.txt')


def quote_ps(value):
    return "'"+str(value).replace("'","''")+"'"


def registration_script(python, script):
    # Interactive session is intentional: MT5 needs the Windows user's desktop.
    return f"""
$ErrorActionPreference='Stop'
$name={quote_ps(TASK)}
$current=[System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$action=New-ScheduledTaskAction -Execute {quote_ps(python)} -Argument {quote_ps('"'+str(script)+'"')} -WorkingDirectory {quote_ps(script.parent)}
$logon=New-ScheduledTaskTrigger -AtLogOn -User $current
$retry=New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 1)
$principal=New-ScheduledTaskPrincipal -UserId $current -LogonType Interactive -RunLevel Limited
$settings=New-ScheduledTaskSettingsSet -StartWhenAvailable -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName $name -Action $action -Trigger @($logon,$retry) -Principal $principal -Settings $settings -Description 'OLFX Copy: conexiones MT5 administradas, reinicio y recuperación; simulación/demo.' -Force | Out-Null
Start-ScheduledTask -TaskName $name
Write-Output 'Tarea OLFX registrada e iniciada.'
"""


def powershell(script):
    result=subprocess.run(['powershell.exe','-NoProfile','-NonInteractive','-Command','-'],input=script,text=True,capture_output=True)
    if result.returncode:
        # Do not emit arbitrary environment or task command lines.
        raise Blocked('Windows no pudo registrar o iniciar la tarea. Ejecuta el instalador con el mismo usuario que usa OLFX Connect.')


def install():
    if sys.platform!='win32' or sys.version_info[:2]!=(3,12):
        raise Blocked('Ejecuta este instalador con Python 3.12 de 64 bits en la VPS Windows')
    if sys.maxsize<2**32:
        raise Blocked('Se requiere Python de 64 bits')
    local_config()
    base=Path(os.environ['LOCALAPPDATA'])/'OLFXCopyEngineManaged'
    app=base/'app';env=base/'venv'
    app.mkdir(parents=True,exist_ok=True)
    # Stop only this installer's existing task. Never stop the statistics reader.
    powershell(f"$t=Get-ScheduledTask -TaskName {quote_ps(TASK)} -ErrorAction SilentlyContinue; if($t){{Stop-ScheduledTask -TaskName {quote_ps(TASK)}; Start-Sleep -Seconds 2}}")
    for name in RUNTIME:
        shutil.copy2(Path(__file__).resolve().parent/name,app/name)
    python=env/'Scripts'/'python.exe'
    if not python.is_file():
        print('Preparando el entorno Python de OLFX Copy...')
        venv.EnvBuilder(with_pip=True).create(env)
    subprocess.run([str(python),'-m','pip','install','--disable-pip-version-check','-r',str(app/'requirements.txt')],check=True)
    print('Comprobando la vinculación original y el servidor de copia...')
    subprocess.run([str(python),str(app/'copy_vps.py'),'--diagnostic'],check=True)
    started=time.time()
    pythonw=env/'Scripts'/'pythonw.exe'
    powershell(registration_script(pythonw if pythonw.is_file() else python,app/'copy_vps.py'))
    import json
    for _ in range(20):
        try:
            status=json.loads((DATA/'service-status.json').read_text())
            if status.get('last_contact',0)>=started:
                print('OK: servicio OLFX activo, conectado y supervisado por Windows.')
                print('Ya puedes cerrar esta ventana y desconectar Escritorio Remoto.')
                print('No cierres la sesión de Windows. Después de un reinicio, inicia sesión una vez.')
                print('Las cuentas se seleccionan desde Copy Trade en el portal. No se solicitan rutas.')
                return
        except (OSError,ValueError):
            pass
        time.sleep(2)
    raise Blocked('La tarea se instaló, pero aún no confirmó conexión. Abre DIAGNOSTICO_VPS.cmd antes de volver a instalar.')


if __name__=='__main__':
    try:install()
    except (Blocked,subprocess.CalledProcessError) as exc:
        print(str(exc) if isinstance(exc,Blocked) else 'No se pudieron completar las dependencias o la comprobación. Revisa la conexión de la VPS.')
        sys.exit(1)
