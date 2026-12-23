param(
  [Parameter(Mandatory=$true)][ValidateSet('Jobs','Services','Schedules')][string]$Phase,
  [Parameter(Mandatory=$true)][ValidateSet('alpha','beta')][string]$Channel,
  [Parameter(Mandatory=$true)][string]$Image,
  [Parameter(Mandatory=$true)][string]$MigratorImage,
  [string]$Gcloud = 'gcloud'
)
$ErrorActionPreference='Stop'
$project='christianapp-518600'
$region='us-west1'
$prefix="ct-$Channel"
$runtime="$prefix-runtime@$project.iam.gserviceaccount.com"
$deployer="$prefix-deployer@$project.iam.gserviceaccount.com"
$scheduler="ct-staging-scheduler@$project.iam.gserviceaccount.com"
$secret="$prefix-config"
$api="$prefix-api"
$worker="$prefix-worker"
$job="$prefix-migrate"
function Invoke-Cloud {
  param([string[]]$Arguments)
  & $Gcloud @Arguments
  if ($LASTEXITCODE -ne 0) { throw "gcloud failed: $($Arguments[0]) $($Arguments[1])" }
}
$configText = & $Gcloud secrets versions access 1 "--secret=$secret" "--project=$project"
if ($LASTEXITCODE -ne 0) { throw 'Could not access staging configuration' }
$config = ($configText -join "`n") | ConvertFrom-Json
$hostName=([uri]$config.DIRECT_URL).Host
if (!$hostName.EndsWith('.neon.tech')) { throw 'Unexpected staging database host' }
$common="STAGING_CHANNEL=$Channel,STAGING_DATABASE_HOST=$hostName"
$scope=@("--project=$project","--region=$region","--quiet")

if ($Phase -eq 'Jobs') {
  Invoke-Cloud (@('run','jobs','create',$job,"--image=$MigratorImage","--service-account=$runtime",
    "--set-secrets=STAGING_ENV_JSON=${secret}:1","--set-env-vars=$common,STAGING_MIGRATION_MODE=status",
    '--tasks=1','--max-retries=0','--task-timeout=1800s') + $scope)
  Invoke-Cloud (@('run','jobs','add-iam-policy-binding',$job,"--member=serviceAccount:$deployer",
    '--role=roles/run.developer') + $scope)
  return
}
if ($Phase -eq 'Services') {
  foreach ($name in @($api,$worker)) {
    $role=if ($name -eq $api) { 'api' } else { 'worker' }
    $max=if ($name -eq $api) { 2 } else { 1 }
    $concurrency=if ($name -eq $api) { 40 } else { 8 }
    Invoke-Cloud (@('run','deploy',$name,"--image=$Image","--service-account=$runtime",
      '--no-allow-unauthenticated','--port=3000','--cpu=1','--memory=1Gi','--min-instances=0',
      "--max-instances=$max","--concurrency=$concurrency",'--timeout=1800','--cpu-throttling',
      "--set-secrets=STAGING_ENV_JSON=${secret}:1",
      "--set-env-vars=$common,CLOUD_RUN_SCHEDULED_TASKS=true,STAGING_SCHEMA_READY=true,CLOUD_RUN_TASK_ROLE=$role,YOUTUBE_SYNC_ENABLED=true,SYNC_ON_BOOT=false") + $scope)
    Invoke-Cloud (@('run','services','add-iam-policy-binding',$name,"--member=serviceAccount:$deployer",
      '--role=roles/run.developer') + $scope)
  }
  $url = & $Gcloud run services describe $api "--project=$project" "--region=$region" '--format=value(status.url)'
  if ($LASTEXITCODE -ne 0 -or !$url -or !$url.EndsWith('.run.app')) { throw 'Could not resolve staging API URL' }
  foreach ($name in @($api,$worker)) {
    Invoke-Cloud (@('run','services','update',$name,"--update-env-vars=API_BASE_URL=$url") + $scope)
  }
  Invoke-Cloud (@('run','services','add-iam-policy-binding',$api,'--member=allUsers','--role=roles/run.invoker') + $scope)
  Invoke-Cloud (@('run','services','add-iam-policy-binding',$worker,"--member=serviceAccount:$scheduler",'--role=roles/run.invoker') + $scope)
  $health=Invoke-RestMethod "$url/health" -TimeoutSec 60
  if ($health.status -ne 'healthy') { throw 'Staging API health check failed' }
  Invoke-RestMethod "$url/api/videos?limit=1" -TimeoutSec 60 | Out-Null
  Write-Output "Verified $Channel API $url"
  return
}
if ($Phase -eq 'Schedules') {
  Invoke-Cloud @('services','enable','cloudtasks.googleapis.com',"--project=$project",'--quiet')
  $queue="$prefix-staging"
  $existing = & $Gcloud tasks queues list "--project=$project" "--location=$region" '--format=value(name)'
  if ($LASTEXITCODE -ne 0) { throw 'Could not list Cloud Tasks queues' }
  if (!(($existing -join [Environment]::NewLine).Contains("/queues/$queue"))) {
    Invoke-Cloud @('tasks','queues','create',$queue,"--project=$project","--location=$region",
      '--max-concurrent-dispatches=4','--max-dispatches-per-second=2','--max-attempts=-1',
      '--max-retry-duration=0s','--min-backoff=5s','--max-backoff=300s','--quiet')
  }
  Invoke-Cloud @('tasks','queues','add-iam-policy-binding',$queue,"--member=serviceAccount:$runtime",
    '--role=roles/cloudtasks.enqueuer',"--project=$project","--location=$region",'--quiet')
  Invoke-Cloud @('iam','service-accounts','add-iam-policy-binding',$scheduler,
    "--member=serviceAccount:$runtime",'--role=roles/iam.serviceAccountUser',"--project=$project",'--quiet')
  $url = & $Gcloud run services describe $worker "--project=$project" "--region=$region" '--format=value(status.url)'
  if ($LASTEXITCODE -ne 0 -or !$url) { throw 'Could not resolve worker URL' }
  Invoke-Cloud (@('run','services','update',$worker,"--update-env-vars=STAGING_TASK_WORKER_URL=$url") + $scope)
  Write-Output "Cloud Tasks configured for $Channel. Seed the clock after deploying the matching worker."
}
