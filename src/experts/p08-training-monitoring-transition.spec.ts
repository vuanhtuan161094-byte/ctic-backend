import { BadRequestException } from '@nestjs/common';
import { ExpertsService } from './experts.service';

describe('P08 training and monitoring guarded transitions',()=>{
    const stamp=new Date('2026-12-01T00:00:00Z');
    const training={id:'training-1',expert_id:'expert-1',status:'PLANNED',updated_at:stamp};
    const monitoring={id:'monitor-1',expert_id:'expert-1',status:'PLANNED',updated_at:stamp,monitoring_method:'INTERVIEW'};
    const harness=()=>{
        const db={
            audit_logs:{create:jest.fn()},
            expert_training_records:{updateMany:jest.fn().mockResolvedValue({count:1}),findUniqueOrThrow:jest.fn(),findFirst:jest.fn().mockResolvedValue(training),update:jest.fn().mockResolvedValue(training)},
            expert_monitoring_records:{findFirst:jest.fn().mockResolvedValue(monitoring),update:jest.fn().mockResolvedValue(monitoring),findUniqueOrThrow:jest.fn().mockResolvedValue(monitoring)},
            expert_witness_assessment_items:{createMany:jest.fn()},
            $transaction:jest.fn(),
        };
        db.$transaction.mockImplementation(fn=>fn(db));
        return {db,service:new ExpertsService(db as never)};
    };
    it('binds effectiveness evaluation and cancellation to the read training version',async()=>{
        const {db,service}=harness();
        await expect(service.evaluateTraining('expert-1','training-1',{} as never,'actor')).rejects.toBeInstanceOf(BadRequestException);
        db.expert_training_records.findFirst.mockResolvedValueOnce({...training,status:'COMPLETED'});
        await service.evaluateTraining('expert-1','training-1',{method:'INTERVIEW',result:'SATISFACTORY'} as never,'actor');
        await service.cancelTraining('expert-1','training-1','Cancelled','actor');
        expect(db.expert_training_records.updateMany.mock.calls[0][0].where).toEqual({
            id:'training-1',expert_id:'expert-1',status:'COMPLETED',updated_at:stamp,evaluated_at:null,effectiveness_result:null,
        });
        expect(db.expert_training_records.update.mock.calls.map(call=>call[0].where)).toEqual([
            {id:'training-1',expert_id:'expert-1',status:'PLANNED',updated_at:stamp},
        ]);
    });
    it('binds monitoring completion and cancellation to the same read version',async()=>{
        const {db,service}=harness();
        await service.completeMonitoring('expert-1','monitor-1',{performed_date:'2026-12-01',result:'SATISFACTORY'} as never,'actor');
        await service.cancelMonitoring('expert-1','monitor-1','Cancelled','actor');
        expect(db.expert_monitoring_records.update.mock.calls.map(call=>call[0].where)).toEqual([
            {id:'monitor-1',expert_id:'expert-1',status:'PLANNED',updated_at:stamp},
            {id:'monitor-1',expert_id:'expert-1',status:'PLANNED',updated_at:stamp},
        ]);
    });
    it('rejects missing actors without updating training or monitoring',async()=>{
        const {db,service}=harness();
        await expect(service.evaluateTraining('expert-1','training-1',{} as never,'')).rejects.toBeInstanceOf(BadRequestException);
        await expect(service.cancelTraining('expert-1','training-1','Cancelled','')).rejects.toBeInstanceOf(BadRequestException);
        await expect(service.completeMonitoring('expert-1','monitor-1',{} as never,'')).rejects.toBeInstanceOf(BadRequestException);
        await expect(service.cancelMonitoring('expert-1','monitor-1','Cancelled','')).rejects.toBeInstanceOf(BadRequestException);
        expect(db.expert_training_records.update).not.toHaveBeenCalled();
        expect(db.expert_monitoring_records.update).not.toHaveBeenCalled();
    });
});
