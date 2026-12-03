const {safeInputs,outside,runtimeEnv,frontendEnv}=require('./cmp-clean-install.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const os=require('node:os');
const home=path.join(os.tmpdir(),'cmp-r9-test');
const input={CMP_R9_CONFIRM:'CREATE_NEW_LOCAL_P09_TEST_ONLY',CMP_R9_SQL_ADMIN:'sa',CMP_R9_SQL_ADMIN_PASSWORD:'secret',CMP_R9_ADMIN_USERNAME:'admin',CMP_R9_ADMIN_EMAIL:'admin@example.invalid',CMP_R9_ADMIN_NAME:'Admin',CMP_R9_ADMIN_PASSWORD:'a-strong-password',CMP_R9_HOME:home,CMP_R9_FRONTEND_REPO:path.join(os.tmpdir(),'frontend')};
test('explicit clean install guard',()=>{
 assert.equal(safeInputs(input).port,1433);
 for(const change of [{NODE_ENV:'production'},{CMP_R9_CONFIRM:''},{CMP_R9_SQL_PORT:'99999'},{CMP_R9_ADMIN_PASSWORD:'short'},{CMP_R9_ADMIN_USERNAME:'a'.repeat(51)},{CMP_R9_HOME:'relative'}])assert.throws(()=>safeInputs({...input,...change}));
 assert.equal(outside(path.join(home,'child'),home),false);
 assert.equal(outside(path.join(os.tmpdir(),'other'),home),true);
});
test('runtime env is loopback only and never receives migration password',()=>{
 const e=runtimeEnv({port:1433,runtimeUser:'r',runtimePassword:'pw',storage:home,jwt:'secret'});
 assert.equal(e.HOST,'127.0.0.1');assert.equal(e.PUBLIC_REGISTRATION_ENABLED,'false');assert.equal(e.MIGRATION_DATABASE_URL,undefined);
 assert.match(e.DATABASE_URL,/database=CTIC_Certification_P09_test;/);
 const fe=frontendEnv();assert.equal(fe.DATABASE_URL,undefined);assert.equal(fe.JWT_SECRET,undefined);
});

test('update refuses production, missing approval, and in-place checkouts',()=>{
 const {updatePlan}=require('./cmp-clean-install.cjs');
 const c={home,frontend:os.tmpdir()};
 assert.throws(()=>updatePlan(c,{NODE_ENV:'production'}),/authorization/);
 assert.throws(()=>updatePlan(c,{}),/authorization/);
 assert.throws(()=>updatePlan(c,{CMP_R9_CONFIRM:'UPDATE_LOCAL_P09_TEST_ONLY'}),/credentials/);
 const e={CMP_R9_CONFIRM:'UPDATE_LOCAL_P09_TEST_ONLY',CMP_R9_SQL_ADMIN:'sa',CMP_R9_SQL_ADMIN_PASSWORD:'secret',CMP_R9_ADMIN_PASSWORD:'secret',CMP_R10_OLD_BACKEND:os.tmpdir(),CMP_R9_FRONTEND_REPO:os.tmpdir()};
 assert.throws(()=>updatePlan(c,e),/separate source checkouts/);
});
