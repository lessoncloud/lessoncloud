import 'server-only';
import { mondaySlot } from '@lessoncloud/db/newsletter-time';
import { advanceIssues, newslettersReady, newsletterTime, nextMonday, publicLesson, publicLessons, newsletterAudience, readerCount, reasonsReady } from '@lessoncloud/db/newsletter';
import { LEAVING_REASONS, newsletterWarnings, type LeavingReason, type NewsletterContent, type NewsletterFacts } from '@lessoncloud/db/newsletter-email';
import { isoOf, iso, json, maybe, num, read, sql, str } from './db';

/** JPG, because Outlook can't show WebP. The web app's scheduled job makes the same size. */
export async function compressBanner(picture: Buffer): Promise<Buffer> {
  const sharp = (await import('sharp')).default;
  return sharp(picture).resize(1200, 676, { fit: 'cover' }).flatten({ background: '#211e52' }).jpeg({ quality: 78, mozjpeg: true }).toBuffer();
}
const catchUp = () => advanceIssues(compressBanner).catch((error: Error) => console.error('[newsletter] could not pick up finished work', error.message));

export type IssueStatus = 'writing' | 'draft' | 'approved' | 'sending' | 'sent' | 'failed' | 'cancelled';
const COPIES = (status: string) => `(SELECT COUNT(*) FROM newsletter_sends n WHERE n.issue_id = i.id AND n.status = '${status}')`;

export async function newsletters() {
  if (!(await newslettersReady())) return { ready: false as const };
  await catchUp();
  const [readers, asked, utc, [issues, left]] = await Promise.all([
    readerCount(),
    reasonsReady(), newsletterTime(),
    read(
      sql(`SELECT i.id, i.status, i.send_at, i.sent_at, i.clicks, i.error, i.picture_job_id IS NOT NULL AS drawing, JSON_UNQUOTE(JSON_EXTRACT(i.content, '$.subject')) AS subject, ${COPIES('sent')} AS copies
             FROM newsletter_issues i ORDER BY i.send_at DESC LIMIT 30`),
      sql(`SELECT COUNT(*) AS n FROM newsletter_subscribers WHERE weekly = 0 AND unsubscribed_at > UTC_TIMESTAMP(3) - INTERVAL 90 DAY`),
    ),
  ]);
  const [reasons, notes] = asked
    ? await read(
        sql(`SELECT reason, COUNT(*) AS n FROM newsletter_reasons WHERE created_at > UTC_TIMESTAMP(3) - INTERVAL 90 DAY GROUP BY reason ORDER BY n DESC`),
        // Without names: the answer is for improving the newsletter, not for finding the person.
        sql(`SELECT reason, note, created_at FROM newsletter_reasons WHERE note IS NOT NULL AND created_at > UTC_TIMESTAMP(3) - INTERVAL 90 DAY ORDER BY created_at DESC LIMIT 20`),
      )
    : [[], []];
  const next = nextMonday(new Date(), utc).toISOString();
  const label = (value: unknown) => LEAVING_REASONS[value as LeavingReason] ?? 'Something else';
  return {
    ready: true as const, asked, readers, next, utc, left: num(left[0]?.n),
    hasNext: issues.some((i) => mondaySlot(new Date(isoOf(i.send_at)), utc).toISOString() === next && !['failed', 'cancelled'].includes(str(i.status))),
    reasons: reasons.map((r) => ({ label: label(r.reason), count: num(r.n) })),
    notes: notes.map((r) => ({ label: label(r.reason), note: str(r.note), at: isoOf(r.created_at) })),
    issues: issues.map((i) => ({
      id: str(i.id), status: str(i.status) as IssueStatus, drawing: num(i.drawing) === 1, subject: maybe(i.subject), sendAt: isoOf(i.send_at), sentAt: iso(i.sent_at),
      clicks: num(i.clicks), copies: num(i.copies), error: maybe(i.error),
    })),
  };
}

export async function newsletterIssue(id: string) {
  if (!(await newslettersReady())) return null;
  await catchUp();
  const [[i]] = await read(
    sql(
      `SELECT i.*, u.full_name AS approver, ${COPIES('sent')} AS copies, ${COPIES('failed')} AS refused, ${COPIES('sending')} AS unclear
         FROM newsletter_issues i LEFT JOIN users u ON u.id = i.approved_by WHERE i.id = ?`,
      [id],
    ),
  );
  if (!i) return null;
  const content = i.content ? (json(i.content) as unknown as NewsletterContent) : null;
  const facts = json(i.facts) as unknown as NewsletterFacts;
  const [utc, lessons, lesson, audience] = await Promise.all([newsletterTime(), publicLessons(), publicLesson(content?.lessonId ?? null), newsletterAudience()]);
  return {
    id: str(i.id), status: str(i.status) as IssueStatus, revision: num(i.revision), drawing: !!i.picture_job_id, sendAt: isoOf(i.send_at), sentAt: iso(i.sent_at),
    error: maybe(i.error), approver: maybe(i.approver), clicks: num(i.clicks), copies: num(i.copies), refused: num(i.refused), unclear: num(i.unclear),
    banner: i.banner ? `data:image/jpeg;base64,${str(i.banner)}` : null,
    content, lesson, utc, ...audience,
    lessons: lesson && !lessons.some((l) => l.id === lesson.id) ? [lesson, ...lessons] : lessons,
    warnings: content ? [...newsletterWarnings(content, facts), ...(content.lessonId && !lesson ? ['The lesson isn’t public any more, so it will be left out.'] : [])] : [],
  };
}
export type NewsletterIssue = NonNullable<Awaited<ReturnType<typeof newsletterIssue>>>;
