import { metadataFromGlbBuffer, withTenant } from '@lessoncloud/db';
import type { AuthPrincipal } from '@lessoncloud/types';
import { ValidationError, ConflictError } from '../../lib/errors';
export const maxBytes = 50 * 1024 * 1024;
interface Node {
  name?: string;
  mesh?: number;
  children?: number[];
}
interface Glb {
  nodes?: Node[];
  meshes?: { name?: string; primitives?: unknown[] }[];
  scenes?: { nodes?: number[] }[];
  scene?: number;
  buffers?: { uri?: string }[];
  images?: { uri?: string }[];
}
export function inspectPrivateModel(bytes: Buffer) {
  if (
    bytes.length < 20 ||
    bytes.readUInt32LE(0) !== 0x46546c67 ||
    bytes.readUInt32LE(4) !== 2 ||
    bytes.readUInt32LE(8) !== bytes.length
  )
    throw new ValidationError('Upload a complete GLB 2.0 model.');
  const length = bytes.readUInt32LE(12);
  if (
    length > 8 * 1024 * 1024 ||
    length + 20 > bytes.length ||
    bytes.readUInt32LE(16) !== 0x4e4f534a
  )
    throw new ValidationError('The model JSON chunk is invalid or too large.');
  let gltf: Glb;
  try {
    gltf = JSON.parse(bytes.subarray(20, 20 + length).toString());
  } catch {
    throw new ValidationError('The model JSON could not be read.');
  }
  if (
    [...(gltf.buffers ?? []), ...(gltf.images ?? [])].some(
      (x) => x.uri && !x.uri.startsWith('data:'),
    )
  )
    throw new ValidationError(
      'Use a self-contained GLB. External files and remote texture URLs are not allowed in private models.',
    );
  const stats = metadataFromGlbBuffer(bytes);
  if (!stats?.vertices || !stats.polycount || stats.polycount > 2000000)
    throw new ValidationError('Use a model with valid geometry and at most two million triangles.');
  const parts: { key: string; name: string }[] = [],
    visited = new Set<number>();
  const visit = (index: number, depth = 0) => {
    if (depth > 100 || visited.has(index)) return;
    visited.add(index);
    const n = gltf.nodes?.[index];
    if (!n) return;
    if (n.mesh !== undefined) {
      const mesh = gltf.meshes?.[n.mesh];
      for (const [i] of (mesh?.primitives ?? []).entries())
        parts.push({
          key: `mesh-${parts.length}`,
          name:
            (n.name ?? mesh?.name ?? `Unidentified part ${parts.length + 1}`).slice(0, 100) +
            (i ? ` (${i + 1})` : ''),
        });
    }
    for (const child of n.children ?? []) visit(child, depth + 1);
  };
  for (const root of gltf.scenes?.[gltf.scene ?? 0]?.nodes ?? (gltf.nodes ?? []).map((_, i) => i))
    visit(root);
  if (parts.length > 500)
    throw new ValidationError('Use a model with at most 500 component meshes.');
  return { stats, parts, labels: [], labelsReviewed: false };
}
export async function assertLibraryQuota(
  p: AuthPrincipal,
  additionalBytes: number,
  existingSlot = false,
) {
  await withTenant(p.tenantId, async (db) => {
    const existing = await db.learningSource.findMany({
      where: {
        ownerId: p.userId,
        mime: 'model/gltf-binary',
        OR: [
          { status: { in: ['ready', 'replacing'] } },
          {
            status: { in: ['uploading', 'verifying'] },
            createdAt: { gte: new Date(Date.now() - 24 * 3600000) },
          },
        ],
      },
      select: { metadata: true },
    });
    const total = existing.reduce(
      (n, s) => n + Number((s.metadata as { size?: number } | null)?.size ?? 0),
      0,
    );
    if (existing.length > (existingSlot ? 20 : 19) || total + additionalBytes > 200 * 1024 * 1024)
      throw new ConflictError('Your private library limit is 20 models and 200 MB.');
  });
}

/** "layers_of-the-earth (2).glb" → "Layers of the earth (2)": a readable name for an uploaded model. */
export function modelTitle(filename: string): string {
  const base = filename
    .replace(/\.glb$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const named = base || '3D model';
  return (named.charAt(0).toUpperCase() + named.slice(1)).slice(0, 200);
}
