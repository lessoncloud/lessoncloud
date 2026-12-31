import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionButton } from '@/components/actions';
import { QuickAction } from '@/components/quick-action';
import { Badge, Notice, PageHead, Section, type Tone } from '@/components/ui';
import { ago, dateTime } from '@/lib/format';
import { can } from '@/lib/permissions';
import { recordView } from '@/server/audit';
import { secured } from '@/server/auth';
import { feedbackDetail } from '@/server/feedback';
import { addFeedbackNote, assignFeedback, replyToFeedback, resolveFeedback } from '@/server/feedback-actions';
import { isId } from '@/server/queries';

export const metadata = { title: 'Feedback' };
const MOOD: Record<string, [Tone, string]> = { problem: ['bad', 'Problem'], idea: ['brand', 'Idea'], love: ['good', 'Praise'], ok: ['plain', 'Comment'] };
const PRIORITY = { high: 'High', normal: 'Normal', low: 'Low' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [me, f] = await secured('feedback.read', async () => (isId(id) ? feedbackDetail(id) : null));
  if (!f) notFound();
  recordView(me, 'platform.feedback.viewed', f.id);
  const [tone, label] = MOOD[f.mood] ?? MOOD.ok!;
  const person = f.person ?? 'Deleted account';
  const manage = f.ready && can(me.role, 'feedback.manage');
  return (
    <>
      <PageHead title={`Feedback from ${person}`} back={{ href: '/feedback', label: 'Feedback' }}>
        {manage && (
          <>
            <ActionButton
              label="Owner and priority" title="Owner and priority" text="Only the admin team sees this." confirm="Save" action={assignFeedback} input={{ id: f.id }}
              fields={[
                { name: 'owner', label: 'Owner', type: 'select', optional: true, value: f.ownerId ?? '', options: [{ value: '', label: 'No owner' }, ...f.team.map((p) => ({ value: p.id, label: p.id === me.userId ? `${p.name} (you)` : p.name }))] },
                { name: 'priority', label: 'Priority', type: 'select', value: f.priority, options: Object.entries(PRIORITY).map(([value, text]) => ({ value, label: text })) },
              ]}
            />
            <ActionButton
              label="Add note" title="Add an internal note" text={`Only the admin team sees notes. ${person} doesn’t.`} confirm="Add note" action={addFeedbackNote} input={{ id: f.id }}
              fields={[{ name: 'body', label: 'Note', type: 'textarea', minLength: 2, maxLength: 2000 }]}
            />
            <ActionButton
              label="Reply" tone="primary" title={`Reply to ${person}`} text="They get this in their LessonCloud notifications and by email, from the LessonCloud team. Your name isn’t shown." confirm="Send reply"
              action={replyToFeedback} input={{ id: f.id }} disabled={!f.reachable}
              fields={[
                { name: 'body', label: 'Reply', type: 'textarea', minLength: 5, maxLength: 2000 },
                { name: 'after', label: 'After sending', type: 'select', value: f.resolvedAt ? 'keep' : 'resolve', options: [{ value: 'resolve', label: 'Mark as resolved' }, { value: 'keep', label: f.resolvedAt ? 'Leave as it is' : 'Keep open' }] },
              ]}
            />
          </>
        )}
      </PageHead>
      {!f.ready && <div className="mb-5"><Notice tone="warn">Replies, owners, priorities and notes are off until migration 20 is run.</Notice></div>}
      {!f.reachable && <div className="mb-5"><Notice tone="warn">This account is closed or suspended, so it can’t receive a reply.</Notice></div>}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <Section title="Conversation">
          <ol className="grid gap-4">
            <li className="rounded-control border border-line p-4">
              <p className="mb-2 flex flex-wrap items-center gap-2 text-xs text-ink-dim"><Badge tone={tone}>{label}</Badge> {person} · {dateTime(f.createdAt)}</p>
              <p className="whitespace-pre-wrap break-words">{f.message}</p>
            </li>
            {f.thread.map((m) => (
              <li key={m.id} className={`rounded-control border p-4 ${m.kind === 'note' ? 'border-dashed border-line-strong bg-ground' : 'border-line lg:ml-8'}`}>
                <p className="mb-2 flex flex-wrap items-center gap-2 text-xs text-ink-dim">
                  <Badge tone={m.kind === 'note' ? 'warn' : 'brand'}>{m.kind === 'note' ? 'Internal note' : 'Reply'}</Badge> {m.author ?? 'Deleted account'} · {dateTime(m.createdAt)}
                </p>
                <p className="whitespace-pre-wrap break-words">{m.body}</p>
              </li>
            ))}
          </ol>
        </Section>
        <Section title="Details">
          <dl className="grid gap-3">
            {[
              ['Status', f.resolvedAt ? `Resolved ${ago(f.resolvedAt)}` : 'Open'],
              ['Owner', f.owner ?? 'No owner'],
              ['Priority', PRIORITY[f.priority]],
              ['From', f.personId && can(me.role, 'accounts.read') ? <Link key="person" className="link" href={`/accounts/${f.personId}`}>{person}</Link> : person],
              ['Workspace', f.workspace ?? 'None'],
              ['Page', f.page || 'Not recorded'],
            ].map(([name, value]) => (
              <div key={String(name)}><dt className="text-xs text-ink-dim">{name}</dt><dd className="break-words font-semibold">{value}</dd></div>
            ))}
          </dl>
          {!f.resolvedAt && can(me.role, 'feedback.manage') && <div className="mt-4"><QuickAction action={resolveFeedback} input={{ id: f.id }}>Mark resolved</QuickAction></div>}
        </Section>
      </div>
    </>
  );
}
