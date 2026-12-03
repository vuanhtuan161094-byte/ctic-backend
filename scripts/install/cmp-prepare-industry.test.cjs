'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const crypto=require('node:crypto');
const {csv,validateHierarchy,loadSource,build}=require('./cmp-prepare-industry.cjs');
test('CSV handles quoting, preserves leading zeroes, rejects formula',()=>{
 assert.equal(csv([['01','a,b','a"b']]),'01,"a,b","a""b"\n');
 assert.throws(()=>csv([['=1']]),/Unsafe/);
});
test('hierarchy requires unique codes and existing immediate parents',()=>{
 assert.throws(()=>validateHierarchy([{code:'01',title:'x',level:2,parent_code:'A'}],'ISIC'),/Missing parent/);
 assert.throws(()=>validateHierarchy([{code:'A',title:'x',level:1},{code:'A',title:'y',level:1}],'ISIC'),/Duplicate/);
});
test('source hash is checked before parsing',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cmp-industry-'));
 try{
  fs.writeFileSync(path.join(dir,'source.txt'),'test');
  const sha=crypto.createHash('sha256').update('test').digest('hex');
  const source={file:'source.txt',reference:'fixture',sha256:sha};
  assert.equal(loadSource(dir,source,'fixture'),'test');
  assert.throws(()=>loadSource(dir,{...source,sha256:'0'.repeat(64)},'fixture'),/SHA mismatch/);
  assert.throws(()=>loadSource(dir,{...source,file:'../source.txt'},'fixture'),/basename/);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('candidate build leaves ambiguous OHSMS mapping and outside-IAF classes for explicit review',()=>{
 const i=[{code:'A',title:'s',level:1},{code:'01',title:'d',level:2,parent_code:'A'},{code:'011',title:'g',level:3,parent_code:'01'},{code:'0111',title:'c',level:4,parent_code:'011'}];
 const n=[{code:'C',title:'s',level:1},{code:'20',title:'d',level:2,parent_code:'C'},{code:'20.1',title:'g',level:3,parent_code:'20'},{code:'20.13',title:'c',level:4,parent_code:'20.1'}];
 const r=build({sources:{}},i,n,[{isic:'0111',nace:'20.13',mappingType:'PARTIAL',isicPart:1,nacePart:0},{isic:'A',nace:'C',mappingType:'EXACT',isicPart:0,nacePart:0}]);
 assert.equal(r.evidence.counts.correspondence,2);
 assert.match(r.files['ISIC_NACE_MAPPING.csv'],/ISIC_REV_4,A,NACE_REV_2,C,EXACT/);
 assert.equal(r.evidence.approved,false);
 assert.equal(r.evidence.publication,false);
 assert.match(r.files['REVIEW_EXCEPTIONS.csv'],/OHSMS,20\.13,REVIEW_REQUIRED/);
 assert.doesNotMatch(r.files['NACE_IAF_MAPPING.csv'],/20\.13,[^,]+,OHSMS/);
 assert.match(r.files['ISIC_LEVEL_4.csv'],/0111/);
 assert.throws(()=>build({sources:{}},i,n,[{isic:'bad',nace:'20.13'}]),/Invalid correspondence/);
});
