const {validateTarget,stagingAdapterConfig}=require('../../scripts/uat/p09-staging-preflight.cjs');
const {verifyEvidenceFiles}=require('../../scripts/uat/p09-evidence-gate.cjs');
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'fs';
import {tmpdir} from 'os';
import {join} from 'path';
import {createHash} from 'crypto';
describe('P09 staging isolation and physical evidence',()=>{
    const db='CTIC_Certification_P09_test';
    const valid={CMP_STAGING_CONFIRM:db,DATABASE_URL:'sqlserver://localhost:1433;database='+db+';user=runtime;password=x',
        MIGRATION_DATABASE_URL:'sqlserver://localhost:1433;database='+db+';user=migrator;password=y',
        CMP_EXPECTED_BACKEND_SHA:'a'.repeat(40),CMP_EXPECTED_FRONTEND_SHA:'b'.repeat(40),STORAGE_ROOT:join(tmpdir(),db),CMP_FRONTEND_REPO:tmpdir()};
    it('rejects production, DEMO, shared credentials, and absent SHA before connecting',()=>{
        expect(()=>validateTarget(valid)).not.toThrow();
        expect(()=>validateTarget({...valid,DATABASE_URL:valid.DATABASE_URL.replace(db,'CTIC_Certification')})).toThrow();
        expect(()=>validateTarget({...valid,MIGRATION_DATABASE_URL:valid.MIGRATION_DATABASE_URL.replace(db,'CTIC_CMP_DEMO_2026')})).toThrow();
        expect(()=>validateTarget({...valid,MIGRATION_DATABASE_URL:valid.DATABASE_URL})).toThrow();
        expect(()=>validateTarget({...valid,CMP_EXPECTED_BACKEND_SHA:''})).toThrow();
    });
    it('uses explicit node-mssql adapter configuration and rejects ambiguous targets',()=>{
        const config=stagingAdapterConfig(valid.DATABASE_URL);
        expect(config).toMatchObject({server:'localhost',port:1433,database:db,user:'runtime',options:{encrypt:true,trustServerCertificate:false}});
        expect(()=>stagingAdapterConfig(valid.DATABASE_URL+';initial catalog='+db)).toThrow('Ambiguous');
        expect(()=>stagingAdapterConfig(valid.DATABASE_URL+';database='+db)).toThrow('Duplicate');
        expect(()=>stagingAdapterConfig(valid.DATABASE_URL.replace('password=x','password='))).toThrow('credentials');
    });
    it('rejects same physical bytes for different SQL repeat references and altered files',()=>{
        const root=mkdtempSync(join(tmpdir(),'p09-proof-'));
        try{
            mkdirSync(join(root,'evidence'));const body='run output';const sha=createHash('sha256').update(body).digest('hex');
            const a='evidence/run-one.json',b='evidence/run-two.json';
            for(const ref of [a,b])writeFileSync(join(root,ref),body);
            const report={sql_repeatability:[{proof_ref:a},{proof_ref:b}],evidence_files:{[a]:{sha256:sha,size:body.length},[b]:{sha256:sha,size:body.length}}};
            expect(verifyEvidenceFiles(report,root)).toContain('sql_repeatability: distinct physical evidence bytes');
            writeFileSync(join(root,b),'bad output');
            expect(verifyEvidenceFiles(report,root)).toContain('evidence_files: '+b);
        }finally{rmSync(root,{recursive:true,force:true});}
    });
});
