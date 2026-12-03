import { BadRequestException } from '@nestjs/common';

import {
    APPLICATION_RUNTIME_PROGRAM_CODES,
    assertOperationalStandardSelection,
    operationalStandardWhere,
} from './operational-standard-policy';

describe('operational standard policy', () => {
    function harness(rows: Array<{ standard_code: string; edition: string }>) {
        return {
            standard_editions: {
                findMany: jest.fn().mockResolvedValue(rows),
            },
        } as any;
    }

    it('limits new application intake to management-system programmes supported end-to-end', () => {
        expect(APPLICATION_RUNTIME_PROGRAM_CODES).toEqual(['QMS', 'EMS', 'OHSMS']);
        const where = operationalStandardWhere(new Date('2026-09-12T00:00:00.000Z')) as any;
        expect(where.scheme.code.in).toEqual(['QMS', 'EMS', 'OHSMS']);
        const configurationGate = where.scheme.AND.find(
            (item: any) => item.configurations,
        );
        expect(configurationGate.configurations.some.status).toBe('ACTIVE');
    });

    it('accepts a single operational edition and an integrated selection', async () => {
        const prisma = harness([
            { standard_code: 'ISO 9001', edition: '2015' },
            { standard_code: 'ISO 14001', edition: '2015' },
        ]);
        await expect(assertOperationalStandardSelection(prisma, 'ISO 9001:2015')).resolves.toBeUndefined();
        await expect(assertOperationalStandardSelection(prisma, 'ISO 9001:2015 + ISO 14001:2015')).resolves.toBeUndefined();
    });

    it('holds 2026 intake even when the catalogue returns ACTIVE candidates', async () => {
        const prisma = harness([{ standard_code: 'ISO 9001', edition: '2026' }, { standard_code: 'ISO 14001:2026', edition: '2026' }]);
        for (const value of ['ISO 9001:2026', 'ISO 14001:2026', 'ISO 9001:2015 + ISO 9001:2026']) {
            await expect(assertOperationalStandardSelection(prisma, value)).rejects.toThrow('chưa được mở');
        }
        expect(prisma.standard_editions.findMany).not.toHaveBeenCalled();
        expect(operationalStandardWhere().NOT).toHaveLength(2);
    });

    it('rejects repeated same family even if both selections are active', async () => {
        const prisma = harness([{ standard_code: 'ISO 9001', edition: '2015' }]);
        await expect(assertOperationalStandardSelection(prisma, 'ISO 9001:2015 + ISO 9001:2015')).rejects.toThrow('Không chọn nhiều phiên bản');
    });

    it('rejects a standard that is not operational for new business', async () => {
        const prisma = harness([{ standard_code: 'ISO 9001', edition: '2015' }]);
        await expect(
            assertOperationalStandardSelection(prisma, 'ISO 9001:2026'),
        ).rejects.toBeInstanceOf(BadRequestException);
    });
});
