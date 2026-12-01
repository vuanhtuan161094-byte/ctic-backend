import {P08PlanFormsService} from './p08-plan-forms.service';
jest.mock('./p08-f10-review',()=>({f10Snapshot:jest.fn().mockResolvedValue({}),f10AssessmentStatus:jest.fn().mockResolvedValue({valid:false})}));
import {renderP09ControlledXml} from '../common/p09-controlled-form';
describe('P08 distinct GHG and QMS draft exports',()=>{
    const subject={full_name:'Expert A',employee_code:'QMS-001'};
    it('never uses an IAF scope for GHG and never invents GHG approval results',async()=>{
        const db={experts:{findUnique:jest.fn().mockResolvedValue(subject)},expert_competencies:{findFirst:jest.fn()}};
        const service=new P08PlanFormsService(db as never);
        await expect(service.approvalDraft('e','s','ghg')).rejects.toThrow('IAF/NACE');
        const result=await service.approvalDraft('e',undefined,'ghg');
        expect(result).toMatchObject({form_code:'F.10.03-P.08',unsigned:true,fields:{expert_code:'',approval_result:''},rows:{f10_practice:[]}});
        expect(db.expert_competencies.findFirst).not.toHaveBeenCalled();
    });
    it('lists evidence but leaves criterion findings and decision blank',async()=>{
        const db={experts:{findUnique:jest.fn().mockResolvedValue(subject)},expert_competencies:{findFirst:jest.fn().mockResolvedValue({
            management_system:'QMS',standard_code:'ISO 9001',competency_role:'AUDITOR',iaf_code:'14',evidence_records:[{evidence_type:'AUDIT_LOG',title:'Log A',reference_no:'L1'}]})}};
        const service=new P08PlanFormsService(db as never);
        const result=await service.approvalDraft('e','s','qms');
        expect(result).toMatchObject({form_code:'F.10.02-P.08',fields:{general_1:''},rows:{f10_result:[],f10_practice:[]}});
        expect(result.fields.evidence_index).toContain('Log A');
    });
    it('requires every GHG template field and group',()=>{
        const contract={"scalars":["draft_label","full_name","birth_date","identity_no","job_title","department","phone","email","expert_code","approval_times","evidence_index","general_1","approval_result"],"groups":{"f10_technical":{"minimum":3,"columns":["row_no","actual_competence","approval_scope"]},"f10_practice":{"minimum":3,"columns":["audit_time","mandays","auditee","audit_criteria","sector","team_role"]},"f10_other":{"minimum":1,"columns":["assessment_date","assessment_content","assessment_result"]}}};
        const xml='<w:document>'+contract.scalars.map(t=>'<w:t>{{'+t+'}}</w:t>').join('')+Object.entries(contract.groups).map(([k,g])=>'<w:tr>'+g.columns.map((col,i)=>'<w:t>'+(i===0?'{{#'+k+'}}':'')+'{{'+col+'}}'+(i===g.columns.length-1?'{{/'+k+'}}':'')+'</w:t>').join('')+'</w:tr>').join('')+'</w:document>';
        expect(renderP09ControlledXml(xml,'F.10.03-P.08',{full_name:'Expert A'},{})).toContain('Expert A');
        expect(()=>renderP09ControlledXml(xml.replace('{{approval_result}}',''),'F.10.03-P.08',{},{})).toThrow();
    });
});