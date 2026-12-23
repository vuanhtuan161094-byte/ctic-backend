import { AuditDocumentsController } from '../audit-documents/audit-documents.controller';
import { ReportsController } from '../reports/reports.controller';
import { PERMISSIONS_KEY } from '../auth/permissions.decorator';
import { ROLES_KEY } from '../auth/roles.decorator';
import { DocumentFilesService } from './document-files.service';

describe('PP02 paired generation boundary', () => {
    it('keeps generation permissions on existing routes', () => {
        expect(Reflect.getMetadata(PERMISSIONS_KEY, AuditDocumentsController.prototype.generate)).toEqual(['documents.manage']);
        expect(Reflect.getMetadata(PERMISSIONS_KEY, ReportsController.prototype.generateDocument)).toEqual(['reports.manage']);
        expect(Reflect.getMetadata(ROLES_KEY, ReportsController.prototype.generateDocument)).not.toContain('CUSTOMER');
    });
    it('rejects mixed report identities before storage or DB access', async () => {
        const service = Object.create(DocumentFilesService.prototype) as DocumentFilesService;
        const common = { entity_type: 'report', document_type: 'audit_report', original_name: 'test.docx',
            stored_name: 'test.docx', absolute_path: '/not-read/test.docx',
            mime_type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
        await expect(service.registerGeneratedPair(
            { ...common, entity_id: 'a', file_kind: 'generated_docx' },
            { ...common, entity_id: 'b', file_kind: 'generated_pdf', absolute_path: '/not-read/test.pdf' },
        )).rejects.toThrow('Cặp Word/PDF không cùng nguồn tài liệu');
    });
});
