'use client';
/**
 * The pieces that move a finished lesson towards students: what state it is in, how ready it is,
 * a link students can open (with a QR code), and what happened after it was shared.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import {
  CircleCheck,
  Circle,
  Copy,
  ExternalLink,
  Users,
  BookOpen,
  Trophy,
  Share2,
  Send,
  X,
  Gift,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { LessonPlan } from '@lessoncloud/types';
import { apiFetch } from '../lib/api';
import { useRegionalSettings } from '../lib/regional-settings';
import { REFILL_HOLD_DAYS } from '../lib/free-credits';
import { action } from './learning-ui';
import { InlineProblem } from './ui/problem';

export type Audience = 'private' | 'link' | 'institution' | 'public';

export interface PublishedRelease {
  revision: number;
  reviewed?: boolean;
  visibility?: 'private' | 'institution' | 'public';
  shared?: boolean;
  licensing?: { status?: string } | null;
}

/** Where a lesson stands, in the words a teacher uses. */
export function lessonStatus(release: PublishedRelease | null | undefined) {
  if (!release?.reviewed) return { state: 'draft', label: 'Draft' } as const;
  if (release.visibility === 'public')
    return release.licensing?.status === 'pending'
      ? ({ state: 'public', label: 'Public · licence pending' } as const)
      : ({ state: 'public', label: 'Public in Discover' } as const);
  if (release.visibility === 'institution')
    return { state: 'institution', label: 'Shared with your institution' } as const;
  if (release.shared) return { state: 'link', label: 'Shared by link' } as const;
  return { state: 'private', label: 'Ready · only you' } as const;
}

export function audienceOf(release: PublishedRelease | null | undefined): Audience {
  const state = lessonStatus(release).state;
  // A lesson that was never published starts with Public selected.
  return state === 'draft' ? 'public' : state;
}

export function joinUrl(code: string) {
  return `${window.location.origin}/learn/join?code=${encodeURIComponent(code)}`;
}

/** A link students sign in to open, with copy, open and a QR code for the classroom screen. */
export function LessonShareLink({ code, large = false }: { code: string; large?: boolean }) {
  const [copied, setCopied] = useState(false),
    [qr, setQr] = useState('');
  const url = joinUrl(code);
  useEffect(() => {
    let active = true;
    void import('qrcode')
      .then((QR) => QR.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }))
      .then((svg) => active && setQr(svg))
      .catch(() => active && setQr(''));
    return () => {
      active = false;
    };
  }, [url]);
  return (
    <div className="lesson-share-link" data-large={large || undefined}>
      <div className="lesson-share-link-copy">
        <span>Students sign in with this link. Their answers stay private to them.</span>
        <div>
          <input readOnly value={url} aria-label="Lesson link" onFocus={(e) => e.target.select()} />
          <button
            type="button"
            className={action}
            onClick={() =>
              void navigator.clipboard.writeText(url).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1600);
              })
            }
          >
            <Copy size={15} aria-hidden />
            {copied ? 'Copied' : 'Copy link'}
          </button>
          <a className={action} href={url} target="_blank" rel="noreferrer">
            <ExternalLink size={15} aria-hidden />
            Open
          </a>
        </div>
      </div>
      {qr && (
        <figure className="lesson-share-qr">
          {/* SVG generated locally from the lesson link. */}
          <div aria-hidden dangerouslySetInnerHTML={{ __html: qr }} />
          <figcaption>Scan to open</figcaption>
        </figure>
      )}
    </div>
  );
}

const seenKey = (id: string) => `lesson-ready:${id}`;
interface Seen {
  previewed?: boolean;
  visited?: string[];
}
function readSeen(id: string): Seen {
  try {
    return JSON.parse(localStorage.getItem(seenKey(id)) ?? '{}') as Seen;
  } catch {
    return {};
  }
}
/** Remembers, on this device, that the author previewed the lesson or opened a section. */
export function noteLessonProgress(id: string | undefined, change: { previewed?: true; section?: string }) {
  if (!id || typeof localStorage === 'undefined') return;
  const seen = readSeen(id);
  if (change.previewed) seen.previewed = true;
  if (change.section && !seen.visited?.includes(change.section))
    seen.visited = [...(seen.visited ?? []), change.section].slice(-200);
  localStorage.setItem(seenKey(id), JSON.stringify(seen));
  window.dispatchEvent(new Event('lesson-ready'));
}

export interface ReadinessItem {
  key: string;
  label: string;
  done: boolean;
}

/** A short checklist that ticks itself as the author does the work. */
export function useLessonReadiness(
  id: string | undefined,
  draft: LessonPlan | null,
  published: boolean,
): ReadinessItem[] {
  const [seen, setSeen] = useState<Seen>({});
  useEffect(() => {
    if (!id) return;
    const sync = () => setSeen(readSeen(id));
    sync();
    window.addEventListener('lesson-ready', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('lesson-ready', sync);
      window.removeEventListener('storage', sync);
    };
  }, [id]);
  if (!draft) return [];
  const quizzes = draft.sections.filter((s) => s.kind === 'quiz' || s.activity);
  const proposed = draft.sections.some((s) =>
    s.activity?.targets.some((t) => t.placement && t.placement !== 'confirmed'),
  );
  const hasPins = draft.sections.some((s) => s.activity?.targets.length || s.annotationStudio);
  return [
    { key: 'preview', label: 'Previewed it in Study or Present', done: !!seen.previewed },
    {
      key: 'quiz',
      label: quizzes.length
        ? `Opened every question section (${quizzes.filter((s) => seen.visited?.includes(s.id)).length}/${quizzes.length})`
        : 'No questions to check',
      done: quizzes.every((s) => seen.visited?.includes(s.id)),
    },
    {
      key: 'pins',
      label: proposed
        ? 'Confirm the proposed 3D pins'
        : hasPins
          ? '3D pins confirmed'
          : 'No 3D pins to confirm',
      done: !proposed,
    },
    { key: 'publish', label: 'Published for students', done: published },
  ];
}

export function ReadinessList({ items }: { items: ReadinessItem[] }) {
  return (
    <ul className="lesson-readiness-list">
      {items.map((item) => (
        <li key={item.key} data-done={item.done || undefined}>
          {item.done ? <CircleCheck size={16} aria-hidden /> : <Circle size={16} aria-hidden />}
          <span>{item.label}</span>
          <span className="sr-only">{item.done ? 'done' : 'not yet'}</span>
        </li>
      ))}
    </ul>
  );
}

export interface LessonImpactCounts {
  opened: number;
  learners: number;
  finished: number;
}

/** Publish & Refill numbers for one lesson. */
export type LessonRefillState = { used: number; pending: number; releaseAt: string | null; released: number };

export function useLessonRefill(planId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['lesson-refill', planId],
    enabled: !!planId && enabled,
    queryFn: () => apiFetch<LessonRefillState>(`/learning/lesson-plans/${planId}/refill`),
    staleTime: 30_000,
  });
}

/**
 * What publishing does to this lesson's credits: what its AI work used, what is on its way back and
 * when, and what leaving Discover would take back. `choice` is the audience being chosen.
 */
export function LessonRefillNotice({
  refill,
  isPublic,
  choice,
}: {
  refill: LessonRefillState | undefined;
  isPublic: boolean;
  choice: string;
}) {
  const { formatNumber, formatter } = useRegionalSettings();
  const formatDate = (d: Date) => formatter?.format(d) ?? d.toLocaleDateString();
  if (!refill || (!refill.used && !refill.pending && !refill.released)) return null;
  const uncovered = Math.max(refill.used - refill.pending - refill.released, 0);
  const leaving = isPublic && choice !== 'public';
  let text: React.ReactNode;
  if (leaving && (refill.pending || refill.released))
    text = (
      <>
        Leaving Discover{' '}
        {refill.released ? <>takes back {formatNumber(refill.released)} refilled credits</> : null}
        {refill.released && refill.pending ? ' and ' : ''}
        {refill.pending ? <>cancels {formatNumber(refill.pending)} credits on their way</> : null}.
      </>
    );
  else if (isPublic && refill.pending)
    text = (
      <>
        <strong>Publish &amp; Refill:</strong> {formatNumber(refill.pending)} credits arrive
        {refill.releaseAt ? <> on {formatDate(new Date(refill.releaseAt))}</> : null} while the lesson
        stays on Discover.
      </>
    );
  else if (isPublic && !uncovered)
    text = (
      <>
        <strong>Publish &amp; Refill:</strong> all {formatNumber(refill.released)} credits this lesson used
        are back in your balance.
      </>
    );
  else if (uncovered)
    text = (
      <>
        <strong>Publish &amp; Refill:</strong> this lesson’s AI work used {formatNumber(uncovered)} credits
        {refill.released || refill.pending ? ' not yet refilled' : ''}. Publish it to Discover and they
        come back {REFILL_HOLD_DAYS} days later, while it stays public.
      </>
    );
  else return null;
  return (
    <p className="lesson-publish-reward" data-tone={leaving ? 'warn' : undefined}>
      <Gift size={16} aria-hidden />
      <span>{text}</span>
    </p>
  );
}

export function useLessonImpact(planId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['lesson-impact', planId],
    enabled: !!planId && enabled,
    queryFn: () => apiFetch<LessonImpactCounts>(`/learning/lesson-plans/${planId}/impact`),
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
}

/** Who opened, studied and finished the lesson since it was shared. */
export function LessonImpact({ counts }: { counts: LessonImpactCounts }) {
  const items = [
    { icon: Users, value: counts.opened, label: counts.opened === 1 ? 'learner opened it' : 'learners opened it' },
    { icon: BookOpen, value: counts.learners, label: 'studying' },
    { icon: Trophy, value: counts.finished, label: 'finished' },
  ];
  return (
    <div className="lesson-impact" aria-label="How learners used this lesson">
      {items.map(({ icon: Icon, value, label }) => (
        <div key={label}>
          <Icon size={16} aria-hidden />
          <strong>{value.toLocaleString()}</strong>
          <span>{label}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * Present's "Share with students": the published lesson's link and QR code on the classroom
 * screen, or a way to publish first when this is a draft preview.
 */
export function PresentShareButton({
  release,
}: {
  release: { id: string; planId?: string; reviewed: boolean };
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const client = useQueryClient();
  const [code, setCode] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const shares = useQuery({
    queryKey: ['lesson-shares', release.id],
    enabled: release.reviewed,
    queryFn: () =>
      apiFetch<{ shares: { id: string; code: string | null; revokedAt: string | null }[] }>(
        `/learning/lesson-plans/releases/${release.id}/shares`,
      ),
  });
  const shown = code || shares.data?.shares.find((s) => s.code && !s.revokedAt)?.code || '';
  async function create() {
    setBusy(true);
    setError('');
    try {
      const r = await apiFetch<{ code: string }>(
        `/learning/lesson-plans/releases/${release.id}/shares`,
        { method: 'POST' },
      );
      setCode(r.code);
      void client.invalidateQueries({ queryKey: ['lesson-shares', release.id] });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        type="button"
        className="present-share-btn"
        title="Share with students"
        aria-label="Share with students"
        onClick={() => dialog.current?.showModal()}
      >
        <Share2 size={16} aria-hidden />
      </button>
      <dialog
        ref={dialog}
        className="lesson-publish-modal"
        aria-labelledby="present-share-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
      >
        <div className="lesson-publish-head">
          <div>
            <h2 id="present-share-title">Share with students</h2>
            <p>Students open the lesson on their own devices and work through it at their pace.</p>
          </div>
          <button
            type="button"
            className="lesson-publish-close"
            aria-label="Close"
            onClick={() => dialog.current?.close()}
          >
            <X size={18} />
          </button>
        </div>
        <div className="lesson-publish-body grid gap-3">
          {error && <InlineProblem>{error}</InlineProblem>}
          {!release.reviewed ? (
            <>
              <p className="lesson-publish-current">
                You’re presenting a draft. Publish it first, then share its link here. Publish it
                to Discover and the credits it used come back to you.
              </p>
              {release.planId && (
                <Link className="lesson-publish-primary" href={`/workspace/drafts/${release.planId}?publish=1`}>
                  <Send size={15} aria-hidden />
                  Publish this lesson
                </Link>
              )}
            </>
          ) : shown ? (
            <LessonShareLink code={shown} large />
          ) : (
            <button type="button" className="lesson-publish-primary" disabled={busy || shares.isPending} onClick={() => void create()}>
              <Send size={15} aria-hidden />
              {busy ? 'Creating link…' : 'Create student link'}
            </button>
          )}
        </div>
      </dialog>
    </>
  );
}
