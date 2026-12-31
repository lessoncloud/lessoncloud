import Link from 'next/link';
import type { ReactNode } from 'react';
import { BarChart } from '@/components/bar-chart';
import { PageHead, Section } from '@/components/ui';
import { actionLabel, ago, count, duration, plural } from '@/lib/format';
import { can } from '@/lib/permissions';
import { secured } from '@/server/auth';
import { overview } from '@/server/queries';
import { planCounts } from '@/server/plans';
import { waitingApprovals } from '@/server/approvals';
import { lastAccessReview } from '@/server/audit';
import { openReports } from '@/server/reports';
import { serviceAttention } from '@/server/service';

export const metadata = { title: 'Overview' };

function Stat({ label, value, note, href }: { label: string; value: number; note: string; href?: string }) {
  const body = (
    <>
      <p className="text-ink-dim">{label}</p>
      <p className="mt-1 text-2xl font-bold">{count(value)}</p>
      <p className="mt-0.5 text-xs text-ink-dim">{note}</p>
    </>
  );
  return href ? <Link href={href} className="bg-surface p-5 hover:bg-ground">{body}</Link> : <div className="bg-surface p-5">{body}</div>;
}

export default async function Page() {
  const [me, [data, reports, plans]] = await secured('overview.read', () => Promise.all([overview(), openReports(), planCounts()]));
  const [approvals, service, review] = await Promise.all([
    can(me.role, 'approvals.decide') ? waitingApprovals(me.userId) : 0,
    can(me.role, 'service.manage') ? serviceAttention() : null,
    can(me.role, 'team.manage') ? lastAccessReview() : null,
  ]);
  const { queue } = data;
  const finished = queue.completed + queue.failed;
  const todo: { href: string; text: ReactNode; urgent?: boolean }[] = [];
  if (service?.maintenanceSince) todo.push({ href: '/service', urgent: true, text: `Maintenance mode is on, so nobody can use LessonCloud. It was turned on ${ago(service.maintenanceSince).toLowerCase()}.` });
  if (service?.paused.length) todo.push({ href: '/service', text: `Paused: ${service.paused.join(', ')}.` });
  if (service?.backup) todo.push({ href: '/system', urgent: true, text: service.backup === 'none' ? 'No database backup is on record. If the database PC failed, everything could be lost.' : 'The last good database backup is more than a day old.' });
  if (queue.stalled && can(me.role, 'jobs.read'))
    todo.push({ href: '/jobs?status=queued', urgent: true, text: `The AI worker isn’t picking up work. ${plural(queue.queued, 'job')} waiting, the oldest for ${duration(queue.oldestSeconds)}.` });
  if (data.dailyJob.late && can(me.role, 'system.read')) todo.push({ href: '/system', urgent: true, text: data.dailyJob.at ? `The daily job last finished ${ago(data.dailyJob.at).toLowerCase()}. It should run every day.` : 'No finished run of the daily job is on record.' });
  if (queue.failed && can(me.role, 'jobs.read')) todo.push({ href: '/jobs?status=failed', text: `${plural(queue.failed, 'AI job')} failed in the last 24 hours.` });
  if (approvals) todo.push({ href: '/approvals', urgent: true, text: `${plural(approvals, 'change')} ${approvals === 1 ? 'needs' : 'need'} your approval.` });
  if (reports && can(me.role, 'content.read')) todo.push({ href: '/reports', urgent: true, text: `${plural(reports, 'public item')} reported by people.` });
  if (can(me.role, 'plans.manage')) {
    if (plans.requests) todo.push({ href: '/plans', text: `${plural(plans.requests, 'person', 'people')} asked for a paid plan.` });
    if (plans.ending) todo.push({ href: '/plans?show=ending', text: `${plural(plans.ending, 'paid plan')} ${plans.ending === 1 ? 'ends' : 'end'} within 7 days.` });
  }
  if (data.contacts && can(me.role, 'feedback.read')) todo.push({ href: '/contact', text: `${plural(data.contacts, 'contact enquiry', 'contact enquiries')} to read.` });
  if (data.feedback) todo.push({ href: '/feedback', text: `${plural(data.feedback, 'feedback message')} to read.` });
  if (data.pioneers && can(me.role, 'pioneers.read')) todo.push({ href: '/pioneers', text: `${plural(data.pioneers, 'Pioneer application')} to decide.` });
  if (review?.due) todo.push({ href: '/team', text: review.at ? `Admin access was last reviewed ${ago(review.at).toLowerCase()}. Check who still needs it.` : 'Check who has admin access, and record the review.' });
  if (can(me.role, 'team.manage')) {
    if (data.failedSignins >= 5) todo.push({ href: '/audit?action=platform.signin.failed', urgent: true, text: `${count(data.failedSignins)} failed admin sign-ins in the last 24 hours.` });
    if (data.admins < 2) todo.push({ href: '/team', text: 'Only one administrator can sign in. Add a second, so a lost phone can’t lock everyone out.' });
    if (data.unenrolled) todo.push({ href: '/team', text: `${plural(data.unenrolled, 'person', 'people')} still ${data.unenrolled === 1 ? 'has' : 'have'} to finish setup.` });
  }
  return (
    <>
      <PageHead title="Overview" />
      <div className="grid gap-5">
        <Section title="Needs attention">
          {todo.length ? (
            <ul className="-my-2 divide-y divide-line">
              {todo.map((item) => (
                <li key={item.href + String(item.text)} className="flex items-center justify-between gap-4 py-2.5">
                  <span className={item.urgent ? 'font-semibold text-bad' : ''}>{item.text}</span>
                  <Link href={item.href} className="link shrink-0">Review</Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-ink-dim">Nothing is waiting for you.</p>
          )}
        </Section>
        <div className="grid gap-px overflow-hidden rounded-card border border-line bg-line grid-cols-2 lg:grid-cols-4">
          <Stat label="Active accounts" value={data.accounts} note={`${count(data.accountsNew)} new in 7 days`} href={can(me.role, 'accounts.read') ? '/accounts' : undefined} />
          <Stat label="People signed in this week" value={data.peopleActive} note="Last 7 days" />
          <Stat label="Workspaces" value={data.institutions + data.personal} note={`${plural(data.institutions, 'institution')}, ${count(data.personal)} personal`} href="/workspaces" />
          <Stat label="Lessons" value={data.lessons} note={`${count(data.lessonsNew)} new in 7 days, ${count(data.publicLessons)} public`} href={can(me.role, 'content.read') ? '/lessons' : undefined} />
        </div>
        <div className="grid gap-5 lg:grid-cols-2">
          <Section title="New accounts, last 30 days">
            <BarChart title="New accounts per day, last 30 days" days={data.signups} series={[{ label: 'Accounts', color: 'var(--chart-main)' }]} />
          </Section>
          <Section title="AI jobs, last 14 days" aside={finished > 0 && <span className="text-xs text-ink-dim">{Math.round((queue.completed / finished) * 100)}% succeeded in 24 hours</span>}>
            <BarChart title="AI jobs per day, last 14 days" days={data.jobs} series={[{ label: 'Completed', color: 'var(--chart-main)' }, { label: 'Failed', color: 'var(--chart-bad)' }]} />
          </Section>
        </div>
        {can(me.role, 'audit.read') && (
          <Section title="Recent admin changes" aside={<Link href="/audit" className="link">See all</Link>}>
            {data.events.length ? (
              <ul className="-my-2 divide-y divide-line">
                {data.events.map((event) => (
                  <li key={event.id} className="flex flex-wrap justify-between gap-x-4 py-2.5">
                    <span><strong className="font-semibold">{event.actor ?? 'Unknown'}</strong> · {actionLabel(event.action)}{event.targetName && event.targetName !== event.actor && ` · ${event.targetName}`}</span>
                    <time dateTime={event.createdAt} className="text-ink-dim">{ago(event.createdAt)}</time>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-ink-dim">Changes made in this portal will be listed here.</p>
            )}
          </Section>
        )}
      </div>
    </>
  );
}
