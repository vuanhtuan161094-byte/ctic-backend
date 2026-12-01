import { ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { resolveDocumentStoragePath } from './storage-config';
import { verifyStoredFileIntegrity } from './upload-security';

const engine = require('../reports/runtime/ooxml-template-engine.cjs') as {
    readZipEntries: (path: string) => Array<{name: string; data: Buffer}>;
    writeZipEntries: (entries: Array<{name: string; data: Buffer}>, output: string) => void;
};
const CONTRACTS = {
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
type FormCode = keyof typeof CONTRACTS;
type Fields = Record<string, unknown>;
const escapeText = (value: unknown) => String(value ?? '').replace(/&/g,'&amp;')
    .replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;')
    .replace(/\r\n|\r|\n/g,'</w:t><w:br/><w:t xml:space="preserve">');
const token = /{{\s*([#/]?[A-Za-z0-9_]+)\s*}}/g;

/** The approved DOCX package is preserved; only typed fields in its body are replaced. */
export function renderP09ControlledXml(xml: string, code: FormCode, values: Fields, inputRows: Fields[]) {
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
