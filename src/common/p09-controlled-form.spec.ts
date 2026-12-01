import { renderP09ControlledXml } from './p09-controlled-form';
describe('P09 approved source layout renderer',()=>{
    const xml='<w:document><w:body><w:p>{{revision_no}} {{signature_required}} {{preparer_name}} {{approver_name}} {{prepared_date}} {{approved_date}}</w:p><w:tbl><w:tr><w:tc>{{#f16_rows}}{{row_no}}</w:tc><w:tc>{{name}}</w:tc><w:tc>{{recognition_scope}}{{/f16_rows}}</w:tc></w:tr></w:tbl><w:sectPr/></w:body></w:document>';
    const data={revision_no:1,signature_required:'UNSIGNED COPY',preparer_name:'A',approver_name:'B',prepared_date:'2026-12-01',approved_date:'2026-12-01'};
    it('keeps the approved layout and renders literal data without token re-expansion',()=>{
        const result=renderP09ControlledXml(xml,'F.16-P.09',data,[{row_no:1,name:'A&B $& {{name}}',recognition_scope:'ISO 9001'}]);
        expect(result).toContain('A&amp;B $&amp; {{name}}');
        expect(result).toContain('<w:sectPr/>');
        expect(result.match(/<w:tr>/g)).toHaveLength(6);
        expect(result).toContain('UNSIGNED COPY');
    });
    it('fails closed on incorrect source tokens or missing repeat markers',()=>{
        expect(()=>renderP09ControlledXml(xml.replace('{{name}}','{{unknown}}'),'F.16-P.09',data,[])).toThrow();
        expect(()=>renderP09ControlledXml(xml.replace('{{/f16_rows}}',''),'F.16-P.09',data,[])).toThrow();
    });
});
