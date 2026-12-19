'use strict';
const fs=require('node:fs'),path=require('node:path'),{normalize}=require('./router.cjs');
function inventory(root,reg){const dir=path.join(root,'.agents','skills');const installed=fs.readdirSync(dir,{withFileTypes:true}).filter(x=>x.isDirectory()&&fs.existsSync(path.join(dir,x.name,'SKILL.md'))).map(x=>x.name).sort();const expected=reg.skills.map(s=>s.id).sort();return {missing:expected.filter(x=>!installed.includes(x)),unregistered:installed.filter(x=>!expected.includes(x))};}
function discover(reg,query){const q=normalize(query);if(!q)throw Error('Query required');const words=q.split(' ').filter(Boolean);const score=x=>words.filter(w=>(' '+normalize(x)+' ').includes(' '+w+' ')).length;
const existing=reg.skills.map(s=>({id:s.id,description:s.description,scope:s.scope,score:score([s.id,s.description,...s.keywords].join(' '))})).filter(s=>s.score).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id));
const candidates=reg.sources.map(s=>({id:s.id,repo:s.repo,sha:s.sha,decision:s.decision,admission:s.admission,review:s.review,reviewedPath:s.reviewedPath,score:score([s.id,s.repo,...s.keywords].join(' '))})).filter(s=>s.score).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id));
return {status:existing.length?'REGISTERED_MATCH':candidates.length?'REFERENCE_ONLY':'GAP',existing,candidates,policy:'Prefer registered skills. Candidates are pinned research references only; never auto-install or execute.'};}
function methodsFor(memory,ids){return memory.methods.filter(m=>m.skills.some(s=>ids.includes(s))).map(({id,state,rule,limit})=>({id,state,rule,limit}));}
function method(memory,id){const m=memory.methods.find(x=>x.id===id);if(!m)throw Error('Unknown method');return {...m,status:m.state==='REJECTED'?'BLOCKED':'REFERENCE'};}
function sourcesFor(reg,ids){return [...new Set(reg.skills.filter(s=>ids.includes(s.id)).flatMap(s=>s.sources??[]))].sort();}
module.exports={inventory,discover,methodsFor,method,sourcesFor};
