const {fillAgreementInlineXml}=require('./runtime/p09-f18-language-builder.cjs') as {fillAgreementInlineXml:(xml:string,lang:string,data:Record<string,string>)=>string};
describe('F18 inline front fields without altering legal clauses',()=>{
    const p=(s:string)=>'<w:p><w:r><w:t>'+s+'</w:t></w:r></w:p>';
    const legal=p('I. Trách nhiệm')+p('Legal clause unchanged')+'<w:tbl>'+p('Signature blank')+'</w:tbl>';
    const vi=p('Số: 01/TTCN/C00XX')+p('Bên A:  ')+p('Người đại diện:')+p('Chức vụ:')+p('Địa chỉ:')+
        p('Bên B: original')+p('Hôm nay, ngày DD tháng MM năm YYYY , hai bên cùng thống nhất')+legal;
    const en=p('Số/ No: 01/TTCN/C00XX')+p('Bên A/ Party A:')+p('Người đại diện/ Representative:')+
        p('Chức vụ/ Position:')+p('Địa chỉ/ Address：')+p('Bên B: original')+
        p('Hôm nay, ngày tháng năm , hai bên cùng thống nhất')+p('Today, …….., two parties agreed')+legal;
    const data={agreement_number:'QA-123',company:'A & B',representative:'Person A',position:'Director',address:'Site A',proposed_date:'2026-12-01'};
    it.each([['vi',vi],['vi_en',en]])('fills exact front fields %s',(language,xml)=>{
        const result=fillAgreementInlineXml(xml,language,data);
        expect(result).toContain('QA-123');
        expect(result).toContain('A &amp; B');
        expect(result).toContain('01 tháng 12 năm 2026');
        expect(result).toContain(legal);
        expect(result).toContain(p('Bên B: original'));
        if(language==='vi_en') expect(result).toContain('Today, 01/12/2026,');
    });
    it('rejects layout drift, missing fields and unapproved language',()=>{
        expect(()=>fillAgreementInlineXml(vi.replace('Chức vụ:','Unknown'), 'vi',data)).toThrow('layout mismatch');
        expect(()=>fillAgreementInlineXml(vi,'vi',{...data,address:''})).toThrow('Incomplete');
        expect(()=>fillAgreementInlineXml(vi,'vi_cn',data)).toThrow('not approved');
    });
});
