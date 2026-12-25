import * as T from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { buildExperience } from './experience-playback';
import { readModel, type Part, type Project, type View } from './experience-scene';

/**
 * A saved Scene Builder scene: a description that names library models by ID, plus each one's
 * transform, the lights, camera and tour. The models themselves stay in MSS, stored once.
 */
export type SceneManifest = {
  kind: 'lessoncloud-scene';
  version: 1;
  title: string;
  project: Project;
  view: View;
  models: string[];
};

export const SCENE_CONTENT_TYPE = 'application/vnd.lessoncloud.scene+json';

export function readManifest(value: unknown): SceneManifest | null {
  const m = value as Partial<SceneManifest> | null;
  if (!m || m.kind !== 'lessoncloud-scene' || !m.project || !Array.isArray(m.project.parts) || !m.view)
    return null;
  return { ...m, models: Array.isArray(m.models) ? m.models : [] } as SceneManifest;
}

/** A scene description is JSON; a model file is binary glTF. */
export async function manifestFromBlob(blob: Blob) {
  const head = new Uint8Array(await blob.slice(0, 1).arrayBuffer());
  if (head[0] !== 0x7b) return null;
  try {
    return readManifest(JSON.parse(await blob.text()));
  } catch {
    return null;
  }
}

/** The address of one of the scene's models, next to the scene's own address. */
export function partUrl(sceneUrl: string, modelId: string) {
  const url = new URL(sceneUrl, typeof window === 'undefined' ? 'http://localhost' : window.location.href);
  url.searchParams.set('part', modelId);
  return url.href;
}

/**
 * Checks an API model address without downloading the model: a scene answers with its
 * description, a model file answers with a redirect to storage.
 */
const sniffed = new Map<string, Promise<SceneManifest | null>>();
export function sniffScene(url: string) {
  if (typeof window === 'undefined') return Promise.resolve(null);
  const absolute = new URL(url, window.location.href);
  if (absolute.origin !== window.location.origin || !absolute.pathname.startsWith('/api/'))
    return Promise.resolve(null);
  let found = sniffed.get(absolute.href);
  if (!found) {
    found = fetch(absolute.href, { credentials: 'same-origin', redirect: 'manual' })
      .then(async (r) =>
        r.type === 'opaqueredirect' || !r.ok || !r.headers.get('content-type')?.includes('scene+json')
          ? null
          : readManifest(await r.json()),
      )
      .catch(() => null);
    sniffed.set(absolute.href, found);
  }
  return found;
}

/** The plain shape a part has when it isn't a model, as the Scene Builder draws it. */
export function primitiveMesh(item: Pick<Part, 'shape' | 'color'>) {
  const geometry =
    item.shape === 'Sphere'
      ? new T.SphereGeometry(1, 48, 32)
      : item.shape === 'Box'
        ? new T.BoxGeometry(1.6, 1.6, 1.6)
        : item.shape === 'Cone'
          ? new T.ConeGeometry(1, 2, 48)
          : item.shape === 'Ring'
            ? new T.TorusGeometry(1, 0.009, 10, 128)
            : new T.CylinderGeometry(0.85, 0.85, 2, 48);
  return new T.Mesh(geometry, new T.MeshStandardMaterial({ color: item.color, roughness: 0.58 }));
}

/** Stands in for a model that was deleted from the library or couldn't be loaded. */
function missingModel() {
  const mesh = new T.Mesh(
    new T.BoxGeometry(1.6, 1.6, 1.6),
    new T.MeshStandardMaterial({ color: '#9aa1b5', wireframe: true }),
  );
  mesh.name = 'Missing model';
  return mesh;
}

export type ComposedScene = {
  scene: T.Group;
  animations: T.AnimationClip[];
  missing: string[];
};

/** Loads each model the scene uses (once, however many times it appears) and places it. */
export async function composeScene(
  manifest: SceneManifest,
  sceneUrl: string,
  signal?: AbortSignal,
): Promise<ComposedScene> {
  const sources = [
    ...new Set(
      manifest.project.parts.flatMap((p) => (p.shape === 'Model' && p.source && p.visible ? [p.source] : [])),
    ),
  ];
  const assets: Record<string, T.Group> = {};
  const missing: string[] = [];
  await Promise.all(
    sources.map(async (id) => {
      try {
        const r = await fetch(partUrl(sceneUrl, id), { credentials: 'same-origin', signal });
        if (!r.ok) throw new Error();
        assets[id] = await readModel(await r.blob());
      } catch (error) {
        if (signal?.aborted) throw error;
        missing.push(id);
      }
    }),
  );
  return assemble(manifest.project, manifest.view, assets, missing);
}

/** Builds the playable scene from loaded models, the same way the Scene Builder saves it. */
export function assemble(
  project: Project,
  view: View,
  assets: Record<string, T.Group>,
  missing: string[] = [],
): ComposedScene {
  const holder = new T.Group();
  const parts = project.parts.map((p) => ({
    ...p,
    asset: p.shape === 'Model' && p.source && assets[p.source] ? p.source : undefined,
  }));
  for (const p of parts) {
    if (!p.visible) continue;
    const group = new T.Group();
    group.userData = { partId: p.id, label: p.label, credit: p.credit };
    group.position.fromArray(p.position);
    group.rotation.set(p.rotation[0], p.rotation[1], p.rotation[2]);
    group.scale.fromArray(p.scale);
    group.add(p.asset ? clone(assets[p.asset]!) : p.shape === 'Model' ? missingModel() : primitiveMesh(p));
    holder.add(group);
  }
  const { root, animations } = buildExperience(holder, { ...project, parts }, view, assets);
  const scene = new T.Group();
  scene.add(root);
  scene.userData.lessonCloudScene = true;
  return { scene, animations, missing };
}
