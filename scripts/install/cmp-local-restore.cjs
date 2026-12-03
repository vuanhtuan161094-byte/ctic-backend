'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {storageTree}=require('./cmp-storage-snapshot.cjs');
const {driver,connect,identity,sqlConfig,outside}=require('./cmp-clean-install.cjs');
const DB='CTIC_Certification_P09_test';
function fail(s){throw Error(s);}
function plan(e){
 if(e.NODE_ENV==='production'||e.CMP_R10_RESTORE_CONFIRM!=='RESTORE_LOCAL_DRILL_ONLY')fail('Explicit local restore drill required');
 const db=e.CMP_R10_RESTORE_DB;
 if(!['CTIC_Certification_P09_restore_test','CTIC_Certification_P09_dr_test'].includes(db))fail('New isolated restore database required');
 const port=Number(e.CMP_R9_SQL_PORT??1433);
 if(!Number.isInteger(port)||port<1||port>65535||!e.CMP_R9_SQL_ADMIN||!e.CMP_R9_SQL_ADMIN_PASSWORD)fail('Valid local SQL credentials required');
 const file=e.CMP_R10_RESTORE_FILE;
 if(!file||file.length>4000||/[\x00-\x1f]/.test(file))fail('SQL backup path required');
 const source=e.CMP_R10_RESTORE_SOURCE,target=e.CMP_R10_RESTORE_TARGET;
 if(!source||!target||!path.isAbsolute(source)||!path.isAbsolute(target))fail('Absolute storage paths required');
 const snapshot=fs.realpathSync(source),destination=path.resolve(target);
 if(fs.existsSync(destination)||!outside(destination,snapshot)||!outside(snapshot,destination))fail('Restore target must be a new independent directory');
 const parent=path.dirname(destination);
 const normalize=p=>process.platform==='win32'?p.toLowerCase():p;
 if(normalize(fs.realpathSync(parent))!==normalize(parent))fail('Redirected destination parent prohibited');
 if(normalize(snapshot)!==normalize(path.resolve(source)))fail('Redirected snapshot prohibited');
 const storage=path.join(snapshot,'storage');
 const manifest=JSON.parse(fs.readFileSync(path.join(snapshot,'storage-manifest.json'),'utf8'));
 if(manifest.database!==DB||!manifest.backup_set_guid||!/^[a-f0-9]{64}$/.test(manifest.storage_sha256)||fs.readFileSync(path.join(storage,'.cmp-staging-only'),'utf8').trim()!==DB||storageTree(storage)!==manifest.storage_sha256)fail('Storage snapshot evidence mismatch');
 return {db,port,file,storage,destination,manifest};
}
const quote=s=>"N'"+String(s).replace(/'/g,"''")+"'";
async function restore(e){
 const p=plan(e);
 const admin=await connect(sqlConfig(p.port,e.CMP_R9_SQL_ADMIN,e.CMP_R9_SQL_ADMIN_PASSWORD,'master'));
 try{
  await identity(admin,'master');
  const exists=await admin.request().input('db',driver().NVarChar,p.db).query('SELECT DB_ID(@db) AS dbid');
  if(exists.recordset[0].dbid!=null)fail('Restore target database already exists');
  const q=sql=>admin.request().input('file',driver().NVarChar(4000),p.file).query(sql);
  const header=(await q('RESTORE HEADERONLY FROM DISK=@file')).recordset;
  if(header.length!==1||header[0].DatabaseName!==DB||Number(header[0].BackupType)!==1||String(header[0].BackupSetGUID).toLowerCase()!==p.manifest.backup_set_guid)fail('SQL backup and storage manifest are not paired');
  await q('RESTORE VERIFYONLY FROM DISK=@file WITH CHECKSUM');
  const rows=(await q('RESTORE FILELISTONLY FROM DISK=@file')).recordset;
  if(rows.length!==2||rows.filter(x=>x.Type==='D').length!==1||rows.filter(x=>x.Type==='L').length!==1)fail('Unsupported database file layout; DBA review required');
  const paths=(await admin.request().query("SELECT CONVERT(nvarchar(4000),SERVERPROPERTY('InstanceDefaultDataPath')) AS data_path, CONVERT(nvarchar(4000),SERVERPROPERTY('InstanceDefaultLogPath')) AS log_path")).recordset[0];
  function serverPath(dir,name){if(!dir)fail('SQL default file directory unavailable');return dir.replace(/[\\/]+$/,'')+(dir.includes('\\')?'\\':'/')+name;}
  const moves=rows.map(x=>'MOVE '+quote(x.LogicalName)+' TO '+quote(serverPath(x.Type==='D'?paths.data_path:paths.log_path,p.db+(x.Type==='D'?'.mdf':'_log.ldf')))).join(', ');
  // Target identifier is allowlisted; NO REPLACE, NO DROP.
  await q('RESTORE DATABASE ['+p.db+'] FROM DISK=@file WITH '+moves+', RECOVERY, CHECKSUM');
  const restored=await connect(sqlConfig(p.port,e.CMP_R9_SQL_ADMIN,e.CMP_R9_SQL_ADMIN_PASSWORD,p.db));
  let counts;
  try{
   await identity(restored,p.db);
   await restored.request().query('DBCC CHECKDB (['+p.db+']) WITH NO_INFOMSGS');
   counts=(await restored.request().query('SELECT (SELECT COUNT(*) FROM dbo.users) AS users,(SELECT COUNT(*) FROM dbo.certification_projects) AS projects')).recordset[0];
  }finally{await restored.close();}
  fs.cpSync(p.storage,p.destination,{recursive:true,errorOnExist:true,force:false});
  if(storageTree(p.destination)!==p.manifest.storage_sha256)fail('Restored storage digest mismatch');
  const receipt={status:'RESTORE_DRILL_PASS',database:p.db,source_database:DB,backup_set_guid:p.manifest.backup_set_guid,storage_sha256:p.manifest.storage_sha256,counts,dbcc_checkdb:true};
  console.log(JSON.stringify(receipt));
 }finally{await admin.close();}
}
if(require.main===module)restore(process.env).catch(()=>{console.error('RESTORE DRILL BLOCKED: inspect isolated SQL and storage targets; no automatic cleanup or overwrite.');process.exitCode=1;});
module.exports={plan};
