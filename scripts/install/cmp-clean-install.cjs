'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {spawn,spawnSync,execFileSync}=require('node:child_process');
const {createRequire}=require('node:module');
const {storageTree}=require('./cmp-storage-snapshot.cjs');
const ROOT=path.resolve(__dirname,'../..');
const DB='CTIC_Certification_P09_test';
const BRANCHES=new Set(['feature/ux-fix-batch01','feature/ctic-recommendation-ux']);
const CONFIRM='CREATE_NEW_LOCAL_P09_TEST_ONLY';
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const pw=()=>crypto.randomBytes(24).toString('hex')+'Aa1!';
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
function fail(s){throw Error(s);}
function safeInputs(e){
 if(e.NODE_ENV==='production'||e.CMP_R9_CONFIRM!==CONFIRM)fail('Explicit clean-install authorization required; production prohibited');
 const port=Number(e.CMP_R9_SQL_PORT??1433);
 if(!Number.isInteger(port)||port<1||port>65535)fail('Invalid SQL port');
 if(!e.CMP_R9_SQL_ADMIN||!e.CMP_R9_SQL_ADMIN_PASSWORD)fail('SQL administrator credentials required');
 if(!/^[a-z0-9_.-]{3,50}$/.test(e.CMP_R9_ADMIN_USERNAME??''))fail('Invalid CMP administrator username');
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.CMP_R9_ADMIN_EMAIL??''))fail('Invalid CMP administrator email');
 if(!e.CMP_R9_ADMIN_NAME?.trim()||e.CMP_R9_ADMIN_NAME.length>200)fail('Administrator name required');
 if(Buffer.byteLength(e.CMP_R9_ADMIN_PASSWORD??'')<12||Buffer.byteLength(e.CMP_R9_ADMIN_PASSWORD??'')>72)fail('CMP password must be 12-72 UTF-8 bytes');
 if(!e.CMP_R9_HOME||!path.isAbsolute(e.CMP_R9_HOME)||!e.CMP_R9_FRONTEND_REPO||!path.isAbsolute(e.CMP_R9_FRONTEND_REPO))fail('Absolute install directory and frontend checkout required');
 return {port,home:path.resolve(e.CMP_R9_HOME),frontend:path.resolve(e.CMP_R9_FRONTEND_REPO)};
}
function git(dir,args){return execFileSync('git',args,{cwd:dir,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();}
function checkout(dir,expected){
 const dirty=git(dir,['status','--porcelain','--untracked-files=no']);
 if(dirty)fail('Tracked local changes in '+path.basename(dir)+': '+dirty.split('\n').slice(0,15).join('; ')+'; use a clean checkout');
 const head=git(dir,['rev-parse','HEAD']);
 if(expected&&head!==expected)fail('Checkout SHA differs from installed release');
 // The source checkout must be the existing feature branch or a pinned detached CI checkout.
 const branch=git(dir,['rev-parse','--abbrev-ref','HEAD']);
 if(!BRANCHES.has(branch)&&!(branch==='HEAD'&&process.env.GITHUB_ACTIONS==='true'))fail('Use an approved existing feature branch');
 for(const name of ['.env','.env.local','.env.development','.env.development.local','.env.production','.env.production.local','.env.migration']){
  if(fs.existsSync(path.join(dir,name)))fail('Existing local environment file detected; use a separate clean checkout, do not overwrite it');
 }
 return head;
}
function outside(home,dir){const rel=path.relative(dir,home);return rel!==''&&(rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel));}
function configPath(home){return path.join(home,'installation.private.json');}
function writeConfig(c,first=false){
 fs.writeFileSync(configPath(c.home),JSON.stringify(c,null,2)+'\n',{mode:0o600,flag:first?'wx':'w'});
}
function sqlConfig(port,user,password,database){return {server:'127.0.0.1',port,user,password,database,connectionTimeout:15000,requestTimeout:180000,pool:{max:2,min:0,idleTimeoutMillis:5000},options:{encrypt:true,trustServerCertificate:true,enableArithAbort:true}};}
function url(c,user,password){return 'sqlserver://127.0.0.1:'+c.port+';database='+DB+';schema=dbo;user='+user+';password={'+password+'};encrypt=true;trustServerCertificate=true';}
function runtimeEnv(c){
 const e={...process.env};
 for(const k of Object.keys(e))if(/^(CMP_R9_SQL_ADMIN|CMP_R9_ADMIN_PASSWORD|CMP_R10_|MIGRATION_DATABASE_URL|CMP_DEMO_ADMIN_BOOTSTRAP|CMP_P08_QMR_USER_IDS|CMP_P08_F10_APPROVER_IDS|CMP_P08_ENFORCE_F10|ALLOW_RUNTIME_MIGRATION_CREDENTIALS)/i.test(k))delete e[k];
 return {...e,NODE_ENV:'development',HOST:'127.0.0.1',PORT:'3000',DATABASE_URL:url(c,c.runtimeUser,c.runtimePassword),STORAGE_ROOT:c.storage,JWT_SECRET:c.jwt,
  PUBLIC_REGISTRATION_ENABLED:'false',CMP_DEMO_ADMIN_BOOTSTRAP_ENABLED:'false',CORS_ALLOW_PRIVATE_NETWORK:'false',CORS_ORIGINS:'http://127.0.0.1:5173',
  PUBLIC_BASE_URL:'http://127.0.0.1:3000',FRONTEND_BASE_URL:'http://127.0.0.1:5173',CERTIFICATION_BODY_SHORT_NAME:'CTIC',SWAGGER_ENABLED:'false'};
}
function frontendEnv(){
 const e={...process.env};
 for(const k of Object.keys(e))if(/^(CMP_R9_|CMP_R10_|DATABASE_URL|MIGRATION_DATABASE_URL|JWT_SECRET|VITE_)/i.test(k))delete e[k];
 return {...e,NODE_ENV:'development',VITE_API_BASE_URL:'http://127.0.0.1:3000',VITE_PUBLIC_API_BASE_URL:'http://127.0.0.1:3000',VITE_BRAND_SHORT_NAME:'CTIC',VITE_DOCUMENT_CODE_PREFIX:'CTIC'};
}
function runNode(dir,relative,args,env){
 const r=spawnSync(process.execPath,[path.join(dir,relative),...args],{cwd:dir,env,encoding:'utf8',timeout:600000,maxBuffer:16*1024*1024,windowsHide:true});
 // Never emit credentials, connection strings or arbitrary child environment dumps.
 if(r.status!==0){
  const output=String(r.stdout??'')+'\n'+String(r.stderr??'');
  const redacted=output.replace(/sqlserver:\/\/[^\r\n]+/gi,'[SQL URL redacted]').replace(/(password|pwd|secret|token)\s*[:=]\s*[^\s;]+/gi,'$1=[redacted]');
  const codes=redacted.match(/\bP\d{4}\b/g)||[];
  console.error(redacted.split('\n').filter(x=>/Error:|DATABASE CONTRACT: FAIL|Missing tables|Missing columns|Type mismatches|Nullability mismatches|Migration name:|Database error code:|Database error:|error TS/.test(x)).slice(0,20).map(x=>x.replace(/[a-f0-9]{48}Aa1!/g,'[redacted]')).join('\n'));
  fail(relative+' failed (exit '+String(r.status)+', '+[...new Set(codes)].join(',')+'). Do not rerun setup over partial database.');
 }
 console.log('PASS '+relative+' '+args.join(' '));
}
function driver(){return createRequire(require.resolve('@prisma/adapter-mssql'))('mssql');}
async function connect(config){return new (driver().ConnectionPool)(config).connect();}
async function identity(pool,expected){
 const r=(await pool.request().query("SELECT DB_NAME() AS db, CONVERT(nvarchar(128),SERVERPROPERTY('ServerName')) AS server_name, ORIGINAL_LOGIN() AS login_name")).recordset[0];
 if(r?.db!==expected||!r.server_name||!r.login_name)fail('SQL identity mismatch');
 return r;
}
async function provision(master,c){
 await identity(master,'master');
 const existing=await master.request().input('db',driver().NVarChar,DB).query('SELECT DB_ID(@db) AS dbid');
 if(existing.recordset[0]?.dbid!=null)fail('Target database already exists; clean install refuses any overwrite');
 await master.request().batch('CREATE DATABASE ['+DB+']');
 for(const [name,password] of [[c.runtimeUser,c.runtimePassword],[c.migrationUser,c.migrationPassword]]){
  // Identifiers/passwords exclusively generated here (hex + fixed safe suffix).
  if(!/^cmp_r9_(runtime|migration)_[a-f0-9]{12}$/.test(name)||!/^[a-f0-9]{48}Aa1!$/.test(password))fail('Invalid generated principal');
  await master.request().batch("CREATE LOGIN ["+name+"] WITH PASSWORD=N'"+password+"', DEFAULT_DATABASE=["+DB+"], CHECK_POLICY=ON");
 }
 const dba=await connect({...c.dbaConfig,database:DB});
 try{
  await identity(dba,DB);
  await dba.request().batch('CREATE USER ['+c.runtimeUser+'] FOR LOGIN ['+c.runtimeUser+']; CREATE USER ['+c.migrationUser+'] FOR LOGIN ['+c.migrationUser+']; ALTER ROLE db_datareader ADD MEMBER ['+c.runtimeUser+']; ALTER ROLE db_datawriter ADD MEMBER ['+c.runtimeUser+']; ALTER ROLE db_owner ADD MEMBER ['+c.migrationUser+']; GRANT VIEW DEFINITION TO ['+c.runtimeUser+'];');
 }finally{await dba.close();}
}
async function seedAndInspect(c,e){
 const {PrismaClient,Prisma}=require('@prisma/client');
 const {PrismaMssql}=require('@prisma/adapter-mssql');
 const prisma=new PrismaClient({adapter:new PrismaMssql(sqlConfig(c.port,c.runtimeUser,c.runtimePassword,DB))});
 try{
  const row=(await prisma.$queryRawUnsafe("SELECT DB_NAME() AS db, USER_NAME() AS principal, IS_ROLEMEMBER(N'db_owner') AS owner_role, IS_ROLEMEMBER(N'db_ddladmin') AS ddl_role, IS_SRVROLEMEMBER(N'sysadmin') AS sysadmin_role, HAS_PERMS_BY_NAME(DB_NAME(),N'DATABASE',N'CREATE TABLE') AS ddl, HAS_PERMS_BY_NAME(N'dbo',N'SCHEMA',N'ALTER') AS schema_alter"))[0];
  if(row?.db!==DB||row.principal!==c.runtimeUser||['owner_role','ddl_role','sysadmin_role','ddl','schema_alter'].some(k=>row[k]==null||Number(row[k])!==0))fail('Runtime principal is not isolated');
  const {seedRoles,permissions,roleDefinitions}=require('../../prisma/seed.js');
  await seedRoles(prisma);
  const password_hash=await require('bcrypt').hash(e.CMP_R9_ADMIN_PASSWORD,12);
  await prisma.$transaction(async tx=>{
   if(await tx.users.count()!==0)fail('New installation must have no existing users');
   const admin=await tx.roles.findUnique({where:{role_name:'admin'}});
   if(!admin)fail('Admin role missing');
   const user=await tx.users.create({data:{username:e.CMP_R9_ADMIN_USERNAME,email:e.CMP_R9_ADMIN_EMAIL.toLowerCase(),full_name:e.CMP_R9_ADMIN_NAME.trim(),password_hash,status:'active'}});
   await tx.user_roles.create({data:{role_id:admin.id,user_id:user.id}});
   await tx.audit_logs.create({data:{user_id:user.id,action:'CLEAN_INSTALL_INITIAL_ADMIN',entity_type:'user',entity_id:user.id,outcome:'success',details_json:JSON.stringify({database:DB,backend_sha:c.backendSha})}});
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
  const counts={users:await prisma.users.count(),customers:await prisma.customers.count(),experts:await prisma.experts.count(),projects:await prisma.certification_projects.count(),
   roles:await prisma.roles.count(),permissions:await prisma.permissions.count(),schemes:await prisma.certification_schemes.count(),standard_editions:await prisma.standard_editions.count(),iaf:await prisma.iaf_scopes.count(),nace:await prisma.nace_iaf_mappings.count(),templates:await prisma.controlled_template_versions.count()};
  if(counts.users!==1||counts.customers||counts.experts||counts.projects||counts.roles<Object.keys(roleDefinitions).length||counts.permissions<permissions.length)fail('Unexpected fresh database data');
  return counts;
 }finally{await prisma.$disconnect();}
}
async function waitHttp(endpoint,child){
 for(let i=0;i<90;i++){
  if(child.exitCode!==null||child.signalCode)fail('Application process exited before health check');
  try{const r=await fetch(endpoint,{signal:AbortSignal.timeout(2000)});if(r.ok)return r;}catch{}
  await delay(1000);
 }
 fail('Local health check timed out');
}
async function portFree(port){
 const net=require('node:net');
 await new Promise((resolve,reject)=>{const s=net.createServer();s.once('error',()=>reject(Error('Local port '+port+' is in use; stop the existing process yourself')));s.listen(port,'127.0.0.1',()=>s.close(resolve));});
}
async function launch(c,smokePassword){
 await portFree(3000);await portFree(5173);
 const children=[];
 const stop=()=>{for(const child of children)if(child.exitCode===null&&!child.signalCode)child.kill();};
 const start=(dir,file,args,env)=>{const child=spawn(process.execPath,[path.join(dir,file),...args],{cwd:dir,env,stdio:'inherit',windowsHide:true});children.push(child);return child;};
 const onSignal=()=>{stop();process.exitCode=130;};
 process.once('SIGINT',onSignal);process.once('SIGTERM',onSignal);
 try{
  const backend=start(ROOT,'dist/main.js',[],runtimeEnv(c));
  await waitHttp('http://127.0.0.1:3000/health',backend);
  const frontend=start(c.frontend,'node_modules/vite/bin/vite.js',['--config','vite.ctic.config.ts','--host','127.0.0.1','--port','5173','--strictPort'],frontendEnv());
  await waitHttp('http://127.0.0.1:5173/',frontend);
  if(smokePassword){
   const login=await fetch('http://127.0.0.1:3000/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username:c.adminUsername,password:smokePassword}),signal:AbortSignal.timeout(15000)});
   if(!login.ok)fail('Initial admin login failed');
   const data=await login.json();const token=data.access_token??data.accessToken;
   if(!token)fail('Initial admin access token missing');
   const me=await fetch('http://127.0.0.1:3000/auth/me',{headers:{authorization:'Bearer '+token},signal:AbortSignal.timeout(15000)});
   if(!me.ok||!(await me.json()).user?.roles?.some(r=>String(r).trim().toUpperCase()==='ADMIN'))fail('Initial admin access role missing');
   const denied=await fetch('http://127.0.0.1:3000/auth/me');
   if(denied.status!==401)fail('Anonymous auth boundary failed');
   console.log('PASS actual SQL-backed login, ADMIN access and anonymous denial; frontend HTTP ready');
  }else{
   console.log('CMP ready at http://127.0.0.1:5173/ — close this console or Ctrl+C to stop.');
   await Promise.race(children.map(child=>new Promise(resolve=>child.once('exit',resolve))));
   if(process.exitCode!==130)fail('One CMP process stopped');
  }
 }finally{
  stop();process.removeListener('SIGINT',onSignal);process.removeListener('SIGTERM',onSignal);
  await Promise.all(children.map(child=>child.exitCode!==null||child.signalCode?Promise.resolve():new Promise(resolve=>{child.once('exit',resolve);setTimeout(resolve,5000).unref();})));
 }
}
async function backupInitial(master,c,snapshotName='initial-storage-snapshot'){
 await identity(master,'master');
 const folder=(await master.request().query("SELECT CONVERT(nvarchar(4000),SERVERPROPERTY('InstanceDefaultBackupPath')) AS folder")).recordset[0]?.folder;
 if(!folder)fail('SQL Server default backup directory unavailable');
 const file=folder.replace(/[\\/]+$/,'')+(folder.includes('\\')?'\\':'/')+DB+'_R9_'+crypto.randomBytes(8).toString('hex')+'.bak';
 await master.request().input('file',driver().NVarChar(4000),file).query('BACKUP DATABASE ['+DB+'] TO DISK=@file WITH COPY_ONLY, CHECKSUM');
 await master.request().input('file',driver().NVarChar(4000),file).query('RESTORE VERIFYONLY FROM DISK=@file WITH CHECKSUM');
 const header=(await master.request().input('file',driver().NVarChar(4000),file).query('RESTORE HEADERONLY FROM DISK=@file')).recordset;
 if(header.length!==1||header[0].DatabaseName!==DB||!header[0].BackupSetGUID)fail('SQL backup header identity mismatch');
 const snapshot=path.join(c.home,snapshotName),before=storageTree(c.storage);
 fs.mkdirSync(snapshot);
 fs.cpSync(c.storage,path.join(snapshot,'storage'),{recursive:true,errorOnExist:true,force:false});
 const tree=storageTree(path.join(snapshot,'storage'));
 if(before!==tree||storageTree(c.storage)!==tree)fail('Storage snapshot changed during backup');
 const evidence={database:DB,backup_set_guid:String(header[0].BackupSetGUID).toLowerCase(),storage_sha256:tree};
 fs.writeFileSync(path.join(snapshot,'storage-manifest.json'),JSON.stringify(evidence,null,2)+'\n',{flag:'wx',mode:0o600});
 return {sql_backup_verified:true,sql_backup_path:file,storage_snapshot:snapshot,...evidence};
}
function load(home,checkouts=true){
 const c=JSON.parse(fs.readFileSync(configPath(home),'utf8'));
 if(c.home!==path.resolve(home)||c.db!==DB||c.phase!=='READY'||c.storage!==path.join(c.home,DB)||!outside(c.home,ROOT)||!outside(c.home,c.frontend))fail('Invalid or incomplete installation configuration');
 if(!/^cmp_r9_runtime_[a-f0-9]{12}$/.test(c.runtimeUser)||!/^cmp_r9_migration_[a-f0-9]{12}$/.test(c.migrationUser))fail('Invalid SQL principal');
 if(fs.readFileSync(path.join(c.storage,'.cmp-staging-only'),'utf8').trim()!==DB)fail('Storage identity mismatch');
 if(checkouts){checkout(ROOT,c.backendSha);checkout(c.frontend,c.frontendSha);}return c;
}
async function setup(e){
 const {port,home,frontend}=safeInputs(e);
 if(!outside(home,ROOT)||!outside(home,frontend))fail('Install home must be outside source checkouts');
 const backendSha=checkout(ROOT),frontendSha=checkout(frontend);
 if(!fs.existsSync(path.join(ROOT,'node_modules','prisma','build','index.js'))||!fs.existsSync(path.join(frontend,'node_modules','vite','bin','vite.js')))fail('Install dependencies with npm ci in both checkouts first');
 if(!fs.existsSync(home)||fs.lstatSync(home).isSymbolicLink()||fs.realpathSync(home)!==home||fs.readdirSync(home).length)fail('Install directory must be an existing, empty, non-redirected private directory');
 await portFree(3000);await portFree(5173);
 const suffix=crypto.randomBytes(6).toString('hex');
 const c={phase:'INSTALLING',db:DB,home,frontend,port,backendSha,frontendSha,storage:path.join(home,DB),runtimeUser:'cmp_r9_runtime_'+suffix,runtimePassword:pw(),migrationUser:'cmp_r9_migration_'+suffix,migrationPassword:pw(),jwt:crypto.randomBytes(48).toString('hex'),adminUsername:e.CMP_R9_ADMIN_USERNAME};
 if(process.env.GITHUB_ACTIONS==='true')for(const secret of [c.runtimePassword,c.migrationPassword,c.jwt])console.log('::add-mask::'+secret);
 const master=await connect(sqlConfig(port,e.CMP_R9_SQL_ADMIN,e.CMP_R9_SQL_ADMIN_PASSWORD,'master'));
 try{
  writeConfig(c,true);
  await provision(master,{...c,dbaConfig:sqlConfig(port,e.CMP_R9_SQL_ADMIN,e.CMP_R9_SQL_ADMIN_PASSWORD,DB)});
  for(const d of [c.storage,...['documents','temp','backups'].map(x=>path.join(c.storage,x))])fs.mkdirSync(d);
  fs.writeFileSync(path.join(c.storage,'.cmp-staging-only'),DB+'\n',{flag:'wx'});
  const env=runtimeEnv(c),migrationUrl=url(c,c.migrationUser,c.migrationPassword);
  runNode(ROOT,'node_modules/prisma/build/index.js',['migrate','deploy'],{...env,DATABASE_URL:migrationUrl,MIGRATION_DATABASE_URL:migrationUrl});
  runNode(ROOT,'node_modules/prisma/build/index.js',['generate'],env);
  const migration=await connect(sqlConfig(port,c.migrationUser,c.migrationPassword,DB));
  try{await identity(migration,DB);await migration.request().batch('DENY INSERT, UPDATE, DELETE ON dbo._prisma_migrations TO ['+c.runtimeUser+']');}finally{await migration.close();}
  runNode(ROOT,'scripts/database-schema-contract-patch36c1.cjs',[],env);
  const counts=await seedAndInspect(c,e);
  runNode(ROOT,'node_modules/@nestjs/cli/bin/nest.js',['build'],env);
  runNode(ROOT,'scripts/copy-report-assets.cjs',[],env);
  runNode(frontend,'node_modules/vite/bin/vite.js',['build','--config','vite.ctic.config.ts'],frontendEnv());
  await launch(c,e.CMP_R9_ADMIN_PASSWORD);
  const backup=await backupInitial(master,c);
  const receipt={status:'CLEAN_INSTALL_PASS',database:DB,backend_sha:backendSha,frontend_sha:frontendSha,counts,
   migration_count:fs.readdirSync(path.join(ROOT,'prisma/migrations')).filter(x=>fs.existsSync(path.join(ROOT,'prisma/migrations',x,'migration.sql'))).length,
   sql_backup_verified:backup.sql_backup_verified,storage_snapshot_created:true,admin_login_verified:true,frontend_http_verified:true,
   approved_master_data_and_templates_required:true,receipt_sha256:sha(backendSha+frontendSha+JSON.stringify(counts))};
  fs.writeFileSync(path.join(home,'initial-backup.private.json'),JSON.stringify(backup,null,2)+'\n',{mode:0o600,flag:'wx'});
  fs.writeFileSync(path.join(home,'clean-install-receipt.json'),JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});
  c.phase='READY';writeConfig(c);console.log(JSON.stringify(receipt));
 }finally{await master.close();}
}
function updatePlan(c,e,root=ROOT){
 if(e.NODE_ENV==='production'||e.CMP_R9_CONFIRM!=='UPDATE_LOCAL_P09_TEST_ONLY')fail('Explicit local update authorization required');
 if(!e.CMP_R9_SQL_ADMIN||!e.CMP_R9_SQL_ADMIN_PASSWORD||!e.CMP_R9_ADMIN_PASSWORD)fail('Backup operator and installed admin credentials required');
 const old=e.CMP_R10_OLD_BACKEND,front=e.CMP_R9_FRONTEND_REPO;
 if(!old||!front||!path.isAbsolute(old)||!path.isAbsolute(front))fail('Absolute old backend and candidate frontend required');
 const canonical=p=>fs.realpathSync(p);
 const dirs=[old,c.frontend,root,front].map(canonical);
 if(new Set(dirs.map(p=>process.platform==='win32'?p.toLowerCase():p)).size!==4)fail('Use four separate source checkouts; never replace the installed checkouts in place');
 if(dirs.some(d=>!outside(c.home,d)||!outside(d,c.home))||dirs.some((d,i)=>dirs.some((other,j)=>i!==j&&!outside(d,other))))fail('Checkouts and private installation must not overlap');
 const [oldBackend,oldFrontend,backend,candidateFrontend]=dirs;
 for(const v of [e.CMP_R10_BACKEND_SHA,e.CMP_R10_FRONTEND_SHA])if(!/^[a-f0-9]{40}$/.test(v??''))fail('Exact approved candidate SHAs required');
 checkout(oldBackend,c.backendSha);checkout(oldFrontend,c.frontendSha);
 checkout(backend,e.CMP_R10_BACKEND_SHA);checkout(candidateFrontend,e.CMP_R10_FRONTEND_SHA);
 if(c.backendSha===e.CMP_R10_BACKEND_SHA&&c.frontendSha===e.CMP_R10_FRONTEND_SHA)fail('Candidate release is already installed');
 for(const [dir,previous,next] of [[backend,c.backendSha,e.CMP_R10_BACKEND_SHA],[candidateFrontend,c.frontendSha,e.CMP_R10_FRONTEND_SHA]]){
  git(dir,['merge-base','--is-ancestor',previous,next]);
 }
 if(git(backend,['diff','--name-only',c.backendSha,e.CMP_R10_BACKEND_SHA,'--','prisma/migrations','prisma/schema.prisma','prisma.config.ts']))fail('Schema or migration change requires separate approved migration procedure; no automatic migration');
 return {...c,backendSha:e.CMP_R10_BACKEND_SHA,frontendSha:e.CMP_R10_FRONTEND_SHA,frontend:candidateFrontend};
}
function atomicConfig(c){
 const temp=path.join(c.home,'.installation-'+crypto.randomBytes(8).toString('hex')+'.tmp');
 fs.writeFileSync(temp,JSON.stringify(c,null,2)+'\n',{mode:0o600,flag:'wx'});
 try{fs.renameSync(temp,configPath(c.home));}finally{if(fs.existsSync(temp))fs.unlinkSync(temp);}
}
async function update(e){
 const home=e.CMP_R9_HOME;
 if(!home||!path.isAbsolute(home))fail('CMP_R9_HOME required');
 const c=load(home,false),next=updatePlan(c,e);
 if(!fs.existsSync(path.join(ROOT,'node_modules','prisma','build','index.js'))||!fs.existsSync(path.join(next.frontend,'node_modules','vite','bin','vite.js')))fail('Run npm ci in both candidate checkouts first');
 const lock=path.join(c.home,'update.lock');
 const handle=fs.openSync(lock,'wx',0o600);
 const stamp=new Date().toISOString().replace(/[^0-9]/g,'')+'-'+crypto.randomBytes(4).toString('hex');
 let blocked=false;
 try{
  await portFree(3000);await portFree(5173);
  // Check the old installed source and live SQL contract before backup. Never use production.
  runNode(e.CMP_R10_OLD_BACKEND,'scripts/install/cmp-clean-install.cjs',['doctor'],{...runtimeEnv(c),CMP_R9_HOME:c.home});
  const previous=path.join(c.home,'pre-update-'+stamp+'.private.json');
  fs.writeFileSync(previous,JSON.stringify(c,null,2)+'\n',{mode:0o600,flag:'wx'});
  atomicConfig({...c,phase:'UPDATING'});blocked=true;
  const master=await connect(sqlConfig(c.port,e.CMP_R9_SQL_ADMIN,e.CMP_R9_SQL_ADMIN_PASSWORD,'master'));
  try{
   const backup=await backupInitial(master,c,'pre-update-storage-'+stamp);
   fs.writeFileSync(path.join(c.home,'pre-update-backup-'+stamp+'.private.json'),JSON.stringify(backup,null,2)+'\n',{mode:0o600,flag:'wx'});
  }finally{await master.close();}
  const env=runtimeEnv(next);
  runNode(ROOT,'node_modules/prisma/build/index.js',['generate'],env);
  runNode(ROOT,'scripts/database-schema-contract-patch36c1.cjs',[],env);
  runNode(ROOT,'node_modules/@nestjs/cli/bin/nest.js',['build'],env);
  runNode(ROOT,'scripts/copy-report-assets.cjs',[],env);
  runNode(next.frontend,'node_modules/vite/bin/vite.js',['build','--config','vite.ctic.config.ts'],frontendEnv());
  await launch(next,e.CMP_R9_ADMIN_PASSWORD);
  const receipt={status:'UPDATE_PASS',database:DB,previous_backend:c.backendSha,previous_frontend:c.frontendSha,backend_sha:next.backendSha,frontend_sha:next.frontendSha,backup_verified:true,login_verified:true,migrations_applied:false};
  fs.writeFileSync(path.join(c.home,'update-'+stamp+'.json'),JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});
  atomicConfig({...next,phase:'READY'});blocked=false;
  console.log(JSON.stringify(receipt));
 }finally{
  fs.closeSync(handle);
  if(!blocked)fs.unlinkSync(lock);
  else console.error('UPDATE BLOCKED: installation intentionally remains UPDATING. Retain backup and old checkouts; authorized operator must inspect before recovery. Do not rerun setup.');
 }
}
async function main(){
 const command=process.argv[2];
 if(command==='setup')return setup(process.env);
 if(command==='update')return update(process.env);
 if(!['start','doctor','backup'].includes(command)||process.env.NODE_ENV==='production')fail('Use setup, start, doctor, or backup in local UAT only');
 const home=process.env.CMP_R9_HOME;
 if(!home||!path.isAbsolute(home))fail('CMP_R9_HOME required');
 const c=load(home);
 runNode(ROOT,'scripts/database-schema-contract-patch36c1.cjs',[],runtimeEnv(c));
 if(command==='start')return launch(c);
 if(command==='backup'){
  if(process.env.CMP_R9_CONFIRM!=='BACKUP_LOCAL_P09_TEST_ONLY'||!process.env.CMP_R9_SQL_ADMIN||!process.env.CMP_R9_SQL_ADMIN_PASSWORD)fail('Explicit local backup authorization and operator credentials required');
  await portFree(3000);await portFree(5173);
  const master=await connect(sqlConfig(c.port,process.env.CMP_R9_SQL_ADMIN,process.env.CMP_R9_SQL_ADMIN_PASSWORD,'master'));
  try{const stamp=new Date().toISOString().replace(/[^0-9]/g,'')+'-'+crypto.randomBytes(4).toString('hex');const backup=await backupInitial(master,c,'storage-snapshot-'+stamp);
   fs.writeFileSync(path.join(c.home,'backup-'+stamp+'.private.json'),JSON.stringify(backup,null,2)+'\n',{mode:0o600,flag:'wx'});console.log('BACKUP_PASS: verified SQL backup and storage snapshot. See private manifest in install home.');}
  finally{await master.close();}return;
 }
 console.log('DOCTOR_PASS: exact installed SHAs, storage marker and SQL schema/migration contract verified.');
}
if(require.main===module)main().catch(e=>{console.error('CMP R9 BLOCKED: '+String(e.message).replace(/sqlserver:\/\/[^\r\n]+/gi,'[redacted]').replace(/[a-f0-9]{48}Aa1!/g,'[redacted]'));process.exitCode=1;});
module.exports={safeInputs,outside,runtimeEnv,frontendEnv,sqlConfig,updatePlan,driver,connect,identity};
