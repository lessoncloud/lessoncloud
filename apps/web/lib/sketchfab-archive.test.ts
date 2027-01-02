import assert from 'node:assert/strict';
import { test } from 'node:test';
import { zipSync } from 'fflate';
import { sketchfabArchiveToGlb } from '../server/api/modules/tools/sketchfab-archive';

const text = (value: string) => new TextEncoder().encode(value);
const bytes = (length: number, step: number) => Uint8Array.from({ length }, (_, i) => (i * step + 7) & 255);
const scene = (extra: object = {}) =>
  text(JSON.stringify({ asset: { version: '2.0' }, buffers: [{ uri: 'scene.bin', byteLength: 101 }], bufferViews: [{ buffer: 0, byteLength: 90 }], ...extra }));

test('a Sketchfab archive becomes one GLB with every file in its place', () => {
  const image = bytes(51, 13);
  const glb = sketchfabArchiveToGlb(zipSync({ 'scene.gltf': scene({ images: [{ uri: 'textures/a%20b.png' }] }), 'scene.bin': bytes(103, 3), 'textures/a b.png': image }));
  assert.equal(glb.toString('latin1', 0, 4), 'glTF');
  assert.equal(glb.readUInt32LE(8), glb.length);
  const length = glb.readUInt32LE(12);
  const json = JSON.parse(glb.toString('utf8', 20, 20 + length));
  const binary = glb.subarray(28 + length);
  assert.deepEqual([...binary.subarray(0, 101)], [...bytes(103, 3).subarray(0, 101)]);
  const view = json.bufferViews[json.images[0].bufferView];
  assert.deepEqual([...binary.subarray(view.byteOffset, view.byteOffset + view.byteLength)], [...image]);
});

test('a damaged or unsafe archive is refused', () => {
  assert.throws(() => sketchfabArchiveToGlb(zipSync({ 'scene.gltf': scene(), 'scene.bin': bytes(50, 3) })), /Truncated/);
  assert.throws(() => sketchfabArchiveToGlb(zipSync({ 'scene.gltf': scene() })), /missing/);
  assert.throws(() => sketchfabArchiveToGlb(zipSync({ 'scene.gltf': scene(), '../scene.bin': bytes(103, 3) })));
});
