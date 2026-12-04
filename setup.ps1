[CmdletBinding()]
param([switch]$SkipDependencies)
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    foreach ($command in 'node.exe','npm.cmd','python.exe','docker.exe') {
        Get-Command $command -ErrorAction Stop | Out-Null
    }
    function New-Secret {
            $bytes = New-Object byte[] 32
            $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
            try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
            return [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
        }
    if (-not (Test-Path .env)) {
        $config = (Get-Content .env.example -Raw).Replace(
            "POSTGRES_PASSWORD=","POSTGRES_PASSWORD=$(New-Secret)").Replace(
            "JWT_SECRET=","JWT_SECRET=$(New-Secret)").Replace(
            "DEMO_PASSWORD=","DEMO_PASSWORD=$(New-Secret)").Replace("APP_DB_PASSWORD=","APP_DB_PASSWORD=$(New-Secret)")
        [IO.File]::WriteAllText((Join-Path $PSScriptRoot '.env'), $config)
    }
    foreach ($setting in 'APP_DB_PASSWORD','BACKUP_KEY') {
        if (-not ((Get-Content .env) -match "^$setting=.+")) {
            $current=(Get-Content -LiteralPath .env -Raw).TrimEnd()
            $current=$current -replace "(?m)^$setting=\r?\n?", ''
            [IO.File]::WriteAllText((Join-Path $PSScriptRoot '.env'), $current+"`n$setting=$(New-Secret)`n")
        }
    }
    $env:PIP_CACHE_DIR = Join-Path $PSScriptRoot '.cache/pip'
    $env:npm_config_cache = Join-Path $PSScriptRoot '.cache/npm'
    if (-not (Test-Path '.venv/Scripts/python.exe')) {
        python.exe -m venv .venv
        if ($LASTEXITCODE) { throw 'Python environment creation failed' }
    }
    if (-not $SkipDependencies) {
        $npmAction = if (Test-Path backend/package-lock.json) { 'ci' } else { 'install' }
        npm.cmd --prefix backend $npmAction
        if ($LASTEXITCODE) { throw 'Backend dependency installation failed' }
        npm.cmd --prefix frontend ci
        if ($LASTEXITCODE) { throw 'Frontend dependency installation failed' }
        $env:PLAYWRIGHT_BROWSERS_PATH=Join-Path $PSScriptRoot '.tools/playwright'
        & .\frontend\node_modules\.bin\playwright.cmd install chromium
        if ($LASTEXITCODE) { throw 'Project Chromium installation failed' }
        & .\.venv\Scripts\python.exe -m pip install --disable-pip-version-check -r services/payroll/requirements.txt
        if ($LASTEXITCODE) { throw 'Payroll dependency installation failed' }
    }
    docker compose up --wait postgres redis
    if ($LASTEXITCODE) { throw 'PostgreSQL or Redis startup failed' }
    npm.cmd --prefix backend run db
    if ($LASTEXITCODE) { throw 'Database migration or seed failed' }
} finally {
    Pop-Location
}

