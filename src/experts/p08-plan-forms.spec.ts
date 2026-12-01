import {P08PlanFormsService} from './p08-plan-forms.service';
describe('P08 training and monitoring plan exports',()=>{
    const db={expert_training_records:{findMany:jest.fn()},expert_monitoring_records:{findMany:jest.fn()},expert_training_records_mock:null};
    it('uses only PLANNED training in the requested period',async()=>{
        db.expert_training_records.findMany.mockResolvedValue([{title:'Course',start_date:new Date('2026-01-01'),end_date:null,provider:'A',expert:{full_name:'Expert',job_title:'Auditor'}}]);
        const service=new P08PlanFormsService(db as never);
        expect(await service.plan('F.03-P.08','2026-01-01','2026-12-31')).toMatchObject({unsigned:true,rows:[{topic:'Course',full_name:'Expert'}]});
        expect(db.expert_training_records.findMany).toHaveBeenCalledWith(expect.objectContaining({where:{start_date:{gte:new Date('2026-01-01'),lte:new Date('2026-12-31')},status:'PLANNED'}}));
        await expect(service.plan('F.03-P.08','2026-02-30','2026-12-31')).rejects.toThrow('Ngày không hợp lệ');
    });
    it('rejects incomplete evaluations and leaves unknown place blank',async()=>{
        const row={status:'COMPLETED',evaluated_at:new Date('2026-02-01'),evaluated_by:'a',effectiveness_result:'SATISFACTORY',effectiveness_method:'TEST',
            expert:{full_name:'Expert'},evaluator:{full_name:'Evaluator'},title:'Course'};
        const findFirst=jest.fn().mockResolvedValueOnce({...row,evaluated_at:null}).mockResolvedValue(row);
        const service=new P08PlanFormsService({expert_training_records:{findFirst}} as never);
        await expect(service.evaluation('e','t')).rejects.toThrow('F.05 chỉ xuất');
        expect(await service.evaluation('e','t')).toMatchObject({fields:{evaluation_place:'',evaluation_method:'Làm bài kiểm tra',conclusion:'Đạt'}});
    });
});