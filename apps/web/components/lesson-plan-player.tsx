'use client';
import { noteActivity } from '../lib/activity';
import { LessonReferences } from './lesson-references';
import { useLessonModels } from '../lib/use-lesson-models';
import { returnPath } from '../lib/return-path';
import { LessonLicenseStatus, LessonLicenseTerms } from './lesson-license';
import { sketchfabModelId, type LessonLicense, type LessonLicenseType } from '@lessoncloud/types';
import { useLearningProfile } from '../lib/learning-profile';
import { useSession } from '../lib/session';
import { BrandLogo } from './brand-logo';
import Link from 'next/link';
import { LazyAnnotationFrame as AnnotationStudioFrame } from './lazy-annotation-frame';
import dynamic from 'next/dynamic';
import {
  chooseTemplate,
  lessonVisualSection,
  scaffoldDeck,
  type PresentationTemplateId,
} from '@lessoncloud/types';
import { LessonJourney } from './lesson-journey';
import { LessonAudienceQuestion } from './lesson-audience-question';
import { LessonPresentationControls } from './lesson-presentation-controls';
import { PlaygroundFullscreen } from './playground-fullscreen';
import { PresentShareButton } from './lesson-publish';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Clapperboard,
  FilePenLine,
  List,
  MessageCircle,
  Check,
  Eye,
  EyeOff,
  SlidersHorizontal,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  initialLessonActivityState,
  type LessonPlan,
  type ExperienceState,
} from '@lessoncloud/types';
import { apiFetch, apiDownload, API_PUBLIC_BASE } from '../lib/api';
import { useWatchJob } from '../lib/browser-notify';
import { LoadFailure, LearningLayout, Panel, Notice, control, action } from './learning-ui';
import { LessonActivity, type LessonAction } from './lesson-activity';
import { LibraryCopy } from './lesson-section-visual';
import { LoadingState, MODEL_HINTS } from './orbit-loader';
import { PresentationDeck } from './presentation-deck';
import { LessonSkeleton } from './skeletons';
import { ListenButton } from './listen-button';
import { LessonVoice } from '../lib/voice';

const LessonSectionVisual = dynamic(
  () => import('./lesson-section-visual').then((m) => m.LessonSectionVisual),
  {
    ssr: false,
    loading: () => <LoadingState variant="block" label="Loading 3D model…" hints={MODEL_HINTS} />,
  },
);
interface Progress {
  revision: number;
  state: {
    completed: string[];
    currentSection: string;
    activities: Record<string, ExperienceState>;
    feedback: string;
  };
}
interface Release {
  planId?: string;
  id: string;
  tenantId: string;
  owner: boolean;
  reviewed: boolean;
  visibility: 'private' | 'institution' | 'public';
  licensing?: LessonLicense | null;
  definition: LessonPlan;
  sourceExcerpts: {
    sourceId: string;
    passageId: string;
    title: string;
    page: number;
    text: string;
  }[];
}
interface Task {
  id: string;
  status: string;
  error: string | null;
  result?: { format: string };
}
export function LessonPlanPlayer({ id }: { id: string }) {
  const profile = useLearningProfile();
  const { session } = useSession();
  const [licenseType, setLicenseType] = useState<LessonLicenseType>('All-Rights-Reserved');
  // A template the teacher picked for a section while presenting (not saved).
  const [deckTemplate, setDeckTemplate] = useState<Record<string, PresentationTemplateId>>({});

  const [tenant, setTenant] = useState(''),
    [present, setPresent] = useState(false),
    [presenterTools, setPresenterTools] = useState(false),
    // Where the lesson was opened from; Teaching materials until the browser says otherwise.
    [backHref, setBackHref] = useState('/workspace'),
    [sectionId, setSectionId] = useState(''),
    [progress, setProgress] = useState<Progress | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [code, setCode] = useState(''),
    [shareId, setShareId] = useState(''),
    [taskId, setTaskId] = useState(''),
    [presentationTarget, setPresentationTarget] = useState<string | null>(null),
    [showExplanation, setShowExplanation] = useState(false),
    [outlineOpen, setOutlineOpen] = useState(false),
    [pausedStage, setPausedStage] = useState(false);
  const watchJob = useWatchJob();
  const stageRef = useRef<HTMLDivElement>(null);
  const pauseRef = useRef<HTMLDialogElement>(null);
  const discussionRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (pausedStage) pauseRef.current?.showModal();
    else pauseRef.current?.close();
  }, [pausedStage]);
  const pending = useRef<{
    eventKey: string;
    revision: number;
    sectionId: string;
    kind: 'complete' | 'activity';
    action?: unknown;
  } | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    setPresent(q.get('present') === 'true');
    setBackHref(returnPath(location.pathname, '/workspace'));
    localStorage.setItem('void-workspace-mode', 'learning');
    window.dispatchEvent(new Event('void-workspace-mode'));
  }, []);
  // A sharing link names its workspace; a signed-in person opening a bare link reads it from
  // their active workspace instead of hitting a dead end.
  useEffect(() => {
    const fromLink = new URLSearchParams(location.search).get('tenant');
    setTenant(fromLink || session?.tenant.id || session?.user.activeTenantId || '');
  }, [session?.tenant.id, session?.user.activeTenantId]);
  const q = useQuery({
    queryKey: ['lesson-release', id, tenant, present],
    queryFn: () =>
      apiFetch<{ release: Release; progress: Progress }>(
        `/learning/lesson-plans/releases/${id}?tenant=${tenant}${present ? '&present=true' : ''}`,
      ),
    enabled: !!tenant,
    retry: false,
    refetchInterval: (query) =>
      ['pending', 'revoking'].includes(query.state.data?.release.licensing?.status ?? '')
        ? 2500
        : false,
  });
  const shares = useQuery({
    queryKey: ['lesson-shares', id],
    queryFn: () =>
      apiFetch<{ shares: { id: string; revokedAt: string | null }[] }>(
        `/learning/lesson-plans/releases/${id}/shares`,
      ),
    enabled: !!q.data?.release.owner,
  });
  const task = useQuery({
    queryKey: ['lesson-export', taskId],
    queryFn: () => apiFetch<{ task: Task }>(`/learning/tasks/${taskId}`),
    enabled: !!taskId,
    refetchInterval: (q) =>
      ['completed', 'failed'].includes(q.state.data?.task.status ?? '') ? false : 1500,
  });
  useEffect(() => {
    if (q.data) {
      setProgress(q.data.progress);
      if (q.data.release.licensing) setLicenseType(q.data.release.licensing.licenseType);
      setSectionId(
        (v) =>
          v ||
          new URLSearchParams(location.search).get('section') ||
          q.data!.progress.state.currentSection,
      );
    }
  }, [q.data]);
  const r = q.error ? undefined : q.data?.release,
    def = r?.definition,
    s = def?.sections.find((s) => s.id === sectionId) ?? def?.sections[0],
    index = def?.sections.findIndex((x) => x.id === s?.id) ?? 0;
  useEffect(() => {
    if (present && r?.id) noteActivity('lesson_presented');
  }, [present, r?.id]);
  useEffect(() => {
    if (!sectionId || !def?.sections.some((section) => section.id === sectionId)) return;
    const url = new URL(location.href);
    url.searchParams.set('section', sectionId);
    window.history.replaceState(null, '', url);
  }, [sectionId, def]);
  useEffect(() => {
    setPresentationTarget(null);
    setShowExplanation(false);
    discussionRef.current?.close();
    stageRef.current?.scrollTo({ top: 0 });
  }, [s?.id, s?.minutes]);
  async function work(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function event(kind: 'complete' | 'activity', act?: LessonAction) {
    if (!progress || !s) return;
    const saved = pending.current ?? {
      eventKey: crypto.randomUUID(),
      revision: progress.revision,
      sectionId: s.id,
      kind,
      ...(act ? { action: { ...act, eventKey: crypto.randomUUID(), revision: 0 } } : {}),
    };
    pending.current = saved;
    try {
      const next = await apiFetch<Progress>(
        `/learning/lesson-plans/releases/${id}/events?tenant=${tenant}`,
        { method: 'POST', body: saved },
      );
      setProgress(next);
      pending.current = null;
      if (kind === 'complete') setSectionId(next.state.currentSection);
    } catch (e) {
      if ((e as { status?: number }).status === 409) {
        pending.current = null;
        const fresh = await q.refetch();
        if (fresh.data) setProgress(fresh.data.progress);
      }
      throw e;
    }
  }
  const companionSection = def && s ? lessonVisualSection(def, s) : undefined;
  const companionUrl = companionSection
    ? `${API_PUBLIC_BASE}/learning/lesson-plans/releases/${id}/visual?tenant=${tenant}&section=${companionSection.id}`
    : undefined;
  const nextModel = def?.sections.slice(index + 1)
    .map((section) => lessonVisualSection(def, section))
    .find((section) => section?.annotationStudio && section.id !== companionSection?.id);
  const modelCache = useLessonModels(
    [session?.user.id, tenant, id].join(':'),
    companionSection?.annotationStudio ? companionUrl : undefined,
    nextModel ? `${API_PUBLIC_BASE}/learning/lesson-plans/releases/${id}/visual?tenant=${tenant}&section=${nextModel.id}` : undefined,
  );
  const completed = progress?.state.completed.length ?? 0,
    done = !!def && completed === def.sections.length;
  const state = s
    ? (progress?.state.activities[s.id] ?? initialLessonActivityState())
    : initialLessonActivityState();
  const refs = s
    ? [...s.sourceRefs, ...(s.activity?.targets.flatMap((t) => t.sourceRefs) ?? [])]
    : [];
  const excerpts =
    r?.sourceExcerpts.filter((x) =>
      refs.some((y) => x.sourceId === y.sourceId && x.passageId === y.passageId),
    ) ?? [];
  const download = async () => {
    const blob = await apiDownload(`/learning/lesson-plans/exports/${taskId}/file`);
    const url = URL.createObjectURL(blob),
      a = document.createElement('a');
    a.href = url;
    a.download = `lessoncloud-lesson.${task.data?.task.result?.format ?? 'pdf'}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  // The section's 3D view and activity, shared by the reading layout and the slide deck.
  const renderInteraction = () =>
    s && def ? (
              <div className="lesson-interaction">
                {companionSection?.annotationStudio && (
                  <AnnotationStudioFrame
                    key={`studio:${companionSection.id}`}
                    title={companionSection.title}
                    document={companionSection.annotationStudio}
                    modelFormat={
                      companionSection.visual?.kind === 'asset'
                        ? companionSection.visual.media.format
                        : companionSection.activity?.scene.kind === 'model'
                          ? companionSection.activity.scene.media?.format
                          : undefined
                    }
                    mode="play"
                    modelUrl={companionUrl}
                    modelCache={modelCache}
                    minimal
                  />
                )}
                {!companionSection?.annotationStudio && companionSection?.visual && (
                  <LessonSectionVisual
                    visual={companionSection.visual}
                    sourceUrl={`${API_PUBLIC_BASE}/learning/lesson-plans/releases/${id}/visual?tenant=${tenant}&section=${companionSection.id}`}
                  />
                )}
                {(s.activity || companionSection?.activity) &&
                  !(
                    present &&
                    s.kind === 'quiz' &&
                    !s.activity?.steps.some(
                      (step) => step.kind === 'identify' || step.kind === 'operate',
                    )
                  ) && (
                    <LessonActivity
                      key={`visual:${s.id}`}
                      hideVisual={
                        !!s.visual ||
                        !!companionSection?.visual ||
                        !!companionSection?.annotationStudio
                      }
                      presentationTarget={present ? presentationTarget : undefined}
                      activity={s.activity ?? companionSection!.activity!}
                      companion={
                        s.activity?.scene.kind === 'none' &&
                        (s.kind !== 'quiz' ||
                          s.activity.steps.some(
                            (step) => step.kind === 'identify' || step.kind === 'operate',
                          ))
                          ? companionSection?.activity
                          : undefined
                      }
                      companionVisualUrl={companionUrl}
                      state={present ? initialLessonActivityState() : state}
                      busy={busy || !!pending.current}
                      onAction={(a) =>
                        void work(async () => {
                          await event('activity', a);
                        })
                      }
                      preview={!s.activity || (present && r.owner)}
                      exploreOnly={present || !s.activity || s.kind === 'exploration'}
                      presentation={present}
                      visualUrl={
                        s.activity
                          ? `${API_PUBLIC_BASE}/learning/lesson-plans/releases/${id}/visual?tenant=${tenant}&section=${s.id}`
                          : companionUrl
                      }
                    />
                  )}
                {!companionSection?.visual &&
                  def.sketchfabUrl &&
                  s.kind === 'exploration' &&
                  sketchfabModelId(def.sketchfabUrl) && (
                    <LibraryCopy uid={sketchfabModelId(def.sketchfabUrl)!} title={def.title} />
                  )}
                {present &&
                  s.activity &&
                  s.kind !== 'exploration' &&
                  (s.kind === 'quiz' ? (
                    <LessonAudienceQuestion key={`question:${s.id}`} activity={s.activity} />
                  ) : (
                    <dialog
                      ref={discussionRef}
                      className="lesson-discussion-dialog"
                      aria-label="Discuss this section"
                    >
                      <header>
                        <strong>{s.title}</strong>
                        <button type="button" onClick={() => discussionRef.current?.close()}>
                          Back to lesson
                        </button>
                      </header>
                      <LessonAudienceQuestion key={`question:${s.id}`} activity={s.activity} />
                    </dialog>
                  ))}
              </div>
    ) : null;
  const deckParts = (() => {
    const doc = companionSection?.annotationStudio;
    if (!doc) return [];
    return [...doc.annotations]
      .sort((a, b) => a.order_index - b.order_index)
      .map((a) => {
        const t = doc.translations.find((x) => x.annotation_id === a.id);
        return { label: t?.title || a.label, body: t?.body ?? '' };
      })
      .filter((x) => x.label.trim());
  })();
  // The section's slide deck: the one saved with the lesson, a template the teacher switched to,
  // or, for a presentation written before templates existed, one built from the section now.
  const deck = (() => {
    if (!present || !s || !def) return undefined;
    const picked = deckTemplate[s.id];
    if (!picked && s.slides) return s.slides;
    if (!picked && def.format !== 'presentation') return undefined;
    const quiz = def.sections
      .flatMap((x) => (x.kind === 'quiz' ? (x.activity?.steps ?? []) : []))
      .find((step) => step.kind === 'choice');
    const question =
      quiz?.kind === 'choice' && quiz.correctIds.length === 1
        ? {
            question: quiz.instruction,
            choices: quiz.choices.map((c) => c.label),
            answer: quiz.choices.findIndex((c) => c.id === quiz.correctIds[0]),
            explanation: quiz.explanation,
          }
        : undefined;
    const template = picked ?? chooseTemplate(s.role, def.title, !!question, s.title);
    if (!template) return undefined;
    return scaffoldDeck(template, {
      title: s.title,
      body: s.body,
      parts: deckParts.map((p) => p.label),
      ...(question && question.answer >= 0 ? { question } : {}),
    });
  })();

  return (
    <LessonVoice.Provider value={def?.voice}>
    <LearningLayout
      playground={true}
      title={def?.title ?? 'Open lesson'}
      description={
        present
          ? 'Interactive presentation · guide the room at your own pace.'
          : 'Explore the material, practise and save your own learning progress.'
      }
    >
      {q.isPending && tenant && <LessonSkeleton label="Loading lesson…" />}
      {!tenant && <LessonSkeleton label="Loading lesson…" />}
      {!def && !q.error && <h1 className="sr-only">Study lesson</h1>}
      {q.error && (
        <LoadFailure
          resource="this lesson"
          pending={q.isFetching}
          retry={() => void q.refetch()}
          href="/workspace/join"
          back="Open another code"
        />
      )}
      {error && (
        <Notice error>
          {error}{' '}
          {pending.current && (
            <button
              className={action}
              disabled={busy}
              onClick={() =>
                void work(async () => {
                  await event(pending.current!.kind);
                })
              }
            >
              Retry the saved interaction
            </button>
          )}
        </Notice>
      )}
      {def && r && s && (
        <div
          className={
            'lesson-playground lesson-playback lesson-experience' +
            (present ? ' presentation-visual-first' : '') +
            (present ? ' is-presenting' : '') +
            (presenterTools ? ' show-presenter-tools' : '') +
            (outlineOpen ? ' outline-open' : '')
          }
        >
          {present && (
            <div
              className="present-progress"
              role="progressbar"
              aria-label="Lesson progress"
              aria-valuemin={1}
              aria-valuemax={def.sections.length}
              aria-valuenow={index + 1}
              style={{ ['--p' as string]: `${((index + 1) / def.sections.length) * 100}%` }}
            />
          )}
          <header className="playground-header">
            <div className="playground-title">
              <Link href={backHref} aria-label="Back">
                <ArrowLeft size={18} />
              </Link>
              <BrandLogo kind="icon" size={36} className="playground-brand" />
              <div>
                <span className="playground-eyebrow">
                  {present ? 'Presenting lesson' : 'Study playground'}
                  {present && !r.reviewed && (
                    <span
                      className="playground-draft-badge"
                      title="Private draft · unverified teaching material"
                    >
                      <span aria-hidden="true" className="playground-draft-dot" />
                      Private draft
                      <span className="sr-only"> · unverified teaching material</span>
                    </span>
                  )}
                </span>
                <h1>{def.title}</h1>
              </div>
            </div>
            <nav className="playground-modes" aria-label="Lesson modes">
              {r.owner && r.planId && (
                <Link href={`/workspace/drafts/${r.planId}?section=${s.id}`}>
                  <FilePenLine size={15} />
                  Create
                </Link>
              )}
              <a
                aria-current={!present ? 'page' : undefined}
                aria-label={present ? 'Switch to study' : 'Study mode'}
                href={`/workspace/lessons/${id}?tenant=${tenant}&section=${s.id}`}
              >
                <BookOpen size={15} />
                Study
              </a>
              {r.owner && (
                <a
                  aria-current={present ? 'page' : undefined}
                  aria-label="Present lesson"
                  href={`/workspace/lessons/${id}?tenant=${tenant}&present=true&section=${s.id}`}
                >
                  <Clapperboard size={15} />
                  Present
                </a>
              )}
            </nav>
            {present && r.owner && <PresentShareButton release={r} />}
            {present && (
              <button
                className={action + ' present-tools-btn'}
                aria-pressed={presenterTools}
                aria-label={presenterTools ? 'Hide presenter tools' : 'Presenter tools'}
                title={presenterTools ? 'Hide presenter tools' : 'Presenter tools'}
                onClick={() => setPresenterTools(!presenterTools)}
              >
                <SlidersHorizontal size={16} aria-hidden />
                <span>{presenterTools ? 'Hide presenter tools' : 'Presenter tools'}</span>
              </button>
            )}
            <PlaygroundFullscreen />
          </header>
          {!present && (
            <div className="study-status-bar">
              <button
                type="button"
                className="study-outline-toggle"
                aria-expanded={outlineOpen}
                onClick={() => setOutlineOpen(!outlineOpen)}
              >
                <List size={18} />
                Section {index + 1} of {def.sections.length}
              </button>
              <span>
                {def.durationMinutes} min · {def.audience}
              </span>
              {!r.reviewed && (
                <details className="snapshot-status">
                  <summary>Private study snapshot</summary>
                  <p>
                    Unpublished material for your own review. It cannot be shared with other
                    learners.
                  </p>
                </details>
              )}
              <span role="status">
                {busy ? 'Saving…' : `${completed} of ${def.sections.length} complete`}
              </span>
            </div>
          )}
          <div className="playground-playback-body">
            {!present && (
              <aside className="study-path">
                <LessonJourney
                  sections={def.sections}
                  currentId={s.id}
                  completed={progress?.state.completed ?? []}
                  disabled={busy || !!pending.current}
                  onNavigate={(next) => {
                    setSectionId(next);
                    setOutlineOpen(false);
                  }}
                />
              </aside>
            )}
            <div ref={stageRef} className="playground-stage lesson-reading-stage">
              {!present && (
                <div className="study-section-context" role="status">
                  <span>
                    Section {index + 1} / {def.sections.length}
                  </span>
                  <span>
                    {s.kind === 'quiz'
                      ? 'Check your understanding'
                      : s.kind === 'exploration'
                        ? 'Explore and discover'
                        : s.kind === 'recap'
                          ? 'Bring it together'
                          : 'Read and explore'}
                  </span>
                </div>
              )}
              <section className="lesson-content" data-kind={s.kind}>
                {deck ? (
                  <PresentationDeck
                    key={`deck:${s.id}:${deck.template}`}
                    deck={deck}
                    language={def.language}
                    title={s.title}
                    parts={deckParts}
                    visualName={companionSection?.visual?.kind === 'picture' ? 'picture' : 'model'}
                    model={companionSection || s.activity ? renderInteraction() : undefined}
                    onTemplate={(template) =>
                      setDeckTemplate((all) => ({ ...all, [s.id]: template }))
                    }
                  />
                ) : (
                  <>
                <header className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="text-sm text-ink-dim">
                      {s.kind} · {s.minutes} minutes
                    </p>
                    <h2
                      className={
                        'mt-2 font-semibold tracking-tight ' +
                        (present ? 'text-3xl sm:text-4xl' : 'text-2xl')
                      }
                    >
                      {s.title}
                    </h2>
                  </div>
                </header>
                {(!present || s.kind !== 'quiz') && (
                  <div className="lesson-explanation">
                    {!present && s.kind === 'quiz' ? (
                      <details className="quiz-context">
                        <summary>About this activity</summary>
                        <p className="lesson-prose">{s.body}</p>
                      </details>
                    ) : (
                      <>
                        <p
                          className={
                            'lesson-prose' +
                            (present && s.body.length > 420 && !showExplanation
                              ? ' is-collapsed'
                              : '')
                          }
                        >
                          {s.body}
                        </p>
                        {!present && (
                          <ListenButton
                            label
                            className="mt-2"
                            text={`${s.title}. ${s.body}`}
                            language={def.language}
                          />
                        )}
                      </>
                    )}

                    {present && s.activity && !['quiz', 'exploration'].includes(s.kind) && (
                      <button
                        type="button"
                        className="audience-discuss"
                        onClick={() => discussionRef.current?.showModal()}
                      >
                        <MessageCircle size={18} />
                        Discuss this section
                      </button>
                    )}
                    {present && s.body.length > 420 && (
                      <button
                        type="button"
                        aria-expanded={showExplanation}
                        onClick={() => setShowExplanation(!showExplanation)}
                      >
                        {showExplanation ? <EyeOff size={16} /> : <Eye size={16} />}
                        {showExplanation ? 'Hide explanation' : 'Read explanation'}
                      </button>
                    )}
                  </div>
                )}
                {renderInteraction()}
                  </>
                )}
                {present && presenterTools && (
                  <aside className="presenter-notes" aria-label="Presenter notes">
                    <header>
                      <strong>Presenter notes</strong>
                      <span>Visible on this screen · hide before sharing it</span>
                    </header>
                    <p>
                      {s.notes || 'No teaching notes for this section. Add them in Create mode.'}
                    </p>
                    <p>Up next: {def.sections[index + 1]?.title ?? 'End of lesson'}</p>
                  </aside>
                )}
              </section>
              {!!excerpts.length && (
                <details className="rounded-xl border border-hairline p-4">
                  <summary className="cursor-pointer">Sources for this section</summary>
                  {excerpts.map((x) => (
                    <blockquote
                      className="mt-4 border-l-2 border-hairline pl-4 text-sm"
                      key={`${x.sourceId}:${x.passageId}`}
                    >
                      {x.text}
                      <cite className="mt-2 block">
                        {x.title} · page {x.page}
                      </cite>
                    </blockquote>
                  ))}
                </details>
              )}
              {!present && (done || s.kind === 'recap') && (
                <Panel>
                  <h2 className="text-2xl font-semibold">
                    {done ? 'Your lesson recap' : 'Lesson takeaways'}
                  </h2>
                  <p>{def.summary}</p>
                  <ul className="list-disc space-y-2 pl-5">
                    {def.objectives.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                  {Object.entries(progress?.state.activities ?? {})
                    .filter(([, v]) => v.mistakes > 0)
                    .map(([sid, v]) => (
                      <p key={sid}>
                        Revisit {def.sections.find((x) => x.id === sid)?.title}: {v.mistakes}{' '}
                        incorrect interactions before completion.
                      </p>
                    ))}
                  <p className="text-sm text-ink-dim">
                    Your practice feedback is formative. It is not a certificate or professional
                    assessment.
                  </p>
                </Panel>
              )}
              {!present && <LessonReferences plan={def} />}
              <details className="lesson-options playback-admin" open={!present && done}>
                <summary>Export and sharing</summary>
                <div className="space-y-4 pt-4">
                  <h2 className="text-lg font-semibold">Keep or share this lesson</h2>
                  <LessonLicenseStatus license={r.licensing} />
                  {r.owner && r.licensing?.status === 'pending' && (
                    <button
                      className={action}
                      disabled={busy}
                      onClick={() =>
                        void work(async () => {
                          await apiFetch(`/learning/lesson-plans/releases/${id}/visibility`, {
                            method: 'PATCH',
                            body: { visibility: 'private' },
                          });
                          await q.refetch();
                        })
                      }
                    >
                      Cancel public publication
                    </button>
                  )}
                  {r.owner && r.reviewed && (
                    <LessonLicenseTerms
                      value={licenseType}
                      onChange={setLicenseType}
                      disabled={
                        busy ||
                        ['pending', 'active', 'revoking'].includes(r.licensing?.status ?? '')
                      }
                    />
                  )}
                  {r.owner && r.reviewed && (
                    <label className="grid max-w-xl gap-2">
                      Lesson visibility
                      <select
                        className={control}
                        value={r.visibility}
                        disabled={busy}
                        onChange={(e) =>
                          void work(async () => {
                            await apiFetch(`/learning/lesson-plans/releases/${id}/visibility`, {
                              method: 'PATCH',
                              body: {
                                visibility: e.target.value,
                                licenseType,
                              },
                            });
                            await q.refetch();
                          })
                        }
                      >
                        <option value="private">Private · explicit invitations only</option>
                        {profile?.workspace.kind === 'organization' &&
                          profile.persona === 'teacher' && (
                            <option value="institution">
                              Institution-only · workspace members
                            </option>
                          )}
                        <option value="public">Public to everyone</option>
                      </select>
                    </label>
                  )}

                  {r.owner &&
                    r.licensing &&
                    (r.licensing.status === 'failed' ||
                      (r.licensing.status === 'revoking' && r.licensing.error)) && (
                      <button
                        className={action}
                        disabled={busy}
                        onClick={() =>
                          void work(async () => {
                            await apiFetch(`/learning/lesson-plans/releases/${id}/visibility`, {
                              method: 'PATCH',
                              body: {
                                visibility: r.licensing!.intent,
                                licenseType: r.licensing!.licenseType,
                              },
                            });
                            await q.refetch();
                          })
                        }
                      >
                        Retry licence transaction
                      </button>
                    )}
                  <div className="flex flex-wrap gap-3">
                    {[
                      ['pdf', 'student', 'Download personal PDF'],
                      ...(r.owner
                        ? [
                            ['pdf', 'teacher', 'Export teacher PDF'],
                            ['pptx', 'teacher', 'Export editable PPTX'],
                          ]
                        : []),
                    ].map(([format, audience, label]) => (
                      <button
                        className={action}
                        key={`${format}-${audience}`}
                        disabled={
                          busy || ['queued', 'active'].includes(task.data?.task.status ?? '')
                        }
                        onClick={() =>
                          void work(async () => {
                            const value = await apiFetch<{ task: Task }>(
                              `/learning/lesson-plans/releases/${id}/exports?tenant=${tenant}`,
                              { method: 'POST', body: { format, audience } },
                            );
                            setTaskId(value.task.id);
                            watchJob(value.task.id, 'export', def?.title);
                          })
                        }
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {taskId && (
                    <Notice>
                      {task.data?.task.status === 'completed' ? (
                        <button className={action} onClick={() => void work(download)}>
                          Save export file
                        </button>
                      ) : task.data?.task.status === 'failed' ? (
                        task.data.task.error
                      ) : (
                        'Preparing your file in the background…'
                      )}
                    </Notice>
                  )}
                  <LessonLicenseStatus license={r.licensing} />
                  {r.owner && r.licensing?.status === 'pending' && (
                    <button
                      className={action}
                      disabled={busy}
                      onClick={() =>
                        void work(async () => {
                          await apiFetch(`/learning/lesson-plans/releases/${id}/visibility`, {
                            method: 'PATCH',
                            body: { visibility: 'private' },
                          });
                          await q.refetch();
                        })
                      }
                    >
                      Cancel public publication
                    </button>
                  )}
                  {r.owner && r.reviewed && (
                    <LessonLicenseTerms
                      value={licenseType}
                      onChange={setLicenseType}
                      disabled={
                        busy ||
                        ['pending', 'active', 'revoking'].includes(r.licensing?.status ?? '')
                      }
                    />
                  )}
                  {r.owner && r.reviewed && (
                    <div className="space-y-3 border-t border-hairline pt-4">
                      <p className="text-sm text-ink-dim">
                        Students sign in and open this code. It grants only lesson access; their
                        answers stay private.
                      </p>
                      <button
                        className={action}
                        disabled={busy}
                        onClick={() =>
                          void work(async () => {
                            const value = await apiFetch<{
                              code: string;
                              shareId: string;
                            }>(`/learning/lesson-plans/releases/${id}/shares`, {
                              method: 'POST',
                            });
                            setCode(value.code);
                            setShareId(value.shareId);
                            await shares.refetch();
                          })
                        }
                      >
                        Create lesson link
                      </button>
                      {code && (
                        <div className="space-y-3">
                          <label className="grid gap-2">
                            Lesson sharing link
                            <input
                              readOnly
                              className={control}
                              value={`${location.origin}/learn/join?code=${code}`}
                            />
                          </label>
                          <label className="grid gap-2">
                            Lesson code
                            <input readOnly className={control} value={code} />
                          </label>
                        </div>
                      )}
                      {shares.data?.shares
                        .filter((x) => !x.revokedAt)
                        .map((x) => (
                          <button
                            key={x.id}
                            className={action}
                            disabled={busy}
                            onClick={() =>
                              void work(async () => {
                                await apiFetch(`/learning/lesson-plans/shares/${x.id}`, {
                                  method: 'DELETE',
                                });
                                if (x.id === shareId) setCode('');
                                await shares.refetch();
                              })
                            }
                          >
                            Revoke {x.id === shareId ? 'this link' : `link ${x.id.slice(0, 6)}`}
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              </details>
            </div>
          </div>
          {!present && (
            <footer className="study-continue-bar">
              <button
                type="button"
                disabled={index === 0 || busy || !!pending.current}
                onClick={() => setSectionId(def.sections[index - 1]!.id)}
              >
                <ArrowLeft size={18} />
                Previous
              </button>
              <div>
                <strong>
                  {done
                    ? 'Lesson complete'
                    : progress?.state.completed.includes(s.id)
                      ? 'Section completed'
                      : ['quiz', 'practice'].includes(s.kind) && state.status !== 'completed'
                        ? 'Complete the activity to continue'
                        : 'Ready for the next section?'}
                </strong>
                <span>{def.sections[index + 1]?.title ?? 'Review your lesson takeaways'}</span>
              </div>
              <button
                type="button"
                className="lesson-primary"
                disabled={
                  busy ||
                  !!pending.current ||
                  (done && index === def.sections.length - 1) ||
                  (['quiz', 'practice'].includes(s.kind) && state.status !== 'completed')
                }
                onClick={() =>
                  void work(async () => {
                    await event('complete');
                  })
                }
              >
                {busy ? (
                  'Saving…'
                ) : done && index === def.sections.length - 1 ? (
                  <>
                    <Check size={18} />
                    Saved
                  </>
                ) : (
                  <>
                    {s.kind === 'recap'
                      ? 'Finish lesson'
                      : progress?.state.completed.includes(s.id)
                        ? 'Continue'
                        : 'Save & continue'}
                    <ArrowRight size={18} />
                  </>
                )}
              </button>
            </footer>
          )}
          {present && (
            <div className="present-dock">
              <button
                type="button"
                className="present-pause-btn"
                aria-label="Pause screen"
                title="Pause screen"
                onClick={() => setPausedStage(true)}
              >
                <EyeOff size={16} />
              </button>
              <LessonPresentationControls
                language={def.language}
                section={s}
                index={index}
                sections={def.sections}
                targets={
                  ['exploration', 'explanation', 'practice'].includes(s.kind)
                    ? ((s.activity ?? companionSection?.activity)?.targets.filter(
                        (t) => t.placement !== 'unplaced',
                      ) ?? [])
                    : []
                }
                paused={pausedStage}
                onNavigate={setSectionId}
                onTarget={setPresentationTarget}
              />
            </div>
          )}
          {present && (
            <dialog
              ref={pauseRef}
              className="presentation-pause-screen"
              onCancel={() => setPausedStage(false)}
              onClose={() => setPausedStage(false)}
              aria-label="Presentation paused"
            >
              <h2>Let’s talk about it.</h2>
              <p>The lesson is paused on this screen.</p>
              <button
                type="button"
                autoFocus
                onClick={() => setPausedStage(false)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setPausedStage(false);
                }}
              >
                Resume presentation
              </button>
            </dialog>
          )}
        </div>
      )}
    </LearningLayout>
    </LessonVoice.Provider>
  );
}
