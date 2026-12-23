param(
  [Parameter(Mandatory = $true)][string]$Project,
  [Parameter(Mandatory = $true)][string]$Image,
  [string]$Region = 'us-west1',
  [string]$Gcloud = 'gcloud',
  [switch]$Activate
)

$ErrorActionPreference = 'Stop'
$runtime = "ct-prod-v2-runtime@$Project.iam.gserviceaccount.com"
$scheduler = "ct-prod-v2-scheduler@$Project.iam.gserviceaccount.com"
$api = 'ct-prod-v2-api'
$worker = 'ct-prod-v2-worker'

function Invoke-CloudRunCommand {
  param([string[]]$Arguments)
  & $Gcloud @Arguments
  if ($LASTEXITCODE -ne 0) { throw "gcloud failed with exit code $LASTEXITCODE" }
}

function Get-CloudRunServiceUrl {
  param([string]$Name)
  $url = & $Gcloud run services describe $Name "--project=$Project" "--region=$Region" '--format=value(status.url)'
  if ($LASTEXITCODE -ne 0 -or !$url) { throw "Could not resolve $Name" }
  return $url.Trim()
}

if (!$Activate) {
  foreach ($service in @($api, $worker)) {
    $role = if ($service -eq $api) { 'api' } else { 'worker' }
    $max = if ($service -eq $api) { '3' } else { '1' }
    $concurrency = if ($service -eq $api) { '40' } else { '8' }
    $timeout = '1800'
    Invoke-CloudRunCommand @(
      'run', 'deploy', $service, "--project=$Project", "--region=$Region", "--image=$Image",
      "--service-account=$runtime", '--no-allow-unauthenticated', '--port=3000', '--cpu=1', '--memory=1Gi',
      '--min-instances=0', "--max-instances=$max", "--concurrency=$concurrency", "--timeout=$timeout",
      '--cpu-throttling', '--set-secrets=PROD_V2_ENV_JSON=ct-prod-v2-config:1',
      "--set-env-vars=CLOUD_RUN_SCHEDULED_TASKS=true,CLOUD_RUN_TASK_ROLE=$role,YOUTUBE_SYNC_ENABLED=false,SYNC_ON_BOOT=false",
      '--quiet'
    )
  }
  Write-Output "Private API: $(Get-CloudRunServiceUrl $api)"
  Write-Output "Private worker: $(Get-CloudRunServiceUrl $worker)"
  return
}

$apiUrl = Get-CloudRunServiceUrl $api
$workerUrl = Get-CloudRunServiceUrl $worker
if (!$apiUrl.StartsWith('https://') -or !$apiUrl.EndsWith('.run.app')) { throw 'Unexpected API origin' }
foreach ($service in @($api, $worker)) {
  Invoke-CloudRunCommand @(
    'run', 'services', 'update', $service, "--project=$Project", "--region=$Region",
    "--update-env-vars=API_BASE_URL=$apiUrl,PROD_V2_WEB_SUB_ORIGIN=$apiUrl,YOUTUBE_SYNC_ENABLED=true",
    '--quiet'
  )
}
Invoke-CloudRunCommand @(
  'run', 'services', 'add-iam-policy-binding', $api, "--project=$Project", "--region=$Region",
  '--member=allUsers', '--role=roles/run.invoker', '--quiet'
)
Invoke-CloudRunCommand @(
  'run', 'services', 'add-iam-policy-binding', $worker, "--project=$Project", "--region=$Region",
  "--member=serviceAccount:$scheduler", '--role=roles/run.invoker', '--quiet'
)

& (Join-Path $PSScriptRoot 'configure-scheduler.ps1') -Project $Project -Region $Region `
  -WorkerUrl $workerUrl -Gcloud $Gcloud
Write-Output "Activated prod v2 API: $apiUrl"
