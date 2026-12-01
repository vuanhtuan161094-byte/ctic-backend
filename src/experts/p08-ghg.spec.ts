import {P08GhgService,GHG_CRITERIA} from './p08-ghg.service';
import {CreateGhgCaseDto} from './dto/p08-ghg.dto';
describe('GHG qualification criteria separate from IAF',()=>{
 const service=new P08GhgService({} as never);
 const base:CreateGhgCaseDto={sector:'Sector A',standard_code:'ISO 14064-3',qualification_role:'VERIFIER',
 criteria:GHG_CRITERIA.VERIFIER.map(key=>({key,reference:'Evidence 01',finding:'Reviewed qualification evidence'})),
 projects:[{kind:'INVENTORY',reference:'I-1',organization:'A',performed_date:'2026-01-01',criteria:'ISO 14064-1',sector:'Sector A',team_role:'Member'},
 {kind:'VERIFICATION',reference:'V-1',organization:'B',performed_date:'2026-02-01',criteria:'ISO 14064-3',sector:'Sector A',team_role:'Member'}]};
 it('requires one inventory and one verification and all verifier criteria',()=>{
  expect(service.validate(base).projects).toHaveLength(2);
  expect(()=>service.validate({...base,projects:base.projects.slice(0,1)})).toThrow('ít nhất');
  expect(()=>service.validate({...base,criteria:base.criteria.slice(0,1)})).toThrow('đủ tiêu chí');
 });
 it('rejects repeated project references and invalid calendar dates',()=>{
  expect(()=>service.validate({...base,projects:[...base.projects,base.projects[0]]})).toThrow('Trùng');
  expect(()=>service.validate({...base,projects:[{...base.projects[0],performed_date:'2026-02-30'},base.projects[1]]})).toThrow('Ngày dự án');
 });
});