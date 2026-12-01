import {BadRequestException,ConflictException,ForbiddenException,Injectable,NotFoundException} from '@nestjs/common';
import {PrismaService} from '../prisma/prisma.service';
import {Prisma} from '@prisma/client';
import {createHash} from 'crypto';
import {getStorageConfig} from '../common/storage-config';
import {renderP09ControlledForm} from '../common/p09-controlled-form';
import {convertDocxToPdf} from '../common/document-conversion';
import {mkdtempSync,mkdirSync,readFileSync,rmSync} from 'fs';
import {join} from 'path';
import {resolveDocumentStoragePath} from '../common/storage-config';
import {verifyStoredFileIntegrity} from '../common/upload-security';
import {CreateF06DraftDto,RecordF07Dto,F07EffectivenessDto} from './dto/p08-governance.dto';
import {f10ReviewStatus,recordF10Review,isF10Approver,f10Enforced,saveF10Assessment,F10_GENERAL_LABELS,F10Criterion,F10Details} from './p08-f10-review';

export const F07_CRITERIA=[
 'Hiểu biết công việc được giao','Khối lượng công việc hoàn thành','Chất lượng công việc hoàn thành',
 'Xét đoán và xử lý công việc','Thái độ làm việc','Làm việc nhóm','Giao tiếp','Chịu đựng áp lực',
 'Tự tìm hiểu công việc','Đặc tính cá nhân (cẩn thận, chịu khó...)',
] as const;

@Injectable()
export class P08GovernanceService {
    constructor(private readonly prisma:PrismaService){}
    // Explicit deployment authorization; ADMIN itself never confers QMR authority.
    async canActAsQmr(actor:string) {
        const ids=(process.env.CMP_P08_QMR_USER_IDS??'').split(',').map(v=>v.trim().toLowerCase())
            .filter(v=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v));
        if(!actor||!ids.includes(actor.toLowerCase())) return false;
        const user=await this.prisma.users.findUnique({where:{id:actor},select:{status:true,user_roles:{select:{roles:{select:{role_name:true}}}}}});
        return user?.status?.toLowerCase()==='active'&&user.user_roles.some(r=>r.roles.role_name.trim().toUpperCase()==='ADMIN');
    }
    private async requireQmr(actor:string) {
        if(!await this.canActAsQmr(actor)) throw new ForbiddenException('Chưa được ủy quyền QMR cho nghiệp vụ P.08');
    }
    private digest(value:string) {return createHash('sha256').update(value).digest('hex');}
    private binding(comment:string|null|undefined):Record<string,unknown> {
        try {const parsed=JSON.parse(comment??'{}');return parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?parsed:{};}catch{return {};}
    }
    private date(value:string) {
        if(!/^\d{4}-\d{2}-\d{2}$/.test(value??'')) throw new BadRequestException('Ngày không hợp lệ');
        const d=new Date(value+'T00:00:00.000Z');
        if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==value) throw new BadRequestException('Ngày không hợp lệ');
        return d;
    }
    private async subject(id:string,actor?:string) {
        const expert=await this.prisma.experts.findUnique({where:{id},select:{id:true,user_id:true,profile_status:true,status:true,full_name:true}});
        if(!expert) throw new NotFoundException('Không tìm thấy chuyên gia');
        if(actor!==undefined&&(!actor.trim()||expert.user_id?.toLowerCase()===actor.toLowerCase())) throw new ForbiddenException('Không được tự ghi nhận phân công hoặc đánh giá của chính mình');
        return expert;
    }
    async f01Source(){
        const today=new Date(new Date().toISOString().slice(0,10));
        const source=await this.prisma.controlled_template_versions.findFirst({
            where:{series:{template_code:'F.01-P.08',status:'ACTIVE'},status:'EFFECTIVE',effective_date:{lte:today}},
            orderBy:{revision_no:'desc'},include:{source_file:true},
        });
        const file=source?.source_file;
        let ready=false;
        if(file?.sha256&&/^[a-f0-9]{64}$/i.test(file.sha256)&&file.original_name.toLowerCase().endsWith('.docx')){
            try{verifyStoredFileIntegrity(resolveDocumentStoragePath(file.stored_name),file.file_size,file.sha256);ready=true;}catch{}
        }
        return {form_code:'F.01-P.08',ready,template_id:source?.id??null,revision:source?.revision_label??null,
            sha256:file?.sha256??null,file_id:ready?file?.id??null:null,filename:ready?file?.original_name??null:null,
            note:'Cần dùng ma trận năng lực đã được QMR phê duyệt; trạng thái mẫu hiệu lực không tự xác nhận chức danh QMR của người duyệt.'};
    }
    async f01AttestationStatus() {
        const source=await this.f01Source();
        const approval=source.template_id?await this.prisma.workflow_approvals.findFirst({
            where:{entity_type:'P08_F01_QMR',entity_id:source.template_id},orderBy:{step_no:'desc'}}):null;
        const proof=this.binding(approval?.comment);
        return {...source,qmr_attested:Boolean(source.ready&&approval?.status==='approved'&&proof.sha256===source.sha256)};
    }
    async attestF01(note:string,actor:string) {
        await this.requireQmr(actor);
        const source=await this.f01Source();
        if(!source.ready||!source.template_id||!source.sha256) throw new ConflictException('F.01 chưa có nguồn hiệu lực toàn vẹn');
        const id=source.template_id,sha=source.sha256,reason=this.dtoText(note,20);
        return this.prisma.$transaction(async tx=>{
            await tx.$queryRaw`SELECT id FROM dbo.controlled_template_versions WITH (UPDLOCK,HOLDLOCK) WHERE id = ${id}`;
            const exact=await tx.controlled_template_versions.findUnique({where:{id},include:{source_file:true,series:true}});
            if(exact?.status!=='EFFECTIVE'||exact.series.status!=='ACTIVE'||exact.source_file?.sha256!==sha) throw new ConflictException('Nguồn F.01 đã thay đổi');
            const prior=await tx.workflow_approvals.findFirst({where:{entity_type:'P08_F01_QMR',entity_id:id},orderBy:{step_no:'desc'}});
            if(prior?.status==='approved'&&this.binding(prior.comment).sha256===sha) throw new ConflictException('Nguồn này đã được QMR xác nhận');
            const proof=await tx.workflow_approvals.create({data:{entity_type:'P08_F01_QMR',entity_id:id,step_no:(prior?.step_no??0)+1,
                status:'approved',approver_id:actor,approved_at:new Date(),comment:JSON.stringify({sha256:sha,note:reason})}});
            await tx.audit_logs.create({data:{user_id:actor,action:'P08_F01_QMR_ATTEST',entity_type:'controlled_template_version',entity_id:id,
                outcome:'SUCCESS',details_json:JSON.stringify({approval_id:proof.id,sha256:sha})}});
            return {qmr_attested:true,template_id:id};
        },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    }
    private dtoText(value:string,minimum=1) {
        if(typeof value!=='string'||value.trim().length<minimum) throw new BadRequestException('Thiếu nội dung bắt buộc');
        return value.trim();
    }
    async createF06(expertId:string,dto:CreateF06DraftDto,actor:string) {
        const expert=await this.subject(expertId,actor);
        if(expert.profile_status!=='APPROVED'||expert.status!=='active') throw new ConflictException('Hồ sơ nhân sự chưa được phê duyệt hoặc không hoạt động');
        const criteria=await this.f01Source();
        if(!criteria.ready||!criteria.template_id||!criteria.sha256) throw new ConflictException('Chưa có F.01 được kiểm soát, còn hiệu lực và toàn vẹn');
        const data={job_title:this.dtoText(dto.job_title),department:this.dtoText(dto.department),competence_basis:this.dtoText(dto.competence_basis,10),
            main_jobs:this.dtoText(dto.main_jobs),supporting_jobs:this.dtoText(dto.supporting_jobs),authority:this.dtoText(dto.authority),
            qmr_approval_pending:true,assignee_acknowledgment_pending:true};
        return this.prisma.$transaction(async tx=>{
            const record=await tx.p08_personnel_records.create({data:{expert_id:expertId,form_code:'F.06-P.08',status:'DRAFT',
                reference_date:this.date(dto.assignment_date),payload_json:JSON.stringify(data),criteria_template_id:criteria.template_id,
                criteria_sha256:criteria.sha256,created_by:actor}});
            await tx.audit_logs.create({data:{user_id:actor,action:'CREATE_P08_F06_DRAFT',entity_type:'expert_personnel',entity_id:expertId,
                outcome:'SUCCESS',details_json:JSON.stringify({record_id:record.id,criteria_template_id:criteria.template_id,criteria_sha256:criteria.sha256})}});
            return record;
        });
    }
    async recordF07(expertId:string,dto:RecordF07Dto,actor:string) {
        await this.subject(expertId,actor);
        const date=this.date(dto.assessment_date);
        if(date>new Date(new Date().toISOString().slice(0,10))) throw new BadRequestException('Không ghi nhận kết quả đánh giá trong tương lai');
        if(!Array.isArray(dto.ratings)||dto.ratings.length!==10||new Set(dto.ratings.map(r=>r.criterion)).size!==10||
            dto.ratings.some(r=>!Number.isInteger(r.criterion)||r.criterion<1||r.criterion>10||!Number.isInteger(r.score)||r.score<1||r.score>5)) {
            throw new BadRequestException('Phải đánh giá đủ 10 tiêu chí, mỗi tiêu chí từ 1 đến 5 điểm');
        }
        const ratings=dto.ratings.map(r=>({...r,criterion_label:F07_CRITERIA[r.criterion-1],
            required_action:r.score<=2?this.dtoText(r.required_action):r.required_action?.trim()??''})).sort((a,b)=>a.criterion-b.criterion);
        const next=new Date(date);next.setUTCFullYear(next.getUTCFullYear()+1);
        // Clamp Feb 29 to Feb 28 in the following non-leap year.
        if(next.getUTCMonth()!==date.getUTCMonth()) next.setUTCDate(0);
        const data={job_title:this.dtoText(dto.job_title),department:this.dtoText(dto.department),
            conclusion:this.dtoText(dto.conclusion),ratings,management_action_required:ratings.some(r=>r.score<=2),qmr_follow_up_pending:ratings.some(r=>r.score<=2)};
        return this.prisma.$transaction(async tx=>{
            const record=await tx.p08_personnel_records.create({data:{expert_id:expertId,form_code:'F.07-P.08',status:'RECORDED',
                reference_date:date,next_review_date:next,payload_json:JSON.stringify(data),created_by:actor}});
            await tx.audit_logs.create({data:{user_id:actor,action:'RECORD_P08_F07_ASSESSMENT',entity_type:'expert_personnel',entity_id:expertId,
                outcome:'SUCCESS',details_json:JSON.stringify({record_id:record.id,management_action_required:data.management_action_required})}});
            return record;
        });
    }
    async list(expertId:string) {
        await this.subject(expertId);
        const records=await this.prisma.p08_personnel_records.findMany({where:{expert_id:expertId},
            orderBy:[{reference_date:'desc'},{created_at:'desc'}],take:100});
        return this.decorate(records);
    }
    async recordDecision(expertId:string,recordId:string,action:'F06_APPROVE'|'F07_FOLLOW_UP',note:string,actor:string) {
        await this.requireQmr(actor);
        const subject=await this.subject(expertId,actor);
        const reason=this.dtoText(note,20);
        const source=action==='F06_APPROVE'?await this.f01AttestationStatus():null;
        return this.prisma.$transaction(async tx=>{
            await tx.$queryRaw`SELECT id FROM dbo.p08_personnel_records WITH (UPDLOCK,HOLDLOCK) WHERE id = ${recordId}`;
            const record=await tx.p08_personnel_records.findFirst({where:{id:recordId,expert_id:expertId}});
            if(!record) throw new NotFoundException('Không tìm thấy hồ sơ P.08');
            const payload=this.binding(record.payload_json);
            if(action==='F06_APPROVE') {
                if(record.form_code!=='F.06-P.08'||record.status!=='DRAFT'||subject.status!=='active'||subject.profile_status!=='APPROVED') throw new ConflictException('F.06 không đủ điều kiện');
                if(record.created_by.toLowerCase()===actor.toLowerCase()) throw new ForbiddenException('Người lập không tự duyệt F.06');
                if(!source?.qmr_attested||record.criteria_template_id!==source.template_id||record.criteria_sha256!==source.sha256) throw new ConflictException('F.01 đã thay đổi hoặc chưa có xác nhận QMR');
            }else if(record.form_code!=='F.07-P.08'||!payload.management_action_required) throw new ConflictException('Không có biện pháp F.07 cần xác nhận');
            const type=action==='F06_APPROVE'?'P08_F06_QMR':'P08_F07_FOLLOW_UP';
            const prior=await tx.workflow_approvals.findFirst({where:{entity_type:type,entity_id:recordId},orderBy:{step_no:'desc'}});
            if(prior?.status==='approved') throw new ConflictException('Đã ghi nhận quyết định trên hồ sơ này');
            const proof=await tx.workflow_approvals.create({data:{entity_type:type,entity_id:recordId,step_no:(prior?.step_no??0)+1,
                approver_id:actor,status:'approved',approved_at:new Date(),comment:JSON.stringify({payload_sha256:this.digest(record.payload_json),note:reason})}});
            await tx.audit_logs.create({data:{user_id:actor,action:'P08_'+action,entity_type:'expert_personnel',entity_id:expertId,
                outcome:'SUCCESS',details_json:JSON.stringify({record_id:recordId,approval_id:proof.id})}});
            return {record_id:recordId,decision_recorded:true};
        },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    }
    async verifyF07Effectiveness(expertId:string,recordId:string,dto:F07EffectivenessDto,actor:string) {
        await this.requireQmr(actor);
        await this.subject(expertId,actor);
        const date=this.date(dto.verification_date);
        if(date>this.date(new Date().toISOString().slice(0,10)))throw new BadRequestException('Ngày xác minh không được ở tương lai');
        return this.prisma.$transaction(async tx=>{
            await tx.$queryRaw`SELECT id FROM dbo.p08_personnel_records WITH (UPDLOCK,HOLDLOCK) WHERE id = ${recordId}`;
            const record=await tx.p08_personnel_records.findFirst({where:{id:recordId,expert_id:expertId,form_code:'F.07-P.08'}});
            if(!record)throw new NotFoundException('Không tìm thấy F.07');
            if(record.created_by.toLowerCase()===actor.toLowerCase())throw new ForbiddenException('Người ghi nhận F.07 không tự xác minh hiệu lực');
            const payload=this.binding(record.payload_json),hash=this.digest(record.payload_json);
            const ratings=payload.ratings as {criterion:number;score:number;required_action:string}[]|undefined;
            if(!Array.isArray(ratings)||!payload.management_action_required||date<record.reference_date)throw new ConflictException('F.07 không có biện pháp cần xác minh hoặc ngày không hợp lệ');
            const low=ratings.filter(r=>r.score<=2).map(r=>r.criterion).sort((a,b)=>a-b);
            const follow=await tx.workflow_approvals.findFirst({where:{entity_type:'P08_F07_FOLLOW_UP',entity_id:recordId},orderBy:{step_no:'desc'}});
            if(follow?.status!=='approved'||this.binding(follow.comment).payload_sha256!==hash||!follow.approved_at||
                date<this.date(follow.approved_at.toISOString().slice(0,10)))throw new ConflictException('Cần chỉ đạo QMR hợp lệ trước khi xác minh hiệu lực');
            const results=dto.results;
            if(!Array.isArray(results)||!low.length||results.length!==low.length||
                JSON.stringify(results.map(r=>r.criterion).sort((a,b)=>a-b))!==JSON.stringify(low)||
                results.some(r=>!['EFFECTIVE','INEFFECTIVE'].includes(r.result)))throw new BadRequestException('Xác minh đúng và đủ từng tiêu chí điểm 1–2');
            const checked=results.map(r=>({criterion:r.criterion,result:r.result,evidence_reference:this.dtoText(r.evidence_reference,5),verification_note:this.dtoText(r.verification_note,20)}));
            const prior=await tx.workflow_approvals.findFirst({where:{entity_type:'P08_F07_EFFECTIVENESS',entity_id:recordId},orderBy:{step_no:'desc'}});
            const previous=this.binding(prior?.comment);
            if(prior?.status==='approved'&&previous.payload_sha256===hash&&previous.closed===true)throw new ConflictException('Biện pháp đã được xác minh có hiệu lực');
            if(typeof previous.verification_date==='string'&&dto.verification_date<previous.verification_date)throw new BadRequestException('Không ghi nhận lần xác minh trước lần gần nhất');
            const closed=checked.every(r=>r.result==='EFFECTIVE');
            const proof=await tx.workflow_approvals.create({data:{entity_type:'P08_F07_EFFECTIVENESS',entity_id:recordId,step_no:(prior?.step_no??0)+1,
                approver_id:actor,status:'approved',approved_at:new Date(),comment:JSON.stringify({payload_sha256:hash,follow_up_id:follow.id,
                    verification_date:dto.verification_date,results:checked,closed})}});
            await tx.audit_logs.create({data:{user_id:actor,action:'P08_F07_VERIFY_EFFECTIVENESS',entity_type:'expert_personnel',entity_id:expertId,
                outcome:'SUCCESS',details_json:JSON.stringify({record_id:recordId,approval_id:proof.id,closed})}});
            return {record_id:recordId,effectiveness_closed:closed,verification_id:proof.id};
        },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    }
    async acknowledgeOwnF06(recordId:string,note:string,actor:string) {
        if(!actor) throw new ForbiddenException('Thiếu tài khoản');
        const reason=this.dtoText(note,20);
        return this.prisma.$transaction(async tx=>{
            await tx.$queryRaw`SELECT id FROM dbo.p08_personnel_records WITH (UPDLOCK,HOLDLOCK) WHERE id = ${recordId}`;
            const record=await tx.p08_personnel_records.findFirst({where:{id:recordId,form_code:'F.06-P.08',expert:{user_id:actor,status:'active',profile_status:'APPROVED'}}});
            if(!record) throw new ForbiddenException('Không có quyền xác nhận hồ sơ này');
            const approved=await tx.workflow_approvals.findFirst({where:{entity_type:'P08_F06_QMR',entity_id:recordId},orderBy:{step_no:'desc'}});
            const hash=this.digest(record.payload_json);
            if(approved?.status!=='approved'||this.binding(approved.comment).payload_sha256!==hash) throw new ConflictException('F.06 chưa có phê duyệt QMR hợp lệ');
            const prior=await tx.workflow_approvals.findFirst({where:{entity_type:'P08_F06_ACK',entity_id:recordId},orderBy:{step_no:'desc'}});
            if(prior?.status==='approved') throw new ConflictException('Đã xác nhận F.06');
            const proof=await tx.workflow_approvals.create({data:{entity_type:'P08_F06_ACK',entity_id:recordId,step_no:(prior?.step_no??0)+1,
                status:'approved',approver_id:actor,approved_at:new Date(),comment:JSON.stringify({payload_sha256:hash,note:reason})}});
            await tx.audit_logs.create({data:{user_id:actor,action:'P08_F06_ACK',entity_type:'expert_personnel',entity_id:record.expert_id,
                outcome:'SUCCESS',details_json:JSON.stringify({record_id:recordId,approval_id:proof.id})}});
            return {record_id:recordId,acknowledged:true};
        },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    }
    async ownF06(actor:string) {
        if(!actor) throw new ForbiddenException('Thiếu tài khoản');
        const records=await this.prisma.p08_personnel_records.findMany({where:{form_code:'F.06-P.08',expert:{user_id:actor,status:'active',profile_status:'APPROVED'}},
            orderBy:{created_at:'desc'},take:100});
        const decorated=await this.decorate(records);
        return decorated.filter(r=>r.qmr_approved);
    }
    private async decorate<T extends {id:string;form_code:string;payload_json:string}>(records:T[]) {
        const proofs=records.length?await this.prisma.workflow_approvals.findMany({where:{entity_id:{in:records.map(r=>r.id)},
            entity_type:{in:['P08_F06_QMR','P08_F06_ACK','P08_F07_FOLLOW_UP','P08_F07_EFFECTIVENESS']}},orderBy:{step_no:'desc'}}):[];
        return records.map(({payload_json,...record})=>{
            const has=(type:string)=>{const p=proofs.find(x=>x.entity_id===record.id&&x.entity_type===type);
                return p?.status==='approved'&&this.binding(p.comment).payload_sha256===this.digest(payload_json);};
            const effectiveness=proofs.find(x=>x.entity_id===record.id&&x.entity_type==='P08_F07_EFFECTIVENESS');
            const verified=has('P08_F07_EFFECTIVENESS')?this.binding(effectiveness?.comment):null;
            return {...record,payload:JSON.parse(payload_json),qmr_approved:has('P08_F06_QMR'),acknowledged:has('P08_F06_ACK'),follow_up_confirmed:has('P08_F07_FOLLOW_UP'),
                effectiveness_closed:verified?.closed===true,effectiveness_verification:verified};
        });
    }
    async exportRecord(expertId:string,recordId:string,format:string,actor:string) {
        if(!actor||!['docx','pdf'].includes(format)) throw new BadRequestException('Thiếu tài khoản hoặc định dạng xuất không hợp lệ');
        const expert=await this.subject(expertId);
        const record=await this.prisma.p08_personnel_records.findFirst({where:{id:recordId,expert_id:expertId}});
        if(!record||!['F.06-P.08','F.07-P.08'].includes(record.form_code)) throw new NotFoundException('Không tìm thấy biểu mẫu P.08');
        const p=this.binding(record.payload_json);
        const fields:Record<string,unknown>={...p,full_name:expert.full_name,draft_label:'BẢN TRÍCH XUẤT CHƯA KÝ / UNSIGNED COPY'};
        const date=record.reference_date.toISOString().slice(0,10);
        if(record.form_code==='F.06-P.08') fields.assignment_date=date;
        else {
            fields.assessment_date=date;
            const ratings=p.ratings as {criterion:number;score:number;required_action:string}[]|undefined;
            if(!Array.isArray(ratings)||ratings.length!==10||new Set(ratings.map(r=>r.criterion)).size!==10||
                ratings.some(r=>!Number.isInteger(r.criterion)||r.criterion<1||r.criterion>10||!Number.isInteger(r.score)||r.score<1||r.score>5)) throw new ConflictException('Bản ghi điểm F.07 không hợp lệ');
            fields.required_actions=ratings.filter(r=>r.required_action).map(r=>r.criterion+'. '+r.required_action).join('\n');
            for(const r of ratings) for(let score=1;score<=5;score++) fields['f07_'+r.criterion+'_'+score]=score===r.score?'X':'';
        }
        const root=getStorageConfig().tempDirectory;
        mkdirSync(root,{recursive:true});const dir=mkdtempSync(join(root,'p08-record-'));
        try {
            const docx=join(dir,'draft.docx'),pdf=join(dir,'draft.pdf');
            const code=record.form_code as 'F.06-P.08'|'F.07-P.08';
            const source=await renderP09ControlledForm(this.prisma,code,docx,fields,[]);
            if(format==='pdf') await convertDocxToPdf(docx,pdf);
            const bytes=readFileSync(format==='pdf'?pdf:docx);
            await this.prisma.audit_logs.create({data:{user_id:actor,action:'EXPORT_P08_PERSONNEL_RECORD',entity_type:'expert_personnel',entity_id:expertId,
                outcome:'SUCCESS',details_json:JSON.stringify({record_id:recordId,form_code:code,unsigned:true,format,source_template_id:source.template_id,
                    source_sha256:source.sha256,output_sha256:createHash('sha256').update(bytes).digest('hex')})}});
            return {bytes,code};
        }finally{rmSync(dir,{recursive:true,force:true});}
    }
    async f10Authority(actor:string){return {certification_approver:await isF10Approver(this.prisma,actor),enforced:f10Enforced()};}
    async saveF10(expertId:string,scopeId:string,criteria:F10Criterion[],details:F10Details,actor:string){
        return this.prisma.$transaction(tx=>saveF10Assessment(tx,expertId,scopeId,actor,criteria,details),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    }
    async reviewF10(expertId:string,scopeId:string,note:string,actor:string){
        const source=await this.f01AttestationStatus();
        if(!source.qmr_attested)throw new ConflictException('Cần xác nhận QMR đối với F.01 trước khi thẩm xét');
        return this.prisma.$transaction(tx=>recordF10Review(tx,expertId,scopeId,actor,note),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    }
    async f10Evidence(expertId:string,scopeId:string) {
        await this.subject(expertId);
        const scope=await this.prisma.expert_competencies.findFirst({where:{id:scopeId,expert_id:expertId},
            select:{id:true,standard_code:true,competency_role:true,iaf_code:true,nace_code:true,management_system:true,
                evidence_records:{where:{status:'ACTIVE'},select:{id:true,evidence_type:true,title:true,reference_no:true,valid_until:true,mandays:true,score:true,result:true}}}});
        if(!scope) throw new NotFoundException('Phạm vi năng lực không thuộc nhân sự này');
        const today=new Date(new Date().toISOString().slice(0,10));
        const evidence=scope.evidence_records.filter(r=>!r.valid_until||r.valid_until>=today);
        const group=(type:string)=>evidence.filter(r=>r.evidence_type===type);
        const review=await f10ReviewStatus(this.prisma,scopeId);
        return {form_code:'F.10-P.08',scope:{id:scope.id,standard_code:scope.standard_code,management_system:scope.management_system,competency_role:scope.competency_role,iaf_code:scope.iaf_code,nace_code:scope.nace_code},
            evidence,checks:[
                {label:'Hồ sơ và chứng chỉ đào tạo tương ứng',evidence_ids:group('TRAINING_CERTIFICATE').map(r=>r.id)},
                {label:'Audit log: xác minh từng cuộc, vai trò và ngày công; không đếm số tệp thay số cuộc',evidence_ids:group('AUDIT_LOG').map(r=>r.id)},
                {label:'F.09 chứng kiến và nhận xét đạt yêu cầu',evidence_ids:group('WITNESS_ASSESSMENT').map(r=>r.id)},
                {label:'Phỏng vấn/bài kiểm tra nếu cần, tối thiểu 8/10',evidence_ids:group('INTERVIEW_TEST').map(r=>r.id)},
                {label:'Kinh nghiệm và phạm vi chuyên môn',evidence_ids:group('WORK_EXPERIENCE').map(r=>r.id)},
            ],manual_review_required:!review.reviewed,reviewed:review.reviewed,approval_granted:false,enforced:f10Enforced(),
            assessment:review.assessment,criterion_labels:F10_GENERAL_LABELS,
            requirements:['Chuyên gia mới: ít nhất 05 cuộc tập sự đạt, 01 cuộc chứng kiến đạt; kiểm tra điều kiện quan sát tại 4.2.1.',
                'Chuyên gia có kinh nghiệm: kiểm tra 05 ngày công cùng chuẩn hoặc 20 ngày công chuẩn tương tự; đối chiếu điều kiện miễn tập sự và chứng kiến.',
                'Trưởng đoàn: ít nhất 03 cuộc trưởng đoàn tập sự có nhận xét đạt.',
                'Mở rộng mã: kiểm tra bằng chứng đào tạo/thực tập/kinh nghiệm và 03 cuộc thực tập mã dự kiến.',
                'Đối chiếu F.01 hiện hành và ARC tương ứng; không tự mở rộng nhóm mã hoặc cấp mã chuyên gia.']};
    }
}
