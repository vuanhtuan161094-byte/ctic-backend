#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const {route,validate,normalize}=require('./router.cjs');
const root=path.resolve(__dirname,'..'),reg=require('./registry.json');
function git(dir,args){return execFileSync('git',['-C',dir,...args],{encoding:'utf8',timeout:5000,stdio:['ignore','pipe','ignore']}).trim();}
function skill(id){const s=reg.skills.find(x=>x.id===id);if(!s)throw Error('Unknown skill: '+id);const text=fs.readFileSync(path.join(root,s.path),'utf8');if(!text.startsWith('---\nname: '+id+'\n')||text.length>reg.limits.maxSkillChars)throw Error('Invalid or oversized skill: '+id);return text;}
function checkpoint(frontDir){
 const text=fs.readFileSync(path.join(root,'AI_context.md'),'utf8').split('<!-- END CURRENT CHECKPOINT -->')[0];
 if(!text.startsWith('# CURRENT CHECKPOINT')||text.length>reg.limits.maxContextChars)throw Error('Checkpoint missing or over budget');
 const backend={head:git(root,['rev-parse','HEAD']),branch:git(root,['branch','--show-current'])};
 const frontend=frontDir?{head:git(frontDir,['rev-parse','HEAD']),branch:git(frontDir,['branch','--show-current'])}:null;
 const valid=backend.branch===reg.branch&&frontend?.branch===reg.branch;
 return {status:valid?'RECONCILE_WITH_GITHUB':'PAIR_UNVERIFIED',backend,frontend,checkpoint:text,warning:'Local HEAD is not remote proof; compare both PR heads and exact CI before editing.'};
}
try{
 const [cmd,...args]=process.argv.slice(2);validate(reg);
 let out;
 if(cmd==='list')out=reg.skills.map(({id,description,scope})=>({id,description,scope}));
 else if(cmd==='search'){const q=normalize(args.join(' '));if(!q)throw Error('Query required');out=reg.skills.filter(s=>normalize([s.id,s.description,...s.keywords].join(' ')).includes(q));}
 else if(cmd==='check'){for(const s of reg.skills)skill(s.id);out={status:'PASS',skills:reg.skills.length};}
 else if(cmd==='resume')out=checkpoint(args[0]);
 else if(cmd==='route'||cmd==='activate'){
 const intent=args.shift(),result=route(reg,args.join(' '),intent);
 if(result.status==='ROUTED'){const content=result.selected.map(id=>({id,content:skill(id)}));if(content.reduce((n,x)=>n+x.content.length,0)>reg.limits.maxContextChars)throw Error('Context budget exceeded');if(cmd==='activate')result.skills=content;}
 if(cmd==='activate'){const record={timestamp:new Date().toISOString(),head:git(root,['rev-parse','HEAD']),intent:result.intent,status:result.status,selected:result.selected,classification:result.classification};const dir=path.join(root,'.git');if(fs.existsSync(dir)&&fs.statSync(dir).isDirectory())fs.appendFileSync(path.join(dir,'ctic-harness-activation.jsonl'),JSON.stringify(record)+'\n');else throw Error('Activation log requires a normal Git checkout');}
 out=result;if(result.status!=='ROUTED')process.exitCode=2;
 }else throw Error('Usage: list | search <query> | check | resume [frontend-checkout] | route|activate <review|implementation|knowledge> <task>');
 console.log(JSON.stringify(out,null,2));
}catch(e){console.error('HARNESS_ERROR: '+e.message);process.exitCode=1;}
