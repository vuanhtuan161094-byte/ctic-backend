import {ExpertsService} from './experts.service';
import {ExpertsController} from './experts.controller';
import {ROLES_KEY} from '../auth/roles.decorator';
import {PERMISSIONS_KEY} from '../auth/permissions.decorator';
describe('P08 F04 explicitly selected draft training roster',()=>{
    const entry=(id:string,expert_id:string,provider='Provider')=>({id,expert_id,title:'Course A',provider,
        start_date:new Date('2026-12-01'),end_date:null,delivery_mode:'ONSITE',
        expert:{full_name:expert_id,date_of_birth:new Date('1990-01-01'),gender:'male',job_title:'Auditor'}});
    it('renders unsigned selected participants and never asserts attendance',async()=>{
        const db={expert_training_records:{findMany:jest.fn().mockResolvedValue([entry('a','e1'),entry('b','e2')])}};
        const data=await new ExpertsService(db as never).prepareF04Draft(['a','b']);
        expect(data).toMatchObject({unsigned:true,attendance_verified:false,trainer:'',rows:[
            {training_id:'a',male_birth_year:'1990',female_birth_year:'',signature:''},
            {training_id:'b',signature:''},
        ]});
        expect(db.expert_training_records.findMany).toHaveBeenCalledWith(expect.objectContaining({where:{id:{in:['a','b']},status:{not:'CANCELLED'}}}));
    });
    it('rejects mixed sessions, duplicate participants and missing records',async()=>{
        const findMany=jest.fn().mockResolvedValueOnce([entry('a','e1'),entry('b','e2','Other')])
            .mockResolvedValueOnce([entry('a','e1'),entry('b','e1')]).mockResolvedValueOnce([entry('a','e1')]);
        const service=new ExpertsService({expert_training_records:{findMany}} as never);
        await expect(service.prepareF04Draft(['a','b'])).rejects.toThrow('Chỉ chọn một đợt');
        await expect(service.prepareF04Draft(['a','b'])).rejects.toThrow('Chỉ chọn một đợt');
        await expect(service.prepareF04Draft(['a','b'])).rejects.toThrow('đã thay đổi');
    });
    it('requires administrator with personnel management permission',()=>{
        for(const method of ['getF04Candidates','prepareF04Draft'] as const){
            expect(Reflect.getMetadata(ROLES_KEY,ExpertsController.prototype[method])).toEqual(['ADMIN']);
            expect(Reflect.getMetadata(PERMISSIONS_KEY,ExpertsController.prototype[method])).toEqual(['experts.manage']);
        }
    });
});
