'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const p=require('./industry-reference-candidate.cjs');
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
const check=(ok,message)=>{if(!ok)throw Error(message);};
const decode=b=>new TextDecoder('utf-8',{fatal:true}).decode(b).replace(/^\uFEFF/,'');
function loadSource(base,s,kind){
 check(s&&typeof s.file==='string'&&typeof s.reference==='string'&&s.reference.trim()&&/^[a-f0-9]{64}$/.test(s.sha256??''),'Missing controlled source '+kind);
 check(path.basename(s.file)===s.file&&s.file!=='.'&&s.file!=='..','Source file must be a local basename');
 const file=path.join(base,s.file),st=fs.lstatSync(file);
 check(st.isFile()&&st.size>0&&st.size<=20*1024*1024,'Invalid source file '+kind);
 const bytes=fs.readFileSync(file);
 check(digest(bytes)===s.sha256,'Source SHA mismatch '+kind);
 return decode(bytes);
}
function csv(rows){
 return rows.map(row=>row.map(value=>{
  const text=String(value??'');
  check(!/^[=+\-@]/.test(text.trim()),'Unsafe spreadsheet cell; owner must inspect source');
  return /[",\r\n]/.test(text)?'"'+text.replace(/"/g,'""')+'"':text;
 }).join(',')).join('\n')+'\n';
}
function validateHierarchy(rows,type){
 const by=new Map();
 for(const r of rows){
  check(!by.has(r.code)&&r.title&&r.title.length<=500,'Duplicate/invalid classification '+type+' '+r.code);
  by.set(r.code,r);
 }
 for(const r of rows)check(r.level===1?!r.parent_code:by.get(r.parent_code)?.level===r.level-1,'Missing parent '+type+' '+r.code);
 return by;
}
function build(manifest,isic,nace,correspondence){
 const isicMap=validateHierarchy(isic,'ISIC'),naceMap=validateHierarchy(nace,'NACE');
 const files={};
 const classificationHeader=['classification_type','revision','code','title_en','title_vi','parent_code','level','valid_from','valid_to'];
 for(const [type,revision,rows] of [['ISIC','ISIC_REV_4',isic],['NACE','NACE_REV_2',nace]])for(let level=1;level<=4;level++){
  files[type+'_LEVEL_'+level+'.csv']=csv([classificationHeader,...rows.filter(x=>x.level===level).map(x=>[type,revision,x.code,x.title,'',x.parent_code,level,'',''])]);
 }
 const seen=new Set();
 const links=correspondence.map(r=>{
  check(isicMap.has(r.isic)&&naceMap.has(r.nace),'Invalid correspondence reference '+r.isic+' -> '+r.nace);
  check([0,1].includes(r.isicPart)&&[0,1].includes(r.nacePart),'Unexpected correspondence partial flag');
  const key=r.isic+'|'+r.nace;
  check(!seen.has(key),'Duplicate correspondence '+key);seen.add(key);
  const note=p.ISIC_NACE_SOURCE+'; ISIC partial='+r.isicPart+'; NACE partial='+r.nacePart;
  return ['ISIC_REV_4',r.isic,'NACE_REV_2',r.nace,r.mappingType,note,'',''];
 });
 files['ISIC_NACE_MAPPING.csv']=csv([['isic_revision','isic_code','nace_revision','nace_code','mapping_type','note','valid_from','valid_to'],...links]);
 // IAF candidates reuse the repository snapshot, not a newly verified transcription of the documents.
 const iafCodes=new Set(p.IAF_SCOPES.map(r=>String(r[0])));
 check(iafCodes.size===p.IAF_SCOPES.length,'Duplicate IAF scope');
 files['IAF_SCOPE.csv']=csv([['iaf_code','iaf_name','description'],...p.IAF_SCOPES.map(([number,vi,en,scope])=>[String(number),vi,en+'; NACE Rev.2: '+scope+'; '+p.IAF_ID1_SOURCE+'; '+p.IAF_MD22_SOURCE])]);
 const exceptions=[],mappings=[];
 for(const system of ['QMS','EMS','OHSMS'])for(const row of nace.filter(x=>x.level===4)){
  const candidates=p.iafCandidatesForNace(row.code,system);
  if(!candidates.length){
   check(/^(?:97|98|99)/.test(row.code),'Unexpected unmapped NACE '+system+' '+row.code);
   exceptions.push([system,row.code,'OUTSIDE_IAF_TABLE','','No IAF inferred']);
   continue;
  }
  for(const c of candidates){
   check(iafCodes.has(String(c.iaf)),'Invalid IAF reference');
   const source=system==='OHSMS'?p.IAF_MD22_SOURCE:p.IAF_ID1_SOURCE;
   if(c.note){exceptions.push([system,row.code,'REVIEW_REQUIRED',String(c.iaf),c.note]);continue;}
   mappings.push(['NACE_REV_2',row.code,String(c.iaf),system,source,'','']);
  }
 }
 files['NACE_IAF_MAPPING.csv']=csv([['nace_revision','nace_code','iaf_code','management_system','source_document','valid_from','valid_to'],...mappings]);
 files['REVIEW_EXCEPTIONS.csv']=csv([['management_system','nace_code','reason','candidate_iaf','review_note'],...exceptions]);
 const evidence={status:'CANDIDATE_NOT_APPROVED',sources:manifest.sources,parser:'existing CTIC 2026-08-26 snapshot',counts:{isic:isic.length,nace:nace.length,correspondence:links.length,iaf:iafCodes.size,nace_iaf:mappings.length,exceptions:exceptions.length},files:Object.fromEntries(Object.entries(files).map(([name,data])=>[name,{sha256:digest(Buffer.from(data)),bytes:Buffer.byteLength(data)}])),approved:false,publication:false};
 return {files,evidence};
}
function prepare(manifestFile,out){
 check(process.env.NODE_ENV!=='production','Production context prohibited');
 const manifest=JSON.parse(fs.readFileSync(manifestFile,'utf8')),base=path.dirname(path.resolve(manifestFile));
 check(manifest.revision==='ISIC_REV_4_NACE_REV_2'&&manifest.sources,'Unexpected revision');
 const i=p.parseIsic(loadSource(base,manifest.sources.isic,'isic'));
 const nText=loadSource(base,manifest.sources.nace,'nace');
 check(['CSV','TSV'].includes(manifest.nace_format),'NACE format must be CSV or TSV');
 const n=manifest.nace_format==='CSV'?p.parseNaceCsv(nText):p.parseNaceTsv(nText);
 const c=p.parseCorrespondence(loadSource(base,manifest.sources.correspondence,'correspondence'));
 const result=build(manifest,i,n,c);
 fs.mkdirSync(out); // never overwrite existing output
 for(const [name,body] of Object.entries(result.files))fs.writeFileSync(path.join(out,name),body,{flag:'wx'});
 fs.writeFileSync(path.join(out,'candidate-manifest.json'),JSON.stringify(result.evidence,null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify(result.evidence.counts));
 console.log('CANDIDATE_ONLY: review official source, translations, dates, IAF exceptions and owner approval; no SQL writes.');
}
if(require.main===module){
 try{check(process.argv.length===4,'Usage: node scripts/install/cmp-prepare-industry.cjs <source-manifest.json> <new-output-directory>');prepare(process.argv[2],process.argv[3]);}
 catch(e){console.error('CANDIDATE BLOCKED: '+e.message);process.exitCode=1;}
}
module.exports={csv,validateHierarchy,loadSource,build,prepare};
