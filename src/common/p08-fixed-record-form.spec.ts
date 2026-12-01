import {renderP09ControlledXml} from './p09-controlled-form';
describe('P08 fixed-layout record exports',()=>{
    it('retains all F07 score positions and rejects missing or repeated tokens',()=>{
        const tokens=["draft_label","full_name","job_title","department","conclusion","assessment_date","required_actions","f07_1_1","f07_1_2","f07_1_3","f07_1_4","f07_1_5","f07_2_1","f07_2_2","f07_2_3","f07_2_4","f07_2_5","f07_3_1","f07_3_2","f07_3_3","f07_3_4","f07_3_5","f07_4_1","f07_4_2","f07_4_3","f07_4_4","f07_4_5","f07_5_1","f07_5_2","f07_5_3","f07_5_4","f07_5_5","f07_6_1","f07_6_2","f07_6_3","f07_6_4","f07_6_5","f07_7_1","f07_7_2","f07_7_3","f07_7_4","f07_7_5","f07_8_1","f07_8_2","f07_8_3","f07_8_4","f07_8_5","f07_9_1","f07_9_2","f07_9_3","f07_9_4","f07_9_5","f07_10_1","f07_10_2","f07_10_3","f07_10_4","f07_10_5"];
        const xml='<w:document>'+tokens.map(t=>'<w:t>{{'+t+'}}</w:t>').join('')+'</w:document>';
        const result=renderP09ControlledXml(xml,'F.07-P.08',{draft_label:'UNSIGNED',full_name:'A&B',f07_1_5:'X'},[]);
        expect(result).toContain('A&amp;B');expect(result.match(/<w:t>X<\/w:t>/g)).toHaveLength(1);
        expect(()=>renderP09ControlledXml(xml.replace('{{f07_1_5}}',''),'F.07-P.08',{},[])).toThrow();
        expect(()=>renderP09ControlledXml(xml.replace('{{f07_1_5}}','{{f07_1_4}}'),'F.07-P.08',{},[])).toThrow();
    });
});