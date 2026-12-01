# Read-only CMP staging preflight. No .env loading, no clone, no git pull,
# no migration, seed, backup or database creation. Credentials are supplied
# by the authorized operator as process environment, never command-line args.
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$Root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
if ($env:CMP_STAGING_CONFIRM -cne 'CTIC_Certification_P09_test') {
    throw 'Explicit isolated staging confirmation is required.'
}
if ($env:NODE_ENV -eq 'production') { throw 'Production context is prohibited.' }
foreach ($name in @('DATABASE_URL','MIGRATION_DATABASE_URL','STORAGE_ROOT','CMP_FRONTEND_REPO','CMP_EXPECTED_BACKEND_SHA','CMP_EXPECTED_FRONTEND_SHA')) {
    if ([string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($name,'Process'))) { throw "Missing required staging variable: ${name}" }
}
if (-not (Test-Path (Join-Path $Root 'node_modules\@prisma\adapter-mssql'))) { throw 'Install dependencies in the exact staging checkout first.' }
Push-Location $Root
try {
    & node (Join-Path $Root 'scripts\uat\p09-staging-preflight.cjs')
    if ($LASTEXITCODE -ne 0) { throw 'Staging preflight blocked; no migration executed.' }
} finally {
    Pop-Location
}
