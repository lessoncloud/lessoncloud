'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowUp, Check, ChevronDown, Loader2, RotateCw, Sparkles, Undo2, X } from 'lucide-react';
import type * as T from 'three';
import type { SceneBuildEvent, SceneOp } from '@lessoncloud/types/scene';
import { apiStream, ApiRequestError } from '../../lib/api';
import { useNotify } from '../../lib/browser-notify';
import { NotifyOffer } from '../browser-notifications';
import type { Project } from '../../lib/experience-scene';
import { sceneOutline } from '../../lib/sim/outline';
import { BUILD_START, BuildSteps, nextBuildState } from './build-steps';
import css from './scene-ai-bar.module.css';

export type AiAnswer = {
  summary: string;
  ops: SceneOp[];
  provenance: { service: 'scene.author'; contractVersion: string; promptSetVersion: string; formatVersion: number; at: string };
  warnings: string[];
};

/** The empty-scene panel: heading, ideas to send as they are, and ways to start without AI. */
export type Hero = {
  title: string;
  text: string;
  examples: string[];
  starters: { label: string; onClick: () => void; icon?: ReactNode; primary?: boolean }[];
};

/**
 * "Ask AI to build or change this scene". Sends the request with the scene and an outline of its
 * objects and model pieces; the answer is a list of changes the editor applies as one undo step.
 */
export function SceneAiBar({
  doc,
  scene,
  assets,
  apply,
  undo,
  autoFocus,
  request: first,
  hero,
  onAccept,
}: {
  /** On an empty scene the bar opens up into one centred panel with ideas and starters. */
  hero?: Hero;
  /** Put the cursor in the box when the editor opens. */
  autoFocus?: boolean;
  /** Sent once, by itself, when the bar opens. */
  request?: string;
  doc: Project;
  scene: React.RefObject<T.Group | null>;
  assets: React.RefObject<Record<string, T.Group>>;
  /** Applies the changes; returns what changed and what could not be applied. */
  apply: (answer: AiAnswer) => Promise<{ changes: string[]; errors: string[] }>;
  undo: () => void;
  /** Keeps the AI's changes and closes the start panel, so the scene shows. */
  onAccept?: () => void;
}) {
  const notifyHere = useNotify();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [build, setBuild] = useState(BUILD_START);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ summary: string; changes: string[]; notes: string[] } | null>(null);
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  /** The last request, so a failed one can be sent again even when it came from an example. */
  const asked = useRef('');
  useEffect(() => {
    if (autoFocus) input.current?.focus();
  }, [autoFocus]);
  useEffect(() => {
    if (!busy) return;
    setSeconds(0);
    const id = setInterval(() => setSeconds((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [busy]);

  async function send(request = text) {
    const ask = request.trim();
    if (!ask || busy) return;
    asked.current = ask;
    setBusy(true);
    setBuild(BUILD_START);
    setError('');
    setResult(null);
    try {
      const { parts, pieceNames } = sceneOutline(doc, scene.current, assets.current ?? {});
      const { sceneId: _drop, ...project } = doc;
      const answer = await apiStream<AiAnswer, SceneBuildEvent>(
        '/learning/scenes/author',
        {
          request: ask.slice(0, 2000),
          project: {
            ...project,
            parts: project.parts.map(({ credit: _c, asset: _a, ...p }) => p),
          },
          outline: parts,
          pieces: pieceNames,
        },
        (event) => setBuild((state) => nextBuildState(state, event)),
      );
      setBuild((state) => ({ ...state, at: 'open', problems: undefined }));
      const { changes, errors } = await apply(answer);
      if (!changes.length) setError('The AI did not change anything. Try saying it another way.');
      else {
        setResult({ summary: answer.summary, changes, notes: [...errors, ...answer.warnings] });
        setText('');
        notifyHere(hero ? 'Your simulation is ready' : 'Your simulation is updated', answer.summary.slice(0, 180));
      }
    } catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : 'The simulation could not be changed.');
      notifyHere('Leo couldn’t finish the simulation', 'Your scene is unchanged. Open it to try again.');
    } finally {
      setBusy(false);
    }
  }

  const started = useRef(false);
  const sendNow = useRef(send);
  sendNow.current = send;
  useEffect(() => {
    if (!first || started.current) return;
    started.current = true;
    // Kept in the box while it works, and to try again if it fails.
    setText(first);
    void sendNow.current(first);
  }, [first]);

  return (
    <div className={hero ? css.hero : css.bar} data-busy={busy || undefined} data-hero={hero ? '' : undefined}>
      {hero && (
        <div className={css.heroHead}>
          <span className={css.badge} aria-hidden>
            <Sparkles size={20} />
          </span>
          <h2>{busy ? 'Building your simulation' : hero.title}</h2>
          <p>{busy ? 'This usually takes one to three minutes. The scene opens here when it is ready.' : hero.text}</p>
        </div>
      )}
      <form
        className={css.form}
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        {!hero && <Sparkles size={16} className={css.icon} aria-hidden />}
        <textarea
          ref={input}
          rows={hero ? 3 : 1}
          value={text}
          disabled={busy}
          aria-label="Ask AI to build or change this simulation"
          placeholder={
            hero
              ? 'e.g. Show how a hydraulic press multiplies force, with water flow and a force slider'
              : 'Ask AI to change this simulation…'
          }
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <button type="submit" disabled={busy || !text.trim()} aria-label="Send to AI" title="Send to AI (Enter)">
          {busy ? <Loader2 size={16} className={css.spin} /> : <ArrowUp size={16} />}
        </button>
      </form>
      {error && (
        <div className={css.error} role="alert">
          <p>
            {error} <span>Your scene is unchanged.</span>
          </p>
          <button type="button" className={css.retry} disabled={busy} onClick={() => void send(asked.current)}>
            <RotateCw size={14} aria-hidden /> Try again
          </button>
          <button type="button" aria-label="Dismiss" onClick={() => setError('')}>
            <X size={14} />
          </button>
        </div>
      )}
      {busy && <BuildSteps state={build} seconds={seconds} compact={!hero} />}
      {busy && hero && <NotifyOffer />}
      {hero && !busy && (
        <>
          <div className={css.examples} aria-label="Ideas">
            {hero.examples.map((example) => (
              <button key={example} type="button" onClick={() => void send(example)}>
                {example}
              </button>
            ))}
          </div>
          <div className={css.divider}>
            <span>or start from</span>
          </div>
          <div className={css.starters}>
            {hero.starters.map((s) => (
              <button key={s.label} type="button" data-primary={s.primary || undefined} onClick={s.onClick}>
                {s.icon}
                {s.label}
              </button>
            ))}
          </div>
        </>
      )}
      {result && (
        <div className={css.result} role="status">
          <div className={css.resultRow}>
            <span>
              <b>AI changed {result.changes.length} {result.changes.length === 1 ? 'thing' : 'things'}.</b> {result.summary}
            </span>
            <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}>
              Details <ChevronDown size={14} />
            </button>
            <button
              type="button"
              onClick={() => {
                undo();
                setResult(null);
              }}
            >
              <Undo2 size={14} /> Undo
            </button>
            <button
              type="button"
              className={css.accept}
              onClick={() => {
                setResult(null);
                setOpen(false);
                onAccept?.();
              }}
            >
              <Check size={14} /> {hero ? 'Accept and open' : 'Accept'}
            </button>
          </div>
          {open && (
            <ul>
              {result.changes.map((c, i) => (
                <li key={i}>{c}</li>
              ))}
              {result.notes.map((n, i) => (
                <li key={'n' + i} className={css.note}>
                  {n}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
