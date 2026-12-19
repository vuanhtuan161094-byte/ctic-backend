import { ConflictException, BadRequestException } from '@nestjs/common';
import { MandayCalculationsService } from './manday-calculations.service';

describe('approved review to manday synchronization', () => {
    const scenario = (patch = {}) => {
        const review = {
            id: 'r', result: 'ACCEPTED', workflow_status: 'APPROVED', approved_at: new Date(),
            reviewer_id: 'reviewer', effective_personnel: 20, base_mandays: 3,
            final_mandays: 3, stage1_mandays: 1, stage2_mandays: 2, ...patch,
        };
        const tx = {
            manday_calculations: { findFirst: jest.fn(), create: jest.fn() },
            certification_projects: { findUnique: jest.fn().mockResolvedValue({ certification_applications: {
                sites: [{}, {}], standard_name: 'ISO 9001:2015', application_reviews: [review],
            } }) },
        };
        const service = new MandayCalculationsService({ $transaction: (run: (db: typeof tx) => unknown) => run(tx) } as never);
        return { sync: () => service.syncFromApplicationReview('project', 'operator'), ...tx.manday_calculations };
    };
    it('attributes a matching multisite split to the reviewer and does not create a second version', async () => {
        const { sync, findFirst, create } = scenario();
        await sync();
        expect(create.mock.calls[0][0].data).toMatchObject({
            approved_by: 'reviewer', total_sites: 2, final_mandays: 3, stage1_mandays: 1, stage2_mandays: 2,
        });
        findFirst.mockResolvedValueOnce({ id: 'existing' });
        expect(await sync()).toMatchObject({ created: false });
        expect(create).toHaveBeenCalledTimes(1);
    });
    it.each([{ stage1_mandays: 0.25 }, { final_mandays: 3.1 }])('refuses to auto-approve a revised split', async patch => {
        const { sync, create } = scenario(patch);
        await expect(sync()).rejects.toBeInstanceOf(ConflictException);
        expect(create).not.toHaveBeenCalled();
    });
    it('rejects a reopened review', async () => {
        await expect(scenario({ workflow_status: 'RETURNED' }).sync()).rejects.toBeInstanceOf(BadRequestException);
    });
});
