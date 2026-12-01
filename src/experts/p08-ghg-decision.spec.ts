import {P08GhgService} from './p08-ghg.service';
import {createHash} from 'crypto';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'fs';
import {tmpdir} from 'os';
import {join} from 'path';
const digest=(value:Buffer)=>createHash('sha256').update(value).digest('hex');
describe('GHG decision and physical evidence validity',()=>{
 const actor='11111111-1111-4111-8111-111111111111',expertId='e',caseId='c';
 const a=Buffer.from('%PDF-1.4\nEvidence\n%%EOF'),b=Buffer.from('%PDF-1.4\nSigned form\n%%EOF');
 const files=[{id:'a',document_type:'p08_ghg_evidence',file_kind:'attachment',stored_name:'a.pdf',original_name:'a.pdf',file_size:a.length,sha256:digest(a),version_no:1,uploaded_by:'uploader'},
 {id:'b',document_type:'p08_ghg_f10_signed',file_kind:'signed_scan',stored_name:'b.pdf',original_name:'b.pdf',file_size:b.length,sha256:digest(b),version_no:1,uploaded_by:'uploader'}];
 let root:string,oldRoot:string|undefined,oldAuthority:string|undefined;
 let record:{id:string;expert_id:string;sector:string;standard_code:string;qualification_role:string;status:string;payload_json:string;created_by:string;created_at:Date},proof:unknown;
 const db={users:{findUnique:jest.fn()},experts:{findUnique:jest.fn()},p08_ghg_cases:{findFirst:jest.fn(),findMany:jest.fn(),update:jest.fn()},
 documentFile:{findMany:jest.fn()},workflow_approvals:{findFirst:jest.fn(),create:jest.fn()},audit_logs:{create:jest.fn()},$queryRaw:jest.fn(),$transaction:jest.fn()};
 const service=new P08GhgService(db as never);
 beforeEach(()=>{
  jest.clearAllMocks();oldRoot=process.env.STORAGE_ROOT;oldAuthority=process.env.CMP_P08_F10_APPROVER_IDS;process.env.CMP_P08_F10_APPROVER_IDS=actor;
  root=mkdtempSync(join(tmpdir(),'ghg-case-'));process.env.STORAGE_ROOT=root;mkdirSync(join(root,'documents'));writeFileSync(join(root,'documents','a.pdf'),a);writeFileSync(join(root,'documents','b.pdf'),b);
  record={id:caseId,expert_id:expertId,sector:'Sector A',standard_code:'ISO 14064-3',qualification_role:'VERIFIER',status:'DRAFT',payload_json:'{"criteria":[],"projects":[]}',created_by:'recorder',created_at:new Date('2026-01-01')};
  proof=null;db.users.findUnique.mockResolvedValue({status:'active',user_roles:[{roles:{role_name:'ADMIN'}}]});db.experts.findUnique.mockResolvedValue({id:expertId,user_id:'subject',status:'active',profile_status:'APPROVED'});
  db.p08_ghg_cases.findFirst.mockImplementation(async ({where})=>where.id===caseId?record:null);db.p08_ghg_cases.findMany.mockResolvedValue([]);
  db.p08_ghg_cases.update.mockImplementation(async ({data})=>{record={...record,...data};return record;});
  db.documentFile.findMany.mockResolvedValue(files);db.workflow_approvals.findFirst.mockImplementation(async()=>proof);
  db.workflow_approvals.create.mockImplementation(async ({data})=>{proof={id:'p',...data};return proof;});db.$transaction.mockImplementation(fn=>fn(db));
 });
 afterEach(()=>{if(oldRoot===undefined)delete process.env.STORAGE_ROOT;else process.env.STORAGE_ROOT=oldRoot;if(oldAuthority===undefined)delete process.env.CMP_P08_F10_APPROVER_IDS;else process.env.CMP_P08_F10_APPROVER_IDS=oldAuthority;rmSync(root,{recursive:true,force:true});});
 const approval={action:'APPROVE' as const,note:'Reviewed the actual evidence and signed form'};
 it('requires an independent approver and invalidates replaced bytes and changed scope',async()=>{
  await expect(service.decision(expertId,caseId,approval,actor)).resolves.toMatchObject({status:'APPROVED'});
  expect(await service.caseForForm(expertId,caseId)).toMatchObject({effective:true});
  writeFileSync(join(root,'documents','a.pdf'),Buffer.alloc(a.length,65));
  expect(await service.caseForForm(expertId,caseId)).toMatchObject({effective:false});
  writeFileSync(join(root,'documents','a.pdf'),a);record.sector='Different sector';
  expect(await service.caseForForm(expertId,caseId)).toMatchObject({effective:false});
 });
 it('rejects the original recorder and a leader without an effective verifier prerequisite',async()=>{
  record.created_by=actor;await expect(service.decision(expertId,caseId,approval,actor)).rejects.toThrow('Người lập');
  record.created_by='recorder';record.qualification_role='TEAM_LEADER';
  await expect(service.decision(expertId,caseId,approval,actor)).rejects.toThrow('vai trò tiên quyết');
  expect(db.workflow_approvals.create).not.toHaveBeenCalled();
 });
});