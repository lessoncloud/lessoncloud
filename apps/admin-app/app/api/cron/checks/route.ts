import { timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { checkAuditCopy } from '@lessoncloud/db/audit-copy';
import { privacyOverdue } from '@lessoncloud/db/privacy';
import { DAILY_JOB_LATE_HOURS, dailyJobAge } from '@lessoncloud/db/team-alerts';
import { alertTeam } from '@/server/mail';

export const dynamic = 'force-dynamic';

/** Vercel Cron, once a day after the web app's daily job: tells the team if that job didn't finish, a privacy request is due, or the audit log no longer matches its protected copy. */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(request.headers.get('authorization') ?? '');
  const wanted = Buffer.from(`Bearer ${secret ?? ''}`);
  // Without a configured secret the check does not exist.
  if (!secret || given.length !== wanted.length || !timingSafeEqual(given, wanted)) return new Response('Not found', { status: 404 });
  const hours = await dailyJobAge();
  const missed = hours === null || hours > DAILY_JOB_LATE_HOURS;
  const alerted = missed && (await alertTeam('daily_job_missed'));
  const privacyDue = await privacyOverdue();
  if (privacyDue) await alertTeam('privacy_due');
  const auditChanged = (await checkAuditCopy())?.differences.length ?? null;
  if (auditChanged) await alertTeam('audit_changed');
  return Response.json({ missed, alerted, privacyDue, auditChanged }, { headers: { 'Cache-Control': 'no-store' } });
}
