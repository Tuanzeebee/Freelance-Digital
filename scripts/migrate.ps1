param(
    [ValidateSet('up', 'down')]
    [string]$Direction = 'up'
)

$ErrorActionPreference = 'Stop'

if (-not (Get-Command migrate -ErrorAction SilentlyContinue)) {
    throw 'golang-migrate CLI (migrate.exe) was not found in PATH. Install it before running migrations.'
}

$databaseUrl = $env:DATABASE_URL
if ([string]::IsNullOrWhiteSpace($databaseUrl)) {
    $databaseUrl = 'postgres://freelance:freelance@localhost:5432/freelance?sslmode=disable'
}
$separator = if ($databaseUrl.Contains('?')) { '&' } else { '?' }
$servicesPath = Join-Path (Split-Path $PSScriptRoot -Parent) 'services'

# user-service first: it owns accounts, which other services reference (notification-service chat).
Get-ChildItem -LiteralPath $servicesPath -Directory | Sort-Object @{ Expression = { $_.Name -ne 'user-service' } }, Name | ForEach-Object {
    $migrationPath = Join-Path $_.FullName 'migrations'
    if (Test-Path -LiteralPath $migrationPath -PathType Container) {
        $table = $_.Name.Replace('-', '_') + '_schema_migrations'
        Write-Host "==> migrate ${Direction}: services/$($_.Name)/migrations ($table)"
        # The file driver accepts an opaque URL, preserving the Windows drive letter.
        $sourceUrl = 'file:' + [Uri]::EscapeDataString($migrationPath.Replace('\', '/')).Replace('%2F', '/').Replace('%3A', ':')
        $migrationArgs = @('-source', $sourceUrl, '-database', "${databaseUrl}${separator}x-migrations-table=$table", $Direction)
        if ($Direction -eq 'down') {
            $migrationArgs += '1'
        }
        & migrate @migrationArgs
        if ($LASTEXITCODE -ne 0) {
            throw "Migration $Direction failed for $($_.Name) (exit code $LASTEXITCODE)."
        }
    }
}
