<#
.SYNOPSIS
  Read-only Windows-side memory snapshot: vmmemWSL working set, Windows RAM, WSL and
  Docker Desktop memory settings. Companion of scripts/mem-snapshot.sh (containers + VM).

.DESCRIPTION
  Writes mem-audit\<UTC>_<label>_windows.txt and appends one row to
  mem-audit\windows-summary.tsv. Never starts or stops WSL, a distro, Docker or a
  container, never drops caches and changes no setting. If -Distro names a WSL distro
  that is ALREADY running, /proc/meminfo is read from it (the WSL2 VM view); a stopped
  distro is never started. A source that cannot be read is recorded as
  "UNAVAILABLE: <reason>". An existing snapshot file is never overwritten.

  Three different memories — do not add them up:
    vmmemWSL working set  what the whole WSL2 VM holds from Windows' point of view,
                          including the VM's page cache.
    VM /proc/meminfo      the same VM seen from inside (used vs reclaimable cache).
    containers            docker stats: run scripts/mem-snapshot.sh inside WSL.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\mem-snapshot.ps1 -Label s0-idle -Distro Ubuntu
#>
param(
  [Parameter(Mandatory = $true)][ValidatePattern('^[A-Za-z0-9._-]+$')][string]$Label,
  [string]$Distro,
  [string]$OutDir = (Join-Path (Split-Path -Parent $PSScriptRoot) 'mem-audit')
)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'

$ts = (Get-Date).ToUniversalTime().ToString("yyyyMMdd'T'HHmmss'Z'")
$file = Join-Path $OutDir ("{0}_{1}_windows.txt" -f $ts, $Label)
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
if (Test-Path $file) { throw "$file exists, not overwriting" }

$out = New-Object System.Collections.Generic.List[string]
function Add([string]$line) { $out.Add($line) }
function Section([string]$name) { Add ''; Add "## $name" }
function Mib($bytes) { [math]::Round($bytes / 1MB, 1) }

# wsl.exe writes UTF-16; captured as text it carries NULs between characters.
function Invoke-Wsl([string[]]$wslArgs) {
  $wsl = Get-Command wsl.exe -ErrorAction SilentlyContinue
  if (-not $wsl) { throw 'wsl.exe not found' }
  # Windows PowerShell 5.1 turns native stderr into terminating errors under 'Stop'.
  $ErrorActionPreference = 'Continue'
  $text = & $wsl.Source @wslArgs 2>&1 | Out-String
  if ($LASTEXITCODE -ne 0) { throw ("wsl.exe {0} exited {1}: {2}" -f ($wslArgs -join ' '), $LASTEXITCODE, ($text -replace "`0", '').Trim()) }
  return ($text -replace "`0", '')
}

$sum = [ordered]@{
  win_total_mib = 'NA'; win_free_mib = 'NA'; vmmem_ws_mib = 'NA'; vmmem_private_mib = 'NA'
  vm_total_mib = 'NA'; vm_used_mib = 'NA'; vm_anon_mib = 'NA'; vm_cache_mib = 'NA'
}

Section 'snapshot'
Add "label:   $Label"
Add ("utc:     {0}" -f (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ'))
Add "pwsh:    $($PSVersionTable.PSVersion)"

Section 'Windows RAM (MiB)'
try {
  $os = Get-CimInstance Win32_OperatingSystem
  $sum.win_total_mib = [math]::Round($os.TotalVisibleMemorySize / 1KB, 0)
  $sum.win_free_mib = [math]::Round($os.FreePhysicalMemory / 1KB, 0)
  Add ("os={0} {1}" -f $os.Caption, $os.Version)
  Add ("total={0} free={1} used={2}" -f $sum.win_total_mib, $sum.win_free_mib, ($sum.win_total_mib - $sum.win_free_mib))
} catch { Add "UNAVAILABLE: $($_.Exception.Message)" }

Section 'vmmemWSL / vmmem process (MiB) — the WSL2 VM as Windows sees it'
try {
  $procs = @(Get-Process -Name 'vmmemWSL', 'vmmem' -ErrorAction SilentlyContinue)
  if ($procs.Count -eq 0) {
    Add 'UNAVAILABLE: no vmmemWSL/vmmem process (WSL2 VM not running, or not visible to this user)'
  } else {
    $ws = 0; $priv = 0
    foreach ($p in $procs) {
      Add ("{0} pid={1} working_set={2} private={3}" -f $p.ProcessName, $p.Id, (Mib $p.WorkingSet64), (Mib $p.PrivateMemorySize64))
      $ws += $p.WorkingSet64; $priv += $p.PrivateMemorySize64
    }
    $sum.vmmem_ws_mib = Mib $ws; $sum.vmmem_private_mib = Mib $priv
  }
} catch { Add "UNAVAILABLE: $($_.Exception.Message) (Task Manager > Details shows the same value)" }

Section 'WSL'
try { Add (Invoke-Wsl @('--version')).Trim() } catch { Add "UNAVAILABLE: wsl --version: $($_.Exception.Message)" }
try { Add (Invoke-Wsl @('--list', '--verbose')).Trim() } catch { Add "UNAVAILABLE: wsl --list: $($_.Exception.Message)" }

Section '.wslconfig (settings only, comments dropped)'
$wslconfig = Join-Path $env:USERPROFILE '.wslconfig'
if (Test-Path $wslconfig) {
  Get-Content $wslconfig | Where-Object { $_ -match '^\s*(\[.+\]|[A-Za-z][\w.]*\s*=)' } | ForEach-Object { Add $_.Trim() }
} else { Add "(no ${wslconfig}: WSL defaults apply)" }

Section 'Docker Desktop resource settings (memory/cpu/swap/WSL keys only)'
$ddFiles = @(@((Join-Path $env:APPDATA 'Docker\settings-store.json'), (Join-Path $env:APPDATA 'Docker\settings.json')) | Where-Object { Test-Path $_ })
if ($ddFiles.Count -eq 0) { Add 'UNAVAILABLE: no Docker Desktop settings file under %APPDATA%\Docker' }
else {
  try {
    $json = Get-Content -Raw $ddFiles[0] | ConvertFrom-Json
    Add "file: $($ddFiles[0])"
    foreach ($prop in $json.PSObject.Properties) {
      # Allow-list by name; anything that could hold credentials is skipped.
      if ($prop.Name -match '(?i)memory|swap|cpu|wsl|resourcesaver|autopause|vmtype|disksize' -and
          $prop.Name -notmatch '(?i)proxy|token|auth|password|secret|credential|key' -and
          ($prop.Value -is [ValueType] -or $prop.Value -is [string])) {
        Add ("{0}={1}" -f $prop.Name, $prop.Value)
      }
    }
  } catch { Add "UNAVAILABLE: cannot parse $($ddFiles[0]): $($_.Exception.Message)" }
}

Section 'WSL2 VM /proc/meminfo (MiB) via an already-running distro'
if (-not $Distro) {
  Add 'UNAVAILABLE: no -Distro given (pass the name of a running distro, e.g. -Distro Ubuntu)'
} else {
  try {
    $running = @((Invoke-Wsl @('--list', '--running', '--quiet')) -split "`r?`n" | ForEach-Object { $_.Trim() } | Where-Object { $_ })
    if ($running -notcontains $Distro) {
      Add "UNAVAILABLE: distro '$Distro' is not running; not starting it (running: $($running -join ', '))"
    } else {
      $mi = @{}
      foreach ($l in ((Invoke-Wsl @('-d', $Distro, '-e', 'cat', '/proc/meminfo')) -split "`r?`n")) {
        if ($l -match '^(\S+):\s+(\d+)') { $mi[$Matches[1]] = [math]::Floor([double]$Matches[2] / 1024) }
      }
      $sum.vm_total_mib = $mi['MemTotal']
      $sum.vm_used_mib = $mi['MemTotal'] - $mi['MemAvailable']
      $sum.vm_anon_mib = $mi['AnonPages']
      $sum.vm_cache_mib = $mi['Cached'] + $mi['Buffers']
      Add ("total={0} available={1} used={2} anon={3} page_cache={4} swap_used={5}" -f $mi['MemTotal'], $mi['MemAvailable'], $sum.vm_used_mib, $mi['AnonPages'], $sum.vm_cache_mib, ($mi['SwapTotal'] - $mi['SwapFree']))
      Add 'vmmemWSL working set ~ VM used + page cache the VM has not returned to Windows'
    }
  } catch { Add "UNAVAILABLE: $($_.Exception.Message)" }
}

$out | Out-File -FilePath $file -Encoding utf8 -NoClobber

$tsv = Join-Path $OutDir 'windows-summary.tsv'
if (-not (Test-Path $tsv)) {
  Add-Content -Path $tsv -Encoding utf8 -Value ((@('utc', 'label') + @($sum.Keys) + @('file')) -join "`t")
}
Add-Content -Path $tsv -Encoding utf8 -Value ((@($ts, $Label) + @($sum.Values) + @((Split-Path -Leaf $file))) -join "`t")

Write-Output $file
