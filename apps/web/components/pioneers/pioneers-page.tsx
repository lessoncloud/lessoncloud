'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  BookOpen,
  Check,
  Compass,
  Gift,
  Lock,
  MapPin,
  MessageSquareHeart,
  Rocket,
  Sparkles,
  Star,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { apiFetch, ApiRequestError } from '../../lib/api';
import {
  COUNTRIES,
  PIONEER_PLUS_DAYS,
  PIONEER_WELCOME,
  WORKSHOP_REWARD,
  labelOf,
  type PioneerMe,
} from '../../lib/pioneers';
import { useRegionalSettings } from '../../lib/regional-settings';
import { useSession } from '../../lib/session';
import { usePioneer } from '../../lib/use-pioneer';
import { TeachingProfileForm } from './teaching-profile-form';
import styles from './pioneers.module.css';
import { PanelsSkeleton } from '../skeletons';
import { InlineProblem, LoadProblem } from '../ui/problem';

/** /workspace/pioneers: the Pioneer Circle for members, the way in for everyone else. */
export function PioneersPage() {
  const q = usePioneer();
  if (q.isPending) return <PanelsSkeleton label="Loading…" />;
  if (!q.data) return <LoadProblem heading title="The Pioneers page didn’t load" error={q.error} retry={() => void q.refetch()} pending={q.isFetching} />;
  return q.data.status === 'approved' ? <PioneerCircle me={q.data} /> : <PioneerJoin me={q.data} />;
}

/** /workspace/pioneers/profile: edit the teaching profile on its own. */
export function TeachingProfilePage() {
  const q = usePioneer();
  if (!q.data) return <PanelsSkeleton label="Loading…" />;
  return (
    <div className={styles.page}>
      <header className={styles.simpleHead}>
        <h1>Your teaching profile</h1>
        <p>Where and what you teach. Pioneers call it their Passport.</p>
      </header>
      <section className={styles.card}>
        <TeachingProfileForm me={q.data} />
      </section>
      <Link className={styles.back} href="/workspace/pioneers">
        Back to Pioneers <ArrowRight size={15} aria-hidden />
      </Link>
    </div>
  );
}

function useFormat() {
  const { formatNumber, formatter } = useRegionalSettings();
  return { n: formatNumber, date: (iso: string) => formatter?.format(new Date(iso)) ?? new Date(iso).toLocaleDateString() };
}

const PERKS = (n: (v: number) => string) => [
  { icon: BookOpen, title: 'Host Academy workshops', text: `Earn ${n(WORKSHOP_REWARD)} credits per workshop when the first attendee completes Day 2.` },
  { icon: Gift, title: `${n(PIONEER_WELCOME)} welcome credits`, text: 'Once you’re approved, to build more lessons.' },
  { icon: Rocket, title: `${PIONEER_PLUS_DAYS} days of Plus`, text: 'Ten times the monthly credits, on us, if you’re on Free.' },
  { icon: Star, title: 'Your Pioneer number', text: 'A numbered badge that shows you were here first.' },
  { icon: Sparkles, title: 'New features first', text: 'Try what we build before anyone else.' },
  { icon: MessageSquareHeart, title: 'A direct line to the team', text: 'Your feedback decides what we build next.' },
  { icon: Users, title: 'The Pioneer Circle', text: 'A home for the teachers and lecturers shaping LessonCloud.' },
];

function PioneerJoin({ me }: { me: PioneerMe }) {
  const { n, date } = useFormat();
  const client = useQueryClient();
  const [editing, setEditing] = useState(!me.basicsDone);
  const [motivation, setMotivation] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function apply() {
    setBusy(true);
    setError('');
    try {
      const next = await apiFetch<PioneerMe>('/pioneers/apply', { method: 'POST', body: { motivation, agreedFeedback: agreed } });
      client.setQueryData(['pioneer'], next);
    } catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : 'Your application could not be sent. Try again.');
    } finally {
      setBusy(false);
    }
  }

  const applied = me.status === 'applied';
  return (
    <div className={styles.page}>
      <section className={styles.joinHero}>
        <div className={styles.joinCopy}>
          <span className={styles.eyebrow}><Compass size={14} aria-hidden /> LessonCloud Pioneers</span>
          <h1>Lead the change in your classroom or lecture hall.</h1>
          <p>
            Pioneers are the first teachers and lecturers to build with LessonCloud, in schools, colleges and
            universities. They try new things first, tell us what works in real classes, and shape what we make next.
          </p>
        </div>
        <img className={styles.joinArt} src="/pioneers/pioneer-banner.webp" alt="" width={1100} height={733} />
      </section>

      {applied && (
        <div className={styles.status} data-tone="info">
          <Check size={18} aria-hidden />
          <div>
            <strong>Your application is with us.</strong> You applied on {me.appliedAt ? date(me.appliedAt) : 'recently'}.
            We read every one and will tell you in your notifications.
          </div>
        </div>
      )}
      {(me.status === 'declined' || me.status === 'removed') && (
        <div className={styles.status} data-tone="muted">
          <div>
            <strong>{me.status === 'declined' ? 'Your last application wasn’t accepted.' : 'Your Pioneer status ended.'}</strong>{' '}
            {me.decisionNote ?? 'You’re welcome to apply again.'}
          </div>
        </div>
      )}

      <section className={styles.perks}>
        {PERKS(n).map(({ icon: Icon, title, text }) => (
          <div key={title} className={styles.perk}>
            <Icon size={20} aria-hidden />
            <strong>{title}</strong>
            <span>{text}</span>
          </div>
        ))}
      </section>

      {!applied && (
        <section className={styles.steps}>
          <h2>Three steps to apply</h2>
          <ol>
            <li className={styles.step} data-done={me.basicsDone || undefined}>
              <span className={styles.stepNo}>{me.basicsDone ? <Check size={16} /> : 1}</span>
              <div className={styles.stepBody}>
                <div className={styles.stepHead}>
                  <div>
                    <h3>Tell us about your teaching</h3>
                    <p>Where you teach, your board, classes and subjects. Two minutes.</p>
                  </div>
                  {me.basicsDone && !editing && (
                    <button type="button" className={styles.secondary} onClick={() => setEditing(true)}>Edit answers</button>
                  )}
                </div>
                {editing && (
                  <TeachingProfileForm
                    me={me}
                    basicsOnly
                    onSaved={(next) => {
                      if (next.basicsDone) setEditing(false);
                    }}
                  />
                )}
              </div>
            </li>
            <li className={styles.step} data-done={me.publicLessons > 0 || undefined}>
              <span className={styles.stepNo}>{me.publicLessons > 0 ? <Check size={16} /> : 2}</span>
              <div className={styles.stepBody}>
                <div className={styles.stepHead}>
                  <div>
                    <h3>Publish a lesson to Discover</h3>
                    <p>
                      {me.publicLessons > 0
                        ? `You have ${me.publicLessons} lesson${me.publicLessons === 1 ? '' : 's'} on Discover.`
                        : 'Share at least one lesson publicly. The credits it used come back to you too.'}
                    </p>
                  </div>
                  {me.publicLessons === 0 && (
                    <Link className={styles.secondary} href="/workspace/lessons">
                      <BookOpen size={15} aria-hidden /> Open my lessons
                    </Link>
                  )}
                </div>
              </div>
            </li>
            <li className={styles.step} data-locked={!me.canApply || undefined}>
              <span className={styles.stepNo}>{me.canApply ? 3 : <Lock size={14} />}</span>
              <div className={styles.stepBody}>
                <h3>Apply</h3>
                <p>{me.canApply ? 'One question, then it’s with us.' : 'Opens when the two steps above are done.'}</p>
                {me.canApply && (
                  <form
                    className={styles.form}
                    onSubmit={(e) => {
                      e.preventDefault();
                      void apply();
                    }}
                  >
                    <label className={styles.field}>
                      <span className={styles.label}>Why do you want to help shape LessonCloud?</span>
                      <textarea
                        className={styles.input}
                        rows={4}
                        maxLength={1000}
                        value={motivation}
                        onChange={(e) => setMotivation(e.target.value)}
                        placeholder="What would change in your class or lectures? What should we build?"
                        required
                      />
                    </label>
                    <label className={styles.check}>
                      <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} required />
                      <span>I’ll share honest feedback, including a short check-in each month.</span>
                    </label>
                    {error && <InlineProblem>{error}</InlineProblem>}
                    <div className={styles.formActions}>
                      <span />
                      <button className={styles.primary} disabled={busy || motivation.trim().length < 20 || !agreed}>
                        {busy ? 'Sending…' : 'Send my application'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </li>
          </ol>
        </section>
      )}
    </div>
  );
}

type Circle = {
  me: PioneerMe;
  since: string | null;
  circle: { pioneers: number; places: number; countries: number };
  roster: { number: number; name: string; city: string | null; country: string | null; you: boolean }[];
  impact: { lessons: number; learners: number; refilled: number };
};

function PioneerCircle({ me }: { me: PioneerMe }) {
  const { session } = useSession();
  const { n, date } = useFormat();
  const q = useQuery({
    queryKey: ['pioneer-circle'],
    queryFn: () => apiFetch<Circle>('/pioneers/circle'),
    staleTime: 60_000,
  });
  const first = session?.user.fullName?.trim().split(/\s+/)[0] ?? 'Pioneer';
  const data = q.data;
  const number = String(me.number ?? 0).padStart(3, '0');
  return (
    <div className={styles.page}>
      <section className={styles.circleHero}>
        <img className={styles.circleArt} src="/pioneers/pioneers-first-edition.webp" alt="" width={1600} height={900} />
        <div className={styles.circleShade} />
        <div className={styles.circleCopy}>
          <span className={styles.eyebrow}><Compass size={14} aria-hidden /> The Pioneer Circle</span>
          <h1>Thank you, {first}.</h1>
          <p>
            You are one of the educators leading change in classrooms and lecture halls. Every lesson you build
            and every note you send shapes LessonCloud for schools, colleges and universities everywhere.
          </p>
        </div>
      </section>

      <section className={styles.passport}>
        <img className={styles.badge} src="/pioneers/pioneer-badge.webp" alt="" width={160} height={160} />
        <div className={styles.passportText}>
          <span className={styles.passportLabel}>Pioneer</span>
          <strong className={styles.passportNo}>#{number}</strong>
          <span className={styles.hint}>
            {data?.since ? `Member since ${date(data.since)}` : 'Founding member'}
            {me.plusUntil && new Date(me.plusUntil) > new Date() ? ` · Plus on us until ${date(me.plusUntil)}` : ''}
          </span>
        </div>
        <div className={styles.passportActions}>
          <button type="button" className={styles.primary} onClick={() => window.dispatchEvent(new Event('lc:open-feedback'))}>
            <MessageSquareHeart size={16} aria-hidden /> Share feedback
          </button>
          <Link className={styles.secondary} href="/workspace/pioneers/profile">
            {me.passportDone ? 'Edit teaching profile' : 'Complete your Passport'}
          </Link>
        </div>
      </section>

      <section className={`${styles.passport} ${styles.hostCard}`}>
        <BookOpen size={34} aria-hidden/>
        <div className={styles.passportText}>
          <h2>Host an Academy workshop</h2>
          <p>Share a workshop ID, track attendance and confirm completion. Earn {n(WORKSHOP_REWARD)} credits once the first attendee finishes Day 2.</p>
        </div>
        <a className={styles.primary} target="_blank" rel="noopener noreferrer" href={(process.env.NEXT_PUBLIC_ACADEMY_ORIGIN || (process.env.NODE_ENV==='production'?'https://academy.lessoncloud.app':'http://localhost:3100'))+'/workshops#host'}>Manage workshops ↗</a>
      </section>
      {me.flagged && (
        <div className={styles.status} data-tone="warn">
          <div>
            <strong>We’ve missed you.</strong> Build a lesson or share feedback this month to keep your Pioneer status.
          </div>
        </div>
      )}

      <section className={styles.statGrid}>
        <Stat label="Your lessons on Discover" value={data ? n(data.impact.lessons) : '—'} />
        <Stat label="Learners reached" value={data ? n(data.impact.learners) : '—'} />
        <Stat label="Credits refilled" value={data ? n(data.impact.refilled) : '—'} />
        <Stat
          label="Pioneers in the Circle"
          value={data ? n(data.circle.pioneers) : '—'}
          note={data ? `from ${n(data.circle.places)} cities in ${n(data.circle.countries)} countr${data.circle.countries === 1 ? 'y' : 'ies'}` : undefined}
        />
      </section>

      <div className={styles.twoCol}>
        <section className={styles.card}>
          <h2>What’s yours</h2>
          <ul className={styles.perkList}>
            <li><Gift size={16} aria-hidden /> {n(PIONEER_WELCOME)} welcome credits, already in your balance</li>
            <li><Rocket size={16} aria-hidden /> {me.plusUntil ? `Plus until ${date(me.plusUntil)}` : 'Your current plan, with Pioneer perks on top'}</li>
            <li><Sparkles size={16} aria-hidden /> New features before anyone else</li>
            <li><BookOpen size={16} aria-hidden /> Publish &amp; Refill: lessons on Discover give back the credits they used</li>
            <li><MessageSquareHeart size={16} aria-hidden /> Your feedback goes straight to the team that builds LessonCloud</li>
          </ul>
        </section>
        <section className={styles.card}>
          <h2>Fellow Pioneers</h2>
          {data ? (
            <ul className={styles.roster}>
              {data.roster.map((r) => (
                <li key={r.number} data-you={r.you || undefined}>
                  <span className={styles.rosterNo}>#{String(r.number).padStart(3, '0')}</span>
                  <span className={styles.rosterName}>{r.you ? `${r.name} (you)` : r.name}</span>
                  {r.city && (
                    <span className={styles.rosterPlace}>
                      <MapPin size={12} aria-hidden /> {r.city}
                      {r.country ? `, ${labelOf(COUNTRIES, r.country)}` : ''}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.hint}>Loading…</p>
          )}
        </section>
      </div>
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className={styles.stat}>
      <strong>{value}</strong>
      <span>{label}</span>
      {note && <span className={styles.hint}>{note}</span>}
    </div>
  );
}
