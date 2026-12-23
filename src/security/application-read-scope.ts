import { UnauthorizedException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { ResourceAccessService } from './resource-access.service';

// The resource service uses null exclusively for organization-wide access.
// A review can be assigned before the certification project exists.
export function applicationReadScope(userId: string, projectIds: string[] | null) {
    if (!userId?.trim()) throw new UnauthorizedException();
    const project: Prisma.certification_projectsWhereInput =
        projectIds === null ? {} : { id: { in: projectIds } };
    const linked: Prisma.certification_applicationsWhereInput = {
        certification_projects: { some: project },
    };
    const application: Prisma.certification_applicationsWhereInput = projectIds === null ? {} : {
        OR: [linked, { application_reviews: { some: { reviewer_id: userId } } }],
    };
    const review: Prisma.application_reviewsWhereInput = projectIds === null ? {} : {
        OR: [{ reviewer_id: userId }, { certification_applications: { is: linked } }],
    };
    return { application, review, project };
}

export type ApplicationReadScope = ReturnType<typeof applicationReadScope>;

export async function resolveApplicationReadScope(
    resources: ResourceAccessService, userId: string, roles: string[],
) {
    const ids = await resources.getAccessibleProjectIds({ userId, roles });
    return applicationReadScope(userId, ids === null ? null : [...ids]);
}
