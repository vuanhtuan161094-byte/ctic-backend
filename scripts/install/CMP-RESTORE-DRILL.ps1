[CmdletBinding()]
param([int]$SqlPort=1433,
 [Parameter(Mandatory=$true)][string]$BackupFile,
 [Parameter(Mandatory=$true)][string]$StorageBackupRoot,
 [Parameter(Mandatory=$true)][string]$StorageRestoreRoot,
 [string]$RestoreDatabaseName='CTIC_Certification_P09_restore_test',
 [string]$SqlUsername='sa')
$ErrorActionPreference='Stop'
if($env:NODE_ENV -eq 'production'){throw 'Production context prohibited.'}
if((Read-Host 'Type RESTORE_LOCAL_DRILL_ONLY; no existing DB or storage will be overwritten') -cne 'RESTORE_LOCAL_DRILL_ONLY'){throw 'Cancelled.'}
$secure=Read-Host "SQL restore operator password" -AsSecureString
$ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try{
 $env:CMP_R10_RESTORE_CONFIRM='RESTORE_LOCAL_DRILL_ONLY'
 $env:CMP_R9_SQL_PORT=[string]$SqlPort
 $env:CMP_R9_SQL_ADMIN=$SqlUsername
 $env:CMP_R9_SQL_ADMIN_PASSWORD=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
 $env:CMP_R10_RESTORE_FILE=$BackupFile
 $env:CMP_R10_RESTORE_SOURCE=[IO.Path]::GetFullPath($StorageBackupRoot)
 $env:CMP_R10_RESTORE_TARGET=[IO.Path]::GetFullPath($StorageRestoreRoot)
 $env:CMP_R10_RESTORE_DB=$RestoreDatabaseName
 & node (Join-Path $PSScriptRoot 'cmp-local-restore.cjs')
 if($LASTEXITCODE -ne 0){throw 'Isolated restore drill blocked.'}
}finally{
 [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr);$secure.Dispose()
 foreach($name in @('CMP_R10_RESTORE_CONFIRM','CMP_R9_SQL_PORT','CMP_R9_SQL_ADMIN','CMP_R9_SQL_ADMIN_PASSWORD','CMP_R10_RESTORE_FILE','CMP_R10_RESTORE_SOURCE','CMP_R10_RESTORE_TARGET','CMP_R10_RESTORE_DB')){Remove-Item "Env:$name" -ErrorAction SilentlyContinue}
}
