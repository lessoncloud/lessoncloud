import 'server-only';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { can, type Permission } from '@/lib/permissions';
import { AuthError, currentSession, isFresh, type AdminSession } from './auth';
import { env } from './env';

/** An expected refusal. Its message is written for the administrator and is safe to show. */
export class Refused extends Error {}

export type Result<T = undefined> =
  | { ok: true; message?: string; data?: T }
  | { ok: false; error: string; code?: 'STEP_UP' | 'SIGNED_OUT' };

/** Server actions are public endpoints; Next.js checks the origin too, this does not depend on it. */
export async function sameOrigin(): Promise<boolean> {
  return (await headers()).get('origin') === env().origin;
}

export function failure(error: unknown): { ok: false; error: string } {
  if (error instanceof Refused || error instanceof AuthError) return { ok: false, error: error.message };
  if (error instanceof z.ZodError)
    return { ok: false, error: error.issues[0]?.message ?? 'Check what you entered and try again.' };
  console.error('[admin] action failed:', error);
  return { ok: false, error: 'Something went wrong and nothing was changed. Try again in a moment.' };
}

/** The one way an action runs: origin, session, permission, recent verification, then valid input. */
export async function run<S extends z.ZodTypeAny, T = undefined>(
  options: { permission?: Permission; sensitive?: boolean; schema: S; refresh?: boolean },
  input: unknown,
  work: (session: AdminSession, data: z.infer<S>) => Promise<{ message?: string; data?: T } | void>,
): Promise<Result<T>> {
  try {
    if (!(await sameOrigin())) return { ok: false, error: 'This request did not come from the admin portal.' };
    const session = await currentSession();
    if (!session) return { ok: false, error: 'Your session ended. Sign in again.', code: 'SIGNED_OUT' };
    if (options.permission && !can(session.role, options.permission))
      return { ok: false, error: 'Your role doesn’t allow this.' };
    if (options.sensitive && !(await isFresh(session)))
      return { ok: false, error: 'Confirm it’s you to continue.', code: 'STEP_UP' };
    const result = await work(session, options.schema.parse(input));
    if (options.refresh !== false) revalidatePath('/', 'layout');
    return { ok: true, ...(result ?? {}) };
  } catch (error) {
    return failure(error);
  }
}
