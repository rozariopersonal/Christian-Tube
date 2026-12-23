$ErrorActionPreference = 'Stop'
$composeScript = Join-Path (Split-Path -Parent $PSScriptRoot) 'compose.ps1'
$keys = @(
    'PRODUCTION_DATABASE_URL', 'PRODUCTION_DATABASE_USER', 'PRODUCTION_AUDIO_TOKEN',
    'PRODUCTION_REDIS_URL', 'PRODUCTION_REDIS_TOKEN', 'PRODUCTION_VECTOR_URL',
    'PRODUCTION_VECTOR_TOKEN', 'PROCESSOR_PUBLISHED_AFTER', 'LOCAL_PIPELINE_DATABASE_URL',
    'COMPOSE_ENV_FILES'
)
$saved = @{}
$global:ComposeTestState = @{ Project = 'christianapp'; Calls = @() }

function Test-Path {
    param([string]$LiteralPath)
    if ($LiteralPath -like '*\.env') { return $false }
    return Microsoft.PowerShell.Management\Test-Path -LiteralPath $LiteralPath
}

function docker {
    if ($args[0] -eq 'inspect') {
        $values = switch ($args[1]) {
            'christianapp-youtube-processor-1' {
                @('PRODUCTION_V2_DATABASE_URL=db', 'PROD_V2_DATABASE_USER=user',
                  'AUDIO_COM_TOKEN=audio', 'UPSTASH_REDIS_REST_URL=redis-url',
                  'UPSTASH_REDIS_REST_TOKEN=redis-token', 'PROCESSOR_PUBLISHED_AFTER=date')
            }
            'christianapp-transcriber-1' { @('TRANSCRIBER_LOCAL_DATABASE_URL=local-db') }
            'christianapp-transcript-chunker-1' {
                @('UPSTASH_RAG_VECTOR_REST_URL=vector-url', 'UPSTASH_RAG_VECTOR_REST_TOKEN=vector-token')
            }
        }
        @{
            Config = @{
                Labels = @{ 'com.docker.compose.project' = $global:ComposeTestState.Project }
                Env = @($values)
            }
        } | ConvertTo-Json -Depth 5
        $global:LASTEXITCODE = 0
        return
    }
    $global:ComposeTestState.Calls += ,@{
        Arguments = @($args)
        Database = $env:PRODUCTION_DATABASE_URL
        User = $env:PRODUCTION_DATABASE_USER
        Vector = $env:PRODUCTION_VECTOR_TOKEN
        Local = $env:LOCAL_PIPELINE_DATABASE_URL
    }
    $global:LASTEXITCODE = 0
}

try {
    foreach ($key in $keys) {
        $saved[$key] = [Environment]::GetEnvironmentVariable($key, 'Process')
        [Environment]::SetEnvironmentVariable($key, $null, 'Process')
    }
    $env:PRODUCTION_DATABASE_USER = 'override'
    & $composeScript --xpu config --quiet
    if ($LASTEXITCODE -ne 0) { throw 'Compose returned an error' }
    $call = $global:ComposeTestState.Calls[-1]
    if ($call.Database -ne 'db' -or $call.User -ne 'override' -or
        $call.Vector -ne 'vector-token' -or $call.Local -ne 'local-db' -or
        -not ($call.Arguments -match 'docker-compose.xpu.yml')) {
        throw 'Configuration fallback or override failed'
    }
    if ($env:PRODUCTION_DATABASE_URL) { throw 'Fallback escaped the command scope' }
    $global:ComposeTestState.Project = 'other-project'
    & $composeScript config --quiet
    if ($global:ComposeTestState.Calls[-1].Database) { throw 'Accepted another project configuration' }
    Write-Output 'Compose control tests passed.'
} finally {
    foreach ($key in $saved.Keys) { [Environment]::SetEnvironmentVariable($key, $saved[$key], 'Process') }
    Remove-Variable ComposeTestState -Scope Global
}
