#Requires -RunAsAdministrator
$ErrorActionPreference = 'Stop'
function Get-OLFXPrivatePython {
    param([Parameter(Mandatory=$true)][string]$Target)
    if (-not [Environment]::Is64BitOperatingSystem) { throw 'Este paquete requiere Windows de 64 bits.' }
    $runtime = Join-Path $Target 'runtime\python-3.13.17'
    $pythonExe = Join-Path $runtime 'python.exe'
    if (-not (Test-Path -LiteralPath $pythonExe)) {
        Write-Host 'Preparando Python independiente para OLFX Rebates Connect...'
        $runtimeParent = Split-Path $runtime
        New-Item -ItemType Directory -Force -Path $runtimeParent | Out-Null
        $stage = Join-Path $runtimeParent ([IO.Path]::GetRandomFileName())
        New-Item -ItemType Directory -Path $stage | Out-Null
        $archive = Join-Path $stage 'python.zip'
        $unpacked = Join-Path $stage 'python'
        try {
            [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
            Invoke-WebRequest -UseBasicParsing -Uri 'https://www.python.org/ftp/python/3.13.17/python-3.13.17-embeddable-amd64.zip' -OutFile $archive
            $expectedHash = '0ba1ee4bfcbdc3a559d27e2e9ce76d04a7839947a23f46375872c755c0d463b8'
            if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant() -ne $expectedHash) {
                throw 'La descarga de Python no coincide con el SHA256 oficial. No se ejecutara.'
            }
            Expand-Archive -LiteralPath $archive -DestinationPath $unpacked
            if (Test-Path -LiteralPath $runtime) { throw 'Hay una copia incompleta del runtime. Revisar la carpeta runtime antes de continuar.' }
            Move-Item -LiteralPath $unpacked -Destination $runtime
        } finally {
            Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue
        }
    }
    # Explicit module paths: no launcher, PATH, site-packages or user Python changes.
    $pth = Join-Path $runtime 'python313._pth'
    [IO.File]::WriteAllLines($pth, [string[]]@('python313.zip', '.', $Target), [Text.UTF8Encoding]::new($false))
    $probe = & $pythonExe -c 'import sys,ctypes,ssl,sqlite3,urllib.request; assert sys.version_info[:3] == (3,13,17); print(sys.executable)'
    if ($LASTEXITCODE -ne 0) { throw 'Python privado no pudo cargar sus modulos. La tarea no se instalara.' }
    if (-not (Test-Path -LiteralPath (Join-Path $runtime 'pythonw.exe'))) { throw 'Falta pythonw.exe en el runtime privado.' }
    return $pythonExe
}
$target = Join-Path $env:ProgramData 'OLFXRebatesConnect'
New-Item -ItemType Directory -Force -Path $target | Out-Null
# SID-based ACL works on Spanish and English Windows. Tokens never enter arguments.
icacls $target /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'No se pudieron restringir los permisos.' }
$python = Get-OLFXPrivatePython -Target $target
Get-ScheduledTask -TaskName 'OLFX Rebates Connect' -ErrorAction SilentlyContinue | Stop-ScheduledTask
$agentPath = Join-Path $target 'olfx_rebates_connect.py'
Copy-Item (Join-Path $PSScriptRoot 'olfx_rebates_connect.py') $agentPath -Force
Copy-Item (Join-Path $PSScriptRoot 'browser_bridge.py') (Join-Path $target 'browser_bridge.py') -Force
Copy-Item (Join-Path $PSScriptRoot 'portal-public.json') (Join-Path $target 'portal-public.json') -Force
$extensionTarget = Join-Path $target 'browser-extension'
New-Item -ItemType Directory -Force -Path $extensionTarget | Out-Null
Copy-Item (Join-Path $PSScriptRoot 'browser-extension/*') $extensionTarget -Force
& $python -c 'import browser_bridge'
if ($LASTEXITCODE -ne 0) { throw 'No se pudo cargar el puente local; revisar la copia de archivos.' }
$reuseSession = (Test-Path (Join-Path $target 'session.dpapi')) -and (Test-Path (Join-Path $target 'local-bridge.dpapi'))
if ($reuseSession) {
    & $python $agentPath --verify-setup
    $reuseSession = $LASTEXITCODE -eq 0
}
if (-not $reuseSession) {
    & $python $agentPath --setup
    if ($LASTEXITCODE -ne 0) { throw 'La configuracion no se completo; no se instalo la tarea.' }
}
$pythonw = Join-Path (Split-Path $python) 'pythonw.exe'
if (-not (Test-Path $pythonw)) { throw 'No se encontró pythonw.exe.' }
$action = New-ScheduledTaskAction -Execute $pythonw -Argument ('"' + $agentPath + '"') -WorkingDirectory $target
$trigger = New-ScheduledTaskTrigger -AtStartup
$settings = New-ScheduledTaskSettingsSet -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -StartWhenAvailable
Register-ScheduledTask -TaskName 'OLFX Rebates Connect' -Action $action -Trigger $trigger -Settings $settings -User 'SYSTEM' -RunLevel Highest -Force | Out-Null
Start-ScheduledTask -TaskName 'OLFX Rebates Connect'
Write-Host 'Servicio instalado. Carga la extensión en Edge o Chrome desde esta carpeta:'
Write-Host $extensionTarget
Start-Process explorer.exe $extensionTarget
Write-Host 'En edge://extensions activa Modo desarrollador > Cargar desempaquetada > selecciona esa carpeta. Luego recarga Axi en la VPS.'
