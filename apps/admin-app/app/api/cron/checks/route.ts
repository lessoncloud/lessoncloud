import { timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { checkAuditCopy } from '@lessoncloud/db/audit-copy';
import { privacyOverdue } from '@lessoncloud/db/privacy';
import { DAILY_JOB_LATE_HOURS, dailyJobAge } from '@lessoncloud/db/team-alerts';
import { dailyFriction } from '@/server/activity';
import { unusualUse } from '@/server/ai-usage';
import { alertTeam } from '@/server/mail';
import { backupNeedsAttention, serviceState } from '@/server/service';

export const dynamic = 'force-dynamic';

/** Called by scripts/daily-jobs once a day after the web app's daily job: tells the team if that job didn't finish, a privacy request is due, the backup is missing, maintenance mode is still on, AI use is far above normal, or the audit log no longer matches its protected copy. */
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
  const backupLate = await backupNeedsAttention();
  if (backupLate) await alertTeam('backup_late');
  const { maintenance } = await serviceState();
  if (maintenance) await alertTeam('maintenance', `It was turned on ${maintenance.at.slice(0, 16).replace('T', ' ')} UTC.`);
  const auditChanged = (await checkAuditCopy())?.differences.length ?? null;
  if (auditChanged) await alertTeam('audit_changed');
  const aiUse = await unusualUse();
  if (aiUse.people || aiUse.total)
    // Counts only: alerts are kept in the audit log, where names don't belong.
    await alertTeam('ai_usage', [aiUse.people && `People far above their usual: ${aiUse.people}.`, aiUse.total && 'Everyone together is far above the usual.'].filter(Boolean).join(' '));
  const flags = (await dailyFriction()).filter(s => s.flagged);
  if (flags.length) await alertTeam('product_friction', flags.map(s => s.label + ' (' + s.total + ')').join('. '));
  return Response.json({ frictionFlags: flags.length, missed, alerted, privacyDue, backupLate, maintenance: !!maintenance, auditChanged, aiUse }, { headers: { 'Cache-Control': 'no-store' } });
}
