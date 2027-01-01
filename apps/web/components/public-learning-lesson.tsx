'use client';
import { AnnotationStudioFrame } from './annotation-studio-frame';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Globe,
  Layers,
  Maximize2,
  Minimize2,
  Play,
  Users,
  X,
} from 'lucide-react';
import { LessonLicenseStatus } from './lesson-license';
import { LESSON_LANGUAGES, type LessonLicense, type LessonPlan } from '@lessoncloud/types';
import { apiFetch, API_PUBLIC_BASE } from '../lib/api';
import { Notice, action } from './learning-ui';
import { BrandLogo } from './brand-logo';
import { ListenButton } from './listen-button';
import { LessonVoice } from '../lib/voice';
import { PresentationDeck } from './presentation-deck';
import { LessonSkeleton } from './skeletons';
import { ReportContent } from './report-content';
import { LessonReferences } from './lesson-references';

const Visual = dynamic(() => import('./learning-visual'), { ssr: false });
const LessonSectionVisual = dynamic(() => import('./lesson-section-visual').then((m) => m.LessonSectionVisual), { ssr: false });

type Section = LessonPlan['sections'][number];

const ROLE_LABEL: Record<string, string> = {
  hook: 'Hook',
  explore: '3D explore',
  explain: 'Explain',
  activity: 'Activity',
  flipped: 'Flipped',
  quiz: 'Check',
  recap: 'Recap',
};

/** The public page a shared lesson link opens: an overview, and a full-screen presentation. */
export function PublicLearningLesson({ id }: { id: string }) {
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [presenting, setPresenting] = useState(false);
  const q = useQuery({
    queryKey: ['public-lesson', id],
    queryFn: () =>
      apiFetch<{
        licensing?: LessonLicense;
        definition: LessonPlan;
        lesson: { title: string; tenantId: string };
      }>(`/learning/public-lessons/${id}`),
    retry: false,
  });
  const d = q.error ? undefined : q.data?.definition;
  const sections = d?.sections ?? [];
  const s = sections[Math.min(index, Math.max(0, sections.length - 1))];
  const go = (i: number) => {
    const next = Math.max(0, Math.min(sections.length - 1, i));
    setIndex(next);
    setSelected(null);
    // The address names the section, so a copied link or a QR code opens the same one.
    const url = new URL(window.location.href);
    if (sections[next]) url.searchParams.set('section', sections[next].id);
    window.history.replaceState(window.history.state, '', url);
  };
  useEffect(() => {
    const asked = new URLSearchParams(window.location.search).get('section');
    const at = d?.sections.findIndex((x) => x.id === asked) ?? -1;
    if (at > 0) setIndex(at);
  }, [d]);
  const visualUrl = (x: Section) =>
    `${API_PUBLIC_BASE}/learning/public-lessons/${id}/visual?section=${x.id}`;

  /** The section's 3D model or interactive scene, if it has one. */
  const model = (x: Section) =>
    x.annotationStudio ? (
      <AnnotationStudioFrame
        key={x.id}
        title={x.title}
        document={x.annotationStudio}
        modelFormat={
          x.visual?.kind === 'asset'
            ? x.visual.media.format
            : x.activity?.scene.kind === 'model'
              ? x.activity.scene.media?.format
              : undefined
        }
        mode="play"
        modelUrl={visualUrl(x)}
      />
    ) : x.activity && x.activity.scene.kind !== 'none' ? (
      <Visual
        activity={x.activity}
        selected={selected}
        onSelect={setSelected}
        exploded={false}
        isolated={null}
        visualUrl={visualUrl(x)}
      />
    ) : x.visual && x.visual.kind !== 'none' && x.visual.kind !== 'sketchfab' ? (
      <LessonSectionVisual visual={x.visual} sourceUrl={visualUrl(x)} />
    ) : null;

  const language = LESSON_LANGUAGES.find((l) => l.code === d?.language)?.label;

  return (
    <LessonVoice.Provider value={d?.voice}>
    <main id="main" className="pub-lesson">
      <header className="pub-bar">
        <Link href="/" className="pub-brand" aria-label="LessonCloud home">
          <BrandLogo kind="icon" size={30} />
          <span>LessonCloud</span>
        </Link>
        <nav>
          <Link href="/learn/discover?tab=lessons">Explore lessons</Link>
          <Link
            className="pub-signin"
            href={`/login?next=${encodeURIComponent(`/workspace/discover?lesson=${id}`)}`}
          >
            Sign in
          </Link>
        </nav>
      </header>

      {q.isPending && <LessonSkeleton label="Opening the lesson…" />}

      {!q.isPending && !s && (
        <section className="pub-missing">
          <h1>Lesson unavailable</h1>
          <Notice error>
            {q.error && 'status' in q.error && q.error.status === 404
              ? 'Check the link or ask the author for a new one.'
              : 'We couldn’t open this lesson. Try again or explore other lessons.'}
          </Notice>
          <button className={action} disabled={q.isFetching} onClick={() => void q.refetch()}>
            {q.isFetching ? 'Trying again…' : 'Try again'}
          </button>
        </section>
      )}

      {d && s && (
        <>
          <section className="pub-hero">
            <div className="pub-hero-text">
              {d.subject ? <span className="pub-eyebrow">{d.subject}</span> : null}
              <h1>{d.title}</h1>
              {d.summary ? <p>{d.summary}</p> : null}
              <ul className="pub-meta">
                <li>
                  <Clock size={15} aria-hidden /> {d.durationMinutes} min
                </li>
                <li>
                  <Layers size={15} aria-hidden /> {sections.length} sections
                </li>
                <li>
                  <Users size={15} aria-hidden /> {d.audience}
                </li>
                {language ? (
                  <li>
                    <Globe size={15} aria-hidden /> {language}
                  </li>
                ) : null}
              </ul>
              <div className="pub-actions">
                <button
                  type="button"
                  className="pub-present"
                  onClick={() => {
                    go(0);
                    setPresenting(true);
                  }}
                >
                  <Play size={18} fill="currentColor" aria-hidden />
                  Present this lesson
                </button>
                <Link
                  className="pub-secondary"
                  href={`/login?next=${encodeURIComponent(`/workspace/discover?lesson=${id}`)}`}
                >
                  Sign in to practise
                </Link>
              </div>
            </div>
          </section>

          <section className="pub-body">
            <nav className="pub-sections" aria-label="Lesson sections">
              {sections.map((x, i) => (
                <button
                  key={x.id}
                  type="button"
                  aria-current={i === index ? 'step' : undefined}
                  onClick={() => go(i)}
                >
                  <span className="pub-num">{i + 1}</span>
                  <span>
                    <strong>{x.title}</strong>
                    <small>
                      {x.role ? `${x.role === 'explore' && !['private', 'asset'].includes(x.visual?.kind ?? '') ? 'Explore' : (ROLE_LABEL[x.role] ?? x.role)} · ` : ''}
                      {x.minutes} min
                    </small>
                  </span>
                </button>
              ))}
            </nav>

            <article className="pub-section">
              <span className="pub-section-step">
                Section {index + 1} of {sections.length} · {s.minutes} min
              </span>
              <h2>{s.title}</h2>
              <p className="pub-section-body">{s.body}</p>
              <ListenButton
                label
                className="mt-2"
                text={`${s.title}. ${s.body}`}
                language={d?.language}
              />
              {model(s) ? <div className="pub-model">{model(s)}</div> : null}
              {s.activity?.targets.length ? (
                <div className="pub-targets">
                  {s.activity.targets.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      aria-pressed={selected === t.id}
                      onClick={() => setSelected(t.id)}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              ) : null}
              {selected && (
                <p className="pub-target-note">
                  {s.activity?.targets.find((t) => t.id === selected)?.explanation}{' '}
                  <ListenButton
                    text={s.activity?.targets.find((t) => t.id === selected)?.explanation ?? ''}
                    language={d?.language}
                  />
                </p>
              )}
              {['quiz', 'practice'].includes(s.kind) && (
                <Notice>
                  Sign in for interactive questions, feedback and your personal recap. Answer keys
                  and private teaching notes aren’t included in this public view.
                </Notice>
              )}
              <div className="pub-section-nav">
                <button type="button" disabled={index === 0} onClick={() => go(index - 1)}>
                  <ChevronLeft size={16} /> Previous
                </button>
                <button
                  type="button"
                  disabled={index === sections.length - 1}
                  onClick={() => go(index + 1)}
                >
                  Next <ChevronRight size={16} />
                </button>
              </div>
            </article>
          </section>

          <div className="pub-sources">
            <LessonReferences plan={d} />
          </div>

          <footer className="pub-foot">
            <details>
              <summary>Licence</summary>
              <LessonLicenseStatus license={q.data?.licensing} />
            </details>
            <ReportContent
              target={{ lesson: id }}
              title={d.title}
              className="-my-2 inline-flex items-center gap-1.5 py-2 font-semibold hover:text-ink"
            />
            <span>
              Made with{' '}
              <Link href="/" className="pub-foot-brand">
                LessonCloud
              </Link>
            </span>
          </footer>

          {presenting && (
            <PresentMode
              language={d.language}
              title={d.title}
              sections={sections}
              index={index}
              onIndex={go}
              onClose={() => setPresenting(false)}
              model={model}
            />
          )}
        </>
      )}
    </main>
    </LessonVoice.Provider>
  );
}

/** Full-screen presentation of the public lesson: one section per screen. */
function PresentMode({
  language,
  title,
  sections,
  index,
  onIndex,
  onClose,
  model,
}: {
  language?: string;
  title: string;
  sections: Section[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
  model: (s: Section) => React.ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  const s = sections[index]!;
  const close = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    onClose();
  }, [onClose]);

  useEffect(() => {
    root.current?.requestFullscreen?.().catch(() => {});
    const onFull = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFull);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('fullscreenchange', onFull);
      document.body.style.overflow = '';
    };
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, textarea, select')) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') onIndex(index + 1);
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') onIndex(index - 1);
      else if (e.key === 'Escape' && !document.fullscreenElement) close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, onIndex, close]);

  const visual = model(s);
  return (
    <div ref={root} className="pub-present-mode" role="dialog" aria-label={`Presenting ${title}`}>
      <div
        className="pub-present-progress"
        style={{ width: `${((index + 1) / sections.length) * 100}%` }}
      />
      <div className="pub-present-stage" key={s.id}>
        {s.slides ? (
          <PresentationDeck deck={s.slides} language={language} title={s.title} model={visual ?? undefined} visualName={s.visual?.kind === 'picture' ? 'picture' : 'model'} />
        ) : (
          <div className={`pub-slide${visual ? ' has-model' : ''}`}>
            <div className="pub-slide-text">
              <span>
                {index + 1} · {s.title}
              </span>
              <h2>{s.title}</h2>
              <p>{s.body}</p>
            </div>
            {visual ? <div className="pub-slide-model">{visual}</div> : null}
          </div>
        )}
      </div>
      <div className="pub-present-strip">
        <span className="pub-present-brand">
          <BrandLogo kind="icon" size={22} />
          <span>{title}</span>
        </span>
        <div className="pub-present-nav">
          <button
            type="button"
            aria-label="Previous section"
            disabled={index === 0}
            onClick={() => onIndex(index - 1)}
          >
            <ChevronLeft size={18} />
          </button>
          <span>
            {index + 1} / {sections.length}
          </span>
          <button
            type="button"
            aria-label="Next section"
            disabled={index === sections.length - 1}
            onClick={() => onIndex(index + 1)}
          >
            <ChevronRight size={18} />
          </button>
        </div>
        <div className="pub-present-tools">
          <button
            type="button"
            aria-label={full ? 'Exit full screen' : 'Full screen'}
            onClick={() =>
              full
                ? void document.exitFullscreen()
                : void root.current?.requestFullscreen?.().catch(() => {})
            }
          >
            {full ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
          <button type="button" aria-label="Exit presentation" onClick={close}>
            <X size={18} />
          </button>
        </div>
      </div>
    </div>
  );
}
