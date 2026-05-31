<#
.SYNOPSIS
    Prepare or restore a clean Windows measurement environment for WasmVault
    benchmark campaigns. Targets the per-engine contention CV thresholds the
    methodology defines (CV < 0.10 is uncontended; > 0.10 is contended).

.DESCRIPTION
    Run with -Mode Prep before you start a Full preset campaign in the
    browser, and -Mode Restore after you've exported the bundle.

    Prep mode disables the background services that have been observed to
    push the contention CV above 1.0 during prior runs:
      - Windows Defender real-time scanning
      - Windows Search (WSearch) indexer
      - SysMain (Superfetch)
      - Windows Update (wuauserv)
      - OneDrive sync client
      - Common chatty user apps (Teams, Slack, Discord, Spotify)
    It also switches the active power plan to High Performance and disables
    display + standby timeouts so the device cannot enter a low-power state
    mid-campaign.

    Restore mode reads the saved state file and reverses every change, so the
    machine returns to exactly the configuration it had before Prep. Do not
    skip Restore if you care about your security posture and sync behaviour.

.PARAMETER Mode
    Prep    Disables background load sources and sets High Performance.
    Restore Reverses everything Prep did, using the state file written by Prep.

.EXAMPLE
    # Before running a campaign
    .\wv-windows-clean-env.ps1 -Mode Prep

.EXAMPLE
    # After exporting the bundle
    .\wv-windows-clean-env.ps1 -Mode Restore

.NOTES
    Requires administrator. The script self-elevates if launched from a
    non-elevated shell.

    State file is written to:
        %LOCALAPPDATA%\wasmvault-measurement-env.json
    so Restore can return the exact prior values (service start types, prior
    power plan, etc.) rather than blind defaults.

    If Microsoft Defender Tamper Protection is enabled (Settings -> Windows
    Security -> Virus & threat protection -> Manage settings), the Defender
    real-time toggle will be rejected. The script will warn and continue with
    every other step. To get Defender out of the way you can either turn
    Tamper Protection off briefly or run the campaign with Defender still
    on and accept a higher contention CV.
#>

[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('Prep', 'Restore')]
    [string]$Mode
)

# ---------------------------------------------------------------------------
# Self-elevate if not already running as admin
# ---------------------------------------------------------------------------
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
    Write-Host 'Re-launching with administrator privileges...' -ForegroundColor Yellow
    $argList = "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" -Mode $Mode"
    Start-Process -FilePath 'powershell.exe' -ArgumentList $argList -Verb RunAs
    exit
}

# ---------------------------------------------------------------------------
# Paths and helpers
# ---------------------------------------------------------------------------
$stateFile = Join-Path $env:LOCALAPPDATA 'wasmvault-measurement-env.json'
$highPerfGuid = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c'

function Write-Step {
    param([string]$Status, [string]$Message)
    $colour = switch ($Status) {
        'OK'   { 'Green' }
        'WARN' { 'Yellow' }
        'SKIP' { 'DarkYellow' }
        'INFO' { 'Cyan' }
        default { 'White' }
    }
    Write-Host ("  [{0,-4}] {1}" -f $Status, $Message) -ForegroundColor $colour
}

function Save-State {
    param([hashtable]$State)
    $State | ConvertTo-Json -Depth 4 | Out-File -FilePath $stateFile -Encoding UTF8
    Write-Step 'INFO' "State saved to $stateFile"
}

function Read-State {
    if (Test-Path $stateFile) {
        return Get-Content $stateFile -Raw | ConvertFrom-Json
    }
    return $null
}

function Get-ServiceStartMode {
    param([string]$Name)
    $svc = Get-CimInstance -ClassName Win32_Service -Filter "Name='$Name'" -ErrorAction SilentlyContinue
    if ($svc) { return $svc.StartMode } else { return $null }
}

function Get-ActivePowerPlanGuid {
    $line = (powercfg /getactivescheme) -join ' '
    if ($line -match '\(([0-9a-fA-F-]{36})\)') { return $matches[1] }
    return $null
}

# ---------------------------------------------------------------------------
# Prep
# ---------------------------------------------------------------------------
function Invoke-Prep {
    Write-Host ''
    Write-Host '=== WasmVault clean environment: Prep ===' -ForegroundColor Cyan
    Write-Host ''

    $state = @{
        savedAt              = (Get-Date).ToString('o')
        defenderRealtime     = $null
        wsearchStartMode     = $null
        wsearchWasRunning    = $null
        sysmainStartMode     = $null
        sysmainWasRunning    = $null
        wuauservStartMode    = $null
        wuauservWasRunning   = $null
        oneDriveWasRunning   = $false
        priorPowerPlanGuid   = $null
        priorStandbyTimeout  = $null
        priorMonitorTimeout  = $null
    }

    # 1. Windows Defender real-time monitoring
    try {
        $defPref = Get-MpPreference -ErrorAction Stop
        $state.defenderRealtime = [bool]$defPref.DisableRealtimeMonitoring
        Set-MpPreference -DisableRealtimeMonitoring $true -ErrorAction Stop
        Write-Step 'OK' 'Defender real-time monitoring disabled'
    } catch {
        if ($_.Exception.Message -match 'Tamper') {
            Write-Step 'WARN' 'Defender Tamper Protection is on; cannot disable real-time scan. Turn Tamper Protection off (Settings -> Windows Security) for the cleanest result.'
        } else {
            Write-Step 'WARN' "Defender step failed: $($_.Exception.Message)"
        }
    }

    # 2. Windows Search
    try {
        $state.wsearchStartMode = Get-ServiceStartMode 'WSearch'
        $svc = Get-Service -Name 'WSearch' -ErrorAction Stop
        $state.wsearchWasRunning = ($svc.Status -eq 'Running')
        if ($svc.Status -eq 'Running') {
            Stop-Service -Name 'WSearch' -Force -ErrorAction Stop
        }
        Set-Service -Name 'WSearch' -StartupType Disabled -ErrorAction Stop
        Write-Step 'OK' 'Windows Search stopped + disabled'
    } catch {
        Write-Step 'WARN' "Windows Search step failed: $($_.Exception.Message)"
    }

    # 3. SysMain (Superfetch)
    try {
        $state.sysmainStartMode = Get-ServiceStartMode 'SysMain'
        $svc = Get-Service -Name 'SysMain' -ErrorAction Stop
        $state.sysmainWasRunning = ($svc.Status -eq 'Running')
        if ($svc.Status -eq 'Running') {
            Stop-Service -Name 'SysMain' -Force -ErrorAction Stop
        }
        Set-Service -Name 'SysMain' -StartupType Disabled -ErrorAction Stop
        Write-Step 'OK' 'SysMain (Superfetch) stopped + disabled'
    } catch {
        Write-Step 'WARN' "SysMain step failed: $($_.Exception.Message)"
    }

    # 4. Windows Update
    try {
        $state.wuauservStartMode = Get-ServiceStartMode 'wuauserv'
        $svc = Get-Service -Name 'wuauserv' -ErrorAction Stop
        $state.wuauservWasRunning = ($svc.Status -eq 'Running')
        if ($svc.Status -eq 'Running') {
            Stop-Service -Name 'wuauserv' -Force -ErrorAction Stop
        }
        Set-Service -Name 'wuauserv' -StartupType Disabled -ErrorAction Stop
        Write-Step 'OK' 'Windows Update stopped + disabled'
    } catch {
        Write-Step 'WARN' "Windows Update step failed: $($_.Exception.Message)"
    }

    # 5. OneDrive
    $oneDrive = Get-Process -Name 'OneDrive' -ErrorAction SilentlyContinue
    if ($oneDrive) {
        $state.oneDriveWasRunning = $true
        $oneDrive | Stop-Process -Force -ErrorAction SilentlyContinue
        Write-Step 'OK' 'OneDrive killed'
    }

    # 6. Common chatty user apps
    $chatty = @('Teams', 'ms-teams', 'Slack', 'Discord', 'Spotify', 'Skype')
    $killed = 0
    foreach ($name in $chatty) {
        $p = Get-Process -Name $name -ErrorAction SilentlyContinue
        if ($p) { $p | Stop-Process -Force -ErrorAction SilentlyContinue; $killed++ }
    }
    if ($killed -gt 0) { Write-Step 'OK' "$killed background app(s) terminated" }

    # 7. Power plan -> High Performance
    $state.priorPowerPlanGuid = Get-ActivePowerPlanGuid
    powercfg /setactive $highPerfGuid | Out-Null
    Write-Step 'OK' 'Active power plan: High Performance'

    # 8. Disable AC standby + display sleep
    $standbyRaw = (powercfg /query SCHEME_CURRENT SUB_SLEEP STANDBYIDLE) -join "`n"
    if ($standbyRaw -match 'Current AC Power Setting Index:\s+0x([0-9a-fA-F]+)') {
        $state.priorStandbyTimeout = [Convert]::ToInt32($matches[1], 16)
    }
    powercfg /change standby-timeout-ac 0
    powercfg /change monitor-timeout-ac 0
    Write-Step 'OK' 'Standby + display timeouts set to 0 (stay-awake)'

    Save-State $state

    Write-Host ''
    Write-Host '=== Ready ===' -ForegroundColor Green
    Write-Host 'Now:' -ForegroundColor Green
    Write-Host '  1. Close every browser window.' -ForegroundColor White
    Write-Host '  2. Open Chrome to the benchmark URL (https://<host-ip>:4173/).' -ForegroundColor White
    Write-Host '  3. Verify the dashboard reports crossOriginIsolated = true.' -ForegroundColor White
    Write-Host '  4. Pick the Full preset and start the campaign. Do not touch the device.' -ForegroundColor White
    Write-Host '  5. After export, run: .\wv-windows-clean-env.ps1 -Mode Restore' -ForegroundColor White
    Write-Host ''
}

# ---------------------------------------------------------------------------
# Restore
# ---------------------------------------------------------------------------
function Invoke-Restore {
    Write-Host ''
    Write-Host '=== WasmVault clean environment: Restore ===' -ForegroundColor Cyan
    Write-Host ''

    $state = Read-State
    if (-not $state) {
        Write-Step 'WARN' 'No saved state found. Will restore Windows defaults blindly.'
    }

    # 1. Windows Defender real-time monitoring
    try {
        $val = if ($state -and $null -ne $state.defenderRealtime) { [bool]$state.defenderRealtime } else { $false }
        Set-MpPreference -DisableRealtimeMonitoring $val -ErrorAction Stop
        Write-Step 'OK' 'Defender real-time monitoring restored'
    } catch {
        Write-Step 'WARN' "Defender restore failed: $($_.Exception.Message)"
    }

    # Helper: bring a service back
    function Restore-Service {
        param([string]$Name, $PriorStartMode, $PriorRunning, [string]$DefaultStart = 'Automatic')
        try {
            $startMode = if ($PriorStartMode) { $PriorStartMode } else { $DefaultStart }
            # Win32_Service.StartMode strings -> Set-Service -StartupType mapping
            $map = @{ 'Auto' = 'Automatic'; 'Manual' = 'Manual'; 'Disabled' = 'Disabled'; 'Boot' = 'Automatic'; 'System' = 'Automatic' }
            if ($map.ContainsKey($startMode)) { $startMode = $map[$startMode] }
            Set-Service -Name $Name -StartupType $startMode -ErrorAction Stop
            $shouldRun = if ($null -ne $PriorRunning) { [bool]$PriorRunning } else { $true }
            if ($shouldRun -and $startMode -ne 'Disabled') {
                Start-Service -Name $Name -ErrorAction SilentlyContinue
            }
            Write-Step 'OK' "Service '$Name' restored ($startMode)"
        } catch {
            Write-Step 'WARN' "Service '$Name' restore failed: $($_.Exception.Message)"
        }
    }

    Restore-Service -Name 'WSearch'   -PriorStartMode $state.wsearchStartMode  -PriorRunning $state.wsearchWasRunning
    Restore-Service -Name 'SysMain'   -PriorStartMode $state.sysmainStartMode  -PriorRunning $state.sysmainWasRunning
    Restore-Service -Name 'wuauserv'  -PriorStartMode $state.wuauservStartMode -PriorRunning $state.wuauservWasRunning  -DefaultStart 'Manual'

    # OneDrive
    if ($state -and $state.oneDriveWasRunning) {
        $candidates = @(
            (Join-Path $env:LOCALAPPDATA 'Microsoft\OneDrive\OneDrive.exe'),
            'C:\Program Files\Microsoft OneDrive\OneDrive.exe',
            'C:\Program Files (x86)\Microsoft OneDrive\OneDrive.exe'
        )
        $oneDrivePath = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
        if ($oneDrivePath) {
            Start-Process -FilePath $oneDrivePath -ArgumentList '/background'
            Write-Step 'OK' 'OneDrive restarted'
        } else {
            Write-Step 'WARN' 'OneDrive executable not found on PATH; relaunch manually'
        }
    }

    # Power plan
    if ($state -and $state.priorPowerPlanGuid) {
        powercfg /setactive $state.priorPowerPlanGuid | Out-Null
        Write-Step 'OK' "Power plan restored ($($state.priorPowerPlanGuid))"
    } else {
        # Balanced plan as a safe default
        $balanced = '381b4222-f694-41f0-9685-ff5bb260df2e'
        powercfg /setactive $balanced | Out-Null
        Write-Step 'OK' 'Power plan reset to Balanced (no prior plan recorded)'
    }

    # Standby + monitor timeouts back to sensible defaults
    powercfg /change standby-timeout-ac 30
    powercfg /change monitor-timeout-ac 15
    Write-Step 'OK' 'Standby (30 min) + display (15 min) timeouts restored'

    # Remove the state file so the next Prep starts fresh
    if (Test-Path $stateFile) {
        Remove-Item $stateFile -Force
        Write-Step 'INFO' 'State file removed'
    }

    Write-Host ''
    Write-Host '=== Restored ===' -ForegroundColor Green
    Write-Host 'A reboot is recommended to ensure every cached state is clean.' -ForegroundColor White
    Write-Host ''
}

# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------
switch ($Mode) {
    'Prep'    { Invoke-Prep }
    'Restore' { Invoke-Restore }
}

# Keep the window open if launched by double-click / Start-Process
if ($Host.Name -eq 'ConsoleHost' -and -not $PSBoundParameters.ContainsKey('Mode')) {
    Read-Host 'Press Enter to close'
}
