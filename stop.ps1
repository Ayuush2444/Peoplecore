[CmdletBinding()]
param([switch]$ApplicationsOnly)
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    $manifest='.data/processes.json'
    if (Test-Path $manifest) {
        foreach ($entry in (Get-Content -LiteralPath $manifest -Raw | ConvertFrom-Json)) {
            $owner=Get-Process -Id $entry.pid -ErrorAction SilentlyContinue
            if ($owner -and $owner.StartTime.ToUniversalTime().Ticks.ToString() -eq $entry.started) {
                & taskkill.exe /PID $owner.Id /T /F | Out-Null
            }
        }
        Remove-Item -LiteralPath $manifest
    }
    if ($ApplicationsOnly) { return }
    docker compose stop
    if ($LASTEXITCODE) { throw 'Docker services could not be stopped' }
} finally {
    Pop-Location
}

