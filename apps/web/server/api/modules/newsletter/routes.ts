/**
 * The weekly newsletter.
 *
 *   GET/PUT /newsletter/subscription          the signed-in person's own choice
 *   POST    /newsletter/reason                why someone left; asked afterwards and always optional
 *   GET     /newsletter/banner/:id            the picture, for the mail app
 *   GET     /newsletter/go/:id/:link          counts an opened link (not who opened it) and goes there
 *   GET     /internal/newsletter              daily job (scripts/daily-jobs, Bearer CRON_SECRET)
 */
import { timingSafeEqual } from 'node:crypto';
import { gatewayQuery } from '@lessoncloud/db/db-gateway';
import {
  advanceIssues, closeUnapproved, dueIssues, issuesWaiting, newslettersReady, newsletterTime, nextMonday, readerCount, reasonsReady, saveLeavingReason,
  sendingStopped, sendIssue, startIssue, subscribe, subscription, timeToWrite, unsubscribe, writingAllowed,
} from '@lessoncloud/db/newsletter';
import { LEAVING_REASONS, linkTarget, type LeavingReason, type NewsletterContent } from '@lessoncloud/db/newsletter-email';
import { openNewsletterMail } from '@lessoncloud/db/newsletter-mail';
import { z } from 'zod';
import { TERMS_VERSION } from '@/lib/legal';
import type { ApiEnv } from '../../env';
import { appOrigin } from '../../lib/emails';
import { ConflictError, ForbiddenError, NotFoundError } from '../../lib/errors';
import { parseBody } from '../../lib/http';
import type { ApiApp } from '../../lib/router';
import { alertTeam } from '../../lib/team-alerts';

const uuid = z.string().uuid();
/** A banner for email: JPG, because Outlook can't show WebP, at twice the width it is shown at where that helps. */
export async function compressBanner(picture: Buffer): Promise<Buffer> {
  const sharp = (await import('sharp')).default;
  return sharp(picture).resize(1200, 676, { fit: 'cover' }).flatten({ background: '#211e52' }).jpeg({ quality: 78, mozjpeg: true }).toBuffer();
}

/** One run of the scheduled job. `until` is when it must stop, in ms. */
export async function runNewsletter(origin: string, until: number, now = new Date()) {
  const did = { sent: 0, failed: 0, started: false, waiting: 0 };
  if (!(await newslettersReady()) || (await sendingStopped())) return did;
  await closeUnapproved();
  for (const id of await dueIssues()) {
    const r = await sendIssue(id, { origin, send: await openNewsletterMail(), deadline: until - 90_000 });
    did.sent += r.sent;
    did.failed += r.failed;
  }
  if (timeToWrite(now) && (await writingAllowed()) && (await readerCount())) did.started = !!(await startIssue(nextMonday(now, await newsletterTime())));
  // Leo takes a minute or two and the banner another; what isn't ready by then is picked up by the portal's page.
  while ((await advanceIssues(compressBanner)) && Date.now() < until - 30_000) await new Promise((r) => setTimeout(r, 6000));
  const { drafts, failed } = await issuesWaiting();
  did.waiting = drafts + failed;
  if (did.waiting) await alertTeam('newsletter_waiting', drafts ? undefined : 'It could not be written. Ask Leo to try again on the Newsletters page.');
  return did;
}

export async function newsletterRoutes(app: ApiApp, { env }: { env: ApiEnv }) {
  const auth = { preHandler: app.authenticate };

  app.get('/newsletter/subscription', auth, async (request, reply) => {
    const p = request.principal!;
    if (p.authMethod !== 'jwt') throw new ForbiddenError();
    reply.header('Cache-Control', 'private, no-store');
    const mine = await subscription(p.userId);
    return { offered: !!mine, weekly: !!mine?.weekly };
  });

  app.put('/newsletter/subscription', auth, async (request, reply) => {
    const p = request.principal!;
    if (p.authMethod !== 'jwt' || p.readOnly) throw new ForbiddenError();
    const { weekly } = parseBody(z.object({ weekly: z.boolean() }).strict(), request.body);
    if (!weekly) await unsubscribe(p.userId);
    else if (!(await subscribe(p.userId, 'settings', TERMS_VERSION))) throw new ConflictError('The newsletter isn’t available for this account.', 'NEWSLETTER_UNAVAILABLE');
    reply.header('Cache-Control', 'private, no-store');
    return { offered: true, weekly, askWhy: !weekly && (await reasonsReady()) };
  });

  app.post('/newsletter/reason', auth, async (request, reply) => {
    const input = parseBody(
      z.object({ reason: z.enum(Object.keys(LEAVING_REASONS) as [LeavingReason, ...LeavingReason[]]), note: z.string().trim().max(500).default('') }).strict(),
      request.body,
    );
    const p = request.principal!;
    if (p.authMethod !== 'jwt' || p.readOnly) throw new ForbiddenError();
    if (!(await saveLeavingReason(p.userId, input.reason, input.note))) throw new NotFoundError('Subscription');
    reply.header('Cache-Control', 'no-store');
    return { saved: true };
  });

  app.get('/newsletter/banner/:id', async (request, reply) => {
    const id = uuid.safeParse((request.params as { id: string }).id);
    const [r] = id.success && (await newslettersReady()) ? await gatewayQuery([{ sql: 'SELECT banner FROM newsletter_issues WHERE id = ? AND banner IS NOT NULL', params: [id.data] }]) : [];
    const banner = r?.rows?.[0]?.[0];
    if (!banner) throw new NotFoundError('Picture');
    reply.header('Cache-Control', 'public, max-age=86400, s-maxage=604800').header('X-Content-Type-Options', 'nosniff');
    return reply.type('image/jpeg').send(Buffer.from(String(banner), 'base64'));
  });

  app.get('/newsletter/go/:id/:link', async (request, reply) => {
    const params = request.params as { id: string; link: string };
    const id = uuid.safeParse(params.id);
    let to = '/workspace';
    if (id.success && (await newslettersReady())) {
      const [issue] = await gatewayQuery([
        { sql: 'SELECT content FROM newsletter_issues WHERE id = ?', params: [id.data] },
        // Test copies of a draft don't count.
        { sql: `UPDATE newsletter_issues SET clicks = clicks + 1 WHERE id = ? AND status IN ('sending', 'sent')`, params: [id.data] },
      ]);
      const content = issue?.rows?.[0]?.[0];
      if (content) to = linkTarget(params.link, (typeof content === 'string' ? JSON.parse(content) : content) as NewsletterContent);
    }
    reply.header('Cache-Control', 'no-store').header('Referrer-Policy', 'no-referrer').header('Location', `${appOrigin(env)}${to}`);
    return reply.code(302).send();
  });

  // The database PC asks newsletter-delivery every minute on Mondays; it only checks delivery. Drafting, cleanup and alerts stay on the daily run.
  for (const deliveryOnly of [false, true]) {
    app.get(deliveryOnly ? '/internal/newsletter-delivery' : '/internal/newsletter', async (request, reply) => {
      const secret = env.CRON_SECRET;
      const given = Buffer.from(String(request.headers.authorization ?? ''));
      const wanted = Buffer.from(`Bearer ${secret ?? ''}`);
      if (!secret || given.length !== wanted.length || !timingSafeEqual(given, wanted)) throw new NotFoundError('Route');
      reply.header('Cache-Control', 'no-store');
      if (deliveryOnly) {
        if (!(await newslettersReady())) return { sent: 0 };
        const due = await dueIssues();
        if (!due.length || (await sendingStopped())) return { sent: 0 };
        let sent = 0;
        const deadline = Date.now() + 180_000;
        for (const id of due) {
          sent += (await sendIssue(id, { origin: appOrigin(env), send: await openNewsletterMail(), deadline })).sent;
        }
        return { sent };
      }
      return runNewsletter(appOrigin(env), Date.now() + 270_000);
    });
  }
}
