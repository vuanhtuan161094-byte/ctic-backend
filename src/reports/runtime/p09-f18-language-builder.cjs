'use strict';
// Preserve every original legal clause and signature table from a controlled
// source template. Only prepend a contract-specific, unsigned cover sheet.
const { readZipEntries, writeZipEntries } = require('./ooxml-template-engine.cjs');
const escapeXml = x => String(x ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
  .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const para = (label, value) => '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">' +
  escapeXml(label + ': ') + '</w:t></w:r><w:r><w:t xml:space="preserve">' +
  escapeXml(value ?? '') + '</w:t></w:r></w:p>';
const LABELS = Object.freeze({
  vi: ['THÔNG TIN THỎA THUẬN (BẢN CHƯA KÝ)', 'Khách hàng', 'Người đại diện', 'Chức vụ', 'Địa chỉ', 'Ngày ký dự kiến'],
  vi_en: ['AGREEMENT COVER (UNSIGNED) / THÔNG TIN THỎA THUẬN', 'Client / Khách hàng', 'Representative / Người đại diện', 'Position / Chức vụ', 'Address / Địa chỉ', 'Proposed date / Ngày dự kiến'],
  vi_cn: ['协议封面（未签署）/ THÔNG TIN THỎA THUẬN', '客户 / Khách hàng', '代表 / Người đại diện', '职务 / Chức vụ', '地址 / Địa chỉ', '拟签署日期 / Ngày dự kiến'],
});
function renderAgreementLanguage({templatePath, outputPath, language, data}) {
  if (!Object.hasOwn(LABELS, language)) throw Error('Unsupported F18 language');
  const values = [data.company, data.representative, data.position, data.address, data.proposed_date];
  if (!data.agreement_number || !data.company || !data.representative) throw Error('Incomplete F18 signatory fields');
  const entries = readZipEntries(templatePath);
  const body = entries.find(e => e.name === 'word/document.xml');
  if (!body) throw Error('Missing original legal document');
  const xml = body.data.toString('utf8');
  if (!/<w:body(?:\s|>)/.test(xml)) throw Error('Missing OOXML body');
  const labels = LABELS[language];
  const header = '<w:p><w:pPr><w:spacing w:before="240" w:after="220"/>' +
    '<w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:b/><w:sz w:val="30"/></w:rPr>' +
    '<w:t xml:space="preserve">' + escapeXml(labels[0]) + '</w:t></w:r></w:p>';
  const note = {
    vi: 'Bản dự thảo chưa ký. Điều khoản và vị trí ký gốc được giữ nguyên ở những trang tiếp theo.',
    vi_en: 'Unsigned draft. The original legal clauses and signature blocks follow unchanged.',
    vi_cn: '未签署草稿。原始条款和签名栏保留在后续页面。',
  }[language];
  const cover = header +
    para('F.18', data.agreement_number) +
    values.map((v,i)=>para(labels[i+1], v)).join('') +
    para(language === 'vi' ? 'Lưu ý' : language === 'vi_cn' ? '说明' : 'Note', note) +
    '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
  // The source body and all original signature tables are preserved byte-for-byte
  // after the inserted cover. Only the cover text is personalized.
  body.data = Buffer.from(xml.replace(/<w:body(\s[^>]*)?>/, m => m + cover), 'utf8');
  writeZipEntries(entries, outputPath);
  return outputPath;
}
// Only the known, hash-pinned VN and VN-EN originals use this inline path.
// Match front fields once before the first legal section; do not modify Party B,
// the substantive clauses, signature tables, header/footer or relationships.
function paragraphText(p) {
  return Array.from(p.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\s*\/>/g),
    m => m[1] === undefined ? '\t' : m[1]
      .replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"')
      .replace(/&apos;/g,"'").replace(/&amp;/g,'&')).join('');
}
function replaceParagraphText(p, value) {
  const runs = /<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g;
  let found = false;
  const result = p.replace(runs, run => {
    if (found) return '';
    found = true;
    const props = run.match(/<w:rPr(?:\s[^>]*)?>[\s\S]*?<\/w:rPr>|<w:rPr\s*\/>/)?.[0] ?? '';
    return '<w:r>'+props+'<w:t xml:space="preserve">'+escapeXml(value)+'</w:t></w:r>';
  });
  if (!found) throw Error('F18 field has no editable run');
  return result;
}
function fillAgreementInlineXml(xml, language, data) {
  if (!['vi','vi_en'].includes(language)) throw Error('F18 inline source is not approved for this language');
  const keys=['agreement_number','company','representative','position','address','proposed_date'];
  if (keys.some(k=>typeof data[k]!=='string'||!data[k].trim()||/[\u0000-\u001f\u007f]/.test(data[k]))) {
    throw Error('Incomplete F18 signatory fields');
  }
  const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(data.proposed_date);
  if (!date || !Number.isFinite(Date.parse(data.proposed_date)) ||
      new Date(data.proposed_date).toISOString().slice(0,10)!==data.proposed_date) throw Error('Invalid F18 date');
  const [,year,month,day]=date;
  const rules=[
    [/^Số(?:\/\s*No)?\s*:\s*01\/TTCN\/C00XX$/,t=>t.replace('01/TTCN/C00XX',()=>data.agreement_number)+' — '+(language==='vi'?'BẢN CHƯA KÝ':'BẢN CHƯA KÝ / UNSIGNED DRAFT')],
    [/^Bên A(?:\/ Party A)?\s*:\s*$/,t=>t.trim()+' '+data.company],
    [/^Người đại diện(?:\/\s*Representative)?\s*:\s*$/,t=>t.trim()+' '+data.representative],
    [/^Chức vụ(?:\/\s*Position)?\s*:\s*$/,t=>t.trim()+' '+data.position],
    [/^Địa chỉ(?:\/\s*Address)?\s*[:：]\s*$/,t=>t.trim()+' '+data.address],
    [/^Hôm nay, ngày[\s\S]*,\s*hai bên/,t=>t.replace(/^Hôm nay, ngày[\s\S]*?(?=,\s*hai bên)/,'Hôm nay, ngày '+day+' tháng '+month+' năm '+year)],
  ];
  if(language==='vi_en') rules.push([/^Today,\s*[.…]+\s*,/,t=>t.replace(/^Today,\s*[.…]+\s*,/,'Today, '+day+'/'+month+'/'+year+',')]);
  const counts=rules.map(()=>0);
  let legalStarted=false;
  const result=xml.replace(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g,p=>{
    const value=paragraphText(p).trim();
    if(/^I\.\s*Trách nhiệm/.test(value)) legalStarted=true;
    if(legalStarted) return p;
    const index=rules.findIndex(([pattern])=>pattern.test(value));
    if(index<0) return p;
    counts[index]++;
    return replaceParagraphText(p,rules[index][1](value));
  });
  if(!legalStarted || counts.some(n=>n!==1)) throw Error('F18 original field layout mismatch');
  return result;
}
function renderAgreementInline({templatePath,outputPath,language,data}) {
  const entries=readZipEntries(templatePath);
  const body=entries.find(e=>e.name==='word/document.xml');
  if(!body) throw Error('Missing original legal document');
  body.data=Buffer.from(fillAgreementInlineXml(body.data.toString('utf8'),language,data),'utf8');
  writeZipEntries(entries,outputPath);
  return outputPath;
}
module.exports = { renderAgreementLanguage, renderAgreementInline, fillAgreementInlineXml, LABELS };
