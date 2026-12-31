import { timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { privacyOverdue } from '@lessoncloud/db/privacy';
import { DAILY_JOB_LATE_HOURS, dailyJobAge } from '@lessoncloud/db/team-alerts';
import { alertTeam } from '@/server/mail';

export const dynamic = 'force-dynamic';

/** Vercel Cron, once a day after the web app's daily job: tells the team if that job didn't finish, or a privacy request is due. */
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
  return Response.json({ missed, alerted, privacyDue }, { headers: { 'Cache-Control': 'no-store' } });
}
