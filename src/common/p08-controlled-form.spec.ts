import {renderP09ControlledXml} from './p09-controlled-form';
describe('P08 controlled original form contracts',()=>{
    const p=(v:string)=>'<w:p><w:r><w:t>'+v+'</w:t></w:r></w:p>';
    const form=(repeat:string,scalars:string[],fields:string[])=>'<w:document><w:body>'+scalars.map(x=>p('{{'+x+'}}')).join('')+
        '<w:tbl><w:tr>'+fields.map((x,i)=>'<w:tc>'+p((i===0?'{{#'+repeat+'}}':'')+'{{'+x+'}}'+(i===fields.length-1?'{{/'+repeat+'}}':''))+'</w:tc>').join('')+'</w:tr></w:tbl><w:sectPr/></w:body></w:document>';
    it('fills F04 with unsigned label and leaves attendance signature empty',()=>{
        const xml=form('f04_rows',['draft_label','topic','training_time','provider','trainer','prepared_date'],['row_no','full_name','male_birth_year','female_birth_year','job_title','signature']);
        const result=renderP09ControlledXml(xml,'F.04-P.08',{draft_label:'UNSIGNED DRAFT',topic:'A&B'},[{row_no:1,full_name:'A'}]);
        expect(result).toContain('UNSIGNED DRAFT');expect(result).toContain('A&amp;B');expect(result.match(/<w:tr>/g)).toHaveLength(8);
    });
    it('fills F11 with exact fields and does not fabricate missing codes',()=>{
        const xml=form('f11_rows',['draft_label','prepared_date'],['row_no','expert_code','full_name','criteria','level','technical_cluster','iaf_code','economic_sector','nace_code','critical_iaf_code','approved_date']);
        const result=renderP09ControlledXml(xml,'F.11-P.08',{draft_label:'UNSIGNED DRAFT'},[{full_name:'Expert A',iaf_code:'14'}]);
        expect(result).toContain('Expert A');expect(result.match(/<w:tr>/g)).toHaveLength(6);expect(result).not.toContain('{{');
    });
});
