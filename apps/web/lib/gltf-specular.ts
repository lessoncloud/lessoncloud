import * as THREE from 'three';
import { isKeepable, openModel } from './model-browser-cache';
import type { GLTFLoader, GLTFLoaderPlugin, GLTFParser } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * Colours and textures for GLBs that use KHR_materials_pbrSpecularGlossiness, common among older
 * Sketchfab models. three.js dropped this format in r147: without this plugin such a model keeps its
 * bumps but loses every colour texture and looks like chrome.
 *
 * Every GLTFLoader in the app must go through `withSpecularGlossiness`; `useGLTF` takes
 * `extendDreiLoader` as its fourth argument.
 */
const NAME = 'KHR_materials_pbrSpecularGlossiness';
/** Roughness carries little fine detail, so its texture is made no larger than this. */
const MAX_ROUGHNESS_SIZE = 1024;

type TextureInfo = { index: number; texCoord?: number };
type SpecularGlossiness = {
  diffuseFactor?: [number, number, number, number];
  diffuseTexture?: TextureInfo;
  specularFactor?: [number, number, number];
  glossinessFactor?: number;
  specularGlossinessTexture?: TextureInfo;
};
type MaterialDef = {
  pbrMetallicRoughness?: { baseColorTexture?: unknown; metallicRoughnessTexture?: unknown };
  extensions?: Record<string, unknown>;
};

/** Glossiness (the texture's alpha) as a roughness texture (green), or null without a canvas. */
function roughnessTexture(source: THREE.Texture, glossiness: number): THREE.Texture | null {
  const image = source.image as (CanvasImageSource & { width: number; height: number }) | undefined;
  if (typeof document === 'undefined' || !image?.width || !image.height) return null;
  const shrink = Math.min(1, MAX_ROUGHNESS_SIZE / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * shrink));
  canvas.height = Math.max(1, Math.round(image.height * shrink));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = pixels;
  for (let i = 0; i < data.length; i += 4) {
    const roughness = 255 - data[i + 3]! * glossiness;
    data[i] = data[i + 1] = data[i + 2] = roughness;
    data[i + 3] = 255;
  }
  context.putImageData(pixels, 0, 0);
  // Cloning keeps the wrapping, UV channel and transform of the original.
  const texture = source.clone();
  texture.source = new THREE.Source(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function plugin(parser: GLTFParser): GLTFLoaderPlugin {
  const read = (index: number): SpecularGlossiness | null => {
    const def = (parser.json as { materials: MaterialDef[] }).materials[index];
    const core = def?.pbrMetallicRoughness;
    // Some files also carry a textured standard version, which three.js already draws well.
    if (core?.baseColorTexture || core?.metallicRoughnessTexture) return null;
    return (def?.extensions?.[NAME] as SpecularGlossiness | undefined) ?? null;
  };
  return {
    name: NAME,
    getMaterialType: (index) => (read(index) ? THREE.MeshPhysicalMaterial : null),
    async extendMaterialParams(index, untyped) {
      const def = read(index);
      if (!def) return;
      const params = untyped as THREE.MeshPhysicalMaterialParameters;
      const [r, g, b, a] = def.diffuseFactor ?? [1, 1, 1, 1];
      const glossiness = def.glossinessFactor ?? 1;
      params.color = new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace);
      params.opacity = a;
      params.metalness = 0;
      params.roughness = 1 - glossiness;
      // A very high index of refraction makes the specular colour the reflectance itself.
      params.ior = 1000;
      params.specularColor = new THREE.Color().setRGB(
        ...(def.specularFactor ?? [1, 1, 1]),
        THREE.LinearSRGBColorSpace,
      );
      const loading: Promise<unknown>[] = [];
      if (def.diffuseTexture)
        loading.push(parser.assignTexture(params, 'map', def.diffuseTexture, THREE.SRGBColorSpace));
      if (def.specularGlossinessTexture)
        loading.push(
          parser
            .assignTexture(params, 'specularColorMap', def.specularGlossinessTexture, THREE.SRGBColorSpace)
            .then(() => {
              const texture = params.specularColorMap;
              const map = texture ? roughnessTexture(texture, glossiness) : null;
              if (map) {
                params.roughness = 1;
                params.roughnessMap = map;
              }
            }),
        );
      await Promise.all(loading);
    },
  };
}

const keeping = new WeakSet<object>();
/** Our own models come from the browser's cache when it has them (lib/model-browser-cache.ts). */
function keepModels(loader: GLTFLoader) {
  if (keeping.has(loader)) return;
  keeping.add(loader);
  const download = loader.load.bind(loader);
  loader.load = (url, onLoad, onProgress, onError) => {
    if (!isKeepable(url)) return download(url, onLoad, onProgress, onError);
    const { manager } = loader;
    const fail = (error: unknown) => {
      onError?.(error);
      manager.itemError(url);
      manager.itemEnd(url);
    };
    manager.itemStart(url);
    openModel(url, {
      onProgress: (loaded, total) =>
        onProgress?.(new ProgressEvent('progress', { lengthComputable: total > 0, loaded, total })),
    })
      .then((model) => model.arrayBuffer())
      .then((bytes) =>
        loader.parse(bytes, THREE.LoaderUtils.extractUrlBase(url), (gltf) => {
          onLoad(gltf);
          manager.itemEnd(url);
        }, fail),
      )
      .catch(fail);
  };
}

/** Adds the plugin to a loader, and the browser's model cache. Returns the same loader. */
export function withSpecularGlossiness(loader: GLTFLoader): GLTFLoader {
  keepModels(loader);
  return loader.register(plugin);
}

/** For drei's `useGLTF`, which bundles its own copy of GLTFLoader with the same plugin hooks. */
export function extendDreiLoader(loader: { register: unknown }) {
  withSpecularGlossiness(loader as GLTFLoader);
}
