import type { NextRequest } from 'next/server';
import { can } from '@/lib/permissions';
import { currentSession, isFresh } from '@/server/auth';
import { eventStatement, read } from '@/server/db';
import { accountsOf, personalData } from '@/server/privacy';

export const maxDuration = 300;

/** One person's data as JSON, to send to them. */
export async function GET(request: NextRequest) {
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') return new Response('Forbidden', { status: 403 });
  const session = await currentSession();
  if (!session) return new Response('Sign in first', { status: 401 });
  if (!can(session.role, 'privacy.manage')) return new Response('Forbidden', { status: 403 });
  // The page asks for a passkey or code first (preparePrivacyExport).
  if (!(await isFresh(session))) return new Response('Go back to the request and use the download button to confirm it’s you.', { status: 403 });
  const id = request.nextUrl.searchParams.get('request') ?? '';
  const accounts = await accountsOf(id);
  if (!accounts.length) return new Response('No account uses this email address.', { status: 404 });
  await read(eventStatement({ actorId: session.userId, action: 'platform.privacy.exported', targetId: id, details: { accounts: accounts.length } }));
  const parts = personalData(accounts);
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    // A read that fails breaks the download, so a cut-off file is never taken for a whole one.
    async pull(controller) {
      const { value, done } = await parts.next();
      if (done) controller.close();
      else controller.enqueue(encoder.encode(value));
    },
    async cancel() {
      await parts.return(undefined);
    },
  });
  return new Response(body, {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="lessoncloud-data-${new Date().toISOString().slice(0, 10)}.json"`,
      'Cache-Control': 'no-store',
    },
  });
}
