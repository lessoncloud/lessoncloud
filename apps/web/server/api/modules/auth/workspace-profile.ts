import { subscribe } from '@lessoncloud/db/newsletter';
import { z } from 'zod';
import { TERMS_VERSION } from '../../../../lib/legal';
import { AppError, ConflictError, ForbiddenError } from '../../lib/errors';

export const AGE_GROUPS = ['under_13', '13_17', '18_plus'] as const;
const blank = z.literal('').transform(() => undefined);

export const workspaceQuestions = {
  classes: z.string().trim().min(1).max(120),
  subjects: z.string().trim().min(1).max(200),
  goal: z.string().trim().min(1).max(100),
  /** Asked of students only; a teacher's form sends them empty. */
  ageGroup: z.union([blank, z.enum(AGE_GROUPS)]).optional(),
  guardianEmail: z.union([blank, z.string().trim().toLowerCase().email().max(254)]).optional(),
  /** Ticked to get the weekly newsletter. Ignored for anyone under 18. */
  newsletter: z.literal('weekly').optional(),
};

export const workspaceSchema = z.object({
  persona: z.enum(['teacher', 'learner']),
  ...workspaceQuestions,
});

export type WorkspaceInput = z.infer<typeof workspaceSchema>;

/** The email address of the parent or guardian who must agree first, or null when nobody has to. */
export function guardianFor(input: Pick<WorkspaceInput, 'persona' | 'ageGroup' | 'guardianEmail'>, ownEmail: string): string | null {
  if (input.persona !== 'learner') return null;
  if (!input.ageGroup) throw new ConflictError('Tell us your age group. Reload the page if you can’t see the question.', 'AGE_REQUIRED');
  if (input.ageGroup === 'under_13') throw new ForbiddenError('You must be at least 13 to create an account.', 'TOO_YOUNG');
  if (input.ageGroup === '18_plus') return null;
  if (!input.guardianEmail) throw new ConflictError('Enter your parent’s or guardian’s email.', 'GUARDIAN_EMAIL_REQUIRED');
  return notOwnEmail(input.guardianEmail, ownEmail);
}

export function notOwnEmail(guardianEmail: string, ownEmail: string): string {
  if (guardianEmail.toLowerCase() === ownEmail.toLowerCase())
    throw new ConflictError('Enter your parent’s or guardian’s own email, not yours.', 'GUARDIAN_EMAIL_OWN');
  return guardianEmail;
}

/** What sign-up adds to the profile. `waiting` keeps the account closed until a parent or guardian agrees. */
export const ageProfile = (input: Pick<WorkspaceInput, 'persona' | 'ageGroup'>) =>
  input.persona === 'learner' && input.ageGroup
    ? { ageGroup: input.ageGroup, ...(input.ageGroup === '13_17' ? { guardianConsent: 'waiting' } : {}) }
    : {};

/** `expose`: the text of a 5xx error is otherwise hidden from the person. */
export const consentUnavailable = () =>
  new AppError('Accounts for students under 18 can’t be opened here yet. Ask your teacher for a lesson link, or write to support@lessoncloud.app.', {
    statusCode: 503,
    code: 'CONSENT_UNAVAILABLE',
    expose: true,
  });

/** A student types their own name, and it goes to an address they chose: letters only, so it can't carry a message or a link. */
export const nameForEmail = (name: string) =>
  name.replace(/[^\p{L}\p{M}\s'’.-]/gu, '').replace(/\.(?=\S)/g, '. ').replace(/\s+/g, ' ').trim().slice(0, 50) || 'A student';

/** Best effort: a problem with the newsletter never holds up sign-up. */
export const subscribeAtSignup = (userId: string, input: Pick<WorkspaceInput, 'newsletter'>, guardian: string | null) =>
  input.newsletter && !guardian
    ? subscribe(userId, 'signup', TERMS_VERSION).catch((error: Error) => console.error('[newsletter] sign-up choice not saved', error.message))
    : undefined;
