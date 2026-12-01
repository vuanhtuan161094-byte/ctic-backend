import {P08GovernanceService} from './p08-governance.service';
describe('P08 F06/F07 personnel governance',()=>{
    const db={experts:{findUnique:jest.fn()},controlled_template_versions:{findFirst:jest.fn()},
        p08_personnel_records:{create:jest.fn()},audit_logs:{create:jest.fn()},$transaction:jest.fn()};
    const service=new P08GovernanceService(db as never);
    const dto={assessment_date:'2026-01-31',job_title:'Auditor',department:'Certification',conclusion:'Review',
        ratings:Array.from({length:10},(_,i)=>({criterion:i+1,score:i===0?2:4,required_action:i===0?'Đào tạo lại':''}))};
    beforeEach(()=>{jest.clearAllMocks();db.experts.findUnique.mockResolvedValue({id:'e',user_id:'subject',profile_status:'APPROVED',status:'active'});
        db.$transaction.mockImplementation(fn=>fn(db));db.p08_personnel_records.create.mockResolvedValue({id:'r'});db.controlled_template_versions.findFirst.mockResolvedValue(null);});
    it('records all ten scores and low-score action with annual follow-up, without auto-approval',async()=>{
        await service.recordF07('e',dto,'actor');
        const data=db.p08_personnel_records.create.mock.calls[0][0].data;
        expect(data).toMatchObject({form_code:'F.07-P.08',status:'RECORDED',next_review_date:new Date('2027-01-31')});
        expect(JSON.parse(data.payload_json)).toMatchObject({management_action_required:true,qmr_follow_up_pending:true});
        expect(db.audit_logs.create).toHaveBeenCalled();
    });
    it('rejects missing low-score action, duplicate criteria and self-assessment',async()=>{
        await expect(service.recordF07('e',{...dto,ratings:dto.ratings.map(r=>({...r,required_action:''}))},'actor')).rejects.toThrow('Thiếu nội dung');
        await expect(service.recordF07('e',{...dto,ratings:dto.ratings.map(r=>({...r,criterion:1}))},'actor')).rejects.toThrow('10 tiêu chí');
        await expect(service.recordF07('e',dto,'subject')).rejects.toThrow('Không được tự');
        expect(db.p08_personnel_records.create).not.toHaveBeenCalled();
    });
    it('blocks F06 draft when F01 effective source is missing',async()=>{
        await expect(service.createF06('e',{assignment_date:'2026-01-31',job_title:'Auditor',department:'QA',competence_basis:'Evidence reviewed',main_jobs:'Audit',supporting_jobs:'Support',authority:'Assigned'},'actor')).rejects.toThrow('Chưa có F.01');
        expect(db.p08_personnel_records.create).not.toHaveBeenCalled();
    });
});
