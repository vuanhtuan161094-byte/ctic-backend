import {assertF10Approval,isF10Approver} from './p08-f10-review';
describe('F10 rollout authority guard',()=>{
    const actor='11111111-1111-4111-8111-111111111111';
    let old:string|undefined,oldIds:string|undefined;
    beforeEach(()=>{old=process.env.CMP_P08_ENFORCE_F10;oldIds=process.env.CMP_P08_F10_APPROVER_IDS;delete process.env.CMP_P08_ENFORCE_F10;delete process.env.CMP_P08_F10_APPROVER_IDS;});
    afterEach(()=>{if(old===undefined)delete process.env.CMP_P08_ENFORCE_F10;else process.env.CMP_P08_ENFORCE_F10=old;if(oldIds===undefined)delete process.env.CMP_P08_F10_APPROVER_IDS;else process.env.CMP_P08_F10_APPROVER_IDS=oldIds;});
    it('retains legacy mode until an explicit rollout and fails closed when enabled without designated authority',async()=>{
        const db={users:{findUnique:jest.fn()}} as never;
        await expect(assertF10Approval(db,'scope',actor,'QMS')).resolves.toBeUndefined();
        process.env.CMP_P08_ENFORCE_F10='1';
        await expect(assertF10Approval(db,'scope',actor,'QMS')).rejects.toThrow('ủy quyền');
        await expect(isF10Approver(db,actor)).resolves.toBe(false);
    });
});
