/**
 * Turns raw records (the AI calls and the lesson builds) into requests: one build, or the calls a
 * person made together, with the boxes it passed through and how long every part took.
 */

/** The textbook search a call asked for, as sent by the web app's server/api/lib/textbooks.ts. */
export interface BookSearch {
  readonly class: string;
  readonly board?: string;
  readonly country?: string;
  readonly subject?: string;
}
/** The pages the AI service gave the model. */
export type BooksUsed = readonly { readonly title?: string; readonly pages?: readonly number[] }[] | 'refused';

export interface AiCall {
  readonly id: string;
  /** Tells people apart without naming them. */
  readonly person: number;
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
  readonly library?: BookSearch | null;
  /** Missing until the call is answered, and from a worker that doesn't report it. */
  readonly books?: BooksUsed | null;
  /** The prompt versions behind the call, such as `lesson.outline@1.4.0`. */
  readonly prompts?: readonly string[] | null;
}
export interface Build {
  readonly id: string;
  readonly person: number;
  readonly title: string | null;
  readonly status: string;
  readonly error: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly progress: readonly { id: string; label: string; status: string; detail?: string }[];
}

export type Outcome = 'working' | 'done' | 'failed';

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
  /** Set when the call looked in the textbooks. */
  readonly library?: { readonly where: string; readonly used: BooksUsed | null };
  readonly prompts: readonly string[];
}
export interface HarnessRequest {
  readonly id: string;
  readonly kind: 'build' | 'calls';
  readonly person: number;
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
  newsletter_text: { node: 'elsewhere', label: 'Write the newsletter' },
  newsletter_picture: { node: 'elsewhere', label: 'Draw the newsletter banner' },
  lesson_picture: { node: 'slides', label: 'Draw a picture' },
  picture_plan: { node: 'slides', label: 'Plan a picture' },
  picture_check: { node: 'slides', label: 'Check a picture' },
  studio_marker_ideas: { node: 'elsewhere', label: 'Look at a 3D model' },
  studio_markers: { node: 'elsewhere', label: 'Write labels for a model' },
  voice: { node: 'elsewhere', label: 'Read aloud' },
  cover_brief: { node: 'elsewhere', label: 'Describe a cover picture' },
  // Covers before their description had a name of its own, and the image itself.
  chat: { node: 'elsewhere', label: 'Make a cover picture' },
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

/** What came out of the textbook search, in a few words. */
function booksNote(library: Row['library']) {
  if (!library) return '';
  const { where, used } = library;
  if (used === 'refused') return 'the AI service refused the textbook search';
  // A worker from before 29 December 2026 drops the search and says nothing about it.
  if (!used) return `asked for ${where}, but the worker did not report a search`;
  if (!used.length) return `nothing in ${where} fitted`;
  const pages = new Map<string, Set<number>>();
  for (const { title = 'Untitled book', pages: found = [] } of used)
    pages.set(title, new Set([...(pages.get(title) ?? []), ...found]));
  const books = [...pages].map(([title, found]) => (found.size ? `${title} p. ${[...found].sort((a, b) => a - b).join(', ')}` : title));
  return `used ${books.slice(0, 2).join('; ')}${books.length > 2 ? ` and ${books.length - 2} more` : ''}`;
}

function callRow(call: AiCall, now: number): Row {
  const queued = Date.parse(call.createdAt);
  const started = call.startedAt ? Date.parse(call.startedAt) : null;
  const running = call.status === 'queued' || call.status === 'active';
  const ended = running ? Math.max(now, queued) : call.finishedAt ? Date.parse(call.finishedAt) : (started ?? queued);
  const known = FEATURE[call.feature] ?? { node: 'call', label: call.feature.replaceAll('_', ' ') || 'AI call' };
  const perSecond = speed(call);
  const library = call.library
    ? { where: `${call.library.board ?? call.library.country ?? 'all'} books, Class ${call.library.class}`, used: call.books ?? null }
    : undefined;
  return {
    id: call.id,
    node: call.step || known.node,
    label: call.label || known.label,
    from: queued,
    to: ended,
    outcome: running ? 'working' : call.status === 'failed' ? 'failed' : 'done',
    ai: { queued, started, ended },
    ...(library ? { library } : {}),
    prompts: call.prompts ?? [],
    note:
      call.status === 'queued'
        ? 'waiting for a worker'
        : call.status === 'failed'
          ? call.error || 'failed'
          : [
              running ? '' : booksNote(library),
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
  return parts.join(' ');
}

const outcomeOf = (rows: readonly Row[]): Outcome =>
  rows.some((r) => r.outcome === 'working')
    ? 'working'
    : rows.length && rows.every((r) => r.outcome === 'failed')
      ? 'failed'
      : 'done';

export function harnessRequests(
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
          c.person === build.person && ['lesson_writer', 'lesson_picture', 'picture_check'].includes(c.feature) &&
          // Older calls don't name their build; the time tells.
          (c.run ? c.run === build.id : Date.parse(c.createdAt) >= from && Date.parse(c.createdAt) <= to),
      ),
    );
    const rows = mine.map((c) => callRow(c, now)).sort((a, b) => a.from - b.from);
    requests.push({
      id: build.id, kind: 'build', person: build.person, title: build.title || 'Lesson', at: from, to, rows, build,
      outcome: !over ? 'working' : build.status === 'completed' ? 'done' : 'failed',
      finding: findingOf(rows, mine, best, build),
    });
  }

  // What one person's page asked for at the same moment was one request.
  const groups: AiCall[][] = [];
  const latest = new Map<number, AiCall[]>();
  for (const call of [...free].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const group = latest.get(call.person);
    if (group && Date.parse(call.createdAt) - Date.parse(group[0]!.createdAt) <= 2500) group.push(call);
    else {
      const next = [call];
      groups.push(next);
      latest.set(call.person, next);
    }
  }
  for (const group of groups) {
    const rows = group.map((c) => callRow(c, now));
    requests.push({
      id: group[0]!.id, kind: 'calls', person: group[0]!.person,
      title: rows.map((r) => r.label).filter((l, i, all) => all.indexOf(l) === i).join(' + '),
      at: rows[0]!.from, to: Math.max(...rows.map((r) => r.to)), rows, outcome: outcomeOf(rows),
      finding: findingOf(rows, group, best),
    });
  }
  return requests.sort((a, b) => b.at - a.at);
}
