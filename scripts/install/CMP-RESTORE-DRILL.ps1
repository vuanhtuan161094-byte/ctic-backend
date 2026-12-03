[CmdletBinding()]
param([int]$SqlPort=1433,
 [Parameter(Mandatory=$true)][string]$BackupFile,
 [Parameter(Mandatory=$true)][string]$StorageBackupRoot,
 [Parameter(Mandatory=$true)][string]$StorageRestoreRoot,
 [string]$RestoreDatabaseName='CTIC_Certification_P09_restore_test',
 [string]$SqlUsername='sa')
$ErrorActionPreference='Stop'
if($env:NODE_ENV -eq 'production'){throw 'Production context prohibited.'}
if($SqlPort -lt 1 -or $SqlPort -gt 65535){throw 'Invalid SQL port.'}
if($RestoreDatabaseName -cnotmatch '^CTIC_Certification_P09_(restore_test|dr_test)$'){throw 'Use a new isolated CTIC P09 restore_test or dr_test database.'}
$source=[IO.Path]::GetFullPath($StorageBackupRoot)
$destination=[IO.Path]::GetFullPath($StorageRestoreRoot)
if(-not(Test-Path -LiteralPath $BackupFile -PathType Leaf)){throw 'SQL backup file missing.'}
if(-not(Test-Path -LiteralPath (Join-Path $source 'storage') -PathType Container)){throw 'Storage snapshot data missing.'}
if($destination.TrimEnd('\','/').Equals($source.TrimEnd('\','/'),[StringComparison]::OrdinalIgnoreCase) -or $destination.StartsWith($source.TrimEnd('\','/')+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'Destination must be outside backup snapshot.'}
if($source.StartsWith($destination.TrimEnd('\','/')+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'Destination must not be a parent of backup snapshot.'}
$marker=Join-Path $source 'storage\.cmp-staging-only'
if(-not(Test-Path -LiteralPath $marker -PathType Leaf) -or (Get-Content -LiteralPath $marker -Raw).Trim() -cne 'CTIC_Certification_P09_test'){throw 'Backup must be from the isolated P09 test installation.'}
foreach($item in @($source,$destination,(Split-Path -Parent $destination))){
 if((Test-Path -LiteralPath $item) -and ((Get-Item -LiteralPath $item -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Redirected restore paths are prohibited.'}
}
if((Test-Path -LiteralPath $destination) -and ((-not(Test-Path -LiteralPath $destination -PathType Container)) -or (Get-ChildItem -LiteralPath $destination -Force | Select-Object -First 1))){throw 'Restore storage target must be new or empty.'}
if((Read-Host 'Type RESTORE_LOCAL_DRILL_ONLY (no existing database will be overwritten)') -cne 'RESTORE_LOCAL_DRILL_ONLY'){throw 'Cancelled.'}
& (Join-Path $PSScriptRoot '..\production\restore-drill.ps1') -ServerInstance "127.0.0.1,$SqlPort" -BackupFile $BackupFile -RestoreDatabaseName $RestoreDatabaseName -StorageBackupRoot $StorageBackupRoot -StorageRestoreRoot $StorageRestoreRoot -SqlUsername $SqlUsername -TrustServerCertificate
