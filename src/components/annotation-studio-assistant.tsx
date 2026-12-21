'use client';

/**
 * Sidebar AI agent for the annotation studio.
 *
 * The author asks in plain language; the assistant answers and proposes edits. Proposals are shown
 * as a checklist the author can trim, then applied in one step through the editor's own history,
 * so a single Undo takes the whole batch back. Nothing is applied without a click.
 */
import {
  ArrowUp,
  Check,
  Languages,
  ListOrdered,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  ClipboardCheck,
  FileText,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import type {
  StudioAssistantAction,
  StudioAssistantRequest,
  StudioAssistantResult,
} from '@/lib/types';

import { ApiRequestError, apiFetch } from '../lib/api';

type Turn =
  | { readonly id: string; readonly role: 'user'; readonly text: string }
  | {
      readonly id: string;
      readonly role: 'assistant';
      readonly text: string;
      readonly actions: readonly StudioAssistantAction[];
      readonly status: 'proposed' | 'applied' | 'dismissed';
      readonly note?: string;
      readonly error?: boolean;
    };

export interface StudioAssistantApplyResult {
  readonly applied: number;
  readonly skipped: readonly string[];
}

const STARTERS = [
  { label: 'Label the main parts', prompt: 'Label the main parts of this model for learners.' },
  {
    label: 'Improve my label text',
    prompt:
      'Rewrite my label descriptions so they are clearer and more engaging, without changing the facts.',
  },
  { label: 'Simplify for younger learners', prompt: 'Simplify every label for 10–12 year olds.' },
  { label: 'Order as a guided tour', prompt: 'Reorder the labels into a logical guided tour.' },
  { label: 'Build a quiz', prompt: 'Build an identify-the-part quiz from my labels.' },
  { label: 'Translate labels', prompt: 'Translate all labels to Hindi.' },
];

function actionIcon(type: StudioAssistantAction['type']) {
  switch (type) {
    case 'add_label':
      return Plus;
    case 'edit_label':
      return Pencil;
    case 'remove_label':
      return Trash2;
    case 'reorder_labels':
      return ListOrdered;
    case 'translate':
      return Languages;
    case 'build_quiz':
      return ClipboardCheck;
    case 'set_details':
      return FileText;
  }
}

export function StudioAssistantPanel({
  buildContext,
  onApply,
  labelName,
  partName,
  disabled,
}: {
  buildContext: () => StudioAssistantRequest['studio'];
  onApply: (actions: readonly StudioAssistantAction[]) => StudioAssistantApplyResult;
  labelName: (id: string) => string;
  partName: (path: string) => string;
  disabled?: boolean;
}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [excluded, setExcluded] = useState<Record<string, Set<number>>>({});
  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' });
  }, [turns, busy]);
  useEffect(() => () => abort.current?.abort(), []);

  const history = useMemo(
    () =>
      turns.slice(-10).map((turn) => ({
        role: turn.role,
        content:
          turn.role === 'assistant' && turn.actions.length
            ? `${turn.text}\n[Proposed ${turn.actions.length} edit(s); ${turn.status}]`
            : turn.text,
      })),
    [turns],
  );

  function describe(action: StudioAssistantAction): { title: string; detail?: string } {
    switch (action.type) {
      case 'add_label':
        return {
          title: `Add “${action.title}” on ${partName(action.part)}`,
          detail: action.ask ? `${action.body}\nAsk the class: ${action.ask}` : action.body,
        };
      case 'edit_label':
        return {
          title: `Edit “${labelName(action.id)}”${action.title && action.title !== labelName(action.id) ? ` → “${action.title}”` : ''}`,
          ...(action.body || action.ask
            ? {
                detail: [action.body, action.ask && `Ask the class: ${action.ask}`]
                  .filter(Boolean)
                  .join('\n'),
              }
            : {}),
        };
      case 'remove_label':
        return { title: `Remove “${labelName(action.id)}”` };
      case 'reorder_labels':
        return {
          title: 'Reorder the tour',
          detail: action.ids.map((id, index) => `${index + 1}. ${labelName(id)}`).join('  '),
        };
      case 'translate':
        return {
          title: `Translate ${action.items.length} label${action.items.length === 1 ? '' : 's'} to ${languageName(action.language)}`,
          detail: action.items
            .slice(0, 3)
            .map((item) => item.title)
            .join(' · '),
        };
      case 'build_quiz':
        return {
          title: `Quiz on ${action.ids.length} parts`,
          detail: action.ids.map(labelName).join(' · '),
        };
      case 'set_details':
        return {
          title: action.title ? `Rename lesson to “${action.title}”` : 'Update the description',
          ...(action.description ? { detail: action.description } : {}),
        };
    }
  }

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy) return;
    const userTurn: Turn = { id: crypto.randomUUID(), role: 'user', text: message };
    setTurns((current) => [...current, userTurn]);
    setDraft('');
    setBusy(true);
    abort.current = new AbortController();
    try {
      const result = await apiFetch<StudioAssistantResult>('/learning/studio/assistant', {
        method: 'POST',
        signal: abort.current.signal,
        body: { message, history, studio: buildContext() },
      });
      setTurns((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          text: result.reply,
          actions: result.actions,
          status: 'proposed',
          error: result.mode === 'unavailable',
        },
      ]);
    } catch (error) {
      if ((error as Error).name === 'AbortError') return;
      const text =
        error instanceof ApiRequestError && error.status === 403
          ? 'The assistant needs an author membership in this workspace.'
          : error instanceof ApiRequestError && error.status === 429
            ? 'That was a lot of requests in a short time. Give it a few seconds and try again.'
            : 'The assistant could not be reached. Check your connection and try again.';
      setTurns((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          text,
          actions: [],
          status: 'dismissed',
          error: true,
        },
      ]);
    } finally {
      setBusy(false);
      abort.current = null;
      input.current?.focus();
    }
  }

  function apply(turnId: string) {
    const turn = turns.find((item) => item.id === turnId);
    if (!turn || turn.role !== 'assistant') return;
    const skip = excluded[turnId] ?? new Set<number>();
    const chosen = turn.actions.filter((_, index) => !skip.has(index));
    if (!chosen.length) return;
    const result = onApply(chosen);
    const note =
      `Applied ${result.applied} change${result.applied === 1 ? '' : 's'}.` +
      (result.skipped.length ? ` Skipped: ${result.skipped.join('; ')}.` : '') +
      ' Use Undo to take it back.';
    setTurns((current) =>
      current.map((item) =>
        item.id === turnId && item.role === 'assistant'
          ? { ...item, status: 'applied', note }
          : item,
      ),
    );
  }

  function dismiss(turnId: string) {
    setTurns((current) =>
      current.map((item) =>
        item.id === turnId && item.role === 'assistant' ? { ...item, status: 'dismissed' } : item,
      ),
    );
  }

  function toggle(turnId: string, index: number) {
    setExcluded((current) => {
      const next = new Set(current[turnId] ?? []);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return { ...current, [turnId]: next };
    });
  }

  return (
    <div className="studio-drawer-inner studio-assistant">
      <header className="studio-drawer-head">
        <span>
          <Sparkles size={13} /> ASSISTANT
        </span>
        {turns.length > 0 && (
          <button
            type="button"
            className="studio-assistant-reset"
            title="Start a new conversation"
            onClick={() => {
              abort.current?.abort();
              setTurns([]);
              setExcluded({});
            }}
          >
            <RotateCcw size={12} />
          </button>
        )}
      </header>
      <div className="studio-assistant-thread" ref={scroller} aria-live="polite">
        {turns.length === 0 ? (
          <div className="studio-assistant-empty">
            <p className="studio-assistant-intro">
              Tell me what learners should get from this model. I’ll propose labels, wording,
              translations or a quiz, and you choose what goes in.
            </p>
            <div className="studio-assistant-starters">
              {STARTERS.map((starter) => (
                <button
                  key={starter.label}
                  type="button"
                  disabled={disabled || busy}
                  onClick={() => void send(starter.prompt)}
                >
                  {starter.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          turns.map((turn) =>
            turn.role === 'user' ? (
              <div key={turn.id} className="studio-assistant-msg is-user">
                {turn.text}
              </div>
            ) : (
              <div
                key={turn.id}
                className={`studio-assistant-msg is-assistant${turn.error ? ' is-error' : ''}`}
              >
                <p>{turn.text}</p>
                {turn.actions.length > 0 && (
                  <div className={`studio-assistant-proposal is-${turn.status}`}>
                    <ul>
                      {turn.actions.map((action, index) => {
                        const Icon = actionIcon(action.type);
                        const { title, detail } = describe(action);
                        const off = excluded[turn.id]?.has(index) ?? false;
                        return (
                          <li key={index} className={off ? 'is-off' : ''}>
                            <label>
                              <input
                                type="checkbox"
                                checked={!off}
                                disabled={turn.status !== 'proposed'}
                                onChange={() => toggle(turn.id, index)}
                              />
                              <Icon size={13} aria-hidden="true" />
                              <span>
                                <strong>{title}</strong>
                                {detail && <small>{detail}</small>}
                              </span>
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                    {turn.status === 'proposed' ? (
                      <div className="studio-assistant-proposal-actions">
                        <button
                          type="button"
                          className="is-primary"
                          disabled={disabled}
                          onClick={() => apply(turn.id)}
                        >
                          <Check size={13} />
                          Apply {turn.actions.length - (excluded[turn.id]?.size ?? 0)}
                        </button>
                        <button type="button" onClick={() => dismiss(turn.id)}>
                          Dismiss
                        </button>
                      </div>
                    ) : (
                      <p className="studio-assistant-note">
                        {turn.status === 'applied' ? turn.note : 'Dismissed.'}
                      </p>
                    )}
                  </div>
                )}
              </div>
            ),
          )
        )}
        {busy && (
          <div className="studio-assistant-msg is-assistant is-thinking">
            <Loader2 size={13} className="studio-assistant-spin" /> Looking at your model…
          </div>
        )}
      </div>
      <form
        className="studio-assistant-composer"
        onSubmit={(event) => {
          event.preventDefault();
          void send(draft);
        }}
      >
        <textarea
          ref={input}
          rows={2}
          value={draft}
          maxLength={2000}
          disabled={disabled}
          placeholder="Ask for labels, rewrites, a quiz…"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void send(draft);
            }
          }}
        />
        <button type="submit" disabled={disabled || busy || !draft.trim()} aria-label="Send">
          <ArrowUp size={15} />
        </button>
      </form>
    </div>
  );
}

function languageName(code: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) ?? code;
  } catch {
    return code;
  }
}
