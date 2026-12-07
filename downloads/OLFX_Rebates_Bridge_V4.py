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

PAYLOAD = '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'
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
