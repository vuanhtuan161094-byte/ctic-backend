'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const BASE='http://127.0.0.1:3000';
const ROOT=BASE+'/master-data-configuration';
const allowed=['SCHEME','STANDARD_EDITION','IAF_SCOPE','INDUSTRY_CLASSIFICATION','ISIC_NACE_MAPPING','NACE_IAF_MAPPING'];
function fail(message){throw Error(message);}
function digest(bytes){return crypto.createHash('sha256').update(bytes).digest('hex');}
function previewFile(file,expected){
 if(!/^[a-f0-9]{64}$/.test(expected??''))fail('Expected SHA-256 from approved source required');
 if(path.extname(file).toLowerCase()!=='.csv'||!fs.lstatSync(file).isFile()||fs.statSync(file).size>2*1024*1024)fail('Require a regular CSV no larger than 2 MB');
 const bytes=fs.readFileSync(file);
 if(digest(bytes)!==expected)fail('Source SHA-256 mismatch');
 return bytes;
}
function assertInstalledToken(token,secret){
 if(typeof token!=='string'||typeof secret!=='string'||secret.length<32)fail('Invalid installed token identity');
 const parts=token.split('.');
 if(parts.length!==3)fail('Invalid installed token identity');
 let header;
 try{header=JSON.parse(Buffer.from(parts[0],'base64url').toString('utf8'));}catch{fail('Invalid installed token identity');}
 if(header.alg!=='HS256')fail('Unexpected installed token algorithm');
 const actual=Buffer.from(parts[2],'base64url');
 const expected=crypto.createHmac('sha256',secret).update(parts[0]+'.'+parts[1]).digest();
 if(actual.length!==expected.length||!crypto.timingSafeEqual(actual,expected))fail('Local API is not signed by the installed release; stop other CMP servers');
}
function loadReceipt(home,file){
 if(!file||!path.isAbsolute(file)||path.basename(file)!=='preview-receipt.json')fail('Absolute preview receipt path required');
 const real=fs.realpathSync(file),base=fs.realpathSync(home),rel=path.relative(base,real);
 if(!rel||rel.startsWith('..'+path.sep)||rel==='..'||path.isAbsolute(rel)||!fs.lstatSync(file).isFile()||fs.statSync(file).size>65536)fail('Receipt must be a regular file inside the private install home');
 const r=JSON.parse(fs.readFileSync(real,'utf8'));
 if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(r.job_id??'')||!allowed.includes(r.entity_type)||!/^[a-f0-9]{64}$/.test(r.source_sha256??'')||typeof r.source_reference!=='string'||!r.source_reference.trim()||r.source_reference.length>500)fail('Invalid preview receipt');
 return r;
}
function compareReceipt(r,job){
 if(job.id!==r.job_id||job.entity_type!==r.entity_type||job.source_sha256!==r.source_sha256||job.total_rows!==r.total_rows||job.import_mode!=='CREATE_ONLY')fail('Current server import does not match preview receipt');
 return {job_id:job.id,source_reference:r.source_reference,source_sha256:job.source_sha256,entity_type:job.entity_type,total_rows:job.total_rows,valid_rows:job.valid_rows,invalid_rows:job.invalid_rows,duplicate_rows:job.duplicate_rows,warning_rows:job.warning_rows,status:job.status,publication_state:job.publication_state,can_commit:job.can_commit===true,can_publish:job.can_publish===true,checked_at:new Date().toISOString(),approval_attested:false};
}
async function json(url,options={}){
 const response=await fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(90000)});
 if(!response.ok)fail('API refused '+new URL(url).pathname+' (HTTP '+response.status+'); inspect authorized UI');
 return response.json();
}
async function main(e){
 if(e.NODE_ENV==='production'||e.CMP_R10_MASTER_CONFIRM!=='LOCAL_P09_MASTER_ONLY')fail('Local UAT authorization required');
 if(!e.CMP_R10_MASTER_USER||!e.CMP_R10_MASTER_PASSWORD)fail('Administrator credentials required');
 const home=e.CMP_R9_HOME;
 if(!home||!path.isAbsolute(home))fail('Private installation home required');
 const c=JSON.parse(fs.readFileSync(path.join(home,'installation.private.json'),'utf8'));
 if(c.db!=='CTIC_Certification_P09_test'||c.phase!=='READY'||path.resolve(home)!==c.home)fail('Isolated READY installation required');
 const {execFileSync}=require('node:child_process');
 // Doctor verifies exact checkout, physical SQL schema and storage marker.
 execFileSync(process.execPath,[path.join(__dirname,'cmp-clean-install.cjs'),'doctor'],{env:Object.fromEntries(Object.entries(e).filter(([key])=>!key.startsWith('CMP_R10_MASTER_'))),stdio:'ignore',timeout:180000});
 const login=await json(BASE+'/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username:e.CMP_R10_MASTER_USER,password:e.CMP_R10_MASTER_PASSWORD})});
 const token=login.access_token??login.accessToken;
 if(!token)fail('No access token');
 assertInstalledToken(token,c.jwt);
 const headers={authorization:'Bearer '+token};
 const me=await json(BASE+'/auth/me',{headers});
 if(!me.user?.roles?.some(r=>String(r).toUpperCase()==='ADMIN'))fail('ADMIN required');
 const out=fs.mkdtempSync(path.join(home,'master-data-'));
 const write=(name,value)=>fs.writeFileSync(path.join(out,name),value,{flag:'wx',mode:0o600});
 const mode=e.CMP_R10_MASTER_MODE??'Plan';
 if(mode==='Plan'){
  const definitions=await json(ROOT+'/imports/definitions',{headers});
  if(!Array.isArray(definitions)||definitions.length!==allowed.length||new Set(definitions.map(item=>item.entity_type)).size!==allowed.length)fail('Incomplete import definitions');
  for(const item of definitions){
   if(!allowed.includes(item.entity_type)||!Array.isArray(item.columns)||item.columns.some(v=>!/^[a-z_]+$/.test(v)))fail('Unexpected import contract');
   write(item.entity_type+'.csv',item.columns.join(',')+'\n');
  }
  write('readiness.json',JSON.stringify(await json(ROOT+'/configuration-readiness',{headers}),null,2)+'\n');
  write('README.txt','Header-only templates. No fabricated rows. Import sequence: SCHEME, STANDARD_EDITION, IAF_SCOPE, INDUSTRY_CLASSIFICATION (parent levels 1, 2, 3, 4 in separate committed batches), ISIC_NACE_MAPPING, NACE_IAF_MAPPING. Configure organization, numbering, scheme rules, capability and controlled templates in the authorized UI. Review source/version and approve separately. No automatic commit/publication.\n');
  write('source-register-template.csv','entity_type,source_reference,revision,effective_date,source_sha256,reviewed_by,review_date,approval_reference\n');
  write('review-checklist.txt','1. Confirm source owner, version, effective date and SHA-256.\n2. Confirm all parent classifications exist before child-level import.\n3. Resolve invalid and duplicate rows; review every warning.\n4. Record approval in controlled owner records before committing via UI.\n5. Review mapping drafts before explicit publication.\n6. Use Review mode to compare the private receipt with the live import job; this does not certify the approval.\n');
 }else if(mode==='Preview'){
  const type=e.CMP_R10_MASTER_TYPE,source=e.CMP_R10_MASTER_SOURCE?.trim();
  if(!allowed.includes(type)||!source||source.length>500)fail('Entity type and controlled source reference required');
  const bytes=previewFile(e.CMP_R10_MASTER_FILE,e.CMP_R10_MASTER_SHA);
  const form=new FormData();
  form.append('entity_type',type);form.append('import_mode','CREATE_ONLY');form.append('file',new Blob([bytes],{type:'text/csv'}),path.basename(e.CMP_R10_MASTER_FILE));
  const job=await json(ROOT+'/imports/validate',{method:'POST',headers,body:form});
  if(job.source_sha256!==digest(bytes)||job.entity_type!==type||!job.id)fail('Server import evidence mismatch');
  write('preview-receipt.json',JSON.stringify({job_id:job.id,source_reference:source,source_sha256:job.source_sha256,entity_type:type,total_rows:job.total_rows,valid_rows:job.valid_rows,invalid_rows:job.invalid_rows,duplicate_rows:job.duplicate_rows,warning_rows:job.warning_rows,status:job.status,committed:false,published:false},null,2)+'\n');
  if(job.invalid_rows||job.duplicate_rows)fail('Preview recorded; invalid or duplicate rows block commit. Review private job in UI.');
 }else if(mode==='Review'){
  const receipt=loadReceipt(home,e.CMP_R10_MASTER_RECEIPT);
  const job=await json(ROOT+'/imports/'+receipt.job_id,{headers});
  const review=compareReceipt(receipt,job);
  write('review-receipt.json',JSON.stringify(review,null,2)+'\n');
  if(review.invalid_rows||review.duplicate_rows)fail('Review recorded; invalid or duplicate rows remain.');
 }else fail('Only Plan, Preview or Review supported');
 console.log('Master data '+mode+' completed; private output: '+out+'; no automatic approval or publication.');
}
if(require.main===module)main(process.env).catch(e=>{console.error('MASTER DATA BLOCKED: '+String(e.message).replace(/sqlserver:\/\/[^\r\n]+/gi,'[redacted]'));process.exitCode=1;});
module.exports={previewFile,digest,assertInstalledToken,loadReceipt,compareReceipt};
