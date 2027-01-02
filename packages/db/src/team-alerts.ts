/**
 * Emails the administrators when something needs them: the AI worker stopped, the AI service can't be
 * reached, the daily job failed or didn't run, or admin sign-ins are being blocked.
 *
 * Nothing polls. The code that meets a problem calls `raiseAlert` after its own work; the admin app's
 * daily check looks for what no request can notice, such as a missed daily job or unusual AI use. One email per kind goes out in each
 * quiet period, however many requests meet the problem. The record is a `platform.alert.sent` event.
 */
import { createHash } from 'node:crypto';
import { gatewayQuery } from './db-gateway';

const NOBODY = '00000000-0000-0000-0000-000000000000';
const HOUR = 3_600_000;
export const ALERT_SENT = 'platform.alert.sent';
export const DAILY_JOB_DONE = 'platform.daily_job.completed';
/** The daily job runs every 24 hours; hosts may start it up to an hour late. */
export const DAILY_JOB_LATE_HOURS = 26;

export const ALERTS = {
  ai_worker: {
    quietHours: 3,
    title: 'The AI worker has stopped',
    message: 'Someone’s AI request waited and no worker picked it up, so AI features aren’t working. Check that the AI workers are running on the database PC.',
    path: '/jobs?status=failed',
  },
  ai_service: {
    quietHours: 3,
    title: 'The AI service can’t be reached',
    message: 'The AI worker is running, but several requests in the last 15 minutes got no answer from the AI service. Check the AI service on its PC and the tunnel to it.',
    path: '/jobs?status=failed',
  },
  daily_job_failed: {
    quietHours: 20,
    title: 'Part of the daily job failed',
    message: 'The daily job ran, but part of it failed. It tries again tomorrow. The web service’s log in Railway has the details.',
    path: '/system',
  },
  daily_job_missed: {
    quietHours: 20,
    title: 'The daily job didn’t finish',
    message: `The daily job hasn’t finished in the last ${DAILY_JOB_LATE_HOURS} hours. It releases refilled credits, refunds abandoned AI work, updates Pioneers and sends publishing reminders. In Railway, check the last run of the daily-jobs service and its CRON_SECRET.`,
    path: '/system',
  },
  maintenance: {
    quietHours: 1,
    title: 'Maintenance mode is on',
    message: 'LessonCloud is closed to everyone until an administrator turns maintenance mode off.',
    path: '/service',
  },
  backup_late: {
    quietHours: 20,
    title: 'The database backup needs attention',
    message: 'The last backup or its second copy failed, or none has finished in the last 30 hours. Check the scheduled task “LessonCloud backup” on the database PC.',
    path: '/system',
  },
  product_friction: {
    quietHours: 20,
    title: 'Check signup and lesson activity',
    message: 'Daily counts reached the review threshold. File follow-ups and unfinished requests are estimates from teachers sharing activity.',
    path: '/analytics/activity',
  },
  ai_usage: {
    quietHours: 20,
    title: 'AI use is much higher than usual',
    message: 'In the last 24 hours, someone used far more AI than they normally do, or everyone together did. It may be a busy class, a fault that repeats requests, or a misused account.',
    path: '/ai-costs',
  },
  privacy_due: {
    quietHours: 20,
    title: 'A privacy request needs attention',
    message: 'At least one request about someone’s personal data is close to, or past, the date the privacy policy promises.',
    path: '/privacy',
  },
  content_reported: {
    quietHours: 3,
    title: 'Someone reported public content',
    message: 'A public lesson, simulation or 3D model was reported. Review it, starting with anything unsafe for students.',
    path: '/reports',
  },
  consent_stopped: {
    quietHours: 3,
    title: 'A parent or guardian refused or withdrew consent',
    message: 'A student’s account is closed because their parent or guardian said no. Decide whether to delete the account’s data.',
    path: '/consents?show=stopped',
  },
  newsletter_waiting: {
    quietHours: 20,
    title: 'A newsletter needs you',
    message: 'This week’s newsletter isn’t approved yet. Nothing is sent until an administrator approves it.',
    path: '/newsletters',
  },
  plan_requested: {
    quietHours: 3,
    title: 'Someone asked for a paid plan',
    message: 'A person asked for a paid plan, or to renew one. Agree payment with them, then activate it.',
    path: '/plans',
  },
  audit_changed: {
    quietHours: 20,
    title: 'The audit log doesn’t match its protected copy',
    message: 'At least one admin record was deleted, changed or added without being copied. The Audit log page lists them. Find out who had access to the database at that time.',
    path: '/audit',
  },
  admin_signin: {
    quietHours: 6,
    title: 'Admin sign-ins are being blocked',
    message: 'There were too many failed sign-ins to the admin portal in 15 minutes. If this wasn’t your team, check the audit log for the addresses used.',
    path: '/audit?action=platform.signin.failed',
  },
} as const;
export type AlertKind = keyof typeof ALERTS;

/** Sends the `team_alert` template to one administrator; true when it was sent. */
export type AlertSender = (to: { email: string; name: string | null }, values: Record<string, string>) => Promise<boolean>;

/** One id per kind and period, so two servers that see a problem at once can't both send it. */
export const alertId = (kind: AlertKind, now: number) => {
  const h = createHash('sha256').update(`${kind}:${Math.floor(now / (ALERTS[kind].quietHours * HOUR))}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
};

/** Never throws: an alert must not break the work that noticed the problem. */
export async function raiseAlert(kind: AlertKind, send: AlertSender, options: { detail?: string; adminOrigin?: string | null } = {}): Promise<boolean> {
  const alert = ALERTS[kind];
  try {
    const id = alertId(kind, Date.now());
    const [claimed] = await gatewayQuery([
      {
        sql: `INSERT IGNORE INTO platform_events (id, actor_id, action, target_id, details, created_at)
          SELECT ?, ?, '${ALERT_SENT}', NULL, ?, UTC_TIMESTAMP(3) FROM DUAL
          WHERE NOT EXISTS (SELECT 1 FROM platform_events e WHERE e.action = '${ALERT_SENT}'
            AND e.created_at > UTC_TIMESTAMP(3) - INTERVAL ${alert.quietHours} HOUR
            AND JSON_UNQUOTE(JSON_EXTRACT(e.details, '$.kind')) = ?)`,
        params: [id, NOBODY, JSON.stringify({ kind, title: alert.title, ...(options.detail ? { detail: options.detail } : {}) }), kind],
      },
    ]);
    if (!claimed?.affectedRows) return false;
    const [admins] = await gatewayQuery([
      {
        sql: `SELECT u.email, u.full_name FROM platform_access a JOIN users u ON u.id = a.user_id
          WHERE a.role = 'PlatformAdmin' AND a.revoked_at IS NULL AND a.secret_cipher IS NOT NULL AND u.status = 'active'`,
        params: [],
      },
    ]);
    const origin = (options.adminOrigin || 'https://admin.lessoncloud.app').replace(/\/$/, '');
    const values = {
      alertTitle: alert.title,
      alertMessage: options.detail ? `${alert.message}\n\n${options.detail}` : alert.message,
      alertUrl: `${origin}${alert.path}`,
    };
    const sent = await Promise.all(
      ((admins?.rows ?? []) as (string | null)[][]).map(([email, name]) =>
        send({ email: email!, name: name ?? null }, values).catch(() => false),
      ),
    );
    if (sent.some(Boolean)) return true;
    // Nobody was told, so the next request that meets the problem tries again.
    console.error(`[alert] ${kind}: no email could be sent`);
    await gatewayQuery([{ sql: 'DELETE FROM platform_events WHERE id = ?', params: [id] }]);
  } catch (error) {
    console.error(`[alert] ${kind} not sent`, (error as Error).message);
  }
  return false;
}

/** True when no worker is taking work: nothing started lately, and nothing long is still running. */
export async function workerStopped(): Promise<boolean> {
  const [r] = await gatewayQuery([
    {
      sql: `SELECT NOT EXISTS (SELECT 1 FROM jobs WHERE started_at > UTC_TIMESTAMP(3) - INTERVAL 2 MINUTE
          OR (status = 'active' AND started_at > UTC_TIMESTAMP(3) - INTERVAL 10 MINUTE))`,
      params: [],
    },
  ]);
  return Number(r?.rows?.[0]?.[0] ?? 0) === 1;
}

/** True after several AI calls in 15 minutes got no answer from the AI service. */
export async function serviceUnreachable(): Promise<boolean> {
  const [r] = await gatewayQuery([
    {
      sql: `SELECT COUNT(*) FROM jobs WHERE status = 'failed' AND finished_at > UTC_TIMESTAMP(3) - INTERVAL 15 MINUTE
        AND error REGEXP 'answered (50[234]|52[0-9]|530)'`,
      params: [],
    },
  ]);
  return Number(r?.rows?.[0]?.[0] ?? 0) >= 3;
}

/** Hours since the daily job last finished, or null when no run is on record. */
export async function dailyJobAge(): Promise<number | null> {
  const [r] = await gatewayQuery([
    {
      sql: `SELECT TIMESTAMPDIFF(MINUTE, MAX(created_at), UTC_TIMESTAMP(3)) FROM platform_events WHERE action = '${DAILY_JOB_DONE}'`,
      params: [],
    },
  ]);
  const minutes = r?.rows?.[0]?.[0];
  return minutes === null || minutes === undefined ? null : Number(minutes) / 60;
}

/** Records that the daily job finished, which parts failed and how much it did (counts only, never names). */
export async function recordDailyJob(id: string, failed: string[], did: Record<string, number> = {}): Promise<void> {
  await gatewayQuery([
    {
      sql: `INSERT INTO platform_events (id, actor_id, action, target_id, details, created_at) VALUES (?, ?, '${DAILY_JOB_DONE}', NULL, ?, UTC_TIMESTAMP(3))`,
      params: [id, NOBODY, JSON.stringify({ failed, ...did })],
    },
  ]);
}
