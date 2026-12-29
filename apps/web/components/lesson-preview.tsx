'use client';
/** A finished lesson at a glance: a cover, what it covers and its parts. The lesson itself opens on its own page. */
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, BookOpen, Box, CircleCheck, CircleHelp, Image as ImageIcon, MonitorPlay } from 'lucide-react';
import { pageList, type LessonPlan } from '@lessoncloud/types';
import { API_PUBLIC_BASE, apiFetch } from '../lib/api';
import { lessonSources } from './lesson-references';
import { LibraryModelPreview } from './library-model-preview';
import { Button } from './ui/button';
import { Skeleton } from './ui/feedback';
import st from './lesson-preview.module.css';

type Visual = NonNullable<LessonPlan['sections'][number]['visual']>;

/** The lesson's first 3D model, or else its first picture. */
function Cover({ plan }: { plan: LessonPlan }) {
  const visuals = plan.sections.flatMap((s) => (s.visual ? [s.visual] : []));
  const model = visuals.find((v): v is Extract<Visual, { kind: 'private' | 'asset' }> => v.kind === 'private' || v.kind === 'asset');
  const picture = visuals.find((v): v is Extract<Visual, { kind: 'picture' }> => v.kind === 'picture');
  const reference = model ? (model.kind === 'private' ? `private:${model.sourceId}` : `asset:${model.assetId}`) : '';
  const saved = useQuery({
    queryKey: ['model-picker-selected', reference],
    enabled: !!reference,
    staleTime: 300_000,
    queryFn: () =>
      apiFetch<{ item: { title: string; thumbnailUrl: string | null; modelUrl?: string } }>(
        `/learning/model-picker/selected?reference=${encodeURIComponent(reference)}`,
      ),
  });
  if (reference && saved.isLoading) return <Skeleton className={st.cover} />;
  const item = saved.data?.item;
  if (item)
    return (
      <div className={st.cover}>
        <LibraryModelPreview src={item.thumbnailUrl} title={item.title} modelUrl={item.modelUrl} />
      </div>
    );
  if (picture)
    return (
      <div className={st.cover}>
        <img src={`${API_PUBLIC_BASE}/learning/pictures/${picture.sourceId}`} alt={picture.title} />
      </div>
    );
  return (
    <div className={st.cover} data-plain="">
      <span>{plan.title}</span>
    </div>
  );
}

/** The textbook pages it was written from. All sources are in the lesson itself. */
function Books({ plan }: { plan: LessonPlan }) {
  const { books } = lessonSources(plan);
  if (!books.length) return null;
  return (
    <p className={st.meta}>
      <BookOpen size={14} aria-hidden className="mr-1 inline" /> From {books.slice(0, 2).map((b) => `${b.title}${b.pages.length ? `, ${b.pages.length === 1 ? 'page' : 'pages'} ${pageList(b.pages)}` : ''}`).join('; ')}
      {books.length > 2 ? ` and ${books.length - 2} more` : ''}
    </p>
  );
}

function partDetail(section: LessonPlan['sections'][number]) {
  const slides = section.slides?.slides.length;
  const questions = section.kind === 'quiz' ? section.activity?.steps.filter((s) => s.kind === 'choice').length : 0;
  return [
    `${section.minutes} min`,
    slides ? `${slides} slides` : '',
    questions ? `${questions} ${questions === 1 ? 'question' : 'questions'}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

export function LessonPreview({
  planId,
  version,
  title,
  meta,
  updated,
  onOpen,
  onStartOver,
}: {
  planId: string;
  /** The build that made it, so a changed lesson is loaded again. */
  version: string;
  title: string;
  meta: string;
  updated: boolean;
  onOpen: () => void;
  onStartOver: () => void;
}) {
  const router = useRouter();
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState('');
  const lesson = useQuery({
    queryKey: ['lesson-preview', planId, version],
    staleTime: 60_000,
    queryFn: () => apiFetch<{ plan: { definition: LessonPlan } }>(`/learning/lesson-plans/${planId}`),
  });
  const plan = lesson.data?.plan.definition;
  async function present() {
    setStarting(true);
    setProblem('');
    try {
      const { release } = await apiFetch<{ release: { id: string; tenantId: string } }>(`/learning/lesson-plans/${planId}/study`, {
        method: 'POST',
      });
      router.push(`/workspace/lessons/${release.id}?tenant=${release.tenantId}&present=true`);
    } catch (error) {
      setProblem((error as Error).message);
      setStarting(false);
    }
  }
  return (
    <section className={st.preview} aria-label="Lesson preview">
      {plan ? <Cover plan={plan} /> : lesson.isLoading ? <Skeleton className={st.cover} /> : null}
      <div className={st.about}>
        <p className={st.state} role="status">
          <CircleCheck size={15} aria-hidden /> {updated ? 'Updated and saved' : 'Ready and saved'} to My lessons
        </p>
        <h3>{plan?.title ?? title}</h3>
        <p className={st.meta}>{meta}</p>
        {plan ? <p className={st.summary}>{plan.summary}</p> : null}
        {plan ? <Books plan={plan} /> : null}
        <div className={st.actions}>
          <Button variant="primary" onClick={onOpen}>
            Open lesson <ArrowRight size={16} aria-hidden />
          </Button>
          {plan && plan.format !== 'document' ? (
            <Button variant="outline" className="text-ink" disabled={starting} onClick={() => void present()}>
              <MonitorPlay size={16} aria-hidden /> {starting ? 'Opening…' : 'Present'}
            </Button>
          ) : null}
          <Button variant="ghost" className="text-ink-dim" onClick={onStartOver}>
            New lesson
          </Button>
        </div>
        {problem ? (
          <p role="alert" className={st.problem}>
            {problem}
          </p>
        ) : null}
      </div>
      {plan ? (
        <ol className={st.parts} aria-label="In this lesson">
          {plan.sections.map((section) => (
            <li key={section.id}>
              <strong>{section.title}</strong>
              <span>
                {section.kind === 'quiz' ? (
                  <CircleHelp size={14} aria-label="Quiz" />
                ) : section.visual?.kind === 'picture' ? (
                  <ImageIcon size={14} aria-label="Has a picture" />
                ) : section.visual && section.visual.kind !== 'none' ? (
                  <Box size={14} aria-label="Has a 3D model" />
                ) : null}
                {partDetail(section)}
              </span>
            </li>
          ))}
        </ol>
      ) : lesson.isError ? (
        <p className={st.problem} role="alert">
          The preview didn’t load, but your lesson is saved.{' '}
          <button type="button" onClick={() => void lesson.refetch()}>
            Try again
          </button>
        </p>
      ) : null}
    </section>
  );
}
