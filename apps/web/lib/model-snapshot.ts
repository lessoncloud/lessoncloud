import * as THREE from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';

/** A small JPEG of a loaded model from the front and slightly above, or null when it can't be drawn. */
export function snapshotModel(model: THREE.Object3D, size = 448): string | null {
  let renderer: THREE.WebGLRenderer | undefined;
  try {
    // A copy, so the model on screen isn't touched. It shares the geometry and textures.
    const copy = clone(model);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#eef1fb');
    scene.add(copy);
    scene.updateMatrixWorld(true);
    const sphere = new THREE.Box3().setFromObject(copy).getBoundingSphere(new THREE.Sphere());
    if (!Number.isFinite(sphere.radius) || sphere.radius <= 0) return null;
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8890a8, 2.6));
    const camera = new THREE.PerspectiveCamera(35, 1, sphere.radius / 100, sphere.radius * 100);
    camera.position
      .copy(new THREE.Vector3(0.55, 0.45, 1).normalize().multiplyScalar(sphere.radius * 2.9))
      .add(sphere.center);
    camera.lookAt(sphere.center);
    const sun = new THREE.DirectionalLight(0xffffff, 2.6);
    sun.position.copy(camera.position).add(new THREE.Vector3(sphere.radius, sphere.radius * 2, 0));
    sun.target.position.copy(sphere.center);
    scene.add(sun, sun.target);
    renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(size, size, false);
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL('image/jpeg', 0.82);
  } catch {
    return null;
  } finally {
    renderer?.dispose();
    renderer?.forceContextLoss();
  }
}
