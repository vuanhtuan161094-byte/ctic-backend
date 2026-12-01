import {BadRequestException,ConflictException,Injectable,NotFoundException} from '@nestjs/common';
import {PrismaService} from '../prisma/prisma.service';
import {getStorageConfig} from '../common/storage-config';
import {renderP09ControlledForm} from '../common/p09-controlled-form';
import {convertDocxToPdf} from '../common/document-conversion';
import {createHash} from 'crypto';
import {mkdtempSync,mkdirSync,readFileSync,rmSync} from 'fs';
import {join} from 'path';
import {P08GhgService} from './p08-ghg.service';
import {f10Snapshot,f10AssessmentStatus} from './p08-f10-review';
type Code='F.03-P.08'|'F.05-P.08'|'F.12-P.08'|'F.08-P.08'|'F.09-P.08'|'F.08.02-P.08'|'F.10.02-P.08'|'F.10.03-P.08';
const day=(d:Date|null|undefined)=>d?.toISOString().slice(0,10)??'';
const methods:Record<string,string>={WITNESS:'Đánh giá chứng kiến',AUDIT_REPORT_REVIEW:'Xem xét báo cáo đánh giá',
    CUSTOMER_FEEDBACK:'Phản hồi khách hàng',MARKET_FEEDBACK:'Phản hồi thị trường',INTERVIEW:'Phỏng vấn',THEORY_TEST:'Kiểm tra lý thuyết',SITUATION_TEST:'Xử lý tình huống'};
const results:Record<string,string>={SATISFACTORY:'Đạt',IMPROVEMENT_REQUIRED:'Cần cải tiến',UNSATISFACTORY:'Không đạt'};
const evalMethods:Record<string,string>={PRESENTATION:'Trình bày lại nội dung',INTERVIEW:'Phỏng vấn',TEST:'Làm bài kiểm tra',OBSERVATION:'Quan sát thực hiện đánh giá',OTHER:'Khác'};
@Injectable()
export class P08PlanFormsService {
    constructor(private readonly prisma:PrismaService,private readonly ghg:P08GhgService=new P08GhgService(prisma)){}
    private date(value:string){
        if(!/^\d{4}-\d{2}-\d{2}$/.test(value??''))throw new BadRequestException('Ngày không hợp lệ');
        const date=new Date(value+'T00:00:00.000Z');
        if(!Number.isFinite(date.getTime())||day(date)!==value)throw new BadRequestException('Ngày không hợp lệ');
        return date;
    }
    async plan(code:'F.03-P.08'|'F.12-P.08',from:string,to:string,expertId?:string){
        const start=this.date(from),end=this.date(to);
        if(end<start||end.getTime()-start.getTime()>366*86400000)throw new BadRequestException('Kỳ kế hoạch phải từ 1 ngày đến tối đa 366 ngày');
        const expert=expertId?await this.prisma.experts.findUnique({where:{id:expertId},select:{id:true}}):null;
        if(expertId&&!expert)throw new NotFoundException('Không tìm thấy nhân sự');
        const filter=expertId?{expert_id:expertId}:{};
        const rows=code==='F.03-P.08'?
            (await this.prisma.expert_training_records.findMany({where:{...filter,start_date:{gte:start,lte:end},status:'PLANNED'},take:501,
                orderBy:[{start_date:'asc'},{id:'asc'}],include:{expert:{select:{full_name:true,job_title:true}}}}))
                .map((r,i)=>({row_no:i+1,topic:r.title,training_time:[day(r.start_date),day(r.end_date)].filter(Boolean).join(' – '),
                    provider:r.provider??'',full_name:r.expert.full_name,job_title:r.expert.job_title??''})):
            (await this.prisma.expert_monitoring_records.findMany({where:{...filter,planned_date:{gte:start,lte:end},status:'PLANNED'},take:501,
                orderBy:[{planned_date:'asc'},{id:'asc'}],include:{expert:{select:{full_name:true}}}}))
                .map((r,i)=>({row_no:i+1,monitoring_content:r.monitoring_content,monitoring_time:[day(r.planned_date),day(r.due_date)].filter(Boolean).join(' – '),
                    monitoring_method:methods[r.monitoring_method]??r.monitoring_method,full_name:r.expert.full_name}));
        if(rows.length>500)throw new BadRequestException('Kỳ kế hoạch có quá 500 dòng; hãy chọn khoảng thời gian ngắn hơn');
        return {form_code:code,from,to,unsigned:true,rows,fields:{prepared_date:day(new Date()),draft_label:'DỰ THẢO CHƯA KÝ / UNSIGNED DRAFT — '+from+' – '+to}};
    }
    async evaluation(expertId:string,trainingId:string){
        const r=await this.prisma.expert_training_records.findFirst({where:{id:trainingId,expert_id:expertId},
            include:{expert:{select:{full_name:true}},evaluator:{select:{full_name:true,username:true}}}});
        if(!r)throw new NotFoundException('Không tìm thấy hồ sơ đào tạo của nhân sự');
        if(r.status!=='COMPLETED'||!r.evaluated_at||!r.evaluated_by||!r.effectiveness_result||!r.effectiveness_method)
            throw new ConflictException('F.05 chỉ xuất từ kết quả đánh giá hiệu quả đã ghi nhận');
        return {form_code:'F.05-P.08' as const,unsigned:true,rows:[],fields:{draft_label:'BẢN TRÍCH XUẤT CHƯA KÝ / UNSIGNED COPY',
            full_name:r.expert.full_name,evaluator_name:r.evaluator?.full_name??r.evaluator?.username??'',assessment_date:day(r.evaluated_at),
            evaluation_place:'',evaluation_method:evalMethods[r.effectiveness_method]??r.effectiveness_method,evaluation_content:r.title,
            evaluation_comment:r.effectiveness_comment??'',conclusion:results[r.effectiveness_result]??r.effectiveness_result}};
    }
    async profileUpdate(expertId:string){
        const expert=await this.prisma.experts.findUnique({where:{id:expertId},include:{
            training_records:{where:{status:'COMPLETED'},orderBy:[{start_date:'desc'},{id:'asc'}],take:501},
            work_experiences:{orderBy:[{start_date:'desc'},{id:'asc'}],take:501},
            competencies:{where:{approval_status:'APPROVED',approved_at:{not:null}},orderBy:[{approved_at:'desc'},{id:'asc'}],take:501},
            audit_team_members:{
                where:{actual_start_date:{not:null},actual_mandays:{not:null}},
                orderBy:[{actual_start_date:'desc'},{id:'asc'}],take:501,
                include:{
                    audit_team_appointments:{
                        include:{
                            audit_plans:{
                                include:{
                                    certification_projects:{
                                        include:{certification_applications:{include:{customers:true}}}
                                    }
                                }
                            }
                        }
                    }
                }
            },

        }});
        if(!expert)throw new NotFoundException('Không tìm thấy nhân sự');
        if(expert.competencies.some(c=>c.management_system==='GHG'))throw new ConflictException('Nhân sự có năng lực GHG; cần mẫu F.08.02 riêng, không dùng F.08 thường thay thế');
        const rows={
            f08_education:expert.education_level?[{school:'',study_field:'',study_period:'',degree:expert.education_level}]:[],
            f08_training:expert.training_records.map(r=>({training_time:[day(r.start_date),day(r.end_date)].filter(Boolean).join(' – '),topic:r.title,provider:r.provider??'',certificate_no:r.certificate_number??''})),
            f08_work:expert.work_experiences.map(r=>({work_period:[day(r.start_date),day(r.end_date)].filter(Boolean).join(' – '),organization:r.organization,position:r.position})),
            f08_approvals:expert.competencies.map(r=>({approved_date:day(r.approved_at),criteria:r.standard_code,nace_code:r.nace_code??''})),
            f08_audits:expert.audit_team_members.map(r=>{
                const plan=r.audit_team_appointments.audit_plans;
                return {audit_time:[day(r.actual_start_date),day(r.actual_end_date)].filter(Boolean).join(' – '),mandays:r.actual_mandays?.toString()??'',
                    auditee:plan.certification_projects.certification_applications.customers.company_name,
                    audit_criteria:plan.audit_criteria??'',team_role:r.team_role};
            }),
        };
        return {form_code:'F.08-P.08' as const,unsigned:true,rows,fields:{draft_label:'BẢN TRÍCH XUẤT CHƯA KÝ — cần bổ sung dữ liệu chưa lưu / UNSIGNED COPY',
            full_name:expert.full_name,birth_date:day(expert.date_of_birth),identity_no:'',job_title:expert.job_title??'',department:'',
            phone:expert.phone??'',email:expert.email??'',education_summary:expert.education_summary??'',expert_code:expert.employee_code??''}};
    }
    async ghgProfile(expertId:string){
        const expert=await this.prisma.experts.findUnique({where:{id:expertId},include:{
            training_records:{where:{status:'COMPLETED',management_system:'GHG'},orderBy:{start_date:'desc'},take:501},
            work_experiences:{orderBy:{start_date:'desc'},take:501},
        }});
        if(!expert)throw new NotFoundException('Không tìm thấy nhân sự');
        const cases=(await this.ghg.list(expertId)).filter(r=>r.effective);
        const projects=new Map<string,typeof cases[number]['payload']['projects'][number]>();
        for(const record of cases)for(const project of record.payload.projects??[]){
            const key=project.kind+':'+project.reference.toLowerCase();
            if(!projects.has(key))projects.set(key,project);
        }
        return {form_code:'F.08.02-P.08' as const,unsigned:true,
            fields:{draft_label:'BẢN TRÍCH XUẤT GHG CHƯA KÝ — '+cases.length+' phạm vi/vai trò có hiệu lực',
                full_name:expert.full_name,birth_date:day(expert.date_of_birth),identity_no:'',job_title:expert.job_title??'',department:'',
                phone:expert.phone??'',email:expert.email??'',expert_code:''},
            rows:{
                f08_education:expert.education_level?[{school:'',study_field:'',study_period:'',degree:expert.education_level}]:[],
                f08_training:expert.training_records.map(r=>({training_time:[day(r.start_date),day(r.end_date)].filter(Boolean).join(' – '),topic:r.title,provider:r.provider??'',certificate_no:r.certificate_number??''})),
                f08_work:expert.work_experiences.map(r=>({work_period:[day(r.start_date),day(r.end_date)].filter(Boolean).join(' – '),organization:r.organization,position:r.position})),
                f08_approvals:cases.map(r=>({approved_date:day(r.approval_date),criteria:r.standard_code+' / '+r.qualification_role,sector:r.sector})),
                f08_audits:[...projects.values()].filter(p=>p.kind==='VERIFICATION').map(p=>({audit_time:p.performed_date,mandays:p.mandays??'',auditee:p.organization,audit_criteria:p.criteria,team_role:p.team_role})),
            }};
    }
    async ghgCaseDraft(expertId:string,caseId:string){
        const expert=await this.prisma.experts.findUnique({where:{id:expertId}});
        if(!expert)throw new NotFoundException('Không tìm thấy nhân sự');
        const r=await this.ghg.caseForForm(expertId,caseId);
        const findings=r.payload.criteria??[],projects=r.payload.projects??[];
        const criterionLabels:Record<string,string>={degree:'Trình độ đại học',work_experience_2y:'Kinh nghiệm 2 năm',inventory_training:'Đào tạo kiểm kê ISO 14064-1',verification_training:'Đào tạo thẩm tra ISO 14064-3',standards_knowledge:'Kiến thức tiêu chuẩn',legal_knowledge:'Kiến thức pháp lý',project_experience:'Kinh nghiệm dự án',sector_ssr_quantification:'SSR và phương pháp định lượng theo lĩnh vực',strategic_risk:'Phân tích chiến lược và rủi ro',evidence_plan:'Kế hoạch thu thập bằng chứng',team_management:'Quản lý đoàn',prior_team_leader:'Phê duyệt trưởng đoàn'};
        const findingText=(c:typeof findings[number])=>(criterionLabels[c.key]??c.key)+': '+c.finding+' ['+c.reference+']';
        return {form_code:'F.10.03-P.08' as const,unsigned:true,fields:{
            full_name:expert.full_name,birth_date:day(expert.date_of_birth),identity_no:'',job_title:expert.job_title??'',department:'',
            phone:expert.phone??'',email:expert.email??'',expert_code:'',approval_times:'',
            draft_label:'BẢN CHƯA KÝ — HỒ SƠ '+r.id,
            evidence_index:['Phạm vi đề nghị: '+r.standard_code+' / '+r.sector+' / '+r.qualification_role,'Mã hồ sơ: '+r.id,
                'Nội dung đối chiếu do người lập ghi nhận, cần người có thẩm quyền kiểm tra.',...findings.map(findingText)].join('\n'),
            general_1:findings.filter(c=>c.key!=='sector_ssr_quantification').map(findingText).join('\n'),
            approval_result:r.effective?'Đã ghi nhận quyết định có hiệu lực ngày '+day(r.approval_date)+' — bản trích xuất chưa ký':'Chưa có quyết định có hiệu lực; không sử dụng thay bản ký'},
            rows:{f10_technical:findings.filter(c=>c.key==='sector_ssr_quantification').map((c,i)=>({row_no:i+1,actual_competence:findingText(c),approval_scope:r.sector+' (đề nghị)'})),
                f10_practice:projects.filter(p=>p.kind==='VERIFICATION').map(p=>({audit_time:p.performed_date,mandays:p.mandays??'',auditee:p.organization,audit_criteria:p.criteria,sector:p.sector,team_role:p.team_role})),
                f10_other:projects.filter(p=>p.kind==='INVENTORY').map(p=>({assessment_date:p.performed_date,assessment_content:'Kiểm kê: '+p.organization+' / '+p.reference+' / '+p.criteria,assessment_result:'Kinh nghiệm ghi nhận trong hồ sơ; cần đối chiếu bằng chứng'}))}};
    }
    async approvalDraft(expertId:string,scopeId:string|undefined,variant:'qms'|'ghg'){
        const expert=await this.prisma.experts.findUnique({where:{id:expertId}});
        if(!expert)throw new NotFoundException('Không tìm thấy nhân sự');
        const identity={full_name:expert.full_name,birth_date:day(expert.date_of_birth),identity_no:'',
            job_title:expert.job_title??'',department:'',phone:expert.phone??'',email:expert.email??'',approval_times:''};
        if(variant==='ghg'){
            if(scopeId)throw new BadRequestException('Không dùng phạm vi IAF/NACE cho F.10.03');
            return {form_code:'F.10.03-P.08' as const,unsigned:true,fields:{...identity,expert_code:'',
                draft_label:'DỰ THẢO GHG CHƯA KÝ — CHƯA CÓ QUYẾT ĐỊNH PHÊ DUYỆT',
                evidence_index:'Chưa có hồ sơ năng lực GHG theo lĩnh vực trong CMP. Cần đối chiếu và bổ sung bằng chứng thẩm tra thực tế.',
                general_1:'',approval_result:''},rows:{f10_technical:[],f10_practice:[],f10_other:[]}};
        }
        if(!scopeId)throw new BadRequestException('Chọn phạm vi năng lực cần lập F.10.02');
        const scope=await this.prisma.expert_competencies.findFirst({where:{id:scopeId,expert_id:expertId},include:{
            evidence_records:{where:{status:'ACTIVE',OR:[{valid_until:null},{valid_until:{gte:new Date(new Date().toISOString().slice(0,10))}}]},orderBy:{id:'asc'},take:501}
        }});
        if(!scope||!['QMS','EMS','OHSMS'].includes(scope.management_system))throw new ConflictException('Chỉ dùng F.10.02 cho phạm vi QMS/EMS/OH&SMS của nhân sự được chọn');
        if(scope.evidence_records.length>500)throw new ConflictException('Quá nhiều bằng chứng; cần phân tách hồ sơ');
        const evidence=scope.evidence_records;
        // References are an index for human review, never inferred criterion satisfaction.
        const index=evidence.map((r,i)=>(i+1)+'. '+r.evidence_type+' — '+r.title+(r.reference_no?' ['+r.reference_no+']':'')).join('\n');
        const fields:Record<string,unknown>={...identity,expert_code:expert.employee_code??'',draft_label:'DỰ THẢO CHƯA KÝ — KHÔNG THAY QUYẾT ĐỊNH PHÊ DUYỆT',
            evidence_index:['Phạm vi xem xét: '+scope.standard_code+' / '+scope.competency_role+' / IAF '+scope.iaf_code+(scope.nace_code?' / NACE '+scope.nace_code:''),
                'Bằng chứng tham chiếu (chưa phân loại theo tiêu chí):',index||'Chưa có bằng chứng còn hiệu lực'].join('\n')};
        const assessment=await f10AssessmentStatus(this.prisma,scope.id,await f10Snapshot(this.prisma,scope.id));
        for(let i=1;i<=7;i++)fields['general_'+i]='';
        if(assessment.valid){
            fields.evidence_index=String(fields.evidence_index)+'\nMã đối chiếu: '+assessment.assessment_id;
            for(const item of assessment.criteria)fields['general_'+item.criterion]=({SATISFIED:'Đạt',NOT_SATISFIED:'Không đạt',NOT_APPLICABLE:'Không áp dụng'}[item.result])+': '+item.finding+
                '\n'+item.evidence_ids.map(id=>{const e=evidence.find(x=>x.id===id);return e?e.title+' ['+(e.reference_no??id)+']':id;}).join('; ');
        }
        const practiceRows=(kind:'PRACTICE'|'WITNESS')=>assessment.valid?assessment.details.practice.filter(r=>r.kind===kind).map(r=>({audit_time:r.performed_date,mandays:r.mandays,
            auditee:r.auditee,audit_criteria:r.criteria,nace_code:r.nace_code,team_role:r.team_role,review_comment:r.review_comment+' ['+r.reference+']'})):[];
        const rows={f10_technical:assessment.valid?assessment.details.technical.map((r,i)=>({row_no:i+1,actual_competence:r.finding+' — '+r.evidence_ids.map(id=>evidence.find(e=>e.id===id)?.title??id).join('; '),approval_scope:'IAF '+scope.iaf_code+(scope.nace_code?' / NACE '+scope.nace_code:'')+' (đề nghị)'})):[],
            f10_practice:practiceRows('PRACTICE'),f10_witness:practiceRows('WITNESS'),
            f10_other:evidence.filter(r=>r.evidence_type==='INTERVIEW_TEST').map(r=>({assessment_date:day(r.evidence_date),assessment_content:r.title+(r.reference_no?' ['+r.reference_no+']':''),assessment_result:r.result??''})),
            f10_result:[]};
        return {form_code:'F.10.02-P.08' as const,unsigned:true,fields,rows};
    }
    async witness(expertId:string,monitoringId:string){
        const r=await this.prisma.expert_monitoring_records.findFirst({where:{id:monitoringId,expert_id:expertId},
            include:{expert:true,witness_items:true,assessor:{select:{full_name:true,username:true}},
                audit_plan:{include:{audit_team_appointment:{include:{members:{where:{expert_id:expertId}}}},
                    certification_projects:{include:{certification_applications:{include:{customers:true}}}}}}}});
        if(!r)throw new NotFoundException('Không tìm thấy hồ sơ chứng kiến');
        if(r.status!=='COMPLETED'||r.monitoring_method!=='WITNESS'||!r.performed_date||!r.witness_items.length)throw new ConflictException('F.09 chỉ xuất từ đánh giá chứng kiến đã hoàn tất');
        const mapping:Record<number,string>={2:'PLANNING',5:'PLAN_COMPLIANCE',6:'OBJECTIVITY',7:'QUESTIONING',9:'OBJECTIVE_EVIDENCE',10:'ETHICS',
            12:'TEAM_COMMENTS',13:'FINDINGS',14:'NCR_CLASSIFICATION',15:'SCOPE_COVERAGE',17:'CLOSING_FINDINGS',18:'SYSTEM_EFFECTIVENESS',
            19:'PROCEDURE_COMPLIANCE',21:'ORAL_REPORTING',22:'WRITTEN_REPORTING',23:'TEAM_RELATIONSHIP',24:'CLIENT_RELATIONSHIP',
            26:'OPEN_MINDED',27:'MATURITY',28:'COMPLEX_OPERATIONS',29:'STANDARD_INTERPRETATION'};
        const opening=['OPENING_MEETING','INTRODUCTION','SCOPE_OBJECTIVES','AUDIT_PLAN','METHODOLOGY','COMMUNICATION','CONFIDENTIALITY','SAFETY','RESOURCES','CLOSING_ARRANGEMENT','QUESTIONS'];
        const items=new Map(r.witness_items.map(i=>[i.criterion_code,i]));
        const plan=r.audit_plan;
        const fields:Record<string,unknown>={draft_label:'BẢN TRÍCH XUẤT CHƯA KÝ / UNSIGNED COPY',
            full_name:r.expert.full_name,expert_code:r.expert.employee_code??'',team_role:plan?.audit_team_appointment?.members[0]?.team_role??'',
            auditee:plan?.certification_projects.certification_applications.customers.company_name??'',audit_date:day(r.performed_date),
            audit_type:plan?.audit_type??'',audit_criteria:plan?.audit_criteria??r.standard_code??'',assessment_date:day(r.performed_date),
            general_comment:[r.summary,r.finding,r.required_action,r.result?'Kết quả: '+(results[r.result]??r.result):'',
                r.assessor?'Người đánh giá: '+(r.assessor.full_name??r.assessor.username):'',
                ...r.witness_items.filter(i=>!opening.includes(i.criterion_code)&&!Object.values(mapping).includes(i.criterion_code)).map(i=>i.criterion_label+': '+i.rating+' '+(i.comment??''))].filter(Boolean).join('\n'),
            opening_details:opening.flatMap(code=>{const i=items.get(code);return i?[i.criterion_label+': '+i.rating+(i.comment?' — '+i.comment:'')]:[];}).join('\n')};
        for(const [row,code] of Object.entries(mapping)){
            const item=items.get(code);
            if(item&&!['4','3','2','1','N'].includes(item.rating))throw new ConflictException('Điểm F.09 không hợp lệ');
            for(const score of ['4','3','2','1','N'])fields['f09_'+row+'_'+score]=item?.rating===score?'X':'';
            fields['f09_'+row+'_comment']=item?.comment??'';
        }
        return {form_code:'F.09-P.08' as const,unsigned:true,rows:[],fields};
    }
    async export(code:Code,format:string,actor:string,fields:Record<string,unknown>,rows:Record<string,unknown>[]|Record<string,Record<string,unknown>[]>,context:Record<string,unknown>){
        if(!actor?.trim()||!['docx','pdf'].includes(format))throw new BadRequestException('Thiếu tài khoản hoặc định dạng không hợp lệ');
        const root=getStorageConfig().tempDirectory;mkdirSync(root,{recursive:true});const dir=mkdtempSync(join(root,'p08-plan-'));
        try{
            const docx=join(dir,'draft.docx'),pdf=join(dir,'draft.pdf');
            const source=await renderP09ControlledForm(this.prisma,code,docx,fields,rows);
            if(format==='pdf')await convertDocxToPdf(docx,pdf);
            const bytes=readFileSync(format==='pdf'?pdf:docx);
            await this.prisma.audit_logs.create({data:{user_id:actor,action:'EXPORT_P08_PLAN_FORM',entity_type:'personnel_form',outcome:'SUCCESS',
                details_json:JSON.stringify({form_code:code,format,unsigned:true,...context,row_count:Array.isArray(rows)?rows.length:Object.values(rows).reduce((sum,group)=>sum+group.length,0),source_template_id:source.template_id,
                    source_sha256:source.sha256,output_sha256:createHash('sha256').update(bytes).digest('hex')})}});
            return bytes;
        }finally{rmSync(dir,{recursive:true,force:true});}
    }
}
