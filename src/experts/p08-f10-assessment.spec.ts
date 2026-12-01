import {validateF10Assessment} from './p08-f10-review';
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