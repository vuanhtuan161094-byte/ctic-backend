import {
    NotFoundException,
} from '@nestjs/common';

import {
    NotificationsService,
} from './notifications.service';

describe('NotificationsService ownership', () => {
    function harness() {
        const prisma = {
            $queryRaw: jest.fn().mockResolvedValue([{ total: 0, critical: 0, warning: 0, info: 0 }]),
            notifications: {
                findFirst:
                    jest.fn(),
                findMany:
                    jest.fn()
                        .mockResolvedValue([]),
                update:
                    jest.fn(),
                updateMany:
                    jest.fn()
                        .mockResolvedValue({
                            count: 0,
                        }),
                count:
                    jest.fn()
                        .mockResolvedValue(0),
            },
            notification_preferences: {
                findMany:
                    jest.fn()
                        .mockResolvedValue([]),
                upsert:
                    jest.fn(),
            },
        };
        const service =
            new NotificationsService(
                prisma as never,
                {
                    evaluateNotifications:
                        jest.fn(),
                } as never,
            );

        return {
            prisma,
            service,
        };
    }

    it('cannot mark another user notification as read', async () => {
        const h = harness();
        h.prisma.notifications.findFirst
            .mockResolvedValue(null);

        await expect(
            h.service.markRead(
                'notification-b',
                'user-a',
            ),
        ).rejects.toBeInstanceOf(
            NotFoundException,
        );
        expect(
            h.prisma.notifications.findFirst,
        ).toHaveBeenCalledWith({
            where: {
                id: 'notification-b',
                user_id: 'user-a', channel: 'IN_APP',
            },
        });
    });

    it('marks only the owner notification as read', async () => {
        const h = harness();
        h.prisma.notifications.findFirst
            .mockResolvedValue({
                id: 'notification-a',
                status: 'unread',
            });
        h.prisma.notifications.update
            .mockResolvedValue({
                id: 'notification-a',
                status: 'read',
            });

        await h.service.markRead(
            'notification-a',
            'user-a',
        );

        expect(h.prisma.notifications.update)
            .toHaveBeenCalledWith({
                where: {
                    id: 'notification-a',
                },
                data: {
                    status: 'read',
                    read_at:
                        expect.any(Date),
                },
            });
    });

    it('marks all unread deliveries only for the current user', async () => {
        const h = harness();
        await h.service.markAllRead('user-a');

        expect(
            h.prisma.notifications.updateMany,
        ).toHaveBeenCalledWith(
            expect.objectContaining({
                where: {
                    user_id: 'user-a', channel: 'IN_APP',
                    status: 'unread',
                },
            }),
        );
    });

    it('counts unread notifications only for the current user with one parameterized query', async () => {
        const h = harness();
        const summary = { total: 6, critical: 1, warning: 2, info: 3 };
        h.prisma.$queryRaw.mockResolvedValueOnce([summary]);

        await expect(h.service.getUnreadSummary('user-a')).resolves.toEqual(summary);
        expect(h.prisma.$queryRaw).toHaveBeenCalledTimes(1);
        expect(h.prisma.notifications.count).not.toHaveBeenCalled();
        const [sql, userId] = h.prisma.$queryRaw.mock.calls[0];
        expect(userId).toBe('user-a');
        expect(sql.join('?')).toMatch(/user_id = CAST\(\? AS uniqueidentifier\)/);
        expect(sql.join('?')).toContain("channel = N'IN_APP'");
        expect(sql.join('?')).toContain("status = N'unread'");
        expect(sql.join('?')).toContain("severity IN (N'INFO', N'NORMAL')");
    });

    it('filters personal notification deliveries by owner and channel', async () => {
        const h = harness();
        await h.service.findForUser(
            'user-a',
            {
                status: 'unread',
                category:
                    'WORK_DUE_SOON',
                severity:
                    'WARNING',
            },
        );

        expect(
            h.prisma.notifications.findMany,
        ).toHaveBeenCalledWith(
            expect.objectContaining({
                where: expect.objectContaining({
                    user_id: 'user-a',
                    channel: 'IN_APP',
                    status: 'unread',
                    category:
                        'WORK_DUE_SOON',
                    severity:
                        'WARNING',
                }),
            }),
        );
    });
});
