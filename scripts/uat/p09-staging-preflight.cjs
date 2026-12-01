'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {parseSqlServerUrl,sameTarget}=require('../lib/database-credentials-patch36c1a.cjs');
const DB='CTIC_Certification_P09_test';
function validateTarget(env){
  // Never load a default .env here. Staging credentials must be explicitly supplied.
  if(env.CMP_STAGING_CONFIRM!==DB||env.NODE_ENV==='production')throw Error('Dedicated SQL staging confirmation required');
  const runtime=parseSqlServerUrl(env.DATABASE_URL),migration=parseSqlServerUrl(env.MIGRATION_DATABASE_URL);
  if(runtime.database!==DB||migration.database!==DB||runtime.schema!=='dbo'||migration.schema!=='dbo'||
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
async function readIdentity(url){
  const {PrismaMssql}=require('@prisma/adapter-mssql');
  const {PrismaClient}=require('@prisma/client');
  const prisma=new PrismaClient({adapter:new PrismaMssql(url)});
  try{
    const rows=await prisma.$queryRawUnsafe("SELECT DB_NAME() AS database_name, CONVERT(nvarchar(128),SERVERPROPERTY('ServerName')) AS server_name, USER_NAME() AS principal, ISNULL(IS_ROLEMEMBER(N'db_owner'),0) AS owner_role, ISNULL(IS_ROLEMEMBER(N'db_ddladmin'),0) AS ddl_role, ISNULL(IS_SRVROLEMEMBER(N'sysadmin'),0) AS sysadmin_role");
    const row=rows[0];if(!row||row.database_name!==DB)throw Error('Actual SQL database mismatch');return row;
  }finally{await prisma.$disconnect();}
}
async function main(){
  const env=process.env,{root}=validateTarget(env);
  verifyCheckout(path.resolve(__dirname,'../..'),env.CMP_EXPECTED_BACKEND_SHA);
  verifyCheckout(env.CMP_FRONTEND_REPO,env.CMP_EXPECTED_FRONTEND_SHA);
  if(fs.realpathSync(root)!==path.resolve(root))throw Error('Staging storage must not be a symlink or redirected directory');
  const marker=path.join(root,'.cmp-staging-only');
  if(!fs.lstatSync(marker).isFile()||fs.readFileSync(marker,'utf8').trim()!==DB)throw Error('Explicit staging storage marker required');
  const runtime=await readIdentity(env.DATABASE_URL),migration=await readIdentity(env.MIGRATION_DATABASE_URL);
  if(runtime.server_name!==migration.server_name||runtime.principal===migration.principal||Number(runtime.owner_role)||Number(runtime.ddl_role)||Number(runtime.sysadmin_role))throw Error('Runtime privilege or server mismatch');
  console.log(JSON.stringify({status:'PREFLIGHT_PASS_READ_ONLY',database_name:DB,backend_sha:env.CMP_EXPECTED_BACKEND_SHA,
    frontend_sha:env.CMP_EXPECTED_FRONTEND_SHA,storage_marker_verified:true,separate_principals:true,sql_identity_verified:true}));
}
if(require.main===module)main().catch(()=>{console.error('BLOCKED: staging preflight failed. No migration or write executed. Check explicit target, SHAs, storage marker and SQL principals.');process.exitCode=1;});
module.exports={validateTarget};
