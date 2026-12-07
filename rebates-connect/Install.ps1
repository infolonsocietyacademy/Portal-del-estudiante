#Requires -RunAsAdministrator
$ErrorActionPreference = 'Stop'
$target = Join-Path $env:ProgramData 'OLFXRebatesConnect'
New-Item -ItemType Directory -Force -Path $target | Out-Null
# SID-based ACL works on Spanish and English Windows. Tokens never enter arguments.
icacls $target /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'No se pudieron restringir los permisos.' }
$python = (& py -3 -c 'import sys;print(sys.executable)').Trim()
if (-not (Test-Path $python)) { throw 'Instala Python 3.12 para todos los usuarios.' }
if ($python -match '\\Users\\') { throw 'La tarea SYSTEM requiere Python instalado para todos los usuarios (por ejemplo C:\Program Files\Python312).' }
Get-ScheduledTask -TaskName 'OLFX Rebates Connect' -ErrorAction SilentlyContinue | Stop-ScheduledTask
$agentPath = Join-Path $target 'olfx_rebates_connect.py'
Copy-Item (Join-Path $PSScriptRoot 'olfx_rebates_connect.py') $agentPath -Force
Copy-Item (Join-Path $PSScriptRoot 'browser_bridge.py') (Join-Path $target 'browser_bridge.py') -Force
Copy-Item (Join-Path $PSScriptRoot 'portal-public.json') (Join-Path $target 'portal-public.json') -Force
$extensionTarget = Join-Path $target 'browser-extension'
New-Item -ItemType Directory -Force -Path $extensionTarget | Out-Null
Copy-Item (Join-Path $PSScriptRoot 'browser-extension/*') $extensionTarget -Force
& $python $agentPath --setup
if ($LASTEXITCODE -ne 0) { throw 'La configuración no se completó; no se instaló la tarea.' }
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
