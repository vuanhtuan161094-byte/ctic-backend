import {ExpertsService} from './experts.service';
import {ExpertsController} from './experts.controller';
import {ROLES_KEY} from '../auth/roles.decorator';
import {PERMISSIONS_KEY} from '../auth/permissions.decorator';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'fs';
import {tmpdir} from 'os';
import {join} from 'path';
import {createHash} from 'crypto';
describe('P08 F02 signed commitment evidence',()=>{
    let root:string;let priorRoot:string|undefined;
    const bytes=Buffer.from('%PDF-1.4\nF02 synthetic\n%%EOF');
    const file={id:'f1',stored_name:'f02.pdf',file_size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),uploaded_by:'uploader',version_no:1};
    const db={experts:{findUnique:jest.fn()},documentFile:{findFirst:jest.fn()},workflow_approvals:{findFirst:jest.fn(),create:jest.fn()},audit_logs:{create:jest.fn()},$queryRaw:jest.fn(),$transaction:jest.fn()};
    const service=new ExpertsService(db as never);
    beforeEach(()=>{
        jest.clearAllMocks();priorRoot=process.env.STORAGE_ROOT;root=mkdtempSync(join(tmpdir(),'f02-'));process.env.STORAGE_ROOT=root;
        mkdirSync(join(root,'documents'));writeFileSync(join(root,'documents','f02.pdf'),bytes);
        db.experts.findUnique.mockResolvedValue({id:'e1',user_id:'subject'});
        db.documentFile.findFirst.mockResolvedValue(file);db.workflow_approvals.findFirst.mockResolvedValue(null);
        db.workflow_approvals.create.mockResolvedValue({id:'a1'});db.$transaction.mockImplementation(fn=>fn(db));
    });
    afterEach(()=>{if(priorRoot===undefined) delete process.env.STORAGE_ROOT;else process.env.STORAGE_ROOT=priorRoot;rmSync(root,{recursive:true,force:true});});
    const note='Đã đối chiếu bản cam kết có chữ ký thực tế';
    it('blocks uploader and subject self verification and records independent evidence',async()=>{
        await expect(service.verifyF02('e1','f1',note,'uploader')).rejects.toThrow('khác người tải');
        await expect(service.verifyF02('e1','f1',note,'subject')).rejects.toThrow('khác người tải');
        expect(db.workflow_approvals.create).not.toHaveBeenCalled();
        await expect(service.verifyF02('e1','f1',note,'admin')).resolves.toMatchObject({verified:true});
        expect(db.audit_logs.create).toHaveBeenCalled();
    });
    it('invalidates verified status on file alteration',async()=>{
        db.workflow_approvals.findFirst.mockResolvedValue({status:'approved',comment:JSON.stringify({file_id:'f1',sha256:file.sha256})});
        expect(await service.getF02Status('e1')).toMatchObject({verified:true,integrity:'verified'});
        writeFileSync(join(root,'documents','f02.pdf'),Buffer.alloc(bytes.length,65));
        expect(await service.getF02Status('e1')).toMatchObject({verified:false,integrity:'failed'});
        await expect(service.verifyF02('e1','f1',note,'admin')).rejects.toThrow('toàn vẹn');
    });
    it('requires administrator and personnel management permission',()=>{
        for(const method of ['getF02Status','verifyF02'] as const){
            expect(Reflect.getMetadata(ROLES_KEY,ExpertsController.prototype[method])).toEqual(['ADMIN']);
            expect(Reflect.getMetadata(PERMISSIONS_KEY,ExpertsController.prototype[method])).toEqual(['experts.manage']);
        }
    });
});
