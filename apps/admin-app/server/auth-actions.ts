'use server';
import QRCode from 'qrcode-generator';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import {
  cancelPending, currentSession, finishSignIn, signInWithPassword, signOut, startEnrollment, stepUp,
} from './auth';
import { failure, run, sameOrigin, type Result } from './run';

async function open<T>(work: () => Promise<T>): Promise<Result<T>> {
  try {
    if (!(await sameOrigin())) return { ok: false, error: 'This request did not come from the admin portal.' };
    return { ok: true, data: await work() };
  } catch (error) {
    return failure(error);
  }
}

const credentials = z.object({
  email: z.string().trim().email('Enter a valid email address.').max(254),
  password: z.string().min(1, 'Enter your password.').max(200),
});
const codeSchema = z.object({ code: z.string().trim().min(6, 'Enter the 6-digit code.').max(40) });

export async function passwordSignIn(input: unknown): Promise<Result<void>> {
  return open(async () => {
    const { email, password } = credentials.parse(input);
    await signInWithPassword(email, password);
  });
}

export async function beginEnrollment(): Promise<Result<{ secret: string; path: string; size: number }>> {
  return open(async () => {
    const { secret, uri } = await startEnrollment();
    const qr = QRCode(0, 'M');
    qr.addData(uri);
    qr.make();
    const size = qr.getModuleCount();
    let path = '';
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) if (qr.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`;
    return { secret, path, size };
  });
}

export async function verifySignIn(input: unknown): Promise<Result<{ recoveryCodes: string[] }>> {
  return open(async () => finishSignIn(codeSchema.parse(input).code));
}

export async function startOver(): Promise<void> {
  if (await sameOrigin()) await cancelPending();
  redirect('/sign-in');
}

export async function endSession(): Promise<void> {
  if (await sameOrigin()) await signOut();
  redirect('/sign-in?reason=signed-out');
}

/** Called while someone is working in an open page, so the idle limit follows real use. */
export async function keepAlive(): Promise<boolean> {
  return (await sameOrigin()) && !!(await currentSession());
}

export async function confirmIdentity(input: unknown): Promise<Result> {
  return run({ schema: codeSchema, refresh: false }, input, async (session, { code }) => stepUp(session, code));
}
