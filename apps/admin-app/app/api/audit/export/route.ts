import type { NextRequest } from 'next/server';
import { csvRow } from '@/lib/csv';
import { can } from '@/lib/permissions';
import { currentSession } from '@/server/auth';
import { eventStatement, read } from '@/server/db';
import { exportRows } from '@/server/queries';

export async function GET(request: NextRequest) {
  // A link on another site must not be able to start a download of the audit log.
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') return new Response('Forbidden', { status: 403 });
  const session = await currentSession();
  if (!session) return new Response('Sign in first', { status: 401 });
  if (!can(session.role, 'audit.read')) return new Response('Forbidden', { status: 403 });
  const search = Object.fromEntries(request.nextUrl.searchParams);
  const { header, rows } = await exportRows(search);
  const source = search.source === 'workspaces' ? 'workspaces' : search.source === 'views' ? 'views' : 'platform';
  await read(
    eventStatement({ actorId: session.userId, action: 'platform.audit.exported', details: { source, rows: rows.length } }),
  );
  return new Response('\uFEFF' + csvRow(header) + rows.map(csvRow).join(''), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="lessoncloud-audit-${source}-${new Date().toISOString().slice(0, 10)}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
