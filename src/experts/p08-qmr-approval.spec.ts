import {P08GovernanceService} from './p08-governance.service';
describe('P08 QMR authority and own acknowledgement boundary',()=>{
    const id='11111111-1111-4111-8111-111111111111';
    const db={users:{findUnique:jest.fn()},p08_personnel_records:{findFirst:jest.fn()},workflow_approvals:{findFirst:jest.fn(),create:jest.fn()},
        $queryRaw:jest.fn(),$transaction:jest.fn()};
    const service=new P08GovernanceService(db as never);
    let original:string|undefined;
    beforeEach(()=>{original=process.env.CMP_P08_QMR_USER_IDS;delete process.env.CMP_P08_QMR_USER_IDS; jest.clearAllMocks();db.$transaction.mockImplementation(fn=>fn(db));});
    afterEach(()=>{if(original===undefined)delete process.env.CMP_P08_QMR_USER_IDS;else process.env.CMP_P08_QMR_USER_IDS=original;});
    it('never equates ADMIN with QMR unless explicitly configured',async()=>{
        expect(await service.canActAsQmr(id)).toBe(false);
        expect(db.users.findUnique).not.toHaveBeenCalled();
        await expect(service.attestF01('Evidence reviewed and approved',id)).rejects.toThrow('ủy quyền QMR');
        process.env.CMP_P08_QMR_USER_IDS=id;
        db.users.findUnique.mockResolvedValue({status:'active',user_roles:[{roles:{role_name:'ADMIN'}}]});
        expect(await service.canActAsQmr(id)).toBe(true);
        db.users.findUnique.mockResolvedValue({status:'inactive',user_roles:[{roles:{role_name:'ADMIN'}}]});
        expect(await service.canActAsQmr(id)).toBe(false);
    });
    it('does not acknowledge a record belonging to another subject',async()=>{
        db.p08_personnel_records.findFirst.mockResolvedValue(null);
        await expect(service.acknowledgeOwnF06('r','I acknowledge the assigned duties',id)).rejects.toThrow('Không có quyền');
        expect(db.p08_personnel_records.findFirst).toHaveBeenCalledWith({where:{id:'r',form_code:'F.06-P.08',expert:{user_id:id,status:'active',profile_status:'APPROVED'}}});
        expect(db.workflow_approvals.create).not.toHaveBeenCalled();
    });
});
