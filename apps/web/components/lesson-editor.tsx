'use client';
import { AiNote } from './ai-note';
import { LessonSectionVisualPicker } from './lesson-section-visual';
import { lessonVisualSection, type AnnotationStudioDocument } from '@lessoncloud/types';
import { LazyAnnotationFrame as AnnotationStudioFrame } from './lazy-annotation-frame';
import dynamic from 'next/dynamic';
import { LessonLicenseStatus, LessonLicenseTerms } from './lesson-license';
import { readLessonLicense, type LessonLicenseType, type LessonLicense } from '@lessoncloud/types';
import Link from 'next/link';
import { LessonJourney } from './lesson-journey';
import { PlaygroundFullscreen } from './playground-fullscreen';
import {
  ArrowLeft,
  BookOpen,
  Clapperboard,
  MessageCircle,
  Play,
  Send,
  PencilLine,
  FilePenLine,
  RefreshCw,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BrandLogo } from './brand-logo';
import { LessonHistory } from './lesson-history';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import {
  lessonPlanSchema,
  lessonPlanRequestSchema,
  lessonTemplate,
  initialLessonActivityState,
  type LessonPlan,
  type LearningActivity,
} from '@lessoncloud/types';
import { API_PUBLIC_BASE, apiFetch } from '../lib/api';
import { useLearningProfile } from '../lib/learning-profile';
import { useSession } from '../lib/session';
import { LoadFailure, LearningLayout, Panel, Notice, control, action } from './learning-ui';
import { AgentActivity, type AgentActivityStep } from './agent-activity';
import { LessonSources } from './lesson-sources';
import { LessonSectionEditor } from './lesson-section-editor';
import { PresentationSlideEditor } from './presentation-slide-editor';
import { SketchfabWorkbench } from './sketchfab-workbench';
import { LessonActivity } from './lesson-activity';
import { LoadingState, MODEL_HINTS } from './orbit-loader';
const LessonAnnotationStudio = dynamic(
  () => import('./lesson-annotation-studio').then((m) => m.LessonAnnotationStudio),
  {
    ssr: false,
    loading: () => (
      <LoadingState variant="block" label="Loading annotation studio…" hints={MODEL_HINTS} />
    ),
  },
);

const LessonSectionVisual = dynamic(
  () => import('./lesson-section-visual').then((m) => m.LessonSectionVisual),
  {
    ssr: false,
    loading: () => <LoadingState variant="block" label="Loading 3D model…" hints={MODEL_HINTS} />,
  },
);
function visualSourceUrl(activity?: LearningActivity) {
  return activity?.scene.kind === 'diagram' && activity.scene.imageSourceId
    ? `${API_PUBLIC_BASE}/learning/sources/${activity.scene.imageSourceId}/file`
    : undefined;
}
interface Draft {
  id: string;
  revision: number;
  definition: LessonPlan;
  release?: {
    id: string;
    tenantId: string;
    revision: number;
    reviewed?: boolean;
    licensing?: LessonLicense | null;
    visibility?: 'private' | 'institution' | 'public';
  } | null;
}
interface Asset {
  id: string;
  name: string;
  versionId: string;
  cid: string;
  format: 'glb' | 'gltf' | 'obj' | 'fbx';
  polycount: number | null;
  attribution: string;
  meshCount: number | null;
}
interface Task {
  kind?: string;
  progress?: AgentActivityStep[];
  id: string;
  status: string;
  error: string | null;
  result?: {
    planId?: string;
    definition?: LessonPlan;
    baseRevision?: number;
    proposal?: boolean;
  };
}
export function LessonEditor({ id }: { id?: string }) {
  const profile = useLearningProfile();
  const router = useRouter(),
    { can, session } = useSession();
  const [topic, setTopic] = useState(''),
    [audience, setAudience] = useState('Learners aged 13+'),
    [duration, setDuration] = useState(30),
    [instructions, setInstructions] = useState(''),
    [sourceIds, setSourceIds] = useState<string[]>([]),
    [assetId, setAssetId] = useState(''),
    [asset, setAsset] = useState<Asset | null>(null),
    [sketchfab, setSketchfab] = useState('');
  const [draft, setDraft] = useState<LessonPlan | null>(null),
    [revision, setRevision] = useState(0),
    [dirty, setDirty] = useState(false),
    [sectionId, setSectionId] = useState(''),
    [preview, setPreview] = useState(false),
    [annotationsOpen, setAnnotationsOpen] = useState(false),
    [mobilePanel, setMobilePanel] = useState<'lesson' | 'assistant'>('lesson'),
    [showProposal, setShowProposal] = useState(false),
    [before, setBefore] = useState<LessonPlan | null>(null),
    [restore, setRestore] = useState<LessonPlan | null>(null);
  const [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false),
    [taskId, setTaskIdState] = useState(''),
    [instruction, setInstruction] = useState(''),
    [onlySection, setOnlySection] = useState(true),
    [review, setReview] = useState<Record<string, boolean>>({}),
    [visibility, setVisibility] = useState<'private' | 'institution' | 'public'>('private'),
    [licenseType, setLicenseType] = useState<LessonLicenseType>('All-Rights-Reserved'),
    [release, setRelease] = useState<Draft['release']>(null);
  const storageKey = `lesson-draft:${session?.user.activeTenantId}:${session?.user.id}:${id ?? 'new'}`;
  function setTaskId(next: string) {
    setTaskIdState(next);
    setShowProposal(false);
    if (next) sessionStorage.setItem(`${storageKey}:task`, next);
    else {
      sessionStorage.removeItem(`${storageKey}:task`);
      const url = new URL(location.href);
      if (url.searchParams.has('proposal')) {
        url.searchParams.delete('proposal');
        history.replaceState(null, '', url.pathname + url.search);
      }
    }
  }
  useEffect(() => {
    setTaskIdState(
      new URLSearchParams(location.search).get('proposal') ??
        sessionStorage.getItem(`${storageKey}:task`) ??
        '',
    );
  }, [storageKey]);
  const [modelEditorOpen, setModelEditorOpen] = useState(false);
  const [slidePosition, setSlidePosition] = useState<{ section: string; index: number }>();
  const publishRef = useRef<HTMLDialogElement>(null);
  // Published and nothing changed since: there is nothing new to review or publish.
  const upToDate = !!release && release.revision === revision && !dirty;
  const loaded = useRef('');
  const q = useQuery({
    queryKey: ['lesson-draft', id],
    queryFn: () => apiFetch<{ plan: Draft }>(`/learning/lesson-plans/${id}`),
    enabled: !!id,
  });
  const licenseQuery = useQuery({
    queryKey: ['lesson-release-license', release?.id],
    enabled: !!release?.id && ['pending', 'revoking'].includes(release?.licensing?.status ?? ''),
    queryFn: () =>
      apiFetch<{
        release: {
          licensing: LessonLicense;
          visibility: 'private' | 'institution' | 'public';
        };
      }>(`/learning/lesson-plans/releases/${release!.id}?tenant=${release!.tenantId}`),
    refetchInterval: (query) =>
      ['active', 'revoked', 'failed'].includes(query.state.data?.release.licensing?.status ?? '')
        ? false
        : 2500,
  });
  useEffect(() => {
    if (!licenseQuery.data) return;
    setRelease((previous) =>
      previous ? { ...previous, ...licenseQuery.data!.release } : previous,
    );
  }, [licenseQuery.data]);
  const sources = useQuery({
    queryKey: ['learning-sources'],
    queryFn: () =>
      apiFetch<{
        sources: {
          id: string;
          title: string;
          mime?: string;
          metadata?: { generated?: boolean; reviewed?: boolean };
          passages: { id: string; page: number; text: string }[];
        }[];
      }>('/learning/sources'),
    refetchInterval: 5000,
  });
  const assets = useQuery({
    queryKey: ['lesson-library-assets'],
    queryFn: () =>
      apiFetch<{ items: { id: string; name: string; status: string }[] }>('/assets?pageSize=50'),
    enabled: !id,
  });
  const task = useQuery({
    queryKey: ['lesson-agent-task', taskId],
    queryFn: () => apiFetch<{ task: Task }>(`/learning/tasks/${taskId}`),
    enabled: !!taskId,
    refetchInterval: (q) =>
      ['completed', 'failed'].includes(q.state.data?.task.status ?? '') ? false : 1500,
  });
  useEffect(() => {
    if (!q.data || loaded.current === id) return;
    loaded.current = id!;
    const p = q.data.plan;
    setDraft(p.definition);
    setRevision(p.revision);
    setSourceIds(p.definition.sourceIds);
    const requestedSection = new URLSearchParams(location.search).get('section');
    setSectionId(
      p.definition.sections.find((section) => section.id === requestedSection)?.id ??
        p.definition.sections[0]!.id,
    );
    setRelease(p.release);
    setVisibility(p.release?.visibility ?? 'private');
    setLicenseType(readLessonLicense(p.release?.licensing)?.licenseType ?? 'All-Rights-Reserved');
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null');
      if (
        saved?.revision === p.revision &&
        lessonPlanSchema.safeParse(saved.definition).success &&
        JSON.stringify(saved.definition) !== JSON.stringify(p.definition)
      )
        setRestore(saved.definition);
    } catch {}
  }, [q.data, id, storageKey]);
  useEffect(() => {
    if (
      task.data?.task.status === 'completed' &&
      !task.data.task.result?.proposal &&
      task.data.task.result?.planId
    ) {
      setTaskId('');
      router.push(`/workspace/drafts/${task.data.task.result.planId}`);
    }
  }, [task.data, router]);
  useEffect(() => {
    if (draft && dirty)
      sessionStorage.setItem(storageKey, JSON.stringify({ revision, definition: draft }));
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [draft, dirty, revision, storageKey]);
  useEffect(() => {
    if (!id) setAssetId(new URLSearchParams(location.search).get('asset') ?? '');
  }, [id]);
  useEffect(() => {
    if (!assetId) {
      setAsset(null);
      return;
    }
    let active = true;
    apiFetch<{ asset: Asset }>(`/learning/lesson-plans/assets/${assetId}`)
      .then((r) => {
        if (active) setAsset(r.asset);
      })
      .catch((e) => {
        if (active) {
          setAsset(null);
          setError(e.message);
        }
      });
    return () => {
      active = false;
    };
  }, [assetId]);
  async function work(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
      if (draft) setMobilePanel('assistant');
    } finally {
      setBusy(false);
    }
  }
  function change(next: LessonPlan | ((current: LessonPlan) => LessonPlan)) {
    setDraft((current) =>
      typeof next === 'function' ? (current ? next(current) : current) : next,
    );
    setDirty(true);
    setReview({});
  }
  async function save(): Promise<Draft> {
    if (!draft) throw new Error('Create a lesson structure first.');
    const definition = lessonPlanSchema.parse({ ...draft, sourceIds });
    const r = await apiFetch<{ plan: Draft }>(
      id ? `/learning/lesson-plans/${id}` : '/learning/lesson-plans',
      {
        method: id ? 'PATCH' : 'POST',
        body: id ? { revision, definition } : definition,
      },
    );
    setDraft(r.plan.definition);
    setRevision(r.plan.revision);
    setDirty(false);
    sessionStorage.removeItem(storageKey);
    setMessage('Draft saved.');
    if (!id) router.replace(`/workspace/drafts/${r.plan.id}`);
    return r.plan;
  }
  /** Puts Leo's markers on a section and saves the draft straight away. */
  async function saveMarkers(sectionId: string, studio: AnnotationStudioDocument) {
    if (!draft) throw new Error('Create a lesson structure first.');
    const next = {
      ...draft,
      sections: draft.sections.map((s) => (s.id === sectionId ? { ...s, annotationStudio: studio } : s)),
    };
    setDraft(next);
    if (!id) {
      setDirty(true);
      return;
    }
    const definition = lessonPlanSchema.parse({ ...next, sourceIds });
    const r = await apiFetch<{ plan: Draft }>(`/learning/lesson-plans/${id}`, {
      method: 'PATCH',
      body: { revision, definition },
    });
    setDraft(r.plan.definition);
    setRevision(r.plan.revision);
    setDirty(false);
    sessionStorage.removeItem(storageKey);
  }
  function requestInput() {
    return lessonPlanRequestSchema.parse({
      topic,
      audience,
      durationMinutes: duration,
      instructions,
      sourceIds,
      ...(asset ? { assetId: asset.id } : {}),
      ...(sketchfab.trim() ? { sketchfabUrl: sketchfab.trim() } : {}),
    });
  }
  function structure() {
    const input = requestInput(),
      def = lessonTemplate(input);
    if (def.format !== 'document') def.presentationEditorVersion = 2;
    if (asset) {
      def.assetId = asset.id;
      def.assetVersionId = asset.versionId;
      def.attribution = asset.attribution;
      def.sections[2]!.activity = {
        ...def.sections[3]!.activity!,
        scene: {
          kind: 'model',
          assetId: asset.id,
          media: {
            versionId: asset.versionId,
            cid: asset.cid,
            format: asset.format,
            name: asset.name,
            polycount: asset.polycount ?? 0,
          },
        },
        targets: [],
      };
    }
    setDraft(def);
    setSectionId(def.sections[0]!.id);
    setDirty(true);
    setMessage('Editable structure created. Add reviewed subject content before sharing.');
  }
  const selected = draft?.sections.find((s) => s.id === sectionId) ?? draft?.sections[0];
  const proposal = task.data?.task.result?.proposal ? task.data.task.result.definition : null;
  const sum = draft?.sections.reduce((n, s) => n + s.minutes, 0) ?? 0;
  const stagePlan = showProposal && proposal ? proposal : draft;
  const isModernPresentation =
    stagePlan?.format !== 'document' && stagePlan?.presentationEditorVersion === 2;
  const legacyUpdatePending =
    task.data?.task.kind === 'plan_generate' &&
    ['queued', 'active'].includes(task.data.task.status);
  const stageSection =
    stagePlan?.sections.find((s) => s.id === selected?.id) ?? stagePlan?.sections[0];
  const stageCompanion =
    stagePlan && stageSection ? lessonVisualSection(stagePlan, stageSection) : undefined;
  async function openPlayground(present = false) {
    await work(async () => {
      const current = dirty || !id ? await save() : { id };
      const r = await apiFetch<{ release: { id: string; tenantId: string } }>(
        `/learning/lesson-plans/${current.id}/study`,
        { method: 'POST' },
      ).catch((cause: unknown) => {
        if (cause instanceof Error && /annotation positions/i.test(cause.message)) {
          throw new Error(
            'Confirm or remove the proposed pins in the Annotations tab before opening Study or Present. Your draft is still saved.',
          );
        }
        throw cause;
      });
      router.push(
        `/workspace/lessons/${r.release.id}?tenant=${r.release.tenantId}${present ? '&present=true' : ''}${selected ? `&section=${selected.id}` : ''}`,
      );
    });
  }
  async function prepareSlideWithLeo() {
    if (!id) {
      setMessage('Save this draft before asking Leo to create a slide.');
      return;
    }
    const prompt =
      `Create one additional editable presentation slide for “${selected?.title ?? draft?.title ?? 'this lesson'}”. Keep all existing slides and section content. Add a clear student-facing question, a short explanation, a practical classroom response, and a visual direction that uses the selected 3D model when relevant. Do not invent model parts or unsupported facts. Match the lesson’s audience and language.`;
    setInstruction(prompt);
    setOnlySection(true);
    setPreview(false);
    setShowProposal(false);
    setMobilePanel('assistant');
    await work(async () => {
      const current = dirty ? await save() : { id, revision };
      const result = await apiFetch<{ task: Task }>(`/learning/lesson-plans/${id}/revise`, {
        method: 'POST',
        body: { revision: current.revision, instruction: prompt, ...(selected ? { sectionId: selected.id } : {}) },
      });
      setTaskId(result.task.id);
    });
  }
  async function updatePreviousPresentation() {
    if (!id) {
      setMessage('Save this draft before updating its presentation content.');
      return;
    }
    const prompt =
      'Regenerate the entire lesson presentation for the current 3D-first slide editor. Rewrite the full lesson and every section slide deck, not only the selected section. Preserve the lesson topic, audience, subject, objectives, total duration, language, chosen 3D models, and confirmed model annotations. Populate every slide with concise, accurate student-facing content, a useful visual direction, and a practical classroom action. Structure each slide to work well in the current editable presentation editor. Use the selected grade band and avoid unsupported facts or invented model details.';
    setInstruction(prompt);
    setOnlySection(false);
    setPreview(false);
    setShowProposal(false);
    setMobilePanel('assistant');
    await work(async () => {
      const current = dirty ? await save() : { id, revision };
      const result = await apiFetch<{ task: Task }>(`/learning/lesson-plans/${id}/update-presentation`, {
        method: 'POST',
        body: { revision: current.revision },
      });
      setTaskId(result.task.id);
      setMessage('The full presentation update is being generated. Review the proposal before applying it.');
    });
  }
  const assistantPanel = draft ? (
    <>
      <section className="playground-assistant-content">
        <header className="playground-assistant-heading">
          <span>
            <PencilLine size={18} />
          </span>
          <div>
            <h2>Lesson assistant</h2>
            <p>Make a change. Keep your place.</p>
          </div>
        </header>
        <div className="playground-quick-actions" aria-label="Lesson AI actions">
          {[
            [
              'Simplify explanation',
              'Simplify this explanation with a clear everyday example. Preserve the model, confirmed annotations, sources and timing.',
            ],
            [
              'Improve quiz',
              'Improve the quiz questions and explanations using the lesson sources. Keep explicit correct answer keys and preserve the model and timing.',
            ],
            [
              'Improve recap',
              'Rewrite the recap as clear takeaways and two revision suggestions. Preserve the model, confirmed annotations and total timing.',
            ],
          ].map(([label, prompt]) => (
            <button
              key={label}
              className={action}
              disabled={busy}
              onClick={() => {
                const kind =
                  label === 'Improve quiz'
                    ? 'quiz'
                    : label === 'Improve recap'
                      ? 'recap'
                      : 'explanation';
                const next = draft.sections.find((s) => s.kind === kind);
                if (next) setSectionId(next.id);
                setOnlySection(true);
                setInstruction(prompt!);
              }}
            >
              {label}
            </button>
          ))}
          {id && (
            <Link className={action} href={`/workspace/lesson-builder?plan=${id}`}>
              Chat about this lesson
            </Link>
          )}
        </div>
        <div className="playground-request">
          <label className="grid gap-2">
            What should change?
            <textarea
              className={control}
              value={instruction}
              maxLength={3000}
              placeholder="Simplify this explanation and add a worked example"
              onChange={(e) => setInstruction(e.target.value)}
            />
          </label>
          <label className="flex min-h-11 items-center gap-3">
            <input
              type="checkbox"
              checked={onlySection}
              onChange={(e) => setOnlySection(e.target.checked)}
            />
            Change only the selected section
          </label>
          <button
            className={action}
            disabled={
              !id ||
              busy ||
              instruction.trim().length < 5 ||
              ['queued', 'active'].includes(task.data?.task.status ?? '')
            }
            onClick={() =>
              void work(async () => {
                const p = dirty ? await save() : { id, revision };
                const r = await apiFetch<{ task: Task }>(`/learning/lesson-plans/${id}/revise`, {
                  method: 'POST',
                  body: {
                    revision: p.revision,
                    instruction,
                    ...(onlySection && selected ? { sectionId: selected.id } : {}),
                  },
                });
                setTaskId(r.task.id);
              })
            }
          >
            <Send size={15} /> Propose changes
          </button>
        </div>
        <div className="playground-run" aria-label="Saved AI work">
          {taskId ? (
            <>
              <AgentActivity
                steps={task.data?.task.progress ?? []}
                status={task.data?.task.status ?? 'queued'}
              />
            </>
          ) : (
            <p>
              Ask for an explanation, a better quiz or a clearer recap. Your lesson stays here while
              the assistant works.
            </p>
          )}
          <AiNote>The assistant uses AI and can make mistakes. Review its changes before you accept them.</AiNote>
          {task.data?.task.status === 'failed' && (
            <Notice error>
              {task.data.task.error ?? 'The assistant could not finish. Your lesson is unchanged.'}
            </Notice>
          )}
        </div>
        {!id && (
          <p className="text-sm text-ink-dim">Save this structure before asking for revisions.</p>
        )}
        {proposal && (
          <div className="space-y-3 border-t border-hairline pt-4">
            <h3 className="font-semibold">Review the proposal</h3>
            <p className="text-sm text-ink-dim">
              Your current draft stays unchanged until you apply this proposal.
            </p>
            {proposal.sections
              .filter(
                (s) =>
                  JSON.stringify(s) !== JSON.stringify(draft.sections.find((x) => x.id === s.id)),
              )
              .map((s) => (
                <button
                  key={s.id}
                  className={action + ' playground-proposal-section'}
                  onClick={() => {
                    setSectionId(s.id);
                    setPreview(true);
                    setShowProposal(true);
                    setMobilePanel('lesson');
                  }}
                >
                  <Play size={14} />
                  <span>{s.title}</span>
                  <span>{s.minutes} min</span>
                </button>
              ))}
            <button
              className={action}
              onClick={() => {
                setPreview(true);
                setShowProposal(!showProposal);
                setMobilePanel('lesson');
              }}
            >
              {showProposal ? 'View current draft' : 'Preview proposal on stage'}
            </button>
            <button
              className={action}
              disabled={busy || dirty}
              onClick={() =>
                void work(async () => {
                  setBefore(draft);
                  const r = await apiFetch<{ plan: Draft }>(`/learning/lesson-plans/${id}/apply`, {
                    method: 'POST',
                    body: { taskId, revision },
                  });
                  setDraft(r.plan.definition);
                  setSourceIds(r.plan.definition.sourceIds);
                  setRevision(r.plan.revision);
                  setDirty(false);
                  setReview({});
                  setTaskId('');
                  setShowProposal(false);
                  setMessage('Proposal applied. Review it before publishing.');
                })
              }
            >
              Apply reviewed proposal
            </button>
            <button
              className={action}
              onClick={() => {
                setTaskId('');
                setShowProposal(false);
              }}
            >
              Keep current lesson
            </button>
          </div>
        )}
        {before && (
          <button
            className={action}
            onClick={() => {
              change(before);
              setBefore(null);
            }}
          >
            Undo last agent change
          </button>
        )}
      </section>
      {can('learning:generate-private') &&
        typeof document !== 'undefined' &&
        createPortal(
          <dialog
            ref={publishRef}
            className="lesson-publish-modal"
            aria-labelledby="lesson-publish-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) e.currentTarget.close();
            }}
          >
            <div className="lesson-publish-head">
              <div>
                <h2 id="lesson-publish-title">Review &amp; share</h2>
                <p>
                  <PublicationBadge release={release} />
                </p>
              </div>
              <button
                type="button"
                className="lesson-publish-close"
                aria-label="Close"
                onClick={() => publishRef.current?.close()}
              >
                <X size={18} />
              </button>
            </div>
            <div className="lesson-publish-body grid gap-3">
              {release && <PublicLink release={release} />}
              {message && <Notice>{message}</Notice>}
              {id && (
                <details className="lesson-history-wrap" open>
                  <summary>Version history</summary>
                  <LessonHistory
                    planId={id}
                    revision={revision}
                    dirty={dirty}
                    refreshKey={release ? `${release.id}:${release.visibility}` : ''}
                  />
                </details>
              )}
              {upToDate && (
                <p className="lesson-publish-current">
                  This is the published version. Edit the lesson and come back here to publish your
                  changes as a new version.
                </p>
              )}
              {!upToDate && (
              <label className="grid gap-2">
                Who can study this lesson?
                <select
                  className={control}
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as typeof visibility)}
                >
                  <option value="private">
                    Private · only me and people I deliberately invite
                  </option>
                  {profile?.workspace.kind === 'organization' && can('learning:manage') && (
                    <option value="institution">
                      Institution-only · members of this workspace
                    </option>
                  )}
                  <option value="public">Public to everyone · listed in Discover lessons</option>
                </select>
              </label>
              )}
              {release && (
                <>
                  <Link
                    className={action}
                    href={`/workspace/lessons/${release.id}?tenant=${release.tenantId}&present=true`}
                  >
                    Present published lesson
                  </Link>
                  <Link
                    className={action}
                    href={`/workspace/lessons/${release.id}?tenant=${release.tenantId}`}
                  >
                    Study published lesson
                  </Link>
                </>
              )}
              {licenseQuery.error && (
                <Notice error>
                  Licence status could not load.{' '}
                  <button
                    type="button"
                    className="underline"
                    onClick={() => void licenseQuery.refetch()}
                  >
                    Try again
                  </button>
                </Notice>
              )}
              <LessonLicenseStatus license={readLessonLicense(release?.licensing)} />
              {release?.licensing?.status === 'pending' && (
                <button
                  type="button"
                  className={action}
                  disabled={busy}
                  onClick={() =>
                    void work(async () => {
                      const result = await apiFetch<{
                        release: {
                          visibility: 'private';
                          licensing: LessonLicense;
                        };
                      }>(`/learning/lesson-plans/releases/${release.id}/visibility`, {
                        method: 'PATCH',
                        body: { visibility: 'private' },
                      });
                      setRelease((previous) =>
                        previous ? { ...previous, ...result.release } : previous,
                      );
                      setVisibility('private');
                    })
                  }
                >
                  Cancel public publication
                </button>
              )}
              {!upToDate && visibility === 'public' && (
                <LessonLicenseTerms
                  value={licenseType}
                  onChange={setLicenseType}
                  disabled={
                    busy ||
                    release?.licensing?.status === 'pending' ||
                    release?.licensing?.status === 'active'
                  }
                />
              )}
              {!upToDate && visibility === 'public' && (
                <Notice>
                  Anyone can view this lesson’s approved content and visuals. Original PDFs and
                  notes stay private. Confirm that you have the right to share any model or image
                  used here.
                </Notice>
              )}
              {!upToDate && (
              <>
              <p className="text-sm text-ink-dim">
                Publication creates an immutable release. Later edits stay in a new draft. Uncited
                facts require your independent verification.
              </p>
              {[
                ['facts', 'I reviewed the facts and explanations'],
                ['answers', 'I checked every quiz answer and explanation'],
                ['mappings', 'I previewed the visuals and confirmed component mappings'],
                ['rights', 'I have permission to use and share these materials'],
              ].map(([key, label]) => (
                <label key={key} className="flex min-h-11 items-center gap-3">
                  <input
                    type="checkbox"
                    checked={!!review[key!]}
                    onChange={(e) => setReview({ ...review, [key!]: e.target.checked })}
                  />
                  {label}
                </label>
              ))}
              <button
                className={action}
                disabled={
                  busy || !id || !['facts', 'answers', 'mappings', 'rights'].every((k) => review[k])
                }
                onClick={() =>
                  void work(async () => {
                    const current = dirty ? await save() : { revision };
                    const r = await apiFetch<{
                      release: NonNullable<Draft['release']>;
                    }>(`/learning/lesson-plans/${id}/publish`, {
                      method: 'POST',
                      body: {
                        revision: current.revision,
                        visibility,
                        licenseType,
                        review: {
                          facts: true,
                          answers: true,
                          mappings: true,
                          rights: true,
                        },
                      },
                    });
                    setRelease(r.release);
                    setRevision(r.release.revision);
                    setMessage(
                      r.release.licensing?.status === 'pending'
                        ? 'Digital licence requested. This release stays private until its transaction is confirmed.'
                        : r.release.licensing?.status === 'failed'
                          ? 'The digital licence could not be queued. Your release remains private. Retry publication when licensing is available.'
                          : 'Released. Open the lesson to share, present or export.',
                    );
                  })
                }
              >
                Publish reviewed lesson
              </button>
              </>
              )}
            </div>
          </dialog>,
          document.body,
        )}
    </>
  ) : null;

  return (
    <LearningLayout
      playground={!!id || !!draft}
      title={draft?.title ?? 'Create a lesson'}
      description="Start with an idea or an asset. Let the agent draft the lesson, then review it in one place."
    >
      {!draft && error && <Notice error>{error}</Notice>}
      {!draft && message && <Notice>{message}</Notice>}
      {id && !draft && !q.error && <h1 className="sr-only">Lesson editor</h1>}
      {q.error && !draft && (
        <LoadFailure
          resource="this draft"
          pending={q.isFetching}
          retry={() => void q.refetch()}
          href="/workspace/lessons"
          back="My lessons"
        />
      )}
      {q.error && draft && (
        <Notice error>Unable to refresh this draft. Your edits are still visible.</Notice>
      )}
      {id && q.isPending && (
        <LoadingState variant="page" className="!min-h-[calc(100dvh-140px)]" label="Loading lesson draft…" />
      )}
      {restore && (
        <Notice>
          Unsaved work is available from this browser.{' '}
          <button
            className={action}
            onClick={() => {
              change(restore);
              setRestore(null);
            }}
          >
            Restore unsaved draft
          </button>{' '}
          <button
            className={action}
            onClick={() => {
              sessionStorage.removeItem(storageKey);
              setRestore(null);
            }}
          >
            Discard recovery copy
          </button>
        </Notice>
      )}
      {!draft && !id && (
        <Panel>
          <div className="grid gap-5 sm:grid-cols-2">
            <label className="grid gap-2 sm:col-span-2">
              What do you want to teach?
              <input
                className={control}
                maxLength={200}
                placeholder="For example, the chambers of the heart"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
              />
            </label>
            <label className="grid gap-2">
              Lesson duration (minutes)
              <input
                className={control}
                type="number"
                min={5}
                max={180}
                value={duration}
                onChange={(e) => setDuration(Number(e.target.value))}
              />
            </label>
          </div>
          <details className="lesson-options">
            <summary>More options · sources, models and audience</summary>
            <div className="grid gap-4 pt-4">
              {' '}
              <label className="grid gap-2">
                Audience
                <input
                  className={control}
                  maxLength={200}
                  value={audience}
                  onChange={(e) => setAudience(e.target.value)}
                />
              </label>
              <label className="grid gap-2 sm:col-span-2">
                Anything the agent should focus on?
                <textarea
                  className={control}
                  maxLength={3000}
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                />
              </label>
              <label className="grid gap-2 sm:col-span-2">
                3D model
                <select
                  className={control}
                  value={assetId}
                  onChange={(e) => setAssetId(e.target.value)}
                >
                  <option value="">Choose a 3D model</option>
                  {asset && !assets.data?.items?.some((a) => a.id === asset.id) && (
                    <option value={asset.id}>{asset.name}</option>
                  )}
                  {assets.data?.items
                    ?.filter((a) => ['approved', 'published'].includes(a.status))
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                </select>
              </label>
              <label className="grid gap-2 sm:col-span-2">
                Or use a Sketchfab 3D model link
                <input
                  className={control}
                  type="url"
                  value={sketchfab}
                  onChange={(e) => setSketchfab(e.target.value)}
                  placeholder="https://sketchfab.com/3d-models/…"
                />
              </label>
              <LessonSources selected={sourceIds} onChange={setSourceIds} />
            </div>
          </details>
          {!assetId && !sketchfab.trim() && (
            <p role="status">
              Choose a 3D model under lesson resources before asking the agent to build this lesson.
            </p>
          )}
          <Notice>
            The agent produces an unverified draft. Review facts, quiz answers, component mappings
            and rights before sharing.
          </Notice>
          <div className="flex flex-wrap gap-3">
            <button
              className={action + ' bg-brand text-white'}
              disabled={
                busy ||
                (!!assetId && !asset) ||
                (!assetId && !sketchfab.trim()) ||
                topic.trim().length < 3 ||
                ['queued', 'active'].includes(task.data?.task.status ?? '')
              }
              onClick={() =>
                void work(async () => {
                  const r = await apiFetch<{ task: Task }>('/learning/lesson-plans/generate', {
                    method: 'POST',
                    body: requestInput(),
                  });
                  setTaskId(r.task.id);
                })
              }
            >
              Ask agent to build lesson
            </button>
            <button
              className={action}
              disabled={busy || (!!assetId && !asset) || topic.trim().length < 3}
              onClick={() => void work(async () => structure())}
            >
              Start with editable structure
            </button>
          </div>
        </Panel>
      )}
      {taskId && !draft && (
        <>
          <AgentActivity
            steps={task.data?.task.progress ?? []}
            status={task.data?.task.status ?? 'queued'}
          />
        </>
      )}
      {!draft && task.data?.task.status === 'failed' && (
        <Notice error>
          {task.data.task.error ??
            'The agent could not finish. Your saved draft is still available.'}
        </Notice>
      )}
      {draft && (
        <div
          className={`lesson-playground lesson-authoring${annotationsOpen ? ' lesson-studio-open' : ''}`}
          data-panel={mobilePanel}
        >
          <header className="playground-header">
            <div className="playground-title">
              <Link href="/workspace/lessons" aria-label="Back to lessons">
                <ArrowLeft size={18} />
              </Link>
              <BrandLogo kind="icon" size={36} className="playground-brand" />
              <div>
                <span>
                  Lesson playground
                  <PublicationBadge release={release} />
                </span>
                <h1>{draft.title}</h1>
              </div>
            </div>
            <nav aria-label="Lesson modes" className="playground-modes">
              <button
                aria-current={!annotationsOpen ? 'page' : undefined}
                onClick={() => setAnnotationsOpen(false)}
              >
                <FilePenLine size={15} />
                Create
              </button>
              <button
                aria-label="Study privately"
                disabled={busy}
                onClick={() => void openPlayground()}
              >
                <BookOpen size={15} />
                Study
              </button>
              <button
                aria-label="Present draft"
                disabled={busy}
                onClick={() => void openPlayground(true)}
              >
                <Clapperboard size={15} />
                Present
              </button>
            </nav>
            <button
              className="playground-annotation-tab"
              aria-pressed={annotationsOpen}
              onClick={() => setAnnotationsOpen(!annotationsOpen)}
            >
              Annotations
            </button>
            <PlaygroundFullscreen />
          </header>
          <div className="playground-toolbar">
            <button
              className={action}
              disabled={busy || (!dirty && !!id)}
              onClick={() =>
                void work(async () => {
                  await save();
                })
              }
            >
              {busy ? 'Working…' : 'Save draft'}
            </button>
            <button
              className={action}
              onClick={() => {
                setPreview(!preview);
                setShowProposal(false);
              }}
            >
              {preview ? (draft.format === 'document' ? 'Edit lesson' : 'Edit slides') : 'Preview lesson'}
            </button>

            <span role="status" className="text-sm text-ink-dim">
              {message ||
                `${dirty ? 'Unsaved changes' : 'Saved'} · ${sum}/${draft.durationMinutes} minutes`}
            </span>
            <button
              className={action}
              onClick={() => publishRef.current?.showModal()}
            >
              Review &amp; share
            </button>
          </div>
          {error && (
            <div className="playground-error">
              <Notice error>{error}</Notice>
            </div>
          )}
          <nav className="playground-mobile-tabs" aria-label="Playground panels">
            <button
              aria-pressed={mobilePanel === 'lesson'}
              onClick={() => setMobilePanel('lesson')}
            >
              <Play size={16} />
              Lesson
            </button>
            <button
              aria-pressed={mobilePanel === 'assistant'}
              onClick={() => setMobilePanel('assistant')}
            >
              <MessageCircle size={16} />
              Assistant{proposal ? ' · Proposal ready' : ''}
            </button>
          </nav>
          <div className="playground-body">
            <section className="playground-stage" aria-label="Lesson stage and timeline">
              <aside className="author-outline">
                <LessonJourney
                  sections={draft.sections}
                  currentId={selected?.id ?? ''}
                  author
                  onNavigate={(next) => {
                    setSectionId(next);
                    setMobilePanel('lesson');
                  }}
                />
              </aside>
              <div className="playground-stage">
                <div className="playground-stage-heading">
                  <span>
                    {showProposal && proposal ? 'Proposal preview' : 'Current draft'} ·{' '}
                    {stageSection?.kind}
                  </span>
                  <span>{stageSection?.minutes} min</span>
                </div>
                {showProposal && proposal && (
                  <Notice>
                    Previewing proposed changes. Your saved lesson has not changed.{' '}
                    <button className="underline" onClick={() => setShowProposal(false)}>
                      Return to current draft
                    </button>
                  </Notice>
                )}
                {annotationsOpen && selected ? (
                  <div className="lesson-studio-content">
                    <label className="studio-section-picker">
                      Section to annotate
                      <select
                        className={control}
                        value={selected.id}
                        onChange={(e) => setSectionId(e.target.value)}
                      >
                        {draft.sections.map((s, i) => (
                          <option key={s.id} value={s.id}>
                            {i + 1}. {s.title}
                          </option>
                        ))}
                      </select>
                    </label>
                    <LessonAnnotationStudio
                      key={selected.id}
                      section={selected}
                      plan={draft}
                      onChange={(next) =>
                        change((current) => ({
                          ...current,
                          sections: current.sections.map((s) => (s.id === next.id ? next : s)),
                        }))
                      }
                    />
                  </div>
                ) : preview && stageSection ? (
                  <Panel>
                    <h2 className="text-2xl font-semibold">{stageSection.title}</h2>
                    <p className="whitespace-pre-wrap leading-relaxed">{stageSection.body}</p>
                    {stageCompanion?.annotationStudio && (
                      <AnnotationStudioFrame
                        key={`studio:${stageCompanion.id}`}
                        document={stageCompanion.annotationStudio}
                        modelFormat={
                          stageCompanion.visual?.kind === 'asset'
                            ? stageCompanion.visual.media.format
                            : stageCompanion.activity?.scene.kind === 'model'
                              ? stageCompanion.activity.scene.media?.format
                              : undefined
                        }
                        title={stageCompanion.title}
                        mode="play"
                        markerContext={{
                          topic: `${draft?.title ?? ''}: ${stageCompanion.title}`,
                          audience: draft?.audience,
                        }}
                        onAddMarkers={(studio) => saveMarkers(stageCompanion.id, studio)}
                        modelUrl={
                          stageCompanion.visual?.kind === 'private'
                            ? `${API_PUBLIC_BASE}/learning/library/${stageCompanion.visual.sourceId}/file`
                            : stageCompanion.activity?.scene.kind === 'model' &&
                                stageCompanion.activity.scene.privateModelId
                              ? `${API_PUBLIC_BASE}/learning/library/${stageCompanion.activity.scene.privateModelId}/file`
                              : stageCompanion.visual?.kind === 'asset'
                                ? `${API_PUBLIC_BASE}/content/${stageCompanion.visual.media.cid}`
                                : stageCompanion.activity?.scene.kind === 'model' &&
                                    stageCompanion.activity.scene.media
                                  ? `${API_PUBLIC_BASE}/content/${stageCompanion.activity.scene.media.cid}`
                                  : undefined
                        }
                      />
                    )}
                    {!stageCompanion?.annotationStudio && stageCompanion?.visual && (
                      <LessonSectionVisual visual={stageCompanion.visual} />
                    )}
                    {(stageSection.activity || stageCompanion?.activity) && (
                      <LessonActivity
                        key={`${stageSection.id}:${revision}:${showProposal}`}
                        activity={stageSection.activity ?? stageCompanion!.activity!}
                        hideVisual={
                          !!stageSection.visual ||
                          !!stageCompanion?.visual ||
                          !!stageCompanion?.annotationStudio
                        }
                        companion={
                          stageSection.activity?.scene.kind === 'none'
                            ? stageCompanion?.activity
                            : undefined
                        }
                        visualUrl={visualSourceUrl(
                          stageSection.activity ?? stageCompanion?.activity,
                        )}
                        companionVisualUrl={visualSourceUrl(stageCompanion?.activity)}
                        state={initialLessonActivityState()}
                        onAction={() => {}}
                        preview
                        exploreOnly={!stageSection.activity || stageSection.kind === 'exploration'}
                      />
                    )}
                    {!stageCompanion?.visual &&
                      draft.sketchfabUrl &&
                      stageSection.kind === 'exploration' && (
                        <SketchfabWorkbench compact initialLink={draft.sketchfabUrl} />
                      )}
                    <details className="section-model-options">
                      <summary>Change this section’s model</summary>
                      <LessonSectionVisualPicker
                        key={stageSection.id}
                        section={stageSection}
                        onChange={(next) =>
                          change({
                            ...draft,
                            sections: draft.sections.map((s) => (s.id === next.id ? next : s)),
                          })
                        }
                      />
                    </details>
                    {stageSection.notes && (
                      <details>
                        <summary>Teaching notes</summary>
                        <p className="whitespace-pre-wrap">{stageSection.notes}</p>
                      </details>
                    )}
                  </Panel>
                ) : (
                  <>
                    {selected && isModernPresentation ? (
                      <>
                      {modelEditorOpen && createPortal(
                        <dialog
                          ref={(dialog) => { if (dialog && !dialog.open) dialog.showModal(); }}
                          aria-label="Edit 3D model"
                          className="slide-model-dialog"
                          onClose={() => setModelEditorOpen(false)}
                        >
                          <div className="model-editor-sheet">
                            <header className="model-editor-head">
                              <span className="model-editor-title">Edit 3D model · <strong>{selected.title}</strong></span>
                              <button type="button" className="annotation-primary-button model-editor-done"
                                onClick={(event) => event.currentTarget.closest('dialog')?.close()}>Done</button>
                            </header>
                            <div className="model-editor-body">
                              <LessonAnnotationStudio
                                key={selected.id}
                                section={selected}
                                plan={draft}
                                onChange={(next) => change((current) => ({
                                  ...current,
                                  sections: current.sections.map((s) => s.id === next.id ? next : s),
                                }))}
                              />
                            </div>
                          </div>
                        </dialog>,
                        document.body,
                      )}
                      <PresentationSlideEditor
                        key={selected.id}
                        section={selected}
                        leoDisabled={busy || ['queued', 'active'].includes(task.data?.task.status ?? '')}
                        onCreateWithLeo={prepareSlideWithLeo}
                        activeSlide={slidePosition?.section === selected.id ? slidePosition.index : 0}
                        setSlideIndex={(index) => setSlidePosition({ section: selected.id, index })}
                        onEditModel={() => setModelEditorOpen(true)}
                        onChange={(next) =>
                          change({
                            ...draft,
                            presentationEditorVersion: 2,
                            sections: draft.sections.map((s) => (s.id === next.id ? next : s)),
                          })
                        }
                      />
                      </>
                    ) : selected ? (
                      <div className="grid gap-4">
                        {draft.format !== 'document' && (
                          <Notice>
                            <strong>This presentation uses the previous editor.</strong> Its existing content
                            stays in the classic editor. Update it when you’re ready to regenerate the full
                            presentation for the new slide editor.
                            {legacyUpdatePending && (
                              <p className="mt-2 text-sm">
                                The earlier request is still waiting for Leo. Restart the update through the
                                current writer to see generation progress here.
                              </p>
                            )}
                            <button
                              className={`${action} mt-3`}
                              disabled={busy || (task.data?.task.kind === 'agent_turn' && ['queued', 'active'].includes(task.data.task.status))}
                              onClick={() => void updatePreviousPresentation()}
                            >
                              <RefreshCw size={16} /> {legacyUpdatePending ? 'Restart with current writer' : 'Update presentation content'}
                            </button>
                          </Notice>
                        )}
                        <Panel>
                          <LessonSectionEditor
                            key={selected.id}
                            section={selected}
                            sources={sources.data?.sources.filter((s) => sourceIds.includes(s.id)) ?? []}
                            onChange={(next) =>
                              change({ ...draft, sections: draft.sections.map((s) => (s.id === next.id ? next : s)) })
                            }
                          />
                        </Panel>
                      </div>
                    ) : null}
                    {selected && isModernPresentation && (
                      <details className="presentation-section-details">
                        <summary>Edit section content and teaching notes</summary>
                        <LessonSectionEditor
                          key={`content-${selected.id}`}
                          section={selected}
                          sources={sources.data?.sources.filter((s) => sourceIds.includes(s.id)) ?? []}
                          onChange={(next) => change({ ...draft, sections: draft.sections.map((s) => (s.id === next.id ? next : s)) })}
                        />
                      </details>
                    )}
                    <details className="lesson-options">
                      <summary>Lesson details · title, outcomes and timing</summary>
                      <div className="grid gap-4 pt-4">
                        <label className="grid gap-2">
                          Lesson title
                          <input
                            className={control}
                            value={draft.title}
                            onChange={(e) => change({ ...draft, title: e.target.value })}
                          />
                        </label>
                        <label className="grid gap-2">
                          Summary
                          <textarea
                            className={control}
                            value={draft.summary}
                            onChange={(e) => change({ ...draft, summary: e.target.value })}
                          />
                        </label>
                        <div className="grid gap-4 sm:grid-cols-2">
                          <label className="grid gap-2">
                            Audience
                            <input
                              className={control}
                              value={draft.audience}
                              onChange={(e) => change({ ...draft, audience: e.target.value })}
                            />
                          </label>
                          <label className="grid gap-2">
                            Total minutes
                            <input
                              className={control}
                              type="number"
                              min={5}
                              max={180}
                              value={draft.durationMinutes}
                              onChange={(e) => change({ ...draft, durationMinutes: Number(e.target.value) })}
                            />
                          </label>
                        </div>
                        <label className="grid gap-2">
                          Learning outcomes (one per line)
                          <textarea
                            className={control}
                            value={draft.objectives.join('\n')}
                            onChange={(e) => change({ ...draft, objectives: e.target.value.split('\n') })}
                          />
                        </label>
                      </div>
                    </details>
                    <details className="lesson-options">
                      <summary>Source materials</summary>{' '}
                      <LessonSources
                        selected={sourceIds}
                        onChange={(ids) => {
                          setSourceIds(ids);
                          change({ ...draft, sourceIds: ids });
                        }}
                      />
                    </details>
                  </>
                )}
              </div>
            </section>
            <aside className="playground-assistant" aria-label="Lesson assistant">
              {assistantPanel}
            </aside>
          </div>
        </div>
      )}
    </LearningLayout>
  );
}

type Release = NonNullable<Draft['release']>;

/** Draft until a reviewed release exists; then who can see it. */
function PublicationBadge({ release }: { release?: Release | null }) {
  if (!release) return <span className="lesson-pub-badge">Draft</span>;
  const pending = release.licensing?.status === 'pending';
  const who =
    release.visibility === 'public'
      ? pending
        ? 'Public · licence pending'
        : 'Public'
      : release.visibility === 'institution'
        ? 'Institution'
        : 'Private';
  return (
    <span className="lesson-pub-badge" data-state="published">
      Published · {who}
    </span>
  );
}

/** The public page for a lesson released to everyone, with copy and open. */
function PublicLink({ release }: { release: Release }) {
  const [copied, setCopied] = useState(false);
  if (release.visibility !== 'public') return null;
  if (['pending', 'failed'].includes(release.licensing?.status ?? '')) return null;
  const url = `${window.location.origin}/learn/lessons/${release.id}`;
  return (
    <div className="lesson-public-link">
      <span>Public link · anyone can open it</span>
      <div>
        <input readOnly value={url} aria-label="Public link" onFocus={(e) => e.target.select()} />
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
          {copied ? 'Copied' : 'Copy'}
        </button>
        <a className={action} href={url} target="_blank" rel="noreferrer">
          Open
        </a>
      </div>
    </div>
  );
}
