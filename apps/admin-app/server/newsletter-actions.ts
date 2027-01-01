'use server';
import { z } from 'zod';
import { bannerUrl, drawingAllowed, managePage, newslettersReady, newsletterTime, nextMonday, publicLesson, redraw, sendingStopped, sendIssue, startIssue, writingAllowed } from '@lessoncloud/db/newsletter';
import { IDEAS, LIMITS, renderNewsletter, type NewsletterContent } from '@lessoncloud/db/newsletter-email';
import { newsletterMailConfigured, openNewsletterMail } from '@lessoncloud/db/newsletter-mail';
import { inIndia, mondaySlot, utcPattern } from '@lessoncloud/db/newsletter-time';
import { plural } from '@/lib/format';
import { APPLIED, commit, eventStatement, json, read, sql, stamp, str, transaction } from './db';
import { env } from './env';
import { Refused, run, type Result } from './run';

const permission = 'newsletters.manage' as const;
const revision = z.coerce.number().int().positive();
const one = z.object({ id: z.string().uuid(), revision }).strict();
const CHANGED = 'This issue changed since you opened it. Reload the page and check it again.';
const say = (max: number, min = 1) => z.string().trim().min(min, 'Fill in every part.').max(max, `Keep this under ${max} characters.`);

async function open() {
  if (!(await newslettersReady())) throw new Refused('Run database migration 24 to use newsletters.');
}
async function mayGoOn() {
  const stopped = await sendingStopped();
  if (stopped) throw new Refused(stopped);
}

export async function writeIssue(input: unknown): Promise<Result> {
  return run({ permission, schema: z.object({}).strict() }, input, async (me) => {
    await open();
    await mayGoOn();
    if (!(await writingAllowed())) throw new Refused('The AI is paused under Service controls.');
    const at = nextMonday(new Date(), await newsletterTime());
    const id = await startIssue(at);
    if (!id) throw new Refused('There already is an issue for this Monday.');
    await transaction([eventStatement({ actorId: me.userId, action: 'platform.newsletter.started', targetId: id, details: { sendAt: at.toISOString() } })]);
    return { message: 'Leo is writing it. This takes a few minutes.' };
  });
}

export async function saveIssue(input: unknown): Promise<Result> {
  const schema = one.extend({
    subject: say(LIMITS.subject, 5), intro: say(LIMITS.intro), lessonId: z.union([z.literal(''), z.string().uuid()]), lessonText: say(LIMITS.lessonText, 0),
    ideas: z.array(z.object({ title: say(LIMITS.ideaTitle), text: say(LIMITS.ideaText, 0), prompt: say(LIMITS.ideaPrompt, 3) }).strict()).length(IDEAS),
    tipTitle: say(LIMITS.tipTitle), tip: say(LIMITS.tip), news: say(LIMITS.news, 0),
  });
  return run({ permission, schema }, input, async (me, { id, revision: seen, ...data }) => {
    await open();
    if (data.lessonId && !(await publicLesson(data.lessonId))) throw new Refused('That lesson isn’t public any more. Choose another.');
    const [[row]] = await read(sql('SELECT content FROM newsletter_issues WHERE id = ?', [id]));
    const content: NewsletterContent = { ...data, lessonId: data.lessonId || null, picture: str((json(row?.content) as { picture?: string }).picture) };
    const done = await commit(
      { actorId: me.userId, action: 'platform.newsletter.edited', targetId: id },
      { from: 'newsletter_issues i', where: "i.id = ? AND i.revision = ? AND i.status = 'draft'", params: [id, seen] },
      (event) => [sql(`UPDATE newsletter_issues SET content = ?, revision = revision + 1 WHERE id = ? AND revision = ? AND status = 'draft' AND ${APPLIED}`, [JSON.stringify(content), id, seen, event])],
    );
    if (!done) throw new Refused(CHANGED);
    return { message: 'Saved.' };
  });
}

export async function redrawBanner(input: unknown): Promise<Result> {
  return run({ permission, schema: one.extend({ picture: say(LIMITS.picture, 10) }) }, input, async (_me, data) => {
    await open();
    await mayGoOn();
    if (!(await drawingAllowed())) throw new Refused('AI pictures are paused under Service controls.');
    if (!(await redraw(data.id, data.revision, data.picture))) throw new Refused(CHANGED);
    return { message: 'Mig is drawing a new banner.' };
  });
}

export async function approveIssue(input: unknown): Promise<Result> {
  return run({ permission, sensitive: true, schema: one }, input, async (me, data) => {
    await open();
    // The revision is what this administrator was looking at: nobody approves a text they haven't seen.
    const done = await commit(
      { actorId: me.userId, action: 'platform.newsletter.approved', targetId: data.id },
      { from: 'newsletter_issues i', where: "i.id = ? AND i.revision = ? AND i.status = 'draft' AND i.picture_job_id IS NULL", params: [data.id, data.revision] },
      (event) => [sql(`UPDATE newsletter_issues SET status = 'approved', approved_by = ?, approved_at = UTC_TIMESTAMP(3) WHERE id = ? AND revision = ? AND status = 'draft' AND ${APPLIED}`, [me.userId, data.id, data.revision, event])],
    );
    if (!done) throw new Refused(CHANGED);
    const [[i]] = await read(sql('SELECT send_at, send_at <= UTC_TIMESTAMP(3) AS due FROM newsletter_issues WHERE id = ?', [data.id]));
    return { message: Number(i?.due) ? 'Approved. Its time has passed, so choose Send now.' : `Approved. It goes out ${inIndia(new Date(`${str(i?.send_at).replace(' ', 'T')}Z`).toISOString())}.` };
  });
}

const move = (action: string, from: string, set: string, message: string) => (input: unknown): Promise<Result> =>
  run({ permission, sensitive: true, schema: one }, input, async (me, data) => {
    await open();
    const done = await commit(
      { actorId: me.userId, action, targetId: data.id },
      { from: 'newsletter_issues i', where: `i.id = ? AND i.status IN (${from})`, params: [data.id] },
      (event) => [sql(`UPDATE newsletter_issues SET ${set} WHERE id = ? AND status IN (${from}) AND ${APPLIED}`, [data.id, event])],
    );
    if (!done) throw new Refused(CHANGED);
    return { message };
  });
export async function unapproveIssue(input: unknown): Promise<Result> {
  return move('platform.newsletter.unapproved', "'approved'", "status = 'draft', approved_by = NULL, approved_at = NULL", 'Approval taken back. It won’t be sent.')(input);
}
export async function cancelIssue(input: unknown): Promise<Result> {
  return move('platform.newsletter.cancelled', "'writing', 'draft', 'approved', 'failed'", "status = 'cancelled', picture_job_id = NULL, error = NULL", 'Cancelled. It won’t be sent.')(input);
}

export async function testIssue(input: unknown): Promise<Result> {
  return run({ permission, schema: one, refresh: false }, input, async (me, data) => {
    await open();
    if (!newsletterMailConfigured()) throw new Refused('Email isn’t set up for the admin app (Microsoft_Graph_API_* settings).');
    const [[i], [person]] = await read(
      sql('SELECT content, banner IS NOT NULL AS banner, revision FROM newsletter_issues WHERE id = ?', [data.id]),
      sql('SELECT u.email, u.full_name FROM users u WHERE u.id = ?', [me.userId]),
    );
    if (!i?.content || !person) throw new Refused('There is nothing to send yet.');
    const content = json(i.content) as unknown as NewsletterContent;
    const origin = env().webOrigin;
    const mail = renderNewsletter(content, await publicLesson(content.lessonId), { name: str(person.full_name) }, { origin, issueId: data.id, banner: Number(i.banner) ? bannerUrl(origin, data.id, str(i.revision)) : null, manage: managePage(origin) });
    try {
      await (await openNewsletterMail())({ ...mail, subject: `[Test] ${mail.subject}`, to: str(person.email), manageUrl: managePage(origin) });
    } catch (error) {
      console.error('[newsletter] test not sent', (error as Error).message);
      throw new Refused('The test email couldn’t be sent. Check the server log.');
    }
    return { message: 'Test sent to your own address.' };
  });
}

/** For an approved issue that shouldn't wait for Monday, or the rest of one that stopped halfway. */
export async function sendNow(input: unknown): Promise<Result> {
  return run({ permission, sensitive: true, schema: one }, input, async (me, data) => {
    await open();
    await mayGoOn();
    if (!newsletterMailConfigured()) throw new Refused('Email isn’t set up for the admin app (Microsoft_Graph_API_* settings).');
    const [[i]] = await read(sql("SELECT id FROM newsletter_issues WHERE id = ? AND revision = ? AND status IN ('approved', 'sending')", [data.id, data.revision]));
    if (!i) throw new Refused(CHANGED);
    const send = await openNewsletterMail();
    await transaction([eventStatement({ actorId: me.userId, action: 'platform.newsletter.send_now', targetId: data.id })]);
    const r = await sendIssue(data.id, { origin: env().webOrigin, send, deadline: Date.now() + 200_000 });
    return { message: `${plural(r.sent, 'copy', 'copies')} sent.${r.failed ? ` ${r.failed} refused.` : ''}${r.finished ? '' : ' Not finished; choose Send now again to send the rest.'}` };
  });
}


export async function setNewsletterTime(input: unknown): Promise<Result> {
  const schema = z.object({
    utc: z.string().regex(utcPattern), previous: z.string().regex(utcPattern),
    draft: one.extend({ sendAt: z.string().datetime() }).optional(),
  }).strict();
  return run({ permission, schema }, input, async (me, { utc, previous, draft }) => {
    await open();
    if (await newsletterTime() !== previous) throw new Refused('The default changed. Reload and check the new time.');
    const slot = draft && mondaySlot(new Date(draft.sendAt), utc);
    if (slot && slot.getTime() <= Date.now()) throw new Refused('Choose a future time for this draft.');
    const done = await commit(
      { actorId: me.userId, action: 'platform.newsletter.scheduled', targetId: draft?.id,
        details: { utc, previous, sendAt: slot?.toISOString() } },
      draft && slot ? {
        from: 'newsletter_issues i',
        where: `i.id=? AND i.revision=? AND i.status='draft' AND i.kind='weekly' AND i.send_at=?
          AND i.picture_job_id IS NULL AND ? > UTC_TIMESTAMP(3)
          AND NOT EXISTS (SELECT 1 FROM newsletter_issues n WHERE n.kind='weekly' AND n.send_at=? AND n.id<>i.id)`,
        params: [draft.id, draft.revision, stamp(new Date(draft.sendAt)), stamp(slot), stamp(slot)],
      } : { from: 'DUAL', where: '1=1', params: [] },
      (event) => draft && slot ? [sql(`UPDATE newsletter_issues SET send_at=?, revision=revision+1
        WHERE id=? AND status='draft' AND revision=? AND ${APPLIED}`, [stamp(slot), draft.id, draft.revision, event])] : [],
    );
    if (!done) throw new Refused('The draft changed or the time is taken. Reload before trying again.');
    return { message: slot ? 'Default saved. Draft scheduled for ' + inIndia(slot) + ' pending approval.' : 'Default saved for new issues.' };
  });
}
