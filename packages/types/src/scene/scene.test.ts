import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluate, fillTemplate, FormulaError, formulaNames, sceneScope } from './expr';
import { applySceneOps, type ProjectLike } from './ops';
import { checkSim } from './validate';
import { CIRCUIT_EXAMPLE, WATER_EXAMPLE } from './examples';

const scope = (vars: Record<string, number | boolean>) => (n: string) => vars[n];
const blank = (): ProjectLike => ({
  title: 'Test scene',
  parts: [],
  shots: [],
  sky: '#ffffff',
  ambient: 1,
  light: 1,
  ground: false,
});

test('formulas: arithmetic, precedence, logic and functions', () => {
  assert.equal(evaluate('1 + 2 * 3', scope({})), 7);
  assert.equal(evaluate('(1 + 2) * 3', scope({})), 9);
  assert.equal(evaluate('2 ^ 3 ^ 2', scope({})), 512);
  assert.equal(evaluate('-2 ^ 2', scope({})), -4);
  assert.equal(evaluate('closed ? V / R : 0', scope({ closed: true, V: 6, R: 12 })), 0.5);
  assert.equal(evaluate('closed ? V / R : 0', scope({ closed: false, V: 6, R: 12 })), 0);
  assert.equal(evaluate('!closed && a > 1 || b == 2', scope({ closed: false, a: 2, b: 0 })), true);
  assert.equal(evaluate('clamp(5, 0, 1) + max(1, 4, 2)', scope({})), 5);
  assert.equal(evaluate('round(pi, 2)', scope({})), 3.14);
  assert.equal(evaluate('1 / 0', scope({})), 0);
  assert.equal(evaluate(4, scope({})), 4);
});

test('formulas: no code can run, bad input is reported', () => {
  assert.throws(() => evaluate('constructor', scope({})), FormulaError);
  assert.throws(() => evaluate('alert(1)', scope({})), FormulaError);
  assert.throws(() => evaluate('a.b', scope({ a: 1 })), FormulaError);
  assert.throws(() => evaluate('"x"', scope({})), FormulaError);
  assert.throws(() => evaluate('1 +', scope({})), FormulaError);
  assert.deepEqual(formulaNames('closed ? V / R : sin(t)').sort(), ['R', 'V', 'closed', 't']);
});

test('derived values resolve in any order and loops are caught', () => {
  const s = sceneScope({ V: 6, bulbs: 2 }, { I: 'V / R', R: 'bulbs * 6' }, 0);
  assert.equal(s('I'), 0.5);
  const loop = sceneScope({}, { a: 'b + 1', b: 'a + 1' }, 0);
  assert.throws(() => loop('a'), /itself/);
});

test('templates fill values', () => {
  const s = sceneScope({ V: 6 }, { I: 'V / 12' }, 0);
  assert.equal(fillTemplate('{V:1} V gives {I} A', s), '6 V gives 0.5 A');
  assert.equal(fillTemplate('{nope}', s), '–');
});

test('the worked examples apply and check cleanly', () => {
  for (const example of [CIRCUIT_EXAMPLE, WATER_EXAMPLE]) {
    const { project, errors } = applySceneOps(blank(), example);
    assert.deepEqual(errors, []);
    assert.deepEqual(checkSim(project), []);
  }
});

test('edits touch only what they name; removing an entity removes what pointed at it', () => {
  const { project } = applySceneOps(blank(), CIRCUIT_EXAMPLE);
  const next = applySceneOps(project, [
    { op: 'update', kind: 'entity', id: 'bulb2', set: { visibleWhen: null, position: [1, -0.78, -2] } },
    { op: 'remove', kind: 'entity', id: 'sw1' },
    { op: 'update', kind: 'entity', id: 'missing', set: {} },
  ]);
  assert.equal(next.errors.length, 1);
  const sim = next.project.sim!;
  assert.equal(sim.entities.find((e) => e.id === 'bulb2')!.visibleWhen, undefined);
  assert.ok(!sim.entities.some((e) => e.id === 'sw1'));
  assert.ok(!sim.interactions.some((i) => i.target === 'sw1'));
  assert.ok(!sim.hotspots.some((h) => h.target === 'sw1'));
  assert.equal(sim.entities.length, project.sim!.entities.length - 1);
});

test('the checker finds broken references and formulas', () => {
  const { project } = applySceneOps(blank(), [
    { op: 'setState', values: { x: 1 } },
    { op: 'add', kind: 'entity', item: { id: 'a', kind: 'tube', path: 'nowhere' } },
    { op: 'add', kind: 'entity', item: { id: 'b', kind: 'prefab', prefab: 'bulb', params: { brightness: 'y * 2', wattage: 3 } } },
    { op: 'add', kind: 'behaviour', item: { id: 's', type: 'spin', target: 'part:zzz', speed: 'x +' } },
  ]);
  const problems = checkSim(project).join('\n');
  assert.match(problems, /needs an existing path/);
  assert.match(problems, /unknown name "y"/);
  assert.match(problems, /no setting "wattage"/);
  assert.match(problems, /no scene object part:zzz/);
  assert.match(problems, /ends too early/);
});

test('model parts: edit, move, and pieces checked against the model outline', () => {
  const start: ProjectLike = {
    ...blank(),
    parts: [{ id: 'p1', name: 'Heart', shape: 'Model', color: '#fff', position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], visible: true, locked: false, label: '', source: '00000000-0000-4000-8000-000000000000' }],
  };
  const { project, errors } = applySceneOps(start, [
    { op: 'updatePart', id: 'p1', set: { rotation: [0, 90, 0], scale: 2, label: 'Heart' } },
    { op: 'add', kind: 'modelEdit', item: { id: 'm1', target: 'part:p1#Aorta', color: '#ff0000', highlight: true } },
    { op: 'add', kind: 'modelEdit', item: { id: 'm2', target: 'part:p1#Nope', visible: false } },
  ]);
  assert.deepEqual(errors, []);
  assert.ok(Math.abs(project.parts[0]!.rotation[1] - Math.PI / 2) < 1e-9);
  assert.deepEqual(project.parts[0]!.scale, [2, 2, 2]);
  const problems = checkSim(project, { p1: ['Aorta', 'LeftVentricle'] });
  assert.equal(problems.length, 1);
  assert.match(problems[0]!, /no piece named "Nope"/);
});

test('AI answers: good ones pass; bad changes are dropped and reported', async () => {
  const { reviewSceneAnswer } = await import('./review');
  const good = reviewSceneAnswer({ summary: 'Built a circuit.', ops: CIRCUIT_EXAMPLE }, blank(), {}, new Set());
  assert.deepEqual(good.problems, []);
  assert.equal(good.ops.length, CIRCUIT_EXAMPLE.length);
  const bad = reviewSceneAnswer(
    {
      summary: 'x',
      ops: [
        { op: 'add', kind: 'entity', item: { id: 'b', kind: 'sphere', radius: 0.5 } },
        { op: 'explode-everything' },
        { op: 'add', kind: 'behaviour', item: { id: 's', type: 'spin', target: 'nothing' } },
        { op: 'addLibraryModel', source: '00000000-0000-4000-8000-000000000000', name: 'Heart' },
      ],
    },
    blank(),
    {},
    new Set(),
  );
  assert.equal(bad.ops.length, 3);
  const all = bad.problems.join('\n');
  assert.match(all, /change 2/);
  assert.match(all, /no entity "nothing"/);
  assert.match(all, /not in the LIBRARY list/);
  assert.equal(reviewSceneAnswer('nope', blank(), {}, new Set()).ops.length, 0);
});

test('every component in the catalogue has a renderer-facing spec with defaults', async () => {
  const { PREFABS } = await import('./prefabs');
  for (const [name, spec] of Object.entries(PREFABS)) {
    assert.equal(spec.size.length, 3, name);
    for (const [k, p] of Object.entries(spec.params)) assert.notEqual(p.default, undefined, `${name}.${k}`);
  }
});

test('AI-built scenes always get a name', async () => {
  const { nameScene, titleFromRequest, reviewSceneAnswer } = await import('./review');
  assert.equal(titleFromRequest('Show how volcanoes erupt for class 8, 40 minutes'), 'How volcanoes erupt');
  assert.equal(titleFromRequest('please build a series circuit with two bulbs.'), 'Series circuit with two bulbs');
  // The AI's own title wins; a scene the teacher already named keeps its name.
  const named = reviewSceneAnswer({ title: 'Water cycle', summary: '', ops: WATER_EXAMPLE }, { ...blank(), title: 'Untitled experience' }, {}, new Set(), 'the water cycle');
  assert.deepEqual(named.ops.at(-1), { op: 'setScene', set: { title: 'Water cycle' } });
  const fallback = nameScene([], { ...blank(), title: '' }, undefined, 'A pendulum with a length slider');
  assert.deepEqual(fallback, [{ op: 'setScene', set: { title: 'Pendulum with a length slider' } }]);
  assert.deepEqual(nameScene([], { ...blank(), title: 'My heart lesson' }, 'Other', 'x'), []);
  // The circuit example names itself already.
  const circuit = reviewSceneAnswer({ summary: '', ops: CIRCUIT_EXAMPLE }, { ...blank(), title: 'Untitled experience' }, {}, new Set(), 'circuit');
  assert.equal(circuit.ops.length, CIRCUIT_EXAMPLE.length);
});

test('AI answers that build nothing visible are caught; nested changes are lifted out', async () => {
  const { reviewSceneAnswer, NOTHING_VISIBLE } = await import('./review');
  // The real failing answer: everything nested inside setScene, and no objects at all.
  const empty = reviewSceneAnswer(
    {
      title: 'Series circuit current flow',
      summary: 'Built a series circuit.',
      ops: [
        {
          op: 'setScene',
          set: { title: 'Series circuit current flow', sky: '#edf1fb' },
          ops: [
            { op: 'setState', values: { V: 9, closed: true, bulbs: 2 } },
            { op: 'setDerived', values: { R: 'bulbs * 6' } },
          ],
        },
      ],
    },
    blank(),
    {},
    new Set(),
    'a series circuit',
  );
  assert.equal(empty.ops.length, 3);
  assert.equal(empty.problems[0], NOTHING_VISIBLE);
  const nested = reviewSceneAnswer(
    { summary: '', ops: [{ op: 'setScene', set: { sky: '#ffffff' }, ops: CIRCUIT_EXAMPLE }] },
    blank(),
    {},
    new Set(),
  );
  assert.ok(!nested.problems.includes(NOTHING_VISIBLE));
  assert.equal(nested.ops.length, CIRCUIT_EXAMPLE.length + 1);
});

