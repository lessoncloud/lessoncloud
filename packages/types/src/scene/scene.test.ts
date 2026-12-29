import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluate, fillTemplate, FormulaError, formulaNames, sceneScope } from './expr';
import { applySceneOps, type ProjectLike } from './ops';
import { checkSim } from './validate';
import { lowerFormulas } from './formula-fields';
import { CIRCUIT_EXAMPLE, PENDULUM_EXAMPLE, WATER_EXAMPLE } from './examples';
import { sceneProgress } from './progress';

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
  for (const example of [CIRCUIT_EXAMPLE, WATER_EXAMPLE, PENDULUM_EXAMPLE]) {
    const { project, errors } = applySceneOps(blank(), lowerFormulas(example, blank()) as typeof example);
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


test('changes are read from lines or a list, even when some are broken', async () => {
  const { readSceneAnswer } = await import('./read');
  const lines = [{ title: 'Circuit', summary: 'Built it.' }, ...CIRCUIT_EXAMPLE].map((x) => JSON.stringify(x));
  const clean = readSceneAnswer('```json\n' + lines.join('\n') + '\n```');
  assert.deepEqual([clean.title, clean.summary, clean.unread], ['Circuit', 'Built it.', []]);
  assert.deepEqual(clean.ops, CIRCUIT_EXAMPLE);
  assert.deepEqual(readSceneAnswer(JSON.stringify({ title: 'Circuit', summary: '', ops: CIRCUIT_EXAMPLE })).ops, CIRCUIT_EXAMPLE);
  // Real slips: a bracket too many after each change, and a missing quote.
  const slips = readSceneAnswer(
    '{"title":"Pendulum","summary":"x","ops":[{"op":"setState","values":{"L":1,"T":2,"t":0,"p":null}}},{"op":"setDerived","values":{"T":"2 * L"}}},' +
      '{"op":"add","kind":"group","item":{"id":"g"}},\n{"op":"setCaptions","captions":[{"when":"t < 2,"text":"Hi"}]}\n' +
      '{"op":"behaviour","item":{"id":"s","type":"spin","target":"g"}}]}',
  );
  assert.equal(slips.title, 'Pendulum');
  assert.deepEqual(slips.ops, [
    { op: 'setState', values: { L: 1 } },
    { op: 'setDerived', values: { T: '2 * L' } },
    { op: 'add', kind: 'entity', item: { kind: 'group', id: 'g' } },
    { op: 'add', kind: 'behaviour', item: { id: 's', type: 'spin', target: 'g' } },
  ]);
  assert.equal(slips.unread.length, 1);
  assert.deepEqual(readSceneAnswer('Sorry, I cannot do that.').ops, []);
});

test('a repair replaces what it fixes and adds what was missing', async () => {
  const { mergeSceneOps } = await import('./read');
  const ball = (radius: unknown) => ({ op: 'add' as const, kind: 'entity' as const, item: { id: 'ball', kind: 'sphere', radius } });
  const ring = { op: 'add', kind: 'entity', item: { id: 'ring', kind: 'torus', radius: 1 } };
  assert.deepEqual(mergeSceneOps([ball('big')], [ball(1), ring]), [ball(1), ring]);
  // The object was refused the first time, so an update or a remove has to reach the change itself.
  assert.deepEqual(mergeSceneOps([ball('big')], [{ op: 'update', kind: 'entity', id: 'ball', set: { radius: 2 } }]), [ball(2)]);
  assert.deepEqual(mergeSceneOps([ball('big')], [{ op: 'remove', kind: 'entity', id: 'ball' }, ball(3)]), [ball(3)]);
});

test('a formula written as a size or position keeps working when its value changes', () => {
  const ops = lowerFormulas(
    [
      { op: 'setState', values: { L: 2 } },
      { op: 'add', kind: 'entity', item: { id: 'rod', kind: 'cylinder', radius: '0.1 * 2', height: 'L', position: [0, '-L / 2', 0] } },
    ],
    blank(),
  ) as { item?: { id: string; value?: string; property?: string } & Record<string, unknown> }[];
  assert.deepEqual(ops[1]!.item, { id: 'rod', kind: 'cylinder', radius: 0.2, height: 2, position: [0, -1, 0] });
  // At L = 4 the rod is twice as long and hangs one unit lower; a plain sum needs no behaviour.
  const longer = sceneScope({ L: 4 }, {}, 0);
  assert.deepEqual(ops.slice(2).map((op) => [op.item!.property, evaluate(op.item!.value!, longer)]), [['scale', 2], ['position', -1]]);
  // A formula that can't work is left alone, for the checker to report.
  const bad = lowerFormulas([{ op: 'add', kind: 'entity', item: { id: 'x', kind: 'sphere', radius: 'nope' } }], blank());
  assert.equal(bad.length, 1);
});

test('progress is read from a half-written answer', () => {
  const lines = [{ title: 'Simple pendulum', summary: 's' }, ...PENDULUM_EXAMPLE].map((x) => JSON.stringify(x));
  assert.deepEqual(sceneProgress(''), { stage: 'understand', values: 0, objects: [], motions: 0, controls: 0, notes: 0 });
  assert.equal(sceneProgress(lines[0]!).title, 'Simple pendulum');
  const half = sceneProgress(lines.slice(0, 6).join('\n') + '\n{"op":"add","kind":"entity","item":{"id":"st');
  assert.equal(half.stage, 'models');
  assert.equal(half.values, 4);
  assert.deepEqual(half.objects, ['Stand', 'Beam']);
  const whole = sceneProgress(lines.join('\n'));
  assert.equal(whole.stage, 'controls');
  assert.equal(whole.controls, 2);
  assert.equal(whole.motions, 1);
  assert.ok(whole.notes >= 2);
});
