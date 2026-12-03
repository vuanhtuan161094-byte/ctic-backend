[CmdletBinding()]
param([ValidateSet('Setup','Start','Doctor','Backup','Update')][string]$Mode='Setup',[string]$FrontendPath,[string]$InstalledBackendPath,[string]$ExpectedBackendSha,[string]$ExpectedFrontendSha,[int]$SqlPort=1433,[string]$InstallHome=(Join-Path $env:LOCALAPPDATA 'CTIC-CMP-R9'))
$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
if($env:NODE_ENV -eq 'production'){throw 'Production context prohibited.'}
foreach($cmd in @('git.exe','node.exe','npm.cmd')){if(-not(Get-Command $cmd -ErrorAction SilentlyContinue)){throw "Missing $cmd. Install Git and Node.js 24 LTS first."}}
$nodeMajor=[int]((& node -p 'process.versions.node.split(".")[0]'))
if($nodeMajor -ne 24){throw 'Use Node.js 24 LTS for the clean installer.'}
$env:CMP_R9_HOME=[IO.Path]::GetFullPath($InstallHome)
function Read-Secret([string]$Prompt){
 $secure=Read-Host $Prompt -AsSecureString
 $ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
 try{return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)}
 finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr);$secure.Dispose()}
}
function Run-Node([string]$Command){
 Push-Location $root
 try{& node (Join-Path $root 'scripts\install\cmp-clean-install.cjs') $Command;if($LASTEXITCODE -ne 0){throw "CMP $Command blocked."}}
 finally{Pop-Location}
}
if($Mode -eq 'Update'){
 if(-not $InstalledBackendPath -or -not $FrontendPath -or $ExpectedBackendSha -cnotmatch '^[a-f0-9]{40}
 $confirm=Read-Host 'Stop CMP and other writers first. Type BACKUP_LOCAL_P09_TEST_ONLY'
 if($confirm -cne 'BACKUP_LOCAL_P09_TEST_ONLY'){throw 'Cancelled.'}
 try{
  $env:CMP_R9_CONFIRM=$confirm
  $env:CMP_R9_SQL_ADMIN=Read-Host 'SQL backup operator login'
  $env:CMP_R9_SQL_ADMIN_PASSWORD=Read-Secret 'SQL backup operator password'
  Run-Node 'backup'
 }finally{foreach($name in @('CMP_R9_CONFIRM','CMP_R9_SQL_ADMIN','CMP_R9_SQL_ADMIN_PASSWORD')){Remove-Item "Env:$name" -ErrorAction SilentlyContinue}}
 exit
}
if($Mode -ne 'Setup'){Run-Node ($Mode.ToLowerInvariant());exit}
if(-not $FrontendPath){$FrontendPath=Read-Host 'Path to separate clean ctic-frontend checkout'}
$env:CMP_R9_FRONTEND_REPO=(Resolve-Path $FrontendPath).Path
if(Test-Path $env:CMP_R9_HOME){throw 'Install directory already exists. No overwrite or automatic cleanup.'}
Write-Host 'SQL Server Engine must be installed locally, running, TCP enabled, SQL authentication available.'
if(-not(Test-NetConnection -ComputerName 127.0.0.1 -Port $SqlPort -InformationLevel Quiet)){throw 'Local SQL TCP not reachable. Install/configure SQL Server Express or Developer first.'}
$confirm=Read-Host 'Type CREATE_NEW_LOCAL_P09_TEST_ONLY to create the new UAT database; no old data restored'
if($confirm -cne 'CREATE_NEW_LOCAL_P09_TEST_ONLY'){throw 'Cancelled.'}
foreach($dir in @($root,$env:CMP_R9_FRONTEND_REPO)){
 Push-Location $dir
 try{
  if((& git rev-parse --abbrev-ref HEAD) -ne 'feature/ux-fix-batch01'){throw 'Use existing feature branch.'}
  if((& git status --porcelain --untracked-files=no)){throw 'Tracked changes detected.'}
  foreach($name in @('.env','.env.local','.env.development','.env.development.local','.env.production','.env.production.local','.env.migration')){if(Test-Path $name){throw 'Existing environment file detected. Use a separate clean checkout.'}}
  & npm.cmd ci;if($LASTEXITCODE -ne 0){throw 'npm ci failed.'}
 }finally{Pop-Location}
}
New-Item -ItemType Directory -Path $env:CMP_R9_HOME | Out-Null
# Restrict generated credentials to the current Windows user and SYSTEM.
$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User
$acl=New-Object Security.AccessControl.DirectorySecurity
$acl.SetAccessRuleProtection($true,$false)
$inherit=[Security.AccessControl.InheritanceFlags]'ContainerInherit,ObjectInherit'
$prop=[Security.AccessControl.PropagationFlags]::None
$acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($sid,'FullControl',$inherit,$prop,'Allow')))
$system=New-Object Security.Principal.SecurityIdentifier('S-1-5-18')
$acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($system,'FullControl',$inherit,$prop,'Allow')))
Set-Acl -LiteralPath $env:CMP_R9_HOME -AclObject $acl
try{
 $env:CMP_R9_CONFIRM=$confirm
 $env:CMP_R9_SQL_PORT=[string]$SqlPort
 $env:CMP_R9_SQL_ADMIN=Read-Host 'SQL administrator login (e.g. sa)'
 $env:CMP_R9_SQL_ADMIN_PASSWORD=Read-Secret 'SQL administrator password'
 $env:CMP_R9_ADMIN_USERNAME=(Read-Host 'New CMP administrator username').Trim().ToLowerInvariant()
 $env:CMP_R9_ADMIN_EMAIL=Read-Host 'New CMP administrator email'
 $env:CMP_R9_ADMIN_NAME=Read-Host 'New CMP administrator full name'
 $env:CMP_R9_ADMIN_PASSWORD=Read-Secret 'New CMP administrator password (12-72 bytes)'
 Run-Node 'setup'
}finally{
 foreach($name in @('CMP_R9_SQL_ADMIN_PASSWORD','CMP_R9_ADMIN_PASSWORD','CMP_R9_SQL_ADMIN','CMP_R9_CONFIRM')){Remove-Item "Env:$name" -ErrorAction SilentlyContinue}
}
 -or $ExpectedFrontendSha -cnotmatch '^[a-f0-9]{40}
 $confirm=Read-Host 'Stop CMP and other writers first. Type BACKUP_LOCAL_P09_TEST_ONLY'
 if($confirm -cne 'BACKUP_LOCAL_P09_TEST_ONLY'){throw 'Cancelled.'}
 try{
  $env:CMP_R9_CONFIRM=$confirm
  $env:CMP_R9_SQL_ADMIN=Read-Host 'SQL backup operator login'
  $env:CMP_R9_SQL_ADMIN_PASSWORD=Read-Secret 'SQL backup operator password'
  Run-Node 'backup'
 }finally{foreach($name in @('CMP_R9_CONFIRM','CMP_R9_SQL_ADMIN','CMP_R9_SQL_ADMIN_PASSWORD')){Remove-Item "Env:$name" -ErrorAction SilentlyContinue}}
 exit
}
if($Mode -ne 'Setup'){Run-Node ($Mode.ToLowerInvariant());exit}
if(-not $FrontendPath){$FrontendPath=Read-Host 'Path to separate clean ctic-frontend checkout'}
$env:CMP_R9_FRONTEND_REPO=(Resolve-Path $FrontendPath).Path
if(Test-Path $env:CMP_R9_HOME){throw 'Install directory already exists. No overwrite or automatic cleanup.'}
Write-Host 'SQL Server Engine must be installed locally, running, TCP enabled, SQL authentication available.'
if(-not(Test-NetConnection -ComputerName 127.0.0.1 -Port $SqlPort -InformationLevel Quiet)){throw 'Local SQL TCP not reachable. Install/configure SQL Server Express or Developer first.'}
$confirm=Read-Host 'Type CREATE_NEW_LOCAL_P09_TEST_ONLY to create the new UAT database; no old data restored'
if($confirm -cne 'CREATE_NEW_LOCAL_P09_TEST_ONLY'){throw 'Cancelled.'}
foreach($dir in @($root,$env:CMP_R9_FRONTEND_REPO)){
 Push-Location $dir
 try{
  if((& git rev-parse --abbrev-ref HEAD) -ne 'feature/ux-fix-batch01'){throw 'Use existing feature branch.'}
  if((& git status --porcelain --untracked-files=no)){throw 'Tracked changes detected.'}
  foreach($name in @('.env','.env.local','.env.development','.env.development.local','.env.production','.env.production.local','.env.migration')){if(Test-Path $name){throw 'Existing environment file detected. Use a separate clean checkout.'}}
  & npm.cmd ci;if($LASTEXITCODE -ne 0){throw 'npm ci failed.'}
 }finally{Pop-Location}
}
New-Item -ItemType Directory -Path $env:CMP_R9_HOME | Out-Null
# Restrict generated credentials to the current Windows user and SYSTEM.
$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User
$acl=New-Object Security.AccessControl.DirectorySecurity
$acl.SetAccessRuleProtection($true,$false)
$inherit=[Security.AccessControl.InheritanceFlags]'ContainerInherit,ObjectInherit'
$prop=[Security.AccessControl.PropagationFlags]::None
$acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($sid,'FullControl',$inherit,$prop,'Allow')))
$system=New-Object Security.Principal.SecurityIdentifier('S-1-5-18')
$acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($system,'FullControl',$inherit,$prop,'Allow')))
Set-Acl -LiteralPath $env:CMP_R9_HOME -AclObject $acl
try{
 $env:CMP_R9_CONFIRM=$confirm
 $env:CMP_R9_SQL_PORT=[string]$SqlPort
 $env:CMP_R9_SQL_ADMIN=Read-Host 'SQL administrator login (e.g. sa)'
 $env:CMP_R9_SQL_ADMIN_PASSWORD=Read-Secret 'SQL administrator password'
 $env:CMP_R9_ADMIN_USERNAME=(Read-Host 'New CMP administrator username').Trim().ToLowerInvariant()
 $env:CMP_R9_ADMIN_EMAIL=Read-Host 'New CMP administrator email'
 $env:CMP_R9_ADMIN_NAME=Read-Host 'New CMP administrator full name'
 $env:CMP_R9_ADMIN_PASSWORD=Read-Secret 'New CMP administrator password (12-72 bytes)'
 Run-Node 'setup'
}finally{
 foreach($name in @('CMP_R9_SQL_ADMIN_PASSWORD','CMP_R9_ADMIN_PASSWORD','CMP_R9_SQL_ADMIN','CMP_R9_CONFIRM')){Remove-Item "Env:$name" -ErrorAction SilentlyContinue}
}
){throw 'Provide installed backend path, separate candidate frontend path and both approved full SHAs.'}
 $confirm=Read-Host 'Stop CMP and all other writers. Candidate checkouts must have npm ci. Type UPDATE_LOCAL_P09_TEST_ONLY'
 if($confirm -cne 'UPDATE_LOCAL_P09_TEST_ONLY'){throw 'Cancelled.'}
 try{
  $env:CMP_R9_CONFIRM=$confirm
  $env:CMP_R10_OLD_BACKEND=(Resolve-Path $InstalledBackendPath).Path
  $env:CMP_R9_FRONTEND_REPO=(Resolve-Path $FrontendPath).Path
  $env:CMP_R10_BACKEND_SHA=$ExpectedBackendSha
  $env:CMP_R10_FRONTEND_SHA=$ExpectedFrontendSha
  $env:CMP_R9_SQL_ADMIN=Read-Host 'SQL backup operator login'
  $env:CMP_R9_SQL_ADMIN_PASSWORD=Read-Secret 'SQL backup operator password'
  $env:CMP_R9_ADMIN_PASSWORD=Read-Secret 'Installed CMP administrator password (login smoke)'
  Run-Node 'update'
 }finally{foreach($name in @('CMP_R9_CONFIRM','CMP_R9_SQL_ADMIN','CMP_R9_SQL_ADMIN_PASSWORD','CMP_R9_ADMIN_PASSWORD','CMP_R10_OLD_BACKEND','CMP_R9_FRONTEND_REPO','CMP_R10_BACKEND_SHA','CMP_R10_FRONTEND_SHA')){Remove-Item "Env:$name" -ErrorAction SilentlyContinue}}
 exit
}
if($Mode -eq 'Backup'){
 $confirm=Read-Host 'Stop CMP and other writers first. Type BACKUP_LOCAL_P09_TEST_ONLY'
 if($confirm -cne 'BACKUP_LOCAL_P09_TEST_ONLY'){throw 'Cancelled.'}
 try{
  $env:CMP_R9_CONFIRM=$confirm
  $env:CMP_R9_SQL_ADMIN=Read-Host 'SQL backup operator login'
  $env:CMP_R9_SQL_ADMIN_PASSWORD=Read-Secret 'SQL backup operator password'
  Run-Node 'backup'
 }finally{foreach($name in @('CMP_R9_CONFIRM','CMP_R9_SQL_ADMIN','CMP_R9_SQL_ADMIN_PASSWORD')){Remove-Item "Env:$name" -ErrorAction SilentlyContinue}}
 exit
}
if($Mode -ne 'Setup'){Run-Node ($Mode.ToLowerInvariant());exit}
if(-not $FrontendPath){$FrontendPath=Read-Host 'Path to separate clean ctic-frontend checkout'}
$env:CMP_R9_FRONTEND_REPO=(Resolve-Path $FrontendPath).Path
if(Test-Path $env:CMP_R9_HOME){throw 'Install directory already exists. No overwrite or automatic cleanup.'}
Write-Host 'SQL Server Engine must be installed locally, running, TCP enabled, SQL authentication available.'
if(-not(Test-NetConnection -ComputerName 127.0.0.1 -Port $SqlPort -InformationLevel Quiet)){throw 'Local SQL TCP not reachable. Install/configure SQL Server Express or Developer first.'}
$confirm=Read-Host 'Type CREATE_NEW_LOCAL_P09_TEST_ONLY to create the new UAT database; no old data restored'
if($confirm -cne 'CREATE_NEW_LOCAL_P09_TEST_ONLY'){throw 'Cancelled.'}
foreach($dir in @($root,$env:CMP_R9_FRONTEND_REPO)){
 Push-Location $dir
 try{
  if((& git rev-parse --abbrev-ref HEAD) -ne 'feature/ux-fix-batch01'){throw 'Use existing feature branch.'}
  if((& git status --porcelain --untracked-files=no)){throw 'Tracked changes detected.'}
  foreach($name in @('.env','.env.local','.env.development','.env.development.local','.env.production','.env.production.local','.env.migration')){if(Test-Path $name){throw 'Existing environment file detected. Use a separate clean checkout.'}}
  & npm.cmd ci;if($LASTEXITCODE -ne 0){throw 'npm ci failed.'}
 }finally{Pop-Location}
}
New-Item -ItemType Directory -Path $env:CMP_R9_HOME | Out-Null
# Restrict generated credentials to the current Windows user and SYSTEM.
$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User
$acl=New-Object Security.AccessControl.DirectorySecurity
$acl.SetAccessRuleProtection($true,$false)
$inherit=[Security.AccessControl.InheritanceFlags]'ContainerInherit,ObjectInherit'
$prop=[Security.AccessControl.PropagationFlags]::None
$acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($sid,'FullControl',$inherit,$prop,'Allow')))
$system=New-Object Security.Principal.SecurityIdentifier('S-1-5-18')
$acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($system,'FullControl',$inherit,$prop,'Allow')))
Set-Acl -LiteralPath $env:CMP_R9_HOME -AclObject $acl
try{
 $env:CMP_R9_CONFIRM=$confirm
 $env:CMP_R9_SQL_PORT=[string]$SqlPort
 $env:CMP_R9_SQL_ADMIN=Read-Host 'SQL administrator login (e.g. sa)'
 $env:CMP_R9_SQL_ADMIN_PASSWORD=Read-Secret 'SQL administrator password'
 $env:CMP_R9_ADMIN_USERNAME=(Read-Host 'New CMP administrator username').Trim().ToLowerInvariant()
 $env:CMP_R9_ADMIN_EMAIL=Read-Host 'New CMP administrator email'
 $env:CMP_R9_ADMIN_NAME=Read-Host 'New CMP administrator full name'
 $env:CMP_R9_ADMIN_PASSWORD=Read-Secret 'New CMP administrator password (12-72 bytes)'
 Run-Node 'setup'
}finally{
 foreach($name in @('CMP_R9_SQL_ADMIN_PASSWORD','CMP_R9_ADMIN_PASSWORD','CMP_R9_SQL_ADMIN','CMP_R9_CONFIRM')){Remove-Item "Env:$name" -ErrorAction SilentlyContinue}
}
