import { ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { resolveDocumentStoragePath } from './storage-config';
import { verifyStoredFileIntegrity } from './upload-security';

const engine = require('../reports/runtime/ooxml-template-engine.cjs') as {
    readZipEntries: (path: string) => Array<{name: string; data: Buffer}>;
    writeZipEntries: (entries: Array<{name: string; data: Buffer}>, output: string) => void;
};
const CONTRACTS = {
    'F.03-P.08': { repeat:'f03_rows',minimum:5,scalars:['draft_label','prepared_date'],columns:["row_no","topic","training_time","provider","full_name","job_title"] },
    'F.12-P.08': { repeat:'f12_rows',minimum:5,scalars:['draft_label','prepared_date'],columns:["row_no","monitoring_content","monitoring_time","monitoring_method","full_name"] },
    'F.04-P.08': { repeat: 'f04_rows', minimum: 8,
        scalars: ['draft_label','topic','training_time','provider','trainer','prepared_date'],
        columns: ['row_no','full_name','male_birth_year','female_birth_year','job_title','signature'] },
    'F.11-P.08': { repeat: 'f11_rows', minimum: 6,
        scalars: ['draft_label','prepared_date'],
        columns: ['row_no','expert_code','full_name','criteria','level','technical_cluster','iaf_code','economic_sector','nace_code','critical_iaf_code','approved_date'] },
    'F.08-P.09': { repeat: 'f08_rows', minimum: 20,
        scalars: ['customer_code','organization_name','audit_location','auditor_name','audit_date'],
        columns: ['clause','content','finding'] },
    'F.16-P.09': { repeat: 'f16_rows', minimum: 6,
        scalars: ['revision_no','signature_required','preparer_name','approver_name','prepared_date','approved_date'],
        columns: ['row_no','name','recognition_scope'] },
} as const;
const SCALAR_CONTRACTS = {
    'F.05-P.08': ["draft_label","full_name","evaluator_name","assessment_date","evaluation_place","evaluation_method","evaluation_content","evaluation_comment","conclusion"],
    'F.06-P.08': ["draft_label","full_name","job_title","department","main_jobs","supporting_jobs","authority","assignment_date","competence_basis"],
    'F.07-P.08': ["draft_label","full_name","job_title","department","conclusion","assessment_date","required_actions","f07_1_1","f07_1_2","f07_1_3","f07_1_4","f07_1_5","f07_2_1","f07_2_2","f07_2_3","f07_2_4","f07_2_5","f07_3_1","f07_3_2","f07_3_3","f07_3_4","f07_3_5","f07_4_1","f07_4_2","f07_4_3","f07_4_4","f07_4_5","f07_5_1","f07_5_2","f07_5_3","f07_5_4","f07_5_5","f07_6_1","f07_6_2","f07_6_3","f07_6_4","f07_6_5","f07_7_1","f07_7_2","f07_7_3","f07_7_4","f07_7_5","f07_8_1","f07_8_2","f07_8_3","f07_8_4","f07_8_5","f07_9_1","f07_9_2","f07_9_3","f07_9_4","f07_9_5","f07_10_1","f07_10_2","f07_10_3","f07_10_4","f07_10_5"],
} as const;
type FormCode = keyof typeof CONTRACTS | keyof typeof SCALAR_CONTRACTS;
type Fields = Record<string, unknown>;
const escapeText = (value: unknown) => String(value ?? '').replace(/&/g,'&amp;')
    .replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;')
    .replace(/\r\n|\r|\n/g,'</w:t><w:br/><w:t xml:space="preserve">');
const token = /{{\s*([#/]?[A-Za-z0-9_]+)\s*}}/g;

/** The approved DOCX package is preserved; only typed fields in its body are replaced. */
export function renderP09ControlledXml(xml: string, code: FormCode, values: Fields, inputRows: Fields[]) {
    if(code==='F.05-P.08'||code==='F.06-P.08'||code==='F.07-P.08'){
        const fields:readonly string[]=SCALAR_CONTRACTS[code];
        const tokens=Array.from(xml.matchAll(token),m=>m[1]);
        if(inputRows.length||tokens.some(t=>!fields.includes(t))||fields.some(t=>tokens.filter(x=>x===t).length!==1))
            throw new ConflictException('Mẫu '+code+' thiếu hoặc trùng trường bắt buộc');
        return xml.replace(token,(_m,key:string)=>escapeText(values[key]));
    }
    const contract = CONTRACTS[code];
    const tokens = Array.from(xml.matchAll(token), match => match[1]);
    const allowed = new Set<string>([...contract.scalars,...contract.columns,'#'+contract.repeat,'/'+contract.repeat]);
    if (tokens.some(t=>!allowed.has(t)) || [...allowed].some(t=>!tokens.includes(t))) {
        throw new ConflictException('Mẫu '+code+' thiếu trường bắt buộc hoặc có trường không hợp lệ');
    }
    if (inputRows.length > 500) throw new ConflictException('Số dòng vượt giới hạn xuất biểu mẫu');
    const rows = [...inputRows];
    while (rows.length < contract.minimum) rows.push({});
    let repeatCount = 0;
    const parts = xml.split(/(<w:tr\b[\s\S]*?<\/w:tr>)/g);
    const rendered = parts.map(part=>{
        if (part.includes('{{#'+contract.repeat+'}}')) {
            repeatCount++;
            const fields = Array.from(part.matchAll(token), m=>m[1]);
            if (!part.startsWith('<w:tr') || fields.filter(t=>t==='#'+contract.repeat).length!==1 ||
                fields.filter(t=>t==='/'+contract.repeat).length!==1 ||
                contract.columns.some(t=>!fields.includes(t)) ||
                fields.some(t=>!t.startsWith('#')&&!t.startsWith('/')&&!(contract.columns as readonly string[]).includes(t))) {
                throw new ConflictException('Dòng lặp '+code+' không hợp lệ');
            }
            return rows.map(row=>part.replace(token,(_m,key:string)=>key.startsWith('#')||key.startsWith('/')?'':escapeText(row[key]))).join('');
        }
        return part.replace(token,(_m,key:string)=>{
            if (!(contract.scalars as readonly string[]).includes(key)) throw new ConflictException('Trường ngoài dòng lặp '+code);
            return escapeText(values[key]);
        });
    }).join('');
    if(repeatCount!==1) throw new ConflictException('Mẫu '+code+' phải có đúng một dòng lặp');
    return rendered;
}

export async function renderP09ControlledForm(prisma: PrismaService, code: FormCode, output: string, data: Fields, rows: Fields[]) {
    const source = await prisma.controlled_template_versions.findFirst({
        where: { series: {template_code:code,status:'ACTIVE'},status:'EFFECTIVE' },
        orderBy:{revision_no:'desc'},include:{source_file:true},
    });
    const file=source?.source_file;
    if(!source || !file?.sha256 || !/^[a-f0-9]{64}$/i.test(file.sha256) || !file.original_name.toLowerCase().endsWith('.docx')) {
        throw new ConflictException('Chưa có mẫu '+code+' DOCX được phê duyệt và có hiệu lực');
    }
    const path=resolveDocumentStoragePath(file.stored_name);
    verifyStoredFileIntegrity(path,file.file_size,file.sha256);
    const entries=engine.readZipEntries(path);
    const body=entries.find(e=>e.name==='word/document.xml');
    if(!body) throw new ConflictException('Mẫu '+code+' thiếu nội dung Word');
    body.data=Buffer.from(renderP09ControlledXml(body.data.toString('utf8'),code,data,rows),'utf8');
    engine.writeZipEntries(entries,output);
    return {template_id:source.id,sha256:file.sha256};
}
