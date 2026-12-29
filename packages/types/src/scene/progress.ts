import { readSceneAnswer } from './read';

/**
 * How far the AI has got with a scene, read from the part of its answer written so far. It writes
 * the numbers and formulas first, then the objects, what moves, and the controls and notes.
 */
export type SceneStage = 'understand' | 'logic' | 'models' | 'motion' | 'controls';
export type SceneProgress = {
  /** What it is writing now: the stage of the newest finished change. */
  stage: SceneStage;
  title?: string;
  /** Numbers the learner changes or the scene works out. */
  values: number;
  /** Names of the objects placed so far. Helper groups and unnamed pieces are left out. */
  objects: string[];
  motions: number;
  controls: number;
  notes: number;
};

type Op = { op?: unknown; kind?: unknown; item?: unknown; values?: unknown; name?: unknown; readouts?: unknown };

const STAGE_OF_KIND: Record<string, SceneStage> = {
  entity: 'models',
  path: 'models',
  modelEdit: 'models',
  behaviour: 'motion',
  interaction: 'controls',
  control: 'controls',
  hotspot: 'controls',
};
const STAGE_OF_OP: Record<string, SceneStage> = {
  setState: 'logic',
  setDerived: 'logic',
  addLibraryModel: 'models',
  updatePart: 'models',
  setReadouts: 'controls',
  setCaptions: 'controls',
  addShot: 'controls',
};

export function sceneProgress(text: string): SceneProgress {
  const answer = readSceneAnswer(text);
  const progress: SceneProgress = {
    stage: 'understand', ...(answer.title ? { title: answer.title.slice(0, 120) } : {}),
    values: 0, objects: [], motions: 0, controls: 0, notes: 0,
  };
  const name = (value: unknown) => {
    const text = typeof value === 'string' ? value.trim().slice(0, 40) : '';
    if (text && !progress.objects.includes(text)) progress.objects.push(text);
  };
  for (const raw of answer.ops) {
    const op = raw as Op;
    const adds = op.op === 'add' || op.op === 'update';
    progress.stage = (adds ? STAGE_OF_KIND[String(op.kind)] : STAGE_OF_OP[String(op.op)]) ?? progress.stage;
    const item = (op.item && typeof op.item === 'object' ? op.item : {}) as Record<string, unknown>;
    if ((op.op === 'setState' || op.op === 'setDerived') && op.values && typeof op.values === 'object')
      progress.values += Object.keys(op.values).length;
    else if (op.op === 'addLibraryModel') name(op.name);
    else if (op.op === 'addShot') progress.notes++;
    else if (op.op === 'add' && op.kind === 'entity' && item.kind !== 'group') name(item.name ?? item.prefab);
    else if (op.op === 'add' && op.kind === 'behaviour') progress.motions++;
    else if (op.op === 'add' && op.kind === 'control') progress.controls++;
    else if (op.op === 'add' && op.kind === 'hotspot') progress.notes++;
  }
  return progress;
}

/** One line of the `POST /learning/scenes/author` progress stream. The last line has `status`. */
export type SceneBuildEvent =
  | { step: 'waiting' | 'writing' | 'checking' }
  | { step: 'fixing'; problems: number }
  | { step: 'progress'; progress: SceneProgress };
