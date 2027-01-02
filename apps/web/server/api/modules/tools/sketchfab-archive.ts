import { unzipSync } from 'fflate';

const LIMIT = 200 * 1024 * 1024;
const fail = (message: string): never => {
  throw new Error(message);
};
function archivePath(value: string): string {
  let decoded: string;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    return fail('Invalid archive resource path');
  }
  if (
    decoded.includes('\\') ||
    decoded.includes('\0') ||
    decoded.startsWith('/') ||
    /^[a-z][a-z0-9+.-]*:/i.test(decoded)
  )
    return fail('External archive resources are not supported');
  const parts = decoded.split('/');
  if (parts.some((part) => part === '..')) return fail('Archive resource escapes its folder');
  return parts.filter((part) => part && part !== '.').join('/');
}
interface Gltf {
  asset: { version: string };
  buffers?: { uri?: string; byteLength: number; [key: string]: unknown }[];
  bufferViews?: {
    buffer: number;
    byteOffset?: number;
    byteLength: number;
    [key: string]: unknown;
  }[];
  images?: { uri?: string; bufferView?: number; mimeType?: string; [key: string]: unknown }[];
  [key: string]: unknown;
}

/**
 * Offline-only packing: a ZIP may never make the server fetch another URL.
 *
 * A model can unpack to 200 MB, so memory matters here: files are unpacked one at a time, straight
 * into the finished GLB. Unpacking everything first held several copies and could stop the server.
 */
export function sketchfabArchiveToGlb(input: Uint8Array): Buffer {
  if (Buffer.from(input.subarray(0, 4)).toString() === 'glTF') {
    const bytes = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
    if (bytes.length < 20 || bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length)
      fail('Invalid GLB header');
    return bytes;
  }
  // Names and sizes only; nothing is unpacked yet.
  const sizes = new Map<string, number>();
  let expanded = 0;
  let count = 0;
  unzipSync(input, {
    filter(file) {
      archivePath(file.name);
      expanded += file.originalSize;
      count++;
      if (expanded > LIMIT || count > 2000) fail('Sketchfab archive exceeds extraction limits');
      if (!file.name.endsWith('/')) sizes.set(file.name, file.originalSize);
      return false;
    },
  });
  function unpack(name: string): Uint8Array {
    const bytes = unzipSync(input, { filter: (file) => file.name === name })[name];
    if (!bytes || bytes.byteLength !== sizes.get(name)) return fail('Damaged file in archive');
    return bytes;
  }
  const names = [...sizes.keys()];
  const binaries = names.filter((name) => name.toLowerCase().endsWith('.glb'));
  if (binaries.length === 1) {
    const bytes = unpack(binaries[0]!);
    const binary = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (binary.subarray(0, 4).toString() !== 'glTF') fail('Invalid GLB in archive');
    return binary;
  }
  const scenes = names.filter((name) => name.toLowerCase().endsWith('.gltf'));
  if (scenes.length !== 1) fail('Archive must contain exactly one glTF scene');
  const name = scenes[0]!;
  if (sizes.get(name)! > 10 * 1024 * 1024) fail('glTF scene description is too large');
  const scene = JSON.parse(Buffer.from(unpack(name)).toString('utf8')) as Gltf;
  if (JSON.stringify(scene.extensionsUsed ?? []).includes('EXT_meshopt_compression'))
    fail('Meshopt-compressed archives require external conversion');
  if (scene.asset?.version !== '2.0') fail('Only glTF 2.0 is supported');
  const directory = name.slice(0, name.lastIndexOf('/') + 1);
  const resources = new Map(names.map((path) => [archivePath(path), path]));
  interface Resource {
    size: number;
    read: () => Uint8Array;
  }
  function resource(uri: string): Resource {
    if (uri.startsWith('data:')) {
      const match = uri.match(/^data:[a-z0-9.+/-]*;base64,([a-z0-9+/=\r\n]*)$/i);
      if (!match) return fail('Unsupported embedded resource');
      const bytes = Buffer.from(match[1]!, 'base64');
      return { size: bytes.length, read: () => bytes };
    }
    const path = resources.get(archivePath(directory + archivePath(uri)));
    if (path === undefined) return fail('A glTF texture or buffer is missing from the archive');
    return { size: sizes.get(path)!, read: () => unpack(path) };
  }
  // Decide where everything goes first, then write each file into its place.
  const placed: { offset: number; length: number; read: () => Uint8Array }[] = [];
  let length = 0;
  function append(source: Resource, size = source.size): number {
    const offset = length;
    placed.push({ offset, length: size, read: source.read });
    length += Math.ceil(size / 4) * 4;
    if (length > LIMIT) fail('Packed model exceeds size limit');
    return offset;
  }
  const offsets = (scene.buffers ?? []).map((buffer) => {
    if (!buffer.uri || !Number.isSafeInteger(buffer.byteLength) || buffer.byteLength < 0)
      return fail('Invalid glTF buffer');
    const source = resource(buffer.uri);
    if (source.size < buffer.byteLength) return fail('Truncated glTF buffer');
    return append(source, buffer.byteLength);
  });
  scene.bufferViews ??= [];
  for (const view of scene.bufferViews) {
    const source = scene.buffers?.[view.buffer];
    const offset = view.byteOffset ?? 0;
    if (
      !source ||
      !Number.isSafeInteger(offset) ||
      offset < 0 ||
      !Number.isSafeInteger(view.byteLength) ||
      view.byteLength < 0 ||
      offset + view.byteLength > source.byteLength
    )
      fail('Invalid glTF buffer view');
    view.byteOffset = offsets[view.buffer]! + offset;
    view.buffer = 0;
  }
  for (const image of scene.images ?? []) {
    if (!image.uri) continue;
    const uri = image.uri;
    const source = resource(uri);
    const mime =
      image.mimeType ??
      (uri.startsWith('data:')
        ? uri.slice(5, uri.indexOf(';'))
        : /\.png$/i.test(uri)
          ? 'image/png'
          : /\.jpe?g$/i.test(uri)
            ? 'image/jpeg'
            : /\.webp$/i.test(uri)
              ? 'image/webp'
              : /\.ktx2$/i.test(uri)
                ? 'image/ktx2'
                : undefined);
    if (!mime) fail('Unknown texture format');
    image.bufferView = scene.bufferViews.length;
    scene.bufferViews.push({ buffer: 0, byteOffset: append(source), byteLength: source.size });
    image.mimeType = mime;
    delete image.uri;
  }
  scene.buffers = [{ byteLength: length }];
  const jsonBytes = Buffer.from(JSON.stringify(scene));
  const jsonLength = Math.ceil(jsonBytes.length / 4) * 4;
  const start = 28 + jsonLength;
  const glb = Buffer.alloc(start + length);
  glb.write('glTF');
  glb.writeUInt32LE(2, 4);
  glb.writeUInt32LE(glb.length, 8);
  glb.writeUInt32LE(jsonLength, 12);
  glb.writeUInt32LE(0x4e4f534a, 16);
  glb.fill(0x20, 20, 20 + jsonLength);
  glb.set(jsonBytes, 20);
  glb.writeUInt32LE(length, 20 + jsonLength);
  glb.writeUInt32LE(0x004e4942, 24 + jsonLength);
  for (const part of placed) glb.set(part.read().subarray(0, part.length), start + part.offset);
  return glb;
}
