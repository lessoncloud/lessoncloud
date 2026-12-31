/**
 * Consent for students under 18 (`@lessoncloud/db/guardian-consent`).
 *
 *   GET  /api/v1/guardian-consent/mine      what a waiting student sees
 *   POST /api/v1/guardian-consent/send      email the parent or guardian again, or at another address
 *   POST /api/v1/guardian-consent/view      the request behind an emailed link
 *   POST /api/v1/guardian-consent/decide    agree, refuse or withdraw
 *
 * The first two are for the student and work while the account is closed. The last two need no account:
 * the link's token is the key. It is sent in the body, never in an address that a server could log.
 */
import { z } from 'zod';
import {
  LINK_DAYS,
  RELATIONSHIPS,
  RESEND_SECONDS,
  consentByToken,
  consentReady,
  decideConsent,
  myConsent,
  newConsentLink,
  type Relationship,
} from '@lessoncloud/db/guardian-consent';
import { TERMS_VERSION } from '@/lib/legal';
import type { ApiApp } from '@/server/api/lib/router';
import type { ApiEnv } from '../../env';
import { appOrigin, sendTemplateEmail } from '../../lib/emails';
import { ConflictError, NotFoundError } from '../../lib/errors';
import { parseBody } from '../../lib/http';
import { alertTeam } from '../../lib/team-alerts';
import { consentUnavailable, nameForEmail, notOwnEmail } from '../auth/workspace-profile';

const email = z.string().trim().toLowerCase().email('Enter a valid email address.').max(254);
const token = z.string().regex(/^[\w-]{43}$/, 'This link is not complete. Open it from the email again.');
const decision = z.discriminatedUnion('answer', [
  z
    .object({
      token,
      answer: z.literal('given'),
      name: z.string().trim().min(2, 'Enter your full name.').max(120),
      relationship: z.enum(Object.keys(RELATIONSHIPS) as [Relationship, ...Relationship[]]),
      /** "I am 18 or older, and this student's parent or lawful guardian." */
      confirmed: z.literal(true),
    })
    .strict(),
  z.object({ token, answer: z.enum(['refused', 'withdrawn']) }).strict(),
]);

/** Makes a link and emails it. False when the email could not be sent. */
export async function askGuardian(
  env: ApiEnv,
  student: { id: string; tenantId: string; fullName: string },
  guardianEmail: string | null,
): Promise<boolean> {
  const link = await newConsentLink(student, guardianEmail, TERMS_VERSION);
  if (!link.ok) {
    const message = {
      too_soon: `Wait ${RESEND_SECONDS} seconds before sending another email.`,
      too_many: 'No more emails can be sent. Write to support@lessoncloud.app and we’ll help.',
      no_email: 'Enter your parent’s or guardian’s email.',
      not_waiting: 'This account isn’t waiting for permission any more. Reload the page.',
    }[link.why];
    throw new ConflictError(message, `CONSENT_${link.why.toUpperCase()}`);
  }
  return sendTemplateEmail(
    env,
    'guardian_request',
    { email: link.guardianEmail },
    { studentName: nameForEmail(student.fullName), consentUrl: `${appOrigin(env)}/guardian#${link.token}` },
  );
}

/** The account exists by now, so a problem here never fails sign-up: the waiting page can send the email again. */
export async function askGuardianAtSignup(
  env: ApiEnv,
  session: { id: string; activeTenantId: string; fullName: string },
  guardianEmail: string,
): Promise<void> {
  await askGuardian(env, { id: session.id, tenantId: session.activeTenantId, fullName: session.fullName }, guardianEmail).catch((error: unknown) =>
    console.error('[consent] the parent or guardian was not asked at sign-up:', error),
  );
}

export async function consentRoutes(app: ApiApp, { env }: { env: ApiEnv }) {
  const student = { preHandler: app.authenticateWaiting };

  app.get('/guardian-consent/mine', student, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const p = request.principal!;
    const consent = (await consentReady()) ? await myConsent(p.userId) : null;
    return { status: p.consent ?? 'given', guardianEmail: consent?.guardianEmail ?? null, emailsLeft: consent?.emailsLeft ?? 0, linkDays: LINK_DAYS };
  });

  app.post('/guardian-consent/send', { ...student, config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (request) => {
    const p = request.principal!;
    const input = parseBody(z.object({ guardianEmail: email.optional() }).strict(), request.body);
    if (!(await consentReady())) throw consentUnavailable();
    const sent = await askGuardian(
      env,
      { id: p.userId, tenantId: p.tenantId, fullName: p.fullName },
      input.guardianEmail ? notOwnEmail(input.guardianEmail, p.email) : null,
    );
    return { sent };
  });

  const link = { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } };
  const find = async (value: string) => {
    const found = (await consentReady()) ? await consentByToken(value) : null;
    if (!found) throw new NotFoundError('This permission request');
    return found;
  };

  app.post('/guardian-consent/view', link, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const { token: value } = parseBody(z.object({ token }).strict(), request.body);
    const found = await find(value);
    return { studentName: found.studentName, studentEmail: found.studentEmail, status: found.status, guardianName: found.guardianName };
  });

  app.post('/guardian-consent/decide', link, async (request) => {
    const input = parseBody(decision, request.body);
    const found = await find(input.token);
    const done = await decideConsent(
      found,
      input.token,
      input.answer === 'given' ? { status: 'given', name: input.name, relationship: input.relationship } : { status: input.answer },
      TERMS_VERSION,
    );
    if (!done) throw new ConflictError('This was already answered. Reload the page to see where it stands.', 'CONSENT_ANSWERED');
    if (input.answer === 'given')
      await Promise.all([
        sendTemplateEmail(
          env,
          'guardian_receipt',
          { email: found.guardianEmail, name: input.name },
          { studentName: nameForEmail(found.studentName), consentUrl: `${appOrigin(env)}/guardian#${input.token}` },
        ),
        sendTemplateEmail(env, 'guardian_approved', { email: found.studentEmail, name: found.studentName }),
      ]);
    else await alertTeam('consent_stopped');
    return { status: input.answer };
  });
}
