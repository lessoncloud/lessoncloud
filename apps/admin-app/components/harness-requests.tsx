'use client';
/** Real requests on the harness map: which way each one went, and a timeline of where its time went. */
import { RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, useTransition } from 'react';
import { aiPrompt } from '@lessoncloud/db/ai-prompts';
import { AI_LOOP, BOOK_LOOP, HARNESS_EDGES, HARNESS_NODES } from '../lib/harness-map';
import {
  harnessRequests,
  seconds,
  type AiCall,
  type Build,
  type HarnessRequest,
  type Row,
} from '../lib/harness-requests';
import { HarnessBoard, lightFromTask, NodeDetail, type Light, type NodeState } from './harness-map';
import s from './harness-requests.module.css';

const byId = new Map(HARNESS_NODES.map((n) => [n.id, n]));
const OUTCOME = { working: 'Running', done: 'Done', failed: 'Failed' } as const;
const clock = (at: number) => new Date(at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });

function lightOf(request: HarnessRequest): Light {
  const nodes = new Map<string, NodeState>();
  if (request.rows.some((r) => r.node === 'router')) nodes.set('prompt', 'done');
  for (const row of request.rows)
    nodes.set(row.node, row.outcome === 'working' ? 'now' : row.outcome === 'failed' && nodes.get(row.node) !== 'done' ? 'failed' : 'done');
  // An outline is only written once models are chosen.
  if (nodes.has('outline')) nodes.set('models', 'done');
  let current = request.rows.find((r) => r.outcome === 'working')?.node ?? request.rows.at(-1)?.node ?? 'prompt';
  if (request.build) {
    const build = lightFromTask(request.build);
    build.nodes.forEach((state, id) => nodes.set(id, state));
    current = build.current;
    // A build starts from an approved plan.
    nodes.set('approve', 'done');
  } else if (nodes.has('router') && request.rows.length === 1 && request.outcome !== 'working') nodes.set('chat', 'done');
  const edges = new Set<string>();
  let flow = '';
  for (const [a, b] of HARNESS_EDGES) {
    if (!nodes.has(a) || !nodes.has(b)) continue;
    edges.add(`${a}-${b}`);
    if (nodes.get(b) === 'now') flow = `${a}-${b}`;
  }
  const ai = request.rows.filter((r) => r.ai);
  const loop = new Map<string, NodeState>();
  const running = ai.filter((r) => r.outcome === 'working');
  if (running.length) {
    const started = running.some((r) => r.ai!.started);
    for (const id of started ? ['call', 'jobs', 'worker', 'model'] : ['call', 'jobs']) loop.set(id, 'now');
  } else if (ai.length) {
    const lost = ai.every((r) => r.outcome === 'failed');
    for (const id of lost ? ['call'] : AI_LOOP) loop.set(id, 'done');
    if (lost) loop.set('jobs', 'failed');
  }
  // The textbook search is part of the AI calls that asked for one.
  const searches = ai.flatMap((r) => (r.library ? [{ ...r.library, row: r }] : []));
  const searching = searches.filter((x) => x.row.outcome === 'working');
  const found = searches.filter((x) => x.used !== 'refused' && x.used?.length);
  const refused = searches.some((x) => x.used === 'refused');
  if (searches.length) loop.set('lookup', 'done');
  if (searching.some((x) => x.row.ai!.started)) for (const id of BOOK_LOOP) loop.set(id, 'now');
  else if (refused && !found.length) loop.set('question', 'failed');
  else if (searches.some((x) => x.row.outcome === 'done' && x.used)) {
    loop.set('question', 'done');
    loop.set('library', 'done');
    if (found.length) loop.set('passages', 'done');
  }
  const places = [...new Set(searches.map((x) => x.where))].join('; ');
  const plural = (n: number) => `${n} AI call${n === 1 ? '' : 's'}`;
  return {
    nodes, edges, flow, loop, current,
    loopNote: running.length
      ? `${plural(running.length)} running now, ${ai.length} so far`
      : ai.length ? `${plural(ai.length)} in this request` : 'This request made no AI call.',
    bookNote: !searches.length
      ? request.outcome === 'working' ? '' : 'This request did not look in the textbooks.'
      : searching.length
        ? `Looking in ${places}`
        : refused && !found.length
          ? 'The AI service refused the search. Its key needs the permission Embeddings.'
          : `${places}: ${found.length ? `${found.length} of ${searches.length} AI calls got passages` : searches.some((x) => x.used) ? 'nothing fitted' : 'asked for, but the worker did not report a search. Is worker.php up to date?'}`,
  };
}

/** "Outline: role and rules v1.4.0 and 1 more". Versions saved in the portal are what to look for. */
function promptsNote(ids: readonly string[]) {
  const named = ids.map((id) => {
    const [key = '', version = ''] = id.split('@');
    return { text: `${aiPrompt(key)?.name ?? key} v${version}`, edited: version.includes('-edit.') };
  });
  const shown = named.find((x) => x.edited) ?? named.at(-1)!;
  return `Prompt: ${shown.text}${named.length > 1 ? ` and ${named.length - 1} more` : ''}`;
}

function Timeline({ request, picked, onPick }: { request: HarnessRequest; picked: string | null; onPick: (node: string) => void }) {
  const total = Math.max(1, request.to - request.at, ...request.rows.map((r) => r.to - request.at));
  const x = (at: number) => `${Math.max(0, Math.min(100, ((at - request.at) / total) * 100))}%`;
  const bar = (from: number, to: number) => ({ left: x(from), width: `max(3px, calc(${x(to)} - ${x(from)}))` });
  if (!request.rows.length)
    return <p className={s.empty}>No AI calls were recorded for this build.</p>;
  return (
    <div className={s.timeline}>
      <div className={s.legend} aria-hidden>
        <span data-part="app">Our server and database</span>
        <span data-part="wait">Waiting for a worker</span>
        <span data-part="ai">AI working</span>
      </div>
      <ol>
        {request.rows.map((row: Row) => (
          <li key={row.id} data-off={(picked && picked !== row.node) || undefined}>
            <button type="button" onClick={() => onPick(row.node)}>
              <strong>{row.label}</strong>
              <small>{byId.get(row.node)?.label ?? row.node}</small>
            </button>
            <div className={s.track} aria-hidden>
              <i data-part="app" style={bar(row.from, row.to)} />
              {row.ai && <i data-part="wait" style={bar(row.ai.queued, row.ai.started ?? row.ai.ended)} />}
              {row.ai?.started && <i data-part={row.outcome === 'failed' ? 'failed' : 'ai'} data-live={row.outcome === 'working' || undefined} style={bar(row.ai.started, row.ai.ended)} />}
            </div>
            <span>
              <b>{seconds(row.to - row.from)}</b>
              {row.note && <small>{row.note}</small>}
              {row.prompts.length > 0 && <small title={row.prompts.join('\n')}>{promptsNote(row.prompts)}</small>}
            </span>
          </li>
        ))}
      </ol>
      <div className={s.scale} aria-hidden>
        <span>0 s</span>
        <span>{seconds(total / 2)}</span>
        <span>{seconds(total)}</span>
      </div>
    </div>
  );
}

export function HarnessRequests({ calls, builds, loadedAt }: { calls: AiCall[]; builds: Build[]; loadedAt: number }) {
  const router = useRouter();
  const [loading, startLoading] = useTransition();
  const [chosen, setChosen] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [now, setNow] = useState(loadedAt);
  // The server doesn't know the reader's time zone, so times appear once the page runs in the browser.
  const [here, setHere] = useState(false);
  useEffect(() => setHere(true), []);
  const requests = useMemo(() => harnessRequests(calls, builds, Math.max(now, loadedAt)), [calls, builds, now, loadedAt]);
  const running = requests.some((r) => r.outcome === 'working');
  // Followed only while something runs, so an open page doesn't query the database all day.
  useEffect(() => {
    if (!running) return;
    const clockTimer = setInterval(() => setNow(Date.now()), 500);
    const refresh = setInterval(() => {
      if (document.visibilityState === 'visible') startLoading(() => router.refresh());
    }, 4000);
    return () => {
      clearInterval(clockTimer);
      clearInterval(refresh);
    };
  }, [running, router]);
  // The newest request is followed until one is chosen.
  const request = requests.find((r) => r.id === chosen) ?? requests[0];
  const node = picked ? byId.get(picked) : undefined;
  const reload = (
    <button type="button" onClick={() => startLoading(() => router.refresh())} disabled={loading} aria-label="Refresh" title="Refresh">
      <RefreshCw size={15} aria-hidden />
    </button>
  );

  if (!request)
    return (
      <p className={s.empty} role="status">
        No AI requests in the last 24 hours. They appear here when someone asks Leo for something. <span className={s.reload}>{reload}</span>
      </p>
    );
  return (
    <div className={s.layout}>
      <nav className={s.list} aria-label="Requests from the last day">
        <div className={s.listHead}>
          <h2>Last 24 hours</h2>
          <div className={s.reload}>
            <button type="button" aria-pressed={!chosen} onClick={() => { setChosen(''); setPicked(null); }}>
              Newest
            </button>
            {reload}
          </div>
        </div>
        <ul>
          {requests.map((r) => (
            <li key={r.id}>
              <button type="button" aria-current={r.id === request.id || undefined} onClick={() => { setChosen(r.id); setPicked(null); }}>
                <i data-outcome={r.outcome} aria-hidden />
                <span>
                  <strong>{r.kind === 'build' ? `Build: ${r.title}` : r.title}</strong>
                  <small>
                    {here ? `${clock(r.at)} · ` : ''}{OUTCOME[r.outcome]}
                    {r.to - r.at > 50 ? ` · ${seconds(r.to - r.at)}` : ''}
                  </small>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <div className={s.main}>
        <section className={s.summary} data-outcome={request.outcome} aria-label="Selected request">
          <h2>{request.title}</h2>
          <p aria-live="polite">
            <b>
              {OUTCOME[request.outcome]}
              {request.to - request.at > 50 ? ` ${request.outcome === 'working' ? 'for' : 'in'} ${seconds(request.to - request.at)}` : ''}.
            </b>{' '}
            {request.finding}
          </p>
        </section>
        <HarnessBoard light={lightOf(request)} picked={picked} onPick={setPicked} />
        {node && <NodeDetail node={node} />}
        <h2 className={s.sub}>Timeline</h2>
        <Timeline request={request} picked={picked} onPick={(id) => setPicked(id === picked ? null : id)} />
      </div>
    </div>
  );
}
