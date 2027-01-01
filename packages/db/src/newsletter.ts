/**
 * The weekly newsletter (`newsletter_*` tables, migration 24).
 *
 * An issue moves through: writing (Leo) → draft (the banner is drawn, an administrator reads it) →
 * approved → sending → sent. Leo's and the picture's work are jobs in the same queue as all other AI
 * work, so nothing waits for them: `advanceIssues` picks up finished jobs whenever it is called, by the
 * web app's scheduled job or by the admin portal's page.
 *
 * Only adults who asked for it get it, and only an issue an administrator approved is sent. Each copy is
 * recorded before it goes out. A copy whose result is unknown stays `sending` and is never sent again.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { prompt } from './ai-prompt-store';
import { gatewayQuery, rowsToObjects, type GatewayParam, type GatewayStatement } from './db-gateway';
import {
  readNewsletter, renderNewsletter,
  type LeavingReason, type NewsletterContent, type NewsletterFacts, type NewsletterLesson,
} from './newsletter-email';
import { MailBusy, type SendNewsletter } from './newsletter-mail';
import { defaultUtc, utcPattern } from './newsletter-time';
import { pausedMessage, switches } from './platform-switches';

const sql = (text: string, params: GatewayParam[] = []): GatewayStatement => ({ sql: text, params });
type Row = Record<string, string | number | null>;
const rows = async (...statements: GatewayStatement[]) => (await gatewayQuery(statements)).map((r) => rowsToObjects<Row>(r));
const parsed = <T>(value: unknown): T | null => (value ? ((typeof value === 'string' ? JSON.parse(value) : value) as T) : null);

let ready = false;
/** False until migration 24 has been run. */
export async function newslettersReady(): Promise<boolean> {
  if (ready) return true;
  const [r] = await gatewayQuery([
    sql(`SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name IN ('newsletter_subscribers', 'newsletter_issues', 'newsletter_sends')`),
  ]);
  return (ready = Number(r?.rows?.[0]?.[0] ?? 0) === 3);
}

let asking = false;
/** False until migration 25 has been run: then nobody is asked why they leave. */
export async function reasonsReady(): Promise<boolean> {
  if (asking) return true;
  const [r] = await gatewayQuery([sql(`SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'newsletter_reasons'`)]);
  return (asking = Number(r?.rows?.[0]?.[0] ?? 0) === 1);
}

// ---------------------------------------------------------------- who gets it

/** Known to be an adult: someone who teaches or manages, or a student who said 18 or older. */
const ADULT = `(JSON_UNQUOTE(JSON_EXTRACT(u.learning_profile, '$.ageGroup')) = '18_plus'
  OR (JSON_EXTRACT(u.learning_profile, '$.guardianConsent') IS NULL
    AND EXISTS (SELECT 1 FROM user_roles ur JOIN roles ro ON ro.id = ur.role_id WHERE ur.user_id = u.id AND ro.name <> 'Learner')))`;
const ELIGIBLE = `u.status = 'active' AND t.status = 'active' AND u.email NOT LIKE '%@example.com' AND u.email NOT LIKE '%.invalid' AND ${ADULT}`;
const READERS = `newsletter_subscribers s JOIN users u ON u.id = s.user_id JOIN tenants t ON t.id = u.tenant_id
  WHERE s.weekly = 1 AND ${ELIGIBLE}`;

/** Null when this account can't be offered the newsletter. */
export async function subscription(userId: string): Promise<{ weekly: boolean } | null> {
  if (!(await newslettersReady())) return null;
  const [found] = await rows(sql(`SELECT COALESCE(s.weekly, 0) AS weekly FROM users u LEFT JOIN newsletter_subscribers s ON s.user_id = u.id WHERE u.id = ? AND u.status = 'active' AND ${ADULT}`, [userId]));
  return found?.[0] ? { weekly: Number(found[0].weekly) === 1 } : null;
}

/** `token` isn't used: unsubscribing needs a signed-in account. The column needs a value.
 * Records someone's own choice. Does nothing for an account that isn't known to belong to an adult. */
export async function subscribe(userId: string, source: 'signup' | 'settings', policyVersion: string): Promise<boolean> {
  if (!(await newslettersReady())) return false;
  const [done] = await gatewayQuery([
    sql(
      `INSERT INTO newsletter_subscribers (user_id, weekly, token, source, policy_version, consented_at)
       SELECT u.id, 1, ?, ?, ?, UTC_TIMESTAMP(3) FROM users u WHERE u.id = ? AND u.status = 'active' AND ${ADULT}
       ON DUPLICATE KEY UPDATE source = IF(newsletter_subscribers.weekly = 1, newsletter_subscribers.source, VALUES(source)),
         policy_version = IF(newsletter_subscribers.weekly = 1, newsletter_subscribers.policy_version, VALUES(policy_version)),
         consented_at = IF(newsletter_subscribers.weekly = 1, newsletter_subscribers.consented_at, VALUES(consented_at)), unsubscribed_at = NULL, weekly = 1`,
      [randomBytes(32).toString('base64url'), source, policyVersion, userId],
    ),
  ]);
  return (done?.affectedRows ?? 0) > 0;
}
/** Covers every account with the same address, so the emails really stop. */
export async function unsubscribe(userId: string): Promise<void> {
  if (!(await newslettersReady())) return;
  await gatewayQuery([
    sql(
      `UPDATE newsletter_subscribers SET weekly = 0, unsubscribed_at = UTC_TIMESTAMP(3) WHERE weekly = 1 AND user_id IN (SELECT o.id FROM users o JOIN users me ON me.email = o.email WHERE me.id = ?)`,
      [userId],
    ),
  ]);
}

/** Keeps why someone left, once they have. A second answer replaces the first. */
export async function saveLeavingReason(userId: string, reason: LeavingReason, note: string): Promise<boolean> {
  if (!(await reasonsReady())) return false;
  const [done] = await gatewayQuery([
    sql(
      `INSERT INTO newsletter_reasons (user_id, reason, note, created_at)
       SELECT s.user_id, ?, ?, UTC_TIMESTAMP(3) FROM newsletter_subscribers s WHERE s.user_id = ? AND s.weekly = 0
       ON DUPLICATE KEY UPDATE reason = VALUES(reason), note = VALUES(note), created_at = VALUES(created_at)`,
      [reason, note || null, userId],
    ),
  ]);
  return (done?.affectedRows ?? 0) > 0;
}

export async function newsletterAudience() {
  const [r] = await rows(sql(`SELECT COUNT(DISTINCT LOWER(u.email)) AS eligible,
    COUNT(DISTINCT IF(s.weekly = 1, LOWER(u.email), NULL)) AS subscribed
    FROM users u JOIN tenants t ON t.id = u.tenant_id LEFT JOIN newsletter_subscribers s ON s.user_id = u.id
    WHERE ${ELIGIBLE}`));
  return { eligible: Number(r?.[0]?.eligible ?? 0), readers: Number(r?.[0]?.subscribed ?? 0) };
}

export async function readerCount(): Promise<number> {
  const [r] = await rows(sql(`SELECT COUNT(DISTINCT LOWER(u.email)) AS n FROM ${READERS}`));
  return Number(r?.[0]?.n ?? 0);
}

// ---------------------------------------------------------------- dates

/** An approved issue that couldn't go out is still sent this long after its time; later it needs a person. */
export const LATE_DAYS = 2;
export { nextMonday } from './newsletter-time';

/** The last audited change is the shared default for Admin and Cron. */
export async function newsletterTime(): Promise<string> {
  const [result] = await rows(sql(`SELECT JSON_UNQUOTE(JSON_EXTRACT(details,'$.utc')) AS utc
    FROM platform_events WHERE action='platform.newsletter.scheduled'
    ORDER BY created_at DESC, id DESC LIMIT 1`));
  const value = String(result?.[0]?.utc ?? '');
  return utcPattern.test(value) ? value : defaultUtc;
}

// The daily preparation run starts on Thursday, independently of the delivery hour.
export const timeToWrite = (now: Date) => [4,5,6,0].includes(now.getUTCDay());
const stamp = (date: Date) => date.toISOString().slice(0, 23).replace('T', ' ');

// ---------------------------------------------------------------- making an issue

const lessonOf = (r: Row | undefined): NewsletterLesson | null => (r ? { id: String(r.id), title: String(r.title), summary: String(r.summary), audience: String(r.audience) } : null);
const LESSON = 'SELECT e.id, e.title, e.summary, e.audience FROM public_lesson_entries e';
export async function publicLessons(limit = 30): Promise<NewsletterLesson[]> {
  const [found] = await rows(sql(`${LESSON} ORDER BY e.created_at DESC LIMIT ${Math.trunc(limit)}`));
  return (found ?? []).map((r) => lessonOf(r)!);
}
/** Null when it isn't public any more. */
export async function publicLesson(id: string | null): Promise<NewsletterLesson | null> {
  return id ? lessonOf((await rows(sql(`${LESSON} WHERE e.id = ?`, [id])))[0]?.[0]) : null;
}

/** AI jobs need a workspace; this work belongs to the platform, so it uses an administrator's. Nobody is charged. */
const OWNER = `SELECT u.tenant_id, u.id FROM platform_access a JOIN users u ON u.id = a.user_id WHERE a.role = 'PlatformAdmin' AND a.revoked_at IS NULL AND u.status = 'active' ORDER BY a.user_id LIMIT 1`;
/** Queues AI work, only if the issue (already changed in the same transaction) points at this job. */
const queue = (jobId: string, feature: 'newsletter_text' | 'newsletter_picture', payload: Record<string, unknown>) =>
  sql(
    `INSERT INTO jobs (id, tenant_id, queue, status, entity_type, entity_id, payload, max_attempts, created_at, updated_at)
     SELECT ?, o.tenant_id, 'ai_enrichment', 'queued', 'ai_call', CONCAT(o.id, ':${feature}'), ?, 2, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3) FROM (${OWNER}) o
      WHERE EXISTS (SELECT 1 FROM newsletter_issues i WHERE ${feature === 'newsletter_text' ? 'i.text_job_id' : 'i.picture_job_id'} = ?)`,
    [jobId, JSON.stringify(payload), jobId],
  );

async function textJob(facts: NewsletterFacts) {
  const system = await prompt('newsletter.weekly', { lesson: !!facts.lesson });
  return {
    id: system.id,
    payload: {
      type: 'chat', json: true, maxTokens: 2500, temperature: 0.7, timeoutSeconds: 120, prompts: [system.id],
      messages: [
        { role: 'system', content: system.text },
        { role: 'user', content: JSON.stringify({ lesson: facts.lesson && { title: facts.lesson.title, summary: facts.lesson.summary, audience: facts.lesson.audience } }) },
      ],
    },
  };
}
async function pictureJob(picture: string) {
  const text = await prompt('newsletter.picture', { scene: picture });
  return { type: 'image', prompt: text.text, size: '1024x576', prompts: [text.id] };
}
/** False while an administrator has paused the AI under Service controls. */
export const writingAllowed = async () => {
  await switches();
  return !pausedMessage('ai');
};
export const drawingAllowed = async () => (await writingAllowed()) && !pausedMessage('pictures');

/** Starts the issue for `sendAt`, or starts a failed or cancelled one again. Null when there already is one. */
export async function startIssue(sendAt: Date): Promise<string | null> {
  const at = stamp(sendAt);
  // A changed default must not generate a second issue for the same week.
  // Include the preceding Sunday for drafts created before Monday delivery.
  const [existing] = await rows(sql(`SELECT id FROM newsletter_issues WHERE kind='weekly'
    AND send_at >= DATE(?) - INTERVAL 1 DAY AND send_at < DATE(?) + INTERVAL 1 DAY
    AND status NOT IN ('failed','cancelled') LIMIT 1`, [at, at]));
  if (existing?.length) return null;
  // The newest public lesson that hasn't been in an issue. A featured one doesn't come back.
  const [lessons] = await rows(
    sql(`${LESSON} WHERE NOT EXISTS (SELECT 1 FROM newsletter_issues i WHERE i.status IN ('draft', 'approved', 'sending', 'sent') AND JSON_UNQUOTE(JSON_EXTRACT(i.content, '$.lessonId')) = e.id) ORDER BY e.created_at DESC LIMIT 1`),
  );
  const facts: NewsletterFacts = { lesson: lessonOf(lessons?.[0]) };
  const job = randomUUID();
  const text = await textJob(facts);
  const [, , made] = await gatewayQuery(
    [
      sql(`DELETE FROM newsletter_issues WHERE kind = 'weekly' AND send_at = ? AND status IN ('failed', 'cancelled') AND NOT EXISTS (SELECT 1 FROM newsletter_sends n WHERE n.issue_id = newsletter_issues.id)`, [at]),
      sql(`INSERT IGNORE INTO newsletter_issues (id, kind, send_at, status, facts, text_job_id, prompts, created_at) VALUES (?, 'weekly', ?, 'writing', ?, ?, ?, UTC_TIMESTAMP(3))`, [randomUUID(), at, JSON.stringify(facts), job, text.id]),
      queue(job, 'newsletter_text', text.payload),
    ],
    { transaction: true },
  );
  if (!made?.affectedRows) return null;
  const [issue] = await rows(sql('SELECT id FROM newsletter_issues WHERE text_job_id = ?', [job]));
  return issue?.[0] ? String(issue[0].id) : null;
}

/** Draws the banner again. `revision` is the version the administrator was looking at. */
export async function redraw(issueId: string, revision: number, picture: string): Promise<boolean> {
  const job = randomUUID();
  const [changed] = await gatewayQuery(
    [
      sql(`UPDATE newsletter_issues SET picture_job_id = ?, content = JSON_SET(content, '$.picture', ?), revision = revision + 1, error = NULL WHERE id = ? AND revision = ? AND status = 'draft' AND picture_job_id IS NULL`, [job, picture, issueId, revision]),
      queue(job, 'newsletter_picture', await pictureJob(picture)),
    ],
    { transaction: true },
  );
  return !!changed?.affectedRows;
}

const JOB_MINUTES = 30;
const TEXT_TRIES = 2;
/**
 * Picks up what Leo and the picture service finished. Returns how many jobs are still running.
 * `compress` makes the banner a small JPG: Outlook can't show WebP.
 */
export async function advanceIssues(compress: (picture: Buffer) => Promise<Buffer>): Promise<number> {
  const [waiting] = await rows(
    sql(
      `SELECT i.id, i.status, i.tries, i.facts, i.text_job_id, i.picture_job_id, j.status AS job, j.result, j.error,
              j.id IS NULL OR j.created_at < UTC_TIMESTAMP(3) - INTERVAL ${JOB_MINUTES} MINUTE AS old
         FROM newsletter_issues i LEFT JOIN jobs j ON j.id = IF(i.status = 'writing', i.text_job_id, i.picture_job_id)
        WHERE i.status = 'writing' OR (i.status = 'draft' AND i.picture_job_id IS NOT NULL) LIMIT 5`,
    ),
  );
  let running = 0;
  for (const i of waiting ?? []) {
    const done = i.job === 'completed';
    if (!done && i.job !== 'failed' && !Number(i.old)) {
      running++;
      continue;
    }
    const id = String(i.id);
    if (i.status === 'writing') {
      const facts = parsed<NewsletterFacts>(i.facts)!;
      let content: NewsletterContent | null = null, problem = 'Leo didn’t answer in time.';
      try {
        if (done) content = readNewsletter(parsed<{ text?: string }>(i.result)?.text ?? '', facts);
        else if (i.job === 'failed') problem = `Leo couldn’t write it: ${String(i.error ?? 'the AI request failed')}`;
      } catch (error) {
        problem = error instanceof SyntaxError ? 'Leo’s answer could not be read.' : (error as Error).message;
      }
      const job = randomUUID();
      const same = [id, i.text_job_id] as GatewayParam[];
      if (content) {
        const draw = content.picture && (await drawingAllowed());
        await gatewayQuery(
          [
            sql(`UPDATE newsletter_issues SET status = 'draft', content = ?, picture_job_id = ?, revision = revision + 1, error = NULL WHERE id = ? AND status = 'writing' AND text_job_id = ?`, [JSON.stringify(content), draw ? job : null, ...same]),
            ...(draw ? [queue(job, 'newsletter_picture', await pictureJob(content.picture))] : []),
          ],
          { transaction: true },
        );
        if (draw) running++;
      } else if (Number(i.tries) < TEXT_TRIES) {
        await gatewayQuery(
          [
            sql(`UPDATE newsletter_issues SET text_job_id = ?, tries = tries + 1 WHERE id = ? AND status = 'writing' AND text_job_id = ?`, [job, ...same]),
            queue(job, 'newsletter_text', (await textJob(facts)).payload),
          ],
          { transaction: true },
        );
        running++;
      } else await gatewayQuery([sql(`UPDATE newsletter_issues SET status = 'failed', error = ? WHERE id = ? AND status = 'writing' AND text_job_id = ?`, [problem.slice(0, 300), ...same])]);
      continue;
    }
    let banner: string | null = null;
    try {
      const picture = done ? parsed<{ base64?: string }>(i.result)?.base64 : null;
      if (picture) banner = (await compress(Buffer.from(picture, 'base64'))).toString('base64');
    } catch (error) {
      console.error('[newsletter] the banner could not be read', (error as Error).message);
    }
    // Without a new picture the earlier one stays, and the issue can go out without any.
    await gatewayQuery([
      sql(`UPDATE newsletter_issues SET banner = COALESCE(?, banner), picture_job_id = NULL, revision = revision + 1, error = ? WHERE id = ? AND picture_job_id = ?`, [
        banner, banner ? null : 'The banner could not be drawn. Draw it again, or send the issue without a new picture.', id, i.picture_job_id as string,
      ]),
    ]);
  }
  return running;
}

// ---------------------------------------------------------------- sending

/** People manage the newsletter in their own account, after signing in (the owner's decision, 2027-01-01). */
export const managePage = (origin: string) => `${origin}/workspace/settings?section=notifications`;
export const bannerUrl = (origin: string, issueId: string, revision: number | string) => `${origin}/api/v1/newsletter/banner/${issueId}?v=${revision}`;

/** Why sending must not go on, in words for an administrator, or null. */
export async function sendingStopped(): Promise<string | null> {
  const state = await switches();
  return state.maintenance ? 'Maintenance mode is on, so nothing is sent.' : state.paused.has('newsletters') ? 'Newsletters are paused under Service controls.' : null;
}

interface SendOptions {
  origin: string;
  send: SendNewsletter;
  /** Stops before this moment (ms); the rest goes out on the next run. */
  deadline: number;
  batch?: number;
}
export interface SendResult {
  sent: number;
  failed: number;
  finished: boolean;
}

/** Sends one approved issue, or the rest of one. Several servers may run this at once: nobody gets two copies. */
export async function sendIssue(issueId: string, options: SendOptions): Promise<SendResult> {
  const result: SendResult = { sent: 0, failed: 0, finished: false };
  const [issues] = await rows(sql(`SELECT content, banner IS NOT NULL AS banner, revision FROM newsletter_issues WHERE id = ? AND status IN ('approved', 'sending')`, [issueId]));
  const issue = issues?.[0];
  const content = parsed<NewsletterContent>(issue?.content);
  if (!issue || !content) return result;
  await gatewayQuery([sql(`UPDATE newsletter_issues SET status = 'sending' WHERE id = ? AND status = 'approved'`, [issueId])]);
  const banner = Number(issue.banner) ? bannerUrl(options.origin, issueId, String(issue.revision)) : null;

  while (Date.now() < options.deadline && !(await sendingStopped())) {
    // Read each time: a lesson that was taken down a minute ago must not be recommended.
    const lesson = await publicLesson(content.lessonId);
    const claim = randomUUID();
    const [claimed] = await gatewayQuery([
      sql(
        `INSERT IGNORE INTO newsletter_sends (issue_id, user_id, claim, status, created_at)
         SELECT ?, MIN(u.id), ?, 'sending', UTC_TIMESTAMP(3) FROM ${READERS}
            AND NOT EXISTS (SELECT 1 FROM newsletter_sends d JOIN users du ON du.id = d.user_id WHERE d.issue_id = ? AND du.email = u.email)
          GROUP BY LOWER(u.email) ORDER BY MIN(u.id) LIMIT ${Math.trunc(options.batch ?? 20)}`,
        [issueId, claim, issueId],
      ),
    ]);
    if (!claimed?.affectedRows) {
      result.finished = true;
      break;
    }
    const [people] = await rows(sql(`SELECT n.user_id, u.email, u.full_name FROM newsletter_sends n JOIN users u ON u.id = n.user_id WHERE n.claim = ?`, [claim]));
    const by: Record<'sent' | 'failed' | 'free', string[]> = { sent: [], failed: [], free: [] };
    let busy = false;
    const line = [...(people ?? [])];
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        for (let p = line.shift(); p; p = line.shift()) {
          const user = String(p.user_id);
          if (busy) {
            by.free.push(user);
            continue;
          }
          const mail = renderNewsletter(content, lesson, { name: p.full_name ? String(p.full_name) : null }, { origin: options.origin, issueId, banner, manage: managePage(options.origin) });
          try {
            await options.send({ ...mail, to: String(p.email), manageUrl: managePage(options.origin) });
            by.sent.push(user);
          } catch (error) {
            if (error instanceof MailBusy) {
              busy = true;
              by.free.push(user);
            } else if (/^refused:4/.test((error as Error).message)) by.failed.push(user);
            // Anything else, such as a timeout, may have been sent: it stays `sending` and isn't repeated.
            else console.error('[newsletter] unclear result for one copy', (error as Error).message);
          }
        }
      }),
    );
    const marks = (ids: string[]) => ids.map(() => '?').join(', ');
    const notes = [
      ...(['sent', 'failed'] as const).filter((k) => by[k].length).map((k) => sql(`UPDATE newsletter_sends SET status = '${k}' WHERE claim = ? AND user_id IN (${marks(by[k])})`, [claim, ...by[k]])),
      ...(by.free.length ? [sql(`DELETE FROM newsletter_sends WHERE claim = ? AND user_id IN (${marks(by.free)})`, [claim, ...by.free])] : []),
    ];
    if (notes.length) await gatewayQuery(notes);
    result.sent += by.sent.length;
    result.failed += by.failed.length;
    if (busy) break;
  }
  if (result.finished)
    await gatewayQuery(
      [
        sql(
          `INSERT INTO platform_events (id, actor_id, action, target_id, details, created_at)
           SELECT ?, i.approved_by, 'platform.newsletter.sent', i.id, JSON_OBJECT('kind', i.kind, 'copies', (SELECT COUNT(*) FROM newsletter_sends n WHERE n.issue_id = i.id)), UTC_TIMESTAMP(3)
             FROM newsletter_issues i WHERE i.id = ? AND i.status = 'sending'`,
          [randomUUID(), issueId],
        ),
        sql(`UPDATE newsletter_issues SET status = 'sent', sent_at = UTC_TIMESTAMP(3) WHERE id = ? AND status = 'sending'`, [issueId]),
      ],
      { transaction: true },
    );
  return result;
}

/** Approved issues whose time has come, and ones that were only partly sent. */
export async function dueIssues(): Promise<string[]> {
  const [due] = await rows(
    sql(`SELECT id FROM newsletter_issues WHERE status IN ('approved', 'sending') AND send_at <= UTC_TIMESTAMP(3) AND send_at > UTC_TIMESTAMP(3) - INTERVAL ${LATE_DAYS} DAY ORDER BY send_at LIMIT 3`),
  );
  return (due ?? []).map((r) => String(r.id));
}
/** Issues nobody approved in time are closed, so an old one can't go out by mistake. */
export async function closeUnapproved(): Promise<void> {
  await gatewayQuery([
    sql(`UPDATE newsletter_issues SET status = 'cancelled', picture_job_id = NULL, error = 'Nobody approved it in time, so it wasn’t sent.' WHERE status IN ('writing', 'draft') AND send_at < UTC_TIMESTAMP(3) - INTERVAL ${LATE_DAYS} DAY`),
  ]);
}
/** What needs an administrator: a finished draft, or an issue that couldn't be written. */
export async function issuesWaiting(): Promise<{ drafts: number; failed: number }> {
  const [r] = await rows(
    sql(`SELECT COALESCE(SUM(status = 'draft'), 0) AS drafts, COALESCE(SUM(status = 'failed'), 0) AS failed FROM newsletter_issues WHERE status IN ('draft', 'failed') AND send_at > UTC_TIMESTAMP(3) - INTERVAL ${LATE_DAYS} DAY`),
  );
  return { drafts: Number(r?.[0]?.drafts ?? 0), failed: Number(r?.[0]?.failed ?? 0) };
}
