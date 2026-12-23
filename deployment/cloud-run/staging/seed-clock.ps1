param(
  [Parameter(Mandatory=$true)][ValidateSet('alpha','beta')][string]$Channel,
  [string]$Gcloud='gcloud'
)
$ErrorActionPreference='Stop'
$project='christianapp-518600'; $region='us-west1'
$worker="ct-$Channel-worker"; $queue="ct-$Channel-staging"
$invoker="ct-staging-scheduler@$project.iam.gserviceaccount.com"
$url=& $Gcloud run services describe $worker "--project=$project" "--region=$region" '--format=value(status.url)'
if ($LASTEXITCODE -ne 0 -or !$url -or !$url.StartsWith("https://ct-$Channel-worker-")) { throw 'Invalid worker URL' }
$slot=[long]([math]::Floor([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()/300000)*300000)
$hash=[System.Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes("$($Channel):tick:$slot"))
$id=[Convert]::ToHexString($hash).ToLowerInvariant().Substring(0,32)
$file=New-TemporaryFile
try {
  @{slot=$slot} | ConvertTo-Json -Compress | Set-Content -Encoding ascii $file.FullName
  $arguments=@('tasks','create-http-task',$id,"--queue=$queue","--location=$region","--project=$project",
    "--url=$url/internal/cloud-run-tasks/tick",'--method=POST','--header=Content-Type:application/json',
    "--body-file=$($file.FullName)","--oidc-service-account-email=$invoker","--oidc-token-audience=$url",'--quiet')
  & $Gcloud @arguments
  if ($LASTEXITCODE -ne 0) { throw 'Could not seed staging clock' }
} finally { Remove-Item -LiteralPath $file.FullName -ErrorAction SilentlyContinue }
