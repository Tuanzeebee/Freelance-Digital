$ErrorActionPreference = 'Stop'
$originalUrl = $env:DATABASE_URL
$global:migrationTestCalls = @()
function migrate {
    $global:migrationTestCalls += ,@($args)
    $global:LASTEXITCODE = 0
}
try {
    $env:DATABASE_URL = 'postgres://test:test@localhost/test'
    & "$PSScriptRoot/migrate.ps1" -Direction up
    $expectedCount = @(Get-ChildItem "$PSScriptRoot/../services" -Directory | Where-Object {
        Test-Path (Join-Path $_.FullName 'migrations') -PathType Container
    }).Count
    if ($expectedCount -eq 0 -or $global:migrationTestCalls.Count -ne $expectedCount) { throw 'Not every service was migrated.' }
    foreach ($call in $global:migrationTestCalls) {
        if ($call[0] -ne '-source' -or $call[1] -notmatch '^file:[A-Za-z]:/' -or $call[1].Contains('\')) {
            throw 'Migration source must preserve the Windows drive as an opaque file URL.'
        }
        $sourcePath = [Uri]::UnescapeDataString($call[1].Substring(5))
        if (-not (Test-Path -LiteralPath $sourcePath -PathType Container)) { throw 'Migration source directory does not exist.' }
        $service = Split-Path (Split-Path $sourcePath -Parent) -Leaf
        $expectedTable = $service.Replace('-', '_') + '_schema_migrations'
        if ($call[3] -ne "postgres://test:test@localhost/test?x-migrations-table=$expectedTable" -or $call[4] -ne 'up') {
            throw 'Incorrect up arguments or per-service version table.'
        }
    }
    $global:migrationTestCalls = @()
    $env:DATABASE_URL += '?sslmode=disable'
    & "$PSScriptRoot/migrate.ps1" -Direction down
    foreach ($call in $global:migrationTestCalls) {
        if ($call[3] -notlike '*?sslmode=disable&x-migrations-table=*' -or $call[4] -ne 'down' -or $call[5] -ne '1') {
            throw 'Incorrect rollback arguments.'
        }
    }
    function migrate { $global:LASTEXITCODE = 7 }
    $failed = $false
    try { & "$PSScriptRoot/migrate.ps1" } catch { $failed = $_.Exception.Message -like '*exit code 7*' }
    if (-not $failed) { throw 'Migration failure was not propagated.' }

    # Without DATABASE_URL: localhost:5432 belongs to another PostgreSQL, the container is also on 5433.
    $env:DATABASE_URL = ''
    function global:docker {
        if ($args[0] -eq 'compose') { return 'pg-container' }
        if ($args[0] -eq 'port') { return @('0.0.0.0:5432', '0.0.0.0:5433', '[::]:5432', '[::]:5433') }
    }
    function global:migrate {
        if ($args[-1] -eq 'version') {
            $global:migrationTestProbes += ,$args[3]
            if ($args[3] -like '*@localhost:5433/*') { $global:LASTEXITCODE = 1; return 'error: no migration' }
            $global:LASTEXITCODE = 1; return 'error: failed to open database: pq: password authentication failed for user "freelance"'
        }
        $global:migrationTestCalls += ,@($args)
        $global:LASTEXITCODE = 0
    }
    $global:migrationTestCalls = @(); $global:migrationTestProbes = @()
    & "$PSScriptRoot/migrate.ps1" -Direction up
    if ($global:migrationTestProbes.Count -ne 2) { throw 'Each published port must be probed once, in order, until one logs in.' }
    if ($global:migrationTestCalls.Count -ne $expectedCount) { throw 'Not every service was migrated after the port probe.' }
    foreach ($call in $global:migrationTestCalls) {
        if ($call[3] -notlike 'postgres://freelance:freelance@localhost:5433/freelance?sslmode=disable&x-migrations-table=*') {
            throw 'Migrations must use the published port that accepted the login.'
        }
    }

    function global:migrate { $global:LASTEXITCODE = 1; 'error: failed to open database' }
    $failed = $false
    try { & "$PSScriptRoot/migrate.ps1" } catch { $failed = $_.Exception.Message -like "*Cannot log in*5432, 5433*" }
    if (-not $failed) { throw 'An unreachable database must name the ports it tried.' }
    Write-Host 'Migration argument, port discovery and failure checks passed (no database accessed).'
} finally {
    $env:DATABASE_URL = $originalUrl
    Remove-Item Function:migrate -ErrorAction SilentlyContinue
    Remove-Item Function:docker -ErrorAction SilentlyContinue
}
