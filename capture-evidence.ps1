[CmdletBinding()]
param([string]$BrowserUrl)
$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
try {
    $env:PLAYWRIGHT_BROWSERS_PATH=Join-Path $PSScriptRoot '.tools/playwright'
    docker compose up --wait postgres redis
    if ($LASTEXITCODE) { throw 'Local services could not start' }
    npm.cmd --prefix backend run db
    if ($LASTEXITCODE) { throw 'Database initialization failed' }
    if ($BrowserUrl) { $env:PEOPLECORE_BROWSER_URL=$BrowserUrl }
    npm.cmd --prefix frontend run e2e | Tee-Object -FilePath 'evidence/test-reports/playwright.txt'
    if ($LASTEXITCODE) { throw 'Browser evidence capture failed' }
    & .\scripts\index-evidence.ps1
} finally {
    Pop-Location
}

