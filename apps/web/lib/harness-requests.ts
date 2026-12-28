/**
 * Turns raw records (what the workspace traced, the AI calls and the lesson builds) into requests:
 * one message or build each, with the boxes it passed through and how long every part took.
 */
import type { TraceState } from './harness-trace';

export interface AiCall {
  readonly id: string;
  readonly feature: string;
  readonly status: string;
  readonly error: string | null;
  readonly createdAt: string;
  readonly startedAt: string | null;
  readonly finishedAt: string | null;
  readonly step: string | null;
  readonly label: string | null;
  readonly run: string | null;
  readonly tokensIn: number | null;
  readonly tokensOut: number | null;
  readonly charsOut: number | null;
}
export interface Build {
  readonly id: string;
  readonly title: string | null;
  readonly status: string;
  readonly error: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly progress: readonly { id: string; label: string; status: string; detail?: string }[];
}

type Outcome = 'working' | 'done' | 'rules' | 'failed';

/** One line of the timeline. Times are epoch milliseconds. */
export interface Row {
  readonly id: string;
  readonly node: string;
  readonly label: string;
  readonly from: number;
  readonly to: number;
  readonly outcome: Outcome;
  /** The AI's part: queued, then picked up by the worker, then answered. */
  readonly ai?: { readonly queued: number; readonly started: number | null; readonly ended: number };
  readonly note: string;
}
export interface HarnessRequest {
  readonly id: string;
  readonly kind: 'message' | 'build' | 'earlier';
  readonly title: string;
  readonly at: number;
  readonly to: number;
  readonly outcome: Outcome;
  readonly rows: readonly Row[];
  readonly build?: Build;
  /** What stands out: the slowest part, a failure, or a slow AI. */
  readonly finding: string;
}

const FEATURE: Record<string, { node: string; label: string }> = {
  home_intent: { node: 'router', label: 'Read the first message' },
  lesson_focus: { node: 'focus', label: 'Suggest goals' },
  model_plan: { node: 'modelplan', label: 'Plan 3D models' },
  lesson_outline: { node: 'outline', label: 'Write the outline' },
  lesson_chat: { node: 'turn', label: 'Read the message' },
  lesson_writer: { node: 'write', label: 'Write the lesson' },
  scene_author: { node: 'elsewhere', label: 'Build a simulation' },
  lesson_picture: { node: 'slides', label: 'Draw a picture' },
};
const NODE_LABEL: Record<string, string> = {
  elsewhere: 'Build a simulation', router: 'Read the first message', focus: 'Suggest goals', modelplan: 'Plan 3D models',
  outline: 'Write the outline', turn: 'Read the message', gate: 'Check and queue the build', models: 'Save the chosen model',
};
const OVER = ['completed', 'failed', 'cancelled', 'expired'];

export const seconds = (ms: number) => {
  const s = Math.max(0, ms) / 1000;
  return s >= 60 ? `${Math.floor(s / 60)} min ${Math.round(s % 60)} s` : `${s.toFixed(s < 10 ? 1 : 0)} s`;
};

/** Characters a second for a call long enough to judge. */
export function speed(call: AiCall) {
  if (!call.startedAt || !call.finishedAt || (call.charsOut ?? 0) < 120) return null;
  const ms = Date.parse(call.finishedAt) - Date.parse(call.startedAt);
  return ms > 0 ? (call.charsOut! / ms) * 1000 : null;
}
const middle = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

function callRow(call: AiCall, now: number): Row {
  const queued = Date.parse(call.createdAt);
  const started = call.startedAt ? Date.parse(call.startedAt) : null;
  const running = call.status === 'queued' || call.status === 'active';
  const ended = running ? Math.max(now, queued) : call.finishedAt ? Date.parse(call.finishedAt) : (started ?? queued);
  const known = FEATURE[call.feature] ?? { node: 'call', label: call.feature.replaceAll('_', ' ') };
  const perSecond = speed(call);
  return {
    id: call.id,
    node: call.step || known.node,
    label: call.label || known.label,
    from: queued,
    to: ended,
    outcome: running ? 'working' : call.status === 'failed' ? 'failed' : 'done',
    ai: { queued, started, ended },
    note:
      call.status === 'queued'
        ? 'waiting for a worker'
        : call.status === 'failed'
          ? call.error || 'failed'
          : [
              started && started - queued > 1000 ? `waited ${seconds(started - queued)}` : '',
              call.tokensOut ? `${call.tokensOut} tokens` : '',
              perSecond ? `${Math.round(perSecond)} characters a second` : '',
            ]
              .filter(Boolean)
              .join(', '),
  };
}

function findingOf(rows: readonly Row[], calls: readonly AiCall[], best: number, build?: Build) {
  if (build && ['failed', 'expired'].includes(build.status)) return build.error || 'The build stopped.';
  const failed = rows.filter((r) => r.outcome === 'failed');
  const slowest = rows.filter((r) => r.outcome !== 'working').sort((a, b) => b.to - b.from - (a.to - a.from))[0];
  const usual = middle(calls.map(speed).filter((x) => x !== null));
  const parts: string[] = [];
  if (failed.length) parts.push(`${failed.length} of ${rows.length} steps failed (${failed[0]!.note.replace(/\.$/, '')}).`);
  if (usual && best > usual * 4)
    parts.push(`The AI service was slow: about ${Math.round(usual)} characters a second, against ${Math.round(best)} at its best today.`);
  if (slowest && slowest.to - slowest.from > 1000)
    parts.push(`Slowest step: ${slowest.label}, ${seconds(slowest.to - slowest.from)}.`);
  if (!parts.length && rows.length && rows.every((r) => r.outcome === 'rules')) parts.push('Answered by rules on the page. No AI was asked.');
  return parts.join(' ');
}

const outcomeOf = (rows: readonly Row[]): Outcome =>
  rows.some((r) => r.outcome === 'working')
    ? 'working'
    : rows.length && rows.every((r) => r.outcome === 'failed')
      ? 'failed'
      : rows.length && rows.every((r) => r.outcome === 'rules')
        ? 'rules'
        : 'done';

export function harnessRequests(
  trace: TraceState,
  calls: readonly AiCall[],
  builds: readonly Build[],
  now: number,
): HarnessRequest[] {
  const free = new Set(calls);
  const speeds = calls.map(speed).filter((x) => x !== null).sort((a, b) => a - b);
  const best = speeds[Math.floor(speeds.length * 0.9)] ?? 0;
  const take = (wanted: readonly AiCall[]) => {
    wanted.forEach((c) => free.delete(c));
    return wanted;
  };
  const requests: HarnessRequest[] = [];

  for (const build of builds) {
    const from = Date.parse(build.createdAt);
    const over = OVER.includes(build.status);
    const to = over ? Date.parse(build.updatedAt) : now;
    const mine = take(
      calls.filter(
        (c) =>
          (c.feature === 'lesson_writer' || c.feature === 'lesson_picture') &&
          // Older calls don't name their build; the time tells.
          (c.run ? c.run === build.id : Date.parse(c.createdAt) >= from && Date.parse(c.createdAt) <= to),
      ),
    );
    const rows = mine.map((c) => callRow(c, now)).sort((a, b) => a.from - b.from);
    requests.push({
      id: build.id, kind: 'build', title: build.title || 'Change to a lesson', at: from, to, rows, build,
      outcome: !over ? 'working' : build.status === 'completed' ? 'done' : 'failed',
      finding: findingOf(rows, mine, best, build),
    });
  }

  for (const turn of trace.turns) {
    const mine: AiCall[] = [];
    const rows = trace.events
      .filter((e) => e.turn === turn.id)
      .map((e): Row => {
        // The nearest unclaimed call for the same step is the one this request made.
        // A step that ended the moment it began never left the page.
        const call = e.endedAt === e.startedAt ? undefined : [...free]
          .filter((c) => FEATURE[c.feature]?.node === e.node && Math.abs(Date.parse(c.createdAt) - e.startedAt) < 15_000)
          .sort((a, b) => Math.abs(Date.parse(a.createdAt) - e.startedAt) - Math.abs(Date.parse(b.createdAt) - e.startedAt))[0];
        if (call) mine.push(...take([call]));
        const ai = call && callRow(call, now);
        const to = e.endedAt ?? Math.max(now, e.startedAt);
        return {
          id: `e${e.id}`, node: e.node, label: NODE_LABEL[e.node] ?? e.node, from: e.startedAt, to,
          outcome: e.status === 'fallback' ? 'rules' : e.status,
          ...(ai?.ai ? { ai: ai.ai } : {}),
          note: e.status === 'fallback' ? 'by rules, without AI' : (ai?.note ?? ''),
        };
      });
    requests.push({
      id: `t${turn.id}`, kind: 'message', title: turn.message, at: turn.at,
      to: Math.max(turn.at, ...rows.map((r) => r.to)), rows, outcome: outcomeOf(rows),
      finding: findingOf(rows, mine, best),
    });
  }

  // Calls from closed tabs or before a reload: those made together were one request.
  let group: AiCall[] = [];
  const close = () => {
    if (!group.length) return;
    const rows = group.map((c) => callRow(c, now));
    requests.push({
      id: group[0]!.id, kind: 'earlier', title: rows.map((r) => r.label).filter((l, i, all) => all.indexOf(l) === i).join(' + '),
      at: rows[0]!.from, to: Math.max(...rows.map((r) => r.to)), rows, outcome: outcomeOf(rows),
      finding: findingOf(rows, group, best),
    });
    group = [];
  };
  for (const call of [...free].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    if (group.length && Date.parse(call.createdAt) - Date.parse(group[0]!.createdAt) > 2500) close();
    group.push(call);
  }
  close();
  return requests.sort((a, b) => b.at - a.at);
}
