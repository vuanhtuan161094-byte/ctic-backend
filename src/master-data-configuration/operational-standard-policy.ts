import { BadRequestException } from '@nestjs/common';

import type { PrismaService } from '../prisma/prisma.service';

/**
 * Application intake is currently implemented end-to-end for these management
 * system programmes. Master/configuration data may remain more generic, but an
 * edition must not become selectable for a new application until the runtime
 * review, capability and manday workflow supports its programme.
 */
export const APPLICATION_RUNTIME_PROGRAM_CODES = [
    'QMS',
    'EMS',
    'OHSMS',
];

export function operationalStandardDate() {
    const now = new Date();
    return new Date(Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate(),
    ));
}

/** Published is not equivalent to CTIC operational authority. The current F.06
 * libraries are edition-specific (2015/2018). Keep the 2026 candidates in
 * Master Data but exclude them from intake until the edition-specific release
 * (controlled checklist, competence, capability and transition rules) is approved.
 * No calendar-based automatic activation. */
export function isPendingTransitionEdition(value: string) {
    return /(?:ISO\s*)?(?:9001|14001)\s*:\s*2026\b/i.test(value.trim());
}

export function operationalStandardWhere(at = operationalStandardDate()) {
    return {
        status: 'ACTIVE',
        NOT: [
            { AND: [{ standard_code: { contains: '9001' } }, { OR: [{ edition: { contains: '2026' } }, { standard_code: { contains: '2026' } }] }] },
            { AND: [{ standard_code: { contains: '14001' } }, { OR: [{ edition: { contains: '2026' } }, { standard_code: { contains: '2026' } }] }] },
        ],
        effective_from: { lte: at },
        OR: [
            { withdrawn_at: null },
            { withdrawn_at: { gt: at } },
        ],
        scheme: {
            code: { in: APPLICATION_RUNTIME_PROGRAM_CODES },
            status: 'ACTIVE',
            AND: [
                {
                    OR: [
                        { effective_from: null },
                        { effective_from: { lte: at } },
                    ],
                },
                {
                    OR: [
                        { effective_to: null },
                        { effective_to: { gte: at } },
                    ],
                },
                {
                    configurations: {
                        some: {
                            status: 'ACTIVE',
                            effective_from: { lte: at },
                            OR: [
                                { effective_to: null },
                                { effective_to: { gte: at } },
                            ],
                        },
                    },
                },
            ],
        },
    };
}

export function standardEditionBusinessLabel(input: {
    standard_code: string;
    edition: string;
}) {
    const code = input.standard_code.trim();
    const edition = input.edition.trim();
    return edition && !code.toUpperCase().includes(edition.toUpperCase())
        ? `${code}:${edition}`
        : code;
}

function normalizeLabel(value: string) {
    return value.trim().replace(/\s+/g, ' ').toUpperCase();
}

export function parseStandardSelection(value: string) {
    return value
        .split(/\s+\+\s+/)
        .map((item) => item.trim())
        .filter(Boolean);
}

export async function assertOperationalStandardSelection(
    prisma: Pick<PrismaService, 'standard_editions'>,
    value: string,
) {
    const requested = parseStandardSelection(value);
    if (!requested.length) {
        throw new BadRequestException('Chọn ít nhất một tiêu chuẩn đang áp dụng');
    }

    if (requested.some(isPendingTransitionEdition)) {
        throw new BadRequestException('ISO 9001/14001:2026 chưa được mở cho hồ sơ mới: cần nghiệm thu checklist, năng lực và quyết định chuyển đổi CTIC.');
    }
    const keys = requested.map(item => normalizeLabel(item));
    const families = keys.map(item => item.match(/^ISO\s*(9001|14001|45001)\s*:/)?.[1] ?? item);
    if (new Set(families).size !== families.length) {
        throw new BadRequestException('Không chọn nhiều phiên bản của cùng một tiêu chuẩn trong một hồ sơ.');
    }

    const rows = await prisma.standard_editions.findMany({
        where: operationalStandardWhere(),
        select: {
            standard_code: true,
            edition: true,
        },
        take: 300,
    });
    const allowed = new Set(
        rows.map((row) => normalizeLabel(standardEditionBusinessLabel(row))).filter(label => !isPendingTransitionEdition(label)),
    );
    const invalid = requested.filter((item) => !allowed.has(normalizeLabel(item)));

    if (invalid.length) {
        throw new BadRequestException(
            `Tiêu chuẩn không còn sẵn sàng cho hồ sơ mới: ${invalid.join(', ')}. ` +
            'Hãy chọn lại từ danh sách Chương trình & tiêu chuẩn đang áp dụng.',
        );
    }
}
