import {validateF10Assessment,validateF10Details} from './p08-f10-review';
describe('F10 assessment criterion binding',()=>{
 const allowed=new Set(['a']);
 const criteria=Array.from({length:7},(_,i)=>({criterion:i+1,result:'SATISFIED' as const,evidence_ids:['a'],finding:'Reviewed actual evidence'}));
 it('requires all seven and scope-owned evidence',()=>{
  expect(validateF10Assessment(criteria,allowed)).toHaveLength(7);
  expect(()=>validateF10Assessment(criteria.slice(0,6),allowed)).toThrow();
  expect(()=>validateF10Assessment(criteria.map(c=>({...c,evidence_ids:['foreign']})),allowed)).toThrow();
  expect(()=>validateF10Assessment(criteria.map(c=>({...c,evidence_ids:[]})),allowed)).toThrow();
 });
});
describe('F10 technical and practice evidence',()=>{
 const details={technical:[{finding:'Verified technical competence',evidence_ids:['a']}],practice:[{kind:'PRACTICE' as const,evidence_id:'b',reference:'A-01',performed_date:'2026-01-01',mandays:2,auditee:'Test organization',criteria:'ISO 9001',nace_code:'22.29',team_role:'Trainee',review_comment:'Observed competence'}]};
 const evidence=[{id:'a',evidence_type:'WORK_EXPERIENCE'},{id:'b',evidence_type:'AUDIT_LOG'}];
 it('accepts structured data and rejects wrong evidence type or duplicate references',()=>{
  expect(validateF10Details(details,evidence)).toEqual(details);
  expect(()=>validateF10Details({...details,practice:[{...details.practice[0],kind:'WITNESS'}]},evidence)).toThrow();
  expect(()=>validateF10Details({...details,practice:[...details.practice,...details.practice]},evidence)).toThrow();
 });
});