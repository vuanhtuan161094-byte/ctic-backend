'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {parseSqlServerUrl,sameTarget}=require('../lib/database-credentials-patch36c1a.cjs');
const DB='CTIC_Certification_P09_test';
// Use the same MSSQL configuration shape as the application adapter;
// do not pass a Prisma-style URL to node-mssql's connection-string parser.
function stagingAdapterConfig(url){
  const target=parseSqlServerUrl(url);
  const raw=url.replace(/^sqlserver:\/\//i,'');
  const parts=[];let current='',depth=0;
  for(const c of raw){
    if(c==='{')depth++;
    if(c==='}')depth--;
    if(depth<0)throw Error('Invalid SQL connection parameters');
    if(c===';'&&depth===0){parts.push(current);current='';}else current+=c;
  }
  if(depth!==0)throw Error('Invalid SQL connection parameters');
  if(current)parts.push(current);
  parts.shift();const map=new Map();
  for(const part of parts){
    const i=part.indexOf('=');if(i<=0)throw Error('Invalid SQL connection parameter');
    const key=part.slice(0,i).trim().toLowerCase();
    if(map.has(key))throw Error('Duplicate SQL connection parameter');
    let value=part.slice(i+1).trim();if(value.startsWith('{')&&value.endsWith('}'))value=value.slice(1,-1);
    map.set(key,value);
  }
  const aliases=[['database','initial catalog'],['user','username','uid'],['password','pwd']];
  for(const names of aliases)if(names.filter(k=>map.has(k)).length>1)throw Error('Ambiguous SQL connection parameter');
  const password=map.get('password')??map.get('pwd');
  if(!password||!target.user||target.database!==DB)throw Error('Explicit isolated SQL credentials required');
  const bool=(key,fallback)=>{const value=map.get(key);if(value===undefined)return fallback;
    if(!['true','false','1','0','yes','no','on','off'].includes(value.toLowerCase()))throw Error('Invalid SQL boolean parameter');
    return ['true','1','yes','on'].includes(value.toLowerCase());};
  return {server:target.host,port:target.port,database:target.database,user:target.user,password,
    connectionTimeout:15000,requestTimeout:30000,pool:{max:1,min:0,idleTimeoutMillis:15000},
    options:{encrypt:bool('encrypt',true),trustServerCertificate:bool('trustservercertificate',false),packetSize:4096,enableArithAbort:true}};
}
function validateTarget(env){
  // Never load a default .env here. Staging credentials must be explicitly supplied.
  if(env.CMP_STAGING_CONFIRM!==DB||env.NODE_ENV==='production')throw Error('Dedicated SQL staging confirmation required');
  const runtime=stagingAdapterConfig(env.DATABASE_URL),migration=stagingAdapterConfig(env.MIGRATION_DATABASE_URL);
  const runtimeTarget=parseSqlServerUrl(env.DATABASE_URL),migrationTarget=parseSqlServerUrl(env.MIGRATION_DATABASE_URL);
  if(runtime.database!==DB||migration.database!==DB||runtimeTarget.schema!=='dbo'||migrationTarget.schema!=='dbo'||
      !sameTarget(env.DATABASE_URL,env.MIGRATION_DATABASE_URL))throw Error('Wrong or mismatched staging target');
  if(!runtime.user||!migration.user||runtime.user.toLowerCase()===migration.user.toLowerCase())throw Error('Separate explicit SQL principals required');
  const root=env.STORAGE_ROOT;
  if(!root||!path.isAbsolute(root)||path.basename(path.normalize(root))!==DB)throw Error('Absolute dedicated staging storage root required');
  if(!/^[0-9a-f]{40}$/i.test(env.CMP_EXPECTED_BACKEND_SHA??'')||!/^[0-9a-f]{40}$/i.test(env.CMP_EXPECTED_FRONTEND_SHA??''))throw Error('Exact release SHAs required');
  if(!env.CMP_FRONTEND_REPO||!path.isAbsolute(env.CMP_FRONTEND_REPO))throw Error('Explicit frontend checkout required');
  return {root};
}
function verifyCheckout(dir,expected){
  const run=(args)=>execFileSync('git',args,{cwd:dir,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
  if(run(['rev-parse','HEAD'])!==expected||run(['status','--porcelain','--untracked-files=no']))throw Error('Wrong SHA or tracked checkout changes');
}
async function readIdentity(url,inspectMigrations=false){
  const {PrismaMssql}=require('@prisma/adapter-mssql');
  const {PrismaClient}=require('@prisma/client');
  const prisma=new PrismaClient({adapter:new PrismaMssql(stagingAdapterConfig(url))});
  try{
    const rows=await prisma.$queryRawUnsafe("SELECT DB_NAME() AS database_name, CONVERT(nvarchar(128),SERVERPROPERTY('ServerName')) AS server_name, USER_NAME() AS principal, ISNULL(IS_ROLEMEMBER(N'db_owner'),0) AS owner_role, ISNULL(IS_ROLEMEMBER(N'db_ddladmin'),0) AS ddl_role, ISNULL(IS_SRVROLEMEMBER(N'sysadmin'),-1) AS sysadmin_role, HAS_PERMS_BY_NAME(DB_NAME(),N'DATABASE',N'CREATE TABLE') AS create_table_perm, HAS_PERMS_BY_NAME(DB_NAME(),N'DATABASE',N'ALTER') AS alter_perm, HAS_PERMS_BY_NAME(DB_NAME(),N'DATABASE',N'CONTROL') AS control_perm, HAS_PERMS_BY_NAME(N'dbo',N'SCHEMA',N'ALTER') AS schema_alter_perm");
    const row=rows[0];if(!row||row.database_name!==DB||!row.server_name||!row.principal)throw Error('Actual SQL database mismatch');
    const tables=await prisma.$queryRawUnsafe("SELECT name FROM sys.tables WHERE schema_id=SCHEMA_ID(N'dbo') AND name IN (N'_prisma_migrations',N'p08_personnel_records',N'p08_ghg_cases',N'p09_recognized_certification_bodies')");
    const names=tables.map(t=>t.name);
    let migration_history=null;
    if(inspectMigrations&&names.includes('_prisma_migrations')){
      const history=await prisma.$queryRawUnsafe("SELECT migration_name, CASE WHEN finished_at IS NOT NULL AND rolled_back_at IS NULL THEN 'APPLIED' WHEN rolled_back_at IS NOT NULL THEN 'ROLLED_BACK' ELSE 'INCOMPLETE' END AS state FROM dbo._prisma_migrations");
      migration_history=history.map(r=>({migration_name:r.migration_name,state:r.state}));
    }
    return {...row,table_names:names,migration_history};
  }finally{await prisma.$disconnect();}
}
async function main(){
  const env=process.env,{root}=validateTarget(env);
  verifyCheckout(path.resolve(__dirname,'../..'),env.CMP_EXPECTED_BACKEND_SHA);
  verifyCheckout(env.CMP_FRONTEND_REPO,env.CMP_EXPECTED_FRONTEND_SHA);
  if(fs.realpathSync(root)!==path.resolve(root))throw Error('Staging storage must not be a symlink or redirected directory');
  const marker=path.join(root,'.cmp-staging-only');
  if(!fs.lstatSync(marker).isFile()||fs.readFileSync(marker,'utf8').trim()!==DB)throw Error('Explicit staging storage marker required');
  const runtime=await readIdentity(env.DATABASE_URL),migration=await readIdentity(env.MIGRATION_DATABASE_URL,true);
  if(runtime.server_name!==migration.server_name||runtime.principal===migration.principal||
    ['owner_role','ddl_role','sysadmin_role','create_table_perm','alter_perm','control_perm','schema_alter_perm'].some(k=>runtime[k]==null||Number(runtime[k])!==0))throw Error('Runtime privilege or server mismatch');
  const migrationsDir=path.resolve(__dirname,'../../prisma/migrations');
  const expected=fs.readdirSync(migrationsDir,{withFileTypes:true}).filter(x=>x.isDirectory()&&fs.existsSync(path.join(migrationsDir,x.name,'migration.sql'))).map(x=>x.name);
  const history=migration.migration_history??[];
  const pending=expected.filter(name=>!history.some(r=>r.migration_name===name&&r.state==='APPLIED'));
  const incomplete=history.filter(r=>r.state==='INCOMPLETE').map(r=>r.migration_name);
  const unknown=history.filter(r=>r.state==='APPLIED'&&!expected.includes(r.migration_name)).map(r=>r.migration_name);
  if(incomplete.length||unknown.length)throw Error('Incomplete or unknown staging migration history');
  const migration_permission=Number(migration.owner_role)===1||Number(migration.sysadmin_role)===1||
    (Number(migration.create_table_perm)===1&&Number(migration.schema_alter_perm)===1)||Number(migration.ddl_role)===1;
  if(pending.length&&!migration_permission)throw Error('Migration account lacks expected DDL authority');
  console.log(JSON.stringify({status:'PREFLIGHT_PASS_READ_ONLY',database_name:DB,backend_sha:env.CMP_EXPECTED_BACKEND_SHA,
    frontend_sha:env.CMP_EXPECTED_FRONTEND_SHA,storage_marker_verified:true,separate_principals:true,sql_identity_verified:true,
    migration_status:pending.length?'PENDING':'NO_PENDING',pending_migrations:pending,required_tables_visible:migration.table_names,ddl_executed:false}));
}
if(require.main===module)main().catch(()=>{console.error('BLOCKED: staging preflight failed. No migration or write executed. Check explicit target, SHAs, storage marker and SQL principals.');process.exitCode=1;});
module.exports={validateTarget,stagingAdapterConfig};
