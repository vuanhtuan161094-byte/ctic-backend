import { ExpertsService } from './experts.service';
import { ExpertsController } from './experts.controller';
import { ROLES_KEY } from '../auth/roles.decorator';
import { PERMISSIONS_KEY } from '../auth/permissions.decorator';

describe('P08 F11 current approved personnel register',()=>{
    it('uses only current approved audit/technical scopes and returns explicit gaps',async()=>{
        const db={expert_competencies:{findMany:jest.fn().mockResolvedValue([{
            id:'scope',standard_code:'ISO 9001:2015',competency_role:'AUDITOR',competency_level:'QUALIFIED',
            iaf_code:'14',nace_code:'22.29',nace_revision:'NACE_REV_2',scope_description:'Plastics',
            approved_at:new Date('2026-01-01'),experts:{employee_code:'E-01',full_name:'Expert A'},
        }])}};
        const result=await new ExpertsService(db as never).getF11Register();
        expect(result).toMatchObject({form_code:'F.11-P.08',unsigned:true,missing_master_fields:['technical_cluster','critical_iaf_code'],
            rows:[{expert_code:'E-01',iaf_code:'14',nace_code:'22.29',technical_cluster:'',critical_iaf_code:''}]});
        expect(db.expert_competencies.findMany).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({
            approval_status:'APPROVED',effective_date:{lte:expect.any(Date)},
            OR:[{expiry_date:null},{expiry_date:{gte:expect.any(Date)}}],
            experts:{status:'active',profile_status:'APPROVED',user_id:{not:null},user_account:{is:{status:'active'}}},
        })}));
    });
    it('limits F11 to internal authorized roles',()=>{
        expect(Reflect.getMetadata(ROLES_KEY,ExpertsController.prototype.getF11Register)).toEqual(['ADMIN','COORDINATOR']);
        expect(Reflect.getMetadata(PERMISSIONS_KEY,ExpertsController.prototype.getF11Register)).toEqual(['experts.read']);
    });
    it('prevents profile self approval',async()=>{
        const db={experts:{findUnique:jest.fn().mockResolvedValue({id:'expert',user_id:'self'}),update:jest.fn()}};
        await expect(new ExpertsService(db as never).approveProfile('expert','self')).rejects.toThrow('Không được tự phê duyệt');
        expect(db.experts.update).not.toHaveBeenCalled();
    });
});
