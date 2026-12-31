'use client';
import { bloomLevels, inferBloom, LESSON_CATEGORY_MAP } from '@lessoncloud/types';
import { AiNote } from './ai-note';
import { LessonSectionVisualPicker } from './lesson-section-visual';
import { LessonReferences } from './lesson-references';
import { PictureWorkProvider } from './picture-editor';
import { lessonVisualSection, type AnnotationStudioDocument } from '@lessoncloud/types';
import { LessonModelView, hasLessonModel } from './lesson-model-view';
import dynamic from 'next/dynamic';
import { LessonLicenseStatus, LessonLicenseTerms } from './lesson-license';
import { readLessonLicense, type LessonLicenseType, type LessonLicense } from '@lessoncloud/types';
import Link from 'next/link';
import { LessonJourney } from './lesson-journey';
import {
  LessonImpact,
  LessonShareLink,
  ReadinessList,
  audienceOf,
  lessonStatus,
  noteLessonProgress,
  useLessonImpact,
  useLessonReadiness,
  useLessonRefill,
  LessonRefillNotice,
  type Audience,
} from './lesson-publish';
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
  Share2,
  X,
  Save,
  CircleCheck,
  CircleDot,
  Pencil,
  Sparkles,
  BarChart3,
  Focus,
  GalleryVerticalEnd,
  PanelLeft,
  PanelRight,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BrandLogo } from './brand-logo';
import { LessonHistory } from './lesson-history';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import {
  lessonPlanSchema,
  lessonPlanRequestSchema,
  lessonTemplate,
  initialLessonActivityState,
  type LessonPlan,
  type LearningActivity,
} from '@lessoncloud/types';
import { API_PUBLIC_BASE, ApiRequestError, apiFetch } from '../lib/api';
import { useWatchJob } from '../lib/browser-notify';
import { useLearningProfile } from '../lib/learning-profile';
import { REFILL_HOLD_DAYS } from '../lib/free-credits';
import { usePioneer } from '../lib/use-pioneer';
import { useRegionalSettings } from '../lib/regional-settings';
import { useSession } from '../lib/session';
import { LoadFailure, LearningLayout, Panel, Notice, control, action, primaryAction } from './learning-ui';
import { AgentActivity, type AgentActivityStep } from './agent-activity';
import { LessonSources } from './lesson-sources';
import { LessonVoiceField } from './lesson-voice-field';
import { LessonVoice } from '../lib/voice';
import { LessonSectionEditor } from './lesson-section-editor';
import { PresentationSlideEditor } from './presentation-slide-editor';
import { SketchfabWorkbench } from './sketchfab-workbench';
import { LessonActivity } from './lesson-activity';
import { LoadingState, MODEL_HINTS } from './orbit-loader';
import { CoverPicture } from './cover-picture';
import { LessonSkeleton } from './skeletons';
import { PanelHandle } from './panel-handle';
import { PANEL_SIZES, panels, usePanels, type PanelName } from '../lib/editor-panels';
const LessonAnnotationStudio = dynamic(
  () => import('./lesson-annotation-studio').then((m) => m.LessonAnnotationStudio),
  {
    ssr: false,
    loading: () => (
      <LoadingState variant="block" label="Loading annotation studio…" hints={MODEL_HINTS} />
    ),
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
    /** An active student link exists on this release. */
    shared?: boolean;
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
    [mobilePanel, setMobilePanel] = useState<'lesson' | 'assistant'>('lesson'),
    [showProposal, setShowProposal] = useState(false),
    [before, setBefore] = useState<LessonPlan | null>(null);
  const [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false),
    [taskId, setTaskIdState] = useState(''),
    [instruction, setInstruction] = useState(''),
    [onlySection, setOnlySection] = useState(true),
    [review, setReview] = useState<Record<string, boolean>>({}),
    [visibility, setVisibility] = useState<Audience>('public'),
    [shareCode, setShareCode] = useState(''),
    [readyBanner, setReadyBanner] = useState(false),
    [licenseType, setLicenseType] = useState<LessonLicenseType>('All-Rights-Reserved'),
    [release, setRelease] = useState<Draft['release']>(null);
  const storageKey = `lesson-draft:${session?.user.activeTenantId}:${session?.user.id}:${id ?? 'new'}`;
  const watchJob = useWatchJob();
  function setTaskId(next: string) {
    setTaskIdState(next);
    if (next) watchJob(next, 'proposal', draft?.title);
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
  /** The section as it was when Edit 3D model opened, so an unchanged model can simply close. */
  const modelEditorStart = useRef('');
  const [slidePosition, setSlidePosition] = useState<{ section: string; index: number }>();
  const publishRef = useRef<HTMLDialogElement>(null);
  const queryClient = useQueryClient();
  const { formatNumber } = useRegionalSettings();
  // A Study or Present preview also creates a release, but only a reviewed one is published.
  const published = !!release?.reviewed;
  // Published and nothing changed since: there is nothing new to review or publish.
  const upToDate = published && release!.revision === revision && !dirty;
  // The current release can still change audience (e.g. only me → link) without a new version.
  // A pending licence already has its own cancel action.
  const audienceChanged =
    upToDate && visibility !== audienceOf(release) && release!.licensing?.status !== 'pending';
  const showPublish = !upToDate || audienceChanged;
  const status = lessonStatus(release);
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
    past.current = [];
    future.current = [];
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
    setVisibility(audienceOf(p.release));
    setLicenseType(readLessonLicense(p.release?.licensing)?.licenseType ?? 'All-Rights-Reserved');
    // Older versions kept a recovery copy in this tab; it is no longer offered.
    sessionStorage.removeItem(storageKey);
  }, [q.data, id, storageKey]);
  useEffect(() => {
    if (
      task.data?.task.status === 'completed' &&
      !task.data.task.result?.proposal &&
      task.data.task.result?.planId
    ) {
      setTaskId('');
      router.push(`/workspace/drafts/${task.data.task.result.planId}?ready=1`);
    }
  }, [task.data, router]);
  // Leaving with unsaved changes asks first.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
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
  const layout = usePanels();
  const stageScroll = useRef<HTMLDivElement>(null);
  // Another section starts at its top, not where the last one was scrolled to.
  useEffect(() => {
    stageScroll.current?.scrollTo({ top: 0 });
  }, [sectionId]);
  const openAssistant = () => {
    setMobilePanel('assistant');
    if (!layout.open.assistant) panels.show('assistant');
  };
  async function work(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  // Undo history of the draft. Changes within a moment of each other (typing) are one step.
  const past = useRef<LessonPlan[]>([]),
    future = useRef<LessonPlan[]>([]),
    lastChange = useRef(0);
  const [, setHistoryVersion] = useState(0);
  const draftNow = useRef(draft);
  draftNow.current = draft;
  function change(next: LessonPlan | ((current: LessonPlan) => LessonPlan)) {
    const current = draftNow.current;
    if (current && next !== current) {
      const now = Date.now();
      if (now - lastChange.current > 700 || !past.current.length)
        past.current = [...past.current.slice(-99), current];
      lastChange.current = now;
      future.current = [];
      setHistoryVersion((v) => v + 1);
    }
    setDraft((latest) =>
      typeof next === 'function' ? (latest ? next(latest) : latest) : next,
    );
    setDirty(true);
    setReview({});
  }
  function stepHistory(back: boolean) {
    const from = back ? past : future,
      to = back ? future : past;
    if (!draft || !from.current.length) return;
    const target = from.current[from.current.length - 1]!;
    from.current = from.current.slice(0, -1);
    to.current = [...to.current.slice(-99), draft];
    lastChange.current = 0;
    setDraft(target);
    setDirty(true);
    setReview({});
    setHistoryVersion((v) => v + 1);
  }
  const undo = () => stepHistory(true),
    redo = () => stepHistory(false);
  const historyKeys = useRef({ undo, redo });
  historyKeys.current = { undo, redo };
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented || !(e.metaKey || e.ctrlKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key !== 'z' && key !== 'y') return;
      // Text fields keep their own undo; open dialogs (like the 3D editor) handle their own keys.
      const t = e.target as HTMLElement | null;
      if (t?.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], dialog[open]'))
        return;
      e.preventDefault();
      if (key === 'y' || e.shiftKey) historyKeys.current.redo();
      else historyKeys.current.undo();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  async function save(source: LessonPlan | null = draft): Promise<Draft> {
    if (!source) throw new Error('Create a lesson structure first.');
    const definition = lessonPlanSchema.parse({ ...source, sourceIds });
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
  /** Copies a section's 3D markers to its library model, so 3D Model Lab shows the same markers. */
  async function syncModelStudio(sectionId: string) {
    const section = draftNow.current?.sections.find((s) => s.id === sectionId);
    const studio = section?.annotationStudio;
    const modelId =
      section?.visual?.kind === 'private'
        ? section.visual.sourceId
        : !section?.visual && section?.activity?.scene?.kind === 'model'
          ? section.activity.scene.privateModelId
          : undefined;
    if (!studio || !modelId) return;
    const path = `/learning/library/${modelId}/studio`;
    try {
      const current = await apiFetch<{ revision: number }>(path);
      await apiFetch(path, {
        method: 'PUT',
        body: { revision: current.revision, document: studio, shared: false },
      });
    } catch (e) {
      // Models from Discover or another author have no 3D Model Lab copy to update.
      if (e instanceof ApiRequestError && [403, 404].includes(e.status)) return;
      throw new Error(`The lesson is saved, but 3D Model Lab wasn't updated: ${(e as Error).message}`);
    }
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
  const shareable = published && status.state !== 'private';
  const readiness = useLessonReadiness(id, draft, upToDate && shareable);
  const readyCount = readiness.filter((item) => item.done).length;
  const impact = useLessonImpact(id, published);
  const refill = useLessonRefill(id, !!id);
  const pioneerQuery = usePioneer();
  // Opening a question section counts towards the readiness checklist.
  useEffect(() => {
    if (sectionId) noteLessonProgress(id, { section: sectionId });
  }, [id, sectionId]);
  // The current release's student link, so it can be shown again without creating another.
  const shares = useQuery({
    queryKey: ['lesson-shares', release?.id],
    enabled: !!release?.id && published && !!release.shared,
    queryFn: () =>
      apiFetch<{ shares: { id: string; code: string | null; revokedAt: string | null }[] }>(
        `/learning/lesson-plans/releases/${release!.id}/shares`,
      ),
  });
  useEffect(() => {
    const code = shares.data?.shares.find((s) => s.code && !s.revokedAt)?.code;
    if (code) setShareCode(code);
  }, [shares.data]);
  // Arriving from the wizard (?ready=1) or a reminder (?publish=1).
  const arrival = useRef(false);
  useEffect(() => {
    if (!draft || !q.data || arrival.current) return;
    arrival.current = true;
    const url = new URL(location.href);
    const ready = url.searchParams.has('ready'),
      publish = url.searchParams.has('publish');
    if (!ready && !publish) return;
    url.searchParams.delete('ready');
    url.searchParams.delete('publish');
    history.replaceState(null, '', url.pathname + url.search);
    if (!q.data.plan.release?.reviewed) setReadyBanner(true);
    if (publish) publishRef.current?.showModal();
  }, [draft, q.data]);
  async function publishLesson() {
    await work(async () => {
      const current = dirty ? await save() : { revision };
      const r = await apiFetch<{
        release: NonNullable<Draft['release']>;
        share: { code: string } | null;
        refill: { credits: number; releaseAt: string } | null;
      }>(`/learning/lesson-plans/${id}/publish`, {
        method: 'POST',
        body: {
          revision: current.revision,
          visibility,
          licenseType,
          review: { facts: true, answers: true, mappings: true, rights: true },
        },
      });
      setRelease({
        ...r.release,
        reviewed: true,
        shared: visibility === 'link' ? true : visibility === 'private' ? false : release?.shared,
      });
      setRevision(r.release.revision);
      if (r.share) setShareCode(r.share.code);
      if (visibility === 'private') setShareCode('');
      setReadyBanner(false);
      setReview({});
      void queryClient.invalidateQueries({ queryKey: ['lesson-shares'] });
      void queryClient.invalidateQueries({ queryKey: ['lesson-impact', id] });
      void queryClient.invalidateQueries({ queryKey: ['material-files'] });
      // Publishing or leaving Discover can start, cancel or take back a refill.
      void queryClient.invalidateQueries({ queryKey: ['lesson-refill', id] });
      void queryClient.invalidateQueries({ queryKey: ['credits'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      const done =
        r.release.licensing?.status === 'pending'
          ? 'Digital licence requested. This release stays private until its transaction is confirmed.'
          : r.release.licensing?.status === 'failed'
            ? 'The digital licence could not be queued. Your release remains private. Retry publication when licensing is available.'
            : visibility === 'link'
              ? 'Published. Share the link below with your students.'
              : visibility === 'public'
                ? 'Published to Discover. Anyone can find and open it.'
                : visibility === 'institution'
                  ? 'Published to your institution.'
                  : upToDate
                    ? 'Only you can open it now. Earlier links were turned off.'
                    : 'Published. Only you can open it until you share it.';
      // A first lesson on Discover opens the Pioneers application.
      const firstPublic =
        visibility === 'public' && r.release.visibility === 'public' && pioneerQuery.data?.status === 'none' && !pioneerQuery.data.publicLessons;
      if (visibility === 'public') void queryClient.invalidateQueries({ queryKey: ['pioneer'] });
      setMessage(
        [
          done,
          r.refill
            ? `${formatNumber(r.refill.credits)} credits it used come back in ${REFILL_HOLD_DAYS} days while it stays on Discover.`
            : '',
          firstPublic ? 'You can now apply to be a LessonCloud Pioneer: open Pioneers in the sidebar.' : '',
        ]
          .filter(Boolean)
          .join(' '),
      );
    });
  }
  async function openPlayground(present = false) {
    noteLessonProgress(id, { previewed: true });
    await work(async () => {
      const current = dirty || !id ? await save() : { id };
      const r = await apiFetch<{ release: { id: string; tenantId: string } }>(
        `/learning/lesson-plans/${current.id}/study`,
        { method: 'POST' },
      ).catch((cause: unknown) => {
        if (cause instanceof Error && /annotation positions/i.test(cause.message)) {
          throw new Error(
            'Confirm or remove the proposed pins in Edit 3D model before opening Study or Present. Your draft is still saved.',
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
    openAssistant();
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
    openAssistant();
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
          <button type="button" className="panel-close" aria-label="Close assistant" onClick={() => panels.show('assistant', false)}>
            <X size={16} aria-hidden />
          </button>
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
                // Without a Preview button, leaving the proposal also returns to editing.
                setPreview(!showProposal);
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
                <h2 id="lesson-publish-title">
                  {upToDate ? 'Share with students' : published ? 'Publish your changes' : 'Publish & share'}
                </h2>
                <p>
                  <PublicationBadge release={release} outdated={published && !upToDate} />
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
            <div className="lesson-publish-body grid grid-cols-[minmax(0,1fr)] gap-4">
              {message && <Notice>{message}</Notice>}
              {published && status.state === 'link' && shareCode && <LessonShareLink code={shareCode} large />}
              {release && <PublicLink release={release} />}
              {published && impact.data && <LessonImpact counts={impact.data} />}
              {id && <CoverPicture type="lesson" id={id} />}
              <LessonRefillNotice
                refill={refill.data}
                isPublic={status.state === 'public'}
                choice={visibility}
              />
              {upToDate && !audienceChanged ? (
                <p className="lesson-publish-current">
                  Students see this version. Edit the lesson and come back here to publish your
                  changes, or choose who can open it below.
                </p>
              ) : (
                <section aria-label="Before you publish">
                  <h3 className="lesson-publish-subhead">
                    Ready to publish {readyCount}/{readiness.length}
                  </h3>
                  <ReadinessList items={readiness} />
                </section>
              )}
              <label className="grid gap-2">
                Who can open this lesson?
                <select
                  className={control}
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as Audience)}
                >
                  <option value="public">Public in Discover · anyone can find it</option>
                  <option value="link">Anyone with the link · students sign in to open it</option>
                  {profile?.workspace.kind === 'organization' && can('learning:manage') && (
                    <option value="institution">Your institution · every member of this workspace</option>
                  )}
                  <option value="private">Only me · keep it ready without sharing</option>
                </select>
              </label>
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
                      setVisibility(audienceOf({ ...release, ...result.release }));
                    })
                  }
                >
                  Cancel public publication
                </button>
              )}
              {showPublish && visibility === 'public' && (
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
              {showPublish && visibility === 'public' && (
                <Notice>
                  Anyone can view this lesson’s approved content and visuals. Original PDFs and
                  notes stay private.
                </Notice>
              )}
              {showPublish && (
                <>
                  <label className="flex min-h-11 items-center gap-3">
                    <input
                      type="checkbox"
                      checked={!!review.confirmed}
                      onChange={(e) => setReview({ ...review, confirmed: e.target.checked })}
                    />
                    I’ve reviewed this lesson’s facts, answers and visuals
                  </label>
                  {visibility === 'public' && (
                    <label className="flex min-h-11 items-center gap-3">
                      <input
                        type="checkbox"
                        checked={!!review.rights}
                        onChange={(e) => setReview({ ...review, rights: e.target.checked })}
                      />
                      I have the right to share every model, image and source here publicly
                    </label>
                  )}
                  <p className="text-sm text-ink-dim">
                    {upToDate
                      ? 'This changes who can open the published version. Its content stays the same.'
                      : 'Students get a fixed copy of this version. Later edits stay in your draft until you publish them. Uncited facts need your own check.'}
                  </p>
                  <button
                    className="lesson-publish-primary"
                    disabled={
                      busy ||
                      !id ||
                      !review.confirmed ||
                      (visibility === 'public' && !review.rights)
                    }
                    onClick={() => void publishLesson()}
                  >
                    <Send size={16} aria-hidden />
                    {upToDate
                      ? 'Update who can open it'
                      : visibility === 'link'
                        ? published
                          ? 'Publish changes and get link'
                          : 'Publish and get link'
                        : visibility === 'public'
                          ? 'Publish to Discover'
                          : visibility === 'institution'
                            ? 'Publish to institution'
                            : 'Publish for me only'}
                  </button>
                </>
              )}
              {release?.reviewed && (
                <div className="lesson-publish-links">
                  <Link
                    className={action}
                    href={`/workspace/lessons/${release.id}?tenant=${release.tenantId}&present=true`}
                  >
                    <Clapperboard size={15} aria-hidden />
                    Present published lesson
                  </Link>
                  <Link
                    className={action}
                    href={`/workspace/lessons/${release.id}?tenant=${release.tenantId}`}
                  >
                    <BookOpen size={15} aria-hidden />
                    Study published lesson
                  </Link>
                </div>
              )}
              {id && (
                <details className="lesson-history-wrap">
                  <summary>Version history</summary>
                  <LessonHistory
                    planId={id}
                    revision={revision}
                    dirty={dirty}
                    refreshKey={release ? `${release.id}:${release.visibility}` : ''}
                  />
                </details>
              )}
            </div>
          </dialog>,
          document.body,
        )}
    </>
  ) : null;

  return (
    <PictureWorkProvider lesson={{ id, plan: draft }} onChange={change}>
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
        <LessonSkeleton label="Loading lesson draft…" />
      )}
      {!draft && !id && (
        <Link className="order-first inline-flex min-h-9 items-center gap-2 self-start text-sm font-semibold text-ink-dim hover:text-brand" href="/workspace/lessons">
          <ArrowLeft size={16} aria-hidden /> My lessons
        </Link>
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
              Add a 3D model under More options before asking the agent to build this lesson.
            </p>
          )}
          <Notice>
            The agent produces an unverified draft. Review facts, quiz answers, component mappings
            and rights before sharing.
          </Notice>
          <div className="flex flex-wrap gap-3">
            <button
              className={primaryAction}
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
          className="lesson-playground lesson-authoring"
          data-panel={mobilePanel}
          data-closed={(Object.keys(PANEL_SIZES) as PanelName[]).filter((name) => !layout.open[name]).join(' ')}
          style={Object.fromEntries(
            Object.entries(layout.width).map(([name, width]) => [`--panel-${name}`, `${width}px`]),
          )}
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
                  <PublicationBadge release={release} outdated={published && !upToDate} />
                </span>
                <h1 title={draft.title}>{draft.title}</h1>
              </div>
            </div>
            <div className="playground-header-actions">
              <span role="status" className="playground-save-status">
                {dirty ? <CircleDot size={14} aria-hidden /> : <CircleCheck size={14} aria-hidden />}
                {message ||
                  `${dirty ? 'Unsaved changes' : 'Saved'} · ${sum}/${draft.durationMinutes} minutes`}
              </span>
              <button
                className={action}
                disabled={busy || (!dirty && !!id)}
                onClick={() =>
                  void work(async () => {
                    await save();
                  })
                }
              >
                <Save size={15} aria-hidden />
                <span>{busy ? 'Working…' : 'Save draft'}</span>
              </button>
            </div>
            <nav aria-label="Lesson modes" className="playground-modes">
              <button aria-current="page" aria-label="Create" title="Create">
                <FilePenLine size={15} />
                <span>Create</span>
              </button>
              <button
                aria-label="Study privately"
                title="Study privately"
                disabled={busy}
                onClick={() => void openPlayground()}
              >
                <BookOpen size={15} />
                <span>Study</span>
              </button>
              <button
                aria-label="Present draft"
                title="Present draft"
                disabled={busy}
                onClick={() => void openPlayground(true)}
              >
                <Clapperboard size={15} />
                <span>Present</span>
              </button>
            </nav>
            {published && impact.data && (impact.data.opened > 0 || shareable) ? (
              <button
                type="button"
                className="playground-meter"
                title="How learners used this lesson"
                onClick={() => publishRef.current?.showModal()}
              >
                <BarChart3 size={15} aria-hidden />
                {impact.data.opened} {impact.data.opened === 1 ? 'learner' : 'learners'} ·{' '}
                {impact.data.finished} finished
              </button>
            ) : (
              !upToDate && (
                <button
                  type="button"
                  className="playground-meter"
                  title="Ready to publish"
                  aria-label={`Ready to publish: ${readyCount} of ${readiness.length} steps done`}
                  onClick={() => publishRef.current?.showModal()}
                >
                  <span className="playground-meter-bar" aria-hidden>
                    <span style={{ width: `${(readyCount / Math.max(1, readiness.length)) * 100}%` }} />
                  </span>
                  Ready {readyCount}/{readiness.length}
                </button>
              )
            )}
            <button
              className="playground-share"
              data-state={!published ? 'publish' : !upToDate ? 'changes' : 'share'}
              title={!published ? 'Publish & share' : !upToDate ? 'Publish changes' : 'Share with students'}
              onClick={() => publishRef.current?.showModal()}
            >
              {upToDate ? <Share2 size={16} aria-hidden /> : <Send size={16} aria-hidden />}
              {!published ? 'Publish' : !upToDate ? 'Publish changes' : 'Share'}
            </button>
          </header>
          {readyBanner && !published && (
            <div className="playground-ready" role="status">
              <Sparkles size={18} aria-hidden />
              <p>
                <strong>Your lesson is ready.</strong> Publish it to Discover so anyone can open
                it, and get back the credits its AI work used.
              </p>
              <button
                type="button"
                className="lesson-publish-primary"
                onClick={() => publishRef.current?.showModal()}
              >
                <Send size={15} aria-hidden />
                Publish
              </button>
              <button
                type="button"
                className="playground-ready-close"
                aria-label="Dismiss"
                onClick={() => setReadyBanner(false)}
              >
                <X size={16} />
              </button>
            </div>
          )}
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
                  onClose={() => panels.show('outline', false)}
                  onNavigate={(next) => {
                    setSectionId(next);
                    setMobilePanel('lesson');
                  }}
                />
              </aside>
              <PanelHandle panel="outline" label="outline" />
              <div className="author-main">
              <div className="author-viewbar" role="toolbar" aria-label="Panels">
                <button type="button" aria-pressed={layout.open.outline} title="Lesson outline" onClick={() => panels.toggle('outline')}>
                  <PanelLeft size={16} aria-hidden /> <span>Outline</span>
                </button>
                {isModernPresentation && (
                  <button type="button" aria-pressed={layout.open.slides} title="Slide list" onClick={() => panels.toggle('slides')}>
                    <GalleryVerticalEnd size={16} aria-hidden /> <span>Slides</span>
                  </button>
                )}
                <p>
                  {showProposal && proposal ? 'Proposal preview' : 'Current draft'} · {stageSection?.kind} ·{' '}
                  {stageSection?.minutes} min
                </p>
                <button type="button" aria-pressed={!!layout.before} title={layout.before ? 'Bring the panels back' : 'Close every panel'} onClick={panels.focus}>
                  <Focus size={16} aria-hidden /> <span>Focus</span>
                </button>
                <button type="button" aria-pressed={layout.open.assistant} title="Lesson assistant" onClick={() => panels.toggle('assistant')}>
                  <PanelRight size={16} aria-hidden /> <span>Assistant{proposal ? ' · Proposal ready' : ''}</span>
                </button>
              </div>
              <div className="playground-stage" ref={stageScroll}>
                {showProposal && proposal && (
                  <Notice>
                    Previewing proposed changes. Your saved lesson has not changed.{' '}
                    <button className="underline" onClick={() => setShowProposal(false)}>
                      Return to current draft
                    </button>
                  </Notice>
                )}
                {preview && stageSection ? (
                  <Panel>
                    <h2 className="text-2xl font-semibold">{stageSection.title}</h2>
                    <p className="whitespace-pre-wrap leading-relaxed">{stageSection.body}</p>
                    {stageCompanion && (
                      <LessonModelView
                        section={stageCompanion}
                        markerContext={{
                          topic: `${draft?.title ?? ''}: ${stageCompanion.title}`,
                          audience: draft?.audience,
                        }}
                        onAddMarkers={(studio) => saveMarkers(stageCompanion.id, studio)}
                      />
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
                      <summary>Change this section’s model or picture</summary>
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
                      {selected && modelEditorOpen && createPortal(
                        <dialog
                          ref={(dialog) => {
                            if (dialog && !dialog.open) {
                              modelEditorStart.current = JSON.stringify(selected);
                              dialog.showModal();
                            }
                          }}
                          aria-label="Edit 3D model"
                          className="slide-model-dialog"
                          onClose={() => setModelEditorOpen(false)}
                        >
                          <div className="model-editor-sheet">
                            <header className="model-editor-head">
                              <span className="model-editor-title">Edit 3D model · <strong>{selected.title}</strong></span>
                              {error && <span className="model-editor-status is-error" role="alert">{error}</span>}
{JSON.stringify(selected) === modelEditorStart.current && !busy ? (
                                <button type="button" className="annotation-primary-button model-editor-done model-editor-close"
                                  onClick={(event) => event.currentTarget.closest('dialog')?.close()}>
                                  <X size={15} aria-hidden />
                                  Close
                                </button>
                              ) : (
                                                            <button type="button" className="annotation-primary-button model-editor-done"
                                  disabled={busy}
                                  onClick={(event) => {
                                    const dialog = event.currentTarget.closest('dialog');
                                    const sectionId = selected.id;
                                    void work(async () => {
                                      if (dirty || !id) await save(draftNow.current);
                                      await syncModelStudio(sectionId);
                                      dialog?.close();
                                    });
                                  }}>
                                  <Save size={15} aria-hidden />
                                  {busy ? 'Saving…' : 'Save'}
                                </button>
                              )}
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
                    {selected && isModernPresentation ? (
                      <>
                      <LessonVoice.Provider value={draft.voice}>
                      <PresentationSlideEditor
                        key={selected.id}
                        section={selected}
                        leoDisabled={busy || ['queued', 'active'].includes(task.data?.task.status ?? '')}
                        onCreateWithLeo={prepareSlideWithLeo}
                        activeSlide={slidePosition?.section === selected.id ? slidePosition.index : 0}
                        setSlideIndex={(index) => setSlidePosition({ section: selected.id, index })}
                        onEditModel={() => setModelEditorOpen(true)}
                        onUndo={past.current.length ? undo : undefined}
                        onRedo={future.current.length ? redo : undefined}
                        onChange={(next) =>
                          change({
                            ...draft,
                            presentationEditorVersion: 2,
                            sections: draft.sections.map((s) => (s.id === next.id ? next : s)),
                          })
                        }
                      />
                      </LessonVoice.Provider>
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
                            <div className="mt-3"><button
                              className={action}
                              disabled={busy || (task.data?.task.kind === 'agent_turn' && ['queued', 'active'].includes(task.data.task.status))}
                              onClick={() => void updatePreviousPresentation()}
                            >
                              <RefreshCw size={16} /> {legacyUpdatePending ? 'Restart with current writer' : 'Update presentation content'}
                            </button></div>
                          </Notice>
                        )}
                        {selected.visual?.kind === 'picture' && (
                          <div className="presentation-slide-model-preview">
                            <LessonModelView section={selected} minimal />
                          </div>
                        )}
                        {hasLessonModel(selected) && (
                          <div className="presentation-slide-model-preview relative isolate" aria-label="Selected 3D model preview">
                            <LessonModelView section={selected} minimal />
                            <button
                              type="button"
                              aria-label="Edit 3D model"
                              className="absolute right-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white shadow-md hover:brightness-110 focus-visible:ring-2 focus-visible:ring-white"
                              onClick={() => setModelEditorOpen(true)}
                            >
                              <Pencil size={15} aria-hidden /> Edit
                            </button>
                          </div>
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
                            onChange={(e) => {
                              const objectives = e.target.value.split('\n');
                              change({ ...draft, objectives, bloomLevels: objectives.map(o => {
                                const previous = draft.objectives.indexOf(o);
                                return draft.bloomLevels?.[previous] ?? inferBloom(o);
                              }) });
                            }}
                          />
                        </label>
                        <div className="lesson-design-fields">
                          {draft.topic && <p>Topic · {draft.topic}</p>}
                          {draft.classification && (
                            <p>{LESSON_CATEGORY_MAP.get(draft.classification.categoryId)?.label} · {
                              LESSON_CATEGORY_MAP.get(draft.classification.categoryId)?.subcategories
                                .find(s => s.id === draft.classification?.subcategoryId)?.label
                            }</p>
                          )}
                          {draft.objectives.map((o, index) => (
                            <label key={index} className="lesson-bloom">
                              {o}
                              <select aria-label={`Bloom’s level for outcome ${index + 1}`}
                                value={draft.bloomLevels?.[index] ?? inferBloom(o)}
                                onChange={e => change({ ...draft, bloomLevels: draft.objectives.map((item, i) =>
                                  i === index ? e.target.value as typeof bloomLevels[number] : draft.bloomLevels?.[i] ?? inferBloom(item)) })}>
                                {bloomLevels.map(level => <option key={level}>{level}</option>)}
                              </select>
                            </label>
                          ))}
                        </div>
                      </div>
                    </details>
                    <details className="lesson-options">
                      <summary>Lesson voice · {draft.voice ?? 'standard'}</summary>
                      <div className="pt-4">
                        <LessonVoiceField
                          language={draft.language}
                          value={draft.voice}
                          onChange={(voice) => change({ ...draft, voice })}
                        />
                      </div>
                    </details>
                    <details className="lesson-options">
                      <summary>Sources</summary>{' '}
                      <LessonReferences plan={draft} />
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
              </div>
            </section>
            <PanelHandle panel="assistant" label="assistant" after />
            <aside className="playground-assistant" aria-label="Lesson assistant">
              {assistantPanel}
            </aside>
          </div>
        </div>
      )}
    </LearningLayout>
    </PictureWorkProvider>
  );
}

type Release = NonNullable<Draft['release']>;

/** Draft until a reviewed release exists; then who can open it. */
function PublicationBadge({ release, outdated }: { release?: Release | null; outdated?: boolean }) {
  const status = lessonStatus(release);
  return (
    <span className="lesson-pub-badge" data-state={status.state === 'draft' ? undefined : status.state}>
      {status.label}
      {outdated && ' · changes not published'}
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
