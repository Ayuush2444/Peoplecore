[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$directory=Join-Path $root ('.data/governance-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $directory|Out-Null
function Run-Git {
    & git.exe -C $directory @args
    if ($LASTEXITCODE) { throw 'Local governance demonstration failed' }
}
Run-Git init --initial-branch=main
Run-Git config user.name 'PeopleCore Synthetic Reviewer'
Run-Git config user.email 'reviewer@peoplecore.test'
Run-Git config commit.gpgsign false
[IO.File]::WriteAllText((Join-Path $directory 'review.md'),"# Payroll review simulation`n")
Run-Git add review.md
Run-Git commit -m 'Record local governance baseline'
Run-Git switch -c payroll/review-evidence
$testOutput=Join-Path $root 'evidence/test-reports/backend-tests.txt'
if (-not (Select-String -Quiet -LiteralPath $testOutput -Pattern 'calculator outage leaves the run approved and concurrent retry commits exactly once')) {
    throw 'Payroll recovery regression evidence unavailable'
}
$engineHash=(Get-FileHash (Join-Path $root 'services/payroll/engine.py')).Hash
[IO.File]::AppendAllText((Join-Path $directory 'review.md'),"Verified review inputs`n- Payroll engine SHA256: $engineHash`n- Local calculator recovery and concurrent retry regression captured.`n- Reviewer identity and merge are simulated.`n")
Run-Git add review.md
Run-Git commit -m 'Record payroll review inputs and quality evidence'
Run-Git switch main
Run-Git merge --no-ff payroll/review-evidence -m 'Simulate gated payroll review merge'
Run-Git tag local-simulated-review
Run-Git log --graph --oneline --decorate --all
$remote=Run-Git remote -v
if ($remote) {throw 'Unexpected Git remote'}
'No remote configured in simulation repository.'

