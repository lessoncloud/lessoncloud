'use server';
import { z } from 'zod';
import { FEATURES, MAINTENANCE, switchesReady, type Feature } from '@lessoncloud/db/platform-switches';
import { APPLIED, commit, sql } from './db';
import { alertTeam } from './mail';
import { Refused, run, type Result } from './run';

const reason = z.string().trim().min(5, 'Give a reason of at least 5 characters.').max(500);
const message = z.string().trim().max(300);
const feature = z.enum(Object.keys(FEATURES) as [Feature, ...Feature[]]);

/** Turns one switch on or off, unless someone else just did. What people are told is in the table; the audit log keeps the reason. */
async function flip(me: string, key: string, active: boolean, action: string, details: Record<string, unknown>, text: string | null = null, minutes: number | null = null) {
  if (!(await switchesReady())) throw new Refused('Run migration 21 first.');
  const isOn = 'EXISTS (SELECT 1 FROM platform_switches s WHERE s.switch_key = ? AND s.is_active = 1)';
  const row = [active ? 1 : 0, text || null, minutes, minutes ?? 0, me];
  return commit(
    { actorId: me, action, details: { ...details, switch: key } },
    { from: 'DUAL', where: active ? `NOT ${isOn}` : isOn, params: [key] },
    (event) => [
      sql(
        `INSERT INTO platform_switches (switch_key, is_active, message, expected_end, changed_by, changed_at)
         SELECT ?, ?, ?, IF(? IS NULL, NULL, UTC_TIMESTAMP(3) + INTERVAL ? MINUTE), ?, UTC_TIMESTAMP(3) FROM DUAL WHERE ${APPLIED}
           ON DUPLICATE KEY UPDATE is_active = ?, message = ?, expected_end = IF(? IS NULL, NULL, UTC_TIMESTAMP(3) + INTERVAL ? MINUTE), changed_by = ?, changed_at = UTC_TIMESTAMP(3)`,
        [key, ...row, event, ...row],
      ),
    ],
  );
}

export async function startMaintenance(input: unknown): Promise<Result> {
  const schema = z.object({ message, minutes: z.enum(['', '15', '30', '60', '120', '240', '480']), reason }).strict();
  return run({ permission: 'service.manage', sensitive: true, schema }, input, async (me, data) => {
    const done = await flip(me.userId, MAINTENANCE, true, 'platform.service.maintenance_started', { reason: data.reason }, data.message, data.minutes ? Number(data.minutes) : null);
    if (!done) throw new Refused('Maintenance mode is already on.');
    await alertTeam('maintenance');
    return { message: 'Maintenance mode is on. It reaches everyone within a minute.' };
  });
}

export async function endMaintenance(input: unknown): Promise<Result> {
  return run({ permission: 'service.manage', sensitive: true, schema: z.object({}).strict() }, input, async (me) => {
    if (!(await flip(me.userId, MAINTENANCE, false, 'platform.service.maintenance_ended', {}))) throw new Refused('Maintenance mode is already off.');
    return { message: 'LessonCloud is open again. Open pages come back within a minute.' };
  });
}

export async function pauseFeature(input: unknown): Promise<Result> {
  const schema = z.object({ feature, message, reason }).strict();
  return run({ permission: 'service.manage', sensitive: true, schema }, input, async (me, data) => {
    if (!(await flip(me.userId, data.feature, true, 'platform.service.feature_paused', { reason: data.reason }, data.message))) throw new Refused('This is already paused.');
    return { message: `${FEATURES[data.feature].label}: paused. It reaches everyone within a minute.` };
  });
}

export async function resumeFeature(input: unknown): Promise<Result> {
  return run({ permission: 'service.manage', sensitive: true, schema: z.object({ feature }).strict() }, input, async (me, data) => {
    if (!(await flip(me.userId, data.feature, false, 'platform.service.feature_resumed', {}))) throw new Refused('This is already on.');
    return { message: `${FEATURES[data.feature].label}: on again.` };
  });
}
