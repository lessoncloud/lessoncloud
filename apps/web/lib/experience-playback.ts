import * as T from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { z } from 'zod';
import type { Project, View } from './experience-scene';

const text = z.string().max(20000);
const vec = z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]);
const camera = z.object({
  position: vec,
  target: vec,
  ortho: z.boolean(),
  zoom: z.number().positive().finite(),
  fov: z.number().min(1).max(179),
});
const step = camera.extend({
  id: text.optional(),
  title: text,
  note: text,
  question: text.optional(),
  answer: text.optional(),
});
const track = z.object({
  index: z.number().int().nonnegative(),
  speed: z.number().min(0.1).max(4),
  delay: z.number().min(0).max(120),
  loop: z.enum(['once', 'repeat', 'bounce']),
  reverse: z.boolean(),
  trigger: text,
});
const schema = z.object({
  version: z.literal(1),
  title: text,
  goal: text.optional(),
  sky: z.string().regex(/^#[0-9a-f]{6}$/i),
  ambient: z.number().min(0).max(6),
  light: z.number().min(0).max(6),
  ground: z.boolean(),
  shots: z.array(step),
  view: camera,
  /** The simulation layer (packages/types/src/scene), checked again when it is played. */
  sim: z.unknown().optional(),
  objects: z.array(
    z.object({
      name: text,
      label: text,
      track: track.optional(),
      credit: z
        .object({
          authorName: text,
          modelName: text,
          sourceUrl: z.string().regex(/^https?:\/\//i),
          licenseLabel: text,
          licenseUrl: z
            .string()
            .regex(/^https?:\/\//i)
            .nullable(),
        })
        .nullish(),
    }),
  ),
});
export type Tour = z.infer<typeof schema>;
export type Experience = { root: T.Object3D; animations: T.AnimationClip[]; tour: Tour };
export const defaultMotion = {
  clip: 0,
  speed: 1,
  delay: 0,
  loop: 'repeat' as const,
  reverse: false,
  trigger: 'start',
};

export function getExperience(
  scene: T.Object3D,
  animations: T.AnimationClip[],
): Experience | undefined {
  const root = scene.children.find((o) => o.userData.lessonCloudTour);
  if (!root) return;
  const data = schema.safeParse(root.userData.lessonCloudTour);
  if (
    data.success &&
    data.data.objects.length === root.children.length &&
    data.data.objects.every((o) => !o.track || animations[o.track.index])
  )
    return { root, animations, tour: data.data };
}

// Each copy needs its own animation bindings, even if two files have identically named bones.
export function buildExperience(
  scene: T.Group,
  doc: Project,
  view: View,
  assets: Record<string, T.Group>,
): Experience {
  const root = new T.Group(),
    animations: T.AnimationClip[] = [];
  root.name = 'LessonCloud';
  const objects = doc.parts
    .filter((p) => p.visible)
    .map((p, i) => {
      const source = scene.children.find((n) => n.userData.partId === p.id);
      if (!source) throw new Error('Simulation is still preparing');
      const group = clone(source);
      root.add(group);
      group.name = 'Part_' + i;
      const model = p.asset ? assets[p.asset] : undefined;
      const motion = p.motion ?? defaultMotion;
      const selected = animations.length + motion.clip;
      if (model) {
        const instance = group.children[0]!;
        const nodes: T.Object3D[] = [];
        instance.traverse((n) => nodes.push(n));
        const originals: T.Object3D[] = [];
        model.traverse((n) => originals.push(n));
        const bindings = new Map<string, string>();
        originals.forEach((node, j) => {
          const unique = 'Part_' + i + '_node_' + j;
          // Simulations address model pieces by their original names.
          if (node.name) nodes[j]!.userData.sourceName = node.name;
          nodes[j]!.name = unique;
          bindings.set(node.uuid, unique);
          if (node.name && !bindings.has(node.name)) bindings.set(node.name, unique);
        });
        model.animations.forEach((clip, k) => {
          const copy = clip.clone();
          copy.name = i + 1 + ' ' + p.name + ' · ' + (clip.name || 'Clip ' + (k + 1));
          copy.tracks.forEach((t) => {
            const binding = T.PropertyBinding.parseTrackName(t.name);
            const name = bindings.get(binding.nodeName);
            if (!name) throw new Error('Missing animation target');
            t.name = name + '.' + binding.propertyName;
          });
          animations.push(copy);
        });
      }
      return {
        name: p.name,
        label: p.label,
        credit: p.credit,
        track: model?.animations[motion.clip] ? { ...motion, index: selected } : undefined,
      };
    });
  const { title, goal, sky, ambient, light, ground, shots, sim } = doc;
  const tour = schema.parse({
    version: 1,
    title,
    goal,
    sky,
    ambient,
    light,
    ground,
    shots,
    view,
    objects,
    ...(sim ? { sim } : {}),
  });
  root.userData.lessonCloudTour = tour;
  return { root, animations, tour };
}

export function clipTime(seconds: number, duration: number, motion: z.infer<typeof track>) {
  const elapsed = Math.max(0, seconds - motion.delay) * motion.speed;
  if (!duration) return 0;
  const t =
    motion.loop === 'once'
      ? Math.min(duration, elapsed)
      : motion.loop === 'bounce'
        ? duration - Math.abs((elapsed % (2 * duration)) - duration)
        : elapsed % duration;
  return motion.reverse ? duration - t : t;
}
