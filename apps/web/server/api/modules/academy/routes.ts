import { academyOrigin, canEmail, sendTemplateEmail } from '../../lib/emails';
import { randomInt, randomUUID } from 'node:crypto';
import { decided } from '@lessoncloud/db/academy-decisions';
import { gatewayQuery } from '@lessoncloud/db/db-gateway';
import type { AuthPrincipal } from '@lessoncloud/types';
import { z } from 'zod';
import {
  WORKSHOP_REWARD,
  answerError,
  dayTwo,
  frames,
  pathway,
  type Profile,
  type Roster,
  WORKSHOP_FORMATS,
  type WorkshopFormat,
} from '../../../../../../packages/types/src/academy';
import type { ApiApp } from '../../lib/router';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../lib/errors';
import { HEAD } from '../../lib/credit-ledger';
import type { GatewayStatement } from '@lessoncloud/db/db-gateway';
import { parseBody } from '../../lib/http';
import type { ApiEnv } from '../../env';

const dateText = (value: string | null | undefined) =>
  value ? new Date(value + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '';
const datesText = (from: string | null | undefined, to: string | null | undefined) =>
  !from ? '' : !to || to === from ? dateText(from) : `${dateText(from)} – ${dateText(to)}`;

/** Everyone in a cancelled workshop sees that it is, wherever its name shows. */
const CANCELLED = decided('cancelled', 'w.id');
const TITLE = `CONCAT(w.title,IF(${CANCELLED},' (cancelled)',''))`;

/** What a workshop email says about the workshop. */
async function workshopFacts(workshopId: string) {
  const [found] = await gatewayQuery([
    {
      sql: `SELECT w.title, w.code, w.host_id, u.full_name, w.institution, w.city, w.country,
          DATE_FORMAT(w.starts_on,'%Y-%m-%d'), DATE_FORMAT(w.ends_on,'%Y-%m-%d'), w.meeting_link
        FROM academy_workshops w JOIN users u ON u.id = w.host_id WHERE w.id = ?`,
      params: [workshopId],
    },
  ]);
  const row = found?.rows?.[0] as (string | null)[] | undefined;
  if (!row) return null;
  const [name, code, hostId, hostName, institution, city, country, from, to, meeting] = row;
  const academy = academyOrigin();
  return {
    hostId: hostId!,
    values: {
      workshopName: name ?? 'your workshop',
      workshopCode: code ?? '',
      hostName: hostName ?? 'your host',
      place: [institution, [city, country].filter(Boolean).join(', ')].filter(Boolean).join(' · '),
      dates: datesText(from, to),
      meetingUrl: meeting ?? '',
      joinUrl: `${academy}/workshops?code=${code}&join=1`,
      workshopUrl: `${academy}/workshops`,
    },
  };
}

const id = z.string().uuid();
const actions = z.discriminatedUnion('action', [
  z.object({ action: z.literal('complete'), id, attendee: id }),
  z.object({
      action: z.literal('create'),
      name: z.string().trim().min(3).max(100),
      institution: z.string().trim().min(2).max(160),
      venue: z.string().trim().max(200).default(''),
      city: z.string().trim().min(2).max(100),
      country: z.string().trim().min(2).max(80),
      from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      format: z.enum(WORKSHOP_FORMATS),
      expected: z.number().int().min(1).max(5000).nullable().default(null),
      meeting: z
        .string()
        .trim()
        .max(300)
        .refine((v) => v === '' || /^https:\/\/\S+$/i.test(v), 'Meeting link must start with https://')
        .default(''),
    }),
  z.object({
    action: z.literal('join'),
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{6}$/),
  }),
  z.object({ action: z.literal('manage'), id, command: z.enum(['day2', 'open', 'close']) }),
  z.object({
    action: z.literal('save'),
    id,
    index: z
      .number()
      .int()
      .min(0)
      .max(frames.length - 1),
    pathway: z.literal(pathway),
    answer: z.object({
      text: z.array(z.string().trim().max(1200)).max(8),
      values: z.array(z.string().max(120)).max(8),
      checked: z.array(z.boolean()).max(8),
    }),
  }),
]);

function signed(p: AuthPrincipal) {
  if (p.authMethod !== 'jwt' || p.readOnly) throw new ForbiddenError();
}

async function available() {
  const [r] = await gatewayQuery([
    {
      sql: `SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()
    AND table_name IN ('academy_workshops','academy_progress')`,
    },
  ]);
  return Number(r?.rows?.[0]?.[0]) === 2;
}

async function hostAccess(p: AuthPrincipal) {
  const [result] = await gatewayQuery([
    {
      sql: `SELECT
 EXISTS(SELECT 1 FROM pioneers WHERE user_id=? AND status='approved'),
 EXISTS(SELECT 1 FROM platform_access WHERE user_id=? AND role='PlatformAdmin' AND revoked_at IS NULL),
 (SELECT ${decided('stopped', 'u.id')} FROM users u WHERE u.id=?)`,
      params: [p.userId, p.userId, p.userId],
    },
  ]);
  const [member, admin, stopped] = result?.rows?.[0] ?? [];
  // An administrator can stop someone from hosting, whatever else allows it.
  if (Number(stopped) === 1) return { pioneer: false, trainer: false };
  const pioneer = Number(member) === 1;
  return {
    pioneer,
    trainer:
      pioneer ||
      Number(admin) === 1 ||
      !!process.env.ACADEMY_TRAINER_IDS?.split(',').some((v) => v.trim() === p.userId),
  };
}

// Lock the host before reading the balance, as in postCredits. Only a newly issued
// certificate can qualify. The ledger's unique (user_id,event_key) covers the whole run.
async function finish(id: string, certificate: string, write: GatewayStatement) {
  const key = 'workshop-reward:' + id;
  const [, saved, reward] = await gatewayQuery(
    [
      {
        sql: `SELECT u.id FROM academy_workshops w JOIN users u ON u.id=w.host_id
 WHERE w.id=? AND w.pathway=? FOR UPDATE`,
        params: [id, pathway],
      },
      write,
      {
        sql: `INSERT IGNORE INTO credit_transactions (user_id,event_key,event_type,delta,balance_after)
 SELECT u.id,?,'grant',?,${HEAD}+? FROM academy_workshops w
 JOIN users u ON u.id=w.host_id AND u.status='active'
 JOIN pioneers pi ON pi.user_id=u.id AND pi.status='approved'
 JOIN academy_progress a ON a.workshop_id=w.id AND a.user_id<>w.host_id
 WHERE w.id=? AND w.pathway=? AND w.day_no=2 AND a.certificate_id=? AND a.completed_at IS NOT NULL`,
        params: [key, WORKSHOP_REWARD, WORKSHOP_REWARD, id, pathway, certificate],
      },
      {
        sql: `UPDATE users u JOIN academy_workshops w ON w.host_id=u.id
 JOIN academy_progress a ON a.workshop_id=w.id AND a.certificate_id=?
 JOIN credit_transactions c ON c.user_id=u.id AND c.event_key=?
 SET u.learning_profile=JSON_SET(COALESCE(u.learning_profile,JSON_OBJECT()),'$.freeCredits',${HEAD})
 WHERE w.id=?`,
        params: [certificate, key, id],
      },
    ],
    { transaction: true },
  );
  if (!saved?.affectedRows)
    throw new ConflictError(
      'Check the attendee, workshop and Day 2 access. Refresh to see current progress.',
    );
  return Boolean(reward?.affectedRows);
}

/** The certificate email to the attendee, and the reward email to the host when it was paid. */
async function emailCompletion(env: ApiEnv, workshopId: string, attendeeId: string, certificate: string, rewarded: boolean) {
  if (!canEmail(env)) return;
  const facts = await workshopFacts(workshopId);
  if (!facts) return;
  await sendTemplateEmail(env, 'workshop_certificate', { userId: attendeeId }, {
    ...facts.values,
    certificateUrl: `${academyOrigin()}/credentials/${certificate}`,
  });
  if (rewarded)
    await sendTemplateEmail(env, 'workshop_reward', { userId: facts.hostId }, {
      ...facts.values,
      credits: WORKSHOP_REWARD.toLocaleString('en-US'),
    });
}

async function profile(p: AuthPrincipal): Promise<Profile> {
  signed(p);
  if (!(await available())) return { ready: false, trainer: false, pioneer: false, courses: [], hosted: [] };
  const { trainer: canHost, pioneer } = await hostAccess(p);
  const [courses, roster] = await gatewayQuery([
    {
      sql: `SELECT w.id,${TITLE},w.day_no,CAST(a.records AS CHAR),a.certificate_id,
        DATE_FORMAT(a.completed_at,'%Y-%m-%d')
      FROM academy_progress a JOIN academy_workshops w ON w.id=a.workshop_id
      WHERE a.user_id=? AND w.pathway=? ORDER BY a.updated_at DESC`,
      params: [p.userId, pathway],
    },
    ...(canHost
      ? [
          {
            sql: `SELECT w.id,${TITLE},w.code,w.day_no,w.accepting,u.full_name,
      DATE_FORMAT(a.joined_at,'%Y-%m-%d %H:%i'),DATE_FORMAT(a.updated_at,'%Y-%m-%d %H:%i'),
      JSON_LENGTH(a.records),DATE_FORMAT(a.completed_at,'%Y-%m-%d %H:%i'),a.user_id,
      EXISTS(SELECT 1 FROM credit_transactions c WHERE c.user_id=w.host_id AND c.event_key=CONCAT('workshop-reward:',w.id)),
      w.institution,w.venue,w.city,w.country,DATE_FORMAT(w.starts_on,'%Y-%m-%d'),DATE_FORMAT(w.ends_on,'%Y-%m-%d'),
      w.format,w.expected_attendees,w.meeting_link
      FROM academy_workshops w LEFT JOIN academy_progress a ON a.workshop_id=w.id
      LEFT JOIN users u ON u.id=a.user_id WHERE w.host_id=? AND w.pathway=?
      ORDER BY w.created_at DESC,a.joined_at`,
            params: [p.userId, pathway],
          },
        ]
      : []),
  ]);
  const runs = new Map<string, Roster>();
  for (const [
    key,
    title,
    code,
    day,
    open,
    name,
    joined,
    updated,
    count,
    completed,
    attendee,
    rewarded,
    institution,
    venue,
    city,
    country,
    from,
    to,
    format,
    expected,
    meeting,
  ] of roster?.rows ?? []) {
    const id = String(key);
    if (!runs.has(id))
      runs.set(id, {
        id,
        name: String(title),
        details:
          city && from
            ? {
                institution: String(institution ?? ''),
                venue: String(venue ?? ''),
                city: String(city),
                country: String(country ?? ''),
                from: String(from),
                to: String(to ?? from),
                format: (WORKSHOP_FORMATS as readonly string[]).includes(String(format))
                  ? (String(format) as WorkshopFormat)
                  : 'in_person',
                expected: expected == null ? null : Number(expected),
                meeting: meeting ? String(meeting) : null,
              }
            : null,
        code: String(code),
        day: Number(day),
        open: !!Number(open),
        rewarded: Number(rewarded) === 1,
        attendees: [],
      });
    if (joined)
      runs
        .get(id)!
        .attendees.push({
          id: String(attendee),
          name: String(name),
          joined: String(joined),
          updated: String(updated),
          count: Number(count),
          completed: completed ? String(completed) : null,
        });
  }
  return {
    ready: true,
    trainer: canHost,
    pioneer,
    hosted: [...runs.values()],
    courses: (courses?.rows ?? []).map(([id, name, day, records, cert, date]) => ({
      id: String(id),
      name: String(name),
      day: Number(day),
      records: JSON.parse(String(records)),
      certificate: cert ? String(cert) : null,
      completed: date ? String(date) : null,
    })),
  };
}

export async function academyRoutes(app: ApiApp, { env }: { env: ApiEnv }) {
  const auth = { preHandler: app.authenticate };
  app.get('/academy/profile', auth, async (req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    return profile(req.principal!);
  });
  app.post(
    '/academy/workshops',
    { ...auth, config: { rateLimit: { max: 60, timeWindow: '1 minute' } } },
    async (req, reply) => {
      reply.header('Cache-Control', 'no-store');
      const p = req.principal!;
      signed(p);
      const input = parseBody(actions, req.body);
      if (!(await available())) throw new ConflictError('Workshop registration is awaiting setup.');
      if (input.action === 'create' || input.action === 'manage' || input.action === 'complete') {
        if (!(await hostAccess(p)).trainer) throw new ForbiddenError();
        if (input.action === 'complete') {
          const certificate = randomUUID();
          const rewarded = await finish(input.id, certificate, {
            sql: `UPDATE academy_progress a JOIN academy_workshops w ON w.id=a.workshop_id
              JOIN users u ON u.id=a.user_id AND u.status='active'
              SET a.certificate_id=?,a.recipient=u.full_name,a.completed_at=UTC_TIMESTAMP(3),a.updated_at=UTC_TIMESTAMP(3)
              WHERE w.id=? AND w.host_id=? AND w.pathway=? AND w.day_no=2
              AND a.user_id=? AND a.user_id<>w.host_id AND a.certificate_id IS NULL AND NOT ${CANCELLED}`,
            params: [certificate, input.id, p.userId, pathway, input.attendee],
          });
          await emailCompletion(env, input.id, input.attendee, certificate, rewarded);
          return { id: input.id };
        }
        if (input.action === 'create') {
          if (input.to < input.from) throw new ValidationError('The end date must be on or after the start date');
          const key = randomUUID();
          for (let attempt = 0; attempt < 5; attempt++) {
            const code = Array.from({ length: 6 }, () => randomInt(36).toString(36))
              .join('')
              .toUpperCase();
            const [insert] = await gatewayQuery([
              {
                sql: `INSERT IGNORE INTO academy_workshops
                  (id,host_id,title,pathway,code,institution,venue,city,country,starts_on,ends_on,format,expected_attendees,meeting_link)
                  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
                params: [
                  key,
                  p.userId,
                  input.name,
                  pathway,
                  code,
                  input.institution,
                  input.venue || null,
                  input.city,
                  input.country,
                  input.from,
                  input.to,
                  input.format,
                  input.expected,
                  input.format === 'in_person' ? null : input.meeting || null,
                ],
              },
            ]);
            if (insert?.affectedRows === 1) {
              const facts = canEmail(env) ? await workshopFacts(key) : null;
              const emailed = facts
                ? await sendTemplateEmail(env, 'workshop_created', { userId: p.userId }, facts.values)
                : false;
              return { id: key, code, emailed };
            }
          }
          throw new ConflictError('Could not reserve a workshop code. Please try again.');
        }
        const update = { day2: 'day_no=2', open: 'accepting=1', close: 'accepting=0' }[input.command];
        const [r] = await gatewayQuery([
          {
            sql: `UPDATE academy_workshops w SET w.${update} WHERE w.id=? AND w.host_id=? AND w.pathway=? AND NOT ${CANCELLED}`,
            params: [input.id, p.userId, pathway],
          },
        ]);
        if (!r?.affectedRows) throw new ConflictError('Refresh the workshop to check its current state.');
        if (input.command === 'day2' && canEmail(env)) {
          const [people] = await gatewayQuery([
            {
              sql: `SELECT a.user_id FROM academy_progress a JOIN academy_workshops w ON w.id = a.workshop_id
                WHERE a.workshop_id = ? AND a.user_id <> w.host_id AND a.certificate_id IS NULL`,
              params: [input.id],
            },
          ]);
          const facts = await workshopFacts(input.id);
          if (facts)
            for (const [userId] of (people?.rows ?? []) as string[][])
              await sendTemplateEmail(env, 'workshop_day2', { userId: userId! }, facts.values);
        }
        return { id: input.id };
      }
      if (input.action === 'join') {
        const [joined, found] = await gatewayQuery(
          [
            {
              sql: `INSERT IGNORE INTO academy_progress (workshop_id,user_id,records)
          SELECT w.id,?,JSON_ARRAY() FROM academy_workshops w WHERE w.code=? AND w.pathway=? AND w.accepting=1 AND w.host_id<>? AND NOT ${CANCELLED}`,
              params: [p.userId, input.code, pathway, p.userId],
            },
            {
              sql: `SELECT w.id FROM academy_workshops w JOIN academy_progress a ON a.workshop_id=w.id
          WHERE w.code=? AND w.pathway=? AND a.user_id=?`,
              params: [input.code, pathway, p.userId],
            },
          ],
          { transaction: true },
        );
        const key = found?.rows?.[0]?.[0];
        if (!key)
          throw new ValidationError(
            'Check the code with your trainer. Registration may be closed. Hosts can use Preview.',
          );
        if (joined?.affectedRows && canEmail(env)) {
          const facts = await workshopFacts(String(key));
          if (facts) await sendTemplateEmail(env, 'workshop_joined', { userId: p.userId }, facts.values);
        }
        return { id: String(key) };
      }
      const error = answerError(frames[input.index]!, input.answer);
      if (error) throw new ValidationError(error);
      const final = input.index === frames.length - 1;
      // Compare and append atomically. A retry cannot duplicate a step or replace a credential.
      const certificate = final ? randomUUID() : null;
      const write: GatewayStatement = {
        sql: `UPDATE academy_progress a JOIN academy_workshops w ON w.id=a.workshop_id
        JOIN users u ON u.id=a.user_id
        SET a.records=JSON_ARRAY_APPEND(a.records,'$',CAST(? AS JSON)),a.updated_at=UTC_TIMESTAMP(3)
        ${final ? ',a.certificate_id=?,a.recipient=u.full_name,a.completed_at=UTC_TIMESTAMP(3)' : ''}
        WHERE a.workshop_id=? AND a.user_id=? AND u.tenant_id=? AND u.status='active'
        AND w.pathway=? AND w.day_no>=? AND JSON_LENGTH(a.records)=? AND a.certificate_id IS NULL AND NOT ${CANCELLED}`,
        params: [
          JSON.stringify({ ...input.answer, saved: new Date().toISOString() }),
          ...(certificate ? [certificate] : []),
          input.id,
          p.userId,
          p.tenantId,
          pathway,
          input.index + 1 >= dayTwo ? 2 : 1,
          input.index,
        ],
      };
      if (certificate) await emailCompletion(env, input.id, p.userId, certificate, await finish(input.id, certificate, write));
      else {
        const [saved] = await gatewayQuery([write]);
        if (!saved?.affectedRows)
          throw new ConflictError(
            'Your progress changed, Day 2 is locked or the workshop was cancelled. Refresh your profile to resume.',
          );
      }
      return { id: input.id, certificate };
    },
  );
  app.get('/academy/credentials/:id', async (req, reply) => {
    reply.header('Cache-Control', 'no-store');
    const input = parseBody(z.object({ id }), req.params);
    if (!(await available())) throw new NotFoundError('Certificate');
    const [r] = await gatewayQuery([
      {
        sql: `SELECT a.recipient,DATE_FORMAT(a.completed_at,'%Y-%m-%d'),w.pathway,${decided('withdrawn', 'a.certificate_id')}
      FROM academy_progress a JOIN academy_workshops w ON w.id=a.workshop_id
      WHERE a.certificate_id=? AND a.completed_at IS NOT NULL AND w.pathway=?`,
        params: [input.id, pathway],
      },
    ]);
    const row = r?.rows?.[0];
    if (!row) throw new NotFoundError('Certificate');
    // Says so, rather than "not found", to whoever was given the link. Without the person's name.
    if (Number(row[3]) === 1) return { withdrawn: true };
    return { name: row[0], date: row[1], pathway: row[2] };
  });
}
