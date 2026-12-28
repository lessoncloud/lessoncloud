'use client';
/** The finished lesson, shown where it was made: its real slides, 3D models and questions. */
import { useState } from 'react';
import dynamic from 'next/dynamic';
import { useQuery } from '@tanstack/react-query';
import { lessonVisualSection, type LessonPlan } from '@lessoncloud/types';
import { API_PUBLIC_BASE, apiFetch } from '../lib/api';
import { LoadingState } from './orbit-loader';
import { PresentationDeck } from './presentation-deck';
import { Button } from './ui/button';
import { Skeleton } from './ui/feedback';
import st from './lesson-preview.module.css';

const loading = () => <LoadingState variant="block" label="Loading the 3D model…" />;
const AnnotationStudioFrame = dynamic(() => import('./annotation-studio-frame').then((m) => m.AnnotationStudioFrame), { ssr: false, loading });
const LessonSectionVisual = dynamic(() => import('./lesson-section-visual').then((m) => m.LessonSectionVisual), { ssr: false, loading });

type Section = LessonPlan['sections'][number];

function modelOf(section: Section | undefined) {
  const visual = section?.visual;
  if (!section || !visual || visual.kind === 'none') return undefined;
  if (section.annotationStudio && visual.kind === 'private')
    return (
      <div className="lesson-interaction">
        <AnnotationStudioFrame
          key={section.id}
          title={section.title}
          document={section.annotationStudio}
          modelUrl={`${API_PUBLIC_BASE}/learning/library/${visual.sourceId}/file`}
          mode="play"
          minimal
        />
      </div>
    );
  return <LessonSectionVisual visual={visual} />;
}

function partsOf(section: Section | undefined) {
  const doc = section?.annotationStudio;
  if (!doc) return [];
  return [...doc.annotations]
    .sort((a, b) => a.order_index - b.order_index)
    .map((a) => {
      const text = doc.translations.find((t) => t.annotation_id === a.id);
      return { label: text?.title || a.label, body: text?.body ?? '' };
    })
    .filter((part) => part.label.trim());
}

/** A section without slides: its words, its questions with the right answers, and its model. */
function Reading({ section, model }: { section: Section; model?: React.ReactNode }) {
  const questions = (section.activity?.steps ?? []).flatMap((step) => (step.kind === 'choice' ? [step] : []));
  return (
    <div className={st.reading} data-model={model ? '' : undefined}>
      <div>
        <h3>{section.title}</h3>
        {questions.length ? (
          <ol className={st.questions}>
            {questions.map((q, i) => (
              <li key={i}>
                <p>{q.instruction}</p>
                <ul>
                  {q.choices.map((c) => (
                    <li key={c.id} data-right={q.correctIds.includes(c.id) || undefined}>
                      {c.label}
                      {q.correctIds.includes(c.id) ? <span> Correct answer</span> : null}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        ) : (
          <p className={st.body}>{section.body}</p>
        )}
      </div>
      {model ? <div className={st.model}>{model}</div> : null}
    </div>
  );
}

export function LessonPreview({ planId, version }: { planId: string; version: string }) {
  const [at, setAt] = useState(0);
  const lesson = useQuery({
    queryKey: ['lesson-preview', planId, version],
    staleTime: 60_000,
    queryFn: () => apiFetch<{ plan: { definition: LessonPlan } }>(`/learning/lesson-plans/${planId}`),
  });
  if (lesson.isLoading)
    return (
      <div className={st.preview} aria-busy="true" aria-label="Loading the preview">
        <Skeleton className="h-[52px] w-full" />
        <Skeleton className="h-[480px] w-full" />
      </div>
    );
  const plan = lesson.data?.plan.definition;
  const section = plan?.sections[Math.min(at, plan.sections.length - 1)];
  if (!plan || !section)
    return (
      <div className={st.failed} role="alert">
        <p>The preview didn’t load. Your lesson is saved.</p>
        <Button variant="outline" size="sm" className="text-ink" onClick={() => void lesson.refetch()}>
          Try again
        </Button>
      </div>
    );
  const shown = lessonVisualSection(plan, section);
  const model = modelOf(shown);
  return (
    <section className={st.preview} aria-label="Lesson preview">
      <nav className={st.sections} aria-label="Sections">
        {plan.sections.map((s, i) => (
          <button key={s.id} type="button" aria-current={s === section ? 'step' : undefined} onClick={() => setAt(i)}>
            <strong>{s.title}</strong>
            <span>
              {s.minutes} min{s.slides ? ` · ${s.slides.slides.length} slides` : s.kind === 'quiz' ? ' · Quiz' : ''}
            </span>
          </button>
        ))}
      </nav>
      <div className={st.stage}>
        {section.slides ? (
          <PresentationDeck key={section.id} deck={section.slides} title={section.title} parts={partsOf(shown)} model={model} />
        ) : (
          <Reading key={section.id} section={section} model={model} />
        )}
      </div>
    </section>
  );
}
