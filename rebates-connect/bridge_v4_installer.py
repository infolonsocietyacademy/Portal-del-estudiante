"""OLFX Rebates Bridge V4. Execute with Python on Windows as Administrator.
One installer replaces legacy rebates bridges, reuses the existing encrypted Portal
session, and opens only Axi. --login reopens Axi; --monitor follows real logs.
Trading OLFX Connect, Copy Engine and Charts are never stopped or modified.
"""
import argparse
import base64
import ctypes
import json
import os
from pathlib import Path
import subprocess
import sys
import zlib

PAYLOAD = '__EMBEDDED_PAYLOAD__'
ROOT=Path(os.environ.get('PROGRAMDATA',r'C:\ProgramData'))/'OLFXRebatesConnect'


def powershell(source):
    subprocess.run(['powershell.exe','-NoProfile','-NonInteractive','-Command',source],check=True)


def install(login=True):
    if not ctypes.windll.shell32.IsUserAnAdmin():
        parameters=subprocess.list2cmdline([str(Path(__file__).resolve()),'--install']+([] if login else ['--no-login']))
        result=ctypes.windll.shell32.ShellExecuteW(None,'runas',sys.executable,parameters,None,1)
        if result<=32:raise RuntimeError('Windows no autorizó la instalación elevada de Rebates V4.')
        return
    if not (ROOT/'session.dpapi').exists() or not (ROOT/'local-bridge.dpapi').exists():
        raise RuntimeError('No se encontró la sesión cifrada del servicio OLFX Rebates Connect existente. No se inventará una conexión ni se pedirán contraseñas aquí.')
    resources=json.loads(zlib.decompress(base64.b64decode(PAYLOAD)))
    # Dedicated venv: never replace the Python or packages used by trading services.
    runtime=ROOT/'bridge-v4-venv'
    python=runtime/'Scripts'/'python.exe'
    if not python.exists():subprocess.run([sys.executable,'-m','venv',str(runtime)],check=True)
    subprocess.run([str(python),'-m','pip','install','--disable-pip-version-check','playwright==1.56.0'],check=True)
    backup=ROOT/'v4-previous-files'
    backup.mkdir(exist_ok=True)
    # Stop/disable only known legacy rebates tasks and their Python processes.
    # Task objects are backed up so a failed update can restore them.
    stop=r'''
$ErrorActionPreference='Stop'
$root=Join-Path $env:ProgramData 'OLFXRebatesConnect'
$old=@(Get-ScheduledTask | Where-Object { $_.TaskName -eq 'OLFX Rebates Connect' -or $_.TaskName -eq 'OLFX Rebates Bridge V4' -or $_.TaskName -match '^OLFX.*Rebates.*(Bridge|V[123])' -or ($_.Actions.Arguments -match 'OLFX_Rebates_Bridge_V[123]|OLFXRebatesConnect[\\/]+bridge-v2') })
$old | ForEach-Object { [pscustomobject]@{Name=$_.TaskName;Path=$_.TaskPath;Xml=(Export-ScheduledTask -TaskName $_.TaskName -TaskPath $_.TaskPath)} } | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $root 'v4-previous-files\tasks.json') -Encoding UTF8
$old | Stop-ScheduledTask
$old | Disable-ScheduledTask | Out-Null
Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^python(w)?\.exe$' -and $_.CommandLine -match 'OLFX_Rebates_Bridge_V[123]|OLFXRebatesConnect[\\/]+bridge-v2|browser_v4\.py' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'msedge.exe' -and $_.CommandLine -match 'OLFXRebatesConnect[\\/]+bridge-v2[\\/]+edge-profile' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
'''
    powershell(stop)
    old_files={}
    try:
        for name,content in resources.items():
            path=ROOT/name
            old_files[name]=path.read_bytes() if path.exists() else None
            if old_files[name] is not None:
                saved=backup/name;saved.parent.mkdir(parents=True,exist_ok=True);saved.write_bytes(old_files[name])
            path.parent.mkdir(parents=True,exist_ok=True)
            path.write_text(content,encoding='utf-8')
        # Check auth only after the former service stopped; never rotate its token concurrently.
        subprocess.run([str(python),str(ROOT/'olfx_rebates_connect.py'),'--verify-setup'],check=True)
        powershell(r'''
$ErrorActionPreference='Stop'
$root=Join-Path $env:ProgramData 'OLFXRebatesConnect'
$python=Join-Path $root 'bridge-v4-venv\Scripts\pythonw.exe'
$service=New-ScheduledTaskAction -Execute $python -Argument ('"'+(Join-Path $root 'olfx_rebates_connect.py')+'"') -WorkingDirectory $root
$settings=New-ScheduledTaskSettingsSet -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -StartWhenAvailable
Register-ScheduledTask -TaskName 'OLFX Rebates Connect' -Action $service -Trigger (New-ScheduledTaskTrigger -AtStartup) -Settings $settings -User 'SYSTEM' -RunLevel Highest -Force | Out-Null
Start-ScheduledTask -TaskName 'OLFX Rebates Connect'
$user=[Security.Principal.WindowsIdentity]::GetCurrent().Name
$browser=New-ScheduledTaskAction -Execute $python -Argument ('"'+(Join-Path $root 'browser_v4.py')+'"') -WorkingDirectory $root
$principal=New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Highest
Register-ScheduledTask -TaskName 'OLFX Rebates Bridge V4' -Action $browser -Trigger (New-ScheduledTaskTrigger -AtLogOn -User $user) -Settings $settings -Principal $principal -Force | Out-Null
''')
    except Exception:
        for name,value in old_files.items():
            path=ROOT/name
            if value is None:path.unlink(missing_ok=True)
            else:path.write_bytes(value)
        powershell(r'''
$root=Join-Path $env:ProgramData 'OLFXRebatesConnect'
Get-ScheduledTask -TaskName 'OLFX Rebates Bridge V4','OLFX Rebates Connect' -ErrorAction SilentlyContinue | Stop-ScheduledTask
$items=Get-Content -LiteralPath (Join-Path $root 'v4-previous-files\tasks.json') -Raw | ConvertFrom-Json
$items | ForEach-Object { Register-ScheduledTask -TaskName $_.Name -TaskPath $_.Path -Xml $_.Xml -Force | Out-Null; Start-ScheduledTask -TaskName $_.Name -TaskPath $_.Path }
''')
        raise
    # Retain this exact installer for --login and --monitor. No download is needed later.
    target=ROOT/'OLFX_Rebates_Bridge_V4.py'
    if Path(__file__).resolve()!=target.resolve():target.write_bytes(Path(__file__).read_bytes())
    if login:
        print('Entra a Axi en Edge. Puedes consultar Settled Rebates. Cierra esa ventana al terminar; V4 continuará en segundo plano.',flush=True)
        subprocess.run([str(python),str(ROOT/'browser_v4.py'),'--login'],check=False)
    powershell("Start-ScheduledTask -TaskName 'OLFX Rebates Bridge V4'")
    print('V4 instalado. Los Bridges anteriores de rebates quedan desactivados. Fechas y autorización se gestionan en Portal Admin.',flush=True)
    print('Estado real: python "'+str(target)+'" --monitor',flush=True)


def main():
    parser=argparse.ArgumentParser(description='Instalador único OLFX Rebates Bridge V4')
    parser.add_argument('--install',action='store_true');parser.add_argument('--login',action='store_true');parser.add_argument('--monitor',action='store_true');parser.add_argument('--no-login',action='store_true')
    args=parser.parse_args()
    if os.name!='nt':raise RuntimeError('Instala este archivo en la VPS Windows, no en Linux.')
    if (args.login or args.monitor) and not ctypes.windll.shell32.IsUserAnAdmin():
        result=ctypes.windll.shell32.ShellExecuteW(None,'runas',sys.executable,subprocess.list2cmdline([str(Path(__file__).resolve())]+sys.argv[1:]),None,1)
        if result<=32:raise RuntimeError('Windows no autorizó abrir el control de V4.')
        return
    python=ROOT/'bridge-v4-venv'/'Scripts'/'python.exe'
    if args.monitor:
        subprocess.run([str(python),str(ROOT/'browser_v4.py'),'--monitor'],check=True)
    elif args.login:
        powershell("Stop-ScheduledTask -TaskName 'OLFX Rebates Bridge V4' -ErrorAction SilentlyContinue")
        try:subprocess.run([str(python),str(ROOT/'browser_v4.py'),'--login'],check=True)
        finally:powershell("Start-ScheduledTask -TaskName 'OLFX Rebates Bridge V4'")
    else:install(not args.no_login)

if __name__=='__main__':
    try:main()
    except KeyboardInterrupt:pass
    except Exception as exc:
        print('V4 no se pudo completar: '+str(exc),file=sys.stderr)
        sys.exit(1)
