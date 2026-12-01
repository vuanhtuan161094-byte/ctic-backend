import {BadRequestException,ConflictException,Injectable,NotFoundException} from '@nestjs/common';
import {PrismaService} from '../prisma/prisma.service';
import {getStorageConfig} from '../common/storage-config';
import {renderP09ControlledForm} from '../common/p09-controlled-form';
import {convertDocxToPdf} from '../common/document-conversion';
import {createHash} from 'crypto';
import {mkdtempSync,mkdirSync,readFileSync,rmSync} from 'fs';
import {join} from 'path';
type Code='F.03-P.08'|'F.05-P.08'|'F.12-P.08';
const day=(d:Date|null|undefined)=>d?.toISOString().slice(0,10)??'';
const methods:Record<string,string>={WITNESS:'Đánh giá chứng kiến',AUDIT_REPORT_REVIEW:'Xem xét báo cáo đánh giá',
    CUSTOMER_FEEDBACK:'Phản hồi khách hàng',MARKET_FEEDBACK:'Phản hồi thị trường',INTERVIEW:'Phỏng vấn',THEORY_TEST:'Kiểm tra lý thuyết',SITUATION_TEST:'Xử lý tình huống'};
const results:Record<string,string>={SATISFACTORY:'Đạt',IMPROVEMENT_REQUIRED:'Cần cải tiến',UNSATISFACTORY:'Không đạt'};
const evalMethods:Record<string,string>={PRESENTATION:'Trình bày lại nội dung',INTERVIEW:'Phỏng vấn',TEST:'Làm bài kiểm tra',OBSERVATION:'Quan sát thực hiện đánh giá',OTHER:'Khác'};
@Injectable()
export class P08PlanFormsService {
    constructor(private readonly prisma:PrismaService){}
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
    async export(code:Code,format:string,actor:string,fields:Record<string,unknown>,rows:Record<string,unknown>[],context:Record<string,unknown>){
        if(!actor?.trim()||!['docx','pdf'].includes(format))throw new BadRequestException('Thiếu tài khoản hoặc định dạng không hợp lệ');
        const root=getStorageConfig().tempDirectory;mkdirSync(root,{recursive:true});const dir=mkdtempSync(join(root,'p08-plan-'));
        try{
            const docx=join(dir,'draft.docx'),pdf=join(dir,'draft.pdf');
            const source=await renderP09ControlledForm(this.prisma,code,docx,fields,rows);
            if(format==='pdf')await convertDocxToPdf(docx,pdf);
            const bytes=readFileSync(format==='pdf'?pdf:docx);
            await this.prisma.audit_logs.create({data:{user_id:actor,action:'EXPORT_P08_PLAN_FORM',entity_type:'personnel_form',outcome:'SUCCESS',
                details_json:JSON.stringify({form_code:code,format,unsigned:true,...context,row_count:rows.length,source_template_id:source.template_id,
                    source_sha256:source.sha256,output_sha256:createHash('sha256').update(bytes).digest('hex')})}});
            return bytes;
        }finally{rmSync(dir,{recursive:true,force:true});}
    }
}
