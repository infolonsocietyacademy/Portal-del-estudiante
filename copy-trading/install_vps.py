"""One-time Windows installer; reuses the existing OLFX Connect pairing."""
from __future__ import annotations
import base64
import json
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
RUNTIME=('copy_bot.py','portal_agent.py','managed_accounts.py','copy_vps.py','windows_job.py','connection_ping.py','portal_transport.py','requirements.txt')


def quote_ps(value):
    return "'"+str(value).replace("'","''")+"'"


def stop_script(task=TASK):
    # A missing task is expected on the first installation, not a failure.
    # Enumerate first: a failed name lookup can leave PowerShell's exit code at 1
    # even with SilentlyContinue.
    return f"""
$name={quote_ps(task)}
$task=Get-ScheduledTask -ErrorAction Stop | Where-Object {{ $_.TaskName -eq $name -and $_.TaskPath -eq '\\' }}
if ($task) {{
    Stop-ScheduledTask -InputObject $task -ErrorAction Stop
    Start-Sleep -Seconds 2
}}
"""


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


def powershell(script, phase='preparar la tarea'):
    # Send one complete Unicode script instead of the interactive stdin parser.
    # Explicit success/failure codes also make an absent old task a success.
    wrapped="""
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
[Console]::OutputEncoding=New-Object System.Text.UTF8Encoding($false)
try {
"""+script+"""
    exit 0
} catch {
    $detail=[ordered]@{
        code=$_.Exception.HResult
        category=[string]$_.CategoryInfo.Category
        id=[string]$_.FullyQualifiedErrorId
    }
    Write-Output ('OLFX_TASK_ERROR:' + ($detail | ConvertTo-Json -Compress))
    exit 1
}
"""
    encoded=base64.b64encode(wrapped.encode('utf-16le')).decode('ascii')
    try:
        result=subprocess.run(['powershell.exe','-NoProfile','-NonInteractive','-EncodedCommand',encoded],
                              text=True,encoding='utf-8',errors='replace',capture_output=True,timeout=90)
    except (OSError,subprocess.TimeoutExpired) as exc:
        raise Blocked(f'No se pudo {phase}: PowerShell no respondió. Abre DIAGNOSTICO_VPS.cmd.') from exc
    if result.returncode:
        # Only allow structured identifiers; never echo stderr or command lines.
        detail=f'salida {result.returncode}'
        for line in result.stdout.splitlines():
            if line.startswith('OLFX_TASK_ERROR:'):
                try:
                    error=json.loads(line.split(':',1)[1])
                    code=int(error['code']) & 0xffffffff
                    category=str(error['category'])
                    if category.isascii() and category.isalpha():
                        detail=f'código 0x{code:08X}, {category}'
                except (ValueError,TypeError,KeyError):
                    pass
        raise Blocked(f'Windows no pudo {phase} ({detail}). Abre DIAGNOSTICO_VPS.cmd. Conserva la vinculación de OLFX Connect.')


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
    print('Comprobando si existe una instalación anterior de OLFX Copy...')
    powershell(stop_script(), 'detener la tarea anterior')
    for name in RUNTIME:
        shutil.copy2(Path(__file__).resolve().parent/name,app/name)
    python=env/'Scripts'/'python.exe'
    if not python.is_file():
        print('Preparando el entorno Python de OLFX Copy...')
        venv.EnvBuilder(with_pip=True).create(env)
    subprocess.run([str(python),'-m','pip','install','--disable-pip-version-check','-r',str(app/'requirements.txt')],check=True)
    print('Comparando rutas de conexión desde esta VPS...')
    subprocess.run([str(python),str(app/'copy_vps.py'),'--optimize-network'],check=True)
    print('Comprobando la vinculación original y el servidor de copia...')
    subprocess.run([str(python),str(app/'copy_vps.py'),'--diagnostic'],check=True)
    started=time.time()
    pythonw=env/'Scripts'/'pythonw.exe'
    print('Registrando e iniciando la tarea OLFX Copy VPS...')
    powershell(registration_script(pythonw if pythonw.is_file() else python,app/'copy_vps.py'), 'registrar o iniciar la tarea')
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
