# OLFX Connect - Parallel Sync capacity preflight (read-only)
# Does not launch terminals, change credentials, restart services or execute trades.
[CmdletBinding()]
param([ValidateRange(5,120)][int]$Seconds=20,[ValidateRange(1,2)][int]$AdditionalReaders=1)
$ErrorActionPreference='Stop'
$axiPath=Join-Path $env:ProgramFiles 'Axi MetaTrader 5 Terminal\terminal64.exe'
$axiPath=[System.IO.Path]::GetFullPath($axiPath)
$samples=@()
for($i=0;$i -lt $Seconds;$i++){
    $os=Get-CimInstance Win32_OperatingSystem
    $terminals=@(Get-Process -Name terminal64 -ErrorAction SilentlyContinue | Where-Object {try{$_.Path -and [String]::Equals($_.Path,$axiPath,[StringComparison]::OrdinalIgnoreCase)}catch{$false}})
    $python=@(Get-Process -Name python,pythonw -ErrorAction SilentlyContinue)
    $terminalPrivate=($terminals | Measure-Object PrivateMemorySize64 -Sum).Sum
    $pythonPrivate=($python | Measure-Object PrivateMemorySize64 -Sum).Sum
    $samples += [pscustomobject]@{
        TotalMB=[math]::Round($os.TotalVisibleMemorySize/1024)
        FreeMB=[math]::Round($os.FreePhysicalMemory/1024)
        TerminalCount=$terminals.Count
        TerminalPrivateMB=[math]::Round([double]$terminalPrivate/1MB)
        AllPythonPrivateMB=[math]::Round([double]$pythonPrivate/1MB)
        SessionCount=@($terminals | Select-Object -ExpandProperty SessionId -Unique).Count
    }
    if($i+1 -lt $Seconds){Start-Sleep -Seconds 1}
}
$total=$samples[0].TotalMB
$minFree=($samples | Measure-Object FreeMB -Minimum).Minimum
$terminalPeak=($samples | Measure-Object TerminalPrivateMB -Maximum).Maximum
$pythonPeak=($samples | Measure-Object AllPythonPrivateMB -Maximum).Maximum
$single=@($samples | Where-Object {$_.TerminalCount -eq 1}).Count -eq $samples.Count
# Conservative screening estimate: one observed terminal plus all Python
# private bytes as an upper proxy for reader overhead, plus 256 MB margin.
$extraPerReader=[math]::Max(512,$terminalPeak+$pythonPeak+256)
$reserve=[math]::Max(1536,[math]::Ceiling($total*0.25))
$projectedFree=$minFree-$AdditionalReaders*$extraPerReader
$result=if(-not $single){'INCONCLUSIVE: expected one observable official Axi terminal'}elseif($projectedFree -lt $reserve){'HOLD: insufficient estimated RAM reserve'}else{'PASS: RAM screening only; terminal isolation and actual parallel load still require validation'}
[pscustomobject]@{
    Mode='READ ONLY - capacity screening, not a parallel deployment'
    Samples=$samples.Count
    TotalRAM_MB=$total
    MinimumAvailableRAM_MB=$minFree
    PeakAxiPrivateMemory_MB=$terminalPeak
    PeakAllPythonPrivateMemory_MB=$pythonPeak
    MaximumOfficialAxiProcesses=($samples | Measure-Object TerminalCount -Maximum).Maximum
    MaximumAxiWindowsSessions=($samples | Measure-Object SessionCount -Maximum).Maximum
    AdditionalReaders=$AdditionalReaders
    EstimatedExtraPerReader_MB=$extraPerReader
    ProjectedAvailableRAM_MB=$projectedFree
    RequiredReserve_MB=$reserve
    Result=$result
} | Format-List
# Do not treat a PASS as proof of IPC or login isolation. Never share a mutable
# MT5 terminal between workers. Keep the production reader authoritative.
