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
const MULTI_CONTRACTS = {
'F.08.02-P.08':{"scalars":["draft_label","full_name","birth_date","identity_no","job_title","department","phone","email","expert_code"],"groups":{"f08_education":{"minimum":2,"columns":["school","study_field","study_period","degree"]},"f08_training":{"minimum":11,"columns":["training_time","topic","provider","certificate_no"]},"f08_work":{"minimum":4,"columns":["work_period","organization","position"]},"f08_approvals":{"minimum":2,"columns":["approved_date","criteria","sector"]},"f08_audits":{"minimum":2,"columns":["audit_time","mandays","auditee","audit_criteria","team_role"]}}},
'F.10.02-P.08':{"scalars":["draft_label","full_name","birth_date","identity_no","job_title","department","phone","email","expert_code","approval_times","evidence_index","general_1","general_2","general_3","general_4","general_5","general_6","general_7"],"groups":{"f10_technical":{"minimum":2,"columns":["row_no","actual_competence","approval_scope"]},"f10_practice":{"minimum":3,"columns":["audit_time","mandays","auditee","audit_criteria","nace_code","team_role","review_comment"]},"f10_witness":{"minimum":1,"columns":["audit_time","mandays","auditee","audit_criteria","nace_code","team_role","review_comment"]},"f10_other":{"minimum":2,"columns":["assessment_date","assessment_content","assessment_result"]},"f10_result":{"minimum":3,"columns":["technical_cluster","iaf_code","economic_sector","nace_code","critical_iaf_code"]}}},
'F.10.03-P.08':{"scalars":["draft_label","full_name","birth_date","identity_no","job_title","department","phone","email","expert_code","approval_times","evidence_index","general_1","approval_result"],"groups":{"f10_technical":{"minimum":3,"columns":["row_no","actual_competence","approval_scope"]},"f10_practice":{"minimum":3,"columns":["audit_time","mandays","auditee","audit_criteria","sector","team_role"]},"f10_other":{"minimum":1,"columns":["assessment_date","assessment_content","assessment_result"]}}},
'F.08-P.08':{scalars:["draft_label","full_name","birth_date","identity_no","job_title","department","phone","email","education_summary","expert_code"],groups:{"f08_education":{"minimum":2,"columns":["school","study_field","study_period","degree"]},"f08_training":{"minimum":11,"columns":["training_time","topic","provider","certificate_no"]},"f08_work":{"minimum":4,"columns":["work_period","organization","position"]},"f08_approvals":{"minimum":2,"columns":["approved_date","criteria","nace_code"]},"f08_audits":{"minimum":2,"columns":["audit_time","mandays","auditee","audit_criteria","team_role"]}}}} as const;
const SCALAR_CONTRACTS = {
    'F.09-P.08': ["draft_label","full_name","expert_code","team_role","auditee","audit_date","audit_type","audit_criteria","general_comment","assessment_date","opening_details","f09_2_4","f09_2_3","f09_2_2","f09_2_1","f09_2_N","f09_2_comment","f09_5_4","f09_5_3","f09_5_2","f09_5_1","f09_5_N","f09_5_comment","f09_6_4","f09_6_3","f09_6_2","f09_6_1","f09_6_N","f09_6_comment","f09_7_4","f09_7_3","f09_7_2","f09_7_1","f09_7_N","f09_7_comment","f09_9_4","f09_9_3","f09_9_2","f09_9_1","f09_9_N","f09_9_comment","f09_10_4","f09_10_3","f09_10_2","f09_10_1","f09_10_N","f09_10_comment","f09_12_4","f09_12_3","f09_12_2","f09_12_1","f09_12_N","f09_12_comment","f09_13_4","f09_13_3","f09_13_2","f09_13_1","f09_13_N","f09_13_comment","f09_14_4","f09_14_3","f09_14_2","f09_14_1","f09_14_N","f09_14_comment","f09_15_4","f09_15_3","f09_15_2","f09_15_1","f09_15_N","f09_15_comment","f09_17_4","f09_17_3","f09_17_2","f09_17_1","f09_17_N","f09_17_comment","f09_18_4","f09_18_3","f09_18_2","f09_18_1","f09_18_N","f09_18_comment","f09_19_4","f09_19_3","f09_19_2","f09_19_1","f09_19_N","f09_19_comment","f09_21_4","f09_21_3","f09_21_2","f09_21_1","f09_21_N","f09_21_comment","f09_22_4","f09_22_3","f09_22_2","f09_22_1","f09_22_N","f09_22_comment","f09_23_4","f09_23_3","f09_23_2","f09_23_1","f09_23_N","f09_23_comment","f09_24_4","f09_24_3","f09_24_2","f09_24_1","f09_24_N","f09_24_comment","f09_26_4","f09_26_3","f09_26_2","f09_26_1","f09_26_N","f09_26_comment","f09_27_4","f09_27_3","f09_27_2","f09_27_1","f09_27_N","f09_27_comment","f09_28_4","f09_28_3","f09_28_2","f09_28_1","f09_28_N","f09_28_comment","f09_29_4","f09_29_3","f09_29_2","f09_29_1","f09_29_N","f09_29_comment"],
    'F.05-P.08': ["draft_label","full_name","evaluator_name","assessment_date","evaluation_place","evaluation_method","evaluation_content","evaluation_comment","conclusion"],
    'F.06-P.08': ["draft_label","full_name","job_title","department","main_jobs","supporting_jobs","authority","assignment_date","competence_basis"],
    'F.07-P.08': ["draft_label","full_name","job_title","department","conclusion","assessment_date","required_actions","f07_1_1","f07_1_2","f07_1_3","f07_1_4","f07_1_5","f07_2_1","f07_2_2","f07_2_3","f07_2_4","f07_2_5","f07_3_1","f07_3_2","f07_3_3","f07_3_4","f07_3_5","f07_4_1","f07_4_2","f07_4_3","f07_4_4","f07_4_5","f07_5_1","f07_5_2","f07_5_3","f07_5_4","f07_5_5","f07_6_1","f07_6_2","f07_6_3","f07_6_4","f07_6_5","f07_7_1","f07_7_2","f07_7_3","f07_7_4","f07_7_5","f07_8_1","f07_8_2","f07_8_3","f07_8_4","f07_8_5","f07_9_1","f07_9_2","f07_9_3","f07_9_4","f07_9_5","f07_10_1","f07_10_2","f07_10_3","f07_10_4","f07_10_5"],
} as const;
type FormCode = keyof typeof CONTRACTS | keyof typeof SCALAR_CONTRACTS | keyof typeof MULTI_CONTRACTS;
type Fields = Record<string, unknown>;
const escapeText = (value: unknown) => String(value ?? '').replace(/&/g,'&amp;')
    .replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;')
    .replace(/\r\n|\r|\n/g,'</w:t><w:br/><w:t xml:space="preserve">');
const token = /{{\s*([#/]?[A-Za-z0-9_]+)\s*}}/g;

/** The approved DOCX package is preserved; only typed fields in its body are replaced. */
export function renderP09ControlledXml(xml: string, code: FormCode, values: Fields, inputRows: Fields[] | Record<string,Fields[]>) {
    if(code==='F.08-P.08'||code==='F.08.02-P.08'||code==='F.10.02-P.08'||code==='F.10.03-P.08'){
        if(Array.isArray(inputRows))throw new ConflictException('Mẫu F.08 yêu cầu dữ liệu từng nhóm');
        const contract=MULTI_CONTRACTS[code],groups=Object.entries(contract.groups);
        const required=new Set<string>([...contract.scalars,...groups.flatMap(([k,g])=>['#'+k,'/'+k,...g.columns])]);
        const tokens=Array.from(xml.matchAll(token),m=>m[1]);
        if(contract.scalars.some(t=>tokens.filter(x=>x===t).length!==1)||tokens.some(t=>!required.has(t))||[...required].some(t=>!tokens.includes(t))||Object.keys(inputRows).some(k=>!(k in contract.groups)))
            throw new ConflictException('Mẫu F.08 thiếu hoặc sai nhóm trường');
        const seen=new Set<string>();
        const output=xml.split(/(<w:tr\b[\s\S]*?<\/w:tr>)/g).map(part=>{
            const matched=groups.filter(([k])=>part.includes('{{#'+k+'}}'));
            if(matched.length>1)throw new ConflictException('Dòng lặp F.08 không hợp lệ');
            if(matched.length===1){
                const [k,g]=matched[0];const cols:readonly string[]=g.columns;
                const actual=Array.from(part.matchAll(token),m=>m[1]);
                if(seen.has(k)||!part.startsWith('<w:tr')||actual.length!==cols.length+2||
                   actual.filter(t=>t==='#'+k).length!==1||actual.filter(t=>t==='/'+k).length!==1||cols.some(t=>actual.filter(a=>a===t).length!==1))
                    throw new ConflictException('Dòng lặp F.08 sai cấu trúc: '+k);
                seen.add(k);
                const rows=[...(inputRows[k]??[])];if(rows.length>500)throw new ConflictException('F.08 vượt giới hạn dòng');
                while(rows.length<g.minimum)rows.push({});
                return rows.map(row=>part.replace(token,(_m,key:string)=>key.startsWith('#')||key.startsWith('/')?'':escapeText(row[key]))).join('');
            }
            return part.replace(token,(_m,key:string)=>{if(!(contract.scalars as readonly string[]).includes(key))throw new ConflictException('Trường F.08 ngoài nhóm');return escapeText(values[key]);});
        }).join('');
        if(seen.size!==groups.length)throw new ConflictException('F.08 thiếu nhóm lặp');
        return output;
    }
    if(!Array.isArray(inputRows))throw new ConflictException('Dữ liệu dòng lặp không hợp lệ');
    if(code==='F.05-P.08'||code==='F.06-P.08'||code==='F.07-P.08'||code==='F.09-P.08'){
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

export async function renderP09ControlledForm(prisma: PrismaService, code: FormCode, output: string, data: Fields, rows: Fields[] | Record<string,Fields[]>) {
    const source = await prisma.controlled_template_versions.findFirst({
        where: { series: {template_code:code,status:'ACTIVE'},status:'EFFECTIVE',effective_date:{lte:new Date(new Date().toISOString().slice(0,10))} },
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
