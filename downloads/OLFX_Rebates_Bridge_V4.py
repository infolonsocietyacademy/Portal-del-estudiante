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
