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
