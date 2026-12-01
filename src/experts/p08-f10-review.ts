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
export async function f10ReviewStatus(tx:Prisma.TransactionClient,id:string){
    const snapshot=await f10Snapshot(tx,id);
    const proof=await tx.workflow_approvals.findFirst({where:{entity_type:'P08_F10_REVIEW',entity_id:id},orderBy:{step_no:'desc'}});
    let binding:{snapshot_sha256?:string;note?:string}={};try{binding=JSON.parse(proof?.comment??'{}')??{};}catch{}
    return {reviewed:snapshot.integrity&&snapshot.sourceValid&&proof?.status==='approved'&&binding.snapshot_sha256===snapshot.hash,reviewer:proof?.approver_id??null,snapshot};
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
    if(state.reviewed)throw new ConflictException('Phiên bản bằng chứng này đã được thẩm xét');
    const prior=await tx.workflow_approvals.findFirst({where:{entity_type:'P08_F10_REVIEW',entity_id:id},orderBy:{step_no:'desc'}});
    const proof=await tx.workflow_approvals.create({data:{entity_type:'P08_F10_REVIEW',entity_id:id,step_no:(prior?.step_no??0)+1,
        approver_id:actor,status:'approved',approved_at:new Date(),comment:JSON.stringify({snapshot_sha256:hash,note:note.trim(),evidence_ids:evidence.map(e=>e.id)})}});
    await tx.audit_logs.create({data:{user_id:actor,action:'P08_F10_REVIEW',entity_type:'expert_competency',entity_id:id,outcome:'SUCCESS',
        details_json:JSON.stringify({approval_id:proof.id,snapshot_sha256:hash})}});
    return {reviewed:true,approval_granted:false};
}
