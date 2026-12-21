import { createHash, randomUUID } from 'node:crypto';
import { syncLessonListing, recordAudit, type TenantClient, type Prisma } from '@lessoncloud/db';
import {
  canonicalLessonLicenseJson,
  learnerLessonPlan,
  lessonPlanSchema,
  readLessonLicense,
  LESSON_LICENSE_TERMS,
  type LessonLicense,
  type LessonLicenseType,
} from '@lessoncloud/types';
import { ConflictError } from '../../lib/errors';
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
const hash = (value: string) => `0x${createHash('sha256').update(value).digest('hex')}`;

/**
 * Called with the release locked, in the same transaction as its visibility change.
 * Going public grants the chosen licence immediately; leaving public withdraws it.
 * The licence history stays on the release so the terms a learner saw remain traceable.
 */
export async function changeLessonAudience(
  db: TenantClient,
  release: Prisma.LessonPlanReleaseGetPayload<Record<string, never>>,
  visibility: string,
  licenseType: LessonLicenseType,
) {
  const current = readLessonLicense(release.licensing);
  let license: LessonLicense | null = current;
  let action: 'lesson.license_granted' | 'lesson.license_withdrawn' | null = null;

  if (visibility === 'public') {
    if (current?.status === 'active') {
      if (current.licenseType !== licenseType)
        throw new ConflictError('Withdraw this release before choosing new licence terms.');
    } else {
      const author = await db.user.findUniqueOrThrow({
        where: { id: release.ownerId },
        select: { fullName: true },
      });
      license = {
        status: 'active',
        intent: 'public',
        licenseType,
        authorLabel: author.fullName,
        identity: `lesson-release:${release.id}:${randomUUID()}`,
        contentHash: hash(
          canonicalLessonLicenseJson({
            schema: 'void.lesson-release.v1',
            releaseId: release.id,
            revision: release.revision,
            definition: learnerLessonPlan(lessonPlanSchema.parse(release.definition)),
          }),
        ),
        termsHash: hash(LESSON_LICENSE_TERMS[licenseType]),
        grantedAt: new Date().toISOString(),
      };
      action = 'lesson.license_granted';
    }
  } else if (current && current.status !== 'revoked') {
    license = {
      ...current,
      status: 'revoked',
      intent: visibility as LessonLicense['intent'],
      revokedAt: new Date().toISOString(),
    };
    action = 'lesson.license_withdrawn';
  }

  const updated = await db.lessonPlanRelease.update({
    where: { id: release.id },
    data: { visibility, ...(license ? { licensing: json(license) } : {}) },
  });
  await syncLessonListing(db, updated);
  if (action && license)
    await recordAudit(
      {
        action,
        entityType: 'lesson-release',
        entityId: release.id,
        actorId: release.ownerId,
        actorLabel: 'lesson author',
        afterState: {
          visibility: updated.visibility,
          licenseType: license.licenseType,
          status: license.status,
        },
      },
      db,
    );
  return updated;
}
