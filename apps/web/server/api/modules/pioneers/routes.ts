/**
 * LessonCloud Pioneers (see apps/web/lib/pioneers.ts for the rules).
 *
 *   GET  /api/v1/pioneers/me        status, teaching profile and what's left before applying
 *   PUT  /api/v1/pioneers/profile   save the teaching profile (Pioneer Passport)
 *   POST /api/v1/pioneers/apply     apply, once the basics are answered and a lesson is on Discover
 *   GET  /api/v1/pioneers/circle    the Pioneer Circle, for approved Pioneers only
 *
 * Approval happens in the admin app. The daily job calls `pioneerUpkeep` (below).
 */
import { processEmailEnv, sendTemplateEmail } from '../../lib/emails';
import { recordAudit, withTenant } from '@lessoncloud/db';
import { gatewayQuery, type GatewayParam } from '@lessoncloud/db/db-gateway';
import type { AuthPrincipal } from '@lessoncloud/types';
import type { ApiApp } from '@/server/api/lib/router';
import {
  PASSPORT_REWARD,
  PIONEER_FLAG_DAYS,
  PIONEER_REMOVE_DAYS,
  applySchema,
  basicsDone,
  passportDone,
  teachingProfileSchema,
  type PioneerMe,
  type PioneerStatus,
  type TeachingProfile,
} from '../../../../lib/pioneers';
import { postCredits } from '../../lib/credit-ledger';
import { ConflictError, ForbiddenError } from '../../lib/errors';
import { parseBody } from '../../lib/http';

type Who = { userId: string; tenantId: string };

/** Keep PROFILE_SIZE equal to the number of columns listed here. */
const PROFILE_COLUMNS = `p.role, p.country, p.region, p.city, p.school, p.board, p.board_other, p.grades,
  p.subjects, p.class_size, p.sections, p.languages, p.years_teaching, p.devices, p.internet,
  p.heard_from, p.research_opt_in, p.institution`;
const PROFILE_SIZE = PROFILE_COLUMNS.split(',').length;

const list = (v: unknown): string[] => {
  if (Array.isArray(v)) return v.map(String);
  if (typeof v === 'string' && v) {
    try {
      const parsed = JSON.parse(v);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }
  return [];
};
const opt = (v: unknown) => (v === null || v === undefined || v === '' ? null : String(v));
const iso = (v: unknown) => (v ? new Date(`${String(v).replace(' ', 'T')}Z`).toISOString() : null);

function profileOf(row: unknown[] | undefined): TeachingProfile {
  if (!row) return {};
  const [role, country, region, city, school, board, boardOther, grades, subjects, classSize, sections,
    languages, yearsTeaching, devices, internet, heardFrom, researchOptIn, institution] = row;
  return {
    role: opt(role) as TeachingProfile['role'],
    institution: opt(institution) as TeachingProfile['institution'],
    country: opt(country) as TeachingProfile['country'],
    region: opt(region),
    city: opt(city),
    school: opt(school),
    board: opt(board) as TeachingProfile['board'],
    boardOther: opt(boardOther),
    grades: list(grades) as TeachingProfile['grades'],
    subjects: list(subjects) as TeachingProfile['subjects'],
    classSize: opt(classSize) as TeachingProfile['classSize'],
    sections: sections === null || sections === undefined ? null : Number(sections),
    languages: list(languages) as TeachingProfile['languages'],
    yearsTeaching: opt(yearsTeaching) as TeachingProfile['yearsTeaching'],
    devices: list(devices) as TeachingProfile['devices'],
    internet: opt(internet) as TeachingProfile['internet'],
    heardFrom: opt(heardFrom) as TeachingProfile['heardFrom'],
    researchOptIn: Number(researchOptIn ?? 0) === 1,
  };
}

/** Lessons of this author that are public on Discover now. */
const PUBLIC_LESSONS = `(SELECT COUNT(DISTINCT r.plan_id) FROM lesson_plan_releases r
  WHERE r.owner_id = u.id AND r.tenant_id = u.tenant_id AND r.reviewed = 1 AND r.visibility = 'public')`;

export async function pioneerMe({ userId, tenantId }: Who): Promise<PioneerMe> {
  const [r] = await gatewayQuery([
    {
      sql: `SELECT ${PROFILE_COLUMNS}, pi.status, pi.number, pi.applied_at, pi.decided_at, pi.decision_note,
          pi.plus_until, pi.flagged_at, ${PUBLIC_LESSONS},
          EXISTS (SELECT 1 FROM credit_transactions c WHERE c.user_id = u.id
            AND c.event_key = CONCAT('passport-reward:', u.id))
        FROM users u
        LEFT JOIN teacher_profiles p ON p.user_id = u.id
        LEFT JOIN pioneers pi ON pi.user_id = u.id
        WHERE u.id = ? AND u.tenant_id = ?`,
      params: [userId, tenantId],
    },
  ]);
  const row = (r?.rows?.[0] ?? []) as unknown[];
  const profile = profileOf(row.slice(0, PROFILE_SIZE));
  const [status, number, appliedAt, decidedAt, note, plusUntil, flaggedAt, publicLessons, rewarded] = row.slice(PROFILE_SIZE);
  const basics = basicsDone(profile);
  const st = (opt(status) ?? 'none') as PioneerStatus;
  const lessons = Number(publicLessons ?? 0);
  return {
    status: st,
    number: number === null || number === undefined ? null : Number(number),
    appliedAt: iso(appliedAt),
    decidedAt: iso(decidedAt),
    decisionNote: opt(note),
    plusUntil: iso(plusUntil),
    flagged: !!flaggedAt,
    profile,
    basicsDone: basics,
    passportDone: passportDone(profile),
    passportRewarded: Number(rewarded ?? 0) === 1,
    publicLessons: lessons,
    // Declined or removed members may apply again.
    canApply: basics && lessons > 0 && (st === 'none' || st === 'declined' || st === 'removed'),
  };
}

/** An approved Pioneer was here: note it, and clear an inactivity flag. */
async function noteActivity({ userId }: Who) {
  await gatewayQuery([
    {
      sql: `UPDATE pioneers SET last_active_at = UTC_TIMESTAMP(3), flagged_at = NULL
        WHERE user_id = ? AND status = 'approved'
          AND (last_active_at IS NULL OR last_active_at < UTC_TIMESTAMP(3) - INTERVAL 1 HOUR)`,
      params: [userId],
    },
  ]).catch(() => undefined);
}

const json = (v: unknown) => (v === undefined ? null : JSON.stringify(v));

async function saveProfile(p: AuthPrincipal, input: TeachingProfile) {
  const before = await pioneerMe(p);
  // A partial save keeps what isn't sent.
  const next: TeachingProfile = { ...before.profile, ...input };
  if (next.board !== 'other') next.boardOther = null;
  const basics = basicsDone(next),
    passport = passportDone(next);
  const values: GatewayParam[] = [
    next.role ?? null,
    next.country ?? null,
    next.region || null,
    next.city || null,
    next.school || null,
    next.board ?? null,
    next.boardOther || null,
    json(next.grades ?? []),
    json(next.subjects ?? []),
    next.classSize ?? null,
    next.sections ?? null,
    json(next.languages ?? []),
    next.yearsTeaching ?? null,
    json(next.devices ?? []),
    next.internet ?? null,
    next.heardFrom ?? null,
    next.researchOptIn ? 1 : 0,
    next.institution ?? null,
  ];
  await gatewayQuery([
    {
      sql: `INSERT INTO teacher_profiles (user_id, role, country, region, city, school, board, board_other,
          grades, subjects, class_size, sections, languages, years_teaching, devices, internet, heard_from,
          research_opt_in, institution, basics_done_at, passport_done_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
          ${basics ? 'UTC_TIMESTAMP(3)' : 'NULL'}, ${passport ? 'UTC_TIMESTAMP(3)' : 'NULL'})
        ON DUPLICATE KEY UPDATE role = VALUES(role), country = VALUES(country), region = VALUES(region),
          city = VALUES(city), school = VALUES(school), board = VALUES(board), board_other = VALUES(board_other),
          grades = VALUES(grades), subjects = VALUES(subjects), class_size = VALUES(class_size),
          sections = VALUES(sections), languages = VALUES(languages), years_teaching = VALUES(years_teaching),
          devices = VALUES(devices), internet = VALUES(internet), heard_from = VALUES(heard_from),
          research_opt_in = VALUES(research_opt_in), institution = VALUES(institution),
          basics_done_at = ${basics ? 'COALESCE(basics_done_at, UTC_TIMESTAMP(3))' : 'NULL'},
          passport_done_at = ${passport ? 'COALESCE(passport_done_at, UTC_TIMESTAMP(3))' : 'NULL'}`,
      params: [p.userId, ...values],
    },
  ]);
  // The Passport reward is paid once per person, ever (the ledger key is unique).
  let rewarded = 0;
  if (passport && !before.passportRewarded && p.authMethod === 'jwt' && !p.readOnly)
    if (await postCredits(p, `passport-reward:${p.userId}`, 'grant', PASSPORT_REWARD)) {
      rewarded = PASSPORT_REWARD;
      await withTenant(p.tenantId, (db) =>
        db.notification.create({
          data: {
            tenantId: p.tenantId,
            userId: p.userId,
            type: 'pioneer.passport_reward',
            payload: {
              title: 'Your Pioneer Passport is complete',
              body: `Thank you for telling us about your classroom. ${PASSPORT_REWARD.toLocaleString('en')} credits are in your balance.`,
              href: '/workspace/pioneers',
            },
          },
        }),
      );
      await sendTemplateEmail(processEmailEnv(), 'passport_reward', { userId: p.userId }, {
        credits: PASSPORT_REWARD.toLocaleString('en-US'),
      });
    }
  return { ...(await pioneerMe(p)), rewarded };
}

export async function pioneerRoutes(app: ApiApp): Promise<void> {
  const auth = { preHandler: app.authenticate };

  app.get('/pioneers/me', auth, async (request, reply) => {
    const p = request.principal!;
    reply.header('Cache-Control', 'private, no-store');
    const me = await pioneerMe(p);
    if (me.status === 'approved' && !p.readOnly) await noteActivity(p);
    return me;
  });

  app.put(
    '/pioneers/profile',
    { preHandler: app.authenticate, config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (request) => {
      const p = request.principal!;
      if (p.authMethod !== 'jwt' || p.readOnly) throw new ForbiddenError();
      return saveProfile(p, parseBody(teachingProfileSchema, request.body));
    },
  );

  app.post(
    '/pioneers/apply',
    { preHandler: app.authenticate, config: { rateLimit: { max: 5, timeWindow: '1 minute' } } },
    async (request) => {
      const p = request.principal!;
      if (p.authMethod !== 'jwt' || p.readOnly) throw new ForbiddenError();
      const input = parseBody(applySchema, request.body);
      const me = await pioneerMe(p);
      if (me.status === 'applied') throw new ConflictError('Your application is already with us.');
      if (me.status === 'approved') throw new ConflictError('You are already a Pioneer.');
      if (!me.basicsDone) throw new ConflictError('Answer the teaching profile questions first.');
      if (!me.publicLessons) throw new ConflictError('Publish at least one lesson to Discover first.');
      await gatewayQuery([
        {
          sql: `INSERT INTO pioneers (user_id, status, motivation, agreed_feedback, applied_at)
            VALUES (?, 'applied', ?, 1, UTC_TIMESTAMP(3))
            ON DUPLICATE KEY UPDATE status = IF(status IN ('declined', 'removed'), 'applied', status),
              motivation = IF(status = 'applied', VALUES(motivation), motivation),
              applied_at = IF(status = 'applied', UTC_TIMESTAMP(3), applied_at),
              decided_at = IF(status = 'applied', NULL, decided_at),
              decision_note = IF(status = 'applied', NULL, decision_note)`,
          params: [p.userId, input.motivation],
        },
      ]);
      await withTenant(p.tenantId, (db) =>
        recordAudit({ action: 'pioneer.applied', entityType: 'user', entityId: p.userId, actorId: p.userId }, db),
      );
      await sendTemplateEmail(processEmailEnv(), 'pioneer_applied', { userId: p.userId });
      return pioneerMe(p);
    },
  );

  app.get('/pioneers/circle', auth, async (request, reply) => {
    const p = request.principal!;
    reply.header('Cache-Control', 'private, no-store');
    const me = await pioneerMe(p);
    if (me.status !== 'approved') throw new ForbiddenError('The Pioneer Circle is for approved Pioneers.');
    const [stats, roster, impact] = await gatewayQuery([
      {
        sql: `SELECT COUNT(*), COUNT(DISTINCT CONCAT(COALESCE(tp.country, ''), ':', LOWER(COALESCE(tp.city, '')))),
            COUNT(DISTINCT tp.country)
          FROM pioneers pi LEFT JOIN teacher_profiles tp ON tp.user_id = pi.user_id WHERE pi.status = 'approved'`,
      },
      // First names and cities only: enough to feel the community, nothing more.
      {
        sql: `SELECT pi.number, SUBSTRING_INDEX(TRIM(u.full_name), ' ', 1), tp.city, tp.country
          FROM pioneers pi JOIN users u ON u.id = pi.user_id LEFT JOIN teacher_profiles tp ON tp.user_id = pi.user_id
          WHERE pi.status = 'approved' ORDER BY pi.number LIMIT 60`,
      },
      {
        sql: `SELECT ${PUBLIC_LESSONS},
            (SELECT COUNT(DISTINCT s.owner_id) FROM lesson_studies s JOIN lesson_plan_releases r ON r.id = s.release_id
              WHERE r.owner_id = u.id AND r.tenant_id = u.tenant_id AND r.reviewed = 1 AND s.owner_id <> u.id),
            (SELECT COALESCE(SUM(c.delta), 0) FROM credit_transactions c WHERE c.user_id = u.id
              AND (c.event_key LIKE 'refill:%' OR c.event_key LIKE 'takeback:%')),
            DATE_FORMAT(pi.decided_at, '%Y-%m-%dT%H:%i:%s.000Z')
          FROM users u JOIN pioneers pi ON pi.user_id = u.id WHERE u.id = ? AND u.tenant_id = ?`,
        params: [p.userId, p.tenantId],
      },
    ]);
    const [count, places, countries] = (stats?.rows?.[0] ?? []) as unknown[];
    const [lessons, learners, refilled, since] = (impact?.rows?.[0] ?? []) as unknown[];
    return {
      me,
      since: opt(since),
      circle: { pioneers: Number(count ?? 0), places: Number(places ?? 0), countries: Number(countries ?? 0) },
      roster: ((roster?.rows ?? []) as unknown[][]).map(([number, name, city, country]) => ({
        number: Number(number),
        name: opt(name) ?? 'Pioneer',
        city: opt(city),
        country: opt(country),
        you: Number(number) === me.number,
      })),
      impact: { lessons: Number(lessons ?? 0), learners: Number(learners ?? 0), refilled: Number(refilled ?? 0) },
    };
  });
}

/**
 * The daily job: end free Plus that ran out, flag Pioneers inactive for PIONEER_FLAG_DAYS (with a
 * reminder), and remove those still inactive PIONEER_REMOVE_DAYS after being flagged.
 */
export async function pioneerUpkeep() {
  // Who is about to be flagged or removed, so they can be emailed once the changes are made.
  const [toFlag, toRemove] = await gatewayQuery([
    {
      sql: `SELECT pi.user_id FROM pioneers pi JOIN users u ON u.id = pi.user_id AND u.status = 'active'
        WHERE pi.status = 'approved' AND pi.flagged_at IS NULL
          AND COALESCE(pi.last_active_at, pi.decided_at) < UTC_TIMESTAMP(3) - INTERVAL ${PIONEER_FLAG_DAYS} DAY`,
    },
    {
      sql: `SELECT user_id FROM pioneers
        WHERE status = 'approved' AND flagged_at < UTC_TIMESTAMP(3) - INTERVAL ${PIONEER_REMOVE_DAYS} DAY
          AND COALESCE(last_active_at, decided_at) <= flagged_at`,
    },
  ]);
  const [plusEnded, , flagged, removed] = await gatewayQuery([
    {
      sql: `UPDATE subscriptions s JOIN pioneers pi ON pi.user_id = s.user_id
        SET s.plan_code = 'free', s.provider = NULL, s.period_end = NULL
        WHERE s.provider = 'pioneer' AND s.plan_code = 'plus' AND s.period_end < UTC_TIMESTAMP(3)`,
    },
    {
      sql: `INSERT INTO notifications (id, tenant_id, user_id, type, payload, created_at)
        SELECT UUID(), u.tenant_id, u.id, 'pioneer.inactive', JSON_OBJECT(
            'title', 'We miss you in the Pioneer Circle',
            'body', 'Open LessonCloud, or share how things are going, to keep your Pioneer status.',
            'href', '/workspace/pioneers'), UTC_TIMESTAMP(3)
        FROM pioneers pi JOIN users u ON u.id = pi.user_id AND u.status = 'active'
        WHERE pi.status = 'approved' AND pi.flagged_at IS NULL
          AND COALESCE(pi.last_active_at, pi.decided_at) < UTC_TIMESTAMP(3) - INTERVAL ${PIONEER_FLAG_DAYS} DAY`,
    },
    {
      sql: `UPDATE pioneers SET flagged_at = UTC_TIMESTAMP(3)
        WHERE status = 'approved' AND flagged_at IS NULL
          AND COALESCE(last_active_at, decided_at) < UTC_TIMESTAMP(3) - INTERVAL ${PIONEER_FLAG_DAYS} DAY`,
    },
    {
      sql: `UPDATE pioneers SET status = 'removed', decided_at = UTC_TIMESTAMP(3),
          decision_note = 'No activity for ${PIONEER_FLAG_DAYS + PIONEER_REMOVE_DAYS} days.'
        WHERE status = 'approved' AND flagged_at < UTC_TIMESTAMP(3) - INTERVAL ${PIONEER_REMOVE_DAYS} DAY
          AND COALESCE(last_active_at, decided_at) <= flagged_at`,
    },
  ]);
  const mail = processEmailEnv();
  for (const [userId] of (toFlag?.rows ?? []) as string[][])
    await sendTemplateEmail(mail, 'pioneer_inactive', { userId: userId! });
  for (const [userId] of (toRemove?.rows ?? []) as string[][])
    await sendTemplateEmail(mail, 'pioneer_removed', { userId: userId! });
  return {
    plusEnded: plusEnded?.affectedRows ?? 0,
    flagged: flagged?.affectedRows ?? 0,
    removed: removed?.affectedRows ?? 0,
  };
}
