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
if((Read-Host 'Type RESTORE_LOCAL_DRILL_ONLY (no existing database will be overwritten)') -cne 'RESTORE_LOCAL_DRILL_ONLY'){throw 'Cancelled.'}
& (Join-Path $PSScriptRoot '..\production\restore-drill.ps1') -ServerInstance "127.0.0.1,$SqlPort" -BackupFile $BackupFile -RestoreDatabaseName $RestoreDatabaseName -StorageBackupRoot $StorageBackupRoot -StorageRestoreRoot $StorageRestoreRoot -SqlUsername $SqlUsername -TrustServerCertificate
