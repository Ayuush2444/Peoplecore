[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$evidence=Join-Path $root 'evidence'
$zone=[TimeZoneInfo]::FindSystemTimeZoneById('India Standard Time')
$list=[Collections.Generic.List[string]]::new()
$list.Add('# PeopleCore evidence index')
$list.Add('')
$list.Add('Capture times shown in India Standard Time. The per-assessment README explains the requirement and open acceptance items.')
$list.Add('')
$list.Add('[Assessment traceability](../ASSESSMENT_TRACEABILITY.md) · [Final test report](test-reports/FINAL_TEST_REPORT.md) · [Payroll capstone](capstone/README.md)')
foreach ($dir in Get-ChildItem -LiteralPath (Join-Path $evidence 'assessments') -Directory | Sort-Object Name) {
    $title=(Get-Content -LiteralPath (Join-Path $dir.FullName 'README.md') -TotalCount 1).TrimStart('#',' ')
    $list.Add('')
    $list.Add('## '+$title)
    $list.Add('')
    $list.Add('[Assessment scope](assessments/'+$dir.Name+'/README.md)')
    $list.Add('')
    $list.Add('| Evidence | Execution source | Captured IST | Status |')
    $list.Add('| --- | --- | --- | --- |')
    foreach ($file in Get-ChildItem -LiteralPath $dir.FullName -File -Recurse | Where-Object Name -ne README.md | Sort-Object FullName) {
        $relative=$file.FullName.Substring($evidence.Length+1).Replace('\','/')
        $source=switch ($file.Extension) {
            '.png' { if($file.BaseName -match 'render') {'PDF render'} else {'Playwright'} }
            '.json' { if($file.BaseName -match 'audit') {'npm advisory registry or runtime audit'} else {'Local HTTP or runtime capture'} }
            '.pdf' {'Authorized app download'}
            '.csv' {'Authorized mock export'}
            default {'Local CLI or automated suite'}
        }
        $stamp=[TimeZoneInfo]::ConvertTimeFromUtc($file.LastWriteTimeUtc,$zone).ToString('yyyy-MM-dd HH:mm')
        $status=if($file.Name -match '^before-fix') {'Archived failed run'} else {'Captured'}
        $list.Add("| [$($file.Name)]($relative) | $source | $stamp | $status |")
    }
}
$list.Add('')
$list.Add('## Browser recordings')
$list.Add('')
foreach ($recording in Get-ChildItem -LiteralPath (Join-Path $evidence 'recordings') -Filter '*.webm' | Sort-Object Name) {
    $list.Add('- ['+$recording.Name+'](recordings/'+$recording.Name+')')
}
$list | Set-Content -LiteralPath (Join-Path $evidence 'EVIDENCE_INDEX.md') -Encoding UTF8

