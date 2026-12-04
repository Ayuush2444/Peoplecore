[CmdletBinding()]
param([string]$Api='http://127.0.0.1:4317')
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$secret=((Get-Content (Join-Path $root '.env')) -match '^DEMO_PASSWORD=') -replace '^DEMO_PASSWORD=',''
if (-not $secret) { throw 'Local demo password unavailable' }
function Get-Auth([string]$Role) {
    $body=@{email=($Role+'@peoplecore.test');password=[string]$secret}|ConvertTo-Json -Compress
    $auth=Invoke-RestMethod -Uri ($Api+'/api/v1/auth/login') -Method Post -ContentType 'application/json' -Body $body
    return @{Authorization=('Bearer '+$auth.data.accessToken)}
}
function Save-Response([string]$Assessment,[string]$Name,[string]$Path,$Headers=@{}) {
    $target=Join-Path $root ('evidence/assessments/assessment-'+$Assessment+'/api')
    New-Item -Type Directory -Force -Path $target | Out-Null
    try {
        $r=Invoke-WebRequest -UseBasicParsing -Uri ($Api+$Path) -Headers $Headers -TimeoutSec 15
        $result=@{path=$Path;status=[int]$r.StatusCode;body=$r.Content}
    } catch {
        if (-not $_.Exception.Response) { throw }
        $result=@{path=$Path;status=[int]$_.Exception.Response.StatusCode;body=$_.ErrorDetails.Message}
    }
    try { $result.body=ConvertFrom-Json $result.body } catch {}
    $result|ConvertTo-Json -Depth 20|Set-Content -LiteralPath (Join-Path $target ($Name+'.json')) -Encoding UTF8
    Write-Output "$($result.status) $Path"
}
$hr=Get-Auth hr
$employee=Get-Auth employee
$payroll=Get-Auth payroll
$admin=Get-Auth admin
Save-Response '02' 'directory-success' '/api/v1/employees?limit=3' $hr
Save-Response '02' 'directory-invalid' '/api/v1/employees?sort=unsupported' $hr
Save-Response '04' 'unauthenticated-directory' '/api/v1/employees'
Save-Response '04' 'employee-payroll-denied' '/api/v1/payroll/runs' $employee
Save-Response '04' 'audit-history' '/api/v1/audit' $admin
Save-Response '05' 'executed-runs' '/api/v1/payroll/runs' $payroll
Save-Response '05' 'employee-payslips' '/api/v1/payroll/payslips' $employee
$year=Get-Date -Format yyyy
Save-Response '06' 'workforce-summary' "/api/v1/analytics/workforce?start=$year-01-01&end=$year-12-31" $hr
Save-Response '07' 'employee-attendance' '/api/v1/workforce/attendance' $employee
$begin=(Get-Date).AddDays(-14).ToString('yyyy-MM-dd')
$end=(Get-Date).ToString('yyyy-MM-dd')
Save-Response '07' 'attendance-exceptions' "/api/v1/attendance-summary?start=$begin&end=$end" $hr
Save-Response '14' 'administrator-metrics' '/api/v1/metrics' $admin
Save-Response '08' 'mock-notifications' '/api/v1/integrations/outbox' $hr
Save-Response '13' 'authenticated-organization' '/api/v1/organization' $hr


$runs=Invoke-RestMethod -Uri ($Api+'/api/v1/payroll/runs') -Headers $payroll
$demo=$runs.data | Where-Object { $_.start_day -eq '2025-03-01' -and $_.state -eq 'executed' } | Select-Object -First 1
if($demo){
    $export=Join-Path $root 'evidence/assessments/assessment-08/mock-payroll.csv'
    Invoke-WebRequest -UseBasicParsing -Uri ($Api+"/api/v1/integrations/payroll/$($demo.id)/export") -Headers $payroll -OutFile $export
    if(-not (Select-String -Quiet -LiteralPath $export -Pattern '^MOCK,TOTAL,')) { throw 'Mock export did not reconcile' }
}