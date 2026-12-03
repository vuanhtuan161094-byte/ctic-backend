[CmdletBinding()]
param([ValidateSet('Plan','Preview','Review')][string]$Mode='Plan',[string]$InstallHome=(Join-Path $env:LOCALAPPDATA 'CTIC-CMP-R9'),[string]$EntityType,[string]$File,[string]$ExpectedSha256,[string]$SourceReference,[string]$Receipt)
$ErrorActionPreference='Stop'
if($env:NODE_ENV -eq 'production'){throw 'Production context prohibited.'}
if((Read-Host 'Run installed local CMP first. Type LOCAL_P09_MASTER_ONLY') -cne 'LOCAL_P09_MASTER_ONLY'){throw 'Cancelled.'}
$secure=Read-Host 'CMP administrator password' -AsSecureString
$ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try{
 $env:CMP_R9_HOME=[IO.Path]::GetFullPath($InstallHome)
 $env:CMP_R10_MASTER_CONFIRM='LOCAL_P09_MASTER_ONLY'
 $env:CMP_R10_MASTER_USER=Read-Host 'CMP administrator username'
 $env:CMP_R10_MASTER_PASSWORD=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
 $env:CMP_R10_MASTER_MODE=$Mode
 $env:CMP_R10_MASTER_TYPE=$EntityType
 $env:CMP_R10_MASTER_FILE=$File
 $env:CMP_R10_MASTER_SHA=$ExpectedSha256
 $env:CMP_R10_MASTER_SOURCE=$SourceReference
 $env:CMP_R10_MASTER_RECEIPT=$Receipt
 & node (Join-Path $PSScriptRoot 'cmp-master-data.cjs')
 if($LASTEXITCODE -ne 0){throw 'Master data command blocked.'}
}finally{
 [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr);$secure.Dispose()
 foreach($name in @('CMP_R10_MASTER_CONFIRM','CMP_R10_MASTER_USER','CMP_R10_MASTER_PASSWORD','CMP_R10_MASTER_MODE','CMP_R10_MASTER_TYPE','CMP_R10_MASTER_FILE','CMP_R10_MASTER_SHA','CMP_R10_MASTER_SOURCE','CMP_R10_MASTER_RECEIPT')){Remove-Item "Env:$name" -ErrorAction SilentlyContinue}
}
