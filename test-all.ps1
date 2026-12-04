[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    $report = Join-Path $PSScriptRoot 'evidence/test-reports'
    New-Item -Type Directory -Force -Path $report | Out-Null
    $failed = @()
    npm.cmd --prefix backend run lint | Tee-Object -FilePath (Join-Path $report 'backend-lint.txt')
    if ($LASTEXITCODE) { $failed += 'Backend lint' }
    npm.cmd --prefix backend run check | Tee-Object -FilePath (Join-Path $report 'backend-types.txt')
    if ($LASTEXITCODE) { $failed += 'Backend types' }
    npm.cmd --prefix backend run coverage | Tee-Object -FilePath (Join-Path $report 'backend-tests.txt')
    if ($LASTEXITCODE) { $failed += 'Backend tests' }
    & .\.venv\Scripts\python.exe -m pytest -q --cov=services.payroll --cov=services.analytics --cov-report=term-missing services/payroll/tests services/analytics/tests |
        Tee-Object -FilePath (Join-Path $report 'payroll-tests.txt')
    if ($LASTEXITCODE) { $failed += 'Payroll tests' }
    & .\.venv\Scripts\python.exe -m ruff check services | Tee-Object -FilePath (Join-Path $report 'python-lint.txt')
    if ($LASTEXITCODE) { $failed += 'Python lint' }
    npm.cmd --prefix frontend run lint | Tee-Object -FilePath (Join-Path $report 'frontend-lint.txt')
    if ($LASTEXITCODE) { $failed += 'Frontend lint' }
    npm.cmd --prefix frontend run unit | Tee-Object -FilePath (Join-Path $report 'frontend-unit.txt')
    if ($LASTEXITCODE) { $failed += 'Component tests' }
    npm.cmd --prefix frontend run check | Tee-Object -FilePath (Join-Path $report 'frontend-types.txt')
    if ($LASTEXITCODE) { $failed += 'Frontend types' }
    $env:NEXT_TELEMETRY_DISABLED='1'
    npm.cmd --prefix frontend run build | Tee-Object -FilePath (Join-Path $report 'frontend-build.txt')
    if ($LASTEXITCODE) { $failed += 'Frontend build' }
    npm.cmd --prefix frontend run e2e | Tee-Object -FilePath (Join-Path $report 'playwright.txt')
    if ($LASTEXITCODE) { $failed += 'Browser tests' }
    if ($failed.Count) { throw "Checks failed: $($failed -join ', ')" }
} finally {
    Pop-Location
}

