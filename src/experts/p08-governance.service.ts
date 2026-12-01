import {BadRequestException,ConflictException,ForbiddenException,Injectable,NotFoundException} from '@nestjs/common';
import {PrismaService} from '../prisma/prisma.service';
import {resolveDocumentStoragePath} from '../common/storage-config';
import {verifyStoredFileIntegrity} from '../common/upload-security';
import {CreateF06DraftDto,RecordF07Dto} from './dto/p08-governance.dto';

export const F07_CRITERIA=[
 'Hiểu biết công việc được giao','Khối lượng công việc hoàn thành','Chất lượng công việc hoàn thành',
 'Xét đoán và xử lý công việc','Thái độ làm việc','Làm việc nhóm','Giao tiếp','Chịu đựng áp lực',
 'Tự tìm hiểu công việc','Đặc tính cá nhân (cẩn thận, chịu khó...)',
] as const;

@Injectable()
export class P08GovernanceService {
    constructor(private readonly prisma:PrismaService){}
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
        return records.map(({payload_json,...r})=>({...r,payload:JSON.parse(payload_json)}));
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
        return {form_code:'F.10-P.08',scope:{id:scope.id,standard_code:scope.standard_code,management_system:scope.management_system,competency_role:scope.competency_role,iaf_code:scope.iaf_code,nace_code:scope.nace_code},
            evidence,checks:[
                {label:'Hồ sơ và chứng chỉ đào tạo tương ứng',evidence_ids:group('TRAINING_CERTIFICATE').map(r=>r.id)},
                {label:'Audit log: xác minh từng cuộc, vai trò và ngày công; không đếm số tệp thay số cuộc',evidence_ids:group('AUDIT_LOG').map(r=>r.id)},
                {label:'F.09 chứng kiến và nhận xét đạt yêu cầu',evidence_ids:group('WITNESS_ASSESSMENT').map(r=>r.id)},
                {label:'Phỏng vấn/bài kiểm tra nếu cần, tối thiểu 8/10',evidence_ids:group('INTERVIEW_TEST').map(r=>r.id)},
                {label:'Kinh nghiệm và phạm vi chuyên môn',evidence_ids:group('WORK_EXPERIENCE').map(r=>r.id)},
            ],manual_review_required:true,approval_granted:false,
            requirements:['Chuyên gia mới: ít nhất 05 cuộc tập sự đạt, 01 cuộc chứng kiến đạt; kiểm tra điều kiện quan sát tại 4.2.1.',
                'Chuyên gia có kinh nghiệm: kiểm tra 05 ngày công cùng chuẩn hoặc 20 ngày công chuẩn tương tự; đối chiếu điều kiện miễn tập sự và chứng kiến.',
                'Trưởng đoàn: ít nhất 03 cuộc trưởng đoàn tập sự có nhận xét đạt.',
                'Mở rộng mã: kiểm tra bằng chứng đào tạo/thực tập/kinh nghiệm và 03 cuộc thực tập mã dự kiến.',
                'Đối chiếu F.01 hiện hành và ARC tương ứng; không tự mở rộng nhóm mã hoặc cấp mã chuyên gia.']};
    }
}
