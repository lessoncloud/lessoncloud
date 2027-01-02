'use client';
import { noteActivity } from '../lib/activity';
/**
 * The lesson workspace: one conversation with Leo. A question gets an answer. A request for a lesson
 * starts the work at once, and a panel opens beside the chat only when there is something to pick or
 * review. Every lesson conversation is saved as a session.
 */
import { rankWizardModels } from '../lib/wizard-model-matches';
import {
  bloomEvidence, bloomLevels, inferBloom, LESSON_CATEGORIES,
  PRESENTATION_TEMPLATES, lessonGoalSchema, flowBandFor, flows, suggestFlow,
  type BloomLevel, type FlowSettings, type LessonGoal, type PresentationTemplateId,
} from '@lessoncloud/types';
import { Search as MysteryIcon, Route, Layers, Scale, Layout, PenLine, Eye, Columns2, Vote, Users, Sigma, ZoomIn, ScrollText, LayoutList, type LucideIcon } from 'lucide-react';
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
  Upload,
  X,
  FileText,
  History,
  Minus,
  MonitorPlay,
  Plus,
  RotateCcw,
  Search,
} from 'lucide-react';
import { AiNote } from './ai-note';
import { ChatHistory, chatPath, when } from './chat-history';
import { Confetti } from './confetti';
import { LessonPreview } from './lesson-preview';
import { OrbitMark } from './orbit-loader';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import {
  CLASS_CHOICES,
  LENGTH_CHOICES,
  LESSON_LANGUAGES,
  roleLabel,
  mergeBrief,
  lacksTopic,
  promptIntent,
  simulationRequest,
  ruleIntent,
  outlineProblems,
  outlineTimes,
  type BriefField,
  type LessonBrief,
  type LessonLanguage,
  type LessonOutline,
  type LessonSectionRole,
  type LessonSessionSummary,
  type LessonTurn,
  type LessonTurnStage,
  type OutlineSection,
  type WizardModel,
  maxModelsFor,
  modelSubjectsFromPrompt,
} from '@lessoncloud/types';

import { ApiRequestError, apiFetch } from '../lib/api';
import { SOURCE_ACCEPT, uploadSource } from '../lib/source-upload';
import { useNotify, useWatchJob } from '../lib/browser-notify';
import { NotifyOffer } from './browser-notifications';
import {
  modelPercent,
  modelStage,
  type ModelStage,
  saveSketchfabModel,
  subscribeModelProgress,
} from '../lib/annotation-studio';
import { cn } from '../lib/cn';
import { buildSimulationPath, modelLabPath, simulationBuilderPath } from '../lib/studio-paths';
import { createLessonPath } from '../lib/workspace-nav';
import { BrandLogo } from './brand-logo';
import { ListenButton } from './listen-button';
import st from './lesson-studio.module.css';
import type { AgentActivityStep } from './agent-activity';
import { Button } from './ui/button';
import { Skeleton } from './ui/feedback';
import { InlineProblem, LoadProblem } from './ui/problem';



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
        'overflow-clip rounded-card border border-hairline bg-surface shadow-panel',
        className,
      )}
    >
      {children}
    </div>
  );
}

function CardFooter({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-3 border-t border-hairline bg-[#fbfbfc] px-5 py-3">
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
  start,
}: {
  value: string;
  /** Shown at the left of the bottom row. */
  start?: ReactNode;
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
        {start}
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
  | { id: string; kind: 'agent'; text: string; links?: { label: string; href?: string; lesson?: string; audience?: string }[] }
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
      /** The chosen Sketchfab models need an account: offer to connect it, or to pick others. */
      connect?: true;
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
  if (session.planId) return 'built';
  const open = [...session.entries]
    .reverse()
    .find((e) => (e.kind === 'details' || e.kind === 'models' || e.kind === 'outline') && e.open);
  // The class question before there is a plan; later the same card only edits it.
  if (open?.kind === 'details' && !session.outline) return 'details';
  if (open?.kind === 'models') return 'models';
  if (open?.kind === 'outline' || session.outline) return 'outline';
  return session.brief ? 'details' : 'start';
}

/** The parts of a conversation the server keeps. */
const savedPart = ({ entries, brief, chosen, sources, outline, baseline, outlineMode, planId }: Session) => ({
  entries, brief, chosen, sources, outline, baseline, outlineMode, planId,
});

/** What Leo needs to answer a question about what is on screen. */
function turnContext(session: Session) {
  return {
    ...(session.outline
      ? {
          title: session.outline.title.slice(0, 200),
          sections: session.outline.sections
            .slice(0, 12)
            .map((s) => ({ title: s.title.slice(0, 200), minutes: s.minutes })),
        }
      : {}),
    models: session.chosen.map((m) => m.title.slice(0, 300)),
    history: session.entries
      .filter((e): e is Extract<Entry, { kind: 'user' | 'agent' }> => e.kind === 'user' || e.kind === 'agent')
      .slice(-6)
      .map((e) => ({ role: e.kind === 'user' ? ('teacher' as const) : ('leo' as const), text: e.text.slice(0, 600) })),
  };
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

/** The request in the teacher's words, with its topic when they only pointed at one ("on that"). */
function lessonPrompt(session: Session) {
  const text = session.entries.find((e) => e.kind === 'user')?.text ?? '';
  const topic = session.brief?.topic ?? '';
  return text.toLowerCase().includes(topic.toLowerCase()) ? text : `${topic}. ${text}`;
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

export function LessonWizard({ initialPrompt, guided = false }: { initialPrompt?: string; guided?: boolean } = {}) {
  const router = useRouter();
  const [session, setSession] = useState<Session>(EMPTY);
  const [restored, setRestored] = useState(false);
  const queries = useQueryClient();
  /** The learning goals being edited, before Continue saves them into the brief. */
  const [plan, setPlan] = useState<{ goal: Partial<LessonGoal>; kind?: FlowKind; format: Format } | null>(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState<SaveProgress[] | null>(null);
  const [threadId, setThreadId] = useState('');
  const [history, setHistory] = useState(false);
  const [attach, setAttach] = useState<'models' | 'sources' | null>(null);
  const [loadError, setLoadError] = useState('');
  const thread = useRef('');
  thread.current = threadId;
  const lastMessage = useRef('');
  const sending = useRef(false);
  const watchJob = useWatchJob();
  const notifyHere = useNotify();
  const confirmKey = useRef('');
  /** Changes when another conversation opens, so late answers for the old one are dropped. */
  const epoch = useRef(0);
  const creating = useRef<Promise<string> | null>(null);
  const goals = useRef<Promise<void> | null>(null);
  /** What was said before there was a lesson. */
  const [talk, setTalk] = useState<Entry[]>([]);
  /** Which half a phone shows. */
  const [side, setSide] = useState<'chat' | 'work'>('chat');
  const messages = useRef<HTMLElement>(null);
  const work = useRef<HTMLElement>(null);
  // Always the latest session, for async steps that outlive a render.
  const live = useRef(session);
  live.current = session;

  /** Opens a saved conversation from history (or `?session=`), picking up where it stopped. */
  const open = useCallback(async (id: string) => {
    const at = ++epoch.current;
    creating.current = null;
    goals.current = null;
    wanted.current = '';
    setLoadError('');
    try {
      const saved = await apiFetch<{ id: string; session: Session }>(
        `/learning/lesson-wizard/sessions/${id}`,
      );
      if (epoch.current !== at) return;
      const { session: next, unsent } = resume({ ...EMPTY, ...saved.session });
      stored.current = JSON.stringify(savedPart({ ...EMPTY, ...saved.session }));
      live.current = next;
      setSession(next);
      setDraft(unsent);
      // On a phone, show whatever is waiting to be picked or opened.
      setSide(next.entries.some((e) => (e.kind === 'models' && e.open) || e.kind === 'outline' || e.kind === 'build') ? 'work' : 'chat');
      setPlan(null);
      setTalk([]);
      setThreadId(saved.id);
      confirmKey.current = '';
    } catch (error) {
      setLoadError((error as Error).message);
    }
  }, []);

  // `?lesson=` opens a lesson, `?session=` a saved conversation; a prompt typed on the console home
  // carries over.
  const startPrompt = useRef(initialPrompt);
  useEffect(() => {
    // A prompt from the workspace home: Leo reads it and answers here.
    if (startPrompt.current?.trim()) {
      const first = startPrompt.current.trim().slice(0, 2000);
      startPrompt.current = undefined;
      setRestored(true);
      void intake(first);
      return;
    }
    // The dialog belongs to the page behind it. Never consume that page's query or draft.
    if (guided) {
      setRestored(true);
      return;
    }
    const q = new URLSearchParams(location.search);
    if (q.get('attach') === 'sources') setAttach('sources');
    const lesson = q.get('lesson');
    const saved = q.get('session');
    const start = sessionStorage.getItem('void-start-prompt');
    if (start !== null) {
      setDraft(start.slice(0, 2000));
      sessionStorage.removeItem('void-start-prompt');
    }
    // "Use in a new lesson" on My sources.
    const picked = (q.get('sources') ?? '').split(',').filter((id) => SESSION_RE.test(id)).slice(0, 20);
    if (picked.length && !saved && !lesson)
      void apiFetch<{ sources: SourceRow[] }>('/learning/sources')
        .then(({ sources }) => {
          const ready = sources.filter((x) => picked.includes(x.id) && x.status === 'ready');
          update((x) => ({
            ...x,
            sources: [...x.sources, ...ready.filter((r) => !x.sources.some((o) => o.id === r.id)).map((r) => ({ id: r.id, title: r.title.slice(0, 300) }))].slice(0, 20),
          }));
          if (ready.length < picked.length) setLoadError('Some of the material you chose is no longer available.');
        })
        .catch((error) => setLoadError((error as Error).message));
    if (lesson && SESSION_RE.test(lesson)) {
      // A finished lesson opens on its draft page, the same page as everywhere else.
      router.replace(`/workspace/drafts/${lesson}`);
      return;
    } else if (saved && SESSION_RE.test(saved)) void open(saved).finally(() => setRestored(true));
    else setRestored(true);
  }, [open, guided]);

  // Every change is saved to the conversation's thread, so history always shows the latest state.
  // A failed save is retried (2 s, 5 s, 15 s, 30 s); a newer change replaces it. Until the latest
  // state is stored, leaving the page asks for confirmation.
  const unsaved = useRef(false);
  // What the server holds. Opening a conversation changes nothing, so it keeps its place in history.
  const stored = useRef('');
  /** A request for a lesson that didn't say what it is about, while Leo waits for the topic. */
  const wanted = useRef('');
  // The address follows the conversation, so a reload or a copied link comes back to it.
  useEffect(() => {
    if (!guided && threadId) window.history.replaceState(null, '', `${createLessonPath}?session=${threadId}`);
  }, [threadId, guided]);
  useEffect(() => {
    if (!restored || !threadId || !session.entries.length) return;
    const body = savedPart(session);
    const text = JSON.stringify(body);
    if (text === stored.current) {
      unsaved.current = false;
      return;
    }
    unsaved.current = true;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const delays = [2000, 5000, 15000, 30000];
    const attempt = (tries: number) => {
      stored.current = '';
      apiFetch(`/learning/lesson-wizard/sessions/${threadId}`, { method: 'PUT', body })
        .then(() => {
          if (cancelled) return;
          unsaved.current = false;
          stored.current = text;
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
    // Asked for twice at once (while the lesson starts, say), it is still created once.
    creating.current ??= createThread(initial, epoch.current).finally(() => {
      creating.current = null;
    });
    return creating.current;
  }
  async function createThread(initial: Session, at: number) {
    const created = await apiFetch<{ id: string }>('/learning/lesson-wizard/sessions', {
      method: 'POST',
      body: savedPart(initial),
    });
    if (epoch.current === at) {
      thread.current = created.id;
      setThreadId(created.id);
    }
    return created.id;
  }

  const update = useCallback((change: (s: Session) => Session) => {
    setSession((s) => {
      const next = change(s);
      live.current = next;
      return next;
    });
  }, []);
  const push = (...entries: Entry[]) => {
    update((s) => ({ ...s, entries: [...s.entries, ...entries] }));
  };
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
      terms: terms || modelSearchTerms(goalOf(brief.goal).topic || brief.topic),
      open: true,
    });
  }

  const say = (text: string, links?: Extract<Entry, { kind: 'agent' }>['links']) =>
    setTalk((t) => [...t, { id: uid(), kind: 'agent', text, ...(links ? { links } : {}) }]);

  /** A message before there is a lesson: answer it, point somewhere else, or start the lesson. */
  async function intake(message: string) {
    if (sending.current) return;
    setDraft('');
    setSide('chat');
    // Clear requests and greetings are recognised here, so nobody waits for an AI to read them.
    const quick = promptIntent(message);
    const sourceIds = live.current.sources.map((source) => source.id);
    const readFiles = sourceIds.length > 0 && quick.intent !== 'simulation' && !(quick.sure && quick.intent === 'chat');
    if (!readFiles && quick.sure && quick.intent === 'lesson') return startLesson(message);
    const buildSimulation = () =>
      say('I can build that as an interactive 3D simulation. It opens in the Scene Builder, where you can change it by asking.', [
        {
          label: 'Build the simulation',
          href: simulationRequest(message)?.topic === false ? simulationBuilderPath : buildSimulationPath(message),
        },
      ]);
    const history = talk
      .filter((e): e is Extract<Entry, { kind: 'user' | 'agent' }> => e.kind === 'user' || e.kind === 'agent')
      .slice(-6)
      .map((e) => ({ role: e.kind === 'user' ? 'teacher' : 'leo', text: e.text.slice(0, 1500) }));
    // The answer to "What should it be about?".
    if (!readFiles && wanted.current && quick.intent === 'lesson' && !lacksTopic(message)) return startLesson(message);
    const id = uid();
    setTalk((t) => [...t, { id, kind: 'user', text: message }]);
    if (quick.sure && quick.intent === 'simulation') return buildSimulation();
    const askTopic = () => {
      wanted.current = message;
      say('Sure. What should it be about?');
    };
    if (!readFiles && quick.intent === 'lesson' && lacksTopic(message)) {
      const model = live.current.chosen[0];
      if (model) {
        setTalk((t) => t.filter((e) => e.id !== id));
        return startLesson(message, model.title);
      }
      // With something said before, the topic may be there; the AI reads the conversation.
      if (!talk.length) return askTopic();
    }
    if (!readFiles && quick.sure)
      return say(
        /thank|ok/i.test(message)
          ? 'You’re welcome. Ask me anything, or tell me what to teach next.'
          : 'Hi! What are you teaching next? You can also just ask me something.',
      );
    sending.current = true;
    setBusy(true);
    const at = epoch.current;
    let routed: { intent: string; audience?: string; topic: string | null; reply?: string | null } = { intent: quick.intent, topic: null };
    try {
      routed = await apiFetch<typeof routed>('/learning/home/intent', { method: 'POST', body: { prompt: message, history, sourceIds } });
    } catch (error) {
      if (readFiles || quick.intent !== 'lesson') routed = { intent: 'chat', topic: null, reply: `I couldn’t answer that: ${(error as Error).message}` };
    } finally {
      sending.current = false;
      setBusy(false);
    }
    if (epoch.current !== at) return;
    const lessonOn = routed.topic ? [{ label: `Make a lesson on ${routed.topic}`, lesson: routed.topic, audience: routed.audience }] : [];
    if (routed.intent === 'simulation') buildSimulation();
    else if (routed.intent === 'model')
      say('That’s a job for the 3D Model Lab, where you can label and prepare 3D models.', [{ label: 'Open the 3D Model Lab', href: modelLabPath }, ...lessonOn]);
    else if (routed.intent === 'find')
      say('Here’s where your lessons are.', [
        { label: 'Search my lessons', href: `/workspace/lessons?q=${encodeURIComponent(routed.topic || message)}` },
      ]);
    else if (routed.intent === 'help')
      say(routed.reply || 'The help pages explain how each part works.', [{ label: 'Open help', href: '/workspace/help' }]);
    else if (routed.intent === 'lesson' && !routed.topic && lacksTopic(message)) askTopic();
    else if (routed.intent === 'chat') say(routed.reply || 'Tell me a little more about what you need.', lessonOn);
    else {
      // The request opens the lesson, so it moves from the talk into it.
      setTalk((t) => t.filter((e) => e.id !== id));
      startLesson(message, routed.topic, routed.audience);
    }
  }

  /** Start working on a lesson straight away. Only a missing class is asked for. */
  function startLesson(message: string, topic?: string | null, sourceAudience?: string) {
    const read = mergeBrief(undefined, message);
    // "Create a lesson for class 8", then "light": the class was in the first message.
    const first = wanted.current ? mergeBrief(undefined, wanted.current) : undefined;
    wanted.current = '';
    const brief: LessonBrief = {
      ...read,
      topic: topic || read.topic,
      audience: read.audience ?? first?.audience ?? sourceAudience ?? null,
      minutes: read.minutes ?? first?.minutes ?? 40,
      language: read.language ?? first?.language ?? 'en',
      format: read.format ?? first?.format ?? 'presentation',
    };
    const next: Session = {
      ...EMPTY,
      brief,
      chosen: live.current.chosen,
      sources: live.current.sources,
      entries: [{ id: uid(), kind: 'user', text: message }],
    };
    live.current = next;
    setSession(next);
    setPlan(null);
    confirmKey.current = '';
    // Saved in the background; the work doesn't wait for it.
    void ensureThread(next).catch((error) => setLoadError((error as Error).message));
    noteActivity('lesson_requested');
    if (!brief.audience) {
      noteActivity('grade_requested');
      if (next.sources.length) noteActivity('grade_with_files');
    }
    if (brief.audience) void proceed(brief, !(read.minutes ?? first?.minutes));
    else
      push(
        { id: uid(), kind: 'agent', text: `${brief.topic}: good choice. Who is it for?` },
        { id: uid(), kind: 'details', fields: ['audience'], open: true },
      );
  }

  /** With the topic and class known: set the goals in the background and get to the 3D models. */
  async function proceed(brief: LessonBrief, assumedLength: boolean) {
    void prepareGoals(brief);
    const length = assumedLength ? ` I’m planning ${brief.minutes} minutes; tell me if it’s different.` : '';
    if (live.current.chosen.length) {
      push({ id: uid(), kind: 'agent', text: `Building it around ${listOf(live.current.chosen.map((m) => m.title))}.${length}` });
      await planOutline(brief);
      return;
    }
    push({ id: uid(), kind: 'agent', text: `Please choose your 3D model. I’ll mark the best match.${length}` });
    offerModels(brief, '');
    setSide('work');
  }

  /** Leo sets the learning goals itself. The teacher can change them, but never has to. */
  function prepareGoals(brief: LessonBrief): Promise<void> {
    const at = epoch.current;
    const activity = uid();
    const prompt = lessonPrompt(live.current);
    push({ id: activity, kind: 'activity', label: 'Setting the learning goals', done: false });
    goals.current = queries
      .fetchQuery(focusQuery(prompt, brief.audience ?? undefined))
      .then((focus) => {
        if (epoch.current !== at) return;
        const objectives = focus.objectives.slice(0, 4);
        update((s) => ({
          ...s,
          brief: s.brief && {
            ...s.brief,
            goal: s.brief.goal ?? {
              objectives,
              bloomLevels: objectives.map((o, i) => focus.bloomLevels[i] ?? inferBloom(o)),
              subject: focus.subjects[0] ?? 'General',
              ...(focus.topics[0] ? { topic: focus.topics[0] } : {}),
              ...(focus.classification ? { classification: focus.classification } : {}),
              templateId: focus.templateId,
              ...(focus.focusProvenance ? { focusProvenance: focus.focusProvenance } : {}),
            },
          },
        }));
        patch(activity, { label: `Set ${objectives.length} learning goals`, done: true });
      })
      .catch(() => {
        // The outline is planned from the topic alone.
        if (epoch.current === at) update((s) => ({ ...s, entries: s.entries.filter((e) => e.id !== activity) }));
      });
    return goals.current;
  }

  /** The class, from a tapped choice or typed words. */
  function answerClass(message: string, audience: string) {
    const s = live.current;
    if (!s.brief) return;
    const said = mergeBrief(s.brief, message);
    const brief: LessonBrief = { ...said, audience };
    closeCards();
    update((x) => ({ ...x, brief }));
    push({ id: uid(), kind: 'user', text: message });
    void proceed(brief, said.minutes === 40 && !/40/.test(message + lessonPrompt(s)));
  }

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy || sending.current) return;
    const before = live.current;
    const brief = before.brief;
    if (!brief) return intake(message);
    const stage = stageOf(before);
    setDraft('');
    if (stage === 'details' && !brief.audience) {
      const named = mergeBrief(brief, message).audience;
      // "Nursery" or "my evening batch" is a class too, even if no rule knows it.
      if (named || (message.length <= 60 && !/\?\s*$/.test(message))) return answerClass(message, named ?? message);
    }
    if (stage === 'outline' && before.outline && ruleIntent(message, stage) === 'build') {
      push({ id: uid(), kind: 'user', text: message });
      return build();
    }
    sending.current = true;
    lastMessage.current = message;
    setBusy(true);
    const reading = uid();
    push({ id: uid(), kind: 'user', text: message }, { id: reading, kind: 'activity', label: 'Thinking', done: false });
    try {
      const turn = await apiFetch<LessonTurn>('/learning/lesson-wizard/turn', {
        method: 'POST',
        body: { message, stage, brief, context: turnContext(before), sourceIds: before.sources.map((s) => s.id) },
      });
      // Goals may have arrived while Leo was reading.
      const goal = turn.brief.goal ?? live.current.brief?.goal;
      const nextBrief: LessonBrief = { ...turn.brief, ...(goal ? { goal } : {}) };
      update((s) => ({ ...s, brief: nextBrief, entries: s.entries.filter((e) => e.id !== reading) }));
      if (turn.action !== 'reply' && turn.action !== 'revise_lesson') closeCards();
      push({ id: uid(), kind: 'agent', text: turn.reply });
      if (turn.action === 'ask') push({ id: uid(), kind: 'details', fields: ['audience'], open: true });
      else if (turn.action === 'find_models') offerModels(nextBrief, turn.searchTerms);
      else if (turn.action === 'draft_outline') await planOutline(nextBrief);
      else if (turn.action === 'revise_outline')
        await planOutline(nextBrief, live.current.outline ? message : undefined);
      else if (turn.action === 'build') await build();
      // A change to a finished lesson is made by the agent on the same thread.
      else if (turn.action === 'revise_lesson') await revise(message);
    } catch (error) {
      update((s) => ({ ...s, entries: s.entries.filter((e) => e.id !== reading) }));
      fail(error, 'turn');
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  /** `withoutModel`: the teacher chose to go on without a 3D model. An outline made that way can still be changed. */
  async function planOutline(asked: LessonBrief, feedback?: string, withoutModel = false) {
    const s = live.current;
    if (!s.chosen.length && !withoutModel && !(s.outline && !s.outline.sections.some((x) => x.modelReference))) {
      push({
        id: uid(),
        kind: 'agent',
        text: 'Pick a 3D model first, or choose Continue without a model.',
      });
      offerModels(asked, '');
      return;
    }
    let brief = asked;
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
    setSide('work');
    try {
      if (!brief.goal && goals.current) {
        // Usually ready long before this; never held up for more than a few seconds.
        await Promise.race([goals.current, new Promise((resolve) => setTimeout(resolve, 6000))]);
        const goal = live.current.brief?.goal;
        if (goal) brief = { ...brief, goal };
      }
      const result = await apiFetch<{
        outline: LessonOutline;
        mode: 'ai' | 'template';
        sources?: { used: string[]; unread: string[] };
      }>('/learning/lesson-wizard/outline', {
        method: 'POST',
        body: {
          prompt: brief.topic.slice(0, 600),
          ...(brief.flow ? { flow: { ...brief.flow, band: flowBandFor(brief.audience) } } : {}),
          ...(brief.goal ? { goal: brief.goal } : {}),
          ...(brief.curriculum ? { curriculum: brief.curriculum } : {}),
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
      const { used = [], unread = [] } = result.sources ?? {};
      const about = [
        feedback ? '' : 'Here’s the plan. Build it, or tell me what to change.',
        feedback || !used.length
          ? ''
          : result.mode === 'ai'
            ? `I planned it from ${listOf(used)}, and I’ll write the lesson from it too.`
            : `This is a standard outline, so it doesn’t use ${listOf(used)} yet.`,
        feedback || !unread.length
          ? ''
          : `I found no words in ${listOf(unread)}, so I can’t use ${unread.length === 1 ? 'it' : 'them'}. Photos and scans need typed text.`,
      ].filter(Boolean);
      if (about.length) push({ id: uid(), kind: 'agent', text: about.join(' ') });
      push({ id: uid(), kind: 'outline', open: true });
      noteActivity('outline_ready');
      notifyHere('Your lesson plan is ready to check', `“${result.outline.title}”. Build it, or ask for changes.`);
    } catch (error) {
      patch(activity, {
        label: 'Couldn’t plan the class',
        done: true,
        failed: true,
      });
      noteActivity('outline_failed');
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
    watchJob(r.taskId, 'change', s.outline?.title);
  }

  async function build() {
    const s = live.current;
    if (!s.outline || !s.brief) return;
    const { brief, outline, chosen } = s;
    const minutes = brief.minutes ?? 40;
    setBusy(true);
    const starting = uid();
    push({ id: starting, kind: 'activity', label: 'Starting your lesson', done: false });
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
            visualPreference: chosen.length ? 'model' : 'none',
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
      patch(starting, { label: 'Started your lesson', done: true });
      push(
        {
          id: uid(),
          kind: 'agent',
          text: 'I’m writing your lesson. You can leave this page; it will be in History.',
        },
        { id: uid(), kind: 'build', taskId: r.taskId },
      );
      watchJob(r.taskId, 'lesson', outline.title);
    } catch (error) {
      update((x) => ({ ...x, entries: x.entries.filter((e) => e.id !== starting) }));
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
    offerModels(brief, '');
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
        else failures.push(model.title);
      }
    }));
    if (needsConnect) {
      // Every download fails the same way until the account is connected: say what to do.
      patch(activity, { label: `Couldn’t wire models into ${into}`, done: true, failed: true });
      push({
        id: uid(),
        kind: 'error',
        text: 'Models from Sketchfab need your Sketchfab account. Connect it once, or choose a model from the MSS library.',
        connect: true,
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
        text: `${failures.length} of ${pending.length} models aren’t saved yet. Press Plan the class to try those again, or deselect them to go on without.`,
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
    if (!s.brief || busy) return;
    update((x) => ({ ...x, entries: x.entries.filter((e) => e.kind !== 'error') }));
    setSaving(null);
    setBusy(true);
    // The choice reads first in the chat, then the work it started.
    const choice = uid();
    push({ id: choice, kind: 'user', text: s.chosen.length ? `Use ${listOf(s.chosen.map((m) => m.title))}` : 'Go on without a 3D model' });
    let saved = false;
    try {
      saved = !s.chosen.length || (await saveSketchfabModels());
    } finally {
      setBusy(false);
    }
    if (!saved) {
      // Nothing was used yet; the picker is still open to try again or choose another.
      update((x) => ({ ...x, entries: x.entries.filter((e) => e.id !== choice) }));
      return;
    }
    closeCards();
    // Goals may have arrived while the models were being saved.
    void planOutline(live.current.brief ?? s.brief, s.outline && s.chosen.length ? 'Use the newly chosen 3D models.' : undefined, !s.chosen.length);
  }

  function editDetails() {
    closeCards();
    push({ id: uid(), kind: 'details', fields: ['audience', 'minutes', 'language', 'format'], open: true });
  }

  function editGoals() {
    const brief = live.current.brief;
    if (!brief) return;
    setPlan({ goal: goalOf(brief.goal), kind: brief.flow?.kind ?? 'freeform', format: brief.format ?? 'presentation' });
  }

  /** Save edited goals. A plan that already exists is made again from them. */
  function saveGoals() {
    const brief = live.current.brief;
    if (!plan || !brief) return;
    const { goal, kind, format } = plan;
    const objectives = (goal.objectives ?? []).map((o) => o.trim()).filter(Boolean).slice(0, 8);
    const subject = goal.subject?.trim();
    if (!objectives.length || !subject) return;
    const next: LessonBrief = {
      ...brief,
      format,
      goal: {
        ...goal, topic: goal.topic?.trim() || undefined, objectives, subject,
        bloomLevels: objectives.map((o, i) => goal.bloomLevels?.[i] ?? inferBloom(o)),
      },
      // A guided flow shapes the slides; its grade band follows the class.
      flow:
        format === 'presentation' && kind && kind !== 'freeform'
          ? { kind, objective: objectives.join('; ').slice(0, 200), subject, band: flowBandFor(brief.audience) }
          : undefined,
    };
    update((s) => ({ ...s, brief: next }));
    setPlan(null);
    if (live.current.outline) {
      closeCards();
      void planOutline(next);
    }
  }

  function changeModels() {
    const brief = live.current.brief;
    if (!brief) return;
    closeCards();
    offerModels(brief, '');
  }

  function startOver() {
    epoch.current++;
    creating.current = null;
    goals.current = null;
    wanted.current = '';
    setTalk([]);
    setPlan(null);
    setBusy(false);
    sending.current = false;
    setSide('chat');
    if (!guided) window.history.replaceState(null, '', createLessonPath);
    confirmKey.current = '';
    setSession(EMPTY);
    live.current = EMPTY;
    thread.current = '';
    setThreadId('');
    setDraft('');
    setLoadError('');
    setHistory(false);
  }

  function openFromHistory(item: LessonSessionSummary) {
    setHistory(false);
    if (item.kind === 'chat') {
      router.push(chatPath(item));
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
        <ChatHistory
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

  const card = [...session.entries]
    .reverse()
    .find((e) => e.kind === 'build' || ('open' in e && e.open));
  const planning = session.entries.find((e) => e.kind === 'activity' && !!e.plan && !e.done && !e.failed);
  // The class is asked in the chat; everything bigger gets the panel. After a failed plan the last
  // outline is still there to go back to.
  const asking = card?.kind === 'details' && card.fields.length === 1 ? card : undefined;
  const shown = asking
    ? undefined
    : (card ?? planning ?? session.entries.filter((e) => e.kind === 'outline').at(-1));
  const panel = plan ? 'goals' : (shown?.kind ?? null);
  const buildTask = session.entries.filter((e) => e.kind === 'build').at(-1)?.taskId ?? '';
  const task = useTask(buildTask);
  const running = !!buildTask && !['completed', 'failed', 'cancelled', 'expired'].includes(task.data?.task.status ?? '');
  // An old error has been dealt with; only the newest still needs an answer.
  const spoken = [...talk, ...session.entries].filter((e) => e.kind !== 'build' && !('open' in e));
  const said = spoken.filter((e) => e.kind !== 'error' || e === spoken.at(-1));
  const newest = said.at(-1);
  useEffect(() => {
    const box = messages.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [newest, said.length, busy, side, asking]);
  useEffect(() => {
    if (work.current) work.current.scrollTop = 0;
  }, [panel]);
  // Ready to type whenever it is the teacher's turn, unless they are using something else.
  useEffect(() => {
    if (restored && !busy && document.activeElement === document.body && window.matchMedia('(pointer: fine)').matches)
      document.querySelector<HTMLTextAreaElement>('#lesson-reply')?.focus({ preventScroll: true });
  }, [restored, busy]);

  const viewEntry = (entry: Entry, back = changeModels) => (
    <EntryView
      key={entry.id}
      entry={entry}
      session={session}
      busy={busy}
      onDetails={submitDetails}
      onChosen={(chosen) => {
        setSaving(null);
        const settled = !chosen.some((m) => m.source === 'sketchfab');
        update((s) => ({
          ...s,
          chosen,
          entries: settled ? s.entries.filter((e) => e.kind !== 'error' || !e.connect) : s.entries,
        }));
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
      onReady={(planId) =>
        update((s) => ({
          ...s,
          planId,
          // Said once per build: opening the conversation again finds it already there.
          entries: s.entries.slice(s.entries.findLastIndex((e) => e.kind === 'build') + 1).some((e) => e.kind === 'agent' && /^(Your lesson is ready|I’ve updated your lesson)/.test(e.text))
            ? s.entries
            : [
                ...s.entries,
                {
                  id: uid(),
                  kind: 'agent',
                  text: s.planId
                    ? 'I’ve updated your lesson. Open it to see the change, or tell me what else to change.'
                    : 'Your lesson is ready. Open it to teach or edit, or tell me what to change.',
                },
              ],
        }))
      }
      onStartOver={startOver}
      onOpenLesson={(planId) => router.push(`/workspace/drafts/${planId}?ready=1`)}
      onBack={back}
    />
  );
  const writing = running && !session.planId;
  const thinking = busy && !(newest?.kind === 'activity' && !newest.done);
  const empty = !said.length && !busy;
  const title = {
    goals: 'What students will learn',
    details: 'Class and length',
    models: 'Choose your 3D model',
    outline: 'Your lesson plan',
    activity: 'Planning your lesson',
    build: running ? 'Writing your lesson' : 'Your lesson',
  }[panel as 'goals'];

  const composer = (
    <div className={st.compose}>
      <div className="[&_ul]:!px-0 [&_ul]:!pt-0 [&_ul]:mb-2">{attachments}</div>
      <Composer
        value={draft}
        onChange={setDraft}
        onSubmit={() => void send(draft)}
        placeholder={
          writing
            ? 'Leo is writing your lesson…'
            : session.planId
              ? 'Ask for a change…'
              : asking
                ? 'Or type the class, e.g. Class 5 or nursing students'
                : session.brief
                  ? 'Ask a question or ask for a change…'
                  : 'Ask anything, or describe a lesson…'
        }
        disabled={busy || writing}
        start={attachButton}
      />
      <AiNote className={st.note} />
    </div>
  );

  if (!restored)
    return (
      <div className={st.loading} role="status" aria-label="Opening">
        <OrbitMark size={40} intro={false} />
      </div>
    );

  if (guided) {
    return (
      <GuidedSteps
        key={threadId}
        session={session}
        busy={busy}
        draft={draft}
        setDraft={setDraft}
        loadError={loadError}
        attachments={attachments}
        attachButton={attachButton}
        overlays={overlays}
        onHistory={() => setHistory(true)}
        onDetails={editDetails}
        onModels={changeModels}
        onSend={() => void send(draft)}
        viewEntry={viewEntry}
        onBegin={async (next) => {
          setBusy(true);
          setLoadError('');
          try {
            await ensureThread(next);
            setSession(next);
            setDraft('');
            confirmKey.current = '';
            return true;
          } catch (error) {
            setLoadError((error as Error).message);
            return false;
          } finally {
            setBusy(false);
          }
        }}
      />
    );
  }

  return (
    <div className={st.studio}>
      <header className={st.bar}>
        <Link href="/workspace" className={st.brand} aria-label="LessonCloud, back to Home" title="Back to Home">
          <ChevronLeft size={18} aria-hidden />
          <BrandLogo kind="mark" size={32} />
          <span>LessonCloud</span>
        </Link>
        <p className={st.topic}>{session.outline?.title ?? session.brief?.topic ?? ''}</p>
        {!empty && (
          <button type="button" className={st.quiet} aria-label="New chat" onClick={startOver}>
            <PenLine size={16} aria-hidden /> <span>New</span>
          </button>
        )}
        <button type="button" className={st.quiet} disabled={busy} aria-label="History" onClick={() => setHistory(true)}>
          <History size={16} aria-hidden /> <span>History</span>
        </button>
      </header>
      {panel && (
        <div className={st.sides} role="group" aria-label="View">
          <button type="button" aria-pressed={side === 'chat'} onClick={() => setSide('chat')}>
            Chat
          </button>
          <button type="button" aria-pressed={side === 'work'} onClick={() => setSide('work')}>
            Lesson
          </button>
        </div>
      )}

      <div className={st.body} data-panel={panel ? side : undefined}>
        <section className={st.chat} ref={messages} aria-label="Chat with Leo" data-empty={empty || undefined}>
          {empty ? (
            <div className={st.welcome}>
              <div className={st.welcomeMark} aria-hidden>
                <OrbitMark size={84} tempo="wait" />
              </div>
              <h1>What do you want to teach?</h1>
              {loadError && (
                <InlineProblem
                  className="mx-6 mb-4 max-md:mx-4">{/not found/i.test(loadError) ? 'This chat was deleted or isn’t yours. Start a new one below.' : loadError}</InlineProblem>
              )}
              {composer}
              <div className={st.ideas}>
                {EXAMPLES.map((example) => (
                  <button key={example} type="button" onClick={() => void intake(example)}>
                    {example}
                  </button>
                ))}
                <Link href="/workspace/drafts/new">Start from a blank lesson</Link>
              </div>
            </div>
          ) : (
            <>
              <div className={st.messages} aria-live="polite">
                {loadError && <InlineProblem>{loadError}</InlineProblem>}
                {said.map((entry) => (
                  <div key={entry.id} className={st.said} data-leo={entry.kind === 'agent' || undefined}>
                    {viewEntry(entry.kind === 'activity' ? { ...entry, plan: undefined } : entry)}
                    {entry.kind === 'agent' && entry.links && (entry === newest || entry.links.some((l) => l.href)) && (
                      <div className={st.choices}>
                        {entry.links.map((link) =>
                          link.href ? (
                            <Link key={link.label} href={link.href}>
                              {link.label}
                            </Link>
                          ) : entry === newest ? (
                            <button key={link.label} type="button" onClick={() => startLesson(link.label, link.lesson, link.audience)}>
                              {link.label}
                            </button>
                          ) : null,
                        )}
                      </div>
                    )}
                  </div>
                ))}
                {asking && (
                  <div className={st.choices} role="group" aria-label="Class or year">
                    {CLASS_CHOICES.map((choice) => (
                      <button key={choice} type="button" onClick={() => answerClass(choice, choice)}>
                        {choice}
                      </button>
                    ))}
                  </div>
                )}
                {thinking && (
                  <p className="flex items-center gap-2 text-[14px] text-ink-dim" role="status">
                    <OrbitMark size={18} intro={false} />
                    <span className="lc-shimmer">Thinking</span>
                  </p>
                )}
              </div>
              {composer}
            </>
          )}
        </section>

        {panel && (
          <section className={st.panel} ref={work} aria-label="Lesson">
            <div className={st.panelHead}>
              <div className="min-w-0">
                <h2>{title}</h2>
                {session.brief && <p>{briefLine(session.brief)}</p>}
              </div>
              {(panel === 'models' || panel === 'outline') && (
                <div className={st.edit}>
                  <button type="button" disabled={busy} onClick={editGoals}>
                    Goals
                  </button>
                  <button type="button" disabled={busy} onClick={editDetails}>
                    Class and length
                  </button>
                </div>
              )}
            </div>
            <div className={st.work}>
              {plan && session.brief ? (
                <TeachingPlan
                  prompt={lessonPrompt(session)}
                  audience={session.brief.audience ?? undefined}
                  goal={plan.goal}
                  onGoal={(goal) => setPlan((x) => x && { ...x, goal })}
                  kind={plan.kind}
                  onKind={(kind) => setPlan((x) => x && { ...x, kind })}
                  order={Object.keys(flows) as FlowSettings['kind'][]}
                  format={plan.format}
                  onFormat={(format) => setPlan((x) => x && { ...x, format })}
                  restored
                  busy={busy}
                  ready={!!plan.goal.objectives?.some((o) => o.trim()) && !!plan.goal.subject?.trim()}
                  onBack={() => setPlan(null)}
                  onContinue={saveGoals}
                />
              ) : shown ? (
                viewEntry(shown)
              ) : null}
            </div>
          </section>
        )}
      </div>
      {overlays}
    </div>
  );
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

// The Create menu uses a sequential view of the same saved lesson session.
function GuidedSteps({
  session, busy, draft, setDraft, loadError, attachments, attachButton, overlays,
  onHistory, onDetails, onModels, onSend, viewEntry, onBegin,
}: {
  session: Session;
  busy: boolean;
  draft: string;
  setDraft: (value: string) => void;
  loadError: string;
  attachments: ReactNode;
  attachButton: ReactNode;
  overlays: ReactNode;
  onHistory: () => void;
  onDetails: () => void;
  onModels: () => void;
  onSend: () => void;
  viewEntry: (entry: Entry, back: () => void) => ReactNode;
  onBegin: (next: Session) => Promise<boolean>;
}) {
  const flowOrder = Object.keys(flows) as FlowSettings['kind'][];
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
  const [format, setFormat] = useState<Format | null>(null);
  const [intro, setIntro] = useState<1 | 2 | null>(null);
  const [prompt, setPrompt] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const original = session.entries.find((e) => e.kind === 'user')?.text ?? '';
  const text = intro ? prompt : original || draft;
  const parsed = mergeBrief(undefined, text.trim());
  const selected =
    format ?? (text === original ? session.brief?.format : null) ?? parsed.format ?? 'presentation';
  const stage = stageOf(session);
  const chosenObjectives = (goal.objectives ?? []).map((o) => o.trim()).filter(Boolean);
  const goalReady = chosenObjectives.length > 0 && !!goal.subject?.trim();
  const building = session.entries.some((e) => e.kind === 'build');
  // While Leo plans the outline, the teacher is already on the outline step.
  const planningOutline = session.entries.some(
    (e) => e.kind === 'activity' && !!e.plan && !e.done && !e.failed,
  );
  const step =
    intro ??
    (!session.entries.length
      ? 1
      : building
        ? 6
        : stage === 'outline' || planningOutline
          ? 5
          : stage === 'models'
            ? 4
            : session.brief
              ? 3
              : 1);
  useEffect(() => {
    const title = heading.current;
    const body = title?.closest('[data-lesson-body]');
    if (body) body.scrollTop = 0;
    if (step === 1 && window.matchMedia('(pointer: fine)').matches) {
      body?.querySelector<HTMLTextAreaElement>('#lesson-prompt')?.focus({ preventScroll: true });
      return;
    }
    title?.focus({ preventScroll: true });
  }, [step]);

  async function begin() {
    if (busy || !validTopic || !goalReady) return;
    const same = text.trim() === original;
    const base = same && session.brief ? session.brief : parsed;
    const brief = {
      ...base,
      ...(goalReady
        ? {
            goal: {
              ...goal, topic: goal.topic?.trim() || undefined,
              objectives: chosenObjectives.slice(0, 8), subject: goal.subject!.trim(),
              bloomLevels: chosenObjectives.slice(0, 8).map((o, i) => goal.bloomLevels?.[i] ?? inferBloom(o)),
            },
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
          ? { id: uid(), kind: 'models', terms: modelSearchTerms(goalOf(brief.goal).topic || brief.topic), open: true }
          : { id: uid(), kind: 'details', fields: ['audience', 'minutes', 'language'], open: true },
      ],
    };

    if (await onBegin(next)) {
      setFormat(null);
      resetPlanDraft();
      setIntro(null);
    }
  }

  function revisit(n: number) {
    if (busy || building) return;
    if (n === 1 || n === 2) {
      setPrompt(text);
      setIntro(n);
    } else if (n === 3) onDetails();
    else if (n === 4) onModels();
  }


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
            onClick={onHistory}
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
        {loadError && <InlineProblem className="mt-4">{loadError}</InlineProblem>}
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
            {visible.map((entry) => viewEntry(entry, () => revisit(step - 1)))}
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
                  onSubmit={onSend}
                  placeholder="Ask for a change…"
                  disabled={busy}
                />
                <AiNote className={st.note} />
              </div>
            )}
          </div>
        )}
      </section>
      {overlays}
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
      className={`inline-flex max-w-[240px] items-center gap-1.5 rounded-control border border-hairline bg-[#fbfbfc] py-1 pl-2 text-[12.5px] text-ink ${locked ? 'pr-2.5' : 'pr-1'}`}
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
  const [note, setNote] = useState('');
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
    setNote('');
    const failed: string[] = [];
    // Kept here, so that several files added together don't replace each other.
    const selected = [...chosen];
    for (const f of files) {
      if (selected.length >= 20) {
        failed.push('You can attach up to 20 sources at a time.');
        setError(failed.join('\n'));
        break;
      }
      setWorking(`Reading ${f.name}…`);
      try {
        const source = await uploadSource(f);
        selected.push({ id: source.id, title: source.title.slice(0, 300) });
        onChange([...selected]);
        if (source.note) setNote(source.note);
      } catch (e) {
        failed.push(`${f.name}: ${(e as Error).message}`);
        setError(failed.join('\n'));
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
        results: { url: string; sourceId?: string; title?: string; error?: string }[];
      }>('/learning/sources/links', {
        method: 'POST',
        body: { urls: [link.trim()] },
      });
      const first = r.results[0];
      if (!first?.sourceId) throw new Error(first?.error ?? 'That link couldn’t be added.');
      add({
        id: first.sourceId,
        title: (first.title ?? link.trim()).slice(0, 300),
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
          accept={SOURCE_ACCEPT}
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
      {error ? <InlineProblem className="mx-5 mb-2 whitespace-pre-line">{error}</InlineProblem> : null}
      {note ? <p role="status" className="px-5 pb-2 text-[13px] text-ink-dim">{note}</p> : null}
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
  onOpenLesson: (planId: string) => void;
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
      return (
        <>
          <p className="text-[15px] leading-relaxed text-ink">{entry.text}</p>
          <ListenButton text={entry.text} className="mt-1 -ml-2" />
        </>
      );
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
          {entry.connect ? (
            <span className="flex w-full flex-wrap gap-2 pl-7">
              <Link
                href="/workspace/settings?section=apps"
                target="_blank"
                className="inline-flex h-9 items-center rounded-control bg-brand px-3.5 text-[13.5px] font-semibold text-white hover:brightness-110"
              >
                Connect Sketchfab
              </Link>
              <Button
                variant="outline"
                size="sm"
                className="text-ink"
                onClick={() => onChosen(session.chosen.filter((m) => m.source !== 'sketchfab'))}
              >
                Choose another model
              </Button>
            </span>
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
          prompt={lessonPrompt(session)}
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
function useModelPlan(prompt: string, audience: string | undefined, max: number, enabled: boolean) {
  return useQuery({
    enabled,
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

/**
 * The model to preselect. Library results come ranked, so the first one stands. Sketchfab's order
 * says little about fit, so there the title must share at least half the words asked for.
 */
function bestMatch(name: string, results: WizardModel[]): WizardModel | undefined {
  if (results[0]?.inMss) return results[0];
  const words = (text: string) =>
    text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2).map((w) => w.replace(/(es|s)$/, ''));
  const wanted = words(name);
  return results
    .map((m) => {
      const title = words(m.title);
      const hits = wanted.filter((w) => title.includes(w)).length;
      return { m, fit: hits / (wanted.length || 1), extra: title.length - hits };
    })
    .filter((x) => x.fit >= 0.5)
    .sort((a, b) => b.fit - a.fit || a.extra - b.extra)[0]?.m;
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

  // A lesson opened again keeps the models it has. Planning afresh could name others and add them.
  const [kept] = useState<ModelNeed[]>(() =>
    [...new Set(chosen.map((c) => c.pickedFor).filter((name) => !!name))].map((name) => ({
      name: name!, search: name!.toLowerCase(), why: '',
    })),
  );
  const plan = useModelPlan(prompt, audience, max, !kept.length);
  // If the plan request fails, the models named in the prompt still make a plan.
  const namedNeeds = useMemo<ModelNeed[]>(
    () =>
      modelSubjectsFromPrompt(prompt)
        .slice(0, max)
        .map((name) => ({ name, search: name.toLowerCase(), why: 'Named in your request' })),
    [prompt, max],
  );
  const needs = plan.data?.models?.length ? plan.data.models : kept.length ? kept : plan.isLoading ? [] : namedNeeds;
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
    const found = [...library, ...(needSketchfab.data ?? []).filter((m) => !seenRef.has(m.reference))];
    // The one Leo picks comes first, where the teacher looks first.
    // One already chosen stays first, even when a new search no longer lists it.
    const picked = need && !query.trim() ? pickFor(need) : undefined;
    const top = picked
      ? (found.find((m) => m.reference === picked.reference || m.reference === picked.pickedAs) ?? picked)
      : need && !query.trim()
        ? bestMatch(need.name, found)
        : undefined;
    return (top ? [top, ...found.filter((m) => m !== top)] : found).slice(0, 12);
  })();
  // Library matches show at once; the slower Sketchfab results join after them.
  const needLoading =
    !!need && (needLibrary.isLoading || (!needLibrary.data?.length && needSketchfab.isLoading));

  const account = useQuery({
    queryKey: ['sketchfab-status'],
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    queryFn: () => apiFetch<{ configured: boolean; connected: boolean }>('/tools/sketchfab/status'),
  });
  // Unknown counts as connected: saving a model says so if it isn't.
  const needsAccount = account.data?.connected === false;

  // Pre-select the best match for the step on screen, once, unless the teacher chose or skipped.
  useEffect(() => {
    if (!need || needLoading || account.isLoading || query.trim()) return;
    if (pickFor(need) || skipped.includes(need.name) || autoPicked.current.has(need.name)) return;
    autoPicked.current.add(need.name);
    const top = bestMatch(need.name, needResults);
    // Never picked for the teacher when it can't be downloaded: that ends in an error they didn't cause.
    if (!top || (top.source === 'sketchfab' && needsAccount) || chosen.length >= max || chosen.some((c) => c.reference === top.reference)) return;
    onChange([...chosen, { ...top, suggested: true, pickedFor: need.name }]);
  }, [need?.name, needLoading, needResults[0]?.reference, account.isLoading, needsAccount]);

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
      {view === 'lesson' && !planless && (plan.isLoading || needs.length > 1) && (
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
      {needsAccount && (lessonView ? !needLoading && needResults.some((m) => m.source === 'sketchfab') : tab === 'Sketchfab') ? (
        <p className="px-5 pt-3 text-[13px] text-ink-dim">
          Models marked Sketchfab need your Sketchfab account.{' '}
          <Link href="/workspace/settings?section=apps" target="_blank" className="font-semibold text-brand hover:underline">
            Connect it
          </Link>
          , or choose one marked MSS.
        </p>
      ) : null}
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
          'grid grid-cols-2 gap-3 px-5 py-4 sm:grid-cols-3 xl:grid-cols-4',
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
                      'flex h-full w-full flex-col justify-start overflow-hidden rounded-control border bg-surface text-left transition-[border-color,box-shadow] duration-150 ease-standard disabled:cursor-not-allowed disabled:!opacity-50',
                      selected
                        ? 'border-brand ring-1 ring-brand'
                        : 'border-hairline hover:border-hairline-strong',
                    )}
                  >
                    <span className="relative block aspect-[4/3] w-full shrink-0 bg-surface-raised">
                      {/* Seen until the picture arrives, and when there is none. */}
                      <Box size={26} aria-hidden className="absolute inset-0 m-auto text-ink-faint" />
                      {m.thumbnailUrl ? (
                        <img
                          src={m.thumbnailUrl}
                          alt=""
                          loading="lazy"
                          className="absolute inset-0 h-full w-full object-cover"
                          onError={(e) => {
                            e.currentTarget.style.visibility = 'hidden';
                          }}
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
          No models found for “{needTerm}”. Try another word in the search box, skip this one, or continue without a model.
        </p>
      ) : null}
      {!lessonView && (results.isError || (!suggesting && results.data?.length === 0)) ? (
        <CatalogNotice tab={tab} term={term} failed={results.isError} />
      ) : null}
      {saving ? <SaveTray items={saving} format={format} /> : null}
      <CardFooter>
        <p className="mr-auto text-[13px] text-ink-dim">
          {chosen.length === 0
            ? plan.isLoading || needLoading
              ? 'Finding the best match…'
              : 'Pick a model, or go on without one. Leo can add pictures.'
            : chosen.length > max
              ? `${chosen.length} picked, but a ${minutes}-minute class fits ${max}. Remove ${chosen.length - max}.`
              : `${listOf(chosen.map((m) => m.title))} · room for ${max}`}
        </p>
        <Button
          variant="primary"
          disabled={chosen.length > max || busy || (!chosen.length && (plan.isLoading || needLoading))}
          onClick={onSubmit}
        >
          {busy && savingNow && saving ? (
            <>
              <LoaderCircle size={16} className="mr-1.5 animate-spin" aria-hidden />
              Wiring in · {savedCount} of {saving.length} done
            </>
          ) : chosen.length ? (
            'Plan the class'
          ) : (
            'Continue without a model'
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
  failed: 'Not saved yet',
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
  const failures = items.filter((i) => i.status === 'failed');
  const failed = failures.length > 0;
  /** One reason for all of them is said once, not on every card. */
  const reason = new Set(failures.map((i) => i.error)).size === 1 ? failures[0]!.error : undefined;
  // The bar is the average of every model's own progress.
  const percent = Math.round(
    items.reduce(
      (sum, i) =>
        sum +
        (i.status === 'done'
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
            ? `${failures.length === 1 ? '1 model isn’t' : `${failures.length} models aren’t`} saved yet`
            : done === items.length
              ? `All models saved`
              : `Saving 3D models for your ${format}`}
        </span>
        <span className="tabular-nums text-ink-dim">
          {done} of {items.length}
        </span>
      </div>
      {failed ? (
        <p className="mt-1 text-[13px] text-ink-dim">
          {reason ? `${reason} ` : ''}Your choices are kept.
        </p>
      ) : (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white">
          <div
            className="h-full rounded-full bg-brand transition-[width] duration-700 ease-standard"
            style={{ width: `${percent}%` }}
          />
        </div>
      )}
      <ul className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(min(100%,230px),1fr))] gap-2 pb-0.5">
        {items.map((item) => (
          <li
            key={item.reference}
            className={cn(
              'flex min-w-0 items-center gap-2 rounded-control border bg-surface p-1.5 transition-opacity duration-300',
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
                  'block text-[11.5px]',
                  item.status === 'failed' ? 'break-words text-[#b91c1c]' : 'text-ink-dim',
                )}
                title={item.status === 'failed' ? item.error : undefined}
              >
                {item.status === 'saving'
                  ? STAGE_LABEL[modelStage(uidOf(item.reference)) ?? 'fetching']
                  : item.status === 'failed' && item.error && !reason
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
                    <RoleTag role={section.role}>{roleLabel(section.role, !!section.modelReference)}</RoleTag>
                    {section.bloomLevel && (
                      <select aria-label={`Bloom’s level for section ${i+1}`} value={section.bloomLevel}
                        onChange={e => onChange({ ...outline, sections: outline.sections.map((s, j) =>
                          j === i ? { ...s, bloomLevel: e.target.value as BloomLevel } : s) })}>
                        {bloomLevels.map(level => <option key={level}>{level}</option>)}
                      </select>
                    )}
                    {section.modelReference ? (
                      <span className="inline-flex max-w-full items-center truncate rounded-[5px] bg-[#161b2e] px-1.5 py-0.5 text-[12px] font-semibold text-white">
                        3D · {modelTitle(section.modelReference) ?? 'model'}
                      </span>
                    ) : null}
                  </div>
                  <input aria-label={'Slide '+(i+1)+' title'} className="mt-2 w-full font-semibold" value={section.title} maxLength={160} onChange={e=>onChange({...outline,sections:outline.sections.map((s,j)=>j===i?{...s,title:e.target.value}:s)})}/>
                  <textarea aria-label={'Slide '+(i+1)+' teaching plan'} className="w-full text-sm" value={section.summary} maxLength={400} onChange={e=>onChange({...outline,sections:outline.sections.map((s,j)=>j===i?{...s,summary:e.target.value}:s)})}/>
                  <div className="flex flex-wrap gap-3">{[-1,1].map(delta=><button key={delta} disabled={!outline.sections[i+delta]} onClick={()=>{const slides=[...outline.sections];slides.splice(i,1);slides.splice(i+delta,0,section);onChange({...outline,sections:slides})}}>{delta<0?'Move up':'Move down'}</button>)}<button disabled={outline.sections.length>=10} onClick={()=>{const slides=[...outline.sections];slides.splice(i+1,0,{...section,teachingStage:undefined,title:'New slide',summary:'Explain the next idea.',minutes:1});onChange({...outline,sections:slides})}}>Add slide</button><button disabled={outline.sections.length<=3} onClick={()=>onChange({...outline,sections:outline.sections.filter((_,j)=>j!==i)})}>Remove</button></div>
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
        { at: 0, text: n ? `Looking at your ${n === 1 ? 'model' : `${n} models`}` : 'Looking at your topic' },
        { at: 3, text: 'Writing a hook to open the class' },
        { at: 8, text: n ? `Giving ${n === 1 ? 'the model' : 'each model'} time to explore` : 'Choosing what to look at closely' },
        { at: 14, text: `Fitting it into ${minutes} minutes` },
        { at: 20, text: 'Checking it against the lesson rules' },
      ];
  const current = stages.reduce((k, stage, i) => (seconds >= stage.at ? i : k), 0);
  // The shape every outline follows: a hook, one explore part per model, a teach-back, a check.
  const shape = [
    { role: 'hook' as const, label: 'Hook', weight: 1 },
    ...(n ? models : ['Look closely']).map((title) => ({ role: 'explore' as const, label: title, weight: 2 })),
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
  const valid = lessonGoalSchema.safeParse(saved);
  if (valid.success) return valid.data;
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

/** Leo's suggested goals. The background step and the goals editor share one request. */
const focusQuery = (prompt: string, audience: string | undefined) => ({
  queryKey: ['wizard-focus', prompt, audience ?? ''],
  staleTime: Infinity,
  retry: 0,
  queryFn: () =>
    apiFetch<{
      objectives: string[]; subjects: string[]; source: 'ai' | 'rules';
      topics: string[]; templateId: PresentationTemplateId; bloomLevels: BloomLevel[];
      classification?: LessonGoal['classification'];
      focusProvenance?: LessonGoal['focusProvenance'];
    }>('/learning/lesson-wizard/focus', {
      method: 'POST',
      body: { prompt: prompt.slice(0, 4000), ...(audience ? { audience: audience.slice(0, 200) } : {}) },
    }),
});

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
  const focus = useQuery(focusQuery(prompt, audience));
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
  const suggestedLevel = (o: string) => focus.data?.bloomLevels?.[objectives.indexOf(o)] ?? inferBloom(o);
  const levelFor = (o: string) => goal.bloomLevels?.[picked.indexOf(o)] ?? suggestedLevel(o);
  const choose = (items: string[]) => {
    const next = items.slice(0, 8);
    onGoal({ ...goal, objectives: next, bloomLevels: next.map(levelFor) });
  };
  const toggleObjective = (o: string) =>
    choose(picked.includes(o) ? picked.filter(x => x !== o) : [...picked, o]);
  const setOwnObjective = (text: string) =>
    choose([...picked.filter(o => objectives.includes(o)), ...(text ? [text] : [])]);
  const catalog = useQuery({
    queryKey: ['lesson-categories'],
    queryFn: () => apiFetch<typeof LESSON_CATEGORIES>('/learning/lesson-wizard/categories'),
    staleTime: 300_000,
  });
  const categories = catalog.data?.length ? catalog.data : LESSON_CATEGORIES;
  const categoryMap = new Map(categories.map(c => [c.id, c]));
  const category = categoryMap.get(goal.classification?.categoryId ?? '');
  const flowRef = useRef<HTMLElement>(null);
  const formatRef = useRef<HTMLElement>(null);
  const showFlow = ready;
  const showFormat = ready && flowTouched;

  // The likeliest subject is picked for the teacher; they can change it.
  useEffect(() => {
    const suggestion = focus.data;
    if (!suggestion) return;
    onGoal({
      ...goal,
      subject: goal.subject ?? suggestion.subjects[0],
      topic: goal.topic ?? suggestion.topics?.[0],
      classification: goal.classification ?? suggestion.classification,
      templateId: goal.templateId ?? suggestion.templateId,
      focusProvenance: goal.focusProvenance ?? suggestion.focusProvenance,
    });
  }, [focus.data]);
  // The suggested flow starts selected; the teacher can pick another. Nothing scrolls on its own
  // while objectives are being chosen; clicking a flow brings the format stage into view.
  useEffect(() => {
    if (kind) return;
    onKind(suggested);
    setFlowTouched(true);
  }, []);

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
                    <span>{o}<small className="objective-level">{levelFor(o)}</small></span>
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
            <div className="lesson-design-fields lesson-topic-field">
              <div>
                <label>Topic
                <input maxLength={160} value={goal.topic ?? ''}
                  placeholder="Enter a specific topic" onChange={e => onGoal({ ...goal, topic: e.target.value })} />
                </label>
                {!!focus.data?.topics?.length && (
                  <div className="plan-chips mt-2" aria-label="Suggested topics">
                    {focus.data.topics.map(topic => (
                      <button key={topic} type="button" className="plan-chip" aria-pressed={topic === goal.topic}
                        onClick={() => onGoal({ ...goal, topic })}>{topic}</button>
                    ))}
                  </div>
                )}
              </div>
            </div>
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
            {!focus.isLoading && (
              <div className="lesson-design-fields lesson-category-fields">
              <label>Category
                <select value={category?.id ?? ''} onChange={e => {
                  const next = categoryMap.get(e.target.value);
                  onGoal({ ...goal, classification: next
                    ? { categoryId: next.id, subcategoryId: next.subcategories[0]!.id } : undefined });
                }}>
                  <option value="">Choose category</option>
                  {categories.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
              </label>
              <label>Subcategory
                <select disabled={!category} value={goal.classification?.subcategoryId ?? ''}
                  onChange={e => category && onGoal({ ...goal, classification: {
                    categoryId: category.id, subcategoryId: e.target.value,
                  } })}>
                  {!category && <option value="">Choose a category first</option>}
                  {category?.subcategories.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
              </label>
              </div>
            )}
          </div>
        </div>
        {!focus.isLoading && picked.length > 0 && (
          <details className="lesson-bloom-group">
            {/* A class keeps the workspace's default summary arrow off; this one has its own. */}
            <summary className="lesson-bloom-summary">
              <ChevronRight size={16} aria-hidden className="lesson-bloom-arrow" />
              Bloom’s levels
              <span className="plan-label-hint">{picked.length} {picked.length === 1 ? 'objective' : 'objectives'} · adjust how deeply each is tested</span>
            </summary>
          <div className="lesson-design-fields">
            {picked.map((objective, i) => (
              <label className="lesson-bloom" key={i}>
                <span>Bloom’s level · {objective}</span>
                <select aria-label={`Bloom’s level for objective ${i+1}`} value={levelFor(objective)}
                  onChange={e => onGoal({ ...goal, bloomLevels: picked.map((o, j) =>
                    j === i ? e.target.value as BloomLevel : levelFor(o)) })}>
                  {bloomLevels.map(level => <option key={level}>{level}</option>)}
                </select>
                <small>{bloomEvidence[levelFor(objective)]}</small>
              </label>
            ))}
          </div>
          </details>
        )}
        {focus.data?.source === 'ai'
          ? <AiNote>Leo suggested a starting point. Adjust the topic, template and learning goals for your class.</AiNote>
          : !focus.isLoading && <p className="plan-hint">Using topic-based suggestions. Check the category and template before continuing.</p>}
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
                    requestAnimationFrame(() =>
                      formatRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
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
          {format === 'presentation' && !focus.isLoading && (
            <div className="lesson-design-fields">
              <div className="lesson-template-field">
                <p className="plan-label">Presentation template</p>
                <div role="radiogroup" aria-label="Presentation template" className="plan-flows lesson-templates">
                  {[undefined, ...PRESENTATION_TEMPLATES].map((t) => {
                    const Icon = t ? TEMPLATE_ICON[t.id] : LayoutList;
                    return (
                      <button
                        key={t?.id ?? 'by-section'}
                        type="button"
                        role="radio"
                        aria-checked={(goal.templateId ?? undefined) === t?.id}
                        className="plan-flow"
                        onClick={() => onGoal({ ...goal, templateId: t?.id as LessonGoal['templateId'] })}
                      >
                        <span className="plan-flow-top">
                          <span className="plan-flow-icon"><Icon size={18} aria-hidden /></span>
                          {t && t.id === focus.data?.templateId && <span className="plan-badge">Suggested</span>}
                        </span>
                        <strong>{t?.name ?? 'Choose by section'}</strong>
                        <span className="plan-flow-blurb">
                          {t?.headline ?? 'Leo picks the best layout for each section'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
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

/** The build's task, polled until it ends. The card and the live map share one request. */
function useTask(taskId: string) {
  return useQuery({
    enabled: !!taskId,
    queryKey: ['wizard-task', taskId],
    queryFn: () => apiFetch<{ task: Task }>(`/learning/tasks/${taskId}`),
    refetchInterval: (q) =>
      ['completed', 'failed', 'cancelled', 'expired'].includes(q.state.data?.task.status ?? '')
        ? false
        : 2000,
  });
}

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
  onOpen: (planId: string) => void;
}) {
  const task = useTask(taskId);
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
        {celebrating ? <Confetti /> : null}
        {latest ? (
          // A change keeps the lesson's id, so each build loads its own copy.
          <LessonPreview
            key={taskId}
            planId={planId}
            version={taskId}
            title={title}
            meta={meta}
            updated={revision}
            onOpen={() => onOpen(planId)}
            onStartOver={onStartOver}
          />
        ) : (
          <div role="status" className="flex flex-wrap items-center gap-4 px-5 py-4">
            <OrbitMark size={44} settled className="shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-semibold text-ink">{title}</p>
              <p className="text-[13px] text-ink-dim">An earlier version · {meta}</p>
            </div>
            <Button variant="outline" className="text-ink" onClick={() => onOpen(planId)}>
              Open lesson
            </Button>
          </div>
        )}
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
      <LoadProblem
        compact
        title="We couldn’t check your lesson"
        detail="Leo may still be building it. Nothing is lost."
        retry={() => void task.refetch()}
        pending={task.isFetching}
      />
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
  pictures: { working: 'Drawing a picture for sections without a 3D model…', done: 'Drew the pictures' },
  slides: { working: 'Laying it out as slides and picking a design for each one…', done: 'Designed the slides' },
};
const WAIT_TIPS = [
  'Every slide stays editable afterwards: wording, timing and models.',
  'Labels on 3D models can be read aloud in 13 languages.',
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
  steps: readonly { id: string; label: string; status: string; detail?: string | null; items?: string[] }[];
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
      <div className="build-story-head flex-wrap">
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
        <div className="ml-auto shrink-0"><NotifyOffer /></div>
      </div>

      <div className="build-thread">
        <p className="build-bubble">{opener}</p>
        {done.map((step) => (
          <p key={step.id} className="build-bubble is-done">
            <Check size={14} strokeWidth={2.6} aria-hidden />
            {PHASE_LINES[step.id]?.done ?? step.label}
            {step.items?.length ? <span className="build-bubble-count">· {step.detail ?? `${step.items.length} parts`}</span> : null}
          </p>
        ))}
        {failedStep ? (
          <p className="build-bubble is-failed">
            <CircleAlert size={14} aria-hidden />
            {failedStep.label} ran into a problem. I’ll keep going with the rest.
          </p>
        ) : null}
        {current?.items?.length ? (
          <ul className="build-items" aria-label="Finished so far">
            {current.items.map((item, i) => (
              <li key={`${i}-${item}`}>
                <Check size={12} strokeWidth={2.6} aria-hidden />
                {item}
              </li>
            ))}
          </ul>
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

/** An icon for each presentation template in the lesson wizard. */
const TEMPLATE_ICON: Record<PresentationTemplateId, LucideIcon> = {
  freeform: Box,
  'look-closely': Eye,
  'predict-first': Lightbulb,
  'side-by-side': Columns2,
  'take-a-side': Vote,
  'teach-back': Users,
  'find-the-rule': Sigma,
  'zoom-in': ZoomIn,
  'read-the-evidence': ScrollText,
};
