import {BadRequestException,ConflictException,ForbiddenException,NotFoundException} from '@nestjs/common';
import {Prisma} from '@prisma/client';
import {createHash} from 'crypto';
import {resolveDocumentStoragePath} from '../common/storage-config';
import {verifyStoredFileIntegrity} from '../common/upload-security';
const covered=['QMS','EMS','OHSMS'];
export const f10Enforced=()=>process.env.CMP_P08_ENFORCE_F10==='1';
export function f10Covered(system:string){return covered.includes(system);}
export async function isF10Approver(tx:Prisma.TransactionClient,actor:string){
    const ids=(process.env.CMP_P08_F10_APPROVER_IDS??'').split(',').map(v=>v.trim().toLowerCase()).filter(v=>/^[a-f0-9-]{36}$/.test(v));
    if(!actor||!ids.includes(actor.toLowerCase()))return false;
    const user=await tx.users.findUnique({where:{id:actor},select:{status:true,user_roles:{select:{roles:{select:{role_name:true}}}}}});
    return user?.status?.toLowerCase()==='active'&&user.user_roles.some(r=>r.roles.role_name.trim().toUpperCase()==='ADMIN');
}
export async function f10Snapshot(tx:Prisma.TransactionClient,id:string){
    const scope=await tx.expert_competencies.findUnique({where:{id},include:{experts:{select:{user_id:true,profile_status:true,status:true}}}});
    if(!scope)throw new NotFoundException('Không tìm thấy phạm vi năng lực');
    const today=new Date(new Date().toISOString().slice(0,10));
    const evidence=await tx.expert_competency_evidences.findMany({where:{competency_id:id,status:'ACTIVE',OR:[{valid_until:null},{valid_until:{gte:today}}]},orderBy:{id:'asc'}});
    const files=evidence.length?await tx.documentFile.findMany({where:{entity_type:'expert_competency_evidence',entity_id:{in:evidence.map(e=>e.id)},is_current:true},
        select:{id:true,entity_id:true,sha256:true,version_no:true,stored_name:true,file_size:true},orderBy:{id:'asc'}}):[];
    let integrity=true;
    for(const file of files){
        try{if(!file.sha256||! /^[a-f0-9]{64}$/i.test(file.sha256))throw Error('missing hash');
            verifyStoredFileIntegrity(resolveDocumentStoragePath(file.stored_name),file.file_size,file.sha256);}
        catch{integrity=false;}
    }
    const todaySource=await tx.controlled_template_versions.findFirst({where:{series:{template_code:'F.01-P.08',status:'ACTIVE'},status:'EFFECTIVE',effective_date:{lte:today}},orderBy:{revision_no:'desc'},include:{source_file:true}});
    const attestation=todaySource?await tx.workflow_approvals.findFirst({where:{entity_type:'P08_F01_QMR',entity_id:todaySource.id},orderBy:{step_no:'desc'}}):null;
    let sourceProof:{sha256?:string}={};try{sourceProof=JSON.parse(attestation?.comment??'{}')??{};}catch{}
    const sourceFile=todaySource?.source_file;
    let sourceValid=Boolean(sourceFile?.sha256&&attestation?.status==='approved'&&sourceProof.sha256===sourceFile.sha256);
    if(sourceValid&&sourceFile){try{verifyStoredFileIntegrity(resolveDocumentStoragePath(sourceFile.stored_name),sourceFile.file_size,sourceFile.sha256!);}catch{sourceValid=false;}}
    const latestSubmit=await tx.expert_competency_actions.findFirst({where:{competency_id:id,action_type:'SUBMIT'},orderBy:[{created_at:'desc'},{id:'desc'}],select:{id:true}});
    // Bind substantive scope fields and latest submission, not the mutable approval result/timestamps.
    const {approval_status,approved_by,approved_at,suspended_at,suspension_reason,updated_at,...subject}=scope;
    void [approval_status,approved_by,approved_at,suspended_at,suspension_reason,updated_at];
    return {scope,evidence,integrity,sourceValid,hash:createHash('sha256').update(JSON.stringify({subject,evidence,files,latestSubmit,
        criteria:{id:todaySource?.id,sha256:sourceFile?.sha256,attestation:attestation?.id}})).digest('hex')};
}
export const F10_GENERAL_LABELS=['Thực tiễn quản lý kinh doanh','Nguyên tắc và kỹ thuật đánh giá','Tiêu chuẩn hệ thống quản lý cụ thể','Quá trình của tổ chức chứng nhận','Lĩnh vực hoạt động của khách hàng','Đánh giá và chứng nhận hệ thống quản lý môi trường','Các khía cạnh cụ thể'] as const;
export type F10Criterion={criterion:number;result:'SATISFIED'|'NOT_SATISFIED'|'NOT_APPLICABLE';evidence_ids:string[];finding:string};
export function validateF10Assessment(criteria:F10Criterion[],allowed:Set<string>){
    if(!Array.isArray(criteria)||criteria.length!==7||new Set(criteria.map(c=>c.criterion)).size!==7||
        criteria.some(c=>!Number.isInteger(c.criterion)||c.criterion<1||c.criterion>7||!['SATISFIED','NOT_SATISFIED','NOT_APPLICABLE'].includes(c.result)||
            typeof c.finding!=='string'||c.finding.trim().length<10||!Array.isArray(c.evidence_ids)||
            new Set(c.evidence_ids).size!==c.evidence_ids.length||c.evidence_ids.some(id=>!allowed.has(id))||
            (c.result==='SATISFIED'&&!c.evidence_ids.length)))throw new BadRequestException('Cần đối chiếu đủ 7 nhóm tiêu chí và bằng chứng thuộc phạm vi hiện hành');
    return [...criteria].sort((a,b)=>a.criterion-b.criterion).map(c=>({...c,finding:c.finding.trim()}));
}
export type F10Technical={finding:string;evidence_ids:string[]};
export type F10Practice={kind:'PRACTICE'|'WITNESS';evidence_id:string;reference:string;performed_date:string;mandays:number;auditee:string;criteria:string;nace_code:string;team_role:string;review_comment:string};
export type F10Details={technical:F10Technical[];practice:F10Practice[]};
export function validateF10Details(details:F10Details,evidence:{id:string;evidence_type:string}[]){
    const allowed=new Map(evidence.map(e=>[e.id,e.evidence_type]));
    const validText=(v:unknown,min=1)=>typeof v==='string'&&v.trim().length>=min;
    if(!details||!Array.isArray(details.technical)||!details.technical.length||details.technical.length>30||
       details.technical.some(t=>!validText(t.finding,10)||!Array.isArray(t.evidence_ids)||!t.evidence_ids.length||
          new Set(t.evidence_ids).size!==t.evidence_ids.length||t.evidence_ids.some(id=>!allowed.has(id))))
        throw new BadRequestException('Cần năng lực kỹ thuật và bằng chứng thuộc đúng phạm vi');
    if(!Array.isArray(details.practice)||details.practice.length>100||new Set(details.practice.map(r=>r.kind+':'+String(r.reference).trim().toLowerCase())).size!==details.practice.length||
       details.practice.some(r=>{
          const d=new Date(r.performed_date);
          return !['PRACTICE','WITNESS'].includes(r.kind)||allowed.get(r.evidence_id)!==(r.kind==='PRACTICE'?'AUDIT_LOG':'WITNESS_ASSESSMENT')||
           !/^\d{4}-\d{2}-\d{2}$/.test(r.performed_date)||!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==r.performed_date||r.performed_date>new Date().toISOString().slice(0,10)||
           !Number.isFinite(r.mandays)||r.mandays<=0||r.mandays>1000||![r.reference,r.auditee,r.criteria,r.nace_code,r.team_role,r.review_comment].every(x=>validText(x));
       }))throw new BadRequestException('Dòng thực tập/chứng kiến phải có dữ liệu, mã tham chiếu duy nhất và đúng loại bằng chứng');
    return details;
}
export async function f10AssessmentStatus(tx:Prisma.TransactionClient,id:string,snapshot:Awaited<ReturnType<typeof f10Snapshot>>){
    const a=await tx.workflow_approvals.findFirst({where:{entity_type:'P08_F10_ASSESSMENT',entity_id:id},orderBy:{step_no:'desc'}});
    let binding:{snapshot_sha256?:string;criteria?:F10Criterion[];details?:F10Details}={};try{binding=JSON.parse(a?.comment??'{}')??{};}catch{}
    let valid=false;let criteria:F10Criterion[]=[];let details:F10Details={technical:[],practice:[]};
    try{if(a?.status==='approved'&&binding.snapshot_sha256===snapshot.hash&&snapshot.sourceValid&&snapshot.integrity){
        criteria=validateF10Assessment(binding.criteria??[],new Set(snapshot.evidence.map(e=>e.id)));
        details=validateF10Details(binding.details??{technical:[],practice:[]},snapshot.evidence);valid=true;
    }}catch{}
    const file=await tx.documentFile.findFirst({where:{entity_type:'p08_f10_scope',entity_id:id,document_type:'p08_f10_signed',file_kind:'signed_scan',is_current:true},orderBy:{version_no:'desc'}});
    let integrity=false;
    try{if(file?.sha256){verifyStoredFileIntegrity(resolveDocumentStoragePath(file.stored_name),file.file_size,file.sha256);integrity=true;}}catch{}
    return {valid,criteria,details,assessment_id:valid?a?.id??null:null,recorded_by:valid?a?.approver_id??null:null,
        signed_file:file?{id:file.id,sha256:file.sha256,version_no:file.version_no,original_name:file.original_name,uploaded_by:file.uploaded_by,integrity}:null};
}
export async function saveF10Assessment(tx:Prisma.TransactionClient,expertId:string,id:string,actor:string,criteria:F10Criterion[],details:F10Details){
    if(!actor)throw new ForbiddenException('Thiếu tài khoản ghi nhận');
    await tx.$queryRaw`SELECT id FROM dbo.expert_competencies WITH (UPDLOCK,HOLDLOCK) WHERE id = ${id}`;
    const snapshot=await f10Snapshot(tx,id),{scope,evidence}=snapshot;
    if(scope.expert_id!==expertId)throw new NotFoundException('Phạm vi không thuộc nhân sự');
    if(scope.experts.user_id?.toLowerCase()===actor.toLowerCase())throw new ForbiddenException('Không tự đối chiếu năng lực của mình');
    if(!f10Covered(scope.management_system)||scope.approval_status!=='PENDING_APPROVAL'||!snapshot.integrity||!snapshot.sourceValid)
        throw new ConflictException('Cần phạm vi chờ duyệt và F.01/bằng chứng còn hiệu lực');
    const checked=validateF10Assessment(criteria,new Set(evidence.map(e=>e.id)));
    const checkedDetails=validateF10Details(details,evidence);
    const prior=await tx.workflow_approvals.findFirst({where:{entity_type:'P08_F10_ASSESSMENT',entity_id:id},orderBy:{step_no:'desc'}});
    const record=await tx.workflow_approvals.create({data:{entity_type:'P08_F10_ASSESSMENT',entity_id:id,step_no:(prior?.step_no??0)+1,
        status:'approved',approver_id:actor,approved_at:new Date(),comment:JSON.stringify({snapshot_sha256:snapshot.hash,criteria:checked,details:checkedDetails})}});
    await tx.audit_logs.create({data:{user_id:actor,action:'P08_F10_ASSESSMENT_RECORD',entity_type:'expert_competency',entity_id:id,outcome:'SUCCESS',
        details_json:JSON.stringify({record_id:record.id,snapshot_sha256:snapshot.hash})}});
    return {assessment_id:record.id,approval_granted:false};
}
export async function f10ReviewStatus(tx:Prisma.TransactionClient,id:string){
    const snapshot=await f10Snapshot(tx,id);
    const proof=await tx.workflow_approvals.findFirst({where:{entity_type:'P08_F10_REVIEW',entity_id:id},orderBy:{step_no:'desc'}});
    const assessment=await f10AssessmentStatus(tx,id,snapshot);
    let binding:{snapshot_sha256?:string;assessment_id?:string;signed_id?:string;signed_sha256?:string;note?:string}={};try{binding=JSON.parse(proof?.comment??'{}')??{};}catch{}
    return {reviewed:snapshot.integrity&&snapshot.sourceValid&&assessment.valid&&assessment.signed_file?.integrity===true&&proof?.status==='approved'&&
        binding.snapshot_sha256===snapshot.hash&&binding.assessment_id===assessment.assessment_id&&binding.signed_id===assessment.signed_file.id&&binding.signed_sha256===assessment.signed_file.sha256,
        reviewer:proof?.approver_id??null,snapshot,assessment};
}
export async function assertF10Approval(tx:Prisma.TransactionClient,id:string,actor:string,system:string){
    if(!f10Enforced()||!f10Covered(system))return;
    if(!await isF10Approver(tx,actor))throw new ForbiddenException('Chưa được Phòng Chứng nhận ủy quyền phê duyệt F.10');
    const review=await f10ReviewStatus(tx,id);
    if(!review.reviewed)throw new ConflictException('Chưa thẩm xét F.10 hoặc bằng chứng đã thay đổi');
}
export async function recordF10Review(tx:Prisma.TransactionClient,expertId:string,id:string,actor:string,note:string){
    if(!await isF10Approver(tx,actor))throw new ForbiddenException('Chưa được Phòng Chứng nhận ủy quyền thẩm xét F.10');
    if(typeof note!=='string'||note.trim().length<20)throw new BadRequestException('Ghi rõ căn cứ và kết quả đối chiếu F.10');
    await tx.$queryRaw`SELECT id FROM dbo.expert_competencies WITH (UPDLOCK,HOLDLOCK) WHERE id = ${id}`;
    const state=await f10ReviewStatus(tx,id),{scope,evidence,hash}=state.snapshot;
    if(scope.expert_id!==expertId)throw new NotFoundException('Phạm vi năng lực không thuộc nhân sự này');
    if(scope.experts.user_id?.toLowerCase()===actor.toLowerCase())throw new ForbiddenException('Không được tự thẩm xét năng lực');
    if(!f10Covered(scope.management_system)||scope.approval_status!=='PENDING_APPROVAL'||scope.experts.status!=='active'||scope.experts.profile_status!=='APPROVED')
        throw new ConflictException('Chỉ thẩm xét F.10.02 cho phạm vi QMS/EMS/OH&SMS đang chờ phê duyệt và nhân sự hợp lệ');
    if(!state.snapshot.integrity||!state.snapshot.sourceValid)throw new ConflictException('Nguồn F.01 hoặc tệp bằng chứng F.10 không còn toàn vẹn');
    if(!evidence.length)throw new ConflictException('Cần bằng chứng năng lực còn hiệu lực, không chỉ tóm tắt');
    const a=state.assessment;
    if(!a.valid||a.criteria.some(c=>c.result==='NOT_SATISFIED'))throw new ConflictException('Cần đối chiếu đủ 7 nhóm tiêu chí, không còn tiêu chí không đạt');
    if(!a.signed_file?.integrity||!a.signed_file.uploaded_by)throw new ConflictException('Cần F.10.02 đã ký, toàn vẹn');
    if([a.recorded_by,a.signed_file.uploaded_by].some(x=>x?.toLowerCase()===actor.toLowerCase()))throw new ForbiddenException('Người thẩm xét phải khác người ghi nhận và người tải bản ký');
    if(state.reviewed)throw new ConflictException('Phiên bản bằng chứng này đã được thẩm xét');
    const prior=await tx.workflow_approvals.findFirst({where:{entity_type:'P08_F10_REVIEW',entity_id:id},orderBy:{step_no:'desc'}});
    const proof=await tx.workflow_approvals.create({data:{entity_type:'P08_F10_REVIEW',entity_id:id,step_no:(prior?.step_no??0)+1,
        approver_id:actor,status:'approved',approved_at:new Date(),comment:JSON.stringify({snapshot_sha256:hash,note:note.trim(),evidence_ids:evidence.map(e=>e.id),assessment_id:a.assessment_id,signed_id:a.signed_file.id,signed_sha256:a.signed_file.sha256})}});
    await tx.audit_logs.create({data:{user_id:actor,action:'P08_F10_REVIEW',entity_type:'expert_competency',entity_id:id,outcome:'SUCCESS',
        details_json:JSON.stringify({approval_id:proof.id,snapshot_sha256:hash})}});
    return {reviewed:true,approval_granted:false};
}
