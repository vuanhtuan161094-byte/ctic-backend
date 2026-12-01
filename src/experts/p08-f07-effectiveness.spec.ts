import {P08GovernanceService} from './p08-governance.service';
import {createHash} from 'crypto';
describe('F07 effectiveness verification lifecycle',()=>{
    const payload=JSON.stringify({management_action_required:true,ratings:[{criterion:1,score:2},{criterion:2,score:1}]});
    const hash=createHash('sha256').update(payload).digest('hex');
    const db={experts:{findUnique:jest.fn()},p08_personnel_records:{findFirst:jest.fn()},workflow_approvals:{findFirst:jest.fn(),create:jest.fn()},audit_logs:{create:jest.fn()},$queryRaw:jest.fn(),$transaction:jest.fn()};
    const service=new P08GovernanceService(db as never);
    const result=(criterion:number,value:'EFFECTIVE'|'INEFFECTIVE')=>({criterion,result:value,evidence_reference:'QA-2026-001',verification_note:'Đã đối chiếu hồ sơ và đánh giá thực tế'});
    beforeEach(()=>{jest.clearAllMocks();jest.spyOn(service,'canActAsQmr').mockResolvedValue(true);
        db.experts.findUnique.mockResolvedValue({id:'e',user_id:'subject'});
        db.p08_personnel_records.findFirst.mockResolvedValue({id:'r',created_by:'recorder',reference_date:new Date('2026-01-01'),payload_json:payload});
        db.workflow_approvals.findFirst.mockImplementation(async ({where})=>where.entity_type==='P08_F07_FOLLOW_UP'?{id:'follow',status:'approved',approved_at:new Date('2026-01-02'),comment:JSON.stringify({payload_sha256:hash})}:null);
        db.workflow_approvals.create.mockResolvedValue({id:'proof'});db.$transaction.mockImplementation(fn=>fn(db));});
    afterEach(()=>jest.restoreAllMocks());
    it('keeps ineffective action open and requires all low criteria',async()=>{
        await expect(service.verifyF07Effectiveness('e','r',{verification_date:'2026-02-01',results:[result(1,'EFFECTIVE')]},'qmr')).rejects.toThrow('đủ từng');
        expect(await service.verifyF07Effectiveness('e','r',{verification_date:'2026-02-01',results:[result(1,'EFFECTIVE'),result(2,'INEFFECTIVE')]},'qmr')).toMatchObject({effectiveness_closed:false});
        expect(await service.verifyF07Effectiveness('e','r',{verification_date:'2026-02-01',results:[result(1,'EFFECTIVE'),result(2,'EFFECTIVE')]},'qmr')).toMatchObject({effectiveness_closed:true});
    });
    it('rejects self verification by original recorder',async()=>{
        await expect(service.verifyF07Effectiveness('e','r',{verification_date:'2026-02-01',results:[result(1,'EFFECTIVE'),result(2,'EFFECTIVE')]},'recorder')).rejects.toThrow('không tự xác minh');
    });
});