import type * as T from 'three';

/** How many points the drawn content has (0 while it loads), leaving out labels, floors and helpers. */
export function hasContent(root: T.Object3D | null) {
  let points = 0;
  const walk = (o: T.Object3D) => {
    if (o.userData?.xrIgnore || !o.visible) return;
    const mesh = o as T.Mesh;
    if (mesh.isMesh) points += mesh.geometry?.getAttribute('position')?.count ?? 0;
    o.children.forEach(walk);
  };
  if (root) walk(root);
  return points;
}
