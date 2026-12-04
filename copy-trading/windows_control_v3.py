"""Windows task controls for V3. Automatic runs use pythonw, manual tools stay visible."""
from __future__ import annotations
import json
import os
from pathlib import Path
import sys
import time
from copy_bot import Blocked, atomic_json
from install_vps import TASK, powershell as _powershell, quote_ps

HOME=Path(os.environ.get('LOCALAPPDATA',str(Path.home())))
BASE=HOME/'OLFXCopyEngineV3'
DATA=HOME/'OLFXCopy'/'v3'


def powershell(script, phase):
    try:
        return _powershell(script,phase)
    except Blocked as exc:
        raise Blocked(str(exc).replace('Abre DIAGNOSTICO_VPS.cmd.','Abre VER_ESTADO_V3.py.')) from exc


def registration_script(base=BASE):
    pythonw=base/'venv'/'Scripts'/'pythonw.exe'
    entry=base/'app'/'background_v3.py'
    return f'''
$name={quote_ps(TASK)}
$current=[System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$action=New-ScheduledTaskAction -Execute {quote_ps(pythonw)} -Argument {quote_ps('"'+str(entry)+'"')} -WorkingDirectory {quote_ps(entry.parent)}
$logon=New-ScheduledTaskTrigger -AtLogOn -User $current
$retry=New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 1)
$principal=New-ScheduledTaskPrincipal -UserId $current -LogonType Interactive -RunLevel Limited
$settings=New-ScheduledTaskSettingsSet -StartWhenAvailable -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName $name -Action $action -Trigger @($logon,$retry) -Principal $principal -Settings $settings -Description 'OLFX V3: segundo plano sin consola; errores disponibles en VER_ESTADO_V3.py.' -Force | Out-Null
'''


def configure_background():
    if not (BASE/'venv'/'Scripts'/'pythonw.exe').is_file() or not (BASE/'app'/'background_v3.py').is_file():
        raise Blocked('Falta Python sin consola o el lanzador V3. Ejecuta primero la preparación del ZIP.')
    powershell(registration_script(),'configurar V3 en segundo plano')


def start_service():
    powershell(f'''Enable-ScheduledTask -TaskName {quote_ps(TASK)} | Out-Null
Start-ScheduledTask -TaskName {quote_ps(TASK)}''','iniciar V3 sin ventana')
    print('Inicio solicitado en segundo plano. La confirmación de conexión aparece en el portal.')
    if (DATA/'PAUSA_TOTAL.txt').exists():
        print('La pausa local sigue activa. Retírala con REANUDAR_LOCAL_V3.py cuando estés preparado.')


def pause():
    atomic_json(DATA/'PAUSA_TOTAL.txt',{'time':time.time(),'reason':'pausa local manual'})
    print('Pausa local aplicada. Un envío ya iniciado puede terminar.')


def stop_service():
    pause()
    powershell(f'''
$task=Get-ScheduledTask -ErrorAction Stop | Where-Object {{ $_.TaskName -eq {quote_ps(TASK)} -and $_.TaskPath -eq '\\' }}
if ($task) {{
 Disable-ScheduledTask -InputObject $task | Out-Null
 Stop-ScheduledTask -InputObject $task
}}
''','detener y desactivar el inicio automático de V3')
    print('Tarea V3 detenida y desactivada. INICIAR_V3.py vuelve a habilitarla.')


def resume_local():
    (DATA/'PAUSA_TOTAL.txt').unlink(missing_ok=True)
    print('Pausa local retirada. Sigue siendo necesario iniciar el grupo desde el portal y tener permiso vigente.')


def status():
    print('OLFX V3 — estado y últimos mensajes; esta ventana se abrió manualmente.')
    print('Pausa local:', 'ACTIVA' if (DATA/'PAUSA_TOTAL.txt').exists() else 'retirada')
    path=DATA/'service.json'
    if path.is_file():
        value=json.loads(path.read_text(encoding='utf-8'))
        age=time.time()-value.get('time',0)
        print('Último contacto del supervisor: hace',round(age,1),'segundos. Grupos:',value.get('groups',0))
    else:
        print('Todavía no hay confirmación del supervisor.')
    fatal=DATA/'last-background-error.json'
    if fatal.is_file():
        print('Último error guardado:',fatal.read_text(encoding='utf-8'))
    for name in ('v3-service.log','v3-background.log'):
        log=HOME/'OLFXCopy'/'logs'/name
        if log.is_file():
            print('\n'+name+' — últimas 20 líneas:')
            # Bound the read even when the rotating log is large.
            with log.open('rb') as stream:
                stream.seek(max(0,log.stat().st_size-16000))
                print('\n'.join(stream.read().decode('utf-8',errors='replace').splitlines()[-20:]))


def run(action):
    if sys.platform!='win32':
        raise Blocked('Este control requiere la VPS Windows con V3 instalado.')
    actions={'start':start_service,'pause':pause,'resume':resume_local,'stop':stop_service,'status':status}
    if action not in actions:
        raise Blocked('Acción de control desconocida')
    actions[action]()


def write_launchers(base=BASE):
    mappings={'INICIAR_V3.py':'start','PAUSAR_V3.py':'pause','REANUDAR_LOCAL_V3.py':'resume',
              'DETENER_V3.py':'stop','VER_ESTADO_V3.py':'status'}
    for name,action in mappings.items():
        code='''import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent/'app'))
try:
    from windows_control_v3 import run
    run('''+repr(action)+''')
except Exception as exc:
    print('ERROR:',str(exc))
finally:
    try:input('Pulsa Enter para cerrar...')
    except EOFError:pass
'''
        (base/name).write_text(code,encoding='utf-8')
