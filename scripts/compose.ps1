# Run the unified Compose project with existing production configuration.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$command = @($args)
$compose = @('compose', '--project-directory', $root, '-f', (Join-Path $root 'docker-compose.yml'))
if ($command.Count -gt 0 -and $command[0] -eq '--xpu') {
    $compose += @('-f', (Join-Path $root 'docker-compose.xpu.yml'))
    $command = @($command | Select-Object -Skip 1)
}
if ($command.Count -eq 0) { $command = @('ps') }

$keys = @(
    'PRODUCTION_DATABASE_URL', 'PRODUCTION_DATABASE_USER', 'PRODUCTION_AUDIO_TOKEN',
    'PRODUCTION_REDIS_URL', 'PRODUCTION_REDIS_TOKEN', 'PRODUCTION_VECTOR_URL',
    'PRODUCTION_VECTOR_TOKEN', 'PROCESSOR_PUBLISHED_AFTER', 'LOCAL_PIPELINE_DATABASE_URL'
)
$previous = @{}
$hasEnvFile = (Test-Path -LiteralPath (Join-Path $root '.env')) -or
    [bool]$env:COMPOSE_ENV_FILES -or
    [bool]@($command | Where-Object { $_ -eq '--env-file' -or $_ -like '--env-file=*' }).Count

function Get-ProjectContainerEnvironment([string]$Name) {
    $json = & docker inspect $Name 2>$null
    if ($LASTEXITCODE -ne 0) { return @{} }
    $container = ($json | ConvertFrom-Json)[0]
    if ($container.Config.Labels.'com.docker.compose.project' -ne 'christianapp') { return @{} }
    $map = @{}
    foreach ($line in $container.Config.Env) {
        $key, $value = $line -split '=', 2
        $map[$key] = $value
    }
    return $map
}

try {
    if (-not $hasEnvFile -and @($keys | Where-Object { -not [Environment]::GetEnvironmentVariable($_, 'Process') }).Count) {
        $processor = Get-ProjectContainerEnvironment 'christianapp-youtube-processor-1'
        $transcriber = Get-ProjectContainerEnvironment 'christianapp-transcriber-1'
        $chunker = Get-ProjectContainerEnvironment 'christianapp-transcript-chunker-1'
        $fallback = @{
            PRODUCTION_DATABASE_URL = $processor.PRODUCTION_V2_DATABASE_URL
            PRODUCTION_DATABASE_USER = $processor.PROD_V2_DATABASE_USER
            PRODUCTION_AUDIO_TOKEN = $processor.AUDIO_COM_TOKEN
            PRODUCTION_REDIS_URL = $processor.UPSTASH_REDIS_REST_URL
            PRODUCTION_REDIS_TOKEN = $processor.UPSTASH_REDIS_REST_TOKEN
            PRODUCTION_VECTOR_URL = $chunker.UPSTASH_RAG_VECTOR_REST_URL
            PRODUCTION_VECTOR_TOKEN = $chunker.UPSTASH_RAG_VECTOR_REST_TOKEN
            PROCESSOR_PUBLISHED_AFTER = $processor.PROCESSOR_PUBLISHED_AFTER
            LOCAL_PIPELINE_DATABASE_URL = $transcriber.TRANSCRIBER_LOCAL_DATABASE_URL
        }
        foreach ($key in $keys) {
            if (-not [Environment]::GetEnvironmentVariable($key, 'Process') -and $fallback[$key]) {
                $previous[$key] = $null
                [Environment]::SetEnvironmentVariable($key, $fallback[$key], 'Process')
            }
        }
    }
    & docker @compose @command
    $result = $LASTEXITCODE
} finally {
    foreach ($key in $previous.Keys) { [Environment]::SetEnvironmentVariable($key, $previous[$key], 'Process') }
}
exit $result
