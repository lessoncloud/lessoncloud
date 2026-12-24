import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { buildExperience, clipTime, defaultMotion, getExperience } from './experience-playback';
import { example, home, part } from './experience-scene';

test('delay, speed, reversal and repeat modes use the same scene clock', () => {
  const timing = { ...defaultMotion, index: 0, delay: 1, speed: 2 };
  assert.equal(clipTime(0.5, 2, timing), 0);
  assert.equal(clipTime(2.25, 2, timing), 0.5);
  assert.equal(clipTime(2.25, 2, { ...timing, reverse: true }), 1.5);
  assert.equal(clipTime(2.25, 2, { ...timing, loop: 'bounce' }), 1.5);
  assert.equal(clipTime(2.25, 2, { ...timing, loop: 'once' }), 2);
});

test('ordinary or invalid models keep the existing viewer', () => {
  const scene = new T.Group(),
    root = new T.Group();
  scene.add(root);
  assert.equal(getExperience(scene, []), undefined);
  root.userData.lessonCloudTour = { version: 1, title: 'Incomplete' };
  assert.equal(getExperience(scene, []), undefined);
});

test('GLB round trip preserves questions and independent animation targets, omitting hidden objects', async (t) => {
  // Three uses the browser FileReader API even for a binary in-memory export.
  if (typeof FileReader === 'undefined') {
    Object.defineProperty(globalThis, 'FileReader', {
      configurable: true,
      value: class {
        onloadend?: () => void;
        result?: ArrayBuffer;
        async readAsArrayBuffer(blob: Blob) {
          this.result = await blob.arrayBuffer();
          this.onloadend?.();
        }
      },
    });
    t.after(() => {
      Reflect.deleteProperty(globalThis, 'FileReader');
    });
  }
  const model = new T.Group();
  const wheel = new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial());
  wheel.name = 'Wheel';
  model.add(wheel);
  model.animations = [
    new T.AnimationClip('Slide', 2, [
      new T.VectorKeyframeTrack('Wheel.position', [0, 2], [0, 0, 0, 4, 0, 0]),
    ]),
  ];
  const project = example();
  project.parts = [
    part('Model', { asset: 'a' }),
    part('Model', { asset: 'a', motion: { ...defaultMotion, trigger: 'click' } }),
    part('Box', { visible: false }),
  ];
  const scene = new T.Group();
  for (const p of project.parts.slice(0, 2)) {
    const group = new T.Group();
    group.userData.partId = p.id;
    group.add(clone(model));
    scene.add(group);
  }
  const { root, animations } = buildExperience(scene, project, home, { a: model });
  const bytes = await new GLTFExporter().parseAsync(root, { binary: true, animations });
  assert.ok(bytes instanceof ArrayBuffer);
  const parsed = await new GLTFLoader().parseAsync(bytes, '');
  const replay = getExperience(parsed.scene, parsed.animations);
  assert.ok(replay);
  assert.equal(replay.tour.shots[1]?.question, project.shots[1]?.question);
  assert.deepEqual(
    replay.tour.objects.map((o) => o.track?.trigger),
    ['start', 'click'],
  );
  const mixer = new T.AnimationMixer(replay.root);
  mixer.clipAction(replay.animations[0]!).play();
  mixer.update(1);
  assert.deepEqual(
    replay.animations.map(
      (a) => replay.root.getObjectByName(a.tracks[0]!.name.split('.')[0]!)?.position.x,
    ),
    [2, 0],
  );
  assert.equal(wheel.name, 'Wheel');
});
