[CmdletBinding()]
param(
 [ValidateSet('Check','Prepare','Install')][string]$Mode='Check',
 [string]$SourceRoot=(Join-Path $env:USERPROFILE 'CTIC-CMP-R10'),
 [string]$InstallHome=(Join-Path $env:LOCALAPPDATA 'CTIC-CMP-R9'),
 [ValidateRange(1,65535)][int]$SqlPort=1433
)
$ErrorActionPreference='Stop'
if($env:NODE_ENV -eq 'production'){throw 'Production context prohibited.'}
$release=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'release.json') -Raw | ConvertFrom-Json
if($release.branch -cnotin @('feature/ux-fix-batch01','feature/ctic-recommendation-ux') -or $release.database -cne 'CTIC_Certification_P09_test'){throw 'Invalid release manifest.'}
$isCandidateBranch=$release.branch -ceq 'feature/ctic-recommendation-ux'
if($release.backend.repo -cne 'vuanhtuan161094-byte/ctic-backend' -or $release.frontend.repo -cne 'vuanhtuan161094-byte/ctic-frontend'){throw 'Invalid release repository.'}
$backendGates=@('CMP Backend Quality','CMP Dependency Audit','CMP Clean SQL Install','CMP Operational Readiness')
$frontendGates=@('CMP Frontend Quality','CMP Dependency Audit','CMP Browser Quality')
if($isCandidateBranch){$frontendGates+= 'CMP Focused Visual QA'}
foreach($item in @($release.backend,$release.frontend)){
 $required=if($item.repo -eq $release.backend.repo){$backendGates}else{$frontendGates}
 if($item.sha -cnotmatch '^[a-f0-9]{40}$' -or @($item.runs).Count -ne $required.Count){throw 'Invalid SHA or run list.'}
 foreach($name in $required){if(@($item.runs | Where-Object {$_.name -ceq $name -and $_.id -gt 0}).Count -ne 1){throw 'Missing or duplicate required gate.'}}
}
$root=[IO.Path]::GetFullPath($SourceRoot).TrimEnd('\','/')
$privateHome=[IO.Path]::GetFullPath($InstallHome).TrimEnd('\','/')
if($root -cnotmatch '^[A-Za-z]:\\.+' -or $privateHome -cnotmatch '^[A-Za-z]:\\.+'){throw 'Use local absolute non-root paths.'}
function Is-Within([string]$Child,[string]$Parent){
 return $Child.Equals($Parent,[StringComparison]::OrdinalIgnoreCase) -or $Child.StartsWith($Parent+'\',[StringComparison]::OrdinalIgnoreCase)
}
if(-not $root -or -not $privateHome -or (Is-Within $root $privateHome) -or (Is-Within $privateHome $root)){throw 'Source root and private install home must be separate.'}
function Assert-NoRedirect([string]$Dir){
 $cursor=$Dir
 while($cursor){
  if(Test-Path -LiteralPath $cursor){
   $item=Get-Item -LiteralPath $cursor -Force
   if($item.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Redirected paths are prohibited.'}
  }
  $parentDir=Split-Path -Parent $cursor
  if(-not $parentDir -or $parentDir -eq $cursor){break}
  $cursor=$parentDir
 }
}
Assert-NoRedirect $root
Assert-NoRedirect $privateHome
function Has-Tool([string]$Name){return [bool](Get-Command $Name -ErrorAction SilentlyContinue)}
function Get-NodeReady {
 if(-not(Has-Tool 'node.exe')){return $false}
 $v=& node.exe --version
 return ($LASTEXITCODE -eq 0 -and "$v" -cmatch '^v24\.' -and (Has-Tool 'npm.cmd'))
}
function Test-SqlPort {
 $client=New-Object Net.Sockets.TcpClient
 try{
  $task=$client.ConnectAsync('127.0.0.1',$SqlPort)
  return ($task.Wait(1500) -and $client.Connected)
 }catch{return $false}finally{$client.Dispose()}
}
function Assert-Gates {
 foreach($item in @($release.backend,$release.frontend)){
  foreach($run in $item.runs){
   $uri='https://api.github.com/repos/'+$item.repo+'/actions/runs/'+[long]$run.id
   $actual=Invoke-RestMethod -Uri $uri -Headers @{'Accept'='application/vnd.github+json';'X-GitHub-Api-Version'='2022-11-28'} -UserAgent 'CTIC-CMP-R10-handover' -TimeoutSec 30
   if($actual.head_sha -cne $item.sha -or $actual.name -cne $run.name -or $actual.event -cne 'push' -or $actual.status -cne 'completed' -or $actual.conclusion -cne 'success' -or ($isCandidateBranch -and $actual.head_branch -cne $release.branch)){
    throw ("Exact release gate not PASS: "+$item.repo+" / "+$run.name+". Do not install.")
   }
   Write-Host ("PASS "+$item.repo+" / "+$run.name+" / "+$run.id)
  }
 }
}
function Run-Git([string[]]$GitArgs){
 & git.exe @GitArgs
 if($LASTEXITCODE -ne 0){throw 'Git operation failed; do not reuse partial checkout.'}
}
function Assert-Checkout([string]$Dir,$Item){
 Assert-NoRedirect $Dir
 if(-not(Test-Path -LiteralPath $Dir -PathType Container)){throw 'Checkout missing.'}
 $head=& git.exe -C $Dir rev-parse HEAD
 if($LASTEXITCODE -ne 0 -or "$head" -cne $Item.sha){throw 'Checkout SHA mismatch.'}
 $branch=& git.exe -C $Dir rev-parse --abbrev-ref HEAD
 if($LASTEXITCODE -ne 0 -or "$branch" -cne $release.branch){throw 'Checkout branch mismatch.'}
 $dirty=& git.exe -C $Dir status --porcelain --untracked-files=no
 if($LASTEXITCODE -ne 0 -or $dirty){throw 'Tracked local changes detected.'}
 $origin=& git.exe -C $Dir remote get-url origin
 if($LASTEXITCODE -ne 0 -or "$origin" -cne ('https://github.com/'+$Item.repo+'.git')){throw 'Unexpected Git origin.'}
 foreach($name in @('.env','.env.local','.env.development','.env.development.local','.env.production','.env.production.local','.env.migration')){
  if(Test-Path -LiteralPath (Join-Path $Dir $name)){throw 'Existing environment file; use a new clean checkout.'}
 }
}
function Assert-CandidatePair([string]$BackendDir){
 if(-not $isCandidateBranch){return}
 $pair=Get-Content -LiteralPath (Join-Path $BackendDir 'docs/uat/CMP_RELEASE_CANDIDATE.json') -Raw | ConvertFrom-Json
 if($pair.branch -cne $release.branch -or $pair.frontend_sha -cne $release.frontend.sha){throw 'Release pair differs from the backend candidate gate pin.'}
}
function Get-Checkout([string]$Dir,$Item){
 if(Test-Path -LiteralPath $Dir){throw 'Target already exists; no overwrite.'}
 Run-Git @('clone','--single-branch','--branch',$release.branch,('https://github.com/'+$Item.repo+'.git'),$Dir)
 # Only this freshly created local checkout is moved to the tested ancestor.
 # No remote ref changes, no force, no operation on a pre-existing checkout.
 Run-Git @('-C',$Dir,'merge-base','--is-ancestor',$Item.sha,'HEAD')
 Run-Git @('-C',$Dir,'reset','--keep',$Item.sha)
 Assert-Checkout $Dir $Item
}
$gitReady=Has-Tool 'git.exe'
$nodeReady=Get-NodeReady
$sqlReady=Test-SqlPort
$report=[ordered]@{mode=$Mode;git=$gitReady;node24=$nodeReady;localSqlTcp=$sqlReady;sqlPort=$SqlPort;sourceRoot=$root;installHome=$privateHome;installHomeExists=(Test-Path -LiteralPath $privateHome);libreOfficeDetected=((Has-Tool 'soffice.exe') -or (Test-Path -LiteralPath (Join-Path $env:ProgramFiles 'LibreOffice\program\soffice.exe')))}
Write-Host ($report | ConvertTo-Json)
if($Mode -eq 'Check'){
 Write-Host 'Read-only local check. SQL TCP is not proof of SQL authentication or database identity.'
 $global:LASTEXITCODE=0
 return
}
if(-not $gitReady -or -not $nodeReady){throw 'Install Git and Node.js 24 LTS before continuing.'}
Assert-Gates
$backend=Join-Path $root 'ctic-backend'
$frontend=Join-Path $root 'ctic-frontend'
if($Mode -eq 'Prepare'){
 if(Test-Path -LiteralPath $root){throw 'Choose a new source root. No existing directory will be overwritten.'}
 if(Test-Path -LiteralPath $privateHome){throw 'Existing install home detected; clean installation is not authorized.'}
 if((Read-Host 'Type PREPARE_R10_LOCAL_ONLY to download the exact tested source pair') -cne 'PREPARE_R10_LOCAL_ONLY'){throw 'Cancelled.'}
 New-Item -ItemType Directory -Path $root | Out-Null
 Get-Checkout $backend $release.backend
 Get-Checkout $frontend $release.frontend
 Assert-CandidatePair $backend
 Write-Host 'PREPARE_PASS. Install SQL Server locally if needed, then run Mode Install.'
 return
}
if(-not $sqlReady){throw 'Local SQL TCP unavailable. Install/configure SQL Server Express or Developer first.'}
if(Test-Path -LiteralPath $privateHome){throw 'Existing installation home detected. Never rerun clean setup into it.'}
Assert-Checkout $backend $release.backend
Assert-Checkout $frontend $release.frontend
Assert-CandidatePair $backend
$setup=Join-Path $backend 'scripts\install\CMP-CLEAN-INSTALL.ps1'
& powershell.exe -NoProfile -File $setup -Mode Setup -FrontendPath $frontend -SqlPort $SqlPort -InstallHome $privateHome
if($LASTEXITCODE -ne 0){throw 'Setup failed. Preserve all partial state for DBA inspection; never repeat setup blindly.'}
$receiptPath=Join-Path $privateHome 'clean-install-receipt.json'
if(-not(Test-Path -LiteralPath $receiptPath -PathType Leaf)){throw 'Setup did not produce a receipt.'}
$receipt=Get-Content -LiteralPath $receiptPath -Raw | ConvertFrom-Json
if($receipt.status -cne 'CLEAN_INSTALL_PASS' -or $receipt.backend_sha -cne $release.backend.sha -or $receipt.frontend_sha -cne $release.frontend.sha){throw 'Install receipt mismatch.'}
Write-Host 'INSTALL_PASS. Start CMP_START.cmd from the prepared backend; use the private install home if customized.'
