import type { NextRequest } from 'next/server';
import { csvRow } from '@/lib/csv';
import { can } from '@/lib/permissions';
import { currentSession, isFresh } from '@/server/auth';
import { eventStatement, read } from '@/server/db';
import { pioneerExport } from '@/server/queries';

/** Every teaching profile (Pioneer Passport) as CSV, for the platform team. */
export async function GET(request: NextRequest) {
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') return new Response('Forbidden', { status: 403 });
  const session = await currentSession();
  if (!session) return new Response('Sign in first', { status: 401 });
  if (!can(session.role, 'pioneers.export')) return new Response('Forbidden', { status: 403 });
  // The page asks for a passkey or code first (prepareProfileExport).
  if (!(await isFresh(session))) return new Response('Go back to Pioneers and use the download button to confirm it’s you.', { status: 403 });
  const { header, rows } = await pioneerExport();
  await read(eventStatement({ actorId: session.userId, action: 'platform.pioneers.exported', details: { rows: rows.length } }));
  return new Response('\uFEFF' + csvRow(header) + rows.map(csvRow).join(''), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="lessoncloud-teaching-profiles-${new Date().toISOString().slice(0, 10)}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
