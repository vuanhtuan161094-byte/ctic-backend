'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{route,validate}=require('./router.cjs'),reg=require('./registry.json'),{execFileSync}=require('node:child_process');
test('registry and skill files exist',()=>{validate(reg);assert.equal(JSON.parse(execFileSync(process.execPath,[__dirname+'/cli.cjs','check'])).status,'PASS');});
test('Vietnamese task and dependencies',()=>{const r=route(reg,'Sửa lỗi phân quyền nhân sự','implementation');assert.equal(r.status,'ROUTED');for(const id of ['p08','security-rbac','verification','systematic-debugging','context-recovery'])assert.ok(r.selected.includes(id),id);assert.equal(new Set(r.selected).size,r.selected.length);});
test('knowledge only conflict',()=>{assert.equal(route(reg,'Implement P.13','implementation').status,'BLOCKED');assert.ok(route(reg,'P.13','knowledge').selected.includes('p13-knowledge'));});
test('unknown task fails closed',()=>assert.equal(route(reg,'xyzzy','review').status,'UNCLASSIFIED'));
test('missing dependency and cycle',()=>{const a=structuredClone(reg);a.skills[0].requires=['missing'];assert.throws(()=>validate(a),/Missing/);a.skills[0].requires=[a.skills[0].id];assert.throws(()=>validate(a),/cycle/);});
test('enterprise route and budget',()=>{assert.ok(route(reg,'dashboard UI','review').selected.includes('enterprise-ui'));const a=structuredClone(reg);a.limits.maxActive=1;assert.equal(route(a,'dashboard UI','review').status,'BLOCKED');});
test('search and list',()=>{const c=__dirname+'/cli.cjs';assert.equal(JSON.parse(execFileSync(process.execPath,[c,'list'])).length,reg.skills.length);assert.ok(JSON.parse(execFileSync(process.execPath,[c,'search','competence'])).some(x=>x.id==='p08'));});
