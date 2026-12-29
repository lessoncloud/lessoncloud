import {
  CIRCUIT_EXAMPLE,
  PENDULUM_EXAMPLE,
  ENTITY_KINDS,
  FORMULA_FUNCTIONS,
  LIMITS,
  MATERIAL_PRESETS,
  PARTICLES,
  PREFABS,
  SIM_FORMAT_VERSION,
  type PrefabSpec,
} from '@lessoncloud/types/scene';

/**
 * The `scene.author` AI service: builds or changes a Scene Builder scene from a teacher's request.
 * The text is `scene.author` in packages/db/src/ai-prompts.ts. Bump `promptSetVersion` when it changes, `contractVersion` for changes to inputs,
 * checks, retries or the answer's handling (docs/AI-SERVICES-VERSIONING.md).
 */
export const SCENE_AUTHOR_VERSION = {
  service: 'scene.author',
  contractVersion: '1.3.0',
  promptSetVersion: '1.4.0',
  formatVersion: SIM_FORMAT_VERSION,
} as const;

function prefabCatalogue() {
  return Object.entries(PREFABS as Record<string, PrefabSpec>)
    .map(([name, spec]) => {
      const params = Object.entries(spec.params)
        .map(([k, p]) => `${k}=${JSON.stringify(p.default)}${p.formula ? '~' : ''}`)
        .join(', ');
      return `- ${name} [${spec.size.join('×')}]: ${spec.about} Settings: ${params}`;
    })
    .join('\n');
}

const asLines = (items: readonly unknown[]) => items.map((item) => JSON.stringify(item)).join('\n');

/** The values of the `scene.author` prompt (packages/db/src/ai-prompts.ts), from the scene catalogue. */
export function sceneAuthorValues() {
  return {
    functions: FORMULA_FUNCTIONS.join(', '),
    entityKinds: ENTITY_KINDS.join(', '),
    materials: MATERIAL_PRESETS.join('|'),
    prefabs: prefabCatalogue(),
    particles: PARTICLES.join('|'),
    maxControls: LIMITS.controls,
    maxParticles: LIMITS.particles,
    circuitExample: asLines([{ title: 'Simple electric circuit', summary: 'Built a series circuit with current flow, a switch, a bulb stepper and a voltage slider.' }, ...CIRCUIT_EXAMPLE]),
    pendulumExample: asLines([{ title: 'Simple pendulum', summary: 'Built a pendulum with sliders for its length and starting angle.' }, ...PENDULUM_EXAMPLE]),
  };
}
