import { z } from 'zod';
import { applySceneOps, sceneOp, type ProjectLike, type SceneOp } from './ops';
import { lowerFormulas } from './formula-fields';
import { checkSim } from './validate';

const answerShape = z.object({
  title: z.string().trim().max(120).optional().catch(undefined),
  summary: z.string().max(500).default(''),
  ops: z.array(z.unknown()).max(400),
});

/** Titles that mean "nobody named this scene yet". */
const UNNAMED = /^\s*(untitled( experience| scene)?|scene|new scene)?\s*$/i;
export const isUnnamed = (title: string | undefined) => UNNAMED.test(title ?? '');

/** A short name from the request itself: "show how volcanoes erupt for class 8" → "How volcanoes erupt". */
export function titleFromRequest(request: string) {
  const words = request
    .replace(/[\r\n]+/g, ' ')
    .replace(/^\s*(please\s+)?(can you\s+)?(build|create|make|show( me)?|design|generate|add|draw|i want|give me)\s+(me\s+)?/i, '')
    .replace(/^(an?|the)\s+/i, '')
    .split(/\s+(?:for|to|with)\s+(?:class|grade|year|std|students?)\b/i)[0]!
    .replace(/[.,;:!?]+$/, '')
    .trim()
    .split(/\s+/)
    .slice(0, 7)
    .join(' ');
  const title = words.charAt(0).toUpperCase() + words.slice(1);
  return title.slice(0, 80) || 'AI scene';
}

/** Reported when a build on an empty scene leaves nothing to see; the server treats it as a failed answer. */
export const NOTHING_VISIBLE =
  'Nothing visible was added. Add the shapes, components, paths and behaviours the REQUEST asks for, each as its own top-level change in "ops".';

/** Changes the AI nested inside another change (`{"op":"setScene", ..., "ops":[...]}`), lifted back to the top level. */
function flatten(ops: unknown[], depth = 0): unknown[] {
  return ops.flatMap((op) => {
    if (!op || typeof op !== 'object' || depth > 3) return [op];
    const { ops: inner, ...rest } = op as Record<string, unknown>;
    if (!Array.isArray(inner)) return [op];
    return [...('op' in rest ? [rest] : []), ...flatten(inner, depth + 1)];
  });
}

const visible = (project: ProjectLike) =>
  project.parts.some((p) => p.visible !== false) || !!project.sim?.entities.length;

export type SceneAnswerReview = { summary: string; ops: SceneOp[]; problems: string[] };

/**
 * Makes sure an AI-built scene has a name: when the scene is still unnamed after the changes, adds
 * a title change with the AI's `title`, or one taken from the request.
 */
export function nameScene(ops: SceneOp[], project: ProjectLike, title: string | undefined, request: string): SceneOp[] {
  const renamed = ops.some((op) => op.op === 'setScene' && op.set.title && !isUnnamed(op.set.title));
  if (renamed || !isUnnamed(project.title)) return ops;
  const name = title && !isUnnamed(title) ? title.trim().slice(0, 120) : titleFromRequest(request);
  return [...ops, { op: 'setScene', set: { title: name } }];
}

/**
 * Reviews an AI answer (already parsed from JSON) against the scene it changes: keeps the changes
 * that are well formed, and lists everything wrong — malformed changes, changes that don't apply,
 * library models that aren't the teacher's, and problems in the resulting scene.
 */
export function reviewSceneAnswer(
  answer: unknown,
  project: ProjectLike,
  pieces: Record<string, string[]>,
  library: Set<string>,
  /** The teacher's request, used to name an unnamed scene when the AI doesn't. */
  request = '',
): SceneAnswerReview {
  const parsed = answerShape.safeParse(answer);
  if (!parsed.success) return { summary: '', ops: [], problems: ['The answer must be {"summary": "...", "ops": [...]}.'] };
  const problems: string[] = [];
  let ops: SceneOp[] = [];
  lowerFormulas(flatten(parsed.data.ops), project).slice(0, 400).forEach((op, i) => {
    const one = sceneOp.safeParse(op);
    if (one.success) ops.push(one.data);
    else
      problems.push(
        `change ${i + 1}: ${one.error.issues
          .slice(0, 2)
          .map((x) => `${x.path.join('.') || 'op'} ${x.message}`)
          .join('; ')}`,
      );
  });
  ops = nameScene(ops, project, parsed.data.title, request);
  for (const op of ops)
    if (op.op === 'addLibraryModel' && !library.has(op.source))
      problems.push(`addLibraryModel: "${op.source}" is not in the LIBRARY list.`);
  const applied = applySceneOps(project, ops);
  problems.push(...applied.errors);
  if (!visible(project) && !visible(applied.project)) problems.unshift(NOTHING_VISIBLE);
  // Pieces of models added in this answer aren't known yet, so only existing models are checked.
  problems.push(...checkSim(applied.project, pieces));
  return { summary: parsed.data.summary, ops, problems: problems.slice(0, 30) };
}
