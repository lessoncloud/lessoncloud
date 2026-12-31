import type { NextRequest } from 'next/server';
import { csvRow } from '@/lib/csv';
import { can } from '@/lib/permissions';
import { currentSession, isFresh } from '@/server/auth';
import { eventStatement, read } from '@/server/db';
import { accountExport } from '@/server/queries';

/** The accounts matching the filters in the address, as CSV. */
export async function GET(request: NextRequest) {
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') return new Response('Forbidden', { status: 403 });
  const session = await currentSession();
  if (!session) return new Response('Sign in first', { status: 401 });
  if (!can(session.role, 'accounts.export')) return new Response('Forbidden', { status: 403 });
  // The page asks for a passkey or code first (prepareAccountExport).
  if (!(await isFresh(session))) return new Response('Go back to Accounts and use the download button to confirm it’s you.', { status: 403 });
  const search = Object.fromEntries(request.nextUrl.searchParams);
  const { header, rows } = await accountExport(search);
  // What was typed into the search box may be someone's name, so only that there was a search is kept.
  const { role, plan, status } = search;
  await read(eventStatement({ actorId: session.userId, action: 'platform.accounts.exported', details: { rows: rows.length, role, plan, status, searched: Boolean(search.q) } }));
  return new Response('\uFEFF' + csvRow(header) + rows.map(csvRow).join(''), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="lessoncloud-accounts-${new Date().toISOString().slice(0, 10)}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
