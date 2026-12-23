param([switch]$CheckOnly)
$ErrorActionPreference='Stop'
$repo='garxpuji/gardev-rpz'
$gh=Join-Path $env:ProgramFiles 'GitHub CLI\gh.exe'
function Get-PublisherJson([string]$Path) {
    $body=& $gh api "repos/$repo/$Path"
    if ($LASTEXITCODE) { throw 'GitHub lookup failed' }
    return $body | ConvertFrom-Json
}
$now=[DateTimeOffset]::UtcNow
$release=(Get-PublisherJson 'releases?per_page=60') | Where-Object { $_.prerelease -and !$_.draft -and $_.tag_name -match '^security-\d+-\d+$' } | Sort-Object published_at -Descending | Select-Object -First 1
if (!$release) { throw 'No security release' }
$age=($now-([DateTimeOffset]$release.published_at)).TotalMinutes
if ($age -lt 27) { Write-Output "Current $($release.tag_name)"; exit 0 }
$runs=(Get-PublisherJson 'actions/workflows/threats.yml/runs?per_page=10').workflow_runs
if (!$runs) { throw 'Run history missing' }
if ($runs | Where-Object { $_.status -ne 'completed' -or ($now-([DateTimeOffset]$_.created_at)).TotalMinutes -lt 10 }) { Write-Output 'Active or recent build'; exit 0 }
if ($CheckOnly) { Write-Output 'Would request build'; exit 0 }
& $gh workflow run threats.yml --repo $repo --ref main
exit $LASTEXITCODE
