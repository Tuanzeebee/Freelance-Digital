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
    Write-Host 'Migration argument and failure checks passed (no database accessed).'
} finally {
    $env:DATABASE_URL = $originalUrl
    Remove-Item Function:migrate
}
