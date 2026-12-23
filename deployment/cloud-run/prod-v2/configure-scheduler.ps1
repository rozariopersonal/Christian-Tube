param(
  [Parameter(Mandatory = $true)][string]$Project,
  [Parameter(Mandatory = $true)][string]$WorkerUrl,
  [string]$Region = 'us-west1',
  [string]$Gcloud = 'gcloud'
)

$ErrorActionPreference = 'Stop'
if ($Project -notmatch '^[a-z][a-z0-9-]+$' -or $WorkerUrl -notmatch '^https://[a-z0-9.-]+\.run\.app$') {
  throw 'Expected a project ID and a Cloud Run worker origin.'
}
$config = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'scheduler-config.json') -Raw | ConvertFrom-Json
$scheduler = "ct-prod-v2-scheduler@$Project.iam.gserviceaccount.com"
$existing = & $Gcloud scheduler jobs list "--project=$Project" "--location=$Region" '--format=json'
if ($LASTEXITCODE -ne 0) { throw 'Could not list scheduler jobs.' }
$names = @((($existing -join "`n") | ConvertFrom-Json) | ForEach-Object { ($_.name -split '/')[-1] })

foreach ($job in $config.jobs) {
  $name = "ct-prod-v2-$($job.name)"
  $action = if ($names -contains $name) { 'update' } else { 'create' }
  & $Gcloud scheduler jobs $action http $name "--project=$Project" "--location=$Region" `
    "--schedule=$($job.schedule)" "--time-zone=$($job.zone)" `
    "--uri=$WorkerUrl/internal/cloud-run-tasks/$($job.name)" '--http-method=POST' `
    "--oidc-service-account-email=$scheduler" "--oidc-token-audience=$WorkerUrl" `
    "--attempt-deadline=$($job.deadline)" '--quiet'
  if ($LASTEXITCODE -ne 0) { throw "Could not configure $name." }
}

# Retire only the named jobs after the replacement schedules are configured.
foreach ($retired in $config.retired) {
  $name = "ct-prod-v2-$retired"
  if ($names -notcontains $name) { continue }
  & $Gcloud scheduler jobs delete $name "--project=$Project" "--location=$Region" '--quiet'
  if ($LASTEXITCODE -ne 0) { throw "Could not remove $name." }
}
