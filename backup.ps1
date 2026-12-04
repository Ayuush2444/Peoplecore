[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
try {
    $dir=Join-Path $PSScriptRoot 'database/backups'
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    $archive=Join-Path $dir ("peoplecore-"+(Get-Date -Format 'yyyyMMdd-HHmmss-fff')+".sql.aesgcm")
    $container=@(docker compose ps -q postgres)[0]
    if ($LASTEXITCODE -or -not $container) { throw 'PostgreSQL container unavailable' }
    $temporary='/tmp/peoplecore-'+[guid]::NewGuid().ToString('N')+'.sql'
    $plaintext=Join-Path $dir (Split-Path -Leaf $temporary)
    try {
        docker compose exec -T postgres sh -ec 'pg_dump --no-owner --no-privileges -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f "$1"' sh $temporary
        if ($LASTEXITCODE) { throw 'PostgreSQL export failed' }
        docker cp ("${container}:${temporary}") $plaintext
        if ($LASTEXITCODE -or (Get-Item -LiteralPath $plaintext).Length -le 0) { throw 'No backup bytes were copied' }
        node.exe --env-file=.env scripts/backup-crypto.mjs seal $plaintext $archive
        if ($LASTEXITCODE) { throw 'Backup encryption failed' }
        (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash | Set-Content -LiteralPath ($archive+'.sha256') -Encoding ascii
        Write-Output $archive
    } finally {
        docker compose exec -T postgres rm -f $temporary | Out-Null
        if (Test-Path -LiteralPath $plaintext) { Remove-Item -LiteralPath $plaintext }
    }
} finally {
    Pop-Location
}

