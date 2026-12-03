'use strict';
// Offline candidate validation using the actual built runtime renderer. Never imports or approves.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const root=path.resolve(__dirname,'../..');
const scalar=new Set(['F.05-P.08','F.06-P.08','F.07-P.08','F.09-P.08']);
const repeat=new Set(['F.03-P.08','F.04-P.08','F.11-P.08','F.12-P.08','F.08-P.09','F.16-P.09']);
const multi=new Set(['F.08-P.08','F.08.02-P.08','F.10.02-P.08','F.10.03-P.08']);
function check(ok,msg){if(!ok)throw Error(msg);}
function run(code,filename,expected){
 check(process.env.NODE_ENV!=='production','Production forbidden');
 check(scalar.has(code)||repeat.has(code)||multi.has(code),'Unsupported controlled form code');
 check(path.isAbsolute(filename)&&filename.toLowerCase().endsWith('.docx'),'Absolute DOCX path required');
 check(/^[a-f0-9]{64}$/.test(expected),'Expected SHA-256 required');
 const st=fs.lstatSync(filename);check(st.isFile()&&st.size>0&&st.size<=20*1024*1024,'Invalid source file');
 const bytes=fs.readFileSync(filename);const sha=crypto.createHash('sha256').update(bytes).digest('hex');
 check(sha===expected,'Source hash mismatch');
 const engine=require(path.join(root,'src/reports/runtime/ooxml-template-engine.cjs'));
 const compiled=path.join(root,'dist/common/p09-controlled-form.js');
 check(fs.existsSync(compiled),'Run npm run build in this exact checkout first');
 const {renderP09ControlledXml}=require(compiled);
 const entries=engine.readZipEntries(filename);
 const xml=entries.find(e=>e.name==='word/document.xml')?.data.toString('utf8');
 check(xml,'Missing Word body');
 const actual=crypto.createHash('sha256').update(fs.readFileSync(filename)).digest('hex');check(actual===sha,'Source changed during validation');
 const rendered=renderP09ControlledXml(xml,code,{draft_label:'BẢN THỬ - KHÔNG PHÁT HÀNH',signature_required:'NOT FOR ISSUE'},multi.has(code)?{}:[]);
 check(!/{{\s*[#/A-Za-z0-9_]+/.test(rendered),'Unresolved tokens');
 return {status:'CANDIDATE_CONTRACT_PASS',code,sha256:sha,approved:false,published:false};
}
if(require.main===module){try{check(process.argv.length===5,'Usage: node scripts/install/cmp-check-controlled-form.cjs <code> <absolute docx> <sha256>');console.log(JSON.stringify(run(...process.argv.slice(2))));}catch(e){console.error('FORM CANDIDATE BLOCKED: '+e.message);process.exitCode=1;}}
module.exports={run};
