import {BadRequestException,ConflictException,ForbiddenException,Injectable,NotFoundException} from '@nestjs/common';
import {Prisma} from '@prisma/client';
import {createHash} from 'crypto';
import {PrismaService} from '../prisma/prisma.service';
import {resolveDocumentStoragePath} from '../common/storage-config';
import {verifyStoredFileIntegrity} from '../common/upload-security';
import {isF10Approver} from './p08-f10-review';
import {CreateGhgCaseDto,GhgDecisionDto,GhgRole} from './dto/p08-ghg.dto';

export const GHG_CRITERIA:Record<GhgRole,readonly string[]>={
 VERIFIER:['degree','work_experience_2y','inventory_training','verification_training','standards_knowledge','legal_knowledge','project_experience','sector_ssr_quantification'],
 TEAM_LEADER:['strategic_risk','evidence_plan','team_management'],
 INDEPENDENT_REVIEWER:['prior_team_leader'],
};
const hash=(v:string)=>createHash('sha256').update(v).digest('hex');
const caseHash=(r:GhgCase)=>hash(JSON.stringify({expert_id:r.expert_id,sector:r.sector,standard_code:r.standard_code,qualification_role:r.qualification_role,payload_json:r.payload_json,created_by:r.created_by}));
const parse=(v:string|null|undefined)=>{try{return JSON.parse(v??'{}')??{};}catch{return {};}};
type GhgCase={id:string;expert_id:string;sector:string;standard_code:string;qualification_role:string;status:string;payload_json:string;created_by:string;created_at:Date};
@Injectable()
export class P08GhgService {
 constructor(private readonly prisma:PrismaService){}
 private async subject(tx:Prisma.TransactionClient,id:string,actor?:string){
  const e=await tx.experts.findUnique({where:{id},select:{id:true,user_id:true,profile_status:true,status:true}});
  if(!e)throw new NotFoundException('Không tìm thấy nhân sự');
  if(actor!==undefined&&(!actor||e.user_id?.toLowerCase()===actor.toLowerCase()))throw new ForbiddenException('Không tự lập hoặc quyết định hồ sơ GHG của mình');
  return e;
 }
 private checkText(v:string,min=1){if(typeof v!=='string'||v.trim().length<min)throw new BadRequestException('Thiếu căn cứ bắt buộc');return v.trim();}
 validate(dto:CreateGhgCaseDto){
  const expected=GHG_CRITERIA[dto.qualification_role];
  if(!expected||!Array.isArray(dto.criteria)||dto.criteria.length!==expected.length||
   new Set(dto.criteria.map(c=>c.key)).size!==expected.length||dto.criteria.some(c=>!expected.includes(c.key)))throw new BadRequestException('Cần đối chiếu đủ tiêu chí theo vai trò GHG');
  const criteria=dto.criteria.map(c=>({key:c.key,reference:this.checkText(c.reference,5),finding:this.checkText(c.finding,10)}));
  if(!Array.isArray(dto.projects))throw new BadRequestException('Thiếu danh sách dự án');
  const projects=dto.projects.map(p=>{
   const date=new Date(p.performed_date);
   if(!/^\d{4}-\d{2}-\d{2}$/.test(p.performed_date)||!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==p.performed_date||p.performed_date>new Date().toISOString().slice(0,10))throw new BadRequestException('Ngày dự án không hợp lệ');
   return {...p,reference:this.checkText(p.reference),organization:this.checkText(p.organization),criteria:this.checkText(p.criteria),sector:this.checkText(p.sector),team_role:this.checkText(p.team_role)};
  });
  if(new Set(projects.map(p=>p.kind+':'+p.reference.toLowerCase())).size!==projects.length)throw new BadRequestException('Trùng mã dự án cùng loại');
  if(dto.qualification_role==='VERIFIER'&&(!projects.some(p=>p.kind==='INVENTORY')||!projects.some(p=>p.kind==='VERIFICATION')))
   throw new BadRequestException('Cần ít nhất một dự án kiểm kê và một dự án thẩm tra');
  return {criteria,projects};
 }
 async create(expertId:string,dto:CreateGhgCaseDto,actor:string){
  const payload=this.validate(dto);
  const sector=this.checkText(dto.sector),standard=this.checkText(dto.standard_code);
  return this.prisma.$transaction(async tx=>{
   const e=await this.subject(tx,expertId,actor);
   if(e.status!=='active'||e.profile_status!=='APPROVED')throw new ConflictException('Hồ sơ nhân sự chưa được duyệt');
   const record=await tx.p08_ghg_cases.create({data:{expert_id:expertId,sector,standard_code:standard,qualification_role:dto.qualification_role,
    payload_json:JSON.stringify(payload),created_by:actor}});
   await tx.audit_logs.create({data:{user_id:actor,action:'CREATE_P08_GHG_CASE',entity_type:'p08_ghg_case',entity_id:record.id,outcome:'SUCCESS'}});
   return record;
  });
 }
 private async files(tx:Prisma.TransactionClient,id:string){
  const result=await tx.documentFile.findMany({where:{entity_type:'p08_ghg_case',entity_id:id,is_current:true,OR:[
   {document_type:'p08_ghg_evidence',file_kind:'attachment'},{document_type:'p08_ghg_f10_signed',file_kind:'signed_scan'}]},orderBy:{document_type:'asc'}});
  return result.map(f=>{let integrity=false;try{
   if(f.sha256&&f.original_name.toLowerCase().endsWith('.pdf')){verifyStoredFileIntegrity(resolveDocumentStoragePath(f.stored_name),f.file_size,f.sha256);integrity=true;}
  }catch{}return {id:f.id,document_type:f.document_type,sha256:f.sha256,version_no:f.version_no,uploaded_by:f.uploaded_by,original_name:f.original_name,integrity};});
 }
 private async state(tx:Prisma.TransactionClient,record:GhgCase,depth=0):Promise<{effective:boolean;files:Awaited<ReturnType<P08GhgService['files']>>;approval_date:Date|null}>{
  const files=await this.files(tx,record.id);
  const proof=await tx.workflow_approvals.findFirst({where:{entity_type:'P08_GHG_DECISION',entity_id:record.id},orderBy:{step_no:'desc'}});
  const binding=parse(proof?.comment);
  const current=files.length===2&&files.every(f=>f.integrity)&&files.some(f=>f.document_type==='p08_ghg_evidence')&&files.some(f=>f.document_type==='p08_ghg_f10_signed');
  let effective=record.status==='APPROVED'&&current&&proof?.status==='approved'&&binding.payload_sha256===caseHash(record)&&
   binding.files_sha256===hash(JSON.stringify(files.map(f=>[f.id,f.sha256,f.version_no])));
  if(effective&&depth<3&&record.qualification_role!=='VERIFIER'){
   const prerequisite=record.qualification_role==='TEAM_LEADER'?'VERIFIER':'TEAM_LEADER';
   const prior=await tx.p08_ghg_cases.findFirst({where:{id:binding.prerequisite_id??'00000000-0000-0000-0000-000000000000',expert_id:record.expert_id,
    sector:record.sector,standard_code:record.standard_code,qualification_role:prerequisite,status:'APPROVED'}});
   effective=!!prior&&(await this.state(tx,prior,depth+1)).effective;
  }
  return {effective,files,approval_date:effective?proof?.approved_at??null:null};
 }
 async caseForForm(expertId:string,caseId:string){
  const e=await this.subject(this.prisma,expertId);
  const record=await this.prisma.p08_ghg_cases.findFirst({where:{id:caseId,expert_id:expertId}});
  if(!record)throw new NotFoundException('Không tìm thấy hồ sơ GHG của nhân sự');
  const state=await this.state(this.prisma,record);
  return {...record,payload:parse(record.payload_json) as Pick<CreateGhgCaseDto,'criteria'|'projects'>,...state,
    effective:state.effective&&e.status==='active'&&e.profile_status==='APPROVED'};
 }
 async list(expertId:string){
  await this.subject(this.prisma,expertId);
  const records=await this.prisma.p08_ghg_cases.findMany({where:{expert_id:expertId},orderBy:[{created_at:'desc'},{id:'desc'}],take:101});
  if(records.length>100)throw new ConflictException('Hồ sơ GHG vượt giới hạn danh sách; cần phân trang');
  const subject=await this.subject(this.prisma,expertId);
  return Promise.all(records.map(async r=>{const state=await this.state(this.prisma,r);return {...r,payload:parse(r.payload_json) as Pick<CreateGhgCaseDto,'criteria'|'projects'>,...state,effective:state.effective&&subject.status==='active'&&subject.profile_status==='APPROVED'};}));
 }
 async decision(expertId:string,id:string,dto:GhgDecisionDto,actor:string){
  if(!await isF10Approver(this.prisma,actor))throw new ForbiddenException('Chưa được Phòng Chứng nhận ủy quyền');
  const note=this.checkText(dto.note,20);
  return this.prisma.$transaction(async tx=>{
   await tx.$queryRaw`SELECT id FROM dbo.experts WITH (UPDLOCK,HOLDLOCK) WHERE id = ${expertId}`;
   const e=await this.subject(tx,expertId,actor);
   const record=await tx.p08_ghg_cases.findFirst({where:{id,expert_id:expertId}});
   if(!record)throw new NotFoundException('Không tìm thấy hồ sơ GHG');
   if(record.created_by.toLowerCase()===actor.toLowerCase())throw new ForbiddenException('Người lập không tự quyết định');
   if(dto.action==='SUSPEND'?record.status!=='APPROVED':record.status!=='DRAFT')throw new ConflictException('Trạng thái hồ sơ không cho phép quyết định');
   const files=await this.files(tx,id);let prerequisiteId:string|null=null;
   if(dto.action==='APPROVE'){
    if(e.status!=='active'||e.profile_status!=='APPROVED')throw new ConflictException('Nhân sự không đủ điều kiện');
    if(files.length!==2||!files.every(f=>f.integrity)||!files.some(f=>f.document_type==='p08_ghg_evidence')||!files.some(f=>f.document_type==='p08_ghg_f10_signed'))
     throw new ConflictException('Cần bộ bằng chứng PDF và F.10.03 đã ký, đúng SHA-256');
    if(files.some(f=>!f.uploaded_by||f.uploaded_by.toLowerCase()===actor.toLowerCase()))throw new ForbiddenException('Người quyết định không tự tải hồ sơ bằng chứng hoặc bản ký');
    const same=await tx.p08_ghg_cases.findMany({where:{expert_id:expertId,sector:record.sector,standard_code:record.standard_code,qualification_role:record.qualification_role,status:'APPROVED'}});
    for(const old of same)if((await this.state(tx,old)).effective)throw new ConflictException('Đã có phê duyệt hiệu lực cho phạm vi và vai trò này');
    if(record.qualification_role!=='VERIFIER'){
     const role=record.qualification_role==='TEAM_LEADER'?'VERIFIER':'TEAM_LEADER';
     const prior=await tx.p08_ghg_cases.findMany({where:{expert_id:expertId,sector:record.sector,standard_code:record.standard_code,qualification_role:role,status:'APPROVED'},orderBy:{created_at:'desc'}});
     for(const p of prior)if((await this.state(tx,p)).effective){prerequisiteId=p.id;break;}
     if(!prerequisiteId)throw new ConflictException('Chưa có phê duyệt vai trò tiên quyết còn hiệu lực cùng lĩnh vực và chuẩn mực');
    }
   }
   const prior=await tx.workflow_approvals.findFirst({where:{entity_type:'P08_GHG_DECISION',entity_id:id},orderBy:{step_no:'desc'}});
   const status=dto.action==='APPROVE'?'APPROVED':dto.action==='REJECT'?'REJECTED':'SUSPENDED';
   const proof=await tx.workflow_approvals.create({data:{entity_type:'P08_GHG_DECISION',entity_id:id,step_no:(prior?.step_no??0)+1,
    approver_id:actor,status:dto.action==='APPROVE'?'approved':'rejected',approved_at:new Date(),comment:JSON.stringify({action:dto.action,note,
      payload_sha256:caseHash(record),files_sha256:hash(JSON.stringify(files.map(f=>[f.id,f.sha256,f.version_no]))),prerequisite_id:prerequisiteId})}});
   await tx.p08_ghg_cases.update({where:{id},data:{status}});
   await tx.audit_logs.create({data:{user_id:actor,action:'P08_GHG_'+dto.action,entity_type:'p08_ghg_case',entity_id:id,outcome:'SUCCESS',details_json:JSON.stringify({approval_id:proof.id})}});
   return {id,status};
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
}
