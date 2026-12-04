[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
Push-Location $root
try{
    $sql=@(
      'SELECT name, applied_at FROM schema_migrations ORDER BY name;',
      'SELECT status,count(*) FROM employees GROUP BY status ORDER BY status;',
      'SELECT conrelid::regclass AS table_name,conname,contype FROM pg_constraint',
      'WHERE conrelid IN (''shift_assignments''::regclass,''leave_requests''::regclass,''payroll_runs''::regclass,''payroll_items''::regclass)',
      'ORDER BY conrelid::regclass::text,conname;',
      'SELECT indexname,indexdef FROM pg_indexes',
      'WHERE schemaname=''public'' AND tablename IN (''employees'',''payroll_items'',''leave_requests'',''shift_assignments'')',
      'ORDER BY indexname;',
      'SELECT r.id,r.state,count(p.employee_id) AS prepared,count(p.result) AS executed',
      'FROM payroll_runs r JOIN payroll_items p ON p.run_id=r.id GROUP BY r.id ORDER BY r.id;'
    ) -join "`n"
    $sql | docker compose exec -T postgres sh -ec 'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' |
      Tee-Object -FilePath 'evidence/assessments/assessment-03/live-schema-and-integrity.txt'
    if ($LASTEXITCODE) {throw 'Database evidence query failed'}
} finally {Pop-Location}

