[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
try {
    foreach ($file in '.env','backend/package-lock.json','frontend/package-lock.json','PROJECT_STATUS.md') {
        if (-not (Test-Path $file)) { throw "Missing $file" }
    }
    docker compose ps
    if ($LASTEXITCODE) { throw 'Docker connectivity check failed' }
    npm.cmd --prefix backend run db
    if ($LASTEXITCODE) { throw 'Migration validation failed' }
    foreach ($url in 'http://127.0.0.1:4317/ready','http://127.0.0.1:4318','http://127.0.0.1:8317/health','http://127.0.0.1:8318/health') {
        (Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 10).StatusCode | ForEach-Object { "$_ $url" }
    }
} finally { Pop-Location }

