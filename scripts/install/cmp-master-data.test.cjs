const {test}=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {previewFile,digest,assertInstalledToken}=require('./cmp-master-data.cjs');
test('approved CSV hash required; no altered source',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cmp-master-test-'));
 try{
  const file=path.join(dir,'source.csv');
  fs.writeFileSync(file,'code,name\n');
  const hash=digest(fs.readFileSync(file));
  assert.equal(previewFile(file,hash).toString(),'code,name\n');
  assert.throws(()=>previewFile(file,'0'.repeat(64)),/mismatch/);
  assert.throws(()=>previewFile(file,''),/required/);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('API token must be signed by the installed local release',()=>{
 const secret='a'.repeat(64);
 const body=Buffer.from(JSON.stringify({alg:'HS256'})).toString('base64url')+'.'+Buffer.from('{}').toString('base64url');
 const token=body+'.'+crypto.createHmac('sha256',secret).update(body).digest('base64url');
 assert.doesNotThrow(()=>assertInstalledToken(token,secret));
 assert.throws(()=>assertInstalledToken(token,'b'.repeat(64)),/not signed/);
 assert.throws(()=>assertInstalledToken('bad',secret),/Invalid/);
});

test('storage digest detects modified files and rejects redirected entries',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cmp-storage-test-'));
 try{
  const {storageTree}=require('./cmp-storage-snapshot.cjs');
  fs.mkdirSync(path.join(dir,'docs'));fs.writeFileSync(path.join(dir,'docs','test.txt'),'first');
  const hash=storageTree(dir);
  fs.writeFileSync(path.join(dir,'docs','test.txt'),'second');
  assert.notEqual(storageTree(dir),hash);
  if(process.platform!=='win32'){
   fs.symlinkSync(path.join(dir,'docs','test.txt'),path.join(dir,'redirect'));
   assert.throws(()=>storageTree(dir),/Redirected/);
  }
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('review receipt must match live import identity, source hash and row count',()=>{
 const {loadReceipt,compareReceipt}=require('./cmp-master-data.cjs');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cmp-receipt-test-'));
 try{
  const r={job_id:'12345678-1234-1234-1234-123456789abc',source_reference:'TEST-SOURCE',source_sha256:'a'.repeat(64),entity_type:'IAF_SCOPE',total_rows:1};
  const file=path.join(dir,'preview-receipt.json');fs.writeFileSync(file,JSON.stringify(r));
  assert.deepEqual(loadReceipt(dir,file),r);
  const job={id:r.job_id,entity_type:r.entity_type,source_sha256:r.source_sha256,total_rows:1,import_mode:'CREATE_ONLY',status:'VALIDATED',can_commit:true};
  assert.equal(compareReceipt(r,job).can_commit,true);
  assert.equal(compareReceipt(r,job).approval_attested,false);
  for(const change of [{id:'different'},{source_sha256:'b'.repeat(64)},{total_rows:2},{import_mode:'UPSERT'}])assert.throws(()=>compareReceipt(r,{...job,...change}),/does not match/);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
