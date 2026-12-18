#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {route,validate}=require('./router.cjs'),{git,resume,readCheckpoint}=require('./recovery.cjs'),{inventory,discover,methodsFor,method,sourcesFor}=require('./discovery.cjs');
const root=path.resolve(__dirname,'..'),reg=require('./registry.json'),memory=require('./methods.json');
function skill(id){const s=reg.skills.find(x=>x.id===id);if(!s)throw Error('Unknown skill: '+id);const p=path.join(root,s.path);if(fs.lstatSync(p).isSymbolicLink())throw Error('Symlink skill rejected');const text=fs.readFileSync(p,'utf8');if(!text.startsWith('---\nname: '+id+'\n')||text.length>reg.limits.maxSkillChars)throw Error('Invalid or oversized skill: '+id);return text;}
function activationPath(){return path.join(git(root,['rev-parse','--absolute-git-dir']),'ctic-harness-activation.jsonl');}
function activationLog(record){fs.appendFileSync(activationPath(),JSON.stringify(record)+'\n');}
function latestReceipt(intent){if(!['review','implementation','knowledge'].includes(intent))throw Error('Explicit intent required');const file=activationPath();let last=null;if(fs.existsSync(file)){const row=fs.readFileSync(file,'utf8').trim().split('\n').at(-1);if(row)last=JSON.parse(row);}const head=git(root,['rev-parse','HEAD']);const ok=last?.head===head&&last?.version===reg.version&&last?.intent===intent&&last?.status==='ROUTED'&&/^[a-f0-9]{64}$/.test(last.contextDigest??'');return {status:ok?'ACTIVATION_VERIFIED':'ACTIVATION_REQUIRED',head,intent,receipt:ok?last:null};}
try{
 const [cmd,...args]=process.argv.slice(2);validate(reg);let out;
 if(cmd==='list')out=reg.skills.map(({id,description,scope})=>({id,description,scope}));
 else if(cmd==='search')out=discover(reg,args.join(' ')).existing;
 else if(cmd==='discover')out=discover(reg,args.join(' '));
 else if(cmd==='receipt'){out=latestReceipt(args[0]);if(out.status!=='ACTIVATION_VERIFIED')process.exitCode=2;}
 else if(cmd==='method'){out=method(memory,args[0]);if(out.status==='BLOCKED')process.exitCode=2;}
 else if(cmd==='check'){const inv=inventory(root,reg);if(inv.missing.length||inv.unregistered.length)throw Error('Skill inventory mismatch: '+JSON.stringify(inv));for(const s of reg.skills)skill(s.id);out={status:'PASS',skills:reg.skills.length,sources:reg.sources.length};}
 else if(cmd==='resume'){const remote=args.includes('--remote');out=resume(root,args.find(x=>x!=='--remote'),reg,remote);if(remote&&out.status!=='PAIR_VERIFIED')process.exitCode=2;}
 else if(cmd==='route'||cmd==='activate'){
 const intent=args.shift();if(!['review','implementation','knowledge'].includes(intent))throw Error('Explicit intent required');
 const m=args.indexOf('--method');const requested=m<0?null:args.splice(m,2)[1];if(m>=0&&!requested)throw Error('Method ID required');
 const result=route(reg,args.join(' '),intent);
 if(requested&&method(memory,requested).status==='BLOCKED'){result.status='BLOCKED';result.selected=[];result.conflicts.push({reason:'Rejected method: '+requested});}
 if(result.status==='ROUTED'){
 result.methods=methodsFor(memory,result.selected);result.sourceIds=sourcesFor(reg,result.selected);
 if(cmd==='activate'){const bootstrap=fs.readFileSync(path.join(root,'AGENTS.md'),'utf8'),checkpoint=readCheckpoint(root,reg),skills=result.selected.map(id=>({id,content:skill(id)}));const context={bootstrap,checkpoint,skills,methods:result.methods,sourceIds:result.sourceIds};const serialized=JSON.stringify(context),chars=serialized.length;if(chars>reg.limits.maxContextChars)throw Error('Combined context budget exceeded: '+chars);Object.assign(result,{bootstrap,checkpoint,skills,contextChars:chars,contextDigest:createHash('sha256').update(serialized).digest('hex')});}
 }
 if(cmd==='activate')activationLog({version:reg.version,timestamp:new Date().toISOString(),head:git(root,['rev-parse','HEAD']),intent:result.intent,status:result.status,selected:result.selected,classification:result.classification,contextChars:result.contextChars??0,contextDigest:result.contextDigest??null});
 out=result;if(result.status!=='ROUTED')process.exitCode=2;
 }else throw Error('Usage: list | search | discover | check | receipt <intent> | method | resume [frontend] [--remote] | route/activate <intent> <task> [--method <id>]');
 console.log(JSON.stringify(out,null,2));
}catch(e){console.error('HARNESS_ERROR: '+e.message);process.exitCode=1;}
