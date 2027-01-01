import { NewsletterTime } from '@/components/newsletter-time';
import { inIndia } from '@lessoncloud/db/newsletter-time';
import { notFound } from 'next/navigation';
import { LIMITS, renderNewsletter } from '@lessoncloud/db/newsletter-email';
import { managePage } from '@lessoncloud/db/newsletter';
import { newsletterMailConfigured } from '@lessoncloud/db/newsletter-mail';
import { ActionButton } from '@/components/actions';
import { AutoRefresh } from '@/components/auto-refresh';
import { NewsletterEditor } from '@/components/newsletter-editor';
import { issueBadge } from '@/components/newsletter-status';
import { QuickAction } from '@/components/quick-action';
import { Notice, PageHead, Section } from '@/components/ui';
import { plural } from '@/lib/format';
import { secured } from '@/server/auth';
import { env } from '@/server/env';
import { approveIssue, cancelIssue, redrawBanner, sendNow, testIssue, unapproveIssue, writeIssue } from '@/server/newsletter-actions';
import { newsletterIssue } from '@/server/newsletters';

export const metadata = { title: 'Newsletter' };
export const maxDuration = 300;

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [, issue] = await secured('newsletters.manage', () => newsletterIssue(id));
  if (!issue) notFound();
  const { content, status } = issue;
  const origin = env().webOrigin;
  const input = { id: issue.id, revision: issue.revision };
  const preview = content && renderNewsletter(content, issue.lesson, { name: 'Asha' }, { origin, issueId: issue.id, banner: issue.banner, manage: managePage(origin) });
  const draft = status === 'draft' && !issue.drawing;
  return (
    <>
      <PageHead
        title={content?.subject ?? 'This week’s newsletter'} back={{ href: '/newsletters', label: 'Newsletters' }}
        note={<span className="flex flex-wrap items-center gap-2">{issueBadge(status, issue.drawing)}{issue.sentAt ? `Sent ${inIndia(issue.sentAt)}` : `For ${inIndia(issue.sendAt)}`}{issue.approver && ` · Approved by ${issue.approver}`}</span>}
      >
        {content && newsletterMailConfigured() && status !== 'sent' && <QuickAction action={testIssue} input={input}>Send me a test</QuickAction>}
        {status === 'approved' && <ActionButton label="Take back approval" title="Take back approval?" confirm="Take back" action={unapproveIssue} input={input} text="It becomes a draft again and isn’t sent until someone approves it." />}
        {(status === 'approved' || status === 'sending') && (
          <ActionButton label="Send now" tone="primary" title="Send it now?" confirm="Send now" action={sendNow} input={input} text={`It goes to ${plural(issue.readers, 'subscriber')} straight away${status === 'sending' ? ', except those who already have it' : ''}. This can’t be undone.`} />
        )}
        {['writing', 'draft', 'approved', 'failed'].includes(status) && <ActionButton label="Cancel issue" tone="danger" title="Cancel this issue?" confirm="Cancel issue" action={cancelIssue} input={input} text="It won’t be sent. You can ask Leo for a new one until Monday." />}
        {status === 'failed' && <QuickAction action={writeIssue} input={{}}>Ask Leo again</QuickAction>}
        {draft && <ActionButton label="Approve" tone="primary" title="Approve this issue?" confirm="Approve" action={approveIssue} input={input} text={`${issue.readers} of ${issue.eligible} eligible email addresses are subscribed now. Only people subscribed at send time will receive it. You can take back approval until ${inIndia(issue.sendAt)}.`} />}
      </PageHead>
      {(status === 'writing' || issue.drawing) && <AutoRefresh />}
      <div className="grid gap-5">
        {draft && <NewsletterTime key={issue.utc + issue.revision} utc={issue.utc} draft={{ ...input, sendAt: issue.sendAt }} />}
        {status === 'writing' && <Notice>Leo is writing this issue. The page updates by itself.</Notice>}
        {issue.drawing && <Notice>Mig is drawing the banner. You can read the text meanwhile; editing and approving open when it’s ready.</Notice>}
        {issue.error && <Notice>{issue.error}</Notice>}
        {status !== 'sent' && issue.warnings.map((w) => <Notice key={w}>{w}</Notice>)}
        {(status === 'sent' || status === 'sending') && (
          <p>
            {plural(issue.copies, 'copy', 'copies')} sent · links opened {plural(issue.clicks, 'time')}{issue.refused > 0 && ` · ${issue.refused} refused`}
            {issue.unclear > 0 && ` · ${issue.unclear} with an unknown result, not sent again to avoid duplicates`}
          </p>
        )}
        {content && preview && (
          <div className="grid items-start gap-5 xl:grid-cols-2">
            <Section title="Preview" aside={draft && (
              <ActionButton small label="Draw the banner again" title="Draw the banner again" confirm="Draw" action={redrawBanner} input={input} text="Mig replaces the picture. Save your text changes first."
                fields={[{ name: 'picture', label: 'What it should show', type: 'textarea', value: content.picture, minLength: 10, maxLength: LIMITS.picture }]} />
            )}>
              <iframe title="Newsletter preview" srcDoc={preview.html} sandbox="" className="block h-[760px] w-full rounded-control bg-[#f4f4f7]" />
            </Section>
            {draft && (
              <Section title="Edit">
                <NewsletterEditor key={issue.revision} id={issue.id} revision={issue.revision} content={content} lessons={issue.lessons.map(({ id, title }) => ({ id, title }))} />
              </Section>
            )}
          </div>
        )}
      </div>
    </>
  );
}
