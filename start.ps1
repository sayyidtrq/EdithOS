<#
  AI Orchestrator launcher for PowerShell.

    .\start.ps1                 start the app and open it in your browser
    .\start.ps1 -Port 5000      use another port
    .\start.ps1 -NoBrowser      start without opening the browser
    .\start.ps1 -Install        add an "aio" command to your PowerShell profile, then you can type: aio

  Press Ctrl+C to stop the app.
#>
param(
  [int]$Port = 4321,
  [switch]$NoBrowser,
  [switch]$Install
)

$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot

if ($Install) {
  $line = "function aio { & '$here\start.ps1' @args }"
  if (-not (Test-Path $PROFILE)) { New-Item -ItemType File -Path $PROFILE -Force | Out-Null }
  if (Select-String -Path $PROFILE -SimpleMatch $line -Quiet) {
    Write-Host "The aio command is already in $PROFILE"
  } else {
    Add-Content -Path $PROFILE -Value "`n# AI Orchestrator`n$line"
    Write-Host "Added the aio command to $PROFILE"
    Write-Host "Open a new PowerShell window, then type: aio"
  }
  return
}

$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
  Write-Host 'Node.js is not installed. Get it from https://nodejs.org (version 18 or newer).'
  exit 1
}
$major = [int](((& node --version) -replace '^v', '').Split('.')[0])
if ($major -lt 18) {
  Write-Host "Node.js $(& node --version) is too old. Install version 18 or newer from https://nodejs.org"
  exit 1
}

$env:PORT = $Port
# The server opens the browser itself once it is ready (no extra process waits for it).
$env:OPEN_BROWSER = if ($NoBrowser) { '0' } else { '1' }

& node (Join-Path $here 'server.js')
