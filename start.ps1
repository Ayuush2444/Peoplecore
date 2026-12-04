[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
$root=$PSScriptRoot
Push-Location $root
$children=@()
try {
    $env:NEXT_TELEMETRY_DISABLED='1'
    docker compose up --wait postgres redis
    if ($LASTEXITCODE) { throw 'Database or Redis unavailable' }
    npm.cmd --prefix backend run db
    if ($LASTEXITCODE) { throw 'Migration failed' }
    New-Item -Type Directory -Force '.data/logs' | Out-Null
    $python=Join-Path $root '.venv/Scripts/python.exe'
    $node=(Get-Command node.exe).Source
    $children+=Start-Process -FilePath $python -ArgumentList '-m uvicorn services.payroll.main:app --host 127.0.0.1 --port 8317' -WorkingDirectory $root -WindowStyle Hidden -PassThru -RedirectStandardOutput '.data/logs/payroll.out' -RedirectStandardError '.data/logs/payroll.err'
    $children+=Start-Process -FilePath $python -ArgumentList '-m uvicorn services.analytics.main:app --host 127.0.0.1 --port 8318' -WorkingDirectory $root -WindowStyle Hidden -PassThru -RedirectStandardOutput '.data/logs/analytics.out' -RedirectStandardError '.data/logs/analytics.err'
    $children+=Start-Process -FilePath $node -ArgumentList '--import tsx src/server.ts' -WorkingDirectory (Join-Path $root 'backend') -WindowStyle Hidden -PassThru -RedirectStandardOutput '.data/logs/api.out' -RedirectStandardError '.data/logs/api.err'
    $children+=Start-Process -FilePath $node -ArgumentList 'node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 4318' -WorkingDirectory (Join-Path $root 'frontend') -WindowStyle Hidden -PassThru -RedirectStandardOutput '.data/logs/web.out' -RedirectStandardError '.data/logs/web.err'
    $children+=Start-Process -FilePath $node -ArgumentList '--import tsx src/worker.ts' -WorkingDirectory (Join-Path $root 'backend') -WindowStyle Hidden -PassThru -RedirectStandardOutput '.data/logs/worker.out' -RedirectStandardError '.data/logs/worker.err'
    $owned=@($children | ForEach-Object { @{pid=$_.Id;started=$_.StartTime.ToUniversalTime().Ticks.ToString()} })
    $owned | ConvertTo-Json | Set-Content -LiteralPath '.data/processes.json'
    foreach ($service in 'http://127.0.0.1:4317/ready','http://127.0.0.1:4318','http://127.0.0.1:8317/health','http://127.0.0.1:8318/health') {
        $ready=$false
        for($i=0;$i -lt 40 -and -not $ready;$i++){
            try { $ready=(Invoke-WebRequest -UseBasicParsing -Uri $service -TimeoutSec 2).StatusCode -eq 200 }
            catch { Start-Sleep -Milliseconds 500 }
        }
        if (-not $ready) { throw "Service failed to become ready. See .data/logs. $service" }
        Write-Output $service
    }
} catch {
    foreach ($process in $children) { if (-not $process.HasExited) { $process.Kill() } }
    throw
} finally {
    Pop-Location
}

