import { ActionButton } from '@/components/actions';
import { DownloadButton } from '@/components/download-button';
import { Filters } from '@/components/filters';
import { Badge, Empty, PageHead, Pages, Section, type Tone } from '@/components/ui';
import { ago } from '@/lib/format';
import { can } from '@/lib/permissions';
import { approvePioneer, declinePioneer, prepareProfileExport, removePioneer } from '@/server/actions';
import { secured } from '@/server/auth';
import { listPioneers, param, pioneerInsights, type Search } from '@/server/queries';

export const metadata = { title: 'Pioneers' };

const STATUS: Record<string, [Tone, string]> = {
  applied: ['brand', 'Applied'],
  approved: ['good', 'Pioneer'],
  declined: ['plain', 'Declined'],
  removed: ['bad', 'Removed'],
};
const SIZE: Record<string, string> = {
  under_20: 'Under 20', '20_40': '20–40', '40_60': '40–60', over_60: '60–100', over_100: 'Over 100',
};
const ROLE: Record<string, string> = {
  teacher: 'Teacher', lecturer: 'Lecturer or professor', head_of_department: 'Head of department',
  principal: 'Principal, dean or leader', tutor: 'Tutor', student: 'Student teacher or TA', other: 'Other',
};
const PLACE: Record<string, string> = {
  school: 'School', college: 'College', university: 'University', coaching: 'Coaching centre', other: 'Other',
};
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

function Top({ title, rows, label = (s: string) => s }: { title: string; rows: { label: string; n: number }[]; label?: (s: string) => string }) {
  return (
    <div className="min-w-44 flex-1">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-dim">{title}</h3>
      {rows.length ? (
        <ul className="mt-2 grid gap-1 text-sm">
          {rows.map((r) => (
            <li key={r.label} className="flex justify-between gap-3"><span className="truncate">{label(r.label)}</span><span className="text-ink-dim">{r.n}</span></li>
          ))}
        </ul>
      ) : <p className="mt-2 text-sm text-ink-dim">No answers yet</p>}
    </div>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const [me, [list, insights]] = await secured('pioneers.read', () => Promise.all([listPioneers(search), pioneerInsights()]));
  const manage = can(me.role, 'pioneers.manage');
  const status = param(search, 'status') || 'applied';
  return (
    <>
      <PageHead
        title="Pioneers"
        note={`${insights.applied} waiting · ${insights.approved} Pioneers${insights.flagged ? ` · ${insights.flagged} inactive` : ''} · ${insights.profiles} teaching profiles`}
      >
        {can(me.role, 'pioneers.export') && (
          <DownloadButton prepare={prepareProfileExport} href="/api/pioneers/export">Download teaching profiles (CSV)</DownloadButton>
        )}
      </PageHead>
      <Section title="Who they are" className="mb-6">
        <div className="flex flex-wrap gap-8">
          <Top title="Teaches at" rows={insights.institutions} label={(s) => PLACE[s] ?? s} />
          <Top title="Cities" rows={insights.cities} />
          <Top title="Boards and syllabi" rows={insights.boards} />
          <Top title="Subjects" rows={insights.subjects} />
          <Top title="Class size" rows={insights.sizes} label={(s) => SIZE[s] ?? s} />
        </div>
      </Section>
      <Filters
        filters={[
          { name: 'q', label: 'Name, email, city or school', type: 'search', value: param(search, 'q') },
          {
            name: 'status', label: 'Show', value: param(search, 'status'),
            options: [
              { value: '', label: 'Waiting for a decision' },
              { value: 'approved', label: 'Pioneers' },
              { value: 'flagged', label: 'Inactive (flagged)' },
              { value: 'declined', label: 'Declined' },
              { value: 'removed', label: 'Removed' },
              { value: 'all', label: 'Everyone' },
            ],
          },
        ]}
      />
      {list.items.length ? (
        <ul className="divide-y divide-line rounded-card border border-line bg-surface">
          {list.items.map((p) => {
            const [tone, label] = STATUS[p.status] ?? STATUS.applied!;
            return (
              <li key={p.id} className="flex flex-wrap items-start justify-between gap-4 p-5">
                <div className="min-w-0 max-w-3xl flex-1 basis-80">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={tone}>{p.number ? `${label} #${p.number}` : label}</Badge>
                    {p.flaggedAt && <Badge tone="warn">Inactive since {day(p.flaggedAt)}</Badge>}
                    {p.passport && <Badge>Passport complete</Badge>}
                    <span className="font-semibold">{p.name ?? 'Unnamed'}</span>
                    <span className="text-ink-dim">{p.email}</span>
                  </div>
                  <p className="mt-1 text-sm text-ink-dim">
                    {[p.role && (ROLE[p.role] ?? p.role), p.institution && (PLACE[p.institution] ?? p.institution), p.school, p.place, p.board, p.classSize && `${SIZE[p.classSize] ?? p.classSize} per class`].filter(Boolean).join(' · ')}
                  </p>
                  {(p.grades.length > 0 || p.subjects.length > 0) && (
                    <p className="mt-1 text-sm text-ink-dim">Classes {p.grades.join(', ') || '—'} · {p.subjects.join(', ') || '—'}</p>
                  )}
                  <blockquote className="mt-3 whitespace-pre-wrap break-words border-l-2 border-line pl-3">{p.motivation}</blockquote>
                  <p className="mt-2 text-xs text-ink-dim">
                    {p.publicLessons} lesson{p.publicLessons === 1 ? '' : 's'} on Discover · {p.plan} plan{p.plusUntil ? ` (Pioneer Plus until ${day(p.plusUntil)})` : ''}
                    {p.workspace && ` · ${p.workspace}`} · applied {ago(p.appliedAt)}
                    {p.decidedAt && ` · decided ${ago(p.decidedAt)}`}{p.lastActiveAt && p.status === 'approved' && ` · active ${ago(p.lastActiveAt)}`}
                    {p.note && ` · Note: ${p.note}`}
                  </p>
                </div>
                {manage && p.status === 'applied' && (
                  <div className="flex gap-2">
                    <ActionButton
                      label="Decline" title={`Decline ${p.name ?? 'this application'}?`} confirm="Decline" action={declinePioneer} input={{ id: p.id }}
                      text="They’re told in their notifications and can apply again later."
                      fields={[{ name: 'note', label: 'Message to them (optional)', type: 'textarea', maxLength: 500 }]}
                    />
                    <ActionButton
                      label="Approve" tone="primary" title={`Make ${p.name ?? 'them'} a Pioneer?`} confirm="Approve" action={approvePioneer} input={{ id: p.id }}
                      text="They get the next Pioneer number, 30,000 welcome credits (once ever) and, on the Free plan, Plus for 60 days."
                      fields={[{ name: 'note', label: 'Note for the team (optional)', maxLength: 500 }]}
                    />
                  </div>
                )}
                {manage && p.status === 'approved' && (
                  <ActionButton
                    label="Remove" tone="danger" title="Remove Pioneer status?" confirm="Remove" action={removePioneer} input={{ id: p.id }}
                    text="They keep their credits and any Plus time already given, and can apply again."
                    fields={[{ name: 'note', label: 'Message to them (optional)', type: 'textarea', maxLength: 500 }]}
                  />
                )}
              </li>
            );
          })}
        </ul>
      ) : <Empty title={status === 'applied' ? 'No applications waiting' : 'Nobody matches'} />}
      <Pages {...list} noun="person" search={search} path="/pioneers" />
    </>
  );
}
