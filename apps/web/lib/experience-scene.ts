import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { withSpecularGlossiness } from './gltf-specular';
import type { Credit } from './annotation-studio';
import type { SimLayer } from '@lessoncloud/types/scene';

export type Vec = [number, number, number];
export type Shape = 'Sphere' | 'Box' | 'Cylinder' | 'Cone' | 'Ring' | 'Model';
export type Part = {
  id: string;
  name: string;
  shape: Shape;
  color: string;
  position: Vec;
  rotation: Vec;
  scale: Vec;
  visible: boolean;
  locked: boolean;
  label: string;
  asset?: string;
  /** The library model this part shows, once it's saved to the library. */
  source?: string;
  motion?: {
    clip: number;
    speed: number;
    delay: number;
    loop: 'once' | 'repeat' | 'bounce';
    reverse: boolean;
    trigger: string;
  };
  credit?: Credit | null;
};
export type View = { position: Vec; target: Vec; ortho: boolean; zoom: number; fov: number };
export type Shot = View & {
  title: string;
  note: string;
  id?: string;
  question?: string;
  answer?: string;
};
export type Project = {
  /** The library scene this draft was saved as. */
  sceneId?: string;
  title: string;
  goal?: string;
  parts: Part[];
  shots: Shot[];
  sky: string;
  light: number;
  ambient: number;
  ground: boolean;
  /** Simulation layer: shapes, components, behaviours, controls (AI-built or hand-edited). */
  sim?: SimLayer;
};
export const home: View = {
  position: [6, 4, 8],
  target: [0, 0, 0],
  ortho: false,
  zoom: 1,
  fov: 42,
};
export function part(shape: Shape, overrides: Partial<Part> = {}): Part {
  return {
    id: crypto.randomUUID(),
    name: shape,
    shape,
    color: '#7165ec',
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    visible: true,
    locked: false,
    label: '',
    ...overrides,
  };
}
export const empty: Project = {
  title: 'Untitled experience',
  parts: [],
  shots: [],
  sky: '#edf1fb',
  ambient: 1.65,
  light: 2.6,
  ground: false,
};
export function example(): Project {
  return {
    ...empty,
    title: 'Earth and Moon',
    goal: 'Compare the sizes of Earth and the Moon and trace the Moon’s orbit.',
    sky: '#141c39',
    parts: [
      part('Sphere', { name: 'Earth', color: '#488afa', scale: [1.5, 1.5, 1.5], label: 'Earth' }),
      part('Sphere', {
        name: 'Moon',
        position: [3, 0, 0],
        scale: [0.41, 0.41, 0.41],
        color: '#d1d4e1',
        label: 'Moon',
      }),
      part('Ring', {
        name: 'Orbit',
        scale: [3, 3, 3],
        color: '#95aeff',
        rotation: [-Math.PI / 2, 0, 0],
        locked: true,
      }),
    ],
    shots: [
      {
        ...home,
        title: 'A pair in orbit',
        note: 'The Moon orbits Earth. Follow the ring to trace its path. Distances are simplified.',
      },
      {
        ...home,
        position: [4, 1, 2],
        target: [3, 0, 0],
        title: 'The Moon',
        question: 'How many Moon diameters would fit across Earth?',
        answer: 'About four. Compare the width of each sphere.',
        note: 'Compare the two spheres. The Moon is about a quarter of Earth’s diameter.',
      },
    ],
  };
}

export async function readModel(file: Blob) {
  if (file.size > 200 * 1024 * 1024) throw new Error('Choose a GLB smaller than 200 MB.');
  const manager = new THREE.LoadingManager();
  manager.setURLModifier((url) => {
    if (!/^(blob:|data:)/.test(url)) throw new Error('Use a GLB with embedded textures.');
    return url;
  });
  const { scene, animations } = await withSpecularGlossiness(new GLTFLoader(manager)).parseAsync(
    await file.arrayBuffer(),
    '',
  );
  const box = new THREE.Box3().setFromObject(scene);
  const size = box.getSize(new THREE.Vector3());
  const span = Math.max(...size.toArray());
  if (!Number.isFinite(span) || !span) throw new Error('This model has no visible geometry.');
  const root = new THREE.Group();
  root.animations = animations;
  root.add(scene);
  scene.position.sub(box.getCenter(new THREE.Vector3()));
  root.scale.setScalar(2 / span);
  return root;
}

export type Draft = { project: Project; view: View; files: Record<string, Blob> };
export async function localDraft(key: string, data?: Draft) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('lessoncloud-scene-studio', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('drafts');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<Draft | undefined>((resolve, reject) => {
      const tx = db.transaction('drafts', data ? 'readwrite' : 'readonly');
      const store = tx.objectStore('drafts');
      const request = data ? store.put(data, key) : store.get(key);
      tx.oncomplete = () => resolve(data ? undefined : request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
