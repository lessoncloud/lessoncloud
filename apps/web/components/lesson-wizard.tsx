"use client";
/**
 * Creating a lesson is a conversation with LessonCloud.
 *
 * The teacher describes the lesson once. LessonCloud keeps a brief and asks only what it can't
 * work out (who it's for, how long the class is), offers 3D models and a timed outline, and changes
 * any of it when the teacher taps or simply says so. What happens after each message is decided by
 * rules on the server (`/learning/lesson-wizard/turn`). Nothing is generated until the outline is
 * confirmed; the lesson is then queued as a job for Leo, which must follow that outline exactly.
 *
 * Built from the console's own pieces — `Button`, hairline cards, the 40px control, Plus Jakarta and
 * the brand token — so it reads as part of LessonCloud.
 */
import { useQuery } from "@tanstack/react-query";
import {
  ArrowUp,
  Box,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Link2,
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
} from "lucide-react";
import { OrbitMark } from "./orbit-loader";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import {
  CLASS_CHOICES,
  LENGTH_CHOICES,
  LESSON_LANGUAGES,
  ROLE_LABELS,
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
} from "@/lib/types";

import { API_PUBLIC_BASE, apiFetch, apiUploadLearningFile } from "../lib/api";
import { cn } from "../lib/cn";
import type { AgentActivityStep } from "./agent-activity";
import { BrandLogo } from "./brand-logo";
import { LessonSectionVisual } from "./lesson-section-visual";
import { Button, buttonVariants } from "./ui/button";
import { ErrorNote, Skeleton } from "./ui/feedback";

const AnnotationStudioFrame = dynamic(
  () =>
    import("./annotation-studio-frame").then((m) => m.AnnotationStudioFrame),
  {
    ssr: false,
    loading: () => <Skeleton className="aspect-[16/10] w-full rounded-card" />,
  },
);

type Format = "presentation" | "document";

const EXAMPLES = [
  "Photosynthesis for class 7",
  "How blood flows through the heart",
  "Gear trains for 2nd year mechanical, 45 min",
];
const LANGUAGE_LABEL: Record<LessonLanguage, string> = {
  en: "English",
  hi: "Hindi",
  or: "Odia",
};
const FORMAT_LABEL: Record<Format, string> = {
  presentation: "Slides",
  document: "Document",
};
const MAX_MODELS = 4;

/** One colour per section role, wherever the role appears. */
const ROLE_TONE: Record<
  LessonSectionRole,
  { text: string; tint: string; dot: string }
> = {
  hook: { text: "text-[#c2410c]", tint: "bg-[#fff1e6]", dot: "bg-[#ea580c]" },
  explore: { text: "text-brand", tint: "bg-heat-8", dot: "bg-brand" },
  flipped: {
    text: "text-[#0f766e]",
    tint: "bg-[#e3f5f2]",
    dot: "bg-[#0f766e]",
  },
  check: { text: "text-[#7e22ce]", tint: "bg-[#f4ebff]", dot: "bg-[#7e22ce]" },
};
const NEUTRAL_TONE = {
  text: "text-ink-dim",
  tint: "bg-surface-raised",
  dot: "bg-ink-faint",
};

interface PickerItem {
  reference: string;
  title: string;
  thumbnailUrl?: string | null;
  license?: string | null;
  hotspots?: number;
}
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
  error?: string | null;
  progress?: AgentActivityStep[];
  result?: { planId?: string; message?: string } | null;
}

/** Words worth searching the model libraries for: the topic, not the class or the verbs. */
export function modelSearchTerms(prompt: string) {
  const stop = new Set(
    "a an and the of for to in on with how it its is are what why teach teaching explain lesson about class grade year std students learners minutes minute min hour hindi odia english flows through using into from by 1st 2nd 3rd 4th first second third ug pg engineering mechanical".split(
      " ",
    ),
  );
  return prompt
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length > 2 && !stop.has(word) && !/^\d+$/.test(word))
    .slice(0, 3)
    .join(" ");
}

function licenceFlags(license: string | null | undefined) {
  const text = (license ?? "").toUpperCase();
  return {
    noDerivatives: /\bND\b|NO ?DERIV/.test(text),
    nonCommercial: /\bNC\b|NON-?COMMERCIAL/.test(text),
  };
}

function sourceLabel(model: WizardModel) {
  return model.source === "sketchfab"
    ? "Sketchfab"
    : model.source === "workspace"
      ? "Workspace"
      : "Model Library";
}

const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
const listOf = (items: string[]) =>
  items.length <= 1
    ? (items[0] ?? "")
    : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;

/* ——— Shared pieces ——————————————————————————————————————————————————————————————— */

function FieldLabel({
  children,
  htmlFor,
}: {
  children: ReactNode;
  htmlFor?: string;
}) {
  return htmlFor ? (
    <label
      htmlFor={htmlFor}
      className="mb-2 block text-[13px] font-semibold text-ink"
    >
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
        "h-9 rounded-control border px-3.5 text-[14px] transition-colors duration-150 ease-standard focus-visible:!outline-none focus-visible:ring-[3px] focus-visible:ring-heat-12",
        selected
          ? "border-brand bg-heat-8 font-semibold text-brand"
          : "border-hairline-strong bg-surface text-ink hover:border-ink-faint",
      )}
    >
      {children}
    </button>
  );
}

function RoleTag({
  role,
  children,
}: {
  role?: LessonSectionRole;
  children: ReactNode;
}) {
  const tone = role ? ROLE_TONE[role] : NEUTRAL_TONE;
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-[5px] px-1.5 py-0.5 text-[12px] font-semibold",
        tone.text,
        tone.tint,
      )}
    >
      {children}
    </span>
  );
}

/** The card an agent turn carries: hairline, white, the console's 12px radius. */
function TurnCard({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "mt-3 overflow-hidden rounded-card border border-hairline bg-surface shadow-panel",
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
  large,
  autoFocus,
  tools,
  attachments,
}: {
  attachments?: ReactNode;
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  placeholder: string;
  disabled?: boolean;
  large?: boolean;
  autoFocus?: boolean;
  tools?: ReactNode;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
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
        "rounded-surface border border-hairline-strong bg-surface shadow-panel transition-[border-color,box-shadow] duration-150 ease-standard focus-within:border-brand focus-within:ring-[3px] focus-within:ring-heat-12",
        disabled && "opacity-70",
      )}
    >
      {attachments}
      <label
        className="sr-only"
        htmlFor={large ? "lesson-prompt" : "lesson-reply"}
      >
        {placeholder}
      </label>
      <textarea
        ref={ref}
        id={large ? "lesson-prompt" : "lesson-reply"}
        value={value}
        rows={large ? 3 : 1}
        maxLength={1000}
        autoFocus={autoFocus}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            if (ready) onSubmit();
          }
        }}
        className={cn(
          "block w-full resize-none bg-transparent px-4 text-ink placeholder:text-ink-faint focus:outline-none focus-visible:!outline-none focus-visible:!shadow-none",
          large
            ? "pt-4 text-[16px] leading-relaxed"
            : "pt-3 text-[15px] leading-relaxed",
        )}
      />
      <div className="flex items-center gap-2 px-2.5 pb-2.5 pt-1">
        {tools}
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

/** "Format: Auto / Slides / Document", the one setting worth having before the first message. */
function FormatMenu({
  value,
  onChange,
}: {
  value: Format | null;
  onChange: (value: Format | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const options: [Format | null, string, string][] = [
    [null, "Decide for me", "Slides, unless you ask for a handout"],
    ["presentation", "Slides", "Projected in class, with notes and a timer"],
    ["document", "Document", "A handout students read on their own"],
  ];
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex h-8 items-center gap-1.5 rounded-control px-2.5 text-[13px] font-semibold text-ink-dim transition-colors duration-150 ease-standard hover:bg-veil-6 hover:text-ink"
      >
        {value === "document" ? (
          <FileText size={15} aria-hidden />
        ) : (
          <MonitorPlay size={15} aria-hidden />
        )}
        {value ? FORMAT_LABEL[value] : "Format"}
        <ChevronDown size={14} aria-hidden />
      </button>
      {open ? (
        <ul
          role="listbox"
          aria-label="Format"
          className="absolute bottom-full left-0 z-20 mb-2 w-[270px] rounded-card border border-hairline bg-surface p-1.5 shadow-float"
        >
          {options.map(([id, label, hint]) => (
            <li key={label}>
              <button
                type="button"
                role="option"
                aria-selected={value === id}
                onClick={() => {
                  onChange(id);
                  setOpen(false);
                }}
                className="flex w-full items-start gap-2.5 rounded-control px-2.5 py-2 text-left hover:bg-veil-4"
              >
                <span className="mt-0.5 w-4 shrink-0 text-brand">
                  {value === id ? <Check size={15} strokeWidth={2.5} /> : null}
                </span>
                <span>
                  <span className="block text-[14px] font-semibold text-ink">
                    {label}
                  </span>
                  <span className="block text-[12.5px] text-ink-dim">
                    {hint}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/* ——— The conversation ————————————————————————————————————————————————————————————— */

type Entry =
  | { id: string; kind: "user"; text: string }
  | { id: string; kind: "agent"; text: string }
  | {
      id: string;
      kind: "activity";
      label: string;
      done: boolean;
      failed?: boolean;
    }
  | { id: string; kind: "details"; fields: BriefField[]; open: boolean }
  | { id: string; kind: "models"; terms: string; open: boolean }
  | { id: string; kind: "outline"; open: boolean }
  | { id: string; kind: "build"; taskId: string; revision?: boolean }
  | {
      id: string;
      kind: "error";
      text: string;
      retry?: "turn" | "outline" | "build";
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
  outlineMode: "ai" | "template" | null;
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
  planId: "",
};
const SESSION_RE = /^[a-f0-9-]{36}$/i;

const uid = () => Math.random().toString(36).slice(2, 10);

function stageOf(session: Session): LessonTurnStage {
  const open = [...session.entries]
    .reverse()
    .find(
      (e) =>
        (e.kind === "details" || e.kind === "models" || e.kind === "outline") &&
        e.open,
    );
  if (open?.kind === "details") return "details";
  if (open?.kind === "models") return "models";
  if (open?.kind === "outline" || session.outline) return "outline";
  return session.brief ? "details" : "start";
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
  const isCard = (e: Entry) =>
    e.kind === "details" || e.kind === "models" || e.kind === "outline";
  const last = session.entries.at(-1);
  const interrupted =
    (last?.kind === "activity" && !last.done) ||
    (last?.kind === "user" && !session.entries.some((e) => e.kind === "build"));
  const entries = session.entries.filter(
    (e) => e.kind !== "activity" || e.done,
  );
  if (!interrupted) return { session: { ...session, entries }, unsent: "" };
  let cut = entries.length - 1;
  while (cut >= 0 && entries[cut]!.kind !== "user") cut -= 1;
  if (cut < 0) return { session: { ...session, entries }, unsent: "" };
  const said = entries[cut] as Extract<Entry, { kind: "user" }>;
  const kept = entries.slice(0, cut);
  let at = kept.length - 1;
  while (at >= 0 && !isCard(kept[at]!)) at -= 1;
  return {
    session: {
      ...session,
      entries: kept.map((e, i) =>
        i === at ? ({ ...e, open: true } as Entry) : e,
      ),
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
  while (at >= 0 && entries[at]!.kind !== "build") at -= 1;
  if (at < 0) return { failed: null, asked: "" };
  const card = entries[at] as Extract<Entry, { kind: "build" }>;
  if (!card.revision) return { failed: card.id, asked: "" };
  for (let i = at - 1; i >= 0; i -= 1) {
    const e = entries[i]!;
    if (e.kind === "user") return { failed: card.id, asked: e.text };
  }
  return { failed: card.id, asked: "" };
}

const briefLine = (brief: LessonBrief) =>
  [
    brief.audience,
    brief.minutes ? `${brief.minutes} min` : null,
    brief.language ? LANGUAGE_LABEL[brief.language] : null,
    brief.format ? FORMAT_LABEL[brief.format] : null,
  ]
    .filter(Boolean)
    .join(" · ");

export function LessonWizard() {
  const router = useRouter();
  const [session, setSession] = useState<Session>(EMPTY);
  const [restored, setRestored] = useState(false);
  const [draft, setDraft] = useState("");
  const [format, setFormat] = useState<Format | null>(null);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<"chat" | "lesson">("chat");
  const [threadId, setThreadId] = useState("");
  const [history, setHistory] = useState(false);
  const [attach, setAttach] = useState<"models" | "sources" | null>(null);
  const [loadError, setLoadError] = useState("");
  const thread = useRef("");
  thread.current = threadId;
  const lastMessage = useRef("");
  const sending = useRef(false);
  const confirmKey = useRef("");
  const bottom = useRef<HTMLDivElement>(null);
  // Always the latest session, for async steps that outlive a render.
  const live = useRef(session);
  live.current = session;

  /** Opens a saved conversation from history (or `?session=`), picking up where it stopped. */
  const open = useCallback(async (id: string) => {
    setLoadError("");
    try {
      const saved = await apiFetch<{ id: string; session: Session }>(
        `/learning/lesson-wizard/sessions/${id}`,
      );
      const { session: next, unsent } = resume({ ...EMPTY, ...saved.session });
      live.current = next;
      setSession(next);
      if (unsent) setDraft(unsent);
      setThreadId(saved.id);
      setView("chat");
      confirmKey.current = "";
    } catch (error) {
      setLoadError((error as Error).message);
    }
  }, []);

  // `?lesson=` opens a lesson, `?session=` a saved conversation; a prompt typed on the console home
  // carries over.
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const lesson = q.get("lesson");
    const saved = q.get("session");
    const start = sessionStorage.getItem("void-start-prompt");
    if (start) {
      setDraft(start.slice(0, 600));
      sessionStorage.removeItem("void-start-prompt");
    }
    if (lesson && SESSION_RE.test(lesson)) {
      setSession({ ...EMPTY, planId: lesson });
      setView("lesson");
      setRestored(true);
    } else if (saved && SESSION_RE.test(saved))
      void open(saved).finally(() => setRestored(true));
    else setRestored(true);
  }, [open]);

  // Every change is saved to the conversation's thread, so history always shows the latest state.
  useEffect(() => {
    if (!restored || !threadId || !session.entries.length) return;
    const id = setTimeout(() => {
      const {
        entries,
        brief,
        chosen,
        sources,
        outline,
        baseline,
        outlineMode,
        planId,
      } = session;
      void apiFetch(`/learning/lesson-wizard/sessions/${threadId}`, {
        method: "PUT",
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
      }).catch(() => undefined);
    }, 600);
    return () => clearTimeout(id);
  }, [session, threadId, restored]);

  /** The conversation's thread, created with the first message. */
  async function ensureThread() {
    if (thread.current) return thread.current;
    const {
      entries,
      brief,
      chosen,
      sources,
      outline,
      baseline,
      outlineMode,
      planId,
    } = live.current;
    const created = await apiFetch<{ id: string }>(
      "/learning/lesson-wizard/sessions",
      {
        method: "POST",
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
      },
    );
    thread.current = created.id;
    setThreadId(created.id);
    router.replace(`/console/learn/create?session=${created.id}`, {
      scroll: false,
    });
    return created.id;
  }

  const entryCount = session.entries.length;
  useEffect(() => {
    if (entryCount)
      bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [entryCount]);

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
      entries: s.entries.map((e) =>
        e.id === id ? ({ ...e, ...change } as Entry) : e,
      ),
    }));
  /** Only the newest question is live; earlier cards fold into the answer the teacher gave. */
  const closeCards = () =>
    update((s) => ({
      ...s,
      entries: s.entries
        .filter((e) => e.kind !== "error")
        .map((e) =>
          e.kind === "details" || e.kind === "models" || e.kind === "outline"
            ? { ...e, open: false }
            : e,
        ),
    }));
  const fail = (error: unknown, retry: "turn" | "outline" | "build") =>
    push({ id: uid(), kind: "error", text: (error as Error).message, retry });

  function offerModels(brief: LessonBrief, terms: string) {
    push({
      id: uid(),
      kind: "models",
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
    setDraft("");
    setBusy(true);
    const first = stage === "start";
    const brief =
      first && format && before.brief
        ? { ...before.brief, format }
        : before.brief;
    const reading = uid();
    push(
      { id: uid(), kind: "user", text: message },
      {
        id: reading,
        kind: "activity",
        label: first ? "Reading your request" : "Thinking",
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
      const turn = await apiFetch<LessonTurn>("/learning/lesson-wizard/turn", {
        method: "POST",
        body: { message, stage, ...(brief ? { brief } : {}) },
      });
      const nextBrief: LessonBrief =
        first && format && !turn.brief.format
          ? { ...turn.brief, format }
          : turn.brief;
      update((s) => ({
        ...s,
        brief: nextBrief,
        entries: s.entries.filter((e) => e.id !== reading),
      }));
      if (turn.action !== "reply") closeCards();
      const attached =
        turn.action === "find_models" &&
        live.current.chosen.length > 0 &&
        !live.current.entries.some((e) => e.kind === "models");
      push({
        id: uid(),
        kind: "agent",
        text: attached
          ? `${nextBrief.topic} for ${nextBrief.audience}, ${nextBrief.minutes} minutes, built around ${listOf(live.current.chosen.map((m) => m.title))}.`
          : turn.reply,
      });
      if (turn.action === "ask")
        push({ id: uid(), kind: "details", fields: [...turn.ask], open: true });
      else if (turn.action === "find_models") {
        // Models the teacher attached are the ones to teach with; ask only if they want more.
        if (attached) await planOutline(nextBrief);
        else offerModels(nextBrief, turn.searchTerms);
      } else if (turn.action === "draft_outline") await planOutline(nextBrief);
      else if (turn.action === "revise_outline")
        await planOutline(
          nextBrief,
          live.current.outline ? message : undefined,
        );
      else if (turn.action === "build") await build();
    } catch (error) {
      update((s) => ({
        ...s,
        entries: s.entries.filter((e) => e.id !== reading),
      }));
      fail(error, "turn");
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
        kind: "agent",
        text: "Pick at least one 3D model first.",
      });
      offerModels(brief, modelSearchTerms(brief.topic));
      return;
    }
    const minutes = brief.minutes ?? 40;
    const activity = uid();
    push({
      id: activity,
      kind: "activity",
      label: feedback
        ? "Reworking the outline"
        : `Planning a ${minutes}-minute class for ${brief.audience}`,
      done: false,
    });
    setBusy(true);
    try {
      const result = await apiFetch<{
        outline: LessonOutline;
        mode: "ai" | "template";
      }>("/learning/lesson-wizard/outline", {
        method: "POST",
        body: {
          prompt: brief.topic.slice(0, 600),
          format: brief.format ?? "presentation",
          audience: brief.audience,
          minutes,
          language: brief.language ?? "en",
          models: s.chosen.map((m) => ({
            reference: m.reference,
            title: m.title.slice(0, 200),
          })),
          ...(s.sources.length
            ? { sourceIds: s.sources.map((source) => source.id) }
            : {}),
          ...(feedback && s.outline ? { feedback, previous: s.outline } : {}),
        },
      });
      confirmKey.current = "";
      closeCards();
      patch(activity, {
        label: `${feedback ? "Reworked" : "Planned"} a ${minutes}-minute class · ${result.outline.sections.length} sections`,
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
          kind: "agent",
          text: "Here’s how I’d run it. Change any section’s time, or tell me what to change.",
        });
      push({ id: uid(), kind: "outline", open: true });
    } catch (error) {
      patch(activity, {
        label: "Couldn’t plan the class",
        done: true,
        failed: true,
      });
      fail(error, "outline");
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
    const r = await apiFetch<{ taskId: string }>(
      `/learning/agent/threads/${thread.id}/messages`,
      {
        method: "POST",
        body: {
          eventKey: crypto.randomUUID(),
          revision: thread.revision,
          mode: "act",
          message,
          planId: s.planId,
          visualPreference: "model",
          illustrations: "off",
          durationMinutes: s.brief?.minutes ?? 40,
          ...(s.brief?.audience ? { audience: s.brief.audience } : {}),
          sourceIds: s.sources.map((source) => source.id),
        },
      },
    );
    push({ id: uid(), kind: "build", taskId: r.taskId, revision: true });
  }

  async function build() {
    const s = live.current;
    if (!s.outline || !s.brief) return;
    const { brief, outline, chosen } = s;
    const minutes = brief.minutes ?? 40;
    setBusy(true);
    try {
      const thread = await agentThread();
      const library = chosen.filter((m) => m.source !== "sketchfab");
      const primary = library[0]?.reference;
      const language = brief.language ?? "en";
      confirmKey.current ||= crypto.randomUUID();
      const r = await apiFetch<{ taskId: string }>(
        `/learning/agent/threads/${thread.id}/messages`,
        {
          method: "POST",
          body: {
            eventKey: confirmKey.current,
            revision: thread.revision,
            mode: "act",
            message:
              `Create the lesson “${outline.title}” for ${brief.audience} (${minutes} minutes, ${LANGUAGE_LABEL[language]}) from the confirmed timed outline. Request: ${brief.topic}`.slice(
                0,
                4000,
              ),
            visualPreference: "model",
            illustrations: "off",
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
            ...(primary?.startsWith("private:")
              ? { privateModelId: primary.slice(8) }
              : {}),
            ...(primary?.startsWith("asset:")
              ? { assetId: primary.slice(6) }
              : {}),
            outline: {
              ...outline,
              format: brief.format ?? "presentation",
              language,
              models: chosen.map((m) => ({
                reference: m.reference,
                title: m.title.slice(0, 200),
              })),
            },
          },
        },
      );
      closeCards();
      push({ id: uid(), kind: "build", taskId: r.taskId });
    } catch (error) {
      fail(error, "build");
    } finally {
      setBusy(false);
    }
  }

  function retry(kind: "turn" | "outline" | "build") {
    update((s) => ({
      ...s,
      entries: s.entries.filter((e) => e.kind !== "error"),
    }));
    const brief = live.current.brief;
    if (kind === "turn") {
      // The failed message is already in the thread; send it again without repeating it.
      update((s) => {
        const at = s.entries.map((e) => e.kind).lastIndexOf("user");
        return { ...s, entries: at >= 0 ? s.entries.slice(0, at) : s.entries };
      });
      void send(lastMessage.current);
    } else if (kind === "outline" && brief) void planOutline(brief);
    else if (kind === "build") {
      // A retry is a new request. Reusing the idempotency key would hand back the same failed
      // task, so "Try again" looked like it did nothing. The failed card makes way for the new one.
      confirmKey.current = "";
      const { failed, asked } = buildToRetry(live.current.entries);
      if (failed)
        update((s) => ({
          ...s,
          entries: s.entries.filter((e) => e.id !== failed),
        }));
      if (asked) {
        setBusy(true);
        void revise(asked)
          .catch((error) => fail(error, "build"))
          .finally(() => setBusy(false));
      } else void build();
    }
  }

  function submitDetails(
    values: Pick<LessonBrief, "audience" | "minutes" | "language" | "format">,
  ) {
    const s = live.current;
    if (!s.brief) return;
    const brief: LessonBrief = { ...s.brief, ...values };
    closeCards();
    update((x) => ({ ...x, brief }));
    push({ id: uid(), kind: "user", text: briefLine(brief) });
    if (s.outline) {
      void planOutline(
        brief,
        `Now for ${brief.audience}, ${brief.minutes} minutes, in ${LANGUAGE_LABEL[brief.language ?? "en"]}, as ${brief.format === "document" ? "a document" : "slides"}.`,
      );
      return;
    }
    push({
      id: uid(),
      kind: "agent",
      text: `${brief.topic} for ${brief.audience}, ${brief.minutes} minutes. These 3D models fit the topic; I’ve picked the top two.`,
    });
    offerModels(brief, modelSearchTerms(brief.topic));
  }

  function submitModels() {
    const s = live.current;
    if (!s.brief || !s.chosen.length) return;
    closeCards();
    push({
      id: uid(),
      kind: "user",
      text: `Use ${listOf(s.chosen.map((m) => m.title))}`,
    });
    void planOutline(
      s.brief,
      s.outline ? "Use the newly chosen 3D models." : undefined,
    );
  }

  function editDetails() {
    if (busy) return;
    closeCards();
    push(
      { id: uid(), kind: "agent", text: "Change whatever you need." },
      {
        id: uid(),
        kind: "details",
        fields: ["audience", "minutes", "language", "format"],
        open: true,
      },
    );
  }

  function startOver() {
    confirmKey.current = "";
    setSession(EMPTY);
    live.current = EMPTY;
    thread.current = "";
    setThreadId("");
    setDraft("");
    setFormat(null);
    setView("chat");
    setHistory(false);
    if (location.search)
      router.replace("/console/learn/create", { scroll: false });
  }

  function openFromHistory(item: LessonSessionSummary) {
    setHistory(false);
    if (item.kind === "chat") {
      router.push(`/console/learn/create?chat=1&thread=${item.id}`);
      return;
    }
    router.replace(`/console/learn/create?session=${item.id}`, {
      scroll: false,
    });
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
        busy ||
        !!session.planId ||
        session.entries.some((e) => e.kind === "build" && !e.revision)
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
          sources={session.sources}
          onModels={(chosen) => update((s) => ({ ...s, chosen }))}
          onSources={(sources) => update((s) => ({ ...s, sources }))}
          onClose={() => setAttach(null)}
        />
      ) : null}
    </>
  );

  if (!restored) return <div className="min-h-[calc(100dvh-58px)] bg-deeper" />;

  if (view === "lesson" && session.planId)
    return (
      <div className="min-h-[calc(100dvh-58px)] bg-deeper">
        <div className="mx-auto max-w-[1400px] px-[clamp(16px,3vw,40px)] py-8">
          <LessonView
            planId={session.planId}
            hasOutline={session.entries.length > 0}
            onEditOutline={() =>
              session.entries.length
                ? setView("chat")
                : router.push(`/console/learn/drafts/${session.planId}`)
            }
            onOpenEditor={() =>
              router.push(`/console/learn/drafts/${session.planId}`)
            }
          />
        </div>
      </div>
    );

  if (!session.entries.length)
    return (
      <>
        <Home
          draft={draft}
          setDraft={setDraft}
          format={format}
          setFormat={setFormat}
          onSend={send}
          tools={
            <>
              {attachButton}
              <FormatMenu value={format} onChange={setFormat} />
            </>
          }
          attachments={attachments}
          loadError={loadError}
          onHistory={() => setHistory(true)}
          onOpen={openFromHistory}
        />
        {overlays}
      </>
    );

  const stage = stageOf(session);
  const lastBuild = [...session.entries]
    .reverse()
    .find((e) => e.kind === "build");
  const writing = !!lastBuild && !session.planId;
  const building = session.entries.some((e) => e.kind === "build");
  const placeholder = session.planId
    ? "Ask for a change to the lesson, e.g. “add two more quiz questions”"
    : writing
      ? "The lesson is being written…"
      : busy
        ? "One moment…"
        : stage === "details"
          ? "Or just type it, e.g. “Class 9, 45 minutes”"
          : stage === "models"
            ? "Ask for different models, e.g. “one with labelled parts”"
            : stage === "outline"
              ? "Ask for a change, e.g. “add a 5-minute recap” or “make it 45 minutes”"
              : "Reply to LessonCloud";

  return (
    <div className="flex min-h-[calc(100dvh-58px)] flex-col bg-deeper">
      <header className="sticky top-0 z-10 border-b border-hairline bg-deeper">
        <div className="mx-auto flex max-w-[800px] items-center gap-3 px-[clamp(16px,3vw,32px)] py-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-semibold text-ink">
              {session.outline?.title ?? session.brief?.topic ?? "New lesson"}
            </p>
            {session.brief ? (
              <button
                type="button"
                onClick={editDetails}
                disabled={busy || building}
                className="group mt-0.5 flex max-w-full items-center gap-1 truncate text-left text-[13px] text-ink-dim hover:text-ink disabled:pointer-events-none"
              >
                <span className="truncate">
                  {session.brief.audience
                    ? briefLine({
                        ...session.brief,
                        language: session.brief.language ?? "en",
                        format: session.brief.format ?? "presentation",
                      })
                    : "Class and length to come"}
                </span>
                <span className="shrink-0 font-semibold text-brand opacity-0 transition-opacity group-hover:opacity-100">
                  Change
                </span>
              </button>
            ) : null}
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="text-ink-dim"
            onClick={() => setHistory(true)}
          >
            <History size={15} aria-hidden />
            History
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-ink-dim"
            onClick={startOver}
          >
            <SquarePen size={15} aria-hidden />
            New lesson
          </Button>
        </div>
      </header>

      <div className="mx-auto w-full max-w-[800px] flex-1 px-[clamp(16px,3vw,32px)] pb-6 pt-8">
        <ol
          className="space-y-6"
          aria-label="Conversation with LessonCloud"
          aria-live="polite"
        >
          {session.entries.map((entry, i) => {
            const agentStart =
              entry.kind !== "user" &&
              (i === 0 || session.entries[i - 1]!.kind === "user");
            return (
              <li
                key={entry.id}
                className={cn(
                  entry.kind !== "user" && !agentStart && "!mt-3",
                  entry.kind !== "user" && "pl-9",
                  "relative",
                )}
              >
                {agentStart ? (
                  <span className="absolute left-0 top-0.5" aria-hidden>
                    <BrandLogo size={24} className="rounded-[7px]" />
                  </span>
                ) : null}
                {agentStart ? (
                  <span className="sr-only">LessonCloud:</span>
                ) : null}
                <EntryView
                  entry={entry}
                  session={session}
                  busy={busy}
                  onDetails={submitDetails}
                  onChosen={(chosen) => update((s) => ({ ...s, chosen }))}
                  onModels={submitModels}
                  onOutline={(outline) => update((s) => ({ ...s, outline }))}
                  onBuild={() => {
                    push({ id: uid(), kind: "user", text: "Build the lesson" });
                    void build();
                  }}
                  onReopenOutline={() => patch(entry.id, { open: true })}
                  onRetry={retry}
                  onReady={(planId) => update((s) => ({ ...s, planId }))}
                  onStartOver={startOver}
                  onOpenLesson={() => setView("lesson")}
                  onOpenEditor={(planId) =>
                    router.push(`/console/learn/drafts/${planId}`)
                  }
                />
              </li>
            );
          })}
        </ol>
        <div ref={bottom} />
      </div>

      <div className="sticky bottom-0 bg-gradient-to-t from-deeper from-70% to-transparent pt-6">
        <div className="mx-auto max-w-[800px] px-[clamp(16px,3vw,32px)] pb-5">
          <Composer
            value={draft}
            onChange={setDraft}
            onSubmit={() => void send(draft)}
            placeholder={placeholder}
            disabled={busy || writing || (building && !session.planId)}
            tools={attachButton}
            attachments={attachments}
          />
        </div>
      </div>
      {overlays}
    </div>
  );
}

/* ——— Before the first message —————————————————————————————————————————————————————— */

const STATUS_LABEL: Record<
  NonNullable<LessonSessionSummary["status"]>,
  string
> = {
  started: "In progress",
  outline: "Outline ready",
  building: "Writing",
  ready: "Lesson ready",
};

const when = (iso: string) => {
  const date = new Date(iso);
  const days = Math.floor((Date.now() - date.getTime()) / 86_400_000);
  if (days < 1 && new Date().getDate() === date.getDate())
    return date.toLocaleTimeString(undefined, {
      hour: "numeric",
      minute: "2-digit",
    });
  if (days < 7) return date.toLocaleDateString(undefined, { weekday: "short" });
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
};

function useSessions() {
  return useQuery({
    queryKey: ["lesson-sessions"],
    queryFn: () =>
      apiFetch<{ sessions: LessonSessionSummary[] }>(
        "/learning/lesson-wizard/sessions",
      ),
    staleTime: 10_000,
  });
}

function Home({
  draft,
  setDraft,
  onSend,
  tools,
  attachments,
  loadError,
  onHistory,
  onOpen,
}: {
  draft: string;
  setDraft: (value: string) => void;
  format: Format | null;
  setFormat: (value: Format | null) => void;
  onSend: (text: string) => void;
  tools: ReactNode;
  attachments: ReactNode;
  loadError: string;
  onHistory: () => void;
  onOpen: (item: LessonSessionSummary) => void;
}) {
  const sessions = useSessions();
  const recent = (sessions.data?.sessions ?? [])
    .filter((item) => item.kind === "lesson")
    .slice(0, 4);
  return (
    <div className="relative min-h-[calc(100dvh-58px)] bg-deeper">
      <div className="absolute right-[clamp(16px,3vw,32px)] top-4">
        <Button
          variant="ghost"
          size="sm"
          className="text-ink-dim"
          onClick={onHistory}
        >
          <History size={15} aria-hidden />
          History
        </Button>
      </div>
      <div className="mx-auto flex max-w-[720px] flex-col px-[clamp(16px,3vw,32px)] pb-16 pt-[clamp(56px,14vh,140px)]">
        <h1 className="text-center text-[30px] font-bold leading-tight tracking-[-0.025em] text-ink sm:text-[34px]">
          What are we teaching today?
        </h1>
        <p className="mt-2.5 text-center text-[15px] text-ink-dim">
          Describe the lesson in your own words. Attach your own 3D models or
          notes if you have them.
        </p>
        {loadError ? <ErrorNote className="mt-6" message={loadError} /> : null}
        <div className="mt-8">
          <Composer
            large
            autoFocus
            value={draft}
            onChange={setDraft}
            onSubmit={() => onSend(draft)}
            placeholder="e.g. The human heart and how blood flows through it, for class 8"
            tools={tools}
            attachments={attachments}
          />
        </div>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {EXAMPLES.map((example) => (
            <button
              key={example}
              type="button"
              onClick={() => setDraft(example)}
              className="rounded-full border border-hairline bg-surface px-3.5 py-1.5 text-[13px] text-ink-dim transition-colors duration-150 ease-standard hover:border-hairline-strong hover:text-ink"
            >
              {example}
            </button>
          ))}
        </div>

        {recent.length ? (
          <section className="mt-16" aria-labelledby="recent-sessions">
            <div className="flex items-baseline justify-between">
              <h2
                id="recent-sessions"
                className="text-[13px] font-semibold text-ink-dim"
              >
                Continue where you left off
              </h2>
              <button
                type="button"
                onClick={onHistory}
                className="text-[13px] font-semibold text-ink-dim hover:text-ink"
              >
                All history
              </button>
            </div>
            <ul className="mt-2 divide-y divide-hairline overflow-hidden rounded-card border border-hairline bg-surface">
              {recent.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => onOpen(item)}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors duration-150 ease-standard hover:bg-veil-4"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-semibold text-ink">
                        {item.title}
                      </span>
                      <span className="block truncate text-[12.5px] text-ink-dim">
                        {[
                          item.status ? STATUS_LABEL[item.status] : "",
                          item.detail,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                    <span className="shrink-0 text-[12.5px] text-ink-faint">
                      {when(item.updatedAt)}
                    </span>
                    <ChevronRight
                      size={16}
                      className="shrink-0 text-ink-faint"
                      aria-hidden
                    />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <p className="mt-8 text-center text-[13px] text-ink-faint">
          Prefer to write it yourself?{" "}
          <Link
            href="/console/learn/create?manual=1"
            className="font-semibold text-ink-dim underline decoration-hairline-strong underline-offset-4 hover:text-ink"
          >
            Start from a blank lesson
          </Link>
        </p>
      </div>
    </div>
  );
}

/* ——— History ————————————————————————————————————————————————————————————————————— */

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
  const [query, setQuery] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const items = (sessions.data?.sessions ?? []).filter((item) =>
    item.title.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const groups: [string, LessonSessionSummary[]][] = [
    ["Lessons", items.filter((item) => item.kind === "lesson")],
    ["Agent chats", items.filter((item) => item.kind === "chat")],
  ];
  async function remove(id: string) {
    setError("");
    try {
      await apiFetch(`/learning/agent/threads/${id}`, { method: "DELETE" });
      setConfirm("");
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
          <h2
            id="history-title"
            className="mr-auto text-[16px] font-bold text-ink"
          >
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
            <ErrorNote
              className="mx-2"
              message={(sessions.error as Error).message}
            />
          ) : items.length === 0 ? (
            <p className="px-2 py-6 text-center text-[14px] text-ink-dim">
              {query
                ? "Nothing matches that."
                : "Your lesson conversations will show up here."}
            </p>
          ) : (
            groups.map(([label, list]) =>
              list.length ? (
                <section key={label} className="mb-4" aria-label={label}>
                  <h3 className="px-2 pb-1.5 text-[12px] font-semibold text-ink-faint">
                    {label}
                  </h3>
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
                              onClick={() => setConfirm("")}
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
                              aria-current={
                                item.id === current ? "true" : undefined
                              }
                              className={cn(
                                "block w-full rounded-control px-2.5 py-2 pr-10 text-left transition-colors duration-150 ease-standard hover:bg-veil-4",
                                item.id === current &&
                                  "bg-heat-8 hover:bg-heat-8",
                              )}
                            >
                              <span className="block truncate text-[14px] font-semibold text-ink">
                                {item.title}
                              </span>
                              <span className="block truncate text-[12.5px] text-ink-dim">
                                {[
                                  item.kind === "chat"
                                    ? "Opens in the lesson agent"
                                    : item.status
                                      ? STATUS_LABEL[item.status]
                                      : "",
                                  item.detail,
                                  when(item.updatedAt),
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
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
  onPick: (tab: "models" | "sources") => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const options: ["models" | "sources", string, string][] = [
    ["models", "Your 3D models", "From your Model Library or workspace"],
    [
      "sources",
      "Reference material",
      "Notes, a textbook chapter, slides or a link",
    ],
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
                  {id === "models" ? (
                    <Box size={15} />
                  ) : (
                    <Paperclip size={15} />
                  )}
                </span>
                <span>
                  <span className="block text-[14px] font-semibold text-ink">
                    {label}
                  </span>
                  <span className="block text-[12.5px] text-ink-dim">
                    {hint}
                  </span>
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
  const chip = (
    key: string,
    icon: ReactNode,
    label: string,
    remove: () => void,
  ) => (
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
        chip(m.reference, <Box size={13} />, m.title, () =>
          onRemoveModel(m.reference),
        ),
      )}
      {sources.map((source) =>
        chip(source.id, <Paperclip size={13} />, source.title, () =>
          onRemoveSource(source.id),
        ),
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
  sources,
  onModels,
  onSources,
  onClose,
}: {
  tab: "models" | "sources";
  onTab: (tab: "models" | "sources") => void;
  models: WizardModel[];
  sources: SourceRef[];
  onModels: (models: WizardModel[]) => void;
  onSources: (sources: SourceRef[]) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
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
          <h2
            id="attach-title"
            className="mr-auto text-[17px] font-bold text-ink"
          >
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
              ["models", "Your 3D models"],
              ["sources", "Reference material"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => onTab(id)}
              className={cn(
                "-mb-px border-b-2 py-3 text-[14px] font-semibold transition-colors duration-150 ease-standard",
                tab === id
                  ? "border-brand text-ink"
                  : "border-transparent text-ink-dim hover:text-ink",
              )}
            >
              {label}
              {id === "models" && models.length ? ` · ${models.length}` : ""}
              {id === "sources" && sources.length ? ` · ${sources.length}` : ""}
            </button>
          ))}
        </div>
        {tab === "models" ? (
          <LibraryModels chosen={models} onChange={onModels} />
        ) : (
          <ReferencePicker chosen={sources} onChange={onSources} />
        )}
        <footer className="flex items-center gap-3 border-t border-hairline bg-[#fbfbfc] px-5 py-3">
          <p className="mr-auto text-[13px] text-ink-dim">
            {tab === "models"
              ? `${models.length} of ${MAX_MODELS} models. Each gets its own explore section.`
              : "The outline and the lesson follow what you attach."}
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
  onChange,
}: {
  chosen: WizardModel[];
  onChange: (models: WizardModel[]) => void;
}) {
  const [query, setQuery] = useState("");
  const [term, setTerm] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setTerm(query.trim()), 300);
    return () => clearTimeout(id);
  }, [query]);
  const results = useQuery({
    queryKey: ["attach-models", term],
    queryFn: async () => {
      const q = encodeURIComponent(term);
      const [mine, workspace] = await Promise.allSettled([
        apiFetch<{ items: PickerItem[] }>(
          `/learning/model-picker?source=private&q=${q}`,
        ),
        apiFetch<{ items: PickerItem[] }>(
          `/learning/model-picker?source=workspace&q=${q}`,
        ),
      ]);
      return [
        ...(mine.status === "fulfilled" ? mine.value.items : []).map(
          (m): WizardModel => ({
            reference: m.reference,
            title: m.title,
            source: "library",
            hotspots: m.hotspots ?? 0,
            thumbnailUrl: m.thumbnailUrl?.startsWith("/api/v1")
              ? m.thumbnailUrl.replace("/api/v1", API_PUBLIC_BASE)
              : (m.thumbnailUrl ?? null),
          }),
        ),
        ...(workspace.status === "fulfilled" ? workspace.value.items : []).map(
          (m): WizardModel => ({
            reference: m.reference,
            title: m.title,
            source: "workspace",
            hotspots: m.hotspots ?? 0,
            thumbnailUrl: m.thumbnailUrl,
            license: m.license ?? undefined,
            ...licenceFlags(m.license),
          }),
        ),
      ];
    },
    staleTime: 30_000,
  });
  const isChosen = (m: WizardModel) =>
    chosen.some((c) => c.reference === m.reference);
  const toggle = (m: WizardModel) =>
    onChange(
      isChosen(m)
        ? chosen.filter((c) => c.reference !== m.reference)
        : chosen.length >= MAX_MODELS
          ? chosen
          : [...chosen, m],
    );
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-3 px-5 py-3">
        <div className="relative flex-1">
          <Search
            size={15}
            aria-hidden
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-faint"
          />
          <input
            autoFocus
            aria-label="Search your models"
            value={query}
            placeholder="Search your models"
            onChange={(e) => setQuery(e.target.value)}
            className="h-9 w-full rounded-control border border-hairline-strong bg-surface pl-8 pr-3 text-[14px] text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-brand focus:outline-none focus-visible:!outline-none focus-visible:ring-[3px] focus-visible:ring-heat-12"
          />
        </div>
        <Link
          href="/console/learn/library"
          className={
            buttonVariants({ variant: "outline", size: "sm" }) + " text-ink"
          }
        >
          <Upload size={14} aria-hidden />
          Upload a model
        </Link>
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
                    disabled={!selected && chosen.length >= MAX_MODELS}
                    onClick={() => toggle(m)}
                    className={cn(
                      "block w-full overflow-hidden rounded-control border bg-surface text-left transition-[border-color,box-shadow] duration-150 ease-standard disabled:cursor-not-allowed disabled:!opacity-50",
                      selected
                        ? "border-brand ring-1 ring-brand"
                        : "border-hairline hover:border-hairline-strong",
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
                          "absolute right-2 top-2 grid h-5 w-5 place-items-center rounded-[5px] border-[1.5px]",
                          selected
                            ? "border-brand bg-brand text-white"
                            : "border-white bg-white/80",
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
                        {sourceLabel(m)} · {m.hotspots} hotspot
                        {m.hotspots === 1 ? "" : "s"}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
      </ul>
      {results.data && results.data.length === 0 ? (
        <p className="px-5 pb-5 text-[14px] text-ink-dim">
          {term
            ? `None of your models match “${term}”.`
            : "You haven’t added any 3D models yet."}{" "}
          Upload one in your Library, or I’ll suggest models from Sketchfab as
          we go.
        </p>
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
    queryKey: ["learning-sources"],
    queryFn: () => apiFetch<{ sources: SourceRow[] }>("/learning/sources"),
    refetchInterval: (q) =>
      q.state.data?.sources.some((source) => source.status === "extracting")
        ? 3000
        : false,
  });
  const [link, setLink] = useState("");
  const [working, setWorking] = useState("");
  const [error, setError] = useState("");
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
    onChange(
      isChosen(source.id) || chosen.length >= 20 ? chosen : [...chosen, source],
    );
  const toggle = (source: SourceRow) =>
    isChosen(source.id)
      ? onChange(chosen.filter((c) => c.id !== source.id))
      : add({ id: source.id, title: source.title.slice(0, 300) });

  async function upload(files: File[]) {
    setError("");
    for (const f of files) {
      setWorking(`Uploading ${f.name}…`);
      try {
        if (f.size > 10 * 1024 * 1024)
          throw new Error("Files can be up to 10 MB.");
        const r = await apiUploadLearningFile<{
          source: { id: string; title?: string };
        }>({
          intentPath: "/learning/sources/upload-intent",
          completePath: "/learning/sources/complete-upload",
          multipartPath: "/learning/sources/upload",
          file: f,
          fileName: f.name,
          mime: f.type || "application/octet-stream",
        });
        add({
          id: r.source.id,
          title: (r.source.title ?? f.name).slice(0, 300),
        });
      } catch (e) {
        setError(`${f.name}: ${(e as Error).message}`);
      }
    }
    setWorking("");
    await list.refetch();
  }

  async function addLink() {
    setError("");
    setWorking("Reading the page…");
    try {
      const r = await apiFetch<{
        results: { url: string; sourceId?: string; error?: string }[];
      }>("/learning/sources/links", {
        method: "POST",
        body: { urls: [link.trim()] },
      });
      const first = r.results[0];
      if (!first?.sourceId)
        throw new Error(first?.error ?? "That link couldn’t be added.");
      add({
        id: first.sourceId,
        title: (() => {
          const url = new URL(link.trim());
          return (url.hostname + url.pathname).replace(/\/$/, "").slice(0, 300);
        })(),
      });
      setLink("");
      await list.refetch();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking("");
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
            e.currentTarget.value = "";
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
              const failed = source.status === "failed";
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
                        "grid h-[18px] w-[18px] shrink-0 place-items-center rounded-[5px] border-[1.5px]",
                        selected
                          ? "border-brand bg-brand text-white"
                          : "border-hairline-strong bg-surface",
                      )}
                    >
                      {selected ? <Check size={12} strokeWidth={3} /> : null}
                    </span>
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-control bg-surface-raised text-ink-dim">
                      {source.mime === "text/html" ? (
                        <Link2 size={14} />
                      ) : (
                        <FileText size={14} />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-semibold text-ink">
                        {source.title}
                      </span>
                      <span className="block truncate text-[12.5px] text-ink-dim">
                        {failed
                          ? source.error || "Couldn’t be read"
                          : source.status === "extracting"
                            ? "Preparing…"
                            : `Added ${when(source.createdAt)}`}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
        {list.data && rows.length === 0 ? (
          <li className="px-2 py-6 text-center text-[14px] text-ink-dim">
            Upload notes, a chapter or slides, or paste a link. The outline and
            the lesson will follow them.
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
}: {
  onStartOver: () => void;
  entry: Entry;
  session: Session;
  busy: boolean;
  onDetails: (
    values: Pick<LessonBrief, "audience" | "minutes" | "language" | "format">,
  ) => void;
  onChosen: (models: WizardModel[]) => void;
  onModels: () => void;
  onOutline: (outline: LessonOutline) => void;
  onBuild: () => void;
  onReopenOutline: () => void;
  onRetry: (kind: "turn" | "outline" | "build") => void;
  onReady: (planId: string) => void;
  onOpenLesson: () => void;
  onOpenEditor: (planId: string) => void;
}) {
  const latest =
    entry.kind === "outline" &&
    entry.id ===
      [...session.entries].reverse().find((e) => e.kind === "outline")?.id;
  switch (entry.kind) {
    case "user":
      return (
        <div className="flex justify-end">
          <p className="max-w-[85%] whitespace-pre-wrap rounded-[14px] rounded-br-[4px] bg-[#e8e8ee] px-4 py-2.5 text-[15px] leading-relaxed text-ink">
            {entry.text}
          </p>
        </div>
      );
    case "agent":
      return (
        <p className="text-[15px] leading-relaxed text-ink">{entry.text}</p>
      );
    case "activity":
      return (
        <p className="flex items-center gap-2 text-[13.5px] text-ink-dim">
          {entry.failed ? (
            <CircleAlert
              size={15}
              className="text-state-rejected"
              aria-hidden
            />
          ) : entry.done ? (
            <Check
              size={15}
              strokeWidth={2.5}
              className="text-state-approved"
              aria-hidden
            />
          ) : (
            <OrbitMark size={17} intro={false} />
          )}
          <span className={entry.done ? "" : "lc-shimmer"}>{entry.label}</span>
        </p>
      );
    case "error":
      return (
        <div className="flex flex-wrap items-center gap-3 rounded-card border border-[#f3c9c9] bg-[#fdf3f3] px-4 py-3 text-[14px] text-ink">
          <CircleAlert
            size={16}
            className="shrink-0 text-state-rejected"
            aria-hidden
          />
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
    case "details":
      return entry.open && session.brief ? (
        <DetailsCard
          fields={entry.fields}
          brief={session.brief}
          onSubmit={onDetails}
        />
      ) : null;
    case "models":
      return entry.open && session.brief ? (
        <ModelPicker
          terms={entry.terms}
          topic={session.brief.topic}
          chosen={session.chosen}
          onChange={onChosen}
          busy={busy}
          onSubmit={onModels}
        />
      ) : null;
    case "outline":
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
          />
        ) : latest ? (
          <button
            type="button"
            onClick={onReopenOutline}
            disabled={busy || session.entries.some((e) => e.kind === "build")}
            className="flex items-center gap-2 rounded-control border border-hairline bg-surface px-3 py-2 text-[13px] text-ink-dim hover:text-ink disabled:pointer-events-none"
          >
            <span className="font-semibold text-ink">Timed outline</span>
            {session.outline.sections.length} sections · {session.brief.minutes}{" "}
            min
          </button>
        ) : (
          <p className="text-[13px] text-ink-faint">
            Earlier outline, replaced below
          </p>
        )
      ) : null;
    case "build":
      return (
        <BuildCard
          taskId={entry.taskId}
          revision={!!entry.revision}
          latest={
            entry.id ===
            [...session.entries].reverse().find((e) => e.kind === "build")?.id
          }
          onStartOver={onStartOver}
          title={session.outline?.title ?? "Your lesson"}
          meta={session.brief ? briefLine(session.brief) : ""}
          onRetry={() => onRetry("build")}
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
  onSubmit: (
    values: Pick<LessonBrief, "audience" | "minutes" | "language" | "format">,
  ) => void;
}) {
  const [audience, setAudience] = useState(brief.audience ?? "");
  const [other, setOther] = useState(
    brief.audience && !CLASS_CHOICES.includes(brief.audience as never),
  );
  const [minutes, setMinutes] = useState(brief.minutes ?? 40);
  const [language, setLanguage] = useState<LessonLanguage>(
    brief.language ?? "en",
  );
  const [format, setFormat] = useState<Format>(brief.format ?? "presentation");
  const ask = new Set(fields);
  const ready = audience.trim().length >= 2;
  return (
    <TurnCard>
      <div className="space-y-5 px-5 py-5">
        {ask.has("audience") ? (
          <div>
            <FieldLabel>Class or year</FieldLabel>
            <div
              className="flex flex-wrap gap-2"
              role="radiogroup"
              aria-label="Class or year"
            >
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
                  if (CLASS_CHOICES.includes(audience as never))
                    setAudience("");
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
          {ask.has("minutes") ? (
            <div>
              <FieldLabel>Class length</FieldLabel>
              <div
                className="flex flex-wrap gap-2"
                role="radiogroup"
                aria-label="Class length"
              >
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
          {ask.has("language") ? (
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
                    {lang.label}
                  </Choice>
                ))}
              </div>
            </div>
          ) : null}
          {ask.has("format") ? (
            <div>
              <FieldLabel>Format</FieldLabel>
              <div
                className="flex flex-wrap gap-2"
                role="radiogroup"
                aria-label="Format"
              >
                {(["presentation", "document"] as const).map((id) => (
                  <Choice
                    key={id}
                    selected={format === id}
                    onClick={() => setFormat(id)}
                  >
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
          {ask.has("audience")
            ? "I’ll match the depth, words and examples to them."
            : "You can change these later."}
        </p>
        <Button
          variant="primary"
          disabled={!ready}
          onClick={() =>
            onSubmit({
              audience: audience.trim(),
              minutes,
              language: ask.has("language")
                ? language
                : (brief.language ?? "en"),
              format: ask.has("format")
                ? format
                : (brief.format ?? "presentation"),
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

function ModelPicker({
  terms,
  topic,
  chosen,
  onChange,
  busy,
  onSubmit,
}: {
  terms: string;
  topic: string;
  chosen: WizardModel[];
  onChange: (models: WizardModel[]) => void;
  busy: boolean;
  onSubmit: () => void;
}) {
  const [query, setQuery] = useState("");
  const [term, setTerm] = useState(terms);
  const seeded = useRef(chosen.length > 0);
  useEffect(() => {
    if (!query.trim()) return setTerm(terms);
    const id = setTimeout(() => setTerm(query.trim()), 350);
    return () => clearTimeout(id);
  }, [query, terms]);

  const results = useQuery({
    queryKey: ["wizard-models", term],
    queryFn: async () => {
      const q = encodeURIComponent(term);
      const [mine, workspace, sketchfab] = await Promise.allSettled([
        apiFetch<{ items: PickerItem[] }>(
          `/learning/model-picker?source=private&q=${q}`,
        ),
        apiFetch<{ items: PickerItem[] }>(
          `/learning/model-picker?source=workspace&q=${q}`,
        ),
        term
          ? apiFetch<{ models: SketchfabItem[] }>(
              `/tools/sketchfab/find?q=${q}`,
            )
          : Promise.resolve({ models: [] as SketchfabItem[] }),
      ]);
      const library: WizardModel[] = [
        ...(mine.status === "fulfilled" ? mine.value.items : []).map((m) => ({
          reference: m.reference,
          title: m.title,
          source: "library" as const,
          hotspots: m.hotspots ?? 0,
          thumbnailUrl: m.thumbnailUrl?.startsWith("/api/v1")
            ? m.thumbnailUrl.replace("/api/v1", API_PUBLIC_BASE)
            : (m.thumbnailUrl ?? null),
        })),
        ...(workspace.status === "fulfilled" ? workspace.value.items : []).map(
          (m) => ({
            reference: m.reference,
            title: m.title,
            source: "workspace" as const,
            hotspots: m.hotspots ?? 0,
            thumbnailUrl: m.thumbnailUrl,
            license: m.license ?? undefined,
            ...licenceFlags(m.license),
          }),
        ),
      ];
      const remote: WizardModel[] = (
        sketchfab.status === "fulfilled" ? sketchfab.value.models : []
      )
        .filter((m) => m.aiUseAllowed)
        .map((m) => ({
          reference: `sketchfab:${m.uid}`,
          title: m.name,
          source: "sketchfab" as const,
          hotspots: 0,
          thumbnailUrl: m.thumbnail,
          author: m.author,
          license: m.license,
          ...licenceFlags(m.license),
        }));
      // Library models come first: they are ready to teach with, hotspots and all. They already
      // matched the search on the server. A Sketchfab result is only suggested when its title names
      // the topic: search engines happily return a totem for "eye".
      const words = term.toLowerCase().split(/\s+/).filter(Boolean);
      const relevance = (title: string) => {
        const own = title.toLowerCase().split(/[^a-z0-9]+/);
        return words.filter((w) =>
          own.some(
            (o) => o === w || o === `${w}s` || o === `${w}es` || `${o}s` === w,
          ),
        ).length;
      };
      const scored = remote
        .map((m, order) => ({ m, order, score: relevance(m.title) }))
        .sort((a, b) => b.score - a.score || a.order - b.order);
      const ranked = [
        ...library
          .sort((a, b) => b.hotspots - a.hotspots)
          .map((m) => ({ m, fits: true })),
        ...scored.map(({ m, score }) => ({ m, fits: score > 0 })),
      ];
      let picks = 0;
      return {
        models: ranked.slice(0, 8).map(({ m, fits }) => {
          const suggested = !!term && fits && picks < 2;
          if (suggested) picks += 1;
          return { ...m, suggested };
        }),
        sketchfabUnavailable: sketchfab.status === "rejected",
      };
    },
    staleTime: 60_000,
  });

  // The top two suggestions are picked the first time.
  useEffect(() => {
    if (seeded.current || !results.data) return;
    seeded.current = true;
    onChange(results.data.models.filter((m) => m.suggested));
  }, [results.data, onChange]);

  const isChosen = (m: WizardModel) =>
    chosen.some((c) => c.reference === m.reference);
  const toggle = (m: WizardModel) =>
    onChange(
      isChosen(m)
        ? chosen.filter((c) => c.reference !== m.reference)
        : chosen.length >= MAX_MODELS
          ? chosen
          : [...chosen, m],
    );
  const visible = [
    ...chosen.filter(
      (c) => !results.data?.models.some((m) => m.reference === c.reference),
    ),
    ...(results.data?.models ?? []),
  ];

  return (
    <TurnCard>
      <div className="flex flex-wrap items-center gap-3 border-b border-hairline px-5 py-3">
        <p className="mr-auto text-[14px] font-semibold text-ink">3D models</p>
        <div className="relative w-full sm:w-[260px]">
          <Search
            size={15}
            aria-hidden
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-faint"
          />
          <label htmlFor="model-search" className="sr-only">
            Search Model Library and Sketchfab
          </label>
          <input
            id="model-search"
            value={query}
            placeholder={`Search, e.g. ${terms || lower(topic).split(" ").slice(0, 2).join(" ")}`}
            onChange={(e) => setQuery(e.target.value)}
            className="h-8 w-full rounded-control border border-hairline-strong bg-surface pl-8 pr-3 text-[13px] text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-brand focus:outline-none focus-visible:!outline-none focus-visible:ring-[3px] focus-visible:ring-heat-12"
          />
        </div>
      </div>
      <ul
        className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 md:grid-cols-4"
        aria-busy={results.isLoading}
      >
        {results.isLoading
          ? [0, 1, 2, 3].map((i) => (
              <li
                key={i}
                className="overflow-hidden rounded-control border border-hairline"
              >
                <Skeleton className="aspect-[4/3] w-full rounded-none" />
                <div className="space-y-1.5 px-3 py-2.5">
                  <Skeleton className="h-3.5 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </li>
            ))
          : visible.map((m) => {
              const selected = isChosen(m);
              const full = !selected && chosen.length >= MAX_MODELS;
              return (
                <li key={m.reference}>
                  <button
                    type="button"
                    aria-pressed={selected}
                    disabled={full}
                    onClick={() => toggle(m)}
                    title={m.license ? `${m.title} — ${m.license}` : m.title}
                    className={cn(
                      "block h-full w-full overflow-hidden rounded-control border bg-surface text-left transition-[border-color,box-shadow] duration-150 ease-standard disabled:cursor-not-allowed disabled:!opacity-50",
                      selected
                        ? "border-brand ring-1 ring-brand"
                        : "border-hairline hover:border-hairline-strong",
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
                      {m.suggested ? (
                        <span className="absolute left-2 top-2 rounded-[5px] bg-white px-1.5 py-0.5 text-[11px] font-semibold text-brand shadow-panel">
                          Suggested
                        </span>
                      ) : null}
                      <span
                        aria-hidden
                        className={cn(
                          "absolute right-2 top-2 grid h-5 w-5 place-items-center rounded-[5px] border-[1.5px]",
                          selected
                            ? "border-brand bg-brand text-white"
                            : "border-white bg-white/80",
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
                        {sourceLabel(m)} ·{" "}
                        {m.source === "sketchfab"
                          ? m.noDerivatives
                            ? "view only"
                            : (m.author ?? "credited")
                          : `${m.hotspots} hotspot${m.hotspots === 1 ? "" : "s"}`}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
      </ul>
      {results.data && visible.length === 0 ? (
        <p className="px-5 pb-4 text-[14px] text-ink-dim">
          Nothing matches “{term}”. Try a simpler word, or{" "}
          <Link
            href="/console/learn/library"
            className="font-semibold text-brand underline-offset-4 hover:underline"
          >
            add a model to your library
          </Link>
          .
        </p>
      ) : null}
      {results.data?.sketchfabUnavailable ? (
        <p className="px-5 pb-4 text-[13px] text-ink-faint">
          Sketchfab isn’t responding, so only your libraries are shown.
        </p>
      ) : null}
      <CardFooter>
        <p className="mr-auto text-[13px] text-ink-dim">
          {chosen.length === 0
            ? "Pick at least one. Each gets its own explore section."
            : `${chosen.length} of ${MAX_MODELS} picked · each gets its own explore section`}
        </p>
        <Button
          variant="primary"
          disabled={chosen.length === 0 || busy}
          onClick={onSubmit}
        >
          Plan the class
        </Button>
      </CardFooter>
    </TurnCard>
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
}: {
  outline: LessonOutline;
  baseline: OutlineSection[] | null;
  minutes: number;
  mode: "ai" | "template" | null;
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
        i === index
          ? { ...s, minutes: Math.max(1, Math.min(180, s.minutes + delta)) }
          : s,
      ),
    });
  const modelTitle = (reference: string | null) =>
    models.find((m) => m.reference === reference)?.title;
  const changed =
    !!baseline &&
    baseline.some((b, i) => b.minutes !== outline.sections[i]?.minutes);

  return (
    <TurnCard>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-hairline px-5 py-3.5">
        <p className="mr-auto text-[15px] font-semibold text-ink">
          {outline.title}
        </p>
        <p
          aria-live="polite"
          className={cn(
            "text-[13px] font-semibold tabular-nums",
            total === minutes
              ? "text-state-approved"
              : total > minutes
                ? "text-state-rejected"
                : "text-state-pending",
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
                <span className="block text-[11.5px] font-normal text-ink-faint">
                  min
                </span>
              </span>
              <span aria-hidden className="relative">
                <span
                  className={cn(
                    "absolute left-1/2 w-px -translate-x-1/2 bg-hairline-strong",
                    i === 0 ? "top-[26px]" : "top-0",
                    last ? "h-[26px]" : "bottom-0",
                  )}
                />
                <span
                  className={cn(
                    "absolute left-1/2 top-[21px] h-2.5 w-2.5 -translate-x-1/2 rounded-full ring-4 ring-surface",
                    tone.dot,
                  )}
                />
              </span>
              <div
                className={cn(
                  "flex flex-wrap items-center gap-x-5 gap-y-2.5 py-4",
                  !last && "border-b border-hairline",
                )}
              >
                <div className="min-w-0 flex-1 basis-[260px]">
                  <div className="flex flex-wrap gap-1.5">
                    <RoleTag role={section.role}>
                      {ROLE_LABELS[section.role]}
                    </RoleTag>
                    {section.modelReference ? (
                      <span className="inline-flex max-w-full items-center truncate rounded-[5px] bg-[#161b2e] px-1.5 py-0.5 text-[12px] font-semibold text-white">
                        3D · {modelTitle(section.modelReference) ?? "model"}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1.5 text-[15px] font-semibold leading-snug text-ink">
                    {section.title}
                  </p>
                  <p className="mt-0.5 text-[13.5px] leading-relaxed text-ink-dim">
                    {section.summary}
                  </p>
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
      {mode === "template" || ruleProblems.length ? (
        <div className="space-y-1 px-5 pb-4">
          {mode === "template" ? (
            <p className="text-[12.5px] text-ink-faint">
              Planned from LessonCloud’s standard hook, explore, teach-back and
              check shape. The lesson itself is still written for your topic.
            </p>
          ) : null}
          {ruleProblems.length ? (
            <p className="text-[13px] text-state-rejected">
              {ruleProblems.join(" ")}
            </p>
          ) : null}
        </div>
      ) : null}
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
        <Button
          variant="primary"
          disabled={problems.length > 0 || busy}
          onClick={onConfirm}
        >
          Build the lesson
        </Button>
      </CardFooter>
    </TurnCard>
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
}: {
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
    queryKey: ["wizard-task", taskId],
    queryFn: () => apiFetch<{ task: Task }>(`/learning/tasks/${taskId}`),
    refetchInterval: (q) =>
      ["completed", "failed", "cancelled", "expired"].includes(
        q.state.data?.task.status ?? "",
      )
        ? false
        : 2500,
  });
  const t = task.data?.task;
  const planId = t?.status === "completed" ? t.result?.planId : undefined;
  const reported = useRef("");
  useEffect(() => {
    if (!planId || reported.current === planId) return;
    reported.current = planId;
    onReady(planId);
  }, [planId, onReady]);
  const failed = ["failed", "cancelled", "expired"].includes(t?.status ?? "");
  const steps = (t?.progress ?? []).filter(
    (s) => !s.id.startsWith("usage-") && s.label && s.id !== "route",
  );
  const queued = !t || t.status === "queued";

  if (planId)
    return (
      <TurnCard>
        <div className="flex flex-wrap items-center gap-4 px-5 py-4">
          <OrbitMark size={44} settled className="shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-semibold text-ink">
              {revision ? "Lesson updated" : title}
            </p>
            <p className="text-[13px] text-ink-dim">
              {revision
                ? "Saved to Teaching materials. Ask for another change, or open it."
                : `Ready to teach · saved to Teaching materials · ${meta}`}
            </p>
          </div>
          <div className="flex gap-2">
            {latest ? (
              <Button
                variant="ghost"
                className="text-ink-dim"
                onClick={onStartOver}
              >
                New lesson
              </Button>
            ) : null}
            <Button
              variant="outline"
              className="text-ink"
              onClick={() => onOpenEditor(planId)}
            >
              Edit
            </Button>
            <Button variant="primary" onClick={onOpen}>
              Open lesson
            </Button>
          </div>
        </div>
      </TurnCard>
    );

  if (failed || (t?.status === "completed" && !planId))
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-card border border-[#f3c9c9] bg-[#fdf3f3] px-4 py-3 text-[14px] text-ink">
        <CircleAlert
          size={16}
          className="shrink-0 text-state-rejected"
          aria-hidden
        />
        <span className="min-w-0 flex-1">
          {t?.error || t?.result?.message || "The lesson wasn’t written."} Your
          outline is kept.
        </span>
        <Button
          variant="outline"
          size="sm"
          className="text-ink"
          onClick={onRetry}
        >
          Try again
        </Button>
      </div>
    );

  const doneSteps = steps.filter((s) => s.status === "complete").length;
  return (
    <div>
      <div className="flex items-center gap-3 text-[13.5px] text-ink-dim">
        {/* Slow orbit while the job waits in the queue for Leo; brisk once Leo is writing. The
            ring fills as Leo reports finished steps. */}
        <OrbitMark
          size={44}
          tempo={queued ? "wait" : "work"}
          progress={steps.length ? doneSteps / steps.length : undefined}
        />
        <div role="status" aria-live="polite">
          <p className="lc-shimmer text-[14px] font-medium text-ink">
            {queued
              ? "Queued for Leo, the lesson writer…"
              : revision
                ? "Updating the lesson"
                : "Writing the lesson"}
          </p>
          {steps.length ? (
            <p className="text-[12.5px] text-ink-faint">
              {doneSteps} of {steps.length} steps done
            </p>
          ) : null}
        </div>
      </div>
      {steps.length ? (
        <ol className="ml-[7px] mt-2.5 space-y-2 border-l border-hairline-strong pl-4">
          {steps.map((step) => (
            <li key={step.id} className="flex items-start gap-2 text-[13.5px]">
              <span className="mt-[3px] shrink-0" aria-hidden>
                {step.status === "complete" ? (
                  <Check
                    size={13}
                    strokeWidth={2.5}
                    className="text-state-approved"
                  />
                ) : step.status === "failed" ? (
                  <CircleAlert size={13} className="text-state-rejected" />
                ) : (
                  <OrbitMark size={15} intro={false} />
                )}
              </span>
              <span
                className={
                  step.status === "working" ? "text-ink" : "text-ink-dim"
                }
              >
                {step.label}
                {step.detail && step.status === "working" ? (
                  <span className="text-ink-faint"> · {step.detail}</span>
                ) : null}
              </span>
            </li>
          ))}
        </ol>
      ) : null}
      <p className="mt-3 text-[12.5px] text-ink-faint">
        Usually a minute or two. You can leave; it will be in Teaching
        materials.
      </p>
    </div>
  );
}

/* ——— The interactive lesson ————————————————————————————————————————————————————— */

type Section = LessonPlan["sections"][number];

function sectionModelUrl(section: Section) {
  const v = section.visual;
  if (v?.kind === "private")
    return `${API_PUBLIC_BASE}/learning/library/${v.sourceId}/file`;
  if (v?.kind === "asset") return `${API_PUBLIC_BASE}/content/${v.media.cid}`;
  return undefined;
}

/**
 * Older lessons attach one model to the whole plan; show it on their exploration sections, as the
 * lesson player does.
 */
function withSectionModels(
  plan: LessonPlan | undefined,
): LessonPlan | undefined {
  if (!plan?.privateModelId) return plan;
  const visual = {
    kind: "private" as const,
    sourceId: plan.privateModelId,
    title: (plan.attribution || plan.title).slice(0, 200),
  };
  return {
    ...plan,
    sections: plan.sections.map((s) =>
      !s.visual && s.kind === "exploration" ? { ...s, visual } : s,
    ),
  };
}

const kindLabel = (kind: string) =>
  kind.charAt(0).toUpperCase() + kind.slice(1);
const sectionLabel = (s: Section) =>
  s.role ? ROLE_LABELS[s.role] : kindLabel(s.kind);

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
    queryKey: ["lesson-plan", planId],
    queryFn: () =>
      apiFetch<{
        plan: { id: string; revision: number; definition: LessonPlan };
      }>(`/learning/lesson-plans/${planId}`),
  });
  const [format, setFormat] = useState<Format | null>(null);
  const [index, setIndex] = useState(0);
  const [saving, setSaving] = useState(false);
  const [presenting, setPresenting] = useState(false);
  const [error, setError] = useState("");
  const def = withSectionModels(plan.data?.plan.definition);
  const view: Format = format ?? def?.format ?? "presentation";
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
        message={
          (plan.error as Error | null)?.message ??
          "The lesson could not be opened."
        }
      />
    );
  const times = outlineTimes(def.sections);
  const section = def.sections[Math.min(index, def.sections.length - 1)]!;
  const models = new Set(
    def.sections
      .map((s) =>
        s.visual && s.visual.kind !== "none" ? JSON.stringify(s.visual) : "",
      )
      .filter(Boolean),
  ).size;
  const language =
    (def.language && LANGUAGE_LABEL[def.language as LessonLanguage]) ||
    "English";

  async function present() {
    setPresenting(true);
    setError("");
    try {
      const r = await apiFetch<{ release: { id: string; tenantId: string } }>(
        `/learning/lesson-plans/${planId}/study`,
        { method: "POST", body: {} },
      );
      window.location.assign(
        `/console/learn/lessons/${r.release.id}?tenant=${r.release.tenantId}&present=true&section=${section.id}`,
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
            {hasOutline ? "Back to the conversation" : "Edit lesson"}
          </button>
          <h1 className="mt-2 text-[26px] font-bold leading-tight tracking-[-0.02em] text-ink sm:text-[30px]">
            {def.title}
          </h1>
          <p className="mt-1.5 text-[15px] text-ink-dim">
            {[
              def.audience,
              `${def.durationMinutes}-minute`,
              language,
              models ? `${models} 3D model${models === 1 ? "" : "s"}` : "",
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div
            className="inline-flex rounded-card bg-veil-6 p-1"
            role="radiogroup"
            aria-label="Format"
          >
            {(["presentation", "document"] as const).map((f) => (
              <button
                key={f}
                type="button"
                role="radio"
                aria-checked={view === f}
                onClick={() => setFormat(f)}
                className={cn(
                  "h-9 rounded-control px-4 text-[14px] font-semibold transition-colors duration-150 ease-standard",
                  view === f
                    ? "bg-surface text-ink shadow-panel"
                    : "text-ink-dim hover:text-ink",
                )}
              >
                {f === "presentation" ? "Presentation" : "Document"}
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
          <Button
            variant="primary"
            size="lg"
            disabled={presenting}
            onClick={() => void present()}
          >
            {presenting ? "Opening…" : "Present in class"}
          </Button>
        </div>
      </header>
      {error ? <ErrorNote className="mt-4" message={error} /> : null}
      {saving && plan.data ? (
        <SaveDialog
          planId={planId}
          revision={plan.data.plan.revision}
          onClose={() => setSaving(false)}
          onEdit={onOpenEditor}
        />
      ) : null}

      {view === "presentation" ? (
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
                  aria-current={i === index ? "true" : undefined}
                  onClick={() => setIndex(i)}
                  className={cn(
                    "min-w-[200px] rounded-card border bg-surface px-4 py-3 text-left transition-colors duration-150 ease-standard xl:min-w-0",
                    i === index
                      ? "border-brand ring-1 ring-brand"
                      : "border-hairline hover:border-hairline-strong",
                  )}
                >
                  <span
                    className={cn("block text-[12px] font-semibold", tone.text)}
                  >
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
                {sectionLabel(section)} · {times[index]![0]}–{times[index]![1]}{" "}
                min
              </RoleTag>
              <span className="text-[13px] text-ink-dim">
                Slide {index + 1} of {def.sections.length}
              </span>
            </div>
            <h2 className="mt-3 text-[24px] font-bold leading-tight tracking-[-0.015em] text-ink sm:text-[28px]">
              {section.title}
            </h2>
            <SectionStage section={section} />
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
              <Button
                variant="ghost"
                className="ml-auto"
                onClick={onOpenEditor}
              >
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
              {s.visual && s.visual.kind !== "none" ? (
                <SectionStage section={s} />
              ) : null}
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

function SectionStage({ section }: { section: Section }) {
  const url = sectionModelUrl(section);
  if (section.annotationStudio && url)
    return (
      <div className="mt-5">
        <div className="overflow-hidden rounded-card">
          <AnnotationStudioFrame
            title={section.title}
            document={section.annotationStudio}
            modelUrl={url}
            modelFormat={
              section.visual?.kind === "asset"
                ? section.visual.media.format
                : "glb"
            }
            mode="play"
          />
        </div>
        <p className="mt-2 text-[13px] text-ink-dim">
          Tap a numbered point to open its note. Drag or use the buttons to turn
          the model.
        </p>
      </div>
    );
  if (section.visual && section.visual.kind !== "none")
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
  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");
  const studio = section.annotationStudio;
  const asks = [...(studio?.annotations ?? [])]
    .sort((a, b) => a.order_index - b.order_index)
    .map((a) => {
      const all = studio!.translations.filter((t) => t.annotation_id === a.id);
      const t =
        all.find((x) => x.language_code === studio!.scene.default_language) ??
        all[0];
      return t?.ask ? { title: t.title || a.label, ask: t.ask } : null;
    })
    .filter((x): x is { title: string; ask: string } => !!x);
  return (
    <aside
      aria-label="Teacher notes"
      className="rounded-surface border border-hairline bg-surface p-5 xl:sticky xl:top-6"
    >
      <p className="text-[12px] font-bold tracking-[0.08em] text-ink-dim">
        TEACHER NOTES
      </p>
      <div className="mt-3 flex items-end justify-between gap-3">
        <div>
          <p
            className={cn(
              "text-[40px] font-bold leading-none tabular-nums tracking-[-0.02em]",
              left === 0 ? "text-state-rejected" : "text-ink",
            )}
            aria-live="off"
          >
            {mm}:{ss}
          </p>
          <p className="mt-2 text-[13px] text-ink-dim">
            {left === 0
              ? "Time’s up for this section"
              : "Time for this section"}
          </p>
        </div>
        <div className="flex gap-1.5">
          <Button
            variant="outline"
            size="icon"
            className="text-ink"
            aria-label={running ? "Pause timer" : "Start timer"}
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
        {section.notes ||
          "No notes for this section yet. Add them in the lesson editor."}
      </p>
      {asks.length > 0 ? (
        <div className="mt-5 border-t border-hairline pt-4">
          <p className="text-[12px] font-bold tracking-[0.08em] text-ink-dim">
            ASK THE CLASS
          </p>
          <ol className="mt-2 space-y-3">
            {asks.map((a, i) => (
              <li key={i} className="flex gap-2.5 text-[14px] leading-relaxed">
                <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#ea580c] text-[11px] font-bold text-white">
                  {i + 1}
                </span>
                <span>
                  <span className="font-semibold text-ink">{a.title}.</span>{" "}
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
  const [visibility, setVisibility] = useState<"private" | "institution">(
    "institution",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ id: string; tenantId: string } | null>(
    null,
  );
  const checks = [
    ["facts", "I’ve read the facts and explanations"],
    ["answers", "I’ve checked every quiz answer"],
    ["mappings", "I’ve opened the 3D models and their hotspots"],
    ["rights", "I’m allowed to share these materials"],
  ] as const;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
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
        <h2
          id="wizard-save-title"
          className="text-[20px] font-bold tracking-[-0.015em] text-ink"
        >
          Save to Asset Library
        </h2>
        {done ? (
          <>
            <p className="mt-3 text-[15px] leading-relaxed text-ink-dim">
              Saved.{" "}
              {visibility === "institution"
                ? "Teachers in your institution can now find and teach it."
                : "It’s in your library and only you can see it."}
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <Button variant="outline" className="text-ink" onClick={onClose}>
                Close
              </Button>
              <Link
                className={buttonVariants({ variant: "primary" })}
                href={`/console/learn/lessons/${done.id}?tenant=${done.tenantId}`}
              >
                Open saved lesson
              </Link>
            </div>
          </>
        ) : (
          <>
            <p className="mt-2 text-[14px] leading-relaxed text-ink-dim">
              This saves a fixed copy. Edits you make later stay in your draft
              until you save again.
            </p>
            <FieldLabel>
              <span className="mt-5 block">Who can use it</span>
            </FieldLabel>
            <div
              className="flex gap-2"
              role="radiogroup"
              aria-label="Who can use it"
            >
              <Choice
                selected={visibility === "institution"}
                onClick={() => setVisibility("institution")}
              >
                My institution
              </Choice>
              <Choice
                selected={visibility === "private"}
                onClick={() => setVisibility("private")}
              >
                Only me
              </Choice>
            </div>
            <fieldset className="mt-5">
              <legend className="mb-1 text-[14px] font-semibold text-ink">
                Before you save
              </legend>
              {checks.map(([key, label]) => (
                <label
                  key={key}
                  className="flex min-h-10 cursor-pointer items-center gap-3 text-[14px] text-ink"
                >
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[var(--fc-heat)]"
                    checked={!!review[key]}
                    onChange={(e) =>
                      setReview({ ...review, [key]: e.target.checked })
                    }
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
              <Button
                variant="outline"
                className="ml-auto text-ink"
                onClick={onClose}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                disabled={busy || !checks.every(([k]) => review[k])}
                onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    const r = await apiFetch<{
                      release: { id: string; tenantId: string };
                    }>(`/learning/lesson-plans/${planId}/publish`, {
                      method: "POST",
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
                {busy ? "Saving…" : "Save"}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
