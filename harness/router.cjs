'use strict';
const normalize = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/đ/g,'d').replace(/[^a-z0-9]+/g,' ').trim();
function validate(reg) {
 const ids=new Set();const sourceIds=new Set();for(const s of reg.sources){if(sourceIds.has(s.id)||!/^[a-f0-9]{40}$/.test(s.sha)||s.admission!=='NO_EXECUTION')throw Error('Invalid source: '+s.id);sourceIds.add(s.id);}
 for(const s of reg.skills){if(!/^[a-z0-9-]+$/.test(s.id)||ids.has(s.id)||s.path!=='.agents/skills/'+s.id+'/SKILL.md'||!s.keywords.length)throw Error('Invalid skill: '+s.id);ids.add(s.id);}
 const visit=(id,chain=[])=>{if(chain.includes(id))throw Error('Dependency cycle: '+id);const s=reg.skills.find(x=>x.id===id);if(!s)throw Error('Missing dependency: '+id);for(const d of s.requires)visit(d,[...chain,id]);};
 for(const s of reg.skills){visit(s.id);for(const id of s.sources??[])if(!sourceIds.has(id))throw Error('Unknown source: '+id);}
}
function route(reg,task,intent='review'){
 validate(reg);if(!['review','implementation','knowledge'].includes(intent))throw Error('Invalid intent');
 const n=' '+normalize(task)+' ';if(n.trim().length===0)throw Error('Task required');
 const matches=reg.skills.map(s=>({s,score:s.keywords.filter(k=>n.includes(' '+normalize(k)+' ')).length})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||b.s.priority-a.s.priority||a.s.id.localeCompare(b.s.id));
 const conflicts=matches.filter(x=>x.s.scope==='knowledge-only'&&intent==='implementation').map(x=>({skill:x.s.id,reason:reg.conflicts[0].reason}));
 if(conflicts.length)return {status:'BLOCKED',intent,classification:matches.map(x=>x.s.id),selected:[],conflicts};
 if(!matches.length)return {status:'UNCLASSIFIED',intent,classification:[],selected:[],conflicts:[]};
 const chosen=new Set(), byId=new Map(reg.skills.map(x=>[x.id,x]));
 function add(id){if(chosen.has(id))return;for(const d of byId.get(id).requires)add(d);chosen.add(id);}
 add('context-recovery');for(const m of matches)add(m.s.id);
 if(chosen.size>reg.limits.maxActive)return {status:'BLOCKED',intent,classification:matches.map(x=>x.s.id),selected:[],conflicts:[{reason:'Context budget: split task by scope'}]};
 return {status:'ROUTED',intent,classification:matches.map(x=>x.s.id),selected:[...chosen],conflicts:[]};
}
module.exports={normalize,validate,route};
