[CmdletBinding()]
param([Parameter(Mandatory)][string]$Backup)
$ErrorActionPreference='Stop'
$path=(Resolve-Path -LiteralPath $Backup).Path
$expected=(Get-Content -LiteralPath ($path+'.sha256') -Raw).Trim()
if ((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -ne $expected) { throw 'Backup checksum mismatch' }
Push-Location $PSScriptRoot
try {
    $container=@(docker compose ps -q postgres)[0]
    if ($LASTEXITCODE -or -not $container) { throw 'PostgreSQL container unavailable' }
    $database='restore_'+[guid]::NewGuid().ToString('N')
    $temporary='/tmp/'+$database+'.sql'
    $plaintext=Join-Path $PSScriptRoot ('database/backups/'+$database+'.sql')
    New-Item -Type Directory -Force -Path (Split-Path -Parent $plaintext) | Out-Null
    try {
        node.exe --env-file=.env scripts/backup-crypto.mjs open $path $plaintext
        if ($LASTEXITCODE) { throw 'Archive authentication or decryption failed' }
        docker cp $plaintext ("${container}:${temporary}")
        if ($LASTEXITCODE) { throw 'Backup copy failed' }
        docker compose exec -T postgres sh -ec 'createdb -U "$POSTGRES_USER" "$1"; psql -X -v ON_ERROR_STOP=1 --single-transaction -U "$POSTGRES_USER" -d "$1" -f "$2" >/dev/null; psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$1" -Atc "SELECT count(*) FROM employees HAVING count(*)>0"' sh $database $temporary
        if ($LASTEXITCODE) { throw 'Restore or migrated schema verification failed' }
        Write-Output "Restored authenticated AES-256-GCM archive into isolated database $database"
    } finally {
        docker compose exec -T postgres rm -f $temporary | Out-Null
        if (Test-Path -LiteralPath $plaintext) { Remove-Item -LiteralPath $plaintext }
    }
} finally {
    Pop-Location
}

