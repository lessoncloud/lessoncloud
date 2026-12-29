import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { GLTFLoader as ThreeLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GLTFLoader as DreiLoader } from 'three-stdlib';
import { extendDreiLoader, withSpecularGlossiness } from './gltf-specular';

// Browsers have this; Node doesn't, and three's file loader reports progress with it.
globalThis.ProgressEvent ??= class extends Event {} as unknown as typeof ProgressEvent;

const NAME = 'KHR_materials_pbrSpecularGlossiness';
function file(material: object) {
  const data = Buffer.from(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]).buffer);
  return JSON.stringify({
    asset: { version: '2.0' },
    extensionsUsed: [NAME],
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
    materials: [material],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] }],
    bufferViews: [{ buffer: 0, byteLength: 36 }],
    buffers: [{ byteLength: 36, uri: `data:application/octet-stream;base64,${data.toString('base64')}` }],
  });
}
const loaders = {
  three: () => withSpecularGlossiness(new ThreeLoader()),
  drei: () => {
    const loader = new DreiLoader();
    extendDreiLoader(loader);
    return loader as unknown as ThreeLoader;
  },
};
async function material(loader: ThreeLoader, def: object) {
  const { scene } = await loader.parseAsync(file(def), '');
  let found: THREE.Material | undefined;
  scene.traverse((o) => ((o as THREE.Mesh).isMesh ? (found = (o as THREE.Mesh).material as THREE.Material) : 0));
  return found as THREE.MeshPhysicalMaterial;
}

for (const [name, make] of Object.entries(loaders)) {
  test(`${name}: a specular-glossiness material keeps its colour and isn't metal`, async () => {
    const m = await material(make(), {
      extensions: { [NAME]: { diffuseFactor: [0.8, 0.1, 0.2, 0.5], specularFactor: [0.1, 0.1, 0.1], glossinessFactor: 0.25 } },
    });
    assert.equal(m.type, 'MeshPhysicalMaterial');
    assert.ok(Math.abs(m.color.r - 0.8) < 1e-6 && Math.abs(m.color.g - 0.1) < 1e-6);
    assert.equal(m.opacity, 0.5);
    assert.equal(m.metalness, 0);
    assert.equal(m.roughness, 0.75);
    assert.ok(Math.abs(m.specularColor.r - 0.1) < 1e-6);
  });
  test(`${name}: an ordinary material is left alone`, async () => {
    const m = await material(make(), { pbrMetallicRoughness: { baseColorFactor: [0, 1, 0, 1], metallicFactor: 0.3 } });
    assert.equal(m.type, 'MeshStandardMaterial');
    assert.equal(m.metalness, 0.3);
  });
}
