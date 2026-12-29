'use client';
/** Real requests on the harness map: which way each one went, and a timeline of where its time went. */
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../lib/api';
import { AI_LOOP, HARNESS_EDGES, HARNESS_NODES } from '../lib/harness-map';
import {
  harnessRequests,
  seconds,
  type AiCall,
  type Build,
  type HarnessRequest,
  type Row,
} from '../lib/harness-requests';
import { useTrace } from '../lib/harness-trace';
import { HarnessBoard, lightFromTask, NodeDetail, type Light, type NodeState } from './harness-map';
import s from './harness-requests.module.css';
import { PanelsSkeleton } from './skeletons';

const byId = new Map(HARNESS_NODES.map((n) => [n.id, n]));
const OUTCOME = { working: 'Running', done: 'Done', rules: 'No AI needed', failed: 'Failed' } as const;
const clock = (at: number) => new Date(at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });

function lightOf(request: HarnessRequest): Light {
  const nodes = new Map<string, NodeState>();
  if (request.kind === 'message' || request.rows.some((r) => r.node === 'router')) nodes.set('prompt', 'done');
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
  const plural = (n: number) => `${n} AI call${n === 1 ? '' : 's'}`;
  return {
    nodes, edges, flow, loop, current,
    loopNote: running.length
      ? `${plural(running.length)} running now, ${ai.length} so far`
      : ai.length ? `${plural(ai.length)} in this request` : 'This request made no AI call.',
  };
}

function Timeline({ request, picked, onPick }: { request: HarnessRequest; picked: string | null; onPick: (node: string) => void }) {
  const total = Math.max(1, request.to - request.at, ...request.rows.map((r) => r.to - request.at));
  const x = (at: number) => `${Math.max(0, Math.min(100, ((at - request.at) / total) * 100))}%`;
  const bar = (from: number, to: number) => ({ left: x(from), width: `max(3px, calc(${x(to)} - ${x(from)}))` });
  if (!request.rows.length)
    return <p className={s.empty}>{request.kind === 'message' ? 'This needed no request to the server.' : 'No AI calls were recorded for this build.'}</p>;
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

export function HarnessRequests() {
  const trace = useTrace();
  const [chosen, setChosen] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const busy = trace.events.some((e) => e.status === 'working');
  const data = useQuery({
    queryKey: ['harness-requests'],
    queryFn: () => apiFetch<{ now: string; calls: AiCall[]; builds: Build[] }>('/learning/harness/requests'),
    refetchInterval: (q) =>
      busy || q.state.data?.calls.some((c) => ['queued', 'active'].includes(c.status)) || q.state.data?.builds.some((b) => ['queued', 'active'].includes(b.status))
        ? 1500
        : 5000,
  });
  const requests = useMemo(
    () => harnessRequests(trace, data.data?.calls ?? [], data.data?.builds ?? [], now),
    [trace, data.data, now],
  );
  const running = requests.some((r) => r.outcome === 'working');
  useEffect(() => {
    if (!running && !busy) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [running, busy]);
  // The newest request is followed until one is chosen.
  const request = requests.find((r) => r.id === chosen) ?? requests[0];
  const node = picked ? byId.get(picked) : undefined;

  if (!request && data.isLoading) return <PanelsSkeleton label="Loading your requests…" />;
  if (!request)
    return (
      <p className={s.empty} role="status">
        {data.isError
            ? `Your requests couldn’t be loaded. ${(data.error as Error).message}`
            : 'No requests in the last day. Ask Leo something in another tab, and it appears here.'}
      </p>
    );
  return (
    <div className={s.layout}>
      <nav className={s.list} aria-label="Requests from the last day">
        <div className={s.listHead}>
          <h2>Last 24 hours</h2>
          <button type="button" aria-pressed={!chosen} onClick={() => { setChosen(''); setPicked(null); }}>
            Follow newest
          </button>
        </div>
        <ul>
          {requests.map((r) => (
            <li key={r.id}>
              <button type="button" aria-current={r.id === request.id || undefined} onClick={() => { setChosen(r.id); setPicked(null); }}>
                <i data-outcome={r.outcome} aria-hidden />
                <span>
                  <strong>{r.kind === 'build' ? `Build: ${r.title}` : r.kind === 'message' ? `“${r.title}”` : r.title}</strong>
                  <small>
                    {clock(r.at)} · {OUTCOME[r.outcome]}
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
          <h2>{request.kind === 'message' ? `“${request.title}”` : request.title}</h2>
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
