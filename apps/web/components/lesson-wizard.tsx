'use client';
import { useLessonModels } from '../lib/use-lesson-models';
/** Six guided steps, backed by the same saved sessions as lesson revisions. */
import { rankWizardModels } from '../lib/wizard-model-matches';
import { flowBandFor, flows, suggestFlow, type FlowSettings, type LessonGoal } from '@lessoncloud/types';
import { Search as MysteryIcon, Route, Layers, Scale, Layout, PenLine } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowUp,
  Box,
  Check,
  Lightbulb,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Link2,
  LoaderCircle,
  Paperclip,
  Trash2,
  Upload,
  X,
  FileText,
  History,
  Minus,
  MonitorPlay,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  SquarePen,
} from 'lucide-react';
import { AiNote } from './ai-note';
import { Confetti } from './confetti';
import { OrbitMark } from './orbit-loader';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import {
  CLASS_CHOICES,
  LENGTH_CHOICES,
  LESSON_LANGUAGES,
  ROLE_LABELS,
  mergeBrief,
  outlineProblems,
  outlineTimes,
  type BriefField,
  type LessonBrief,
  type LessonLanguage,
  type LessonOutline,
  type LessonPlan,
  type LessonSectionRole,
  type LessonSessionSummary,
  type LessonTurn,
  type LessonTurnStage,
  type OutlineSection,
  type WizardModel,
  maxModelsFor,
  modelSubjectsFromPrompt,
} from '@lessoncloud/types';

import { API_PUBLIC_BASE, ApiRequestError, apiFetch, apiUploadLearningFile } from '../lib/api';
import {
  modelPercent,
  modelStage,
  type ModelStage,
  saveSketchfabModel,
  subscribeModelProgress,
} from '../lib/annotation-studio';
import { cn } from '../lib/cn';
import type { AgentActivityStep } from './agent-activity';
import { LessonSectionVisual } from './lesson-section-visual';
import { Button, buttonVariants } from './ui/button';
import { ErrorNote, Skeleton } from './ui/feedback';

const AnnotationStudioFrame = dynamic(
  () => import('./annotation-studio-frame').then((m) => m.AnnotationStudioFrame),
  {
    ssr: false,
    loading: () => <Skeleton className="aspect-[16/10] w-full rounded-card" />,
  },
);

type Format = 'presentation' | 'document';

const EXAMPLES = [
  'Photosynthesis for class 7',
  'Teach the human heart and how blood flows through it',
  'Gear trains for 2nd year mechanical engineering',
];
const LANGUAGE_LABEL = Object.fromEntries(
  LESSON_LANGUAGES.map((lang) => [lang.code, lang.label]),
) as Record<LessonLanguage, string>;
const FORMAT_LABEL: Record<Format, string> = {
  presentation: 'Presentation',
  document: 'Document',
};

/** One colour per section role, wherever the role appears. */
const ROLE_TONE: Record<LessonSectionRole, { text: string; tint: string; dot: string }> = {
  hook: { text: 'text-[#c2410c]', tint: 'bg-[#fff1e6]', dot: 'bg-[#ea580c]' },
  explore: { text: 'text-brand', tint: 'bg-heat-8', dot: 'bg-brand' },
  flipped: {
    text: 'text-[#0f766e]',
    tint: 'bg-[#e3f5f2]',
    dot: 'bg-[#0f766e]',
  },
  check: { text: 'text-[#7e22ce]', tint: 'bg-[#f4ebff]', dot: 'bg-[#7e22ce]' },
};
const NEUTRAL_TONE = {
  text: 'text-ink-dim',
  tint: 'bg-surface-raised',
  dot: 'bg-ink-faint',
};

interface SketchfabItem {
  uid: string;
  name: string;
  author: string;
  license: string;
  aiUseAllowed: boolean;
  thumbnail: string | null;
}
interface Task {
  id: string;
  status: string;
  createdAt?: string;
  error?: string | null;
  progress?: AgentActivityStep[];
  result?: { planId?: string; message?: string } | null;
}

/** Words worth searching the model libraries for: the topic, not the class or the verbs. */
export function modelSearchTerms(prompt: string) {
  const stop = new Set(
    'a an and the of for to in on with how it its is are what why teach teaching explain lesson about class grade year std students learners minutes minute min hour hindi odia english marathi telugu tamil kannada gujarati bengali malayalam punjabi indonesian malay flows through using into from by 1st 2nd 3rd 4th first second third ug pg engineering mechanical create make build plan design interactive presentation slides deck cbse icse ncert board chapter unit textbook science maths math subject cover covering embed these this that model models labelled labeled hotspots ask question questions section sections break timed'.split(
      ' ',
    ),
  );
  return prompt
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length > 2 && !stop.has(word) && !/^\d/.test(word))
    .slice(0, 3)
    .join(' ');
}

function licenceFlags(license: string | null | undefined) {
  const text = (license ?? '').toUpperCase();
  return {
    noDerivatives: /\bND\b|NO ?DERIV/.test(text),
    nonCommercial: /\bNC\b|NON-?COMMERCIAL/.test(text),
  };
}

type Catalog = 'MSS' | 'Sketchfab';

function CatalogTabs({ value, change }: { value: Catalog; change: (tab: Catalog) => void }) {
  return (
    <div role="group" aria-label="Model source" className="inline-flex rounded-control bg-surface-raised p-1">
      {(['MSS', 'Sketchfab'] as const).map(tab => (
        <button key={tab} type="button" aria-pressed={value === tab} onClick={() => change(tab)}
          className={cn('rounded-md px-4 py-2 text-sm font-semibold transition-colors',
            value === tab ? 'bg-surface text-brand shadow-sm' : 'text-ink-dim hover:text-ink')}>
          {tab}
        </button>
      ))}
    </div>
  );
}

function useCatalog(tab: Catalog, term: string, suggest = false) {
  const search = term.trim().slice(0, 120);
  return useQuery({
    queryKey: ['wizard-catalog', tab, tab === 'MSS' ? '' : search],
    staleTime: 60_000,
    queryFn: async (): Promise<WizardModel[]> => {
      if (tab === 'MSS') {
        const { items } = await apiFetch<{ items: { uid: string; title: string; count: number }[] }>(
          '/learning/model-picker/mss',
        );
        // MSS stores these models under their original UID. Keep that identity for
        // outline references and deduplication across both catalogs.
        return items.map(m => ({
          reference: 'sketchfab:' + m.uid,
          source: 'sketchfab',
          title: m.title,
          hotspots: m.count,
          thumbnailUrl: '/learn/discover/' + m.uid + '/preview',
          inMss: true,
        }));
      }
      if (!search) return [];
      const { models } = await apiFetch<{ models: SketchfabItem[] }>(
        '/tools/sketchfab/find?q=' + encodeURIComponent(search),
      );
      return models.filter(m => m.aiUseAllowed).map(m => ({
        reference: 'sketchfab:' + m.uid,
        title: m.name,
        source: 'sketchfab',
        hotspots: 0,
        thumbnailUrl: m.thumbnail,
        author: m.author,
        license: m.license,
        ...licenceFlags(m.license),
      }));
    },
    select: models => {
      if (tab === 'Sketchfab') return models;
      return rankWizardModels(models, search, suggest);
    },
  });
}

function CatalogNotice({ tab, term, failed }: { tab: Catalog; term: string; failed: boolean }) {
  return (
    <p className="px-5 pb-4 text-sm text-ink-dim" role="status">
      {failed ? `Couldn’t load ${tab} models. Try the other tab or retry later.`
        : term ? `No ${tab} models match “${term}”. Try a simpler search.`
        : tab === 'Sketchfab' ? 'Enter a search term to find Sketchfab models.' : 'No MSS models available.'}
    </p>
  );
}

const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
const listOf = (items: string[]) =>
  items.length <= 1
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;

/* ——— Shared pieces ——————————————————————————————————————————————————————————————— */

function FieldLabel({ children, htmlFor }: { children: ReactNode; htmlFor?: string }) {
  return htmlFor ? (
    <label htmlFor={htmlFor} className="mb-2 block text-[13px] font-semibold text-ink">
      {children}
    </label>
  ) : (
    <p className="mb-2 text-[13px] font-semibold text-ink">{children}</p>
  );
}

/** A single choice in a group: the 36px control, brand-tinted when chosen. */
function Choice({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={cn(
        'h-9 rounded-control border px-3.5 text-[14px] transition-colors duration-150 ease-standard focus-visible:!outline-none focus-visible:ring-[3px] focus-visible:ring-heat-12',
        selected
          ? 'border-brand bg-heat-8 font-semibold text-brand'
          : 'border-hairline-strong bg-surface text-ink hover:border-ink-faint',
      )}
    >
      {children}
    </button>
  );
}

function RoleTag({ role, children }: { role?: LessonSectionRole; children: ReactNode }) {
  const tone = role ? ROLE_TONE[role] : NEUTRAL_TONE;
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-[5px] px-1.5 py-0.5 text-[12px] font-semibold',
        tone.text,
        tone.tint,
      )}
    >
      {children}
    </span>
  );
}

/** The card an agent turn carries: hairline, white, the console's 12px radius. */
function TurnCard({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'mt-3 overflow-hidden rounded-card border border-hairline bg-surface shadow-panel',
        className,
      )}
    >
      {children}
    </div>
  );
}

function CardFooter({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3 border-t border-hairline bg-[#fbfbfc] px-5 py-3">
      {children}
    </div>
  );
}

/** A growing textarea with the send button inside the frame, as in any good composer. */
function Composer({
  value,
  onChange,
  onSubmit,
  placeholder,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  placeholder: string;
  disabled?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
  }, [value]);
  const ready = value.trim().length >= 2 && !disabled;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) onSubmit();
      }}
      className={cn(
        'rounded-surface border border-hairline-strong bg-surface shadow-panel transition-[border-color,box-shadow] duration-150 ease-standard focus-within:border-brand focus-within:ring-[3px] focus-within:ring-heat-12',
        disabled && 'opacity-70',
      )}
    >
      <label className="sr-only" htmlFor="lesson-reply">
        {placeholder}
      </label>
      <textarea
        ref={ref}
        id="lesson-reply"
        value={value}
        rows={1}
        maxLength={2000}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            if (ready) onSubmit();
          }
        }}
        className={cn(
          'block w-full resize-none bg-transparent px-4 text-ink placeholder:text-ink-faint',
          'pt-3 text-[15px] leading-relaxed',
        )}
      />
      <div className="flex items-center gap-2 px-2.5 pb-2.5 pt-1">
        <button
          type="submit"
          disabled={!ready}
          aria-label="Send"
          className="ml-auto grid h-8 w-8 place-items-center rounded-control bg-brand text-white transition-colors duration-150 ease-standard hover:bg-[#3730a3] disabled:!opacity-100 disabled:bg-[#e4e4ea] disabled:text-[#a3a5b3]"
        >
          <ArrowUp size={17} strokeWidth={2.4} />
        </button>
      </div>
    </form>
  );
}

type Entry =
  | { id: string; kind: 'user'; text: string }
  | { id: string; kind: 'agent'; text: string }
  | {
      id: string;
      kind: 'activity';
      label: string;
      done: boolean;
      failed?: boolean;
      /** Set while an outline is being planned, to show what is happening. */
      plan?: { models: string[]; minutes: number; audience: string; rework?: boolean };
    }
  | { id: string; kind: 'details'; fields: BriefField[]; open: boolean }
  | { id: string; kind: 'models'; terms: string; open: boolean }
  | { id: string; kind: 'outline'; open: boolean }
  | { id: string; kind: 'build'; taskId: string; revision?: boolean }
  | {
      id: string;
      kind: 'error';
      text: string;
      retry?: 'turn' | 'outline' | 'build';
    };

interface SourceRef {
  id: string;
  title: string;
}
interface Session {
  entries: Entry[];
  brief: LessonBrief | null;
  chosen: WizardModel[];
  /** Reference material from My sources the teacher attached. */
  sources: SourceRef[];
  outline: LessonOutline | null;
  baseline: OutlineSection[] | null;
  outlineMode: 'ai' | 'template' | null;
  planId: string;
}
const EMPTY: Session = {
  entries: [],
  brief: null,
  chosen: [],
  sources: [],
  outline: null,
  baseline: null,
  outlineMode: null,
  planId: '',
};
const SESSION_RE = /^[a-f0-9-]{36}$/i;

const uid = () => Math.random().toString(36).slice(2, 10);

function stageOf(session: Session): LessonTurnStage {
  const open = [...session.entries]
    .reverse()
    .find((e) => (e.kind === 'details' || e.kind === 'models' || e.kind === 'outline') && e.open);
  if (open?.kind === 'details') return 'details';
  if (open?.kind === 'models') return 'models';
  if (open?.kind === 'outline' || session.outline) return 'outline';
  return session.brief ? 'details' : 'start';
}

/**
 * A conversation picked up after a reload: work that was in flight is gone, so its "working" row
 * is dropped and the last question is offered again instead of leaving the teacher stranded.
 */
/**
 * Picks a saved conversation up where it stopped. A step that was still running when the page went
 * away (an activity never marked done, or a message never answered) is taken back: everything from
 * that message on is dropped, the card before it reopens, and the message is returned so it can go
 * back in the composer. Otherwise the thread would claim a change ("Here's the plan with that
 * change") that never arrived.
 */
export function resume(session: Session): { session: Session; unsent: string } {
  const isCard = (e: Entry) => e.kind === 'details' || e.kind === 'models' || e.kind === 'outline';
  const last = session.entries.at(-1);
  const interrupted =
    (last?.kind === 'activity' && !last.done) ||
    (last?.kind === 'user' && !session.entries.some((e) => e.kind === 'build'));
  const entries = session.entries.filter((e) => e.kind !== 'activity' || e.done);
  if (!interrupted) return { session: { ...session, entries }, unsent: '' };
  let cut = entries.length - 1;
  while (cut >= 0 && entries[cut]!.kind !== 'user') cut -= 1;
  if (cut < 0) return { session: { ...session, entries }, unsent: '' };
  const said = entries[cut] as Extract<Entry, { kind: 'user' }>;
  const kept = entries.slice(0, cut);
  let at = kept.length - 1;
  while (at >= 0 && !isCard(kept[at]!)) at -= 1;
  return {
    session: {
      ...session,
      entries: kept.map((e, i) => (i === at ? ({ ...e, open: true } as Entry) : e)),
    },
    unsent: said.text,
  };
}

/**
 * What "Try again" on a failed build retries: the last build card (removed to make way for the new
 * one) and, when it was a change to a finished lesson, the change that was asked for, so it is
 * re-sent as that change rather than rebuilt from scratch.
 */
export function buildToRetry(entries: readonly Entry[]): {
  failed: string | null;
  asked: string;
} {
  let at = entries.length - 1;
  while (at >= 0 && entries[at]!.kind !== 'build') at -= 1;
  if (at < 0) return { failed: null, asked: '' };
  const card = entries[at] as Extract<Entry, { kind: 'build' }>;
  if (!card.revision) return { failed: card.id, asked: '' };
  for (let i = at - 1; i >= 0; i -= 1) {
    const e = entries[i]!;
    if (e.kind === 'user') return { failed: card.id, asked: e.text };
  }
  return { failed: card.id, asked: '' };
}

const briefLine = (brief: LessonBrief) =>
  [
    brief.audience,
    brief.minutes ? `${brief.minutes} min` : null,
    brief.language ? LANGUAGE_LABEL[brief.language] : null,
    brief.format ? FORMAT_LABEL[brief.format] : null,
  ]
    .filter(Boolean)
    .join(' · ');

export function LessonWizard({ initialPrompt }: { initialPrompt?: string } = {}) {
  const router = useRouter();
  const [session, setSession] = useState<Session>(EMPTY);
  const [restored, setRestored] = useState(false);
  const [flowOrder,setFlowOrder]=useState(()=>Object.keys(flows) as FlowSettings['kind'][]);
  useEffect(()=>{setFlowOrder(order=>{const shuffled=[...order];for(let i=shuffled.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[shuffled[i],shuffled[j]]=[shuffled[j]!,shuffled[i]!]}return shuffled})},[]);
  // The Format step's choices, before Continue saves them into the brief.
  const [goalDraft, setGoalDraft] = useState<Partial<LessonGoal> | undefined>();
  const [kindDraft, setKindDraft] = useState<FlowKind | undefined>();
  const goal: Partial<LessonGoal> = goalDraft ?? goalOf(session.brief?.goal);
  const kind: FlowKind | undefined =
    kindDraft ?? session.brief?.flow?.kind ?? (session.brief?.goal ? 'freeform' : undefined);
  const resetPlanDraft = () => {
    setGoalDraft(undefined);
    setKindDraft(undefined);
  };
  const [draft, setDraft] = useState('');
  const [format, setFormat] = useState<Format | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState<SaveProgress[] | null>(null);
  const [view, setView] = useState<'chat' | 'lesson'>('chat');
  const [threadId, setThreadId] = useState('');
  const [history, setHistory] = useState(false);
  const [attach, setAttach] = useState<'models' | 'sources' | null>(null);
  const [loadError, setLoadError] = useState('');
  const thread = useRef('');
  thread.current = threadId;
  const lastMessage = useRef('');
  const sending = useRef(false);
  const confirmKey = useRef('');
  const [intro, setIntro] = useState<1 | 2 | null>(null);
  const [prompt, setPrompt] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  // Always the latest session, for async steps that outlive a render.
  const live = useRef(session);
  live.current = session;

  /** Opens a saved conversation from history (or `?session=`), picking up where it stopped. */
  const open = useCallback(async (id: string) => {
    setLoadError('');
    try {
      const saved = await apiFetch<{ id: string; session: Session }>(
        `/learning/lesson-wizard/sessions/${id}`,
      );
      const { session: next, unsent } = resume({ ...EMPTY, ...saved.session });
      live.current = next;
      setSession(next);
      setDraft(unsent);
      setIntro(null);
      setPrompt('');
      setFormat(null);
    resetPlanDraft();
      setThreadId(saved.id);
      setView('chat');
      confirmKey.current = '';
    } catch (error) {
      setLoadError((error as Error).message);
    }
  }, []);

  // `?lesson=` opens a lesson, `?session=` a saved conversation; a prompt typed on the console home
  // carries over.
  const startPrompt = useRef(initialPrompt);
  useEffect(() => {
    // A prompt from the workspace home: record it as step 1 and go straight on to step 2.
    if (startPrompt.current?.trim()) {
      setPrompt(startPrompt.current.trim().slice(0, 2000));
      setIntro(2);
      setRestored(true);
      return;
    }
    const q = new URLSearchParams(location.search);
    if (q.get('create') !== '1') {
      setRestored(true);
      return;
    }
    const lesson = q.get('lesson');
    const saved = q.get('session');
    const start = sessionStorage.getItem('void-start-prompt');
    if (start) {
      setDraft(start.slice(0, 2000));
      sessionStorage.removeItem('void-start-prompt');
    }
    if (lesson && SESSION_RE.test(lesson)) {
      setSession({ ...EMPTY, planId: lesson });
      setView('lesson');
      setRestored(true);
    } else if (saved && SESSION_RE.test(saved)) void open(saved).finally(() => setRestored(true));
    else setRestored(true);
  }, [open]);

  // Every change is saved to the conversation's thread, so history always shows the latest state.
  // A failed save is retried (2 s, 5 s, 15 s, 30 s); a newer change replaces it. Until the latest
  // state is stored, leaving the page asks for confirmation.
  const unsaved = useRef(false);
  useEffect(() => {
    if (!restored || !threadId || !session.entries.length) return;
    unsaved.current = true;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const { entries, brief, chosen, sources, outline, baseline, outlineMode, planId } = session;
    const body = { entries, brief, chosen, sources, outline, baseline, outlineMode, planId };
    const delays = [2000, 5000, 15000, 30000];
    const attempt = (tries: number) => {
      apiFetch(`/learning/lesson-wizard/sessions/${threadId}`, { method: 'PUT', body })
        .then(() => {
          if (!cancelled) unsaved.current = false;
        })
        .catch(() => {
          if (!cancelled && tries < delays.length)
            timer = setTimeout(() => attempt(tries + 1), delays[tries]);
        });
    };
    timer = setTimeout(() => attempt(0), 600);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [session, threadId, restored]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (unsaved.current) event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  /** The conversation's thread, created with the first message. */
  async function ensureThread(initial = live.current) {
    if (thread.current) return thread.current;
    const { entries, brief, chosen, sources, outline, baseline, outlineMode, planId } = initial;
    const created = await apiFetch<{ id: string }>('/learning/lesson-wizard/sessions', {
      method: 'POST',
      body: {
        entries,
        brief,
        chosen,
        sources,
        outline,
        baseline,
        outlineMode,
        planId,
      },
    });
    thread.current = created.id;
    setThreadId(created.id);
    return created.id;
  }

  const update = useCallback((change: (s: Session) => Session) => {
    setSession((s) => {
      const next = change(s);
      live.current = next;
      return next;
    });
  }, []);
  const push = (...entries: Entry[]) =>
    update((s) => ({ ...s, entries: [...s.entries, ...entries] }));
  const patch = (id: string, change: Partial<Entry>) =>
    update((s) => ({
      ...s,
      entries: s.entries.map((e) => (e.id === id ? ({ ...e, ...change } as Entry) : e)),
    }));
  /** Only the newest question is live; earlier cards fold into the answer the teacher gave. */
  const closeCards = () =>
    update((s) => ({
      ...s,
      entries: s.entries
        .filter((e) => e.kind !== 'error')
        .map((e) =>
          e.kind === 'details' || e.kind === 'models' || e.kind === 'outline'
            ? { ...e, open: false }
            : e,
        ),
    }));
  const fail = (error: unknown, retry: 'turn' | 'outline' | 'build') =>
    push({ id: uid(), kind: 'error', text: (error as Error).message, retry });

  function offerModels(brief: LessonBrief, terms: string) {
    push({
      id: uid(),
      kind: 'models',
      terms: terms || modelSearchTerms(brief.topic),
      open: true,
    });
  }

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy || sending.current) return;
    sending.current = true;
    lastMessage.current = message;
    const before = live.current;
    const stage = stageOf(before);
    setDraft('');
    setBusy(true);
    const first = stage === 'start';
    const brief = first && format && before.brief ? { ...before.brief, format } : before.brief;
    const reading = uid();
    push(
      { id: uid(), kind: 'user', text: message },
      {
        id: reading,
        kind: 'activity',
        label: first ? 'Reading your request' : 'Thinking',
        done: false,
      },
    );
    try {
      await ensureThread();
      // After the lesson is built, the conversation carries on with the agent on the same thread.
      if (live.current.planId) {
        update((s) => ({
          ...s,
          entries: s.entries.filter((e) => e.id !== reading),
        }));
        await revise(message);
        return;
      }
      const turn = await apiFetch<LessonTurn>('/learning/lesson-wizard/turn', {
        method: 'POST',
        body: { message, stage, ...(brief ? { brief } : {}) },
      });
      const nextBrief: LessonBrief =
        first && format && !turn.brief.format ? { ...turn.brief, format } : turn.brief;
      update((s) => ({
        ...s,
        brief: nextBrief,
        entries: s.entries.filter((e) => e.id !== reading),
      }));
      if (turn.action !== 'reply') closeCards();
      const attached =
        turn.action === 'find_models' &&
        live.current.chosen.length > 0 &&
        !live.current.entries.some((e) => e.kind === 'models');
      push({
        id: uid(),
        kind: 'agent',
        text: attached
          ? `${nextBrief.topic} for ${nextBrief.audience}, ${nextBrief.minutes} minutes, built around ${listOf(live.current.chosen.map((m) => m.title))}.`
          : turn.reply,
      });
      if (turn.action === 'ask')
        push({ id: uid(), kind: 'details', fields: [...turn.ask], open: true });
      else if (turn.action === 'find_models') {
        // Models the teacher attached are the ones to teach with; ask only if they want more.
        if (attached) await planOutline(nextBrief);
        else offerModels(nextBrief, turn.searchTerms);
      } else if (turn.action === 'draft_outline') await planOutline(nextBrief);
      else if (turn.action === 'revise_outline')
        await planOutline(nextBrief, live.current.outline ? message : undefined);
      else if (turn.action === 'build') await build();
    } catch (error) {
      update((s) => ({
        ...s,
        entries: s.entries.filter((e) => e.id !== reading),
      }));
      fail(error, 'turn');
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  async function planOutline(brief: LessonBrief, feedback?: string) {
    const s = live.current;
    if (!s.chosen.length) {
      push({
        id: uid(),
        kind: 'agent',
        text: 'Pick at least one 3D model first.',
      });
      offerModels(brief, modelSearchTerms(brief.topic));
      return;
    }
    const minutes = brief.minutes ?? 40;
    const activity = uid();
    push({
      id: activity,
      kind: 'activity',
      label: feedback
        ? 'Reworking the outline'
        : `Planning a ${minutes}-minute class for ${brief.audience}`,
      done: false,
      plan: {
        models: s.chosen.map((m) => m.title),
        minutes,
        audience: brief.audience ?? 'your class',
        ...(feedback ? { rework: true } : {}),
      },
    });
    setBusy(true);
    try {
      const result = await apiFetch<{
        outline: LessonOutline;
        mode: 'ai' | 'template';
      }>('/learning/lesson-wizard/outline', {
        method: 'POST',
        body: {
          prompt: brief.topic.slice(0, 600),
          ...(brief.flow ? { flow: { ...brief.flow, band: flowBandFor(brief.audience) } } : {}),
          ...(brief.goal ? { goal: brief.goal } : {}),
          format: brief.format ?? 'presentation',
          audience: brief.audience,
          minutes,
          language: brief.language ?? 'en',
          models: s.chosen.map((m) => ({
            reference: m.reference,
            title: m.title.slice(0, 200),
          })),
          ...(s.sources.length ? { sourceIds: s.sources.map((source) => source.id) } : {}),
          ...(feedback && s.outline ? { feedback, previous: s.outline } : {}),
        },
      });
      confirmKey.current = '';
      closeCards();
      patch(activity, {
        label: `${feedback ? 'Reworked' : 'Planned'} a ${minutes}-minute class · ${result.outline.sections.length} sections`,
        done: true,
      });
      update((x) => ({
        ...x,
        outline: result.outline,
        baseline: result.outline.sections.map((section) => ({ ...section })),
        outlineMode: result.mode,
      }));
      if (!feedback)
        push({
          id: uid(),
          kind: 'agent',
          text: 'Here’s how I’d run it. Change any section’s time, or tell me what to change.',
        });
      push({ id: uid(), kind: 'outline', open: true });
    } catch (error) {
      patch(activity, {
        label: 'Couldn’t plan the class',
        done: true,
        failed: true,
      });
      fail(error, 'outline');
    } finally {
      setBusy(false);
    }
  }

  /** The agent thread behind the conversation, for its current revision. */
  async function agentThread() {
    const id = await ensureThread();
    const { thread } = await apiFetch<{
      thread: { id: string; revision: number };
    }>(`/learning/agent/threads/${id}`);
    return thread;
  }

  /** A change to the finished lesson, made by the agent on the same thread. */
  async function revise(message: string) {
    const s = live.current;
    const thread = await agentThread();
    const r = await apiFetch<{ taskId: string }>(`/learning/agent/threads/${thread.id}/messages`, {
      method: 'POST',
      body: {
        eventKey: crypto.randomUUID(),
        revision: thread.revision,
        mode: 'act',
        message,
        planId: s.planId,
        visualPreference: 'model',
        illustrations: 'off',
        durationMinutes: s.brief?.minutes ?? 40,
        ...(s.brief?.audience ? { audience: s.brief.audience } : {}),
        sourceIds: s.sources.map((source) => source.id),
      },
    });
    push({ id: uid(), kind: 'build', taskId: r.taskId, revision: true });
  }

  async function build() {
    const s = live.current;
    if (!s.outline || !s.brief) return;
    const { brief, outline, chosen } = s;
    const minutes = brief.minutes ?? 40;
    setBusy(true);
    try {
      const thread = await agentThread();
      const library = chosen.filter((m) => m.source !== 'sketchfab');
      const primary = library[0]?.reference;
      const language = brief.language ?? 'en';
      confirmKey.current ||= crypto.randomUUID();
      const r = await apiFetch<{ taskId: string }>(
        `/learning/agent/threads/${thread.id}/messages`,
        {
          method: 'POST',
          body: {
            eventKey: confirmKey.current,
            revision: thread.revision,
            mode: 'act',
            message:
              `Create the lesson “${outline.title}” for ${brief.audience} (${minutes} minutes, ${LANGUAGE_LABEL[language]}) from the confirmed timed outline. Request: ${brief.topic}`.slice(
                0,
                4000,
              ),
            visualPreference: 'model',
            illustrations: 'off',
            durationMinutes: minutes,
            audience: brief.audience,
            sourceIds: s.sources.map((source) => source.id),
            ...(library.length
              ? {
                  additionalModels: library.map((m) => ({
                    reference: m.reference,
                  })),
                }
              : {}),
            ...(primary?.startsWith('private:') ? { privateModelId: primary.slice(8) } : {}),
            ...(primary?.startsWith('asset:') ? { assetId: primary.slice(6) } : {}),
            outline: {
              ...outline,
              format: brief.format ?? 'presentation',
              language,
              models: chosen.map((m) => ({
                reference: m.reference,
                title: m.title.slice(0, 200),
              })),
              ...(brief.goal ? { goal: goalOf(brief.goal) } : {}),
              ...(brief.curriculum ? { curriculum: brief.curriculum } : {}),
            },
          },
        },
      );
      closeCards();
      push({ id: uid(), kind: 'build', taskId: r.taskId });
    } catch (error) {
      fail(error, 'build');
    } finally {
      setBusy(false);
    }
  }

  function retry(kind: 'turn' | 'outline' | 'build') {
    update((s) => ({
      ...s,
      entries: s.entries.filter((e) => e.kind !== 'error'),
    }));
    const brief = live.current.brief;
    if (kind === 'turn') {
      // The failed message is already in the thread; send it again without repeating it.
      update((s) => {
        const at = s.entries.map((e) => e.kind).lastIndexOf('user');
        return { ...s, entries: at >= 0 ? s.entries.slice(0, at) : s.entries };
      });
      void send(lastMessage.current);
    } else if (kind === 'outline' && brief) void planOutline(brief);
    else if (kind === 'build') {
      // A retry is a new request. Reusing the idempotency key would hand back the same failed
      // task, so "Try again" looked like it did nothing. The failed card makes way for the new one.
      confirmKey.current = '';
      const { failed, asked } = buildToRetry(live.current.entries);
      if (failed)
        update((s) => ({
          ...s,
          entries: s.entries.filter((e) => e.id !== failed),
        }));
      if (asked) {
        setBusy(true);
        void revise(asked)
          .catch((error) => fail(error, 'build'))
          .finally(() => setBusy(false));
      } else void build();
    }
  }

  function submitDetails(
    values: Pick<LessonBrief, 'audience' | 'minutes' | 'language' | 'format'>,
  ) {
    const s = live.current;
    if (!s.brief) return;
    const brief: LessonBrief = { ...s.brief, ...values };
    closeCards();
    update((x) => ({ ...x, brief }));
    push({ id: uid(), kind: 'user', text: briefLine(brief) });
    if (s.outline) {
      void planOutline(
        brief,
        `Now for ${brief.audience}, ${brief.minutes} minutes, in ${LANGUAGE_LABEL[brief.language ?? 'en']}, as ${brief.format === 'document' ? 'a document' : 'slides'}.`,
      );
      return;
    }
    push({
      id: uid(),
      kind: 'agent',
      text: `${brief.topic} for ${brief.audience}, ${brief.minutes} minutes. Choose up to ${maxModelsFor(brief.minutes)} models from MSS or Sketchfab.`,
    });
    offerModels(brief, modelSearchTerms(brief.topic));
  }

  /**
   * Download each model picked from the Sketchfab tab and save it in MSS as a private library
   * model, so the lesson is built from stored copies. A model MSS already holds is attached from MSS's
   * copy without downloading it again. Returns false if any could not be saved;
   * the picker stays open so the teacher can fix it and press Next again.
   */
  async function saveSketchfabModels(): Promise<boolean> {
    // Every Sketchfab pick, including ones MSS already holds, must become a library model: lessons
    // show models only from the teacher's library, never from Sketchfab.
    const pending = live.current.chosen.filter((m) => m.source === 'sketchfab');
    if (!pending.length) return true;
    const activity = uid();
    const count = pending.length === 1 ? 'your 3D model' : `${pending.length} 3D models`;
    const into = `your ${live.current.brief?.format === 'document' ? 'document' : 'presentation'}`;
    push({ id: activity, kind: 'activity', label: `Wiring ${count} into ${into}`, done: false });
    const mark = (reference: string, status: SaveProgress['status'], error?: string) =>
      setSaving((list) =>
        list
          ? list.map((item) => (item.reference === reference ? { ...item, status, error } : item))
          : list,
      );
    setSaving(
      pending.map((m) => ({
        reference: m.reference,
        title: m.title,
        thumbnailUrl: m.thumbnailUrl ?? null,
        status: 'waiting',
      })),
    );
    // Try every model, so one that can't be used doesn't hold up the rest. Those already saved
    // keep their library copy, and pressing the button again retries only the failures.
    // All picked models are wired in at the same time, not one after another.
    const failures: string[] = [];
    let needsConnect = false;
    await Promise.all(pending.map(async (model) => {
      mark(model.reference, 'saving');
      try {
        const uidPart = model.reference.slice('sketchfab:'.length);
        // Saved exactly as the 3D Playground saves one: the browser uploads the GLB to MSS in
        // parts, then the model's credit is stored with it. The download usually started when
        // the model was ticked, so only the upload is left here.
        const stored = { id: await saveSketchfabModel(uidPart, model.title) };
        update((s) => ({
          ...s,
          chosen: s.chosen.map((c) =>
            c.reference === model.reference
              ? {
                  ...c,
                  reference: `private:${stored.id}`,
                  source: 'library',
                  inMss: true,
                  pickedAs: model.reference,
                }
              : c,
          ),
        }));
        mark(model.reference, 'done');
      } catch (error) {
        // Say why on the model's own card at once, not only after every model has finished.
        mark(model.reference, 'failed', (error as Error).message);
        if (error instanceof ApiRequestError && error.code === 'SKETCHFAB_CONNECT_REQUIRED')
          needsConnect = true;
        else failures.push(`“${model.title}”: ${(error as Error).message}`);
      }
    }));
    if (needsConnect) {
      // Every download fails the same way until the account is connected: say what to do.
      patch(activity, { label: `Couldn’t wire models into ${into}`, done: true, failed: true });
      push({
        id: uid(),
        kind: 'error',
        text: 'Connect your Sketchfab account in Settings, then press Plan the class again.',
      });
      return false;
    }
    if (failures.length) {
      const wired = pending.length - failures.length;
      patch(activity, {
        label: wired
          ? `Wired ${wired} of ${pending.length} models into ${into}`
          : `Couldn’t wire models into ${into}`,
        done: true,
        failed: true,
      });
      push({
        id: uid(),
        kind: 'error',
        text: `${failures.join(' ')} Remove ${failures.length === 1 ? 'it' : 'them'} or choose other models, then press Plan the class again.`,
      });
      return false;
    }
    patch(activity, { label: `Wired ${count} into ${into}`, done: true });
    // Let the finished tray register before the picker folds away.
    await new Promise((resolve) => setTimeout(resolve, 700));
    setSaving(null);
    return true;
  }

  async function submitModels() {
    const s = live.current;
    if (!s.brief || !s.chosen.length || busy) return;
    update((x) => ({ ...x, entries: x.entries.filter((e) => e.kind !== 'error') }));
    setSaving(null);
    setBusy(true);
    let saved = false;
    try {
      saved = await saveSketchfabModels();
    } finally {
      setBusy(false);
    }
    if (!saved) return;
    closeCards();
    push({
      id: uid(),
      kind: 'user',
      text: `Use ${listOf(live.current.chosen.map((m) => m.title))}`,
    });
    void planOutline(s.brief, s.outline ? 'Use the newly chosen 3D models.' : undefined);
  }

  function editDetails() {
    if (busy) return;
    closeCards();
    push(
      { id: uid(), kind: 'agent', text: 'Change whatever you need.' },
      {
        id: uid(),
        kind: 'details',
        fields: ['audience', 'minutes', 'language', 'format'],
        open: true,
      },
    );
  }

  function startOver() {
    confirmKey.current = '';
    setSession(EMPTY);
    live.current = EMPTY;
    thread.current = '';
    setThreadId('');
    setDraft('');
    setFormat(null);
    resetPlanDraft();
    setIntro(null);
    setPrompt('');
    setLoadError('');
    setView('chat');
    setHistory(false);
  }

  function openFromHistory(item: LessonSessionSummary) {
    setHistory(false);
    if (item.kind === 'chat') {
      router.push(`/workspace/lesson-builder?thread=${item.id}`);
      return;
    }
    void open(item.id);
  }

  const attachments = (
    <Attachments
      models={session.chosen}
      sources={session.sources}
      locked={busy || !!session.planId}
      onRemoveModel={(reference) =>
        update((s) => ({
          ...s,
          chosen: s.chosen.filter((m) => m.reference !== reference),
        }))
      }
      onRemoveSource={(id) =>
        update((s) => ({
          ...s,
          sources: s.sources.filter((source) => source.id !== id),
        }))
      }
    />
  );
  const attachButton = (
    <AttachMenu
      disabled={
        busy || !!session.planId || session.entries.some((e) => e.kind === 'build' && !e.revision)
      }
      onPick={setAttach}
    />
  );
  const overlays = (
    <>
      {history ? (
        <HistoryPanel
          current={threadId}
          onOpen={openFromHistory}
          onClose={() => setHistory(false)}
          onDeleted={(id) => id === threadId && startOver()}
        />
      ) : null}
      {attach ? (
        <AttachDialog
          tab={attach}
          onTab={setAttach}
          models={session.chosen}
          maxModels={maxModelsFor(session.brief?.minutes)}
          sources={session.sources}
          onModels={(chosen) => update((s) => ({ ...s, chosen }))}
          onSources={(sources) => update((s) => ({ ...s, sources }))}
          onClose={() => setAttach(null)}
        />
      ) : null}
    </>
  );

  const original = session.entries.find((e) => e.kind === 'user')?.text ?? '';
  const text = intro ? prompt : original || draft;
  const parsed = mergeBrief(undefined, text.trim());
  const selected =
    format ?? (text === original ? session.brief?.format : null) ?? parsed.format ?? 'presentation';
  const stage = stageOf(session);
  const chosenObjectives = (goal.objectives ?? []).map((o) => o.trim()).filter(Boolean);
  const goalReady = chosenObjectives.length > 0 && !!goal.subject?.trim();
  const building = session.entries.some((e) => e.kind === 'build');
  const step =
    intro ??
    (!session.entries.length
      ? 1
      : building
        ? 6
        : stage === 'outline'
          ? 5
          : stage === 'models'
            ? 4
            : session.brief
              ? 3
              : 1);
  useEffect(() => {
    if (!restored || view !== 'chat') return;
    const title = heading.current;
    const body = title?.closest('[data-lesson-body]');
    if (body) body.scrollTop = 0;
    if (step === 1 && window.matchMedia('(pointer: fine)').matches) {
      body?.querySelector<HTMLTextAreaElement>('#lesson-prompt')?.focus({ preventScroll: true });
      return;
    }
    title?.focus({ preventScroll: true });
  }, [step, restored, view]);

  async function begin() {
    if (busy || !validTopic || !goalReady) return;
    const same = text.trim() === original;
    const base = same && session.brief ? session.brief : parsed;
    const brief = {
      ...base,
      ...(goalReady
        ? {
            goal: { objectives: chosenObjectives.slice(0, 8), subject: goal.subject!.trim() },
            // A guided flow shapes the slides; its grade band follows the class.
            flow:
              selected === 'presentation' && kind && kind !== 'freeform'
                ? {
                    kind,
                    objective: chosenObjectives.join('; ').slice(0, 200),
                    subject: goal.subject!.trim(),
                    band: flowBandFor(base.audience),
                  }
                : undefined,
          }
        : { goal: undefined, flow: undefined }),
      format: selected,
      minutes: base.minutes ?? 40,
      language: base.language ?? 'en',
    };
    const next: Session = {
      ...EMPTY,
      brief,
      chosen: same || !original ? session.chosen : session.chosen.filter((m) => !m.suggested),
      sources: session.sources,
      entries: [
        { id: uid(), kind: 'user', text: text.trim() },
        brief.audience
          ? { id: uid(), kind: 'models', terms: modelSearchTerms(brief.topic), open: true }
          : { id: uid(), kind: 'details', fields: ['audience', 'minutes', 'language'], open: true },
      ],
    };
    setBusy(true);
    setLoadError('');
    try {
      await ensureThread(next);
      setSession(next);
      setFormat(null);
    resetPlanDraft();
      setIntro(null);
      setDraft('');
      confirmKey.current = '';
    } catch (error) {
      setLoadError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function revisit(n: number) {
    if (busy || building) return;
    if (n === 1 || n === 2) {
      setPrompt(text);
      setIntro(n);
    } else if (n === 3) editDetails();
    else if (n === 4 && session.brief) {
      closeCards();
      offerModels(session.brief, modelSearchTerms(session.brief.topic));
    }
  }

  if (!restored) return null;

  if (view === 'lesson' && session.planId)
    return (
      <div className="min-h-[var(--workspace-body-height)] bg-deeper">
        <div className="mx-auto max-w-[1400px] px-[clamp(16px,3vw,40px)] py-8">
          <LessonView
            planId={session.planId}
            hasOutline={session.entries.length > 0}
            onEditOutline={() =>
              session.entries.length
                ? setView('chat')
                : router.push(`/workspace/drafts/${session.planId}`)
            }
            onOpenEditor={() => router.push(`/workspace/drafts/${session.planId}`)}
          />
        </div>
      </div>
    );

  const details = text === original && session.brief ? session.brief : parsed;
  const validTopic = parsed.topic.trim().length >= 3;
  const summaries = [
    text || 'Describe your topic',
    FORMAT_LABEL[selected],
    [details.audience, (details.minutes ?? 40) + ' min'].filter(Boolean).join(' · '),
    session.chosen.length + ' selected',
    session.outline
      ? (details.minutes ?? 40) + ' min, ' + session.outline.sections.length + ' sections'
      : 'Adjust section times',
    'Slides or document with 3D',
  ];
  const latest = session.entries.at(-1);
  const card = [...session.entries]
    .reverse()
    .find((e) => e.kind === 'build' || ('open' in e && e.open));
  const visible = session.entries.filter(
    (e) =>
      e === card ||
      (e === latest && (e.kind === 'error' || e.kind === 'activity' || e.kind === 'agent')),
  );
  const outlineOpen = card?.kind === 'outline' && !!session.outline;
  const changePrompt = (value: string) => {
    setPrompt(value);
    setIntro(1);
    setFormat(null);
    resetPlanDraft();
  };
  return (
    <div className="lesson-dialog-grid">
      <aside className="min-w-0">
        <div className="mb-3 flex items-center justify-between px-2">
          <span className="text-[12px] font-bold uppercase tracking-wider text-ink-dim">
            Lesson steps
          </span>
          <button
            disabled={busy}
            className="flex items-center gap-1 text-[13px] font-semibold text-ink-dim hover:text-brand"
            onClick={() => setHistory(true)}
          >
            <History size={15} /> History
          </button>
        </div>
        <ol aria-label="Lesson steps" className="grid grid-cols-6 gap-1 md:grid-cols-1 md:gap-2">
          {STEPS.map((label, i) => {
            const n = i + 1;
            const current = step === n;
            return (
              <li key={label} aria-current={current ? 'step' : undefined}>
                <button
                  type="button"
                  disabled={busy || building || n >= step}
                  onClick={() => revisit(n)}
                  className={cn(
                    'flex w-full items-start justify-center gap-3 rounded-card px-1 py-2 text-left disabled:!opacity-100 enabled:hover:bg-white md:justify-start md:px-3 md:py-3',
                    current && 'bg-white',
                  )}
                >
                  <span
                    className={cn(
                      'grid h-7 w-7 shrink-0 place-items-center rounded-full border text-[13px] font-bold',
                      current
                        ? 'border-brand text-brand'
                        : n < step
                          ? 'border-brand bg-brand text-white'
                          : 'border-hairline-strong bg-[#eef1f6] text-ink-dim',
                    )}
                  >
                    {n < step ? <Check size={15} /> : n}
                  </span>
                  <span className="sr-only md:not-sr-only md:block md:min-w-0">
                    <strong className="block text-[14px] text-ink">{label}</strong>
                    <span className="block truncate text-[13px] text-ink-dim">{summaries[i]}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <p className="mt-5 hidden px-3 text-[13px] leading-relaxed text-ink-dim md:block">
          The audience step only appears when your prompt doesn’t name a class or year.
        </p>
        <div className="mt-4 flex flex-wrap gap-3 px-2 text-[13px] font-semibold text-ink-dim">
          {step > 1 && (
            <button
              disabled={busy}
              onClick={startOver}
              className="flex items-center gap-1 hover:text-brand"
            >
              <SquarePen size={14} /> Start over
            </button>
          )}
          {step === 1 && (
            <Link href="/workspace/drafts/new">Start from a blank lesson</Link>
          )}
        </div>
      </aside>
      <section className="min-w-0">
        <p className="text-[13px] font-bold text-brand">
          Step {step} of {STEPS.length} <span className="md:hidden">· {STEPS[step - 1]}</span>
        </p>
        <h1
          ref={heading}
          tabIndex={-1}
          className="mt-1 text-[26px] font-bold leading-tight tracking-tight text-ink focus:!outline-none focus:!shadow-none sm:text-[32px]"
        >
          {session.planId ? 'Your interactive lesson' : HEADINGS[step - 1]}
        </h1>
        {loadError && <ErrorNote className="mt-4" message={loadError} />}
        {step === 1 ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (validTopic) {
                setPrompt(text.trim());
                setIntro(2);
              }
            }}
          >
            <p className="mt-2 max-w-[68ch] text-[15px] text-ink-dim">
              Include the class or year to skip the audience step.
            </p>
            <label className="mb-2 mt-6 block font-bold text-ink" htmlFor="lesson-prompt">
              Lesson prompt
            </label>
            <div className="rounded-surface border border-hairline-strong focus-within:border-brand focus-within:ring-[3px] focus-within:ring-heat-12">
              <textarea
                id="lesson-prompt"
                rows={3}
                maxLength={2000}
                required
                minLength={3}
                value={text}
                onChange={(e) => changePrompt(e.target.value)}
                placeholder="e.g. Teach the human heart and how blood flows through it"
                className="block min-h-[112px] w-full resize-y rounded-surface bg-transparent p-4 text-[16px] text-ink"
              />
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-2 text-[13px] text-ink-dim">
              {EXAMPLES.map((example, index) => (
                <button
                  key={example}
                  type="button"
                  onClick={() => changePrompt(example)}
                  className="rounded-full border border-hairline bg-deeper px-3 py-2 text-left font-semibold text-ink hover:border-brand"
                >
                  {['Photosynthesis', 'Human heart', 'Gear trains'][index]}
                </button>
              ))}
            </div>
            {attachments}
            <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-hairline pt-5">
              {attachButton}
              <p aria-live="polite" className="mr-auto flex-1 text-[13px] text-ink-dim">
                {text && !validTopic
                  ? 'Enter a topic with at least three characters.'
                  : parsed.audience
                    ? parsed.audience +
                      ' · ' +
                      (parsed.minutes ?? 40) +
                      ' min · ' +
                      LANGUAGE_LABEL[parsed.language ?? 'en']
                    : 'No class or year yet. I’ll ask who it’s for.'}
              </p>
              <Button type="submit" variant="primary" disabled={!validTopic}>
                Continue
              </Button>
            </div>
          </form>
        ) : step === 2 ? (
          <TeachingPlan
            prompt={text}
            audience={parsed.audience ?? session.brief?.audience ?? undefined}
            goal={goal}
            onGoal={(next) => setGoalDraft(next)}
            kind={kind}
            onKind={setKindDraft}
            order={flowOrder}
            format={selected}
            onFormat={setFormat}
            restored={!!session.brief?.goal}
            busy={busy}
            ready={goalReady}
            onBack={() => revisit(1)}
            onContinue={() => void begin()}
          />
        ) : (
          <div className="mt-5 space-y-4">
            {step < 6 && (
              <div className="flex items-center gap-2 text-ink-dim">
                <span className="mr-auto min-w-0 break-words">
                  {details.topic} · {briefLine(details)}
                </span>
                {step < 5 && <div className="[&_ul]:!left-auto [&_ul]:right-0">{attachButton}</div>}
              </div>
            )}
            {step < 5 && attachments}
            {visible.map((entry) => (
              <div key={entry.id}>
                <EntryView
                  entry={entry}
                  session={session}
                  busy={busy}
                  onDetails={submitDetails}
                  onChosen={(chosen) => {
                    setSaving(null);
                    update((s) => ({ ...s, chosen }));
                  }}
                  onModels={submitModels}
                  saving={saving}
                  onOutline={(outline) => update((s) => ({ ...s, outline }))}
                  onBuild={() => {
                    push({ id: uid(), kind: 'user', text: 'Build the lesson' });
                    void build();
                  }}
                  onReopenOutline={() => patch(entry.id, { open: true })}
                  onRetry={retry}
                  onReady={(planId) => update((s) => ({ ...s, planId }))}
                  onStartOver={startOver}
                  onOpenLesson={() => setView('lesson')}
                  onOpenEditor={(planId) => router.push(`/workspace/drafts/${planId}`)}
                  onBack={() => revisit(step - 1)}
                />
              </div>
            ))}
            {!building && !outlineOpen && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => revisit(step === 4 && parsed.audience ? 2 : step - 1)}
              >
                <ChevronLeft size={15} />
                Back
              </Button>
            )}
            {(step === 5 || session.planId) && (
              <div className="wizard-composer-dock">
                <Composer
                  value={draft}
                  onChange={setDraft}
                  onSubmit={() => void send(draft)}
                  placeholder="Ask for a change…"
                  disabled={busy}
                />
              </div>
            )}
          </div>
        )}
      </section>
      {overlays}
    </div>
  );
}

/* ——— Before the first message —————————————————————————————————————————————————————— */

const STATUS_LABEL: Record<NonNullable<LessonSessionSummary['status']>, string> = {
  started: 'In progress',
  outline: 'Outline ready',
  building: 'Writing',
  ready: 'Lesson ready',
};

const when = (iso: string) => {
  const date = new Date(iso);
  const days = Math.floor((Date.now() - date.getTime()) / 86_400_000);
  if (days < 1 && new Date().getDate() === date.getDate())
    return date.toLocaleTimeString(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    });
  if (days < 7) return date.toLocaleDateString(undefined, { weekday: 'short' });
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};

function useSessions() {
  return useQuery({
    queryKey: ['lesson-sessions'],
    queryFn: () =>
      apiFetch<{ sessions: LessonSessionSummary[] }>('/learning/lesson-wizard/sessions'),
    staleTime: 10_000,
  });
}

const STEPS = ['Prompt', 'Format', 'Audience', '3D models', 'Timed outline', 'Interactive lesson'];
const HEADINGS = [
  'What do you want to teach today?',
  'How will you teach it?',
  'Who is this lesson for?',
  'Choose your 3D models',
  'Review your timed outline',
  'Creating your lesson',
];

function HistoryPanel({
  current,
  onOpen,
  onClose,
  onDeleted,
}: {
  current: string;
  onOpen: (item: LessonSessionSummary) => void;
  onClose: () => void;
  onDeleted: (id: string) => void;
}) {
  const sessions = useSessions();
  const [query, setQuery] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const items = (sessions.data?.sessions ?? []).filter((item) =>
    item.title.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const groups: [string, LessonSessionSummary[]][] = [
    ['Lessons', items.filter((item) => item.kind === 'lesson')],
    ['Agent chats', items.filter((item) => item.kind === 'chat')],
  ];
  async function remove(id: string) {
    setError('');
    try {
      await apiFetch(`/learning/agent/threads/${id}`, { method: 'DELETE' });
      setConfirm('');
      onDeleted(id);
      await sessions.refetch();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <div
      className="fixed inset-0 z-[60] bg-[rgb(22_27_46/0.32)]"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="history-title"
        className="absolute inset-y-0 right-0 flex w-full max-w-[400px] flex-col border-l border-hairline bg-surface shadow-float"
      >
        <header className="flex items-center gap-2 border-b border-hairline px-5 py-4">
          <h2 id="history-title" className="mr-auto text-[16px] font-bold text-ink">
            History
          </h2>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-ink-dim"
            aria-label="Close history"
            onClick={onClose}
          >
            <X size={17} />
          </Button>
        </header>
        <div className="border-b border-hairline px-5 py-3">
          <div className="relative">
            <Search
              size={15}
              aria-hidden
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-faint"
            />
            <input
              autoFocus
              aria-label="Search history"
              value={query}
              placeholder="Search conversations"
              onChange={(e) => setQuery(e.target.value)}
              className="h-9 w-full rounded-control border border-hairline-strong bg-surface pl-8 pr-3 text-[14px] text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-brand focus:outline-none focus-visible:!outline-none focus-visible:ring-[3px] focus-visible:ring-heat-12"
            />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-3">
          {sessions.isLoading ? (
            <div className="space-y-2 px-2">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : sessions.error ? (
            <ErrorNote className="mx-2" message={(sessions.error as Error).message} />
          ) : items.length === 0 ? (
            <p className="px-2 py-6 text-center text-[14px] text-ink-dim">
              {query ? 'Nothing matches that.' : 'Your lesson conversations will show up here.'}
            </p>
          ) : (
            groups.map(([label, list]) =>
              list.length ? (
                <section key={label} className="mb-4" aria-label={label}>
                  <h3 className="px-2 pb-1.5 text-[12px] font-semibold text-ink-faint">{label}</h3>
                  <ul>
                    {list.map((item) => (
                      <li key={item.id} className="group relative">
                        {confirm === item.id ? (
                          <div className="flex items-center gap-2 rounded-control bg-[#fdf3f3] px-2.5 py-2">
                            <span className="min-w-0 flex-1 truncate text-[13px] text-ink">
                              Delete “{item.title}”?
                            </span>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-ink-dim"
                              onClick={() => setConfirm('')}
                            >
                              Keep
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              className="border-[#f3c9c9] text-state-rejected"
                              onClick={() => void remove(item.id)}
                            >
                              Delete
                            </Button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => onOpen(item)}
                              aria-current={item.id === current ? 'true' : undefined}
                              className={cn(
                                'block w-full rounded-control px-2.5 py-2 pr-10 text-left transition-colors duration-150 ease-standard hover:bg-veil-4',
                                item.id === current && 'bg-heat-8 hover:bg-heat-8',
                              )}
                            >
                              <span className="block truncate text-[14px] font-semibold text-ink">
                                {item.title}
                              </span>
                              <span className="block truncate text-[12.5px] text-ink-dim">
                                {[
                                  item.kind === 'chat'
                                    ? 'Opens in the lesson agent'
                                    : item.status
                                      ? STATUS_LABEL[item.status]
                                      : '',
                                  item.detail,
                                  when(item.updatedAt),
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </span>
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete ${item.title}`}
                              onClick={() => setConfirm(item.id)}
                              className="absolute right-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-control text-ink-faint opacity-0 transition-opacity hover:bg-veil-6 hover:text-state-rejected focus-visible:opacity-100 group-hover:opacity-100"
                            >
                              <Trash2 size={14} />
                            </button>
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null,
            )
          )}
          {error ? <ErrorNote className="mx-2" message={error} /> : null}
        </div>
      </aside>
    </div>
  );
}

/* ——— Attaching your own models and reference material —————————————————————————————— */

function AttachMenu({
  disabled,
  onPick,
}: {
  disabled: boolean;
  onPick: (tab: 'models' | 'sources') => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  const options: ['models' | 'sources', string, string][] = [
    ['models', '3D models', 'Browse MSS or search Sketchfab'],
    ['sources', 'Reference material', 'Notes, a textbook chapter, slides or a link'],
  ];
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        disabled={disabled}
        aria-label="Attach"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="grid h-8 w-8 place-items-center rounded-control text-ink-dim transition-colors duration-150 ease-standard hover:bg-veil-6 hover:text-ink disabled:pointer-events-none disabled:!opacity-40"
      >
        <Plus size={18} />
      </button>
      {open ? (
        <ul
          role="menu"
          className="absolute bottom-full left-0 z-20 mb-2 w-[270px] rounded-card border border-hairline bg-surface p-1.5 shadow-float"
        >
          {options.map(([id, label, hint]) => (
            <li key={id}>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onPick(id);
                }}
                className="flex w-full items-start gap-2.5 rounded-control px-2.5 py-2 text-left hover:bg-veil-4"
              >
                <span className="mt-0.5 text-ink-dim">
                  {id === 'models' ? <Box size={15} /> : <Paperclip size={15} />}
                </span>
                <span>
                  <span className="block text-[14px] font-semibold text-ink">{label}</span>
                  <span className="block text-[12.5px] text-ink-dim">{hint}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** What's attached, as chips at the top of the composer. */
function Attachments({
  models,
  sources,
  locked,
  onRemoveModel,
  onRemoveSource,
}: {
  models: WizardModel[];
  sources: SourceRef[];
  locked: boolean;
  onRemoveModel: (reference: string) => void;
  onRemoveSource: (id: string) => void;
}) {
  if (!models.length && !sources.length) return null;
  const chip = (key: string, icon: ReactNode, label: string, remove: () => void) => (
    <li
      key={key}
      className="inline-flex max-w-[240px] items-center gap-1.5 rounded-control border border-hairline bg-[#fbfbfc] py-1 pl-2 pr-1 text-[12.5px] text-ink"
    >
      <span className="shrink-0 text-ink-dim">{icon}</span>
      <span className="truncate">{label}</span>
      {locked ? null : (
        <button
          type="button"
          aria-label={`Remove ${label}`}
          onClick={remove}
          className="grid h-5 w-5 shrink-0 place-items-center rounded-[4px] text-ink-faint hover:bg-veil-6 hover:text-ink"
        >
          <X size={12} />
        </button>
      )}
    </li>
  );
  return (
    <ul className="flex flex-wrap gap-1.5 px-3 pt-3" aria-label="Attached">
      {models.map((m) =>
        chip(m.reference, <Box size={13} />, m.title, () => onRemoveModel(m.reference)),
      )}
      {sources.map((source) =>
        chip(source.id, <Paperclip size={13} />, source.title, () => onRemoveSource(source.id)),
      )}
    </ul>
  );
}

interface SourceRow {
  id: string;
  title: string;
  mime: string;
  status: string;
  error?: string | null;
  createdAt: string;
}

function AttachDialog({
  tab,
  onTab,
  models,
  maxModels,
  sources,
  onModels,
  onSources,
  onClose,
}: {
  tab: 'models' | 'sources';
  onTab: (tab: 'models' | 'sources') => void;
  models: WizardModel[];
  maxModels: number;
  sources: SourceRef[];
  onModels: (models: WizardModel[]) => void;
  onSources: (sources: SourceRef[]) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-[60] grid place-items-center bg-[rgb(22_27_46/0.45)] p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="attach-title"
        className="flex max-h-[min(640px,88dvh)] w-full max-w-[640px] flex-col overflow-hidden rounded-surface border border-hairline bg-surface shadow-float"
      >
        <header className="flex items-center gap-2 px-5 pt-4">
          <h2 id="attach-title" className="mr-auto text-[17px] font-bold text-ink">
            Attach
          </h2>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-ink-dim"
            aria-label="Close"
            onClick={onClose}
          >
            <X size={17} />
          </Button>
        </header>
        <div
          role="tablist"
          aria-label="What to attach"
          className="flex gap-5 border-b border-hairline px-5"
        >
          {(
            [
              ['models', '3D models'],
              ['sources', 'Reference material'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => onTab(id)}
              className={cn(
                '-mb-px border-b-2 py-3 text-[14px] font-semibold transition-colors duration-150 ease-standard',
                tab === id
                  ? 'border-brand text-ink'
                  : 'border-transparent text-ink-dim hover:text-ink',
              )}
            >
              {label}
              {id === 'models' && models.length ? ` · ${models.length}` : ''}
              {id === 'sources' && sources.length ? ` · ${sources.length}` : ''}
            </button>
          ))}
        </div>
        {tab === 'models' ? (
          <LibraryModels chosen={models} max={maxModels} onChange={onModels} />
        ) : (
          <ReferencePicker chosen={sources} onChange={onSources} />
        )}
        <footer className="flex items-center gap-3 border-t border-hairline bg-[#fbfbfc] px-5 py-3">
          <p className="mr-auto text-[13px] text-ink-dim">
            {tab === 'models'
              ? `${models.length} of ${maxModels} models. Each gets its own explore section.`
              : 'The outline and the lesson follow what you attach.'}
          </p>
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </footer>
      </div>
    </div>
  );
}

function LibraryModels({
  chosen,
  max,
  onChange,
}: {
  chosen: WizardModel[];
  max: number;
  onChange: (models: WizardModel[]) => void;
}) {
  const [query, setQuery] = useState('');
  const [term, setTerm] = useState('');
  useEffect(() => {
    const id = setTimeout(() => setTerm(query.trim()), 300);
    return () => clearTimeout(id);
  }, [query]);
  const [tab, setTab] = useState<Catalog>('MSS');
  const results = useCatalog(tab, term);
  const isChosen = (m: WizardModel) => chosen.some((c) => c.reference === m.reference);
  const toggle = (m: WizardModel) =>
    onChange(
      isChosen(m)
        ? chosen.filter((c) => c.reference !== m.reference)
        : chosen.length >= max
          ? chosen
          : [...chosen, m],
    );
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-3 px-5 py-3">
        <CatalogTabs value={tab} change={setTab} />
        <div className="relative min-w-40 flex-1">
          <Search
            size={15}
            aria-hidden
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-faint"
          />
          <input
            autoFocus
            aria-label="Search 3D models"
            value={query}
            placeholder="Search 3D models"
            onChange={(e) => setQuery(e.target.value)}
            className="h-9 w-full rounded-control border border-hairline-strong bg-surface pl-8 pr-3 text-[14px] text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-brand focus:outline-none focus-visible:!outline-none focus-visible:ring-[3px] focus-visible:ring-heat-12"
          />
        </div>
      </div>
      <ul
        className="grid min-h-0 flex-1 grid-cols-2 gap-3 overflow-y-auto px-5 pb-5 sm:grid-cols-3"
        aria-busy={results.isLoading}
      >
        {results.isLoading
          ? [0, 1, 2].map((i) => (
              <li key={i}>
                <Skeleton className="aspect-[4/3] w-full rounded-control" />
              </li>
            ))
          : (results.data ?? []).map((m) => {
              const selected = isChosen(m);
              return (
                <li key={m.reference}>
                  <button
                    type="button"
                    aria-pressed={selected}
                    disabled={!selected && chosen.length >= max}
                    onClick={() => toggle(m)}
                    className={cn(
                      'block w-full overflow-hidden rounded-control border bg-surface text-left transition-[border-color,box-shadow] duration-150 ease-standard disabled:cursor-not-allowed disabled:!opacity-50',
                      selected
                        ? 'border-brand ring-1 ring-brand'
                        : 'border-hairline hover:border-hairline-strong',
                    )}
                  >
                    <span className="relative block aspect-[4/3] bg-surface-raised">
                      {m.thumbnailUrl ? (
                        <img
                          src={m.thumbnailUrl}
                          alt=""
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="grid h-full place-items-center text-ink-faint">
                          <Box size={22} aria-hidden />
                        </span>
                      )}
                      <span
                        aria-hidden
                        className={cn(
                          'absolute right-2 top-2 grid h-5 w-5 place-items-center rounded-[5px] border-[1.5px]',
                          selected
                            ? 'border-brand bg-brand text-white'
                            : 'border-white bg-white/80',
                        )}
                      >
                        {selected ? <Check size={12} strokeWidth={3} /> : null}
                      </span>
                    </span>
                    <span className="block px-3 py-2">
                      <span className="line-clamp-1 text-[13px] font-semibold text-ink">
                        {m.title}
                      </span>
                      <span className="block truncate text-[12px] text-ink-dim">
                        {tab} · {tab === 'MSS' ? `${m.hotspots} hotspot${m.hotspots === 1 ? '' : 's'}` : m.author}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
      </ul>
      {results.isError || results.data?.length === 0 ? (
        <CatalogNotice tab={tab} term={term} failed={results.isError} />
      ) : null}
    </div>
  );
}

function ReferencePicker({
  chosen,
  onChange,
}: {
  chosen: SourceRef[];
  onChange: (sources: SourceRef[]) => void;
}) {
  const list = useQuery({
    queryKey: ['learning-sources'],
    queryFn: () => apiFetch<{ sources: SourceRow[] }>('/learning/sources'),
    refetchInterval: (q) =>
      q.state.data?.sources.some((source) => source.status === 'extracting') ? 3000 : false,
  });
  const [link, setLink] = useState('');
  const [working, setWorking] = useState('');
  const [error, setError] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const isChosen = (id: string) => chosen.some((c) => c.id === id);
  // A link is named by its address until its page is read; keep the chips in step with the
  // titles the sources end up with.
  useEffect(() => {
    const rows = list.data?.sources;
    if (!rows) return;
    let changed = false;
    const next = chosen.map((c) => {
      const row = rows.find((r) => r.id === c.id);
      if (!row || row.title === c.title) return c;
      changed = true;
      return { ...c, title: row.title.slice(0, 300) };
    });
    if (changed) onChange(next);
  }, [list.data, chosen, onChange]);
  const add = (source: SourceRef) =>
    onChange(isChosen(source.id) || chosen.length >= 20 ? chosen : [...chosen, source]);
  const toggle = (source: SourceRow) =>
    isChosen(source.id)
      ? onChange(chosen.filter((c) => c.id !== source.id))
      : add({ id: source.id, title: source.title.slice(0, 300) });

  async function upload(files: File[]) {
    setError('');
    for (const f of files) {
      setWorking(`Uploading ${f.name}…`);
      try {
        if (f.size > 10 * 1024 * 1024) throw new Error('Files can be up to 10 MB.');
        const r = await apiUploadLearningFile<{
          source: { id: string; title?: string };
        }>({
          intentPath: '/learning/sources/upload-intent',
          completePath: '/learning/sources/complete-upload',
          multipartPath: '/learning/sources/upload',
          file: f,
          fileName: f.name,
          mime: f.type || 'application/octet-stream',
        });
        add({
          id: r.source.id,
          title: (r.source.title ?? f.name).slice(0, 300),
        });
      } catch (e) {
        setError(`${f.name}: ${(e as Error).message}`);
      }
    }
    setWorking('');
    await list.refetch();
  }

  async function addLink() {
    setError('');
    setWorking('Reading the page…');
    try {
      const r = await apiFetch<{
        results: { url: string; sourceId?: string; error?: string }[];
      }>('/learning/sources/links', {
        method: 'POST',
        body: { urls: [link.trim()] },
      });
      const first = r.results[0];
      if (!first?.sourceId) throw new Error(first?.error ?? 'That link couldn’t be added.');
      add({
        id: first.sourceId,
        title: (() => {
          const url = new URL(link.trim());
          return (url.hostname + url.pathname).replace(/\/$/, '').slice(0, 300);
        })(),
      });
      setLink('');
      await list.refetch();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking('');
    }
  }

  const rows = list.data?.sources ?? [];
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 px-5 py-3">
        <input
          ref={file}
          type="file"
          multiple
          hidden
          accept=".pdf,.docx,.pptx,.txt,.md,image/*,application/pdf"
          onChange={(e) => {
            const files = [...(e.currentTarget.files ?? [])];
            e.currentTarget.value = '';
            if (files.length) void upload(files);
          }}
        />
        <Button
          variant="outline"
          size="sm"
          className="text-ink"
          disabled={!!working}
          onClick={() => file.current?.click()}
        >
          <Upload size={14} aria-hidden />
          Upload a file
        </Button>
        <form
          className="flex min-w-[240px] flex-1 items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (/^https?:\/\/\S+\.\S+/.test(link.trim())) void addLink();
          }}
        >
          <div className="relative flex-1">
            <Link2
              size={14}
              aria-hidden
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-faint"
            />
            <input
              aria-label="Add a link"
              value={link}
              placeholder="Paste a link to an article or page"
              onChange={(e) => setLink(e.target.value)}
              className="h-8 w-full rounded-control border border-hairline-strong bg-surface pl-8 pr-3 text-[13px] text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-brand focus:outline-none focus-visible:!outline-none focus-visible:ring-[3px] focus-visible:ring-heat-12"
            />
          </div>
          <Button
            type="submit"
            variant="outline"
            size="sm"
            className="text-ink"
            disabled={!!working || !/^https?:\/\/\S+\.\S+/.test(link.trim())}
          >
            Add
          </Button>
        </form>
      </div>
      {working ? (
        <p className="flex items-center gap-2 px-5 pb-2 text-[13px] text-ink-dim">
          <OrbitMark size={18} intro={false} />
          {working}
        </p>
      ) : null}
      {error ? <ErrorNote className="mx-5 mb-2" message={error} /> : null}
      <ul className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {list.isLoading
          ? [0, 1, 2].map((i) => (
              <li key={i} className="px-2 py-1.5">
                <Skeleton className="h-10 w-full" />
              </li>
            ))
          : rows.map((source) => {
              const selected = isChosen(source.id);
              const failed = source.status === 'failed';
              return (
                <li key={source.id}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={selected}
                    disabled={failed}
                    onClick={() => toggle(source)}
                    className="flex w-full items-center gap-3 rounded-control px-2.5 py-2 text-left transition-colors duration-150 ease-standard hover:bg-veil-4 disabled:cursor-not-allowed disabled:!opacity-50"
                  >
                    <span
                      aria-hidden
                      className={cn(
                        'grid h-[18px] w-[18px] shrink-0 place-items-center rounded-[5px] border-[1.5px]',
                        selected
                          ? 'border-brand bg-brand text-white'
                          : 'border-hairline-strong bg-surface',
                      )}
                    >
                      {selected ? <Check size={12} strokeWidth={3} /> : null}
                    </span>
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-control bg-surface-raised text-ink-dim">
                      {source.mime === 'text/html' ? <Link2 size={14} /> : <FileText size={14} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-semibold text-ink">
                        {source.title}
                      </span>
                      <span className="block truncate text-[12.5px] text-ink-dim">
                        {failed
                          ? source.error || 'Couldn’t be read'
                          : source.status === 'extracting'
                            ? 'Preparing…'
                            : `Added ${when(source.createdAt)}`}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
        {list.data && rows.length === 0 ? (
          <li className="px-2 py-6 text-center text-[14px] text-ink-dim">
            Upload notes, a chapter or slides, or paste a link. The outline and the lesson will
            follow them.
          </li>
        ) : null}
      </ul>
    </div>
  );
}

/* ——— One entry in the thread ——————————————————————————————————————————————————————— */

function EntryView({
  entry,
  session,
  busy,
  onDetails,
  onChosen,
  onModels,
  onOutline,
  onBuild,
  onReopenOutline,
  onRetry,
  onReady,
  onOpenLesson,
  onOpenEditor,
  onStartOver,
  onBack,
  saving,
}: {
  onStartOver: () => void;
  onBack: () => void;
  saving: SaveProgress[] | null;
  entry: Entry;
  session: Session;
  busy: boolean;
  onDetails: (values: Pick<LessonBrief, 'audience' | 'minutes' | 'language' | 'format'>) => void;
  onChosen: (models: WizardModel[]) => void;
  onModels: () => void;
  onOutline: (outline: LessonOutline) => void;
  onBuild: () => void;
  onReopenOutline: () => void;
  onRetry: (kind: 'turn' | 'outline' | 'build') => void;
  onReady: (planId: string) => void;
  onOpenLesson: () => void;
  onOpenEditor: (planId: string) => void;
}) {
  const latest =
    entry.kind === 'outline' &&
    entry.id === [...session.entries].reverse().find((e) => e.kind === 'outline')?.id;
  switch (entry.kind) {
    case 'user':
      return (
        <div className="flex justify-end">
          <p className="max-w-[85%] whitespace-pre-wrap rounded-[14px] rounded-br-[4px] bg-[#e8e8ee] px-4 py-2.5 text-[15px] leading-relaxed text-ink">
            {entry.text}
          </p>
        </div>
      );
    case 'agent':
      return <p className="text-[15px] leading-relaxed text-ink">{entry.text}</p>;
    case 'activity':
      if (entry.plan && !entry.done && !entry.failed) return <PlanningCard {...entry.plan} />;
      return (
        <p className="flex items-center gap-2 text-[13.5px] text-ink-dim">
          {entry.failed ? (
            <CircleAlert size={15} className="text-state-rejected" aria-hidden />
          ) : entry.done ? (
            <Check size={15} strokeWidth={2.5} className="text-state-approved" aria-hidden />
          ) : (
            <OrbitMark size={17} intro={false} />
          )}
          <span className={entry.done ? '' : 'lc-shimmer'}>{entry.label}</span>
        </p>
      );
    case 'error':
      return (
        <div className="flex flex-wrap items-center gap-3 rounded-card border border-[#f3c9c9] bg-[#fdf3f3] px-4 py-3 text-[14px] text-ink">
          <CircleAlert size={16} className="shrink-0 text-state-rejected" aria-hidden />
          <span className="min-w-0 flex-1">{entry.text}</span>
          {entry.retry ? (
            <Button
              variant="outline"
              size="sm"
              className="text-ink"
              disabled={busy}
              onClick={() => onRetry(entry.retry!)}
            >
              Try again
            </Button>
          ) : null}
        </div>
      );
    case 'details':
      return entry.open && session.brief ? (
        <DetailsCard fields={entry.fields} brief={session.brief} onSubmit={onDetails} />
      ) : null;
    case 'models':
      return entry.open && session.brief ? (
        <ModelPicker
          prompt={session.entries.find((e) => e.kind === 'user')?.text ?? session.brief.topic}
          audience={session.brief.audience ?? undefined}
          terms={entry.terms}
          topic={session.brief.topic}
          chosen={session.chosen}
          max={maxModelsFor(session.brief.minutes)}
          minutes={session.brief.minutes ?? null}
          onChange={onChosen}
          busy={busy}
          saving={saving}
          format={session.brief.format === 'document' ? 'document' : 'presentation'}
          onSubmit={onModels}
        />
      ) : null;
    case 'outline':
      return session.outline && session.brief ? (
        entry.open ? (
          <OutlineCard
            outline={session.outline}
            baseline={session.baseline}
            minutes={session.brief.minutes ?? 40}
            mode={session.outlineMode}
            models={session.chosen}
            busy={busy}
            onChange={onOutline}
            onConfirm={onBuild}
            onBack={onBack}
          />
        ) : latest ? (
          <button
            type="button"
            onClick={onReopenOutline}
            disabled={busy || session.entries.some((e) => e.kind === 'build')}
            className="flex items-center gap-2 rounded-control border border-hairline bg-surface px-3 py-2 text-[13px] text-ink-dim hover:text-ink disabled:pointer-events-none"
          >
            <span className="font-semibold text-ink">Timed outline</span>
            {session.outline.sections.length} sections · {session.brief.minutes} min
          </button>
        ) : (
          <p className="text-[13px] text-ink-faint">Earlier outline, replaced below</p>
        )
      ) : null;
    case 'build':
      return (
        <BuildCard
          taskId={entry.taskId}
          revision={!!entry.revision}
          latest={entry.id === [...session.entries].reverse().find((e) => e.kind === 'build')?.id}
          onStartOver={onStartOver}
          title={session.outline?.title ?? 'Your lesson'}
          meta={session.brief ? briefLine(session.brief) : ''}
          sections={session.outline?.sections ?? []}
          models={session.chosen.map((m) => m.title)}
          onRetry={() => onRetry('build')}
          onReady={onReady}
          onOpen={onOpenLesson}
          onOpenEditor={onOpenEditor}
        />
      );
  }
}

/* ——— Asking only what's missing ———————————————————————————————————————————————————— */

function DetailsCard({
  fields,
  brief,
  onSubmit,
}: {
  fields: BriefField[];
  brief: LessonBrief;
  onSubmit: (values: Pick<LessonBrief, 'audience' | 'minutes' | 'language' | 'format'>) => void;
}) {
  const [audience, setAudience] = useState(brief.audience ?? '');
  const [other, setOther] = useState(
    brief.audience && !CLASS_CHOICES.includes(brief.audience as never),
  );
  const [minutes, setMinutes] = useState(brief.minutes ?? 40);
  const [language, setLanguage] = useState<LessonLanguage>(brief.language ?? 'en');
  const [format, setFormat] = useState<Format>(brief.format ?? 'presentation');
  const ask = new Set(fields);
  const ready = audience.trim().length >= 2;
  return (
    <TurnCard>
      <div className="space-y-5 px-5 py-5">
        {ask.has('audience') ? (
          <div>
            <FieldLabel>Class or year</FieldLabel>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Class or year">
              {CLASS_CHOICES.map((choice) => (
                <Choice
                  key={choice}
                  selected={!other && audience === choice}
                  onClick={() => {
                    setOther(false);
                    setAudience(choice);
                  }}
                >
                  {choice}
                </Choice>
              ))}
              <Choice
                selected={!!other}
                onClick={() => {
                  setOther(true);
                  if (CLASS_CHOICES.includes(audience as never)) setAudience('');
                }}
              >
                Other
              </Choice>
            </div>
            {other ? (
              <input
                autoFocus
                aria-label="Who the lesson is for"
                maxLength={120}
                placeholder="e.g. Class 5, B.Sc. 1st year, nursing students"
                value={audience}
                onChange={(e) => setAudience(e.target.value)}
                className="mt-2.5 h-9 w-full max-w-[380px] rounded-control border border-hairline-strong bg-surface px-3 text-[14px] text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-brand focus:outline-none focus-visible:!outline-none focus-visible:ring-[3px] focus-visible:ring-heat-12"
              />
            ) : null}
          </div>
        ) : null}
        <div className="flex flex-wrap gap-x-10 gap-y-5">
          {ask.has('minutes') ? (
            <div>
              <FieldLabel>Class length</FieldLabel>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Class length">
                {[...new Set([...LENGTH_CHOICES, minutes])]
                  .sort((a, b) => a - b)
                  .map((value) => (
                    <Choice
                      key={value}
                      selected={minutes === value}
                      onClick={() => setMinutes(value)}
                    >
                      {value} min
                    </Choice>
                  ))}
              </div>
            </div>
          ) : null}
          {ask.has('language') ? (
            <div>
              <FieldLabel>Teaching language</FieldLabel>
              <div
                className="flex flex-wrap gap-2"
                role="radiogroup"
                aria-label="Teaching language"
              >
                {LESSON_LANGUAGES.map((lang) => (
                  <Choice
                    key={lang.code}
                    selected={language === lang.code}
                    onClick={() => setLanguage(lang.code)}
                  >
                    {lang.code === 'en' ? lang.label : `${lang.native} · ${lang.label}`}
                  </Choice>
                ))}
              </div>
            </div>
          ) : null}
          {ask.has('format') ? (
            <div>
              <FieldLabel>Format</FieldLabel>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Format">
                {(['presentation', 'document'] as const).map((id) => (
                  <Choice key={id} selected={format === id} onClick={() => setFormat(id)}>
                    {FORMAT_LABEL[id]}
                  </Choice>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>
      <CardFooter>
        <p className="mr-auto text-[13px] text-ink-dim">
          {ask.has('audience')
            ? 'I’ll match the depth, words and examples to them.'
            : 'You can change these later.'}
        </p>
        <Button
          variant="primary"
          disabled={!ready}
          onClick={() =>
            onSubmit({
              audience: audience.trim(),
              minutes,
              language: ask.has('language') ? language : (brief.language ?? 'en'),
              format: ask.has('format') ? format : (brief.format ?? 'presentation'),
            })
          }
        >
          Continue
        </Button>
      </CardFooter>
    </TurnCard>
  );
}

/* ——— 3D models ————————————————————————————————————————————————————————————————————— */

type ModelNeed = { name: string; search: string; why: string };

/** The planned models as numbered steps, with what to do next in plain words. */
function PlannedSteps({
  loading,
  needs,
  active,
  pickFor,
  skipped,
  max,
  picked,
  onSelect,
  onSkip,
  onNext,
}: {
  loading: boolean;
  needs: ModelNeed[];
  active: number;
  pickFor: (n: ModelNeed) => WizardModel | undefined;
  skipped: string[];
  max: number;
  picked: number;
  onSelect: (i: number) => void;
  onSkip: () => void;
  onNext: () => void;
}) {
  if (loading)
    return (
      <div className="flex items-center gap-3 px-5 pt-4 text-sm text-ink-dim" role="status">
        <OrbitMark size={22} />
        Reading your request to work out which 3D models this lesson needs…
      </div>
    );
  const i = Math.min(active, needs.length - 1);
  const need = needs[i]!;
  const pick = pickFor(need);
  const done = needs.every((n) => pickFor(n) || skipped.includes(n.name));
  return (
    <div className="px-5 pt-4">
      <p className="text-[13px] leading-relaxed text-ink-dim">
        {done ? (
          <>All set. Press <strong className="text-ink">Plan the class</strong>, or open any step to change its model.</>
        ) : (
          <>
            This lesson needs <strong className="text-ink">{needs.length} model{needs.length === 1 ? '' : 's'}</strong>. Go through them one at a
            time: check the best match we picked, tap another to swap it, or search for a different one. Then move to the next.
          </>
        )}
      </p>
      <AiNote>Leo picked these models from your prompt and can get them wrong. Check each one.</AiNote>
      <ol className="mt-3 flex flex-wrap gap-2" aria-label="Models for this lesson">
        {needs.map((n, k) => {
          const got = pickFor(n);
          const skip = skipped.includes(n.name);
          return (
            <li key={n.name}>
              <button
                type="button"
                aria-current={k === i ? 'step' : undefined}
                onClick={() => onSelect(k)}
                className={cn(
                  'inline-flex items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-[13px] font-semibold transition-colors',
                  k === i ? 'border-brand bg-brand/5 text-brand' : 'border-hairline text-ink hover:border-hairline-strong',
                )}
              >
                <span
                  className={cn(
                    'grid h-6 w-6 place-items-center rounded-full text-[12px]',
                    got ? 'bg-brand text-white' : skip ? 'bg-surface-raised text-ink-faint' : k === i ? 'bg-brand/15 text-brand' : 'bg-surface-raised text-ink-dim',
                  )}
                >
                  {got ? <Check size={13} strokeWidth={3} /> : k + 1}
                </span>
                <span className={cn(skip && 'text-ink-faint line-through')}>{n.name}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-control bg-surface-raised px-4 py-3">
        <div className="mr-auto min-w-0">
          <p className="text-[12px] font-semibold uppercase tracking-wide text-brand">
            Step {i + 1} of {needs.length}
          </p>
          <p className="text-[15px] font-semibold text-ink">
            {pick ? `${need.name}: ${pick.title}` : `Choose a model for: ${need.name}`}
          </p>
          {need.why && <p className="text-[12.5px] text-ink-dim">{need.why}</p>}
        </div>
        <button type="button" className="text-[13px] font-semibold text-ink-dim hover:text-ink" onClick={onSkip}>
          Skip this one
        </button>
        {i < needs.length - 1 && (
          <Button variant="outline" onClick={onNext} disabled={!pick && picked >= max}>
            Next model
            <ChevronRight size={15} className="ml-1" aria-hidden />
          </Button>
        )}
      </div>
    </div>
  );
}

/** Leo's plan of the models this lesson needs, from the teacher's whole request. */
function useModelPlan(prompt: string, audience: string | undefined, max: number) {
  return useQuery({
    queryKey: ['wizard-model-plan', prompt, audience ?? '', max],
    staleTime: Infinity,
    retry: 0,
    queryFn: () =>
      apiFetch<{ models: ModelNeed[]; source: 'ai' | 'rules' }>('/learning/lesson-wizard/model-plan', {
        method: 'POST',
        body: { prompt: prompt.slice(0, 4000), ...(audience ? { audience: audience.slice(0, 200) } : {}), max: Math.min(10, Math.max(1, max)) },
      }),
  });
}

function ModelPicker({
  prompt,
  audience,
  terms,
  topic,
  chosen,
  max,
  minutes,
  onChange,
  busy,
  saving,
  format,
  onSubmit,
}: {
  prompt: string;
  audience?: string;
  format: string;
  terms: string;
  topic: string;
  chosen: WizardModel[];
  max: number;
  minutes: number | null;
  onChange: (models: WizardModel[]) => void;
  busy: boolean;
  saving: SaveProgress[] | null;
  onSubmit: () => void;
}) {
  const [query, setQuery] = useState('');
  const [term, setTerm] = useState(terms);
  const seeded = useRef(false);
  const [browseAll, setBrowseAll] = useState(false);
  useEffect(() => {
    if (!query.trim()) return setTerm(terms);
    const id = setTimeout(() => setTerm(query.trim()), 350);
    return () => clearTimeout(id);
  }, [query, terms]);

  const plan = useModelPlan(prompt, audience, max);
  // If the plan request fails, the models named in the prompt still make a plan.
  const namedNeeds = useMemo<ModelNeed[]>(
    () =>
      modelSubjectsFromPrompt(prompt)
        .slice(0, max)
        .map((name) => ({ name, search: name.toLowerCase(), why: 'Named in your request' })),
    [prompt, max],
  );
  const needs = plan.data?.models?.length ? plan.data.models : plan.isLoading ? [] : namedNeeds;
  const [view, setView] = useState<'lesson' | Catalog>('lesson');
  // Without a plan (Leo unavailable and nothing named), fall back to the catalog search.
  const planless = !plan.isLoading && !needs.length;
  const lessonView = view === 'lesson' && !planless;
  const tab: Catalog = view === 'lesson' ? 'MSS' : view;
  const setTab = (next: Catalog) => setView(next);
  const browsing = !lessonView && tab === 'MSS' && browseAll && !query.trim();
  const suggesting = !lessonView && tab === 'MSS' && !browsing && !query.trim();
  const results = useCatalog(tab, browsing ? '' : term, suggesting);

  // Step by step: one planned model at a time, library matches first, then Sketchfab.
  const [active, setActive] = useState(0);
  const [skipped, setSkipped] = useState<string[]>([]);
  const autoPicked = useRef(new Set<string>());
  const need = lessonView ? needs[Math.min(active, needs.length - 1)] : undefined;
  const needTerm = need ? (query.trim() ? term : need.search) : '';
  const needLibrary = useCatalog('MSS', needTerm, !query.trim());
  const needSketchfab = useCatalog('Sketchfab', needTerm);
  const pickFor = (n: ModelNeed) => chosen.find((c) => c.pickedFor === n.name);
  const needResults = (() => {
    const library = (needLibrary.data ?? []).slice(0, 4);
    const seenRef = new Set(library.map((m) => m.reference));
    return [...library, ...(needSketchfab.data ?? []).filter((m) => !seenRef.has(m.reference))].slice(0, 12);
  })();
  const needLoading = !!need && (needLibrary.isLoading || needSketchfab.isLoading);

  // Pre-select the best match for the step on screen, once, unless the teacher chose or skipped.
  useEffect(() => {
    if (!need || needLoading || query.trim()) return;
    if (pickFor(need) || skipped.includes(need.name) || autoPicked.current.has(need.name)) return;
    autoPicked.current.add(need.name);
    const top = needResults[0];
    if (!top || chosen.length >= max || chosen.some((c) => c.reference === top.reference)) return;
    onChange([...chosen, { ...top, suggested: true, pickedFor: need.name }]);
  }, [need?.name, needLoading, needResults[0]?.reference]);

  const nextOpen = (from: number) => {
    for (let i = from + 1; i < needs.length; i++) if (!pickFor(needs[i]!) && !skipped.includes(needs[i]!.name)) return i;
    return -1;
  };
  const pickForNeed = (m: WizardModel) => {
    if (!need) return;
    const current = pickFor(need);
    if (current && (current.reference === m.reference || current.pickedAs === m.reference)) {
      onChange(chosen.filter((c) => c !== current));
      return;
    }
    const rest = chosen.filter((c) => c !== current && c.reference !== m.reference);
    if (rest.length >= max) return;
    onChange([...rest, { ...m, suggested: false, pickedFor: need.name }]);
    setSkipped((s) => s.filter((x) => x !== need.name));
    const next = nextOpen(active);
    if (next >= 0) setTimeout(() => { setActive(next); setQuery(''); }, 380);
  };

  useEffect(() => {
    if (seeded.current || !results.data || !suggesting || term !== terms) return;
    seeded.current = true;
    // Recheck old automatic picks on resume. Never replace a teacher's explicit choices.
    const suggestions = results.data.filter(m => m.suggested).slice(0, max);
    const kept = chosen.filter(c => !c.suggested || suggestions.some(m =>
      m.reference === c.reference || m.reference === c.pickedAs));
    if (kept.length !== chosen.length || (!chosen.length && suggestions.length)) {
      onChange(kept.length ? kept : suggestions);
    }
  }, [results.data, onChange, suggesting, term, terms, chosen, max]);

  // A Sketchfab pick saved to MSS gets a library reference; it still shows as picked here.
  const matches = (c: WizardModel, m: WizardModel) =>
    c.reference === m.reference || c.pickedAs === m.reference;
  const isChosen = (m: WizardModel) => chosen.some((c) => matches(c, m));
  const toggle = (m: WizardModel) => {
    onChange(
      isChosen(m)
        ? chosen.filter((c) => !matches(c, m))
        : chosen.length >= max
          ? chosen
          : [...chosen, { ...m, suggested: false }],
    );
  };
  const visible = results.data ?? [];
  const saveState = (m: WizardModel) => saving?.find((s) => s.reference === m.reference)?.status;
  const savingNow = saving?.some((s) => s.status === 'saving' || s.status === 'waiting') ?? false;
  const savedCount = saving?.filter((s) => s.status === 'done').length ?? 0;

  return (
    <TurnCard>
      <div className="flex flex-wrap items-center gap-3 border-b border-hairline px-5 py-3">
        <div className="mr-auto">
          <div role="group" aria-label="Where to find models" className="inline-flex rounded-control bg-surface-raised p-1">
            {(planless ? (['MSS', 'Sketchfab'] as const) : (['lesson', 'MSS', 'Sketchfab'] as const)).map((v) => {
              const on = view === v || (planless && view === 'lesson' && v === 'MSS');
              return (
                <button
                  key={v}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    if (v !== view) seeded.current = true;
                    setView(v);
                  }}
                  className={cn(
                    'rounded-md px-4 py-2 text-sm font-semibold transition-colors',
                    on ? 'bg-surface text-brand shadow-sm' : 'text-ink-dim hover:text-ink',
                  )}
                >
                  {v === 'lesson' ? 'For this lesson' : v}
                </button>
              );
            })}
          </div>
        </div>
        <div className="relative w-full sm:w-[260px]">
          <Search
            size={15}
            aria-hidden
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-faint"
          />
          <label htmlFor="model-search" className="sr-only">
            {lessonView && need ? `Search for a different ${need.name}` : `Search ${tab} models`}
          </label>
          <input
            id="model-search"
            value={query}
            placeholder={
              lessonView && need
                ? `Search for another ${lower(need.name)}`
                : `Search, e.g. ${terms || lower(topic).split(' ').slice(0, 2).join(' ')}`
            }
            onChange={(e) => setQuery(e.target.value)}
            className="h-8 w-full rounded-control border border-hairline-strong bg-surface pl-8 pr-3 text-[13px] text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-brand focus:outline-none focus-visible:!outline-none focus-visible:ring-[3px] focus-visible:ring-heat-12"
          />
        </div>
      </div>
      {!lessonView && (plan.isLoading || needs.length > 0) && (
        <div className="flex flex-wrap items-center gap-2 border-b border-hairline px-5 py-2.5">
          <span className="text-[12px] font-semibold text-ink-dim">Suggested for this lesson:</span>
          {plan.isLoading ? (
            <span className="text-[12px] text-ink-faint">Working out which models fit…</span>
          ) : (
            needs.map((n: ModelNeed) => {
              const on = query.trim().toLowerCase() === n.search.toLowerCase();
              return (
                <button
                  key={n.name}
                  type="button"
                  title={n.why ? `${n.why}. Search for “${n.search}”` : `Search for “${n.search}”`}
                  aria-pressed={on}
                  onClick={() => setQuery(on ? '' : n.search)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12.5px] font-medium transition-colors',
                    on
                      ? 'border-brand bg-brand text-white'
                      : 'border-hairline-strong bg-surface text-ink hover:border-brand hover:text-brand',
                  )}
                >
                  <Search size={12} aria-hidden />
                  {n.name}
                </button>
              );
            })
          )}
        </div>
      )}
      {view === 'lesson' && !planless && (
        <PlannedSteps
          loading={plan.isLoading}
          needs={needs}
          active={active}
          pickFor={pickFor}
          skipped={skipped}
          max={max}
          picked={chosen.length}
          onSelect={(i) => {
            setActive(i);
            setQuery('');
          }}
          onSkip={() => {
            if (!need) return;
            const current = pickFor(need);
            if (current) onChange(chosen.filter((c) => c !== current));
            setSkipped((s) => [...s.filter((x) => x !== need.name), need.name]);
            const next = nextOpen(active);
            if (next >= 0) setActive(next);
          }}
          onNext={() => {
            const next = nextOpen(active);
            setActive(next >= 0 ? next : Math.min(active + 1, needs.length - 1));
            setQuery('');
          }}
        />
      )}
      {!lessonView && tab === 'MSS' && !query.trim() && results.isSuccess && (
        <div className="flex flex-wrap items-center gap-3 px-5 pt-3 text-sm text-ink-dim">
          {suggesting && !visible.length && (
            <>
              <span role="status">No close MSS matches for “{topic}”.</span>
              <button type="button" className="font-semibold text-brand" onClick={() => {
                seeded.current = true;
                setTab('Sketchfab');
              }}>Search Sketchfab</button>
            </>
          )}
          <button type="button" className="font-semibold text-brand" onClick={() => setBrowseAll(!browseAll)}>
            {browsing ? 'Show topic matches' : 'Browse all MSS models'}
          </button>
        </div>
      )}
      <ul
        className={cn(
          'grid max-h-[56vh] grid-cols-2 gap-3 overflow-y-auto p-4 sm:grid-cols-3 md:grid-cols-4',
          busy && 'pointer-events-none',
        )}
        aria-busy={lessonView ? needLoading || plan.isLoading : results.isLoading}
      >
        {(lessonView ? needLoading || plan.isLoading : results.isLoading)
          ? [0, 1, 2, 3].map((i) => (
              <li key={i} className="overflow-hidden rounded-control border border-hairline">
                <Skeleton className="aspect-[4/3] w-full rounded-none" />
                <div className="space-y-1.5 px-3 py-2.5">
                  <Skeleton className="h-3.5 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </li>
            ))
          : (lessonView ? needResults : visible).map((m) => {
              const current = need ? pickFor(need) : undefined;
              const selected = lessonView
                ? !!current && (current.reference === m.reference || current.pickedAs === m.reference)
                : isChosen(m);
              const usedElsewhere = lessonView && !selected && isChosen(m);
              const full = !selected && (usedElsewhere || (chosen.length >= max && !(lessonView && current)));
              const state = saveState(m);
              return (
                <li key={m.reference}>
                  <button
                    type="button"
                    aria-pressed={selected}
                    disabled={full}
                    onClick={() => (lessonView ? pickForNeed(m) : toggle(m))}
                    title={m.license ? `${m.title} — ${m.license}` : m.title}
                    className={cn(
                      'block h-full w-full overflow-hidden rounded-control border bg-surface text-left transition-[border-color,box-shadow] duration-150 ease-standard disabled:cursor-not-allowed disabled:!opacity-50',
                      selected
                        ? 'border-brand ring-1 ring-brand'
                        : 'border-hairline hover:border-hairline-strong',
                    )}
                  >
                    <span className="relative block aspect-[4/3] bg-surface-raised">
                      {m.thumbnailUrl ? (
                        <img
                          src={m.thumbnailUrl}
                          alt=""
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : null}
                      {(lessonView ? selected && current?.suggested : m.suggested) ? (
                        <span className="absolute left-2 top-2 rounded-[5px] bg-white px-1.5 py-0.5 text-[11px] font-semibold text-brand shadow-panel">
                          Best match
                        </span>
                      ) : lessonView && m.inMss ? (
                        <span className="absolute left-2 top-2 rounded-[5px] bg-white/90 px-1.5 py-0.5 text-[11px] font-semibold text-ink shadow-panel">
                          In your library
                        </span>
                      ) : null}
                      {state ? <SaveOverlay status={state} uid={uidOf(m.reference)} /> : null}
                      <span
                        aria-hidden
                        className={cn(
                          'absolute right-2 top-2 grid h-5 w-5 place-items-center rounded-[5px] border-[1.5px]',
                          selected
                            ? 'border-brand bg-brand text-white'
                            : 'border-white bg-white/80',
                        )}
                      >
                        {selected ? <Check size={12} strokeWidth={3} /> : null}
                      </span>
                    </span>
                    <span className="block px-3 py-2.5">
                      <span className="line-clamp-2 text-[13.5px] font-semibold leading-snug text-ink">
                        {m.title}
                      </span>
                      <span className="mt-0.5 block truncate text-[12px] text-ink-dim">
                        {m.inMss ? 'MSS' : 'Sketchfab'} · {!m.inMss
                          ? m.noDerivatives ? 'view only' : (m.author ?? 'credited')
                          : `${m.hotspots} hotspot${m.hotspots === 1 ? '' : 's'}`}
                        {usedElsewhere ? ' · picked for another step' : ''}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
      </ul>
      {lessonView && need && !needLoading && !needResults.length ? (
        <p className="px-5 pb-4 text-sm text-ink-dim" role="status">
          No models found for “{needTerm}”. Try another word in the search box, or skip this one.
        </p>
      ) : null}
      {!lessonView && (results.isError || (!suggesting && results.data?.length === 0)) ? (
        <CatalogNotice tab={tab} term={term} failed={results.isError} />
      ) : null}
      {saving ? <SaveTray items={saving} format={format} /> : null}
      <CardFooter>
        <p className="mr-auto text-[13px] text-ink-dim">
          {chosen.length === 0
            ? 'Pick at least one. Each gets its own explore section.'
            : chosen.length > max
              ? `${chosen.length} picked, but a ${minutes}-minute class fits ${max}. Remove ${chosen.length - max}.`
              : `${chosen.length} of ${max} picked · one per 10 minutes of class · each gets its own explore section`}
        </p>
        <Button
          variant="primary"
          disabled={chosen.length === 0 || chosen.length > max || busy}
          onClick={onSubmit}
        >
          {busy && savingNow && saving ? (
            <>
              <LoaderCircle size={16} className="mr-1.5 animate-spin" aria-hidden />
              Wiring in · {savedCount} of {saving.length} done
            </>
          ) : (
            'Plan the class'
          )}
        </Button>
      </CardFooter>
    </TurnCard>
  );
}

interface SaveProgress {
  reference: string;
  title: string;
  thumbnailUrl: string | null;
  status: 'waiting' | 'saving' | 'done' | 'failed';
  /** Why a failed model couldn't be wired in. */
  error?: string;
}

const uidOf = (reference: string) => reference.replace(/^sketchfab:/, '');

/** What a model in flight is doing, without naming where it comes from or goes. */
const STAGE_LABEL: Record<ModelStage, string> = {
  fetching: 'Finding it…',
  receiving: 'Bringing it in…',
  uploading: 'Wiring it in…',
  finishing: 'Final touches…',
};

const SAVE_LABEL: Record<SaveProgress['status'], string> = {
  waiting: 'Waiting its turn',
  saving: 'Bringing it in…',
  done: 'Wired in',
  failed: 'Couldn’t bring it in',
};

/** Re-renders on every progress report, and a few times a second for the estimated stage. */
function useModelProgress() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick((t) => t + 1);
    const stop = subscribeModelProgress(bump);
    const id = setInterval(bump, 250);
    return () => {
      stop();
      clearInterval(id);
    };
  }, []);
}

/** The model's own progress in a ring: bytes received and uploaded, so each ring moves on its own. */
function ProgressRing({ uid, small }: { uid: string; small: boolean }) {
  useModelProgress();
  const percent = modelPercent(uid);
  const size = small ? 24 : 40;
  const stroke = small ? 2.5 : 3;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  return (
    <span className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="absolute inset-0 -rotate-90" aria-hidden>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          className="stroke-heat-8"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          className="stroke-brand transition-[stroke-dashoffset] duration-200 ease-linear"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - percent / 100)}
        />
      </svg>
      <span
        className={cn(
          'relative font-bold tabular-nums text-brand',
          small ? 'text-[8px]' : 'text-[11px]',
        )}
      >
        {percent}%
      </span>
    </span>
  );
}

/** Covers a picked model's picture while it is saved to MSS. */
function SaveOverlay({
  status,
  uid,
  small = false,
}: {
  status: SaveProgress['status'];
  uid: string;
  small?: boolean;
}) {
  return (
    <span
      className={cn(
        'absolute inset-0 grid place-items-center transition-colors duration-300',
        status === 'saving' && 'bg-[rgb(22_27_46/0.55)]',
        status === 'waiting' && 'bg-[rgb(22_27_46/0.35)]',
        status === 'done' && 'bg-[rgb(22_27_46/0.15)]',
        status === 'failed' && 'bg-[rgb(127_29_29/0.45)]',
      )}
    >
      <span
        className={cn(
          'grid place-items-center rounded-full bg-white text-brand shadow-panel',
          small ? 'h-6 w-6' : 'h-10 w-10',
        )}
      >
        {status === 'saving' ? (
          <ProgressRing uid={uid} small={small} />
        ) : status === 'done' ? (
          <Check size={small ? 13 : 20} strokeWidth={3} aria-hidden />
        ) : status === 'failed' ? (
          <CircleAlert size={small ? 14 : 20} className="text-[#b91c1c]" aria-hidden />
        ) : (
          <Box size={small ? 12 : 18} className="text-ink-faint" aria-hidden />
        )}
      </span>
    </span>
  );
}

/**
 * The models on their way into MSS: one bar for the batch and a chip per model. Each model's
 * share comes from its own measured progress (see modelPercent).
 */
function SaveTray({ items, format }: { items: SaveProgress[]; format: string }) {
  useModelProgress();
  const done = items.filter((i) => i.status === 'done').length;
  const failed = items.some((i) => i.status === 'failed');
  // The bar is the average of every model's own progress.
  const percent = Math.round(
    items.reduce(
      (sum, i) =>
        sum +
        (i.status === 'done' || i.status === 'failed'
          ? 100
          : i.status === 'saving'
            ? modelPercent(uidOf(i.reference))
            : 0),
      0,
    ) / items.length,
  );
  return (
    <div role="status" aria-live="polite" className="border-t border-hairline bg-heat-8 px-5 py-3">
      <div className="flex items-center gap-2 text-[13px] font-semibold text-ink">
        <span className="mr-auto">
          {failed
            ? 'A model couldn’t be wired in'
            : done === items.length
              ? `All wired in. Your ${format} is ready to come alive.`
              : `Wiring 3D models into your ${format}`}
        </span>
        <span className="tabular-nums text-ink-dim">
          {done} of {items.length}
        </span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white">
        <div
          className={cn(
            'h-full rounded-full transition-[width] duration-700 ease-standard',
            failed ? 'bg-[#b91c1c]' : 'bg-brand',
          )}
          style={{ width: `${percent}%` }}
        />
      </div>
      <ul className="mt-3 flex gap-2 overflow-x-auto pb-0.5">
        {items.map((item) => (
          <li
            key={item.reference}
            className={cn(
              'flex w-[210px] shrink-0 items-center gap-2 rounded-control border bg-surface p-1.5 transition-opacity duration-300',
              item.status === 'waiting' ? 'border-hairline opacity-60' : 'border-hairline-strong',
              item.status === 'saving' && 'border-brand',
            )}
          >
            <span className="relative h-9 w-12 shrink-0 overflow-hidden rounded-[6px] bg-surface-raised">
              {item.thumbnailUrl ? (
                <img src={item.thumbnailUrl} alt="" className="h-full w-full object-cover" />
              ) : null}
              <SaveOverlay status={item.status} uid={uidOf(item.reference)} small />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[12.5px] font-semibold text-ink">
                {item.title}
              </span>
              <span
                className={cn(
                  'block truncate text-[11.5px]',
                  item.status === 'failed' ? 'text-[#b91c1c]' : 'text-ink-dim',
                )}
                title={item.status === 'failed' ? item.error : undefined}
              >
                {item.status === 'saving'
                  ? STAGE_LABEL[modelStage(uidOf(item.reference)) ?? 'fetching']
                  : item.status === 'failed' && item.error
                    ? item.error
                    : SAVE_LABEL[item.status]}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ——— The timed outline ——————————————————————————————————————————————————————————— */

function OutlineCard({
  outline,
  baseline,
  minutes,
  mode,
  models,
  busy,
  onChange,
  onConfirm,
  onBack,
}: {
  onBack: () => void;
  outline: LessonOutline;
  baseline: OutlineSection[] | null;
  minutes: number;
  mode: 'ai' | 'template' | null;
  models: WizardModel[];
  busy: boolean;
  onChange: (outline: LessonOutline) => void;
  onConfirm: () => void;
}) {
  const times = outlineTimes(outline.sections);
  const total = outline.sections.reduce((n, s) => n + s.minutes, 0);
  const problems = outlineProblems(
    outline,
    minutes,
    models.map((m) => m.reference),
  );
  const ruleProblems = problems.filter((p) => !/min (over|short)/.test(p));
  const adjust = (index: number, delta: number) =>
    onChange({
      ...outline,
      sections: outline.sections.map((s, i) =>
        i === index ? { ...s, minutes: Math.max(1, Math.min(180, s.minutes + delta)) } : s,
      ),
    });
  const modelTitle = (reference: string | null) =>
    models.find((m) => m.reference === reference)?.title;
  const changed = !!baseline && baseline.some((b, i) => b.minutes !== outline.sections[i]?.minutes);

  return (
    <TurnCard>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-hairline px-5 py-3.5">
        <p className="mr-auto text-[15px] font-semibold text-ink">{outline.title}</p>
        <p
          aria-live="polite"
          className={cn(
            'text-[13px] font-semibold tabular-nums',
            total === minutes
              ? 'text-state-approved'
              : total > minutes
                ? 'text-state-rejected'
                : 'text-state-pending',
          )}
        >
          {total === minutes
            ? `${total} of ${minutes} min · fits your class`
            : total > minutes
              ? `${total} of ${minutes} min · ${total - minutes} over`
              : `${total} of ${minutes} min · ${minutes - total} to place`}
        </p>
      </div>
      <ol className="px-5">
        {outline.sections.map((section, i) => {
          const tone = ROLE_TONE[section.role];
          const last = i === outline.sections.length - 1;
          return (
            <li
              key={i}
              className="grid grid-cols-[44px_14px_minmax(0,1fr)] gap-x-3 sm:grid-cols-[52px_16px_minmax(0,1fr)]"
            >
              <span className="pt-[18px] text-[14px] font-semibold tabular-nums leading-tight text-ink">
                {times[i]![0]}–{times[i]![1]}
                <span className="block text-[11.5px] font-normal text-ink-faint">min</span>
              </span>
              <span aria-hidden className="relative">
                <span
                  className={cn(
                    'absolute left-1/2 w-px -translate-x-1/2 bg-hairline-strong',
                    i === 0 ? 'top-[26px]' : 'top-0',
                    last ? 'h-[26px]' : 'bottom-0',
                  )}
                />
                <span
                  className={cn(
                    'absolute left-1/2 top-[21px] h-2.5 w-2.5 -translate-x-1/2 rounded-full ring-4 ring-surface',
                    tone.dot,
                  )}
                />
              </span>
              <div
                className={cn(
                  'flex flex-wrap items-center gap-x-5 gap-y-2.5 py-4',
                  !last && 'border-b border-hairline',
                )}
              >
                <div className="min-w-0 flex-1 basis-[260px]">
                  <div className="flex flex-wrap gap-1.5">
                    <RoleTag role={section.role}>{ROLE_LABELS[section.role]}</RoleTag>
                    {section.modelReference ? (
                      <span className="inline-flex max-w-full items-center truncate rounded-[5px] bg-[#161b2e] px-1.5 py-0.5 text-[12px] font-semibold text-white">
                        3D · {modelTitle(section.modelReference) ?? 'model'}
                      </span>
                    ) : null}
                  </div>
                  <input aria-label={'Slide '+(i+1)+' title'} className="mt-2 w-full font-semibold" value={section.title} maxLength={160} onChange={e=>onChange({...outline,sections:outline.sections.map((s,j)=>j===i?{...s,title:e.target.value}:s)})}/>
                  <textarea aria-label={'Slide '+(i+1)+' teaching plan'} className="w-full text-sm" value={section.summary} maxLength={400} onChange={e=>onChange({...outline,sections:outline.sections.map((s,j)=>j===i?{...s,summary:e.target.value}:s)})}/>
                  <div className="flex flex-wrap gap-3">{[-1,1].map(delta=><button key={delta} disabled={!outline.sections[i+delta]} onClick={()=>{const slides=[...outline.sections];slides.splice(i,1);slides.splice(i+delta,0,section);onChange({...outline,sections:slides})}}>{delta<0?'Move up':'Move down'}</button>)}<button disabled={outline.sections.length>=10} onClick={()=>{const slides=[...outline.sections];slides.splice(i+1,0,{...section,title:'New slide',summary:'Explain the next idea.',minutes:1});onChange({...outline,sections:slides})}}>Add slide</button><button disabled={outline.sections.length<=3} onClick={()=>onChange({...outline,sections:outline.sections.filter((_,j)=>j!==i)})}>Remove</button></div>
                </div>
                <div
                  className="flex items-center gap-1.5"
                  role="group"
                  aria-label={`Minutes for ${section.title}`}
                >
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-8 w-8 text-ink"
                    aria-label={`Remove a minute from ${section.title}`}
                    disabled={section.minutes <= 1 || busy}
                    onClick={() => adjust(i, -1)}
                  >
                    <Minus size={14} />
                  </Button>
                  <span className="w-12 text-center text-[14px] font-semibold tabular-nums text-ink">
                    {section.minutes} min
                  </span>
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-8 w-8 text-ink"
                    aria-label={`Add a minute to ${section.title}`}
                    disabled={busy}
                    onClick={() => adjust(i, 1)}
                  >
                    <Plus size={14} />
                  </Button>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      {mode === 'template' || ruleProblems.length ? (
        <div className="space-y-1 px-5 pb-4">
          {mode === 'template' ? (
            <p className="text-[12.5px] text-ink-faint">
              Planned from LessonCloud’s standard hook, explore, teach-back and check shape. The
              lesson itself is still written for your topic.
            </p>
          ) : null}
          {ruleProblems.length ? (
            <p className="text-[13px] text-state-rejected">{ruleProblems.join(' ')}</p>
          ) : null}
        </div>
      ) : null}
      {mode === 'ai' && (
        <AiNote className="px-5">Leo drafted this outline. Check the order, timings and facts before you build.</AiNote>
      )}
      <CardFooter>
        <Button
          variant="ghost"
          size="sm"
          className="text-ink-dim"
          disabled={!changed || busy}
          onClick={() =>
            baseline &&
            onChange({
              ...outline,
              sections: outline.sections.map((s, i) => ({
                ...s,
                minutes: baseline[i]?.minutes ?? s.minutes,
              })),
            })
          }
        >
          <RotateCcw size={14} aria-hidden />
          Reset times
        </Button>
        <p className="mr-auto hidden text-[13px] text-ink-faint sm:block">
          Nothing is written until you build.
        </p>
        <Button variant="outline" disabled={busy} onClick={onBack}>
          <ChevronLeft size={15} aria-hidden />
          Back
        </Button>
        <Button variant="primary" disabled={problems.length > 0 || busy} onClick={onConfirm}>
          Build the lesson
        </Button>
      </CardFooter>
    </TurnCard>
  );
}

/* ——— While the outline is planned ———————————————————————————————————————————————————— */

/**
 * What the planner is doing while the outline request runs. The request is one call, so the
 * stages advance on a typical timeline; the last one stays active until the answer arrives.
 */
function PlanningCard({
  models,
  minutes,
  audience,
  rework,
}: {
  models: string[];
  minutes: number;
  audience: string;
  rework?: boolean;
}) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const timer = window.setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 500);
    return () => window.clearInterval(timer);
  }, []);
  const n = models.length;
  const stages = rework
    ? [
        { at: 0, text: 'Reading your request' },
        { at: 3, text: 'Reshaping the sections' },
        { at: 9, text: `Fitting it back into ${minutes} minutes` },
        { at: 15, text: 'Checking it against the lesson rules' },
      ]
    : [
        { at: 0, text: `Looking at your ${n === 1 ? 'model' : `${n} models`}` },
        { at: 3, text: 'Writing a hook to open the class' },
        { at: 8, text: `Giving ${n === 1 ? 'the model' : 'each model'} time to explore` },
        { at: 14, text: `Fitting it into ${minutes} minutes` },
        { at: 20, text: 'Checking it against the lesson rules' },
      ];
  const current = stages.reduce((k, stage, i) => (seconds >= stage.at ? i : k), 0);
  // The shape every outline follows: a hook, one explore part per model, a teach-back, a check.
  const shape = [
    { role: 'hook' as const, label: 'Hook', weight: 1 },
    ...models.map((title) => ({ role: 'explore' as const, label: title, weight: 2 })),
    { role: 'flipped' as const, label: 'Teach-back', weight: 1.4 },
    { role: 'check' as const, label: 'Check', weight: 1 },
  ];
  return (
    <div role="status" aria-live="polite">
    <TurnCard className="planning-card">
      <div className="flex items-center gap-3 px-5 pt-5">
        <OrbitMark size={26} intro={false} />
        <div className="min-w-0 flex-1">
          <p className="text-[15.5px] font-semibold text-ink">
            {rework ? 'Reworking your outline' : `Planning a ${minutes}-minute class`}
          </p>
          <p className="text-[13px] text-ink-dim">
            For {audience} · usually 10–30 seconds
          </p>
        </div>
        <span className="tabular-nums text-[13px] text-ink-faint" aria-hidden>
          {seconds}s
        </span>
      </div>
      <ol className="space-y-2 px-5 pt-4">
        {stages.map((stage, i) => (
          <li
            key={stage.text}
            className={cn(
              'flex items-center gap-2.5 text-[14px] transition-colors duration-300',
              i < current ? 'text-ink-dim' : i === current ? 'text-ink' : 'text-ink-faint',
            )}
          >
            {i < current ? (
              <Check size={15} strokeWidth={2.5} className="text-state-approved" aria-hidden />
            ) : i === current ? (
              <span className="planning-pulse" aria-hidden />
            ) : (
              <span className="planning-dot" aria-hidden />
            )}
            <span className={i === current ? 'lc-shimmer' : ''}>{stage.text}</span>
          </li>
        ))}
      </ol>
      <div className="px-5 pb-5 pt-5">
        <p className="mb-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-faint">
          Taking shape
        </p>
        <div className="planning-shape" aria-hidden>
          {shape.map((part, i) => (
            <div
              key={`${part.role}-${i}`}
              className={cn('planning-part', ROLE_TONE[part.role].tint)}
              style={{ flexGrow: part.weight, animationDelay: `${i * 0.18}s` }}
            >
              <span className={cn('planning-part-dot', ROLE_TONE[part.role].dot)} />
              <span className={cn('truncate', ROLE_TONE[part.role].text)}>{part.label}</span>
            </div>
          ))}
        </div>
        <p className="mt-3 text-[12.5px] text-ink-faint">
          You can change every section and its time before anything is written.
        </p>
      </div>
    </TurnCard>
    </div>
  );
}

/* ——— Step 2: goal, flow and format ————————————————————————————————————————————— */

/** The saved goal as a list of objectives; older sessions kept a single `objective`. */
function goalOf(saved: unknown): Partial<LessonGoal> {
  if (!saved || typeof saved !== 'object') return {};
  const g = saved as { objectives?: unknown; objective?: unknown; subject?: unknown };
  const objectives = Array.isArray(g.objectives)
    ? g.objectives.filter((o): o is string => typeof o === 'string')
    : typeof g.objective === 'string' && g.objective
      ? [g.objective]
      : [];
  return { objectives, ...(typeof g.subject === 'string' ? { subject: g.subject } : {}) };
}

type FlowKind = FlowSettings['kind'] | 'freeform';
const FLOW_ICON: Record<FlowKind, typeof Layout> = {
  freeform: Layout,
  mystery: MysteryIcon,
  story: Route,
  visual: Layers,
  claim: Scale,
};
const FLOW_BLURB: Record<FlowKind, string> = {
  freeform: 'LessonCloud picks the slide styles for each section.',
  mystery: 'Open on a puzzle; clues build to the answer.',
  story: 'Follow people with a problem to a decision.',
  visual: 'Build the explanation on one model, step by step.',
  claim: 'Take a position, test it, and change your mind.',
};

function useLessonFocus(prompt: string, audience: string | undefined) {
  return useQuery({
    queryKey: ['wizard-focus', prompt, audience ?? ''],
    enabled: prompt.trim().length >= 3,
    staleTime: Infinity,
    retry: 0,
    queryFn: () =>
      apiFetch<{ objectives: string[]; subjects: string[]; source: 'ai' | 'rules' }>(
        '/learning/lesson-wizard/focus',
        { method: 'POST', body: { prompt: prompt.slice(0, 4000), ...(audience ? { audience: audience.slice(0, 200) } : {}) } },
      ),
  });
}

/**
 * The Format step as three short stages that open in turn: what students should learn (Leo
 * suggests objectives and subjects), how the presentation flows, then presentation or document.
 */
function TeachingPlan({
  prompt,
  audience,
  goal,
  onGoal,
  kind,
  onKind,
  order,
  format,
  onFormat,
  restored,
  busy,
  ready,
  onBack,
  onContinue,
}: {
  prompt: string;
  audience?: string;
  goal: Partial<LessonGoal>;
  onGoal: (goal: Partial<LessonGoal>) => void;
  kind: FlowKind | undefined;
  onKind: (kind: FlowKind) => void;
  order: FlowSettings['kind'][];
  format: Format;
  onFormat: (format: Format) => void;
  restored: boolean;
  busy: boolean;
  ready: boolean;
  onBack: () => void;
  onContinue: () => void;
}) {
  const focus = useLessonFocus(prompt, audience);
  const objectives = focus.data?.objectives ?? [];
  const subjects = useMemo(() => {
    const list = focus.data?.subjects ?? [];
    return goal.subject && !list.some((x) => x.toLowerCase() === goal.subject!.toLowerCase())
      ? [...list, goal.subject]
      : list;
  }, [focus.data, goal.subject]);
  const [writing, setWriting] = useState(false);
  const [otherSubject, setOtherSubject] = useState(false);
  const [flowTouched, setFlowTouched] = useState(restored);
  const suggested = suggestFlow(prompt);
  const picked = goal.objectives ?? [];
  const ownObjective = picked.find((o) => !objectives.includes(o));
  const toggleObjective = (o: string) =>
    onGoal({
      ...goal,
      objectives: picked.includes(o) ? picked.filter((x) => x !== o) : [...picked, o].slice(0, 8),
    });
  const setOwnObjective = (text: string) =>
    onGoal({
      ...goal,
      objectives: [...picked.filter((o) => objectives.includes(o)), ...(text ? [text] : [])],
    });
  const flowRef = useRef<HTMLElement>(null);
  const formatRef = useRef<HTMLElement>(null);
  const showFlow = ready;
  const showFormat = ready && flowTouched;

  // The likeliest subject is picked for the teacher; they can change it.
  useEffect(() => {
    if (!goal.subject && focus.data?.subjects[0]) onGoal({ ...goal, subject: focus.data.subjects[0] });
  }, [focus.data]);
  // Each stage scrolls into view as it opens.
  useEffect(() => {
    if (showFlow && !restored) flowRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [showFlow, restored]);
  useEffect(() => {
    if (showFormat && !restored) formatRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [showFormat, restored]);

  return (
    <div className="plan-steps">
      <section className="plan-stage" aria-labelledby="plan-goal">
        <h3 id="plan-goal" className="plan-stage-title">
          <span className="plan-num" data-done={ready || undefined}>
            {ready ? <Check size={14} strokeWidth={3} /> : 1}
          </span>
          What should students be able to do?
        </h3>
        <div className="plan-goal-grid">
          <div>
            <p className="plan-label">
              Learning objectives <span className="plan-label-hint">Pick one or more</span>
              {picked.length > 0 && <span className="plan-count">{picked.length} chosen</span>}
            </p>
            {focus.isLoading ? (
              <div className="plan-loading" role="status">
                <OrbitMark size={22} intro={false} />
                <span className="lc-shimmer">Leo is suggesting objectives for this lesson…</span>
                {[0, 1, 2, 3].map((i) => (
                  <i key={i} className="plan-skeleton" style={{ animationDelay: `${i * 0.12}s` }} />
                ))}
              </div>
            ) : (
              <div role="group" aria-label="Learning objectives" className="plan-objectives">
                {objectives.map((o, i) => (
                  <button
                    key={o}
                    type="button"
                    role="checkbox"
                    aria-checked={picked.includes(o)}
                    className="plan-objective"
                    style={{ animationDelay: `${i * 60}ms` }}
                    onClick={() => toggleObjective(o)}
                  >
                    <span className="plan-radio is-check" aria-hidden>
                      {picked.includes(o) && <Check size={12} strokeWidth={3} />}
                    </span>
                    {o}
                  </button>
                ))}
                {writing || ownObjective !== undefined ? (
                  <label className="plan-own">
                    <span className="sr-only">Your own learning objective</span>
                    <input
                      autoFocus={writing}
                      maxLength={200}
                      placeholder="Students will be able to…"
                      value={ownObjective ?? ''}
                      onChange={(e) => setOwnObjective(e.target.value)}
                      onBlur={(e) => {
                        if (!e.target.value.trim()) setWriting(false);
                      }}
                    />
                  </label>
                ) : (
                  <button type="button" className="plan-write" onClick={() => setWriting(true)}>
                    <PenLine size={14} aria-hidden /> Write my own
                  </button>
                )}
              </div>
            )}
          </div>
          <div>
            <p className="plan-label">Subject</p>
            {focus.isLoading ? (
              <div className="plan-chips">
                {[0, 1, 2].map((i) => (
                  <i key={i} className="plan-skeleton is-chip" style={{ animationDelay: `${i * 0.12}s` }} />
                ))}
              </div>
            ) : (
              <div role="radiogroup" aria-label="Subject" className="plan-chips">
                {subjects.map((x) => (
                  <button
                    key={x}
                    type="button"
                    role="radio"
                    aria-checked={goal.subject === x}
                    className="plan-chip"
                    onClick={() => {
                      setOtherSubject(false);
                      onGoal({ ...goal, subject: x });
                    }}
                  >
                    {x}
                  </button>
                ))}
                {otherSubject ? (
                  <input
                    autoFocus
                    className="plan-chip-input"
                    maxLength={80}
                    placeholder="Subject"
                    onKeyDown={(e) => {
                      if (e.key !== 'Enter') return;
                      e.preventDefault();
                      const v = e.currentTarget.value.trim();
                      if (v) onGoal({ ...goal, subject: v });
                      setOtherSubject(false);
                    }}
                    onBlur={(e) => {
                      const v = e.currentTarget.value.trim();
                      if (v) onGoal({ ...goal, subject: v });
                      setOtherSubject(false);
                    }}
                  />
                ) : (
                  <button type="button" className="plan-chip is-other" onClick={() => setOtherSubject(true)}>
                    + Other
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
        <AiNote>Leo suggested these objectives and subjects. Change anything that doesn’t fit your class.</AiNote>
      </section>

      {showFlow && (
        <section ref={flowRef} className="plan-stage plan-reveal" aria-labelledby="plan-flow">
          <h3 id="plan-flow" className="plan-stage-title">
            <span className="plan-num" data-done={flowTouched || undefined}>
              {flowTouched ? <Check size={14} strokeWidth={3} /> : 2}
            </span>
            How should the lesson unfold?
          </h3>
          <div role="radiogroup" aria-label="Presentation flow" className="plan-flows">
            {(['freeform', ...order] as FlowKind[]).map((k, i) => {
              const Icon = FLOW_ICON[k];
              const steps = k === 'freeform' ? [] : flows[k].slice(1, 4);
              return (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={kind === k}
                  className="plan-flow"
                  style={{ animationDelay: `${i * 70}ms` }}
                  onClick={() => {
                    onKind(k);
                    setFlowTouched(true);
                  }}
                >
                  <span className="plan-flow-top">
                    <span className="plan-flow-icon">
                      <Icon size={18} aria-hidden />
                    </span>
                    {k === suggested && <span className="plan-badge">Suggested</span>}
                  </span>
                  <strong>{k === 'freeform' ? 'Freeform' : flows[k][0]}</strong>
                  <span className="plan-flow-blurb">{FLOW_BLURB[k]}</span>
                  {steps.length > 0 && (
                    <span className="plan-flow-steps" aria-hidden>
                      {steps.map((x) => (
                        <em key={x}>{x}</em>
                      ))}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {showFormat && (
        <section ref={formatRef} className="plan-stage plan-reveal" aria-labelledby="plan-format">
          <h3 id="plan-format" className="plan-stage-title">
            <span className="plan-num">3</span>
            Presentation or document?
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {(['presentation', 'document'] as const).map((id) => {
              const Icon = id === 'presentation' ? MonitorPlay : FileText;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={format === id}
                  disabled={busy}
                  onClick={() => onFormat(id)}
                  className="plan-format"
                >
                  <Icon className="text-brand" size={24} aria-hidden />
                  <span>
                    <strong>{FORMAT_LABEL[id]}</strong>
                    <span>
                      {id === 'presentation'
                        ? 'Slides and teacher notes for class'
                        : kind && kind !== 'freeform'
                          ? 'A reading handout. Flows apply to slides, so it keeps the objective only.'
                          : 'A reading handout for flipped classes'}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          <p className="plan-hint">You can switch formats after the lesson is ready.</p>
        </section>
      )}

      <div className="flex items-center justify-between gap-3 border-t border-hairline pt-5">
        <Button variant="outline" disabled={busy} onClick={onBack}>
          Back
        </Button>
        <span className="mr-auto text-[13px] text-ink-faint" aria-live="polite">
          {!ready ? 'Pick at least one objective and a subject to go on.' : !flowTouched ? 'Now choose how it unfolds.' : ''}
        </span>
        <Button variant="primary" disabled={busy || !ready || !flowTouched} onClick={onContinue}>
          {busy ? 'Saving…' : 'Continue'}
        </Button>
      </div>
    </div>
  );
}

/* ——— Writing the lesson —————————————————————————————————————————————————————————— */

/** Live progress of the queued lesson job, as Leo reports it. */
function BuildCard({
  taskId,
  revision,
  latest,
  onStartOver,
  title,
  meta,
  onRetry,
  onReady,
  onOpen,
  onOpenEditor,
  sections,
  models,
}: {
  sections: readonly OutlineSection[];
  models: readonly string[];
  taskId: string;
  revision: boolean;
  latest: boolean;
  onStartOver: () => void;
  title: string;
  meta: string;
  onRetry: () => void;
  onReady: (planId: string) => void;
  onOpen: () => void;
  onOpenEditor: (planId: string) => void;
}) {
  const task = useQuery({
    queryKey: ['wizard-task', taskId],
    queryFn: () => apiFetch<{ task: Task }>(`/learning/tasks/${taskId}`),
    refetchInterval: (q) =>
      ['completed', 'failed', 'cancelled', 'expired'].includes(q.state.data?.task.status ?? '')
        ? false
        : 2000,
  });
  const t = task.data?.task;
  const planId = t?.status === 'completed' ? t.result?.planId : undefined;
  const reported = useRef('');
  // Celebrate only a build we watched finish, not one that was already done when the page opened.
  const watched = useRef(false);
  if (t && t.status !== 'completed') watched.current = true;
  const [celebrating, setCelebrating] = useState(false);
  const ready = useRef(onReady);
  ready.current = onReady;
  useEffect(() => {
    if (!planId || reported.current === planId) return;
    reported.current = planId;
    if (watched.current && latest) setCelebrating(true);
    ready.current(planId);
  }, [planId, latest]);
  const failed = ['failed', 'cancelled', 'expired'].includes(t?.status ?? '');
  const steps = (t?.progress ?? []).filter(
    (s) => !s.id.startsWith('usage-') && s.label && s.id !== 'route',
  );
  const queued = !t || t.status === 'queued';

  if (planId)
    return (
      <TurnCard>
        {celebrating ? (
          <>
            <Confetti />
            <div className="build-done" role="status">
              <OrbitMark size={56} settled />
              <p className="build-done-title">Your lesson is ready!</p>
            </div>
          </>
        ) : null}
        <div
          className={`flex flex-wrap items-center gap-4 px-5 py-4${celebrating ? ' border-t border-hairline' : ''}`}
        >
          <OrbitMark size={44} settled className="shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-semibold text-ink">
              {revision ? 'Lesson updated' : title}
            </p>
            <p className="text-[13px] text-ink-dim">
              {revision
                ? 'Saved to Teaching materials. Ask for another change, or open it.'
                : `Ready to teach · saved to Teaching materials · ${meta}`}
            </p>
          </div>
          <div className="flex gap-2">
            {latest ? (
              <Button variant="ghost" className="text-ink-dim" onClick={onStartOver}>
                New lesson
              </Button>
            ) : null}
            <Button variant="outline" className="text-ink" onClick={() => onOpenEditor(planId)}>
              Edit
            </Button>
            <Button variant="primary" onClick={onOpen}>
              Open lesson
            </Button>
          </div>
        </div>
      </TurnCard>
    );

  if (failed || (t?.status === 'completed' && !planId))
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-card border border-[#f3c9c9] bg-[#fdf3f3] px-4 py-3 text-[14px] text-ink">
        <CircleAlert size={16} className="shrink-0 text-state-rejected" aria-hidden />
        <span className="min-w-0 flex-1">
          {t?.error || t?.result?.message || 'The lesson wasn’t written.'} Your outline is kept.
        </span>
        <Button variant="outline" size="sm" className="text-ink" onClick={onRetry}>
          Try again
        </Button>
      </div>
    );

  if (task.isError)
    return (
      <div role="alert">
        <p>Couldn’t check the build status. Your lesson may still be processing.</p>
        <Button variant="outline" onClick={() => void task.refetch()}>
          Check again
        </Button>
      </div>
    );

  return (
    <BuildStory
      queued={queued}
      revision={revision}
      steps={steps}
      startedAt={t?.createdAt}
      sections={sections}
      models={models}
    />
  );
}

/** Each phase Leo reports, told the way a colleague would say it. */
const PHASE_LINES: Record<string, { working: string; done: string }> = {
  write: { working: 'Writing your sections, teacher notes and questions…', done: 'Wrote every section' },
  check: { working: 'Double-checking facts, timings and the quiz answers…', done: 'Checked facts and timings' },
  slides: { working: 'Laying it out as slides and picking a design for each one…', done: 'Designed the slides' },
};
const WAIT_TIPS = [
  'Every slide stays editable afterwards: wording, timing and models.',
  'Labels on each 3D model can be read aloud in 13 languages.',
  'Present mode keeps the controls out of the way until you hover.',
  'Nothing is shared until you choose to publish it.',
];

function BuildStory({
  queued,
  revision,
  steps,
  startedAt,
  sections,
  models,
}: {
  queued: boolean;
  revision: boolean;
  steps: readonly { id: string; label: string; status: string; detail?: string | null }[];
  startedAt?: string;
  sections: readonly OutlineSection[];
  models: readonly string[];
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const since = startedAt ? Math.max(0, Math.floor((now - Date.parse(startedAt)) / 1000)) : 0;
  const elapsed = `${Math.floor(since / 60)}:${String(since % 60).padStart(2, '0')}`;
  const tip = WAIT_TIPS[Math.floor(since / 8) % WAIT_TIPS.length]!;

  const done = steps.filter((s) => s.status === 'complete');
  const current = steps.find((s) => s.status === 'working');
  const failedStep = steps.find((s) => s.status === 'failed');
  const writing = !queued && (!steps.length || steps.some((s) => s.id === 'write' && s.status === 'working'));
  const written = steps.some((s) => s.id === 'write' && s.status === 'complete');
  const total = sections.reduce((sum, x) => sum + x.minutes, 0);

  const opener = revision
    ? 'Got it. I’m making that change to your lesson now.'
    : `Thanks, the outline looks good. I’m turning it into ${sections.length || 'your'} sections${
        total ? ` across ${total} minutes` : ''
      }${models.length ? `, with ${listOf([...models])} to explore in 3D` : ''}.`;
  const live = queued
    ? 'Waiting for a free writer. This usually takes a few seconds…'
    : current
      ? (PHASE_LINES[current.id]?.working ?? `${current.label}…`)
      : 'Getting started…';

  return (
    <div className="build-story" role="status" aria-live="polite">
      <div className="build-story-head">
        <OrbitMark
          size={44}
          tempo={queued ? 'wait' : 'work'}
          progress={steps.length ? done.length / Math.max(steps.length, 3) : undefined}
        />
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-ink">Leo · lesson writer</p>
          <p className="text-[12px] text-ink-faint">
            {queued ? 'Queued' : 'Working'} · {elapsed}
          </p>
        </div>
      </div>

      <div className="build-thread">
        <p className="build-bubble">{opener}</p>
        {done.map((step) => (
          <p key={step.id} className="build-bubble is-done">
            <Check size={14} strokeWidth={2.6} aria-hidden />
            {PHASE_LINES[step.id]?.done ?? step.label}
          </p>
        ))}
        {failedStep ? (
          <p className="build-bubble is-failed">
            <CircleAlert size={14} aria-hidden />
            {failedStep.label} ran into a problem. I’ll keep going with the rest.
          </p>
        ) : null}
        <p className="build-bubble is-live">
          <span className="lc-shimmer">{live}</span>
          {current?.detail ? <span className="text-ink-faint"> · {current.detail}</span> : null}
          <span className="build-typing" aria-hidden>
            <i />
            <i />
            <i />
          </span>
        </p>
      </div>

      {sections.length ? (
        <div className="build-board" aria-label="Your lesson, section by section">
          {sections.map((x, i) => {
            const tone = ROLE_TONE[x.role] ?? NEUTRAL_TONE;
            return (
              <div
                key={`${x.title}-${i}`}
                className={cn('build-tile', tone.tint, writing && 'is-writing', written && 'is-written')}
                style={{ flexGrow: x.minutes, animationDelay: `${i * 0.35}s` }}
              >
                <span className={cn('build-tile-time', tone.text)}>{x.minutes} min</span>
                <span className="build-tile-title">{x.title}</span>
                {written ? <Check size={13} strokeWidth={2.6} className="build-tile-check" aria-hidden /> : null}
              </div>
            );
          })}
        </div>
      ) : null}

      <div className="build-foot">
        <span>
          <Lightbulb size={13} aria-hidden /> {tip}
        </span>
        <span className="text-ink-faint">You can leave this page. I’ll keep going, and it’ll be in History.</span>
      </div>
      <AiNote>Leo is writing this lesson with AI and can make mistakes. Review it before you teach.</AiNote>
    </div>
  );
}

/* ——— The interactive lesson ————————————————————————————————————————————————————— */

type Section = LessonPlan['sections'][number];

function sectionModelUrl(section: Section) {
  const v = section.visual;
  if (v?.kind === 'private') return `${API_PUBLIC_BASE}/learning/library/${v.sourceId}/file`;
  if (v?.kind === 'asset') return `${API_PUBLIC_BASE}/content/${v.media.cid}`;
  return undefined;
}

/**
 * Older lessons attach one model to the whole plan; show it on their exploration sections, as the
 * lesson player does.
 */
function withSectionModels(plan: LessonPlan | undefined): LessonPlan | undefined {
  if (!plan?.privateModelId) return plan;
  const visual = {
    kind: 'private' as const,
    sourceId: plan.privateModelId,
    title: (plan.attribution || plan.title).slice(0, 200),
  };
  return {
    ...plan,
    sections: plan.sections.map((s) =>
      !s.visual && s.kind === 'exploration' ? { ...s, visual } : s,
    ),
  };
}

const kindLabel = (kind: string) => kind.charAt(0).toUpperCase() + kind.slice(1);
const sectionLabel = (s: Section) => (s.role ? ROLE_LABELS[s.role] : kindLabel(s.kind));

function LessonView({
  planId,
  onEditOutline,
  onOpenEditor,
  hasOutline,
}: {
  planId: string;
  hasOutline: boolean;
  onEditOutline: () => void;
  onOpenEditor: () => void;
}) {
  const plan = useQuery({
    queryKey: ['lesson-plan', planId],
    queryFn: () =>
      apiFetch<{
        plan: { id: string; revision: number; definition: LessonPlan };
      }>(`/learning/lesson-plans/${planId}`),
  });
  const [format, setFormat] = useState<Format | null>(null);
  const [index, setIndex] = useState(0);
  const [saving, setSaving] = useState(false);
  const [presenting, setPresenting] = useState(false);
  const [error, setError] = useState('');
  const def = withSectionModels(plan.data?.plan.definition);
  const view: Format = format ?? def?.format ?? 'presentation';
  const currentSection = def?.sections[index];
  const currentUrl = currentSection?.annotationStudio ? sectionModelUrl(currentSection) : undefined;
  const nextUrl = def?.sections.slice(index + 1)
    .map((section) => section.annotationStudio ? sectionModelUrl(section) : undefined)
    .find((url) => url && url !== currentUrl);
  const queryClient = useQueryClient();
  // Saves Leo's markers into this section of the lesson.
  const saveMarkers = async (sectionId: string, studio: NonNullable<Section['annotationStudio']>) => {
    const current = plan.data?.plan;
    if (!current) throw new Error('The lesson is not loaded.');
    const definition = {
      ...current.definition,
      sections: current.definition.sections.map((s) =>
        s.id === sectionId ? { ...s, annotationStudio: studio } : s,
      ),
    };
    const saved = await apiFetch<{ plan: { id: string; revision: number; definition: LessonPlan } }>(
      `/learning/lesson-plans/${planId}`,
      { method: 'PATCH', body: { revision: current.revision, definition } },
    );
    queryClient.setQueryData(['lesson-plan', planId], (old: typeof plan.data) =>
      old ? { ...old, plan: { ...old.plan, ...saved.plan } } : old,
    );
  };
  // Keyed by the lesson only, so saving markers doesn't download the models again.
  const modelCache = useLessonModels(
    planId,
    view === 'presentation' ? currentUrl : undefined,
    view === 'presentation' ? nextUrl : undefined,
  );
  if (plan.isLoading)
    return (
      <div className="space-y-4" role="status" aria-label="Opening your lesson">
        <Skeleton className="h-9 w-1/2" />
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="mt-6 h-[420px] w-full rounded-surface" />
      </div>
    );
  if (!def)
    return (
      <ErrorNote
        message={(plan.error as Error | null)?.message ?? 'The lesson could not be opened.'}
      />
    );
  const times = outlineTimes(def.sections);
  const section = def.sections[Math.min(index, def.sections.length - 1)]!;
  const models = new Set(
    def.sections
      .map((s) => (s.visual && s.visual.kind !== 'none' ? JSON.stringify(s.visual) : ''))
      .filter(Boolean),
  ).size;
  const language = (def.language && LANGUAGE_LABEL[def.language as LessonLanguage]) || 'English';

  async function present() {
    setPresenting(true);
    setError('');
    try {
      const r = await apiFetch<{ release: { id: string; tenantId: string } }>(
        `/learning/lesson-plans/${planId}/study`,
        { method: 'POST', body: {} },
      );
      window.location.assign(
        `/workspace/lessons/${r.release.id}?tenant=${r.release.tenantId}&present=true&section=${section.id}`,
      );
    } catch (e) {
      setError((e as Error).message);
      setPresenting(false);
    }
  }

  return (
    <section>
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 flex-1 basis-[420px]">
          <button
            type="button"
            onClick={onEditOutline}
            className="inline-flex items-center gap-0.5 text-[14px] font-semibold text-brand hover:underline"
          >
            <ChevronLeft size={16} aria-hidden />
            {hasOutline ? 'Back to the conversation' : 'Edit lesson'}
          </button>
          <h1 className="mt-2 text-[26px] font-bold leading-tight tracking-[-0.02em] text-ink sm:text-[30px]">
            {def.title}
          </h1>
          <p className="mt-1.5 text-[15px] text-ink-dim">
            {[
              def.audience,
              `${def.durationMinutes}-minute`,
              language,
              models ? `${models} 3D model${models === 1 ? '' : 's'}` : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div
            className="inline-flex rounded-card bg-veil-6 p-1"
            role="radiogroup"
            aria-label="Format"
          >
            {(['presentation', 'document'] as const).map((f) => (
              <button
                key={f}
                type="button"
                role="radio"
                aria-checked={view === f}
                onClick={() => setFormat(f)}
                className={cn(
                  'h-9 rounded-control px-4 text-[14px] font-semibold transition-colors duration-150 ease-standard',
                  view === f ? 'bg-surface text-ink shadow-panel' : 'text-ink-dim hover:text-ink',
                )}
              >
                {f === 'presentation' ? 'Presentation' : 'Document'}
              </button>
            ))}
          </div>
          <Button
            variant="outline"
            size="lg"
            className="bg-surface text-ink"
            onClick={() => setSaving(true)}
          >
            Save to Asset Library
          </Button>
          <Button variant="primary" size="lg" disabled={presenting} onClick={() => void present()}>
            {presenting ? 'Opening…' : 'Present in class'}
          </Button>
        </div>
      </header>
      <AiNote className="mt-3">
        Written with AI. Leo can make mistakes, so check facts, answers and timings before you teach.
      </AiNote>
      {error ? <ErrorNote className="mt-4" message={error} /> : null}
      {saving && plan.data ? (
        <SaveDialog
          planId={planId}
          revision={plan.data.plan.revision}
          onClose={() => setSaving(false)}
          onEdit={onOpenEditor}
        />
      ) : null}

      {view === 'presentation' ? (
        <div className="mt-6 grid items-start gap-5 xl:grid-cols-[232px_minmax(0,1fr)_288px]">
          <nav
            aria-label="Sections"
            className="flex gap-2 overflow-x-auto xl:flex-col xl:overflow-visible"
          >
            {def.sections.map((s, i) => {
              const tone = s.role ? ROLE_TONE[s.role] : NEUTRAL_TONE;
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-current={i === index ? 'true' : undefined}
                  onClick={() => setIndex(i)}
                  className={cn(
                    'min-w-[200px] rounded-card border bg-surface px-4 py-3 text-left transition-colors duration-150 ease-standard xl:min-w-0',
                    i === index
                      ? 'border-brand ring-1 ring-brand'
                      : 'border-hairline hover:border-hairline-strong',
                  )}
                >
                  <span className={cn('block text-[12px] font-semibold', tone.text)}>
                    {times[i]![0]}–{times[i]![1]} min · {sectionLabel(s)}
                  </span>
                  <span className="mt-0.5 block text-[14px] font-semibold leading-snug text-ink">
                    {s.title}
                  </span>
                </button>
              );
            })}
          </nav>

          <article className="min-w-0 rounded-surface border border-hairline bg-surface p-5 sm:p-7">
            <div className="flex items-center justify-between gap-3">
              <RoleTag role={section.role}>
                {sectionLabel(section)} · {times[index]![0]}–{times[index]![1]} min
              </RoleTag>
              <span className="text-[13px] text-ink-dim">
                Slide {index + 1} of {def.sections.length}
              </span>
            </div>
            <h2 className="mt-3 text-[24px] font-bold leading-tight tracking-[-0.015em] text-ink sm:text-[28px]">
              {section.title}
            </h2>
            <SectionStage
              key={section.id}
              section={section}
              modelCache={modelCache}
              markerContext={{ topic: `${def.title}: ${section.title}`, audience: def.audience }}
              onAddMarkers={(studio) => saveMarkers(section.id, studio)}
            />
            <p className="mt-5 whitespace-pre-line text-[16px] leading-relaxed text-ink">
              {section.body}
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-hairline pt-5">
              <Button
                variant="outline"
                className="text-ink"
                disabled={index === 0}
                onClick={() => setIndex(index - 1)}
              >
                <ChevronLeft size={16} aria-hidden /> Previous
              </Button>
              <Button
                variant="outline"
                className="text-ink"
                disabled={index >= def.sections.length - 1}
                onClick={() => setIndex(index + 1)}
              >
                Next <ChevronRight size={16} aria-hidden />
              </Button>
              <Button variant="ghost" className="ml-auto" onClick={onOpenEditor}>
                Edit this lesson
              </Button>
            </div>
          </article>

          <TeacherNotes key={section.id} section={section} />
        </div>
      ) : (
        <article className="mx-auto mt-6 max-w-[780px] divide-y divide-hairline rounded-surface border border-hairline bg-surface">
          {def.sections.map((s, i) => (
            <section key={s.id} className="p-6 sm:p-8">
              <RoleTag role={s.role}>
                {sectionLabel(s)} · {times[i]![0]}–{times[i]![1]} min
              </RoleTag>
              <h2 className="mt-3 text-[22px] font-bold leading-tight tracking-[-0.015em] text-ink">
                {s.title}
              </h2>
              {s.visual && s.visual.kind !== 'none' ? <SectionStage section={s} modelCache={modelCache} /> : null}
              <p className="mt-4 whitespace-pre-line text-[16px] leading-relaxed text-ink">
                {s.body}
              </p>
            </section>
          ))}
        </article>
      )}
    </section>
  );
}

function SectionStage({
  section,
  modelCache,
  onAddMarkers,
  markerContext,
}: {
  section: Section;
  modelCache: ReturnType<typeof useLessonModels>;
  onAddMarkers?: (studio: NonNullable<Section['annotationStudio']>) => Promise<void>;
  markerContext?: { topic?: string; audience?: string };
}) {
  const url = sectionModelUrl(section);
  if (section.annotationStudio && url)
    return (
      <div className="mt-5">
        <div className="overflow-hidden rounded-card">
          <AnnotationStudioFrame
            title={section.title}
            document={section.annotationStudio}
            modelUrl={url}
            modelCache={modelCache}
            modelFormat={section.visual?.kind === 'asset' ? section.visual.media.format : 'glb'}
            mode="play"
            onAddMarkers={onAddMarkers}
            markerContext={markerContext}
          />
        </div>
        <p className="mt-2 text-[13px] text-ink-dim">
          Tap a numbered point to open its note. Drag or use the buttons to turn the model.
        </p>
      </div>
    );
  if (section.visual && section.visual.kind !== 'none')
    return (
      <div className="wizard-stage mt-5 overflow-hidden rounded-card">
        <LessonSectionVisual visual={section.visual} />
      </div>
    );
  return null;
}

function TeacherNotes({ section }: { section: Section }) {
  const [left, setLeft] = useState(section.minutes * 60);
  const [running, setRunning] = useState(false);
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [running]);
  useEffect(() => {
    if (left === 0) setRunning(false);
  }, [left]);
  const mm = String(Math.floor(left / 60)).padStart(2, '0');
  const ss = String(left % 60).padStart(2, '0');
  const studio = section.annotationStudio;
  const asks = [...(studio?.annotations ?? [])]
    .sort((a, b) => a.order_index - b.order_index)
    .map((a) => {
      const all = studio!.translations.filter((t) => t.annotation_id === a.id);
      const t = all.find((x) => x.language_code === studio!.scene.default_language) ?? all[0];
      return t?.ask ? { title: t.title || a.label, ask: t.ask } : null;
    })
    .filter((x): x is { title: string; ask: string } => !!x);
  return (
    <aside
      aria-label="Teacher notes"
      className="rounded-surface border border-hairline bg-surface p-5 xl:sticky xl:top-6"
    >
      <p className="text-[12px] font-bold tracking-[0.08em] text-ink-dim">TEACHER NOTES</p>
      <div className="mt-3 flex items-end justify-between gap-3">
        <div>
          <p
            className={cn(
              'text-[40px] font-bold leading-none tabular-nums tracking-[-0.02em]',
              left === 0 ? 'text-state-rejected' : 'text-ink',
            )}
            aria-live="off"
          >
            {mm}:{ss}
          </p>
          <p className="mt-2 text-[13px] text-ink-dim">
            {left === 0 ? 'Time’s up for this section' : 'Time for this section'}
          </p>
        </div>
        <div className="flex gap-1.5">
          <Button
            variant="outline"
            size="icon"
            className="text-ink"
            aria-label={running ? 'Pause timer' : 'Start timer'}
            onClick={() => setRunning(!running)}
          >
            {running ? <Pause size={15} /> : <Play size={15} />}
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="text-ink"
            aria-label="Reset timer"
            onClick={() => {
              setRunning(false);
              setLeft(section.minutes * 60);
            }}
          >
            <RotateCcw size={15} />
          </Button>
        </div>
      </div>
      <p className="mt-5 whitespace-pre-line text-[15px] leading-relaxed text-ink">
        {section.notes || 'No notes for this section yet. Add them in the lesson editor.'}
      </p>
      {asks.length > 0 ? (
        <div className="mt-5 border-t border-hairline pt-4">
          <p className="text-[12px] font-bold tracking-[0.08em] text-ink-dim">ASK THE CLASS</p>
          <ol className="mt-2 space-y-3">
            {asks.map((a, i) => (
              <li key={i} className="flex gap-2.5 text-[14px] leading-relaxed">
                <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#ea580c] text-[11px] font-bold text-white">
                  {i + 1}
                </span>
                <span>
                  <span className="font-semibold text-ink">{a.title}.</span>{' '}
                  <span className="text-ink-dim">{a.ask}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </aside>
  );
}

function SaveDialog({
  planId,
  revision,
  onClose,
  onEdit,
}: {
  planId: string;
  revision: number;
  onClose: () => void;
  onEdit: () => void;
}) {
  const [review, setReview] = useState<Record<string, boolean>>({});
  const [visibility, setVisibility] = useState<'private' | 'institution'>('institution');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ id: string; tenantId: string } | null>(null);
  const checks = [
    ['facts', 'I’ve read the facts and explanations'],
    ['answers', 'I’ve checked every quiz answer'],
    ['mappings', 'I’ve opened the 3D models and their hotspots'],
    ['rights', 'I’m allowed to share these materials'],
  ] as const;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-[60] grid place-items-center bg-[rgb(22_27_46/0.45)] p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="wizard-save-title"
        className="w-full max-w-[500px] rounded-surface border border-hairline bg-surface p-6 shadow-float sm:p-7"
      >
        <h2 id="wizard-save-title" className="text-[20px] font-bold tracking-[-0.015em] text-ink">
          Save to Asset Library
        </h2>
        {done ? (
          <>
            <p className="mt-3 text-[15px] leading-relaxed text-ink-dim">
              Saved.{' '}
              {visibility === 'institution'
                ? 'Teachers in your institution can now find and teach it.'
                : 'It’s in your library and only you can see it.'}
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <Button variant="outline" className="text-ink" onClick={onClose}>
                Close
              </Button>
              <Link
                className={buttonVariants({ variant: 'primary' })}
                href={`/workspace/lessons/${done.id}?tenant=${done.tenantId}`}
              >
                Open saved lesson
              </Link>
            </div>
          </>
        ) : (
          <>
            <p className="mt-2 text-[14px] leading-relaxed text-ink-dim">
              This saves a fixed copy. Edits you make later stay in your draft until you save again.
            </p>
            <FieldLabel>
              <span className="mt-5 block">Who can use it</span>
            </FieldLabel>
            <div className="flex gap-2" role="radiogroup" aria-label="Who can use it">
              <Choice
                selected={visibility === 'institution'}
                onClick={() => setVisibility('institution')}
              >
                My institution
              </Choice>
              <Choice selected={visibility === 'private'} onClick={() => setVisibility('private')}>
                Only me
              </Choice>
            </div>
            <fieldset className="mt-5">
              <legend className="mb-1 text-[14px] font-semibold text-ink">Before you save</legend>
              {checks.map(([key, label]) => (
                <label
                  key={key}
                  className="flex min-h-10 cursor-pointer items-center gap-3 text-[14px] text-ink"
                >
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[var(--fc-heat)]"
                    checked={!!review[key]}
                    onChange={(e) => setReview({ ...review, [key]: e.target.checked })}
                  />
                  {label}
                </label>
              ))}
            </fieldset>
            {error ? <ErrorNote className="mt-4" message={error} /> : null}
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Button variant="ghost" onClick={onEdit}>
                Review in editor
              </Button>
              <Button variant="outline" className="ml-auto text-ink" onClick={onClose}>
                Cancel
              </Button>
              <Button
                variant="primary"
                disabled={busy || !checks.every(([k]) => review[k])}
                onClick={async () => {
                  setBusy(true);
                  setError('');
                  try {
                    const r = await apiFetch<{
                      release: { id: string; tenantId: string };
                    }>(`/learning/lesson-plans/${planId}/publish`, {
                      method: 'POST',
                      body: {
                        revision,
                        visibility,
                        review: {
                          facts: true,
                          answers: true,
                          mappings: true,
                          rights: true,
                        },
                      },
                    });
                    setDone(r.release);
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {busy ? 'Saving…' : 'Save'}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
