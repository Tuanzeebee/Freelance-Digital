param(
    [ValidateSet('up', 'down')]
    [string]$Direction = 'up'
)

$ErrorActionPreference = 'Stop'

if (-not (Get-Command migrate -ErrorAction SilentlyContinue)) {
    throw 'golang-migrate CLI (migrate.exe) was not found in PATH. Install it before running migrations.'
}

$repoRoot = Split-Path $PSScriptRoot -Parent
$servicesPath = Join-Path $repoRoot 'services'

# The file driver accepts an opaque URL, preserving the Windows drive letter.
function ConvertTo-SourceUrl([string]$path) {
    'file:' + [Uri]::EscapeDataString($path.Replace('\', '/')).Replace('%2F', '/').Replace('%3A', ':')
}

# Host ports the compose `postgres` container publishes for 5432 (base file and any local override).
function Get-ComposePostgresPorts {
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { return @() }
    $previous = $ErrorActionPreference
    $ErrorActionPreference = 'Continue' # Windows PowerShell turns native stderr into terminating errors under Stop
    Push-Location -LiteralPath $repoRoot
    try {
        $id = docker compose ps -q postgres 2>$null
        if (-not $id) { return @() }
        @(docker port $id 5432 2>$null | ForEach-Object { ($_ -split ':')[-1] } | Select-Object -Unique)
    } finally {
        Pop-Location
        $ErrorActionPreference = $previous
    }
}

# True when the URL logs in. `version` opens the database exactly like `up`; a version table without
# rows answers "no migration", which still proves the connection.
function Test-DatabaseUrl([string]$url, [string]$sourceUrl, [string]$table) {
    $previous = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $out = & migrate -source $sourceUrl -database "${url}&x-migrations-table=$table" version 2>&1 | Out-String
        return ($LASTEXITCODE -eq 0 -or $out -match 'no migration')
    } finally {
        $ErrorActionPreference = $previous
    }
}

$services = @(Get-ChildItem -LiteralPath $servicesPath -Directory | Sort-Object Name |
    Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'migrations') -PathType Container })
if (-not $services) {
    Write-Host 'No services/*/migrations directories found.'
    return
}

$databaseUrl = $env:DATABASE_URL
if ([string]::IsNullOrWhiteSpace($databaseUrl)) {
    # localhost:5432 can belong to a PostgreSQL installed on this machine (e.g. the postgresql-x64-*
    # Windows service) instead of the container, so try every port the container publishes.
    $ports = @(Get-ComposePostgresPorts)
    if (-not $ports) { $ports = @('5432') }
    $probeSource = ConvertTo-SourceUrl (Join-Path $services[0].FullName 'migrations')
    $probeTable = $services[0].Name.Replace('-', '_') + '_schema_migrations'
    foreach ($port in $ports) {
        $candidate = "postgres://freelance:freelance@localhost:$port/freelance?sslmode=disable"
        if (Test-DatabaseUrl $candidate $probeSource $probeTable) {
            $databaseUrl = $candidate
            Write-Host "==> database: compose postgres on localhost:$port"
            break
        }
    }
    if (-not $databaseUrl) {
        throw ("Cannot log in to the compose Postgres as 'freelance' on localhost port(s) $($ports -join ', '). " +
            'Is it running (make up)? Another PostgreSQL on this machine may own the port: publish the container ' +
            'on a free port in docker-compose.override.yml, or set DATABASE_URL.')
    }
}
$separator = if ($databaseUrl.Contains('?')) { '&' } else { '?' }

foreach ($service in $services) {
    $migrationPath = Join-Path $service.FullName 'migrations'
    $table = $service.Name.Replace('-', '_') + '_schema_migrations'
    Write-Host "==> migrate ${Direction}: services/$($service.Name)/migrations ($table)"
    $migrationArgs = @('-source', (ConvertTo-SourceUrl $migrationPath), '-database', "${databaseUrl}${separator}x-migrations-table=$table", $Direction)
    if ($Direction -eq 'down') {
        $migrationArgs += '1'
    }
    & migrate @migrationArgs
    if ($LASTEXITCODE -ne 0) {
        throw "Migration $Direction failed for $($service.Name) (exit code $LASTEXITCODE)."
    }
}
